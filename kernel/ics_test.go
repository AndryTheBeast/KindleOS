package main

import (
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"sync/atomic"
	"testing"
	"time"
)

func athens(t *testing.T) *time.Location {
	l, err := time.LoadLocation("Europe/Athens")
	if err != nil {
		t.Fatal(err)
	}
	return l
}

func ics(body string) string {
	return "BEGIN:VCALENDAR\r\nVERSION:2.0\r\nX-WR-CALNAME:Test\r\n" + strings.ReplaceAll(strings.TrimSpace(body), "\n", "\r\n") + "\r\nEND:VCALENDAR\r\n"
}

// expand parses and lists occurrences as "2026-01-05 09:00-10:00 Title".
func expand(t *testing.T, src string, from, to time.Time) []string {
	t.Helper()
	cal, err := ParseICS(strings.NewReader(src), from.Location())
	if err != nil {
		t.Fatal(err)
	}
	var out []string
	for _, o := range cal.Expand(from, to, from.Location(), 1000) {
		if o.AllDay {
			out = append(out, o.Start.Format("2006-01-02")+" all-day "+o.Event.Summary)
		} else {
			out = append(out, o.Start.Format("2006-01-02 15:04")+"-"+o.End.Format("15:04")+" "+o.Event.Summary)
		}
	}
	return out
}

func same(t *testing.T, what string, got, want []string) {
	t.Helper()
	if strings.Join(got, "\n") != strings.Join(want, "\n") {
		t.Errorf("%s:\n got  %q\n want %q", what, got, want)
	}
}

// Google's shape: TZID, folded lines, escapes, EXDATE, a moved and a
// cancelled instance, a reminder inside the event.
func TestICSGoogleWeekly(t *testing.T) {
	loc := athens(t)
	src := ics(`BEGIN:VEVENT
DTSTART;TZID=Europe/Athens:20260105T090000
DTEND;TZID=Europe/Athens:20260105T100000
RRULE:FREQ=WEEKLY;BYDAY=MO,TH;COUNT=8
EXDATE;TZID=Europe/Athens:20260108T090000
UID:standup@google.com
SUMMARY:Stand-up\, team \;
  A
DESCRIPTION:Line one\nLine two
BEGIN:VALARM
ACTION:DISPLAY
DESCRIPTION:This is an event reminder
TRIGGER:-P0DT0H10M0S
END:VALARM
END:VEVENT
BEGIN:VEVENT
UID:standup@google.com
RECURRENCE-ID;TZID=Europe/Athens:20260112T090000
DTSTART;TZID=Europe/Athens:20260112T113000
DTEND;TZID=Europe/Athens:20260112T123000
SUMMARY:Stand-up (moved)
END:VEVENT
BEGIN:VEVENT
UID:standup@google.com
RECURRENCE-ID;TZID=Europe/Athens:20260115T090000
DTSTART;TZID=Europe/Athens:20260115T090000
STATUS:CANCELLED
END:VEVENT`)
	got := expand(t, src, time.Date(2026, 1, 1, 0, 0, 0, 0, loc), time.Date(2026, 3, 1, 0, 0, 0, 0, loc))
	same(t, "weekly", got, []string{
		"2026-01-05 09:00-10:00 Stand-up, team ; A",
		// the 8th is excluded, the 12th moved, the 15th cancelled; COUNT counts them all
		"2026-01-12 11:30-12:30 Stand-up (moved)",
		"2026-01-19 09:00-10:00 Stand-up, team ; A",
		"2026-01-22 09:00-10:00 Stand-up, team ; A",
		"2026-01-26 09:00-10:00 Stand-up, team ; A",
		"2026-01-29 09:00-10:00 Stand-up, team ; A", // the eighth
	})
	cal, _ := ParseICS(strings.NewReader(src), loc)
	if cal.Name != "Test" || cal.Events[0].Description != "Line one\nLine two" {
		t.Errorf("name %q, description %q (the reminder's must not replace it)", cal.Name, cal.Events[0].Description)
	}
}

