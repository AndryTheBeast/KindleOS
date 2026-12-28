package main

import (
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"os"
	"sort"
	"strconv"
	"strings"
	"sync"
	"time"
)

// The pet's quiet suggestions (item 75, its helper): something it noticed in
// its owner's own things, said once, where its owner already looks at it (the
// empty "Ask <name>" page) and nowhere else: no notice, no badge, no wake-up,
// nothing on the lock screen. One a day at most, each one only once, and each
// kind can be told "Not this kind again" (Settings › Companion has a switch
// for each, so a kind comes back the same way). It does nothing itself: the
// row under its line opens the place, and its owner does the rest.
//
// By rules, from what is on this Kindle; nothing is asked of a model and
// nothing leaves the Kindle. Nothing of an app behind the App lock, and in the
// Kids profile only what opens one of the child's own apps.
//
//	GET  /api/pet/tip                    {tip}: a look, nothing is kept
//	GET  /api/pet/tip?places=1           {places, kinds}: where each kind leads
//	POST /api/pet/tip {what: "show"}     {tip}: the day's one, kept as shown
//	POST /api/pet/tip {what: "done", id} taken or put away: none more today
//
// What was shown is kept in the pet's own KV ("pet/tips"), so it goes with it
// when it leaves, and into a backup with the rest.

// petTipKinds: every kind, in the order they are looked for (the first that
// holds is the day's). Settings › Companion lists them by these names
// (ui/js/apps/settings.js, TIP_KINDS).
var petTipKinds = []string{"alarm", "overdue", "habit", "book", "journal", "backup"}

// petTipPlaces: where each kind's row leads, and its icon. The Self-test
// opens every one and looks at what it finds ("Companion helps"): a place
// that isn't there would be a row that opens nothing.
var petTipPlaces = map[string]petTip{
	"alarm":   {Icon: "alarm", App: "clock", Params: map[string]any{"tab": "alarm"}},
	"overdue": {Icon: "todo", App: "todo"},    // and the task's id
	"habit":   {Icon: "habit", App: "habits"}, //
	"book":    {Icon: "book", App: "library"}, // and the book to open
	"journal": {Icon: "journal", App: "journal"},
	"backup":  {Icon: "download", App: "settings", Params: map[string]any{"section": "backup"}},
}

// petTipOf is a suggestion of that kind: its place, with what this one adds to it.
func petTipOf(kind, id, line, title, sub string, more map[string]any) petTip {
	pl := petTipPlaces[kind]
	t := petTip{ID: kind + ":" + id, Kind: kind, Line: line, Icon: pl.Icon, Title: title, Sub: sub, App: pl.App}
	if len(pl.Params)+len(more) > 0 {
		t.Params = map[string]any{}
		for k, v := range pl.Params {
			t.Params[k] = v
		}
		for k, v := range more {
			t.Params[k] = v
		}
	}
	return t
}

const (
	petTipEarly    = "09:30" // an event before this, tomorrow, is an early start
	petTipFromHour = 15      // from when tomorrow is spoken of
	petTipWaited   = 3       // days a task is past its day before it is named
	petTipBookDays = 3       // days a book lies before it is named
	petTipPageDays = 7       // days without a page in the journal
	petTipBackDays = 14      // days without a backup, with the daily one off
	petTipsKeep    = 200     // of what was shown, so many are remembered
)

type petTip struct {
	ID     string         `json:"id"`
	Kind   string         `json:"kind"`
	Line   string         `json:"line"`  // what it says
	Icon   string         `json:"icon"`  // the row under its line
	Title  string         `json:"title"` //
	Sub    string         `json:"sub"`   //
	App    string         `json:"app"`   // what the row opens
	Params map[string]any `json:"params,omitempty"`
}

// petTipsKept is what "pet/tips" holds.
type petTipsKept struct {
	Day   string            `json:"day,omitempty"`   // the day of the one shown last
	ID    string            `json:"id,omitempty"`    // and which
	Kind  string            `json:"kind,omitempty"`  // and of which kind: not the same two days running
	Done  bool              `json:"done,omitempty"`  // taken or put away: none more that day
	Shown map[string]string `json:"shown,omitempty"` // each one's day: never twice
}

var petTipMu sync.Mutex

