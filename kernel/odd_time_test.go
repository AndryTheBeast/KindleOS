package main

// Odd things with dates and the clock (docs/BREAK-IT.md, 30 to 34): days at
// the edges of the calendar, events that end before they start or last for
// weeks, a clock that is wrong by a day or by years, another time zone, and
// two alarms at once.

import (
	"fmt"
	"io"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"sync/atomic"
	"testing"
	"time"
)

// askKernelHere calls one of the kernel's own routes, as the pages do.
func askKernelHere(t *testing.T, h http.Handler, method, path, body string) (int, string) {
	t.Helper()
	req := httptest.NewRequest(method, path, strings.NewReader(body))
	req.RemoteAddr = "127.0.0.1:5"
	w := httptest.NewRecorder()
	h.ServeHTTP(w, req)
	return w.Code, strings.TrimSpace(w.Body.String())
}

func oddZone(t *testing.T, name string) *time.Location {
	t.Helper()
	l, err := time.LoadLocation(name)
	if err != nil {
		t.Fatal(err)
	}
	return l
}

// 30: an event in 1900 or 2099, on 29 February, on the days the clock
// changes: on its own day and no other, in every zone (in some of them the
// day the clock changes has no midnight).
func TestOddEventDays(t *testing.T) {
	zones := []string{"UTC", "Europe/Athens", "America/New_York", "Asia/Kathmandu", "Pacific/Auckland", "Australia/Lord_Howe",
		"Africa/Cairo", "America/Santiago", "America/Havana", "Asia/Beirut", "Pacific/Apia"}
	type c struct {
		date, repeat string
		on, off      []string
	}
	cases := []c{
		{"1900-01-01", "none", []string{"1900-01-01"}, []string{"1899-12-31", "1900-01-02", "2000-01-01"}},
		{"2099-12-31", "none", []string{"2099-12-31"}, []string{"2099-12-30", "2100-01-01"}},
		{"1900-02-28", "daily", []string{"1900-02-28", "1900-03-01", "2099-12-31"}, []string{"1900-02-27"}},
		{"1900-01-01", "weekly", []string{"1900-01-08", "2026-12-21", "2099-12-28"}, []string{"1899-12-25", "1900-01-07", "2026-12-22"}}, // Mondays
		{"2024-02-29", "yearly", []string{"2024-02-29", "2028-02-29", "2096-02-29"}, []string{"2023-02-28", "2024-02-28", "2024-03-01", "2028-03-29"}},
		{"2024-02-29", "monthly", []string{"2024-03-29", "2028-02-29"}, []string{"2024-01-29", "2024-03-28", "2024-03-30"}},
		{"2026-03-29", "none", []string{"2026-03-29"}, []string{"2026-03-28", "2026-03-30"}},                                             // Athens: the hour goes
		{"2026-10-25", "daily", []string{"2026-10-25", "2026-10-26"}, []string{"2026-10-24"}},                                            // and comes back
		{"2026-04-24", "weekly", []string{"2026-04-24", "2026-05-01", "2026-12-18"}, []string{"2026-04-23", "2026-04-30", "2026-04-25"}}, // Cairo: 24 April has no midnight
		{"2026-04-24", "monthly", []string{"2026-05-24"}, []string{"2026-05-23", "2026-05-25"}},
		{"2026-04-24", "yearly", []string{"2027-04-24"}, []string{"2027-04-23", "2027-04-25"}},
		{"2026-09-06", "weekly", []string{"2026-09-13"}, []string{"2026-09-12", "2026-09-05"}},  // Santiago
		{"2026-03-08", "monthly", []string{"2026-04-08"}, []string{"2026-04-07", "2026-04-09"}}, // Havana
		{"2026-03-29", "yearly", []string{"2027-03-29"}, []string{"2027-03-28", "2027-03-30"}},  // Beirut
	}
	for _, z := range zones {
		loc := oddZone(t, z)
		for _, x := range cases {
			e := lockEvent{Title: "X", Date: x.date, Repeat: x.repeat}
			for i, list := range [][]string{x.on, x.off} {
				for _, s := range list {
					d, _ := time.Parse("2006-01-02", s)
					// the lock screen asks with the time it is, reminders and the week with noon
					for _, hour := range []int{1, 12, 23} {
						day := time.Date(d.Year(), d.Month(), d.Day(), hour, 30, 0, 0, loc)
						if day.Format("2006-01-02") != s {
							continue // (Samoa has had no 30 December 2011)
						}
						if got := e.occursOn(day); got != (i == 0) {
							t.Errorf("%s: %s (%s) on %s at %d:30: %v", z, x.date, x.repeat, s, hour, got)
						}
					}
				}
			}
		}
	}
	for _, bad := range []string{"", "soon", "2026-02-30", "2026-13-01", "0000-00-00", "29/02/2026", "\x00"} {
		for _, rep := range []string{"none", "daily", "yearly"} {
			if (lockEvent{Title: "X", Date: bad, Repeat: rep}).occursOn(time.Date(2026, 12, 24, 9, 0, 0, 0, time.Local)) {
				t.Errorf("an event with the date %q (%s) is today", bad, rep)
			}
		}
	}
}