// Outlook's shape: Windows zone names, the second Tuesday, the last
// weekday of the month (BYSETPOS), UNTIL.
func TestICSOutlookMonthly(t *testing.T) {
	loc := athens(t)
	src := ics(`BEGIN:VTIMEZONE
TZID:GTB Standard Time
END:VTIMEZONE
BEGIN:VEVENT
UID:a
SUMMARY:Board
DTSTART;TZID="GTB Standard Time":20260113T180000
DTEND;TZID="GTB Standard Time":20260113T190000
RRULE:FREQ=MONTHLY;BYDAY=2TU;UNTIL=20260415T000000Z
END:VEVENT
BEGIN:VEVENT
UID:b
SUMMARY:Pay day
DTSTART;VALUE=DATE:20260130
DTEND;VALUE=DATE:20260131
RRULE:FREQ=MONTHLY;BYDAY=MO,TU,WE,TH,FR;BYSETPOS=-1;COUNT=4
END:VEVENT`)
	got := expand(t, src, time.Date(2026, 1, 1, 0, 0, 0, 0, loc), time.Date(2026, 6, 1, 0, 0, 0, 0, loc))
	same(t, "monthly", got, []string{
		"2026-01-13 18:00-19:00 Board",
		"2026-01-30 all-day Pay day",
		"2026-02-10 18:00-19:00 Board",
		"2026-02-27 all-day Pay day",
		"2026-03-10 18:00-19:00 Board",
		"2026-03-31 all-day Pay day",
		"2026-04-14 18:00-19:00 Board",
		"2026-04-30 all-day Pay day",
	})
}

// iCloud's shape: Apple property groups, UTC times shown in local time,
// UTC UNTIL, Mozilla-style zone ids.
func TestICSiCloudAndZones(t *testing.T) {
	loc := athens(t)
	src := ics(`BEGIN:VEVENT
UID:c
SUMMARY:Call New York
DTSTART;TZID=/mozilla.org/20050126_1/America/New_York:20260302T090000
DURATION:PT45M
RRULE:FREQ=DAILY;INTERVAL=7;UNTIL=20260323T130000Z
item1.X-APPLE-STRUCTURED-LOCATION;VALUE=URI:geo:0,0
END:VEVENT
BEGIN:VEVENT
UID:d
SUMMARY:UTC thing
DTSTART:20260310T220000Z
DTEND:20260310T230000Z
END:VEVENT
BEGIN:VEVENT
UID:e
SUMMARY:Floating
DTSTART:20260311T070000
END:VEVENT`)
	got := expand(t, src, time.Date(2026, 3, 1, 0, 0, 0, 0, loc), time.Date(2026, 4, 1, 0, 0, 0, 0, loc))
	same(t, "zones", got, []string{
		// New York 09:00 is 16:00 in Athens until the US clocks change on
		// 8 March (then 15:00), until Europe's change on 29 March
		"2026-03-02 16:00-16:45 Call New York",
		"2026-03-09 15:00-15:45 Call New York",
		"2026-03-11 00:00-01:00 UTC thing",
		"2026-03-11 07:00-07:00 Floating",
		"2026-03-16 15:00-15:45 Call New York",
		"2026-03-23 15:00-15:45 Call New York",
	})
}

func TestICSEdgeRules(t *testing.T) {
	loc := athens(t)
	src := ics(`BEGIN:VEVENT
UID:f
SUMMARY:Leap
DTSTART;VALUE=DATE:20240229
RRULE:FREQ=YEARLY
END:VEVENT
BEGIN:VEVENT
UID:g
SUMMARY:Thirty-first
DTSTART;TZID=Europe/Athens:20260131T080000
DTEND;TZID=Europe/Athens:20260131T081500
RRULE:FREQ=MONTHLY;COUNT=4
END:VEVENT
BEGIN:VEVENT
UID:h
SUMMARY:Never
DTSTART;VALUE=DATE:20260101
RRULE:FREQ=YEARLY;BYMONTH=2;BYMONTHDAY=30
END:VEVENT
BEGIN:VEVENT
UID:i
SUMMARY:Hourly is not expanded
DTSTART:20260105T080000Z
RRULE:FREQ=HOURLY
END:VEVENT`)
	got := expand(t, src, time.Date(2026, 1, 1, 0, 0, 0, 0, loc), time.Date(2029, 1, 1, 0, 0, 0, 0, loc))
	same(t, "edges", got, []string{
		"2026-01-05 10:00-10:00 Hourly is not expanded",
		"2026-01-31 08:00-08:15 Thirty-first",
		"2026-03-31 08:00-08:15 Thirty-first",
		"2026-05-31 08:00-08:15 Thirty-first",
		"2026-07-31 08:00-08:15 Thirty-first",
		"2028-02-29 all-day Leap",
	})
	// a rule that never matches ends quickly
	start := time.Now()
	r, _ := parseRRule("FREQ=MONTHLY;BYMONTH=2;BYMONTHDAY=30", loc)
	if n := len(r.occurrences(time.Date(2026, 1, 1, 9, 0, 0, 0, loc), time.Date(2030, 1, 1, 0, 0, 0, 0, loc), 100)); n != 0 || time.Since(start) > time.Second {
		t.Errorf("impossible rule: %d in %v", n, time.Since(start))
	}
}

