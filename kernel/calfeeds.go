package main

// Calendar subscriptions: read-only ICS feeds (Google, iCloud, Outlook, a
// team or holiday calendar) shown in the Calendar, on Today, Home and the
// lockscreen next to your own events.
//
// Storage:
//   - the address of each feed is a secret ("calendar-feed-<id>"): private
//     calendar links carry a token, so they never go into backups or the UI;
//   - kv calendar/feeds: [{id, name, on, host, count, updated, error, added}];
//   - <root>/cache/calendar/<id>.ics: the last copy fetched, so the events
//     stay when the Kindle is offline;
//   - kv calendar/feedEvents: the occurrences of every enabled feed from 60
//     days ago to a year ahead, one entry per day in the Calendar's own event
//     format plus {feed, readOnly}. It is rebuilt from the cache after each
//     fetch and each midnight, and left out of backups (backup.go).
//
// Feeds are fetched every calendar.feedHours hours (default 3) while online,
// and on demand (POST /api/calendar/feeds/refresh).

import (
	"crypto/sha1"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"os"
	"path"
	"path/filepath"
	"strings"
	"sync"
	"time"
	"unicode/utf8"

	"github.com/AndryTheBeast/KindleOS/kernel/bookread"
)

const (
	feedBack     = 60  // days of past events kept
	feedAhead    = 366 // days ahead
	feedMaxEach  = 4000
	feedMaxTotal = 8000
	feedMaxCount = 20
)

type calFeed struct {
	ID      string `json:"id"`
	Name    string `json:"name"`
	On      bool   `json:"on"`
	Host    string `json:"host"`
	Count   int    `json:"count"`   // events from today on (up to a year)
	Updated int64  `json:"updated"` // last successful fetch (ms)
	Error   string `json:"error,omitempty"`
	Added   int64  `json:"added"`
	File    string `json:"file,omitempty"` // it is a file on this Kindle, not an address
}

type feedEvent struct {
	ID       string `json:"id"`
	Title    string `json:"title"`
	Date     string `json:"date"`
	Time     string `json:"time"`
	End      string `json:"end"`
	AllDay   bool   `json:"allDay"`
	Repeat   string `json:"repeat"`
	Location string `json:"location,omitempty"`
	Notes    string `json:"notes,omitempty"`
	Feed     string `json:"feed"`
	ReadOnly bool   `json:"readOnly"`
}

type Feeds struct {
	k      *Kernel
	mu     sync.Mutex // one refresh or change at a time
	client *http.Client
	built  string // the day feedEvents was last built for
}

func NewFeeds(k *Kernel) *Feeds {
	// the simulator may subscribe to a feed served on this computer
	return &Feeds{k: k, client: &http.Client{Timeout: 30 * time.Second, Transport: safeTransport(k.Sim)}}
}

func feedSecret(id string) string { return "calendar-feed-" + id }

func (f *Feeds) cacheDir() string { return filepath.Join(f.k.Root, "cache", "calendar") }

func (f *Feeds) list() []calFeed {
	var l []calFeed
	_ = f.k.KV.GetInto("calendar", "feeds", &l)
	if l == nil {
		l = []calFeed{}
	}
	return l
}

func (f *Feeds) save(l []calFeed) {
	b, _ := json.Marshal(l)
	_ = f.k.KV.Put("calendar", "feeds", b)
	f.k.Events.Publish("kv", map[string]any{"app": "calendar", "key": "feeds", "by": "kernel"})
}

// feedURL normalises what people paste: webcal:// is https://.
func feedURL(raw string) (*url.URL, error) {
	raw = strings.TrimSpace(raw)
	if raw == "" {
		return nil, errors.New("Enter the calendar’s address")
	}
	if strings.HasPrefix(strings.ToLower(raw), "webcal://") || strings.HasPrefix(strings.ToLower(raw), "webcals://") {
		raw = "https://" + raw[strings.Index(raw, "://")+3:]
	} else if !strings.Contains(raw, "://") {
		raw = "https://" + raw
	}
	u, err := url.Parse(raw)
	if err != nil || (u.Scheme != "http" && u.Scheme != "https") || u.Host == "" {
		return nil, errors.New("That isn’t a web address")
	}
	return u, nil
}