// tipsMode puts the suggestions aside or back (the test clock's): a test of
// something else finds its Ask page the same on every day.
func (p *petKeeper) tipsMode(on *bool, reset bool) {
	p.mu.Lock()
	defer p.mu.Unlock()
	if reset {
		p.noTips = false
	}
	if on != nil {
		p.noTips = !*on
	}
}

// mayOpen: the app is one whoever holds the Kindle may open (not behind the
// App lock, and in the Kids profile one of the child's own).
func (k *Kernel) mayOpen(app string) bool {
	if k.lockedApp(app) {
		return false
	}
	if !k.kidsOn() {
		return true
	}
	for _, a := range k.kidsApps() {
		if a == app {
			return true
		}
	}
	return false
}

// hm is an hour as the owner's clock says it: "08:00", or "8:00 AM".
func (k *Kernel) hm(s string) string {
	if k.Settings.Bool("clock24h", true) {
		return s
	}
	if t, err := time.Parse("15:04", s); err == nil {
		return t.Format("3:04 PM")
	}
	return s
}

func petTipDay(t time.Time) string { return strconv.Itoa(t.Day()) + " " + t.Month().String() }

func petTipCut(s string, n int) string {
	r := []rune(strings.TrimSpace(s))
	if len(r) <= n {
		return string(r)
	}
	return strings.TrimSpace(string(r[:n-1])) + "…"
}

// petBookTip: the book read last lies since three days or more (and not for
// months: that one was put down), somewhere between its first and last pages.
// Not the simulator's samples, which are no files.
func petBookTip(b ReadingBook, now time.Time) *petTip {
	if b.LastRead <= 0 || b.Source == "sample" || strings.TrimSpace(b.Title) == "" || b.Path == "" || b.Percent < 1 || b.Percent >= 98 {
		return nil
	}
	lay := int(now.Sub(time.UnixMilli(b.LastRead)).Hours() / 24)
	if lay < petTipBookDays || lay > 60 {
		return nil
	}
	pc := strconv.Itoa(int(b.Percent+0.5)) + " %"
	t := petTipOf("book", b.Path+":"+time.UnixMilli(b.LastRead).In(now.Location()).Format(petDay),
		"“"+petTipCut(b.Title, 48)+"” is waiting at "+pc+". A page or two?",
		petTipCut(b.Title, 60), "Library · "+pc+" read · opened last "+strconv.Itoa(lay)+" days ago",
		// (as Today opens the book in hand: the reader alone, Back returns here)
		map[string]any{"open": map[string]any{"path": b.Path, "title": b.Title}, "only": true})
	return &t
}