func TestICSDaysAndDST(t *testing.T) {
	loc := athens(t)
	src := ics(`BEGIN:VEVENT
UID:j
SUMMARY:Trip
DTSTART;VALUE=DATE:20260327
DTEND;VALUE=DATE:20260330
END:VEVENT
BEGIN:VEVENT
UID:k
SUMMARY:Late show
DTSTART;TZID=Europe/Athens:20260328T220000
DTEND;TZID=Europe/Athens:20260329T010000
END:VEVENT
BEGIN:VEVENT
UID:l
SUMMARY:Conference
DTSTART;TZID=Europe/Athens:20260401T090000
DTEND;TZID=Europe/Athens:20260402T170000
END:VEVENT
BEGIN:VEVENT
UID:m
SUMMARY:Gym
DTSTART;TZID=Europe/Athens:20260326T070000
DTEND;TZID=Europe/Athens:20260326T080000
RRULE:FREQ=DAILY;COUNT=5
END:VEVENT`)
	cal, err := ParseICS(strings.NewReader(src), loc)
	if err != nil {
		t.Fatal(err)
	}
	var days []string
	for _, o := range cal.Expand(time.Date(2026, 3, 1, 0, 0, 0, 0, loc), time.Date(2026, 5, 1, 0, 0, 0, 0, loc), loc, 100) {
		for _, e := range occurrenceDays(o, "x") {
			if e.AllDay {
				days = append(days, e.Date+" all-day "+e.Title)
			} else {
				days = append(days, e.Date+" "+e.Time+"-"+e.End+" "+e.Title)
			}
		}
	}
	same(t, "days", days, []string{
		"2026-03-26 07:00-08:00 Gym",
		"2026-03-27 all-day Trip", "2026-03-28 all-day Trip", "2026-03-29 all-day Trip",
		"2026-03-27 07:00-08:00 Gym",
		"2026-03-28 07:00-08:00 Gym",
		"2026-03-28 22:00-01:00 Late show", // one entry, on the day it starts
		"2026-03-29 07:00-08:00 Gym",       // the clocks went forward: still 07:00
		"2026-03-30 07:00-08:00 Gym",
		"2026-04-01 all-day Conference", "2026-04-02 all-day Conference",
	})
}

func TestICSNotACalendar(t *testing.T) {
	if _, err := ParseICS(strings.NewReader("<html><body>Sign in</body></html>"), time.UTC); err != errNotICS {
		t.Errorf("HTML: %v", err)
	}
	cal, err := ParseICS(strings.NewReader("\ufeffBEGIN:VCALENDAR\nBEGIN:VEVENT\nSUMMARY:No start\nEND:VEVENT\nEND:VCALENDAR\n"), time.UTC)
	if err != nil || len(cal.Events) != 0 {
		t.Errorf("an event without a start is skipped: %v %d", err, len(cal.Events))
	}
}

func TestICSPlainDescriptions(t *testing.T) {
	for in, want := range map[string]string{
		"Join: <a href=\"https://meet.example/x\">https://meet.example/x</a><br>Agenda &amp; notes<br/><br><br><br>Bye": "Join: https://meet.example/x\nAgenda & notes\n\nBye",
		"Plain text\n  indented  \n\n\n\nend": "Plain text\nindented\n\nend",
		"a < b and c > d":                     "a < b and c > d",
	} {
		if got := icsPlain(in); got != want {
			t.Errorf("icsPlain(%q) = %q, want %q", in, got, want)
		}
	}
}

func TestFeedURL(t *testing.T) {
	for in, want := range map[string]string{
		"webcal://p01-caldav.icloud.com/published/2/abc":   "https://p01-caldav.icloud.com/published/2/abc",
		"  calendar.google.com/calendar/ical/x/basic.ics ": "https://calendar.google.com/calendar/ical/x/basic.ics",
		"http://example.com/a.ics":                         "http://example.com/a.ics",
	} {
		if u, err := feedURL(in); err != nil || u.String() != want {
			t.Errorf("feedURL(%q) = %v, %v", in, u, err)
		}
	}
	for _, bad := range []string{"", "ftp://x/y.ics", "javascript:alert(1)"} {
		if _, err := feedURL(bad); err == nil {
			t.Errorf("feedURL(%q) should fail", bad)
		}
	}
}