// 30: the order of a day, and reminders around midnight, on 29 February and
// in the hour the clock skips or has twice.
func TestOddEventReminders(t *testing.T) {
	k, now := notifyAt(t, time.Date(2026, 12, 24, 9, 0, 0, 0, time.UTC))
	putKV(t, k, "calendar", "events", []map[string]any{
		{"title": "late", "date": "2026-12-24", "time": "23:59", "end": "00:30"},
		{"title": "midnight", "date": "2026-12-24", "time": "00:00", "end": "00:00"},
		{"title": "b nine", "date": "2026-12-24", "time": "09:00"},
		{"title": "A nine", "date": "2026-12-24", "time": "09:00"},
		{"title": "whole", "date": "2026-12-24", "allDay": true, "time": "08:00"},
		{"title": "old", "date": "1900-12-24", "repeat": "yearly", "time": "07:00"},
	})
	var order []string
	for _, e := range k.calendarEvents() {
		if e.occursOn(k.Notify.clock()) {
			order = append(order, e.Title)
		}
	}
	if got := strings.Join(order, ","); got != "whole,midnight,old,A nine,b nine,late" {
		t.Errorf("the order of the day: %s", got)
	}

	for _, x := range []struct {
		zone, date, time string
		at               time.Time // when it starts
	}{
		{"UTC", "2028-02-29", "00:00", time.Date(2028, 2, 29, 0, 0, 0, 0, time.UTC)},
		{"UTC", "2099-12-31", "23:59", time.Date(2099, 12, 31, 23, 59, 0, 0, time.UTC)},
		{"Europe/Athens", "2026-03-29", "02:59", time.Date(2026, 3, 29, 0, 59, 0, 0, time.UTC)}, // the last minute before
		{"Europe/Athens", "2026-03-29", "04:00", time.Date(2026, 3, 29, 1, 0, 0, 0, time.UTC)},  // the first one after
		{"Europe/Athens", "2026-10-25", "05:00", time.Date(2026, 10, 25, 3, 0, 0, 0, time.UTC)},
		{"Africa/Cairo", "2026-04-24", "08:00", time.Date(2026, 4, 24, 5, 0, 0, 0, time.UTC)},
		{"Africa/Cairo", "2026-04-25", "00:00", time.Date(2026, 4, 24, 21, 0, 0, 0, time.UTC)},
	} {
		if err := k.Settings.Set("timezone", x.zone); err != nil {
			t.Fatal(err)
		}
		putKV(t, k, "calendar", "events", []map[string]any{{"title": "E", "date": x.date, "time": x.time}})
		seen := 0
		for m := -3 * 60; m <= 3*60; m++ {
			*now = x.at.Add(time.Duration(m) * time.Minute)
			items, _, _ := k.Notify.List()
			if len(items) > 1 {
				t.Fatalf("%s %s %s: %d reminders of one event: %s", x.zone, x.date, x.time, len(items), ids(items))
			}
			alert := len(items) == 1 && items[0].Alert
			if want := m >= -15 && m < 5; alert != want {
				t.Errorf("%s %s %s: %d minutes from its start, a reminder: %v", x.zone, x.date, x.time, m, alert)
				break
			}
			if alert {
				seen++
				if items[0].When != x.at.UnixMilli() || items[0].Params["date"] != x.date {
					t.Errorf("%s %s %s: the reminder is of %s, on %v", x.zone, x.date, x.time, time.UnixMilli(items[0].When).UTC(), items[0].Params["date"])
					break
				}
			}
		}
		if seen != 20 {
			t.Errorf("%s %s %s: reminded for %d minutes, not 20", x.zone, x.date, x.time, seen)
		}
	}
	// 03:30 on the day it doesn't exist, 03:30 on the day it comes twice: one
	// reminder, within the hour
	_ = k.Settings.Set("timezone", "Europe/Athens")
	for _, x := range []struct {
		date string
		from time.Time
	}{{"2026-03-29", time.Date(2026, 3, 29, 0, 30, 0, 0, time.UTC)}, {"2026-10-25", time.Date(2026, 10, 25, 0, 30, 0, 0, time.UTC)}} {
		putKV(t, k, "calendar", "events", []map[string]any{{"title": "E", "date": x.date, "time": "03:30"}})
		found := map[string]bool{}
		for m := -60; m <= 120; m++ {
			*now = x.from.Add(time.Duration(m) * time.Minute)
			items, _, _ := k.Notify.List()
			for _, it := range items {
				if it.Alert {
					found[fmt.Sprint(it.ID, "@", it.When)] = true
				}
			}
		}
		if len(found) != 1 {
			t.Errorf("03:30 on %s: %d reminders: %v", x.date, len(found), found)
		}
	}
}