// fetch downloads a feed and checks it parses.
func (f *Feeds) fetch(u string) ([]byte, *icsCalendar, error) {
	req, _ := http.NewRequest(http.MethodGet, u, nil)
	req.Header.Set("User-Agent", "KindleOS/"+Version+" (calendar)")
	req.Header.Set("Accept", "text/calendar, */*;q=0.5")
	resp, err := f.client.Do(req)
	if isLocalErr(err) {
		return nil, nil, errors.New("That address is on this Kindle or a local link")
	}
	if err != nil {
		host := u
		if p, e := url.Parse(u); e == nil {
			host = p.Hostname()
		}
		return nil, nil, fmt.Errorf("Couldn’t reach %s", host)
	}
	defer resp.Body.Close()
	switch {
	case resp.StatusCode == 401 || resp.StatusCode == 403:
		return nil, nil, errors.New("The calendar is private: use its secret address (in iCal format)")
	case resp.StatusCode == 404:
		return nil, nil, errors.New("No calendar at that address (404)")
	case resp.StatusCode >= 400:
		return nil, nil, saidNo{"The calendar’s server", resp.StatusCode}
	}
	body, err := io.ReadAll(io.LimitReader(resp.Body, 16<<20+1))
	if err != nil {
		return nil, nil, errors.New("The download didn’t finish")
	}
	if len(body) > 16<<20 {
		return nil, nil, errors.New("That calendar is too big (over 16 MB)")
	}
	cal, err := ParseICS(strings.NewReader(string(body)), f.k.zone())
	if err != nil {
		return nil, nil, errors.New("That address isn’t a calendar feed (iCal / .ics)")
	}
	return body, cal, nil
}

// zone is the device's time zone for expanding events.
func (k *Kernel) zone() *time.Location {
	if l := k.Location(); l != nil {
		return l
	}
	return time.Local
}

func newFeedID() string { return randomHex(4) }

// Add subscribes to a feed; name may be empty (the feed's own name is used).
func (f *Feeds) Add(raw, name string) (calFeed, error) {
	u, err := feedURL(raw)
	if err != nil {
		return calFeed{}, err
	}
	f.mu.Lock()
	defer f.mu.Unlock()
	l := f.list()
	if len(l) >= feedMaxCount {
		return calFeed{}, fmt.Errorf("You can subscribe to %d calendars at most", feedMaxCount)
	}
	for _, x := range l {
		if s, _ := f.k.Secrets.Get(feedSecret(x.ID)).(string); s == u.String() {
			return calFeed{}, fmt.Errorf("You already subscribe to that calendar (“%s”)", x.Name)
		}
	}
	body, cal, err := f.fetch(u.String())
	if err != nil {
		return calFeed{}, err
	}
	name = strings.TrimSpace(name)
	if name == "" {
		name = cal.Name
	}
	if name == "" {
		name = strings.TrimPrefix(u.Hostname(), "www.")
	}
	if utf8.RuneCountInString(name) > 40 {
		name = string([]rune(name)[:39]) + "…"
	}
	now := time.Now().UnixMilli()
	fd := calFeed{ID: newFeedID(), Name: name, On: true, Host: strings.TrimPrefix(u.Hostname(), "www."), Updated: now, Added: now}
	if err := f.k.Secrets.Set(feedSecret(fd.ID), u.String()); err != nil {
		return calFeed{}, err
	}
	if err := f.writeCache(fd.ID, body); err != nil {
		_ = f.k.Secrets.Set(feedSecret(fd.ID), nil)
		return calFeed{}, err
	}
	l = append(l, fd)
	f.save(l)
	f.rebuildLocked()
	for _, x := range f.list() {
		if x.ID == fd.ID {
			fd = x
		}
	}
	return fd, nil
}

func (f *Feeds) writeCache(id string, body []byte) error {
	if err := os.MkdirAll(f.cacheDir(), 0o755); err != nil {
		return err
	}
	tmp := filepath.Join(f.cacheDir(), id+".ics.part")
	if err := os.WriteFile(tmp, body, 0o644); err != nil {
		return err
	}
	return os.Rename(tmp, filepath.Join(f.cacheDir(), id+".ics"))
}

