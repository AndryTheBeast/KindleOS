package main

import (
	"encoding/json"
	"image"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync/atomic"
	"testing"
	"time"
)

// notifyAt is a kernel whose notifications see the clock at *now.
func notifyAt(t *testing.T, at time.Time) (*Kernel, *time.Time) {
	t.Helper()
	k := newTestKernel(t)
	now := at
	k.Notify.now = func() time.Time { return now }
	return k, &now
}

func putKV(t *testing.T, k *Kernel, app, key string, v any) {
	t.Helper()
	raw, _ := json.Marshal(v)
	if err := k.KV.Put(app, key, raw); err != nil {
		t.Fatal(err)
	}
}

func ids(items []notice) string {
	var s []string
	for _, it := range items {
		s = append(s, it.ID)
	}
	return strings.Join(s, ",")
}

func findNotice(items []notice, id string) *notice {
	for i := range items {
		if items[i].ID == id {
			return &items[i]
		}
	}
	return nil
}

func TestNotifyTasks(t *testing.T) {
	k, _ := notifyAt(t, time.Date(2026, 12, 16, 9, 0, 0, 0, time.Local))
	putKV(t, k, "todo", "items", []map[string]any{
		{"id": "a", "text": "Due today", "due": "2026-12-16"},
		{"id": "b", "text": "Yesterday", "due": "2026-12-15"},
		{"id": "c", "text": "Last week", "due": "2026-12-09"},
		{"id": "d", "text": "Tomorrow", "due": "2026-12-17"},
		{"id": "e", "text": "Done", "due": "2026-12-15", "done": true},
		{"id": "f", "text": "No date"},
		{"id": "g", "text": "   ", "due": "2026-12-16"},
	})
	items, unread, next := k.Notify.List()
	if got := ids(items); got != "task:a:2026-12-16,task:b:2026-12-15,task:c:2026-12-09" {
		t.Fatalf("tasks: %s", got)
	}
	if unread != 3 {
		t.Fatalf("unread %d", unread)
	}
	if items[0].Body != "Due today" || items[1].Body != "Overdue · due yesterday" || items[2].Body != "Overdue · 7 days" {
		t.Fatalf("bodies: %q %q %q", items[0].Body, items[1].Body, items[2].Body)
	}
	if items[0].App != "todo" || items[0].Params["id"] != "a" || items[0].Alert {
		t.Fatalf("task notice: %+v", items[0])
	}
	if want := time.Date(2026, 12, 17, 0, 0, 0, 0, time.Local); !next.Equal(want) {
		t.Fatalf("next %v, want midnight", next)
	}
	k.Settings.Merge(map[string]any{"notify": map[string]any{"tasks": false}})
	if items, _, _ := k.Notify.List(); len(items) != 0 {
		t.Fatalf("tasks off: %s", ids(items))
	}
}