// 31: an event of 40 days is on each of them; one that ends before it starts
// is on its own day, or left out, and never breaks the rest.
func TestOddLongEvents(t *testing.T) {
	loc := athens(t)
	src := ics(`BEGIN:VEVENT
UID:forty
SUMMARY:Forty days
DTSTART;VALUE=DATE:20260310
DTEND;VALUE=DATE:20260419
END:VEVENT
BEGIN:VEVENT
UID:hours
SUMMARY:Forty days by the clock
DTSTART;TZID=Europe/Athens:20260310T100000
DTEND;TZID=Europe/Athens:20260419T090000
END:VEVENT
BEGIN:VEVENT
UID:back
SUMMARY:Backwards
DTSTART;TZID=Europe/Athens:20260312T100000
DTEND;TZID=Europe/Athens:20260312T090000
END:VEVENT
BEGIN:VEVENT
UID:backdays
SUMMARY:Backwards by days
DTSTART;VALUE=DATE:20260312
DTEND;VALUE=DATE:20260301
END:VEVENT
BEGIN:VEVENT
UID:after
SUMMARY:After
DTSTART;TZID=Europe/Athens:20260313T100000
DTEND;TZID=Europe/Athens:20260313T110000
END:VEVENT`)
	cal, err := ParseICS(strings.NewReader(src), loc)
	if err != nil {
		t.Fatal(err)
	}
	// from before it starts, and from the middle of it (what Calendar keeps moves on)
	for _, from := range []time.Time{time.Date(2026, 1, 1, 0, 0, 0, 0, loc), time.Date(2026, 4, 1, 0, 0, 0, 0, loc)} {
		days := map[string]map[string]bool{}
		for _, o := range cal.Expand(from, time.Date(2027, 1, 1, 0, 0, 0, 0, loc), loc, 1000) {
			for _, e := range occurrenceDays(o, "f") {
				if days[e.Title] == nil {
					days[e.Title] = map[string]bool{}
				}
				if days[e.Title][e.Date] {
					t.Errorf("%s is twice on %s", e.Title, e.Date)
				}
				days[e.Title][e.Date] = true
				if e.Time != "" && e.End != "" && e.End < e.Time {
					t.Errorf("%s on %s: %s to %s", e.Title, e.Date, e.Time, e.End)
				}
			}
		}
		for i := 0; i < 40; i++ {
			d := time.Date(2026, 3, 10+i, 12, 0, 0, 0, loc)
			if d.Before(from) {
				continue
			}
			for _, name := range []string{"Forty days", "Forty days by the clock"} {
				if name == "Forty days by the clock" && i > 40 {
					continue
				}
				if !days[name][d.Format("2006-01-02")] {
					t.Errorf("%s, looked at from %s: not on its day %d, %s", name, from.Format("2 January"), i+1, d.Format("2006-01-02"))
				}
			}
		}
		if days["Forty days"]["2026-04-19"] || days["Forty days"]["2026-03-09"] {
			t.Error("Forty days is a day too long")
		}
		if from.Month() == time.January {
			if !days["After"]["2026-03-13"] {
				t.Error("the event after the backward ones is gone")
			}
			for _, name := range []string{"Backwards", "Backwards by days"} {
				if n := len(days[name]); n > 1 || n == 1 && !days[name]["2026-03-12"] {
					t.Errorf("%s is on %v", name, days[name])
				}
			}
		}
	}
	// your own events: past midnight, no length, an end that is no time
	k, now := notifyAt(t, time.Date(2026, 12, 24, 22, 50, 0, 0, time.Local))
	putKV(t, k, "calendar", "events", []map[string]any{
		{"title": "party", "date": "2026-12-24", "time": "23:00", "end": "01:00"},
		{"title": "point", "date": "2026-12-24", "time": "23:01", "end": "23:01"},
		{"title": "odd", "date": "2026-12-24", "time": "23:02", "end": "later"},
		{"title": "nothing", "date": "2026-12-24", "time": "25:99", "end": "26:00"},
	})
	for _, at := range []time.Duration{0, 12 * time.Minute} {
		*now = time.Date(2026, 12, 24, 22, 50, 0, 0, time.Local).Add(at)
		items, _, _ := k.Notify.List()
		if len(items) != 3 {
			t.Errorf("%v on: %s", at, ids(items))
		}
	}
}