// readFile reads a calendar that lies on this Kindle.
func (f *Feeds) readFile(rel string) ([]byte, *icsCalendar, error) {
	p, err := bookread.SafeJoin(f.k.userRoot(), rel)
	if err != nil {
		return nil, nil, err
	}
	st, err := os.Stat(p)
	if err != nil || !st.Mode().IsRegular() {
		return nil, nil, errors.New("Its file isn’t on the Kindle any more")
	}
	if st.Size() > 16<<20 {
		return nil, nil, errors.New("That calendar is too big (over 16 MB)")
	}
	body, err := os.ReadFile(p)
	if err != nil {
		return nil, nil, err
	}
	cal, err := ParseICS(strings.NewReader(string(body)), f.k.zone())
	if err != nil {
		return nil, nil, errors.New("That file isn’t a calendar (iCal / .ics)")
	}
	return body, cal, nil
}

// File shows the calendar file at rel (from the user storage) in the Calendar, or reads it again
// when it is there already.
func (f *Feeds) File(rel string) error {
	f.mu.Lock()
	defer f.mu.Unlock()
	body, cal, err := f.readFile(rel)
	if err != nil {
		return err
	}
	l, at := f.list(), -1
	for i := range l {
		if l[i].File == rel {
			at = i
		}
	}
	now := time.Now().UnixMilli()
	if at < 0 {
		if len(l) >= feedMaxCount {
			return fmt.Errorf("You can have %d calendars from outside at most", feedMaxCount)
		}
		name := strings.TrimSpace(cal.Name)
		if name == "" {
			name = strings.TrimSuffix(path.Base(rel), path.Ext(rel))
		}
		if utf8.RuneCountInString(name) > 40 {
			name = string([]rune(name)[:39]) + "…"
		}
		l = append(l, calFeed{ID: newFeedID(), Name: name, On: true, Host: "A file on this Kindle", Added: now, File: rel})
		at = len(l) - 1
	}
	if err := f.writeCache(l[at].ID, body); err != nil {
		return err
	}
	l[at].Error, l[at].Updated = "", now
	f.save(l)
	f.rebuildLocked()
	return nil
}

// FileGone: that calendar's file was put aside or has another name.
func (f *Feeds) FileGone(rel string) {
	for _, x := range f.list() {
		if x.File == rel {
			_ = f.Remove(x.ID)
		}
	}
}

// Update renames a feed or turns it on or off.
func (f *Feeds) Update(id string, name *string, on *bool) (calFeed, error) {
	f.mu.Lock()
	defer f.mu.Unlock()
	l := f.list()
	for i := range l {
		if l[i].ID != id {
			continue
		}
		if name != nil {
			n := strings.TrimSpace(*name)
			if n == "" {
				return calFeed{}, errors.New("Give the calendar a name")
			}
			if utf8.RuneCountInString(n) > 40 {
				n = string([]rune(n)[:40])
			}
			l[i].Name = n
		}
		if on != nil {
			l[i].On = *on
		}
		f.save(l)
		f.rebuildLocked()
		return l[i], nil
	}
	return calFeed{}, errors.New("No such calendar")
}

// Remove unsubscribes: the address, the cache and the events go.
func (f *Feeds) Remove(id string) error {
	f.mu.Lock()
	defer f.mu.Unlock()
	l := f.list()
	out := l[:0]
	found := false
	for _, x := range l {
		if x.ID == id {
			found = true
			continue
		}
		out = append(out, x)
	}
	if !found {
		return errors.New("No such calendar")
	}
	_ = f.k.Secrets.Set(feedSecret(id), nil)
	_ = os.Remove(filepath.Join(f.cacheDir(), id+".ics"))
	f.save(out)
	f.rebuildLocked()
	return nil
}