func TestNotifyEvents(t *testing.T) {
	at := time.Date(2026, 12, 16, 14, 0, 0, 0, time.Local)
	k, now := notifyAt(t, at)
	putKV(t, k, "calendar", "events", []map[string]any{
		{"title": "Soon", "date": "2026-12-16", "time": "14:30", "end": "15:00"},
		{"title": "Close", "date": "2026-12-16", "time": "14:10"},
		{"title": "Later", "date": "2026-12-16", "time": "16:00"},
		{"title": "Started", "date": "2026-12-16", "time": "13:55"},
		{"title": "Long ago", "date": "2026-12-16", "time": "13:30"},
		{"title": "All day", "date": "2026-12-16", "allDay": true},
		{"title": "Weekly", "date": "2026-12-09", "time": "14:45", "repeat": "weekly"},
	})
	putKV(t, k, "calendar", "feedEvents", []map[string]any{
		{"title": "From a feed", "date": "2026-12-16", "time": "14:20", "feed": "x", "readOnly": true},
	})
	items, _, next := k.Notify.List()
	got := ids(items)
	for _, want := range []string{"event:Soon:2026-12-16:14:30", "event:Close:2026-12-16:14:10", "event:Started:2026-12-16:13:55",
		"event:Weekly:2026-12-16:14:45", "event:From a feed:2026-12-16:14:20"} {
		if findNotice(items, want) == nil {
			t.Errorf("missing %s in %s", want, got)
		}
	}
	for _, not := range []string{"Later", "Long ago", "All day"} {
		if strings.Contains(got, ":"+not+":") {
			t.Errorf("%s should not be listed: %s", not, got)
		}
	}
	if s := findNotice(items, "event:Soon:2026-12-16:14:30"); s == nil || s.Alert || s.Body != "14:30 – 15:00" || s.App != "calendar" || s.Params["date"] != "2026-12-16" {
		t.Fatalf("Soon: %+v", s)
	}
	if c := findNotice(items, "event:Close:2026-12-16:14:10"); c == nil || !c.Alert {
		t.Fatalf("Close should alert: %+v", c)
	}
	if s := findNotice(items, "event:Started:2026-12-16:13:55"); s == nil || s.Alert {
		t.Fatalf("Started 5 min ago: listed, its alert over: %+v", s)
	}
	if !items[0].Alert || items[0].ID != "event:Close:2026-12-16:14:10" {
		t.Fatalf("alerts come first: %s", got)
	}
	// next: Started's 10 minutes end at 14:05
	if want := at.Add(5 * time.Minute); !next.Equal(want) {
		t.Fatalf("next %v, want %v", next, want)
	}
	// 12-hour clock
	k.Settings.Merge(map[string]any{"clock24h": false})
	items, _, _ = k.Notify.List()
	if s := findNotice(items, "event:Soon:2026-12-16:14:30"); s.Body != "2:30 PM – 3:00 PM" {
		t.Fatalf("12-hour body %q", s.Body)
	}
	// the lead time
	k.Settings.Merge(map[string]any{"notify": map[string]any{"lead": 30}})
	items, _, _ = k.Notify.List()
	if s := findNotice(items, "event:Soon:2026-12-16:14:30"); !s.Alert {
		t.Fatal("lead 30: Soon should alert")
	}
	// the alert the lock screen shows is the soonest event
	if a := k.Notify.Alert(); a == nil || a.ID != "event:Close:2026-12-16:14:10" {
		t.Fatalf("alert %+v", a)
	}
	k.Settings.Merge(map[string]any{"notify": map[string]any{"lock": false}})
	if a := k.Notify.Alert(); a != nil {
		t.Fatal("banner off, still an alert")
	}
	// just after midnight, an event at 23:55 yesterday is still listed
	*now = time.Date(2026, 12, 17, 0, 2, 0, 0, time.Local)
	putKV(t, k, "calendar", "events", []map[string]any{{"title": "Late", "date": "2026-12-16", "time": "23:55"}})
	putKV(t, k, "calendar", "feedEvents", []any{})
	items, _, _ = k.Notify.List()
	if ids(items) != "event:Late:2026-12-16:23:55" {
		t.Fatalf("after midnight: %s", ids(items))
	}
}