// 32: the clock is set back a day, stands in 1970 after an empty battery, or
// is a year ahead for a while: no storm of reminders, and what was read stays.
func TestOddWrongClock(t *testing.T) {
	right := time.Date(2026, 12, 24, 9, 0, 0, 0, time.Local)
	k, now := notifyAt(t, right)
	k.Alarms.now = func() time.Time { return *now }
	putKV(t, k, "calendar", "events", []map[string]any{
		{"title": "daily", "date": "2020-01-01", "time": "09:05", "repeat": "daily"},
		{"title": "weekly", "date": "2020-01-02", "time": "09:06", "repeat": "weekly"},
		{"title": "once", "date": "2026-12-24", "time": "09:07"},
	})
	putKV(t, k, "todo", "items", []map[string]any{{"id": "a", "text": "Task", "due": "2026-12-24"}})
	putKV(t, k, "clock", "timer", map[string]any{"state": "run", "total": 600000, "end": right.Add(5 * time.Minute).UnixMilli()})
	putKV(t, k, "clock", "alarms", []alarmDef{{ID: "a1", Time: "07:00", On: true, Level: 5, Days: []int{0, 1, 2, 3, 4, 5, 6}}})
	before, _, _ := k.Notify.List()
	k.Alarms.step()
	for _, x := range []struct {
		name string
		at   time.Time
		max  int
	}{
		{"back a day", right.AddDate(0, 0, -1), 2},
		{"1970", time.Date(1970, 1, 1, 0, 0, 30, 0, time.Local), 0},
		{"a year ahead", right.AddDate(1, 0, 0), 4}, // the task is overdue, the timer is over
		{"right again", right, len(before)},
	} {
		*now = x.at
		items, _, _ := k.Notify.List()
		if len(items) > x.max {
			t.Errorf("%s: %d reminders: %s", x.name, len(items), ids(items))
		}
		if d := k.Alarms.step(); d <= 0 || d > time.Minute {
			t.Errorf("%s: the alarms look again in %v", x.name, d)
		}
		if k.Alarms.Running() {
			t.Errorf("%s: an alarm rings at %s", x.name, x.at)
		}
		if w := k.Alarms.NextWake(); !w.After(x.at) || w.Sub(x.at) > 25*time.Hour {
			t.Errorf("%s: at %s the next alarm is %s", x.name, x.at, w)
		}
	}
	// the same reminders as before, none of them back that were put away
	if err := k.Notify.mark("dismissed", []string{"task:a:2026-12-24"}); err != nil {
		t.Fatal(err)
	}
	for _, at := range []time.Time{right.AddDate(1, 0, 0), time.Date(1970, 1, 1, 0, 0, 30, 0, time.Local)} {
		*now = at
		if err := k.Notify.mark("read", nil); err != nil { // Notifications is opened
			t.Fatal(err)
		}
		*now = right
		if items, _, _ := k.Notify.List(); findNotice(items, "task:a:2026-12-24") != nil {
			t.Errorf("the clock was at %s for a while: a reminder put away is back", at.Format("2006"))
		}
	}
}