// tipsNow is everything it could say now, in the kinds' order.
func (p *petKeeper) tipsNow(now time.Time) []petTip {
	k := p.k
	var out []petTip
	today := now.Format(petDay)

	// an early day tomorrow, and no alarm that rings before it
	if now.Hour() >= petTipFromHour && k.Alarms != nil && k.mayOpen("clock") && k.mayOpen("calendar") {
		tom := now.AddDate(0, 0, 1)
		first, what := "", ""
		for _, e := range k.shownEvents() {
			if e.AllDay || e.Time == "" || e.Time >= petTipEarly || !e.occursOn(tom) || strings.TrimSpace(e.Title) == "" {
				continue
			}
			if first == "" || e.Time < first {
				first, what = e.Time, e.Title
			}
		}
		if hm, err := time.Parse("15:04", first); first != "" && err == nil {
			midnight := time.Date(tom.Year(), tom.Month(), tom.Day(), 0, 0, 0, 0, now.Location())
			at := midnight.Add(time.Duration(hm.Hour())*time.Hour + time.Duration(hm.Minute())*time.Minute)
			rings := false
			for _, al := range k.Alarms.list() {
				if r := nextRing(al, midnight.Add(-time.Second)); !r.IsZero() && !r.After(at) {
					rings = true
				}
			}
			if !rings {
				out = append(out, petTipOf("alarm", tom.Format(petDay),
					"Tomorrow starts early: "+petTipCut(what, 40)+" at "+k.hm(first)+", and no alarm is set for the morning.",
					"Set an alarm", "Clock · none rings before "+k.hm(first), nil))
			}
		}
	}

	// a task that has waited past its day
	if k.mayOpen("todo") {
		var tasks []struct {
			ID   any    `json:"id"`
			Text string `json:"text"`
			Done bool   `json:"done"`
			Due  string `json:"due"`
		}
		_ = k.KV.GetInto("todo", "items", &tasks)
		limit := now.AddDate(0, 0, -petTipWaited).Format(petDay)
		var late []int
		for i, t := range tasks {
			if t.Done || t.Due == "" || t.Due > limit || strings.TrimSpace(t.Text) == "" || t.ID == nil {
				continue
			}
			if _, err := time.Parse(petDay, t.Due); err != nil {
				continue
			}
			late = append(late, i)
		}
		// (the one that has waited longest first; each is named once, so the next day's is the next)
		sort.SliceStable(late, func(i, j int) bool { return tasks[late[i]].Due < tasks[late[j]].Due })
		if len(late) > 5 {
			late = late[:5]
		}
		for _, i := range late {
			t := tasks[i]
			due, _ := time.Parse(petDay, t.Due)
			out = append(out, petTipOf("overdue", fmt.Sprint(t.ID),
				"“"+petTipCut(t.Text, 48)+"” has waited since "+petTipDay(due)+". Shall we look at it?",
				petTipCut(t.Text, 60), "To-Do · due "+petTipDay(due), map[string]any{"id": t.ID}))
		}
	}

	// a habit kept six days running, and not yet today: one more makes a week
	if k.mayOpen("habits") {
		var items []struct {
			ID   any            `json:"id"`
			Name string         `json:"name"`
			Log  map[string]any `json:"log"`
		}
		_ = k.KV.GetInto("habits", "items", &items)
		kept := func(lg map[string]any, d string) bool {
			switch x := lg[d].(type) {
			case bool:
				return x
			case float64:
				return x > 0
			}
			return false
		}
		for _, it := range items {
			if strings.TrimSpace(it.Name) == "" || it.ID == nil || kept(it.Log, today) {
				continue
			}
			run := 0
			for run < 8 && kept(it.Log, now.AddDate(0, 0, -run-1).Format(petDay)) {
				run++
			}
			if run != 6 {
				continue
			}
			out = append(out, petTipOf("habit", fmt.Sprint(it.ID)+":"+today,
				"Six days of “"+petTipCut(it.Name, 40)+"” in a row. Today makes it a week.",
				petTipCut(it.Name, 60), "Habits · 6 days in a row", nil))
			break
		}
	}

	// the book in hand, left lying
	if k.Reading != nil && k.mayOpen("library") {
		if rep := k.Reading.Report(); len(rep.Books) > 0 {
			if tip := petBookTip(rep.Books[0], now); tip != nil {
				out = append(out, *tip)
			}
		}
	}

	// a journal that is kept, and has had no page for a week
	if k.mayOpen("journal") {
		var entries map[string]any
		_ = k.KV.GetInto("journal", "entries", &entries)
		last := ""
		for d := range entries {
			if _, err := time.Parse(petDay, d); err == nil && d <= today && d > last {
				last = d
			}
		}
		if last != "" {
			t, _ := time.ParseInLocation(petDay, last, now.Location())
			if gap := int(now.Sub(t).Hours() / 24); gap >= petTipPageDays && gap <= 45 {
				out = append(out, petTipOf("journal", last,
					"Your journal’s last page is from "+petTipDay(t)+". A line about today?",
					"Write today’s page", "Journal · the last one is from "+petTipDay(t), nil))
			}
		}
	}

	// the daily backup is off, and the last one is old
	if !k.Settings.Bool("autoBackup", true) && k.mayOpen("settings") {
		// (by the files' own dates: nothing of a backup is read for this)
		var newest time.Time
		if ents, err := os.ReadDir(k.backupDir()); err == nil {
			for _, e := range ents {
				if e.IsDir() || !validBackupName(e.Name()) {
					continue
				}
				if fi, err := e.Info(); err == nil && fi.ModTime().After(newest) {
					newest = fi.ModTime()
				}
			}
		}
		line := ""
		switch {
		case newest.IsZero():
			line = "Daily backups are off, and nothing is backed up yet."
		case k.now().Sub(newest) >= petTipBackDays*24*time.Hour:
			line = "Daily backups are off, and the last one is from " + petTipDay(newest.In(now.Location())) + "."
		}
		if line != "" {
			out = append(out, petTipOf("backup", now.Format("2006-01"), line,
				"Backup & restore", "Settings · make one, or switch the daily one on", nil))
		}
	}
	return out
}