func TestFeedsRoundTrip(t *testing.T) {
	k := newTestKernel(t)
	loc := k.zone()
	today := k.now().In(loc)
	day := func(n int) string { return today.AddDate(0, 0, n).Format("20060102") }
	var hits atomic.Int32
	body := ics(`BEGIN:VEVENT
UID:one
SUMMARY:Dentist
DTSTART:` + day(1) + `T100000
DTEND:` + day(1) + `T103000
LOCATION:Main St
END:VEVENT
BEGIN:VEVENT
UID:two
SUMMARY:Holiday
DTSTART;VALUE=DATE:` + day(3) + `
DTEND;VALUE=DATE:` + day(5) + `
END:VEVENT
BEGIN:VEVENT
UID:old
SUMMARY:Long ago
DTSTART;VALUE=DATE:` + day(-200) + `
END:VEVENT`)
	fail := atomic.Bool{}
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		hits.Add(1)
		switch {
		case fail.Load():
			w.WriteHeader(500)
		case r.URL.Path == "/cal.ics":
			w.Header().Set("Content-Type", "text/calendar")
			fmt.Fprint(w, body)
		case r.URL.Path == "/private.ics":
			w.WriteHeader(401)
		default:
			fmt.Fprint(w, "<html>not a calendar</html>")
		}
	}))
	defer srv.Close()
	u := srv.URL + "/cal.ics"

	if _, err := k.Feeds.Add(srv.URL+"/page", ""); err == nil || !strings.Contains(err.Error(), "isn’t a calendar") {
		t.Errorf("a web page: %v", err)
	}
	if _, err := k.Feeds.Add(srv.URL+"/private.ics", ""); err == nil || !strings.Contains(err.Error(), "secret address") {
		t.Errorf("a private calendar: %v", err)
	}
	fd, err := k.Feeds.Add(u, "")
	if err != nil {
		t.Fatal(err)
	}
	if fd.Name != "Test" || !fd.On || fd.Count != 2 || fd.Host != "127.0.0.1" {
		t.Errorf("feed: %+v", fd)
	}
	if _, err := k.Feeds.Add(u, ""); err == nil || !strings.Contains(err.Error(), "already") {
		t.Errorf("a second subscription to the same address: %v", err)
	}
	// the address is a secret: not in the feeds list, not in a backup
	raw, _ := k.KV.Get("calendar", "feeds")
	if strings.Contains(string(raw), "cal.ics") {
		t.Errorf("the address leaked into kv: %s", raw)
	}
	var evs []feedEvent
	_ = k.KV.GetInto("calendar", "feedEvents", &evs)
	if len(evs) != 3 || evs[0].Title != "Dentist" || evs[0].Time != "10:00" || evs[0].End != "10:30" || evs[0].Location != "Main St" || !evs[0].ReadOnly || evs[0].Feed != fd.ID {
		t.Fatalf("events: %+v", evs)
	}
	if !evs[1].AllDay || evs[1].Date != today.AddDate(0, 0, 3).Format("2006-01-02") || evs[2].Date != today.AddDate(0, 0, 4).Format("2006-01-02") {
		t.Errorf("the two-day holiday: %+v", evs[1:])
	}
	snap, _ := k.snapshot("manual")
	sb, _ := json.Marshal(snap)
	if strings.Contains(string(sb), "cal.ics") || strings.Contains(string(sb), "Dentist") {
		t.Error("a backup must hold neither the address nor the derived events")
	}
	// the lockscreen sees them, sorted all-day first
	k.Settings.Set("timezone", loc.String())
	all := k.calendarEvents()
	if len(all) != 3 || all[0].Title != "Holiday" {
		t.Errorf("lockscreen events: %+v", all)
	}

	// a failed refresh keeps the last copy and says why
	fail.Store(true)
	l := k.Feeds.Refresh(true)
	_ = k.KV.GetInto("calendar", "feedEvents", &evs)
	if len(l) != 1 || !strings.Contains(l[0].Error, "500") || len(evs) != 3 {
		t.Errorf("after a failure: %+v, %d events", l, len(evs))
	}
	fail.Store(false)
	before := hits.Load()
	k.Feeds.Refresh(false) // not due yet
	if hits.Load() != before {
		t.Error("a feed fetched minutes ago shouldn't be fetched again")
	}
	if l := k.Feeds.Refresh(true); l[0].Error != "" {
		t.Errorf("a good refresh clears the error: %+v", l[0])
	}

	// off: its events go; rename; remove: the address and the copy go
	off, name := false, "Work"
	if fd2, err := k.Feeds.Update(fd.ID, &name, &off); err != nil || fd2.Name != "Work" || fd2.On {
		t.Errorf("update: %+v %v", fd2, err)
	}
	_ = k.KV.GetInto("calendar", "feedEvents", &evs)
	if len(evs) != 0 {
		t.Errorf("a turned-off feed still shows %d events", len(evs))
	}
	if err := k.Feeds.Remove(fd.ID); err != nil {
		t.Fatal(err)
	}
	if s, _ := k.Secrets.Get(feedSecret(fd.ID)).(string); s != "" {
		t.Error("the address stays after removing")
	}
	if _, err := os.Stat(filepath.Join(k.Feeds.cacheDir(), fd.ID+".ics")); !os.IsNotExist(err) {
		t.Error("the cached copy stays after removing")
	}
	if len(k.Feeds.list()) != 0 {
		t.Error("the feed stays listed")
	}
}