func TestNotifyTimerBackupAndClaude(t *testing.T) {
	at := time.Date(2026, 12, 16, 10, 0, 0, 0, time.Local)
	k, now := notifyAt(t, at)
	end := at.Add(5 * time.Minute).UnixMilli()
	putKV(t, k, "clock", "timer", map[string]any{"state": "run", "total": 600000, "end": end})
	items, _, next := k.Notify.List()
	if len(items) != 0 || next.UnixMilli() != end {
		t.Fatalf("running timer: %s, next %v", ids(items), next)
	}
	*now = at.Add(7 * time.Minute)
	items, _, _ = k.Notify.List()
	if len(items) != 1 || items[0].Kind != "timer" || !items[0].Alert || items[0].Body != "10 min timer · Ended at 10:05" || items[0].Params["tab"] != "timer" {
		t.Fatalf("finished timer: %+v", items)
	}
	// one begun in a step of a recipe: the dish and the step, and a tap goes back there; behind the
	// App lock and in a Kids profile without Cooking it is a timer like any other
	putKV(t, k, "clock", "timer", map[string]any{"state": "run", "total": 600000, "end": end, "cook": map[string]any{"id": "r1", "title": "Pancakes", "step": 1, "by": 0.5}})
	items, _, _ = k.Notify.List()
	if len(items) != 1 || items[0].App != "cook" || items[0].Body != "Pancakes, step 2 · Ended at 10:05" || items[0].Params["id"] != "r1" || items[0].Params["step"] != 1 || items[0].Params["by"] != 0.5 || !items[0].Alert {
		t.Fatalf("a cooking step's timer: %+v", items)
	}
	k.Settings.Merge(map[string]any{"kids": map[string]any{"on": true, "apps": []any{"clock"}}})
	items, _, _ = k.Notify.List()
	if len(items) != 1 || items[0].App != "clock" || strings.Contains(items[0].Body, "Pancakes") {
		t.Fatalf("a child without Cooking: %+v", items)
	}
	k.Settings.Merge(map[string]any{"kids": map[string]any{"on": false}})
	putKV(t, k, "clock", "timer", map[string]any{"state": "run", "total": 600000, "end": end})
	*now = at.Add(40 * time.Minute) // the alert is over, the notice stays
	items, _, _ = k.Notify.List()
	if len(items) != 1 || items[0].Alert {
		t.Fatalf("later: %+v", items)
	}

	k.Pusher.saveStatus(pushStatus{Target: "webdav", LastOK: 100, LastTry: 200, LastError: "The folder refused the password."})
	items, _, _ = k.Notify.List()
	b := findNotice(items, "backup:200")
	if b == nil || b.Body != "The folder refused the password." || b.App != "settings" || b.Params["section"] != "backup" {
		t.Fatalf("backup: %+v", items)
	}
	k.Pusher.saveStatus(pushStatus{Target: "webdav", LastOK: 300, LastTry: 300})
	if items, _, _ = k.Notify.List(); findNotice(items, "backup:200") != nil {
		t.Fatal("a good push clears it")
	}

	// Claude: a task seen running then done is logged once; one that ended
	// before the watch started is history
	k.Notify.cw.armed = at.UnixMilli()
	if !k.Notify.noteTasks(bridgeState{Tasks: []bridgeTask{{ID: "t1", Project: "site", Task: "Fix the footer", State: "running"},
		{ID: "old", State: "done", Ended: at.Add(-time.Hour).UnixMilli()}}}) {
		t.Fatal("t1 runs")
	}
	k.Notify.noteTasks(bridgeState{Tasks: []bridgeTask{{ID: "t1", Project: "site", Task: "Fix the footer", State: "done", Ended: at.Add(30 * time.Minute).UnixMilli()},
		{ID: "t2", Task: "Quick one", State: "failed", Ended: at.Add(31 * time.Minute).UnixMilli()},
		{ID: "old", State: "done", Ended: at.Add(-time.Hour).UnixMilli()}}})
	k.Notify.noteTasks(bridgeState{Tasks: []bridgeTask{{ID: "t1", State: "done", Ended: at.Add(30 * time.Minute).UnixMilli()}}}) // no double
	var log []claudeLog
	_ = k.KV.GetInto("notify", "log", &log)
	if len(log) != 2 || log[0].ID != "claude:t2" || log[0].Title != "Claude’s task failed" || log[1].Body != "site · Fix the footer" {
		t.Fatalf("log %+v", log)
	}
	items, _, _ = k.Notify.List()
	if c := findNotice(items, "claude:t1"); c == nil || c.App != "claude" || c.Params["tab"] != "tasks" {
		t.Fatalf("claude notice: %+v", items)
	}

	// the Kids profile shows only what its apps are about
	k.Settings.Merge(map[string]any{"kids": map[string]any{"on": true, "apps": []any{"clock"}}})
	items, _, _ = k.Notify.List()
	if ids(items) != "timer:"+jsonNum(end) {
		t.Fatalf("kids: %s", ids(items))
	}
	k.Settings.Merge(map[string]any{"kids": map[string]any{"on": true, "apps": []any{"notes"}}})
	if items, _, _ = k.Notify.List(); len(items) != 0 {
		t.Fatalf("kids without the clock: %s", ids(items))
	}
}