// 32: the reading record while the clock is wrong, and once it is right again.
func TestOddWrongClockReading(t *testing.T) {
	today := time.Date(2026, 12, 24, 12, 0, 0, 0, time.UTC)
	const day = "2006-01-02"
	lg := readingLog{}
	for i := 30; i >= 0; i-- { // a month of reading, every day
		d := today.AddDate(0, 0, -i)
		lg.record(d.Format(day), []ReadingBook{{Path: "a.epub", Percent: float64(60 - i)}}, d.AddDate(0, 0, -readingLogDays).Format(day))
	}
	streak, best, _ := streaks(lg.gains(), today)
	if streak != 30 || best != 30 {
		t.Fatalf("a month of reading: %d, best %d", streak, best)
	}
	for _, wrong := range []time.Time{today.AddDate(0, 0, -1), time.Date(1970, 1, 1, 0, 1, 0, 0, time.UTC), today.AddDate(1, 0, 0), today.AddDate(30, 0, 0)} {
		c := readingLog{}
		for d, v := range lg {
			c[d] = map[string]float64{}
			for p, pct := range v {
				c[d][p] = pct
			}
		}
		// what the half-hourly look does while the clock is wrong, then right again
		for _, at := range []time.Time{wrong, today} {
			c.record(at.Format(day), []ReadingBook{{Path: "a.epub", Percent: 60}}, at.AddDate(0, 0, -readingLogDays).Format(day))
		}
		// (a day back, today's pages counted for the day the clock said: that
		// one day may go, the rest of them not)
		if s, b, _ := streaks(c.gains(), today); s < streak-1 || b < best-1 {
			t.Errorf("the clock was at %s for a while: the streak is %d (it was %d), the best %d (it was %d), %d days are left of %d",
				wrong.Format(day), s, streak, b, best, len(c), len(lg))
		}
	}
}