// Refresh fetches the feeds that are due (all of them when force), then
// rebuilds the events. Feeds that fail keep their last copy and say why.
func (f *Feeds) Refresh(force bool) []calFeed {
	f.mu.Lock()
	defer f.mu.Unlock()
	l := f.list()
	hours := f.k.Settings.Float("calendar.feedHours")
	if hours <= 0 {
		hours = 3
	}
	every := time.Duration(hours * float64(time.Hour))
	if every < 15*time.Minute {
		every = 15 * time.Minute
	}
	online := f.k.Dev.Status().Online
	changed := false
	for i := range l {
		fd := &l[i]
		if !fd.On || (!force && ageOf(time.UnixMilli(fd.Updated)) < every) {
			continue
		}
		u, _ := f.k.Secrets.Get(feedSecret(fd.ID)).(string)
		switch {
		case fd.File != "":
			if body, _, err := f.readFile(fd.File); err != nil {
				fd.Error = err.Error()
			} else if err := f.writeCache(fd.ID, body); err != nil {
				fd.Error = err.Error()
			} else {
				fd.Error, fd.Updated = "", time.Now().UnixMilli()
			}
		case u == "":
			fd.Error = "Its address isn’t on this Kindle (backups leave it out): remove it and add it again"
		case !online:
			if force {
				fd.Error = "The Kindle is offline"
			}
		default:
			body, _, err := f.fetch(u)
			if err == nil {
				err = f.writeCache(fd.ID, body)
			}
			if err != nil {
				fd.Error = err.Error()
			} else {
				fd.Error, fd.Updated = "", time.Now().UnixMilli()
			}
		}
		changed = true
	}
	if changed {
		f.save(l)
	}
	f.rebuildLocked()
	return f.list()
}

// Rebuild re-expands the cached feeds (after a time zone change).
func (f *Feeds) Rebuild() {
	f.mu.Lock()
	defer f.mu.Unlock()
	f.rebuildLocked()
}

// rebuildLocked expands every enabled feed's cached copy into feedEvents;
// f.mu must be held.
func (f *Feeds) rebuildLocked() {
	loc := f.k.zone()
	now := f.k.now().In(loc)
	today := time.Date(now.Year(), now.Month(), now.Day(), 0, 0, 0, 0, loc)
	from, to := today.AddDate(0, 0, -feedBack), today.AddDate(0, 0, feedAhead)
	l := f.list()
	all := []feedEvent{}
	for i := range l {
		fd := &l[i]
		if !fd.On {
			fd.Count = 0
			continue
		}
		file, err := os.Open(filepath.Join(f.cacheDir(), fd.ID+".ics"))
		if err != nil {
			fd.Count = 0
			continue
		}
		cal, err := ParseICS(file, loc)
		file.Close()
		if err != nil {
			fd.Count = 0
			continue
		}
		occ := cal.Expand(from, to, loc, feedMaxEach)
		n := 0
		for _, o := range occ {
			if len(all) >= feedMaxTotal {
				break
			}
			if o.End.After(today) || !o.Start.Before(today) {
				n++ // upcoming (or still going on)
			}
			evs := occurrenceDays(o, fd.ID)
			for _, e := range evs {
				if e.Date >= from.Format("2006-01-02") && e.Date < to.Format("2006-01-02") {
					all = append(all, e)
				}
			}
		}
		fd.Count = n
	}
	b, _ := json.Marshal(all)
	_ = f.k.KV.Put("calendar", "feedEvents", b)
	f.built = today.Format("2006-01-02")
	f.save(l)
	f.k.Events.Publish("kv", map[string]any{"app": "calendar", "key": "feedEvents", "by": "kernel"})
	f.k.Notify.Poke()
}