func jsonNum(v int64) string { b, _ := json.Marshal(v); return string(b) }

func TestNotifyRoutesReadAndDismiss(t *testing.T) {
	k, now := notifyAt(t, time.Date(2026, 12, 16, 9, 0, 0, 0, time.Local))
	h := k.Routes()
	putKV(t, k, "todo", "items", []map[string]any{
		{"id": "a", "text": "One", "due": "2026-12-16"},
		{"id": "b", "text": "Two", "due": "2026-12-15"},
	})
	get := func() (items []notice, unread int) {
		var out struct {
			Items  []notice
			Unread int
			Next   int64
		}
		rec := httptest.NewRecorder()
		h.ServeHTTP(rec, httptest.NewRequest("GET", "/api/notify", nil))
		if rec.Code != 200 {
			t.Fatalf("GET %d", rec.Code)
		}
		_ = json.Unmarshal(rec.Body.Bytes(), &out)
		if out.Next == 0 {
			t.Fatal("no next")
		}
		return out.Items, out.Unread
	}
	if items, unread := get(); len(items) != 2 || unread != 2 {
		t.Fatalf("start: %d items, %d unread", len(items), unread)
	}
	if c, _ := kidsCall(t, h, "", "GET", "/api/notify/read", ""); c != 405 {
		t.Fatalf("GET read: %d", c)
	}
	if c, _ := kidsCall(t, h, "", "POST", "/api/notify/read", `{"ids":["task:a:2026-12-16"]}`); c != 200 {
		t.Fatalf("read one: %d", c)
	}
	if items, unread := get(); unread != 1 || !findNotice(items, "task:a:2026-12-16").Read {
		t.Fatalf("after reading one: %d unread", unread)
	}
	if c, _ := kidsCall(t, h, "", "POST", "/api/notify/read", `{}`); c != 200 {
		t.Fatalf("read all: %d", c)
	}
	if _, unread := get(); unread != 0 {
		t.Fatalf("after reading all: %d", unread)
	}
	if c, _ := kidsCall(t, h, "", "POST", "/api/notify/dismiss", `{}`); c != 400 {
		t.Fatalf("dismiss nothing: %d", c)
	}
	if c, _ := kidsCall(t, h, "", "POST", "/api/notify/dismiss", `{"id":"task:a:2026-12-16"}`); c != 200 {
		t.Fatalf("dismiss: %d", c)
	}
	if items, _ := get(); ids(items) != "task:b:2026-12-15" {
		t.Fatalf("after dismissing: %s", ids(items))
	}
	// a new due date is a new notification, unread
	putKV(t, k, "todo", "items", []map[string]any{
		{"id": "a", "text": "One", "due": "2026-12-14"},
		{"id": "b", "text": "Two", "due": "2026-12-15"},
	})
	if items, unread := get(); len(items) != 2 || unread != 1 {
		t.Fatalf("moved task: %s, %d unread", ids(items), unread)
	}
	if c, _ := kidsCall(t, h, "", "POST", "/api/notify/dismiss", `{"all":true}`); c != 200 {
		t.Fatalf("dismiss all: %d", c)
	}
	if items, _ := get(); len(items) != 0 {
		t.Fatalf("after clearing: %s", ids(items))
	}
	// old marks for things that are gone are dropped after 30 days
	putKV(t, k, "todo", "items", []any{})
	*now = now.Add(31 * 24 * time.Hour)
	if err := k.Notify.mark("read", []string{"x"}); err != nil {
		t.Fatal(err)
	}
	m := k.Notify.marks("read")
	if len(m) != 1 || m["x"] == 0 {
		t.Fatalf("pruned marks: %v", m)
	}
}