// 32: the clock was ahead when something was fetched, and is right again: it
// counts as old, or it would not be fetched again for all that time.
func TestOddMarksFromTheFuture(t *testing.T) {
	ahead := time.Now().AddDate(1, 0, 0)
	var asked atomic.Int32
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		asked.Add(1)
		switch {
		case strings.HasSuffix(r.URL.Path, ".ics"):
			_, _ = io.WriteString(w, ics("BEGIN:VEVENT\nUID:1\nSUMMARY:X\nDTSTART;VALUE=DATE:20260310\nEND:VEVENT"))
		case strings.HasSuffix(r.URL.Path, ".xml"):
			_, _ = io.WriteString(w, `<rss><channel><title>C</title>`+newsRSS("1", 1, "Body")+`</channel></rss>`)
		case strings.HasSuffix(r.URL.Path, ".json"):
			_, _ = io.WriteString(w, `{"version":1,"name":"R","apps":[]}`)
		default:
			_, _ = io.WriteString(w, `{"result":"success","time_last_update_unix":1766534400,"base_code":"EUR","rates":{"EUR":1,"USD":1.1,"GBP":0.9,"CHF":0.9,"JPY":160,"SEK":11,"NOK":11,"DKK":7,"PLN":4,"CZK":25,"HUF":400}}`)
		}
	}))
	defer srv.Close()

	t.Run("backup", func(t *testing.T) {
		k := newTestKernel(t)
		info, err := k.writeBackup("auto")
		if err != nil {
			t.Fatal(err)
		}
		p := filepath.Join(k.backupDir(), info.Name)
		b, _ := os.ReadFile(p)
		s := strings.Replace(string(b), fmt.Sprint(info.Created), fmt.Sprint(ahead.UnixMilli()), 1)
		if s == string(b) {
			t.Fatal("no time in the backup")
		}
		if err := os.WriteFile(p, []byte(s), 0o644); err != nil {
			t.Fatal(err)
		}
		if !k.autoBackupOnce() {
			t.Error("a backup dated a year from now: no automatic backup is made any more")
		}
	})
	t.Run("store", func(t *testing.T) {
		k := newTestKernel(t)
		_ = k.Settings.Set("store", map[string]any{"registry": srv.URL + "/registry.json"})
		if _, err := k.Store.Catalog(true); err != nil {
			t.Fatal(err)
		}
		k.Store.cache.FetchedAt = ahead.Unix()
		n := asked.Load()
		if _, err := k.Store.Catalog(false); err != nil || asked.Load() == n {
			t.Errorf("a catalogue fetched a year from now isn’t fetched again (%v)", err)
		}
	})
	t.Run("calendar", func(t *testing.T) {
		k := newTestKernel(t)
		k.Drop.client = &http.Client{Timeout: 5 * time.Second}
		_ = k.Secrets.Set(feedSecret("f1"), srv.URL+"/a.ics")
		k.Feeds.save([]calFeed{{ID: "f1", Name: "F", On: true, Updated: ahead.UnixMilli()}})
		n := asked.Load()
		k.Feeds.Refresh(false)
		if asked.Load() == n {
			t.Error("a subscription fetched a year from now isn’t refreshed any more")
		}
	})
	t.Run("news", func(t *testing.T) {
		k := newTestKernel(t)
		k.Web.client = &http.Client{Timeout: 5 * time.Second, Transport: safeTransport(true)}
		_ = k.Settings.Set("news", map[string]any{"ahead": false})
		f, err := k.News.Add(srv.URL+"/feed.xml", "")
		if err != nil {
			t.Fatal(err)
		}
		k.News.change(f.ID, func(f *newsFeed) { f.Updated = ahead.UnixMilli() })
		n := asked.Load()
		k.News.Refresh(false)
		if asked.Load() == n {
			t.Error("a site fetched a year from now isn’t looked at any more")
		}
	})
	t.Run("rates", func(t *testing.T) {
		k := newTestKernel(t)
		k.Drop.client = &http.Client{Timeout: 5 * time.Second}
		k.ext = map[string]string{"rates": srv.URL, "ratesecb": srv.URL}
		r, err := k.ratesFetch()
		if err != nil {
			t.Fatal(err)
		}
		r.At = ahead.UnixMilli()
		if err := writeFileAtomic(k.ratesFile(), []byte(mustJSON(r)), 0o644); err != nil {
			t.Fatal(err)
		}
		n := asked.Load()
		if _, err := k.ratesFetch(); err != nil || asked.Load() == n {
			t.Errorf("rates fetched a year from now aren’t asked for again (%v)", err)
		}
	})
}