// occurrenceDays turns one occurrence into the Calendar's day entries: a
// timed event on its start day (with its end time when it ends that day or
// in the small hours after), an all-day or day-long one on every day it
// covers.
func occurrenceDays(o icsOccurrence, feed string) []feedEvent {
	e := o.Event
	title := e.Summary
	if title == "" {
		title = "Busy"
	}
	notes := e.Description
	if utf8.RuneCountInString(notes) > 2000 {
		notes = string([]rune(notes)[:2000]) + "…"
	}
	h := sha1.Sum([]byte(feed + "\x00" + e.UID + "\x00" + o.Start.Format(time.RFC3339) + "\x00" + title))
	base := feedEvent{Title: title, Repeat: "none", Location: e.Location, Notes: notes, Feed: feed, ReadOnly: true}
	id := "f" + hex.EncodeToString(h[:6])
	var out []feedEvent
	day := func(t time.Time) time.Time { return time.Date(t.Year(), t.Month(), t.Day(), 0, 0, 0, 0, t.Location()) }
	if o.AllDay || o.End.Sub(o.Start) >= 24*time.Hour {
		last := o.End
		if !o.AllDay && last.Equal(day(last)) {
			last = last.Add(-time.Minute) // ends at midnight: not that day
		}
		if o.AllDay {
			last = last.AddDate(0, 0, -1) // DTEND of a date is exclusive
		}
		i := 0
		for d := day(o.Start); !d.After(day(last)) && i < 62; d = d.AddDate(0, 0, 1) {
			ev := base
			ev.ID, ev.Date, ev.AllDay = fmt.Sprintf("%s-%d", id, i), d.Format("2006-01-02"), true
			out = append(out, ev)
			i++
		}
		if len(out) == 0 { // zero-length all-day
			ev := base
			ev.ID, ev.Date, ev.AllDay = id, o.Start.Format("2006-01-02"), true
			out = append(out, ev)
		}
		return out
	}
	ev := base
	ev.ID, ev.Date, ev.Time = id, o.Start.Format("2006-01-02"), o.Start.Format("15:04")
	if o.End.After(o.Start) {
		ev.End = o.End.Format("15:04")
	}
	return []feedEvent{ev}
}

// Run keeps feeds fresh and the event window current.
func (f *Feeds) Run() {
	time.Sleep(20 * time.Second)
	for {
		f.mu.Lock()
		stale := f.built != f.k.now().Format("2006-01-02")
		f.mu.Unlock()
		if len(f.list()) > 0 || stale {
			f.Refresh(false)
		}
		time.Sleep(10 * time.Minute)
	}
}

func (k *Kernel) feedRoutes(mux *routeMux) {
	mux.HandleFunc("/api/calendar/feeds", func(w http.ResponseWriter, r *http.Request) {
		switch r.Method {
		case http.MethodGet:
			writeJSON(w, k.Feeds.list())
		case http.MethodPost:
			var in struct{ URL, Name string }
			if err := readJSON(r, &in); err != nil {
				writeErr(w, 400, err)
				return
			}
			fd, err := k.Feeds.Add(in.URL, in.Name)
			if err != nil {
				writeErr(w, 400, err)
				return
			}
			writeJSON(w, fd)
		default:
			writeErr(w, 405, errors.New("GET or POST"))
		}
	})
	// a calendar file on the Kindle (Files opens an .ics so)
	mux.HandleFunc("/api/calendar/feeds/file", func(w http.ResponseWriter, r *http.Request) {
		var in struct{ Path string }
		if r.Method != http.MethodPost || readJSON(r, &in) != nil || in.Path == "" {
			writeErr(w, 400, errors.New("POST a path"))
			return
		}
		if err := k.Feeds.File(in.Path); err != nil {
			writeErr(w, 400, err)
			return
		}
		for _, x := range k.Feeds.list() {
			if x.File == in.Path {
				writeJSON(w, x)
				return
			}
		}
		writeErr(w, 500, errors.New("No such calendar"))
	})
	mux.HandleFunc("/api/calendar/feeds/refresh", func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodPost {
			writeErr(w, 405, errors.New("POST only"))
			return
		}
		writeJSON(w, k.Feeds.Refresh(true))
	})
	mux.HandleFunc("/api/calendar/feeds/", func(w http.ResponseWriter, r *http.Request) {
		id := strings.TrimPrefix(r.URL.Path, "/api/calendar/feeds/")
		if id == "" || strings.Contains(id, "/") {
			writeErr(w, 404, errors.New("No such calendar"))
			return
		}
		switch r.Method {
		case http.MethodPost, http.MethodPut:
			var in struct {
				Name *string `json:"name"`
				On   *bool   `json:"on"`
			}
			if err := readJSON(r, &in); err != nil {
				writeErr(w, 400, err)
				return
			}
			fd, err := k.Feeds.Update(id, in.Name, in.On)
			if err != nil {
				writeErr(w, 404, err)
				return
			}
			writeJSON(w, fd)
		case http.MethodDelete:
			if err := k.Feeds.Remove(id); err != nil {
				writeErr(w, 404, err)
				return
			}
			writeJSON(w, map[string]bool{"ok": true})
		default:
			writeErr(w, 405, errors.New("POST or DELETE"))
		}
	})
}