func TestNotifyPublishesChanges(t *testing.T) {
	k, now := notifyAt(t, time.Date(2026, 12, 16, 9, 0, 0, 0, time.Local))
	count := func() int {
		n := 0
		for _, e := range k.Events.recent {
			if e.Type == "notify" {
				n++
			}
		}
		return n
	}
	k.Notify.check()
	if count() != 1 {
		t.Fatalf("first check publishes: %d", count())
	}
	k.Notify.check()
	if count() != 1 {
		t.Fatal("no change, no event")
	}
	putKV(t, k, "todo", "items", []map[string]any{{"id": "a", "text": "One", "due": "2026-12-17"}})
	k.Notify.check()
	if count() != 1 {
		t.Fatal("a task due tomorrow changes nothing")
	}
	*now = now.Add(15 * time.Hour) // past midnight: now it's due
	k.Notify.check()
	if count() != 2 {
		t.Fatal("midnight should publish")
	}
}

func TestNotifyWatchesClaude(t *testing.T) {
	var polls, peeks atomic.Int32
	state := `{"busy":false,"tasks":[{"id":"t9","project":"p","task":"Write tests","state":"running"}]}`
	var cur atomic.Value
	cur.Store(state)
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Header.Get("X-Bridge-Token") != "bt" {
			w.WriteHeader(401)
			return
		}
		if r.URL.Path == "/state" {
			polls.Add(1)
			if r.URL.Query().Get("peek") == "1" {
				peeks.Add(1)
			}
		}
		w.Header().Set("Content-Type", "application/json")
		_, _ = w.Write([]byte(cur.Load().(string)))
	}))
	defer srv.Close()
	k := newTestKernel(t)
	k.Settings.Merge(map[string]any{"claude": map[string]any{"bridge": srv.URL}})
	_ = k.Secrets.Set(bridgeSecret, "bt")
	k.Notify.cw.poll = 20 * time.Millisecond
	h := k.Routes()

	// the Claude app's own /state goes through the proxy: a running task arms the watch
	rec := httptest.NewRecorder()
	h.ServeHTTP(rec, httptest.NewRequest("GET", "/api/claude/b/state?since=1&wait=0", nil))
	if rec.Code != 200 || !strings.Contains(rec.Body.String(), "Write tests") {
		t.Fatalf("proxy: %d %s", rec.Code, rec.Body.String())
	}
	time.Sleep(100 * time.Millisecond)
	if peeks.Load() == 0 {
		t.Fatal("the kernel never asked the bridge itself")
	}
	cur.Store(`{"busy":false,"tasks":[{"id":"t9","project":"p","task":"Write tests","state":"done","ended":` + jsonNum(time.Now().UnixMilli()) + `}]}`)
	deadline := time.Now().Add(3 * time.Second)
	for time.Now().Before(deadline) {
		var log []claudeLog
		_ = k.KV.GetInto("notify", "log", &log)
		if len(log) == 1 && log[0].ID == "claude:t9" && log[0].Title == "Claude finished a task" {
			break
		}
		time.Sleep(20 * time.Millisecond)
	}
	var log []claudeLog
	_ = k.KV.GetInto("notify", "log", &log)
	if len(log) != 1 {
		t.Fatalf("log %+v", log)
	}
	// with nothing running, the watch stops on its own
	time.Sleep(150 * time.Millisecond)
	k.Notify.cw.mu.Lock()
	running := k.Notify.cw.running
	k.Notify.cw.mu.Unlock()
	if running {
		t.Fatal("the watch should stop when nothing runs")
	}
}