// 32: kosd starts again after the clock was set back. The numbers of its
// events go on from the time, so the open page asks for what comes after a
// number that is still far away: it must hear at once what happens now.
func TestOddEventsAfterTheClockWentBack(t *testing.T) {
	b := NewEventBus()
	since := b.next + 24*3600*1000 // the page's last event, from the day that is gone
	b.Publish("alarm", "rings")
	got := make(chan string, 1)
	go func() {
		w := httptest.NewRecorder()
		b.Handle(w, httptest.NewRequest("GET", fmt.Sprintf("/api/events?since=%d", since), nil))
		got <- w.Body.String()
	}()
	select {
	case body := <-got:
		if !strings.Contains(body, `"last"`) {
			t.Errorf("the answer: %s", body)
		}
	case <-time.After(2 * time.Second):
		t.Error("the page asks for what comes after a number from tomorrow, and hears nothing of the alarm that rings now")
	}
}

// 33: another time zone while a timer runs. The timer ends when it should,
// and says the time it ended in the new zone.
func TestOddZoneWhileATimerRuns(t *testing.T) {
	start := time.Date(2026, 12, 24, 9, 0, 0, 0, time.UTC)
	for _, z := range []string{"system", "UTC", "Pacific/Kiritimati", "Pacific/Pago_Pago", "Asia/Kathmandu", "Nowhere/Atall"} {
		k, now := notifyAt(t, start)
		_ = k.Settings.Set("timezone", "Europe/Athens")
		end := start.Add(10 * time.Minute)
		putKV(t, k, "clock", "timer", map[string]any{"state": "run", "total": 600000, "end": end.UnixMilli()})
		*now = start.Add(5 * time.Minute)
		_ = k.Settings.Set("timezone", z)
		if items, _, next := k.Notify.List(); len(items) != 0 || !next.Equal(end) {
			t.Errorf("%s: halfway: %s, the next change %s", z, ids(items), next.UTC())
		}
		*now = end.Add(-time.Second)
		if items, _, _ := k.Notify.List(); len(items) != 0 {
			t.Errorf("%s: a second early: %s", z, ids(items))
		}
		*now = end
		items, _, _ := k.Notify.List()
		if len(items) != 1 || !items[0].Alert {
			t.Errorf("%s: at its end: %s", z, ids(items))
			continue
		}
		if loc := k.Location(); loc != nil && !strings.Contains(items[0].Body, end.In(loc).Format("15:04")) {
			t.Errorf("%s: %s", z, items[0].Body)
		}
	}
}

// 33: an alarm is at that time by the Kindle's clock on the screen, which
// follows the time zone in Settings, as the calendar's reminders do.
func TestOddAlarmInTheZoneOfSettings(t *testing.T) {
	k, now := alarmKernel(t, time.Date(2026, 12, 24, 0, 0, 0, 0, time.UTC))
	putKV(t, k, "clock", "alarms", []alarmDef{{ID: "a1", Time: "07:00", On: true, Level: 5}})
	for _, z := range []string{"Europe/Athens", "Asia/Tokyo", "America/New_York"} {
		_ = k.Settings.Set("timezone", z)
		loc := oddZone(t, z)
		w := k.Alarms.NextWake()
		if got := w.In(loc).Format("15:04"); got != "07:00" || !w.After(*now) {
			t.Errorf("%s: the alarm of 07:00 rings when the Kindle’s clock says %s", z, got)
		}
	}
}