// tip is the day's suggestion, or nil. show: it is being shown, which is kept
// (that it was today's, and that it never comes again).
func (p *petKeeper) tip(show bool) *petTip {
	k := p.k
	p.mu.Lock()
	off := p.noTips
	p.mu.Unlock()
	if off || !k.Settings.Bool("pet.suggest", true) || p.quiet() || k.lockedApp("pet") {
		return nil
	}
	// (an egg knows nothing yet, and asleep it says nothing)
	g := p.glance(0)
	if g == nil || g.Egg || g.Asleep {
		return nil
	}
	petTipMu.Lock()
	defer petTipMu.Unlock()
	now := p.now()
	today := now.Format(petDay)
	var kept petTipsKept
	_ = k.KV.GetInto("pet", "tips", &kept)
	if kept.Day == today && kept.Done {
		return nil
	}
	// Not the same kind two days running where another has something to say
	// (a list of late tasks is not read out day by day); an early day
	// tomorrow is said whatever yesterday's was.
	all := p.tipsNow(now)
	sort.SliceStable(all, func(i, j int) bool {
		again := func(c petTip) bool { return c.Kind == kept.Kind && c.Kind != "alarm" && kept.Day != today }
		return !again(all[i]) && again(all[j])
	})
	var pick *petTip
	for _, c := range all {
		if !k.Settings.Bool("pet.suggestKinds."+c.Kind, true) {
			continue
		}
		if kept.Day == today { // the day has its one: that, while it still holds, and no other
			if c.ID == kept.ID {
				c := c
				pick = &c
				break
			}
			continue
		}
		if _, was := kept.Shown[c.ID]; was {
			continue
		}
		c := c
		pick = &c
		break
	}
	if pick == nil || !show || kept.Day == today {
		return pick
	}
	kept.Day, kept.ID, kept.Kind, kept.Done = today, pick.ID, pick.Kind, false
	if kept.Shown == nil {
		kept.Shown = map[string]string{}
	}
	kept.Shown[pick.ID] = today
	// (what repeats by itself must not grow: the oldest are forgotten)
	if len(kept.Shown) > petTipsKeep {
		ids := make([]string, 0, len(kept.Shown))
		for id := range kept.Shown {
			ids = append(ids, id)
		}
		sort.Slice(ids, func(i, j int) bool {
			if kept.Shown[ids[i]] != kept.Shown[ids[j]] {
				return kept.Shown[ids[i]] < kept.Shown[ids[j]]
			}
			return ids[i] < ids[j]
		})
		for _, id := range ids[:len(ids)-petTipsKeep] {
			delete(kept.Shown, id)
		}
	}
	if raw, err := json.Marshal(kept); err == nil {
		_ = k.KV.Put("pet", "tips", raw)
	}
	return pick
}

// tipDone: the day's one was taken or put away; none more today.
func (p *petKeeper) tipDone(id string) {
	petTipMu.Lock()
	defer petTipMu.Unlock()
	var kept petTipsKept
	_ = p.k.KV.GetInto("pet", "tips", &kept)
	if kept.ID != id || kept.Done || kept.Day != p.now().Format(petDay) {
		return
	}
	kept.Done = true
	if raw, err := json.Marshal(kept); err == nil {
		_ = p.k.KV.Put("pet", "tips", raw)
	}
}

func (p *petKeeper) tipRoutes(mux *routeMux) {
	mux.HandleFunc("/api/pet/tip", func(w http.ResponseWriter, r *http.Request) {
		switch r.Method {
		case http.MethodGet:
			// (?places=1: where each kind's row leads, for the Self-test to open)
			if r.URL.Query().Get("places") != "" {
				writeJSON(w, map[string]any{"places": petTipPlaces, "kinds": petTipKinds})
				return
			}
			writeJSON(w, map[string]any{"tip": p.tip(false)})
		case http.MethodPost:
			var in struct {
				What string `json:"what"`
				ID   string `json:"id"`
			}
			if err := readJSON(r, &in); err != nil {
				writeErr(w, 400, err)
				return
			}
			switch in.What {
			case "show":
				writeJSON(w, map[string]any{"tip": p.tip(true)})
			case "done":
				p.tipDone(in.ID)
				writeJSON(w, map[string]any{"ok": true})
			default:
				writeErr(w, 400, errors.New("what: show or done"))
			}
		default:
			writeErr(w, 405, errors.New("GET or POST"))
		}
	})
}