func TestLockscreenAlertAndWake(t *testing.T) {
	k := newTestKernel(t)
	soon := time.Now().Add(8 * time.Minute)
	putKV(t, k, "calendar", "events", []map[string]any{
		{"title": "Dentist", "date": soon.Format("2006-01-02"), "time": soon.Format("15:04")},
	})
	if soon.Day() != time.Now().Day() {
		t.Skip("too close to midnight for this check")
	}
	if a := k.Notify.Alert(); a == nil || a.Title != "Dentist" {
		t.Fatalf("alert %+v", a)
	}
	title, rest := alertWords(k.Notify.Alert(), time.Now())
	if title != "Dentist" || !strings.Contains(rest, "in ") {
		t.Fatalf("alert words %q %q", title, rest)
	}
	// every style draws it as a filled card in the bottom card's place,
	// with the QR card and the highlight giving way
	k.Settings.Merge(map[string]any{"lockscreen": map[string]any{"qr": true, "qrText": "call me"}})
	for _, style := range []string{"tab", "classic", "minimal", "big", "ink", "word"} {
		k.Settings.Merge(map[string]any{"lockscreen": map[string]any{"style": style}})
		img := k.Lock.Render(1072, 1448).(*image.Gray)
		fill := uint8(0)
		if style == "ink" {
			fill = 255
		}
		// the card's left end, inside its rounded corner
		y := 1448 - 200 + 48
		if style == "classic" || style == "minimal" || style == "big" || style == "ink" {
			y = 1448 - 310 + 48
		}
		if g := img.GrayAt(64+30, y).Y; g != fill {
			t.Errorf("%s: no alert card at y=%d (gray %d)", style, y, g)
		}
		if k.Lock.foundOn() {
			t.Errorf("%s: the QR card should give way", style)
		}
	}
	// waking: with the live clock off, the Kindle still wakes for the alert's end
	k.Settings.Merge(map[string]any{"lockscreen": map[string]any{"liveClock": false}})
	s, ok := k.Lock.wakeSeconds(time.Now())
	if !ok || s < 20 || s > 14*60 {
		t.Fatalf("wake in %d (%v)", s, ok)
	}
	// a task due today doesn't wake it at midnight: only alerts do
	putKV(t, k, "calendar", "events", []any{})
	putKV(t, k, "todo", "items", []map[string]any{{"id": "a", "text": "x", "due": time.Now().Format("2006-01-02")}})
	if s, ok := k.Lock.wakeSeconds(time.Now()); ok {
		t.Fatalf("woken in %d s with no alert ahead", s)
	}
	putKV(t, k, "calendar", "events", []map[string]any{
		{"title": "Dentist", "date": soon.Format("2006-01-02"), "time": soon.Format("15:04")},
	})
	k.Settings.Merge(map[string]any{"notify": map[string]any{"wake": false}})
	if _, ok := k.Lock.wakeSeconds(time.Now()); ok {
		t.Fatal("no live clock, no wake for alerts: no wake")
	}
}