// oddRings lets the clock run from now to end and stops every alarm that
// rings after `keep`, as somebody pressing Stop on the screen does. It gives
// each ring as "id at".
func oddRings(t *testing.T, k *Kernel, now *time.Time, end time.Time, keep time.Duration) []string {
	t.Helper()
	h := k.Routes()
	var out []string
	since := time.Time{}
	last := ""
	for ; now.Before(end); *now = now.Add(5 * time.Second) {
		k.Alarms.step()
		k.Alarms.mu.Lock()
		r := k.Alarms.active
		id, ring := "", false
		if r != nil {
			id, ring = r.ID, r.State == "ring"
		}
		k.Alarms.mu.Unlock()
		if !ring {
			last = ""
			continue
		}
		if id != last {
			last, since = id, *now
			out = append(out, id+" "+now.Format("15:04"))
		}
		if now.Sub(since) >= keep {
			if code, body := askKernelHere(t, h, "POST", "/api/alarm/stop", "{}"); code != 200 {
				t.Fatalf("Stop: %d %s", code, body)
			}
			_, body := askKernelHere(t, h, "GET", "/api/alarm", "")
			if strings.Contains(body, `"active":{"id":"`+id+`"`) {
				t.Fatalf("Stop left %s ringing: %s", id, body)
			}
			last = ""
		}
	}
	return out
}

// 34: two alarms in the same minute, an alarm while another rings (or while
// its light rises): each rings, and Stop stops the one that is shown.
func TestOddTwoAlarms(t *testing.T) {
	day := []int{0, 1, 2, 3, 4, 5, 6}
	at := func(h, m int) time.Time { return time.Date(2026, 12, 24, h, m, 0, 0, time.Local) }
	for _, x := range []struct {
		name   string
		alarms []alarmDef
		want   []string // who rings, in any order
	}{
		{"both at 07:00", []alarmDef{{ID: "a", Time: "07:00", On: true, Level: 5, Days: day}, {ID: "b", Time: "07:00", On: true, Level: 5, Days: day}}, []string{"a", "b"}},
		{"both at 07:00, once", []alarmDef{{ID: "a", Time: "07:00", On: true, Level: 5}, {ID: "b", Time: "07:00", On: true, Level: 5}}, []string{"a", "b"}},
		{"07:00 and, while it rings, 07:01", []alarmDef{{ID: "a", Time: "07:00", On: true, Level: 5, Days: day}, {ID: "b", Time: "07:01", On: true, Level: 5}}, []string{"a", "b"}},
		{"06:50 while the light rises for 07:00", []alarmDef{{ID: "a", Time: "07:00", On: true, Sunrise: 20, Level: 5, Days: day}, {ID: "b", Time: "06:50", On: true, Level: 5}}, []string{"a", "b"}},
		{"far apart", []alarmDef{{ID: "a", Time: "07:00", On: true, Level: 5}, {ID: "b", Time: "07:30", On: true, Level: 5}}, []string{"a", "b"}},
	} {
		k, now := alarmKernel(t, at(6, 30))
		putKV(t, k, "clock", "alarms", x.alarms)
		rang := oddRings(t, k, now, at(7, 40), 2*time.Minute)
		n := map[string]int{}
		for _, s := range rang {
			n[strings.Fields(s)[0]]++
		}
		for _, id := range x.want {
			if n[id] != 1 {
				t.Errorf("%s: alarm %q rang %d times (what rang: %v)", x.name, id, n[id], rang)
			}
		}
		// a once-only alarm is off when it has rung
		for _, al := range k.Alarms.list() {
			if len(al.Days) == 0 && al.On && n[al.ID] > 0 {
				t.Errorf("%s: %q has rung and is still on", x.name, al.ID)
			}
		}
	}
	// the one that rings is snoozed; the other rings meanwhile; both come
	k, now := alarmKernel(t, at(6, 59))
	putKV(t, k, "clock", "alarms", []alarmDef{{ID: "a", Time: "07:00", On: true, Level: 5}, {ID: "b", Time: "07:05", On: true, Level: 5}})
	h := k.Routes()
	k.Alarms.step()
	*now = at(7, 0)
	k.Alarms.step()
	if code, body := askKernelHere(t, h, "POST", "/api/alarm/snooze", "{}"); code != 200 {
		t.Fatalf("snooze: %d %s", code, body)
	}
	if got := strings.Join(oddRings(t, k, now, at(7, 30), time.Minute), ", "); got != "b 07:05, a 07:09" {
		t.Errorf("a snoozed until 07:09, b at 07:05: %s", got)
	}
}