func TestNotifyQuietHours(t *testing.T) {
	day := func(d, h, m int) time.Time { return time.Date(2026, 12, d, h, m, 0, 0, time.Local) }
	k, now := notifyAt(t, day(16, 21, 30))
	putKV(t, k, "calendar", "events", []map[string]any{
		{"title": "Cut", "date": "2026-12-16", "time": "22:05"},   // alert 21:50–22:10: quiet hours cut it at 22:00
		{"title": "Night", "date": "2026-12-16", "time": "23:00"}, // alert 22:45–23:05: all in quiet hours
		{"title": "Early", "date": "2026-12-17", "time": "07:05"}, // alert 06:50–07:10: shows at 07:00
	})
	k.Settings.Merge(map[string]any{"notify": map[string]any{"quiet": true}}) // 22:00–07:00 unless set
	alertOf := func(id string) *notice {
		items, _, _ := k.Notify.List()
		return findNotice(items, id)
	}
	// before: the usual wake, for Cut's alert
	if got := k.Notify.NextAlert(); !got.Equal(day(16, 21, 50)) {
		t.Fatalf("21:30: next alert %v", got)
	}
	// Cut alerts, and the Kindle wakes when quiet hours take it away
	*now = day(16, 21, 55)
	if a := k.Notify.Alert(); a == nil || a.Title != "Cut" {
		t.Fatalf("21:55: alert %+v", a)
	}
	if got := k.Notify.NextAlert(); !got.Equal(day(16, 22, 0)) {
		t.Fatalf("21:55: next alert %v, want 22:00", got)
	}
	if q := k.Notify.QuietUntil(); q != "" {
		t.Fatalf("21:55: quiet until %q", q)
	}
	// quiet: Cut and Night are listed with no alert; no wake until 07:00
	*now = day(16, 22, 50)
	if a := k.Notify.Alert(); a != nil {
		t.Fatalf("22:50: an alert in quiet hours: %+v", a)
	}
	if n := alertOf("event:Night:2026-12-16:23:00"); n == nil || n.Alert {
		t.Fatalf("22:50: Night should be listed, without an alert: %+v", n)
	}
	if _, unread, _ := k.Notify.List(); unread == 0 {
		t.Fatal("22:50: the dot should still show")
	}
	if got := k.Notify.NextAlert(); !got.Equal(day(17, 7, 0)) {
		t.Fatalf("22:50: next alert %v, want 07:00 (Early's alert, held back until then)", got)
	}
	if q := k.Notify.QuietUntil(); q != "07:00" {
		t.Fatalf("22:50: quiet until %q", q)
	}
	// a finished timer still alerts, like an alarm still rings
	putKV(t, k, "clock", "timer", map[string]any{"state": "run", "total": 600000, "end": day(16, 22, 45).UnixMilli()})
	if a := k.Notify.Alert(); a == nil || a.Kind != "timer" {
		t.Fatalf("22:50: the timer's alert %+v", a)
	}
	putKV(t, k, "clock", "timer", map[string]any{"state": "idle"})
	// morning: Early is listed but held until 07:00, then alerts
	*now = day(17, 6, 55)
	if e := alertOf("event:Early:2026-12-17:07:05"); e == nil || e.Alert {
		t.Fatalf("06:55: Early %+v", e)
	}
	*now = day(17, 7, 1)
	if a := k.Notify.Alert(); a == nil || a.Title != "Early" {
		t.Fatalf("07:01: alert %+v", a)
	}
	if q := k.Notify.QuietUntil(); q != "" {
		t.Fatalf("07:01: quiet until %q", q)
	}
	// set times, a span within the day, and the same time twice (off)
	k.Settings.Merge(map[string]any{"notify": map[string]any{"quietFrom": "06:00", "quietTo": "07:30"}})
	if a := k.Notify.Alert(); a != nil {
		t.Fatalf("06:00–07:30 at 07:01: alert %+v", a)
	}
	if q := k.Notify.QuietUntil(); q != "07:30" {
		t.Fatalf("quiet until %q, want 07:30", q)
	}
	k.Settings.Merge(map[string]any{"notify": map[string]any{"quietFrom": "07:30"}})
	if a := k.Notify.Alert(); a == nil || k.Notify.QuietUntil() != "" {
		t.Fatalf("from = to: quiet hours are off: %+v", a)
	}
	// off: Night alerts as before
	k.Settings.Merge(map[string]any{"notify": map[string]any{"quiet": false, "quietFrom": "22:00", "quietTo": "07:00"}})
	*now = day(16, 22, 50)
	if a := k.Notify.Alert(); a == nil || a.Title != "Night" {
		t.Fatalf("quiet hours off: alert %+v", a)
	}
}
