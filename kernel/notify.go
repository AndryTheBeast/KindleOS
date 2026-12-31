package main

// Notifications: one list, worked out by the kernel, of what needs the
// owner's attention now. Most of it is derived from data that is already
// there, so nothing goes stale:
//
//	task    a task due today or overdue (kv todo/items)
//	event   a timed event starting within the next hour, or up to 10 min ago
//	timer   the Clock's timer ran out while nobody was looking (kv clock/timer)
//	backup  the last copy of a backup off the Kindle failed (cache/backup-push.json)
//	claude  a task Claude ran on the computer finished (kv notify/log)
//	update  a newer KindleOS is out (update.go)
//	share   another Kindle stopped sharing a list (kv notify/shared, share.go)
//
// What was read and what was dismissed is kept by id in kv notify/read and
// notify/dismissed ({id: unix ms}); ids carry the day or the time they are
// about, so tomorrow's repeat of an event is a new notification. Entries
// older than 30 days that no longer match anything are dropped.
//
// The list changes with the clock (an event comes into the hour, the day
// turns): Run recomputes it at the next such moment, and after every change
// of the data it is made from, and publishes a "notify" event when it
// changed. The lock screen shows the first alert (an event within the lead
// time, a finished timer) and wakes the Kindle for the next one.
//
// Quiet hours (notify.quiet, from notify.quietFrom to notify.quietTo,
// 22:00–07:00 unless set): events give no alert and don't wake the Kindle.
// They are still listed, with the dot; an alert still running when the quiet
// ends shows then. A finished timer still alerts, like an alarm still rings:
// the owner set those themself.

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"slices"
	"sort"
	"strings"
	"sync"
	"time"
)

type notice struct {
	ID     string         `json:"id"`
	Kind   string         `json:"kind"` // task | event | timer | backup | claude | share | system
	Title  string         `json:"title"`
	Body   string         `json:"body"`
	At     int64          `json:"at"`             // unix ms: what the notice is about (sort key)
	When   int64          `json:"when,omitempty"` // unix ms of an event's start or a timer's end
	App    string         `json:"app"`
	Params map[string]any `json:"params,omitempty"`
	Alert  bool           `json:"alert,omitempty"` // shown on the lock screen
	Read   bool           `json:"read"`
}

// claudeLog is one finished Claude task, kept in kv notify/log.
type claudeLog struct {
	ID     string   `json:"id"`
	Title  string   `json:"title"`
	Body   string   `json:"body"`
	At     int64    `json:"at"`
	Failed bool     `json:"failed,omitempty"`
	Names  []string `json:"names,omitempty"` // what a gathered notice is about
}

const (
	notifyKeep      = 30 * 24 * time.Hour // read and dismissed marks
	notifySoon      = 60 * time.Minute    // events show this long before they start
	notifyAfter     = 10 * time.Minute    // and this long after
	notifyAlertTail = 5 * time.Minute     // an event's alert lasts until 5 min after it starts
	notifyTimerTail = 30 * time.Minute    // a finished timer's alert
	notifyLogMax    = 50                  // Claude tasks kept
)

type Notify struct {
	k    *Kernel
	mu   sync.Mutex // read and dismissed marks
	poke chan struct{}
	now  func() time.Time // tests set the clock
	sig  string           // the last published list
	rung string           // the timer that was rung last (ring)

	cw claudeWatch
}

func NewNotify(k *Kernel) *Notify {
	return &Notify{k: k, poke: make(chan struct{}, 1), now: wall}
}

// Poke asks Run to look again soon (data the list is made from changed).
func (n *Notify) Poke() {
	if n == nil {
		return
	}
	select {
	case n.poke <- struct{}{}:
	default:
	}
}

// notifyApps are the kv apps whose changes can change the list.
var notifyApps = map[string]bool{"todo": true, "calendar": true, "clock": true, "notify": true}

func (n *Notify) clock() time.Time {
	t := n.now()
	if loc := n.k.Location(); loc != nil {
		t = t.In(loc)
	}
	return t
}

func (n *Notify) on(src string) bool { return n.k.Settings.Bool("notify."+src, true) }

// quietSpan is quiet hours as minutes of the day (from, to); ok=false when
// they're off (or from and to are the same).
func (n *Notify) quietSpan() (int, int, bool) {
	s := n.k.Settings
	if !s.Bool("notify.quiet", false) {
		return 0, 0, false
	}
	from, to := hmMinutes(s.String("notify.quietFrom"), 22*60), hmMinutes(s.String("notify.quietTo"), 7*60)
	return from, to, from != to
}

// quietAt: is t within quiet hours?
func (n *Notify) quietAt(t time.Time) bool {
	from, to, ok := n.quietSpan()
	return ok && inSpan(t.Hour()*60+t.Minute(), from, to)
}

// quietEdges are the moments quiet hours start and end, from the day before
// now to two days after (enough for any alert raw looks at).
func (n *Notify) quietEdges(now time.Time) []time.Time {
	from, to, ok := n.quietSpan()
	if !ok {
		return nil
	}
	var out []time.Time
	day := time.Date(now.Year(), now.Month(), now.Day(), 0, 0, 0, 0, now.Location())
	for off := -1; off <= 2; off++ {
		d := day.AddDate(0, 0, off)
		for _, m := range []int{from, to} {
			out = append(out, time.Date(d.Year(), d.Month(), d.Day(), m/60, m%60, 0, 0, d.Location()))
		}
	}
	return out
}

// lead is how many minutes before an event its alert starts (5–60).
func (n *Notify) lead() time.Duration {
	v := int(n.k.Settings.Float("notify.lead"))
	if v <= 0 {
		v = 15
	}
	if v > 60 {
		v = 60
	}
	return time.Duration(v) * time.Minute
}

// marks reads a {id: ms} map from kv notify/<key>.
func (n *Notify) marks(key string) map[string]int64 {
	m := map[string]int64{}
	_ = n.k.KV.GetInto("notify", key, &m)
	if m == nil {
		m = map[string]int64{}
	}
	return m
}

func (n *Notify) saveMarks(key string, m map[string]int64) error {
	raw, _ := json.Marshal(m)
	return n.k.KV.Put("notify", key, raw)
}

// raw is every notice the sources give now, before dismissing, plus the
// next moment the list changes by the clock alone and the next moment a
// lock-screen alert starts or ends (zero: none in sight).
func (n *Notify) raw(now time.Time) ([]notice, time.Time, time.Time) {
	k := n.k
	var out []notice
	var next, alertNext time.Time
	soon := func(t time.Time) {
		if t.After(now) && (next.IsZero() || t.Before(next)) {
			next = t
		}
	}
	alertAt := func(t time.Time) {
		soon(t)
		if t.After(now) && (alertNext.IsZero() || t.Before(alertNext)) {
			alertNext = t
		}
	}
	// an event's alert runs from s until e, but not in quiet hours: the
	// Kindle wakes where it appears or goes (where it starts or ends outside
	// quiet hours, and where quiet hours start or end while it runs)
	edges := n.quietEdges(now)
	quietNow := n.quietAt(now)
	for _, t := range edges {
		soon(t) // the list's alerts change there
	}
	eventAlert := func(s, e time.Time) {
		soon(s)
		soon(e)
		shown := func(t time.Time) bool { return !t.Before(s) && t.Before(e) && !n.quietAt(t) }
		pts := []time.Time{s, e}
		for _, t := range edges {
			if !t.Before(s) && !t.After(e) {
				pts = append(pts, t)
			}
		}
		for _, t := range pts {
			if shown(t) != shown(t.Add(-time.Second)) {
				alertAt(t)
			}
		}
	}
	day := time.Date(now.Year(), now.Month(), now.Day(), 0, 0, 0, 0, now.Location())
	soon(day.AddDate(0, 0, 1)) // tasks turn due, then overdue, at midnight
	today := day.Format("2006-01-02")
	kids := k.kidsOn()
	allowed := map[string]bool{}
	for _, a := range k.kidsApps() {
		allowed[a] = true
	}
	use := func(src, app string) bool { return n.on(src) && (!kids || allowed[app]) }
	h24 := k.Settings.Bool("clock24h", true)
	clockText := func(hhmm string) string {
		if t, err := time.Parse("15:04", hhmm); err == nil && !h24 {
			return t.Format("3:04 PM")
		}
		return hhmm
	}

	if use("tasks", "todo") {
		var tasks []struct {
			ID   any    `json:"id"`
			Text string `json:"text"`
			Done bool   `json:"done"`
			Due  string `json:"due"`
		}
		_ = k.KV.GetInto("todo", "items", &tasks)
		for _, t := range tasks {
			if t.Done || t.Due == "" || t.Due > today || strings.TrimSpace(t.Text) == "" {
				continue
			}
			d, err := time.ParseInLocation("2006-01-02", t.Due, now.Location())
			if err != nil {
				continue
			}
			id := fmt.Sprint(t.ID)
			body := "Due today"
			if t.Due < today {
				days := int(day.Sub(d).Hours()/24 + 0.5)
				body = "Overdue · due yesterday"
				if days > 1 {
					body = fmt.Sprintf("Overdue · %d days", days)
				}
			}
			out = append(out, notice{ID: "task:" + id + ":" + t.Due, Kind: "task", Title: strings.TrimSpace(t.Text),
				Body: body, At: d.UnixMilli(), App: "todo", Params: map[string]any{"id": t.ID, "only": true}})
		}
	}

	if use("events", "calendar") {
		lead := n.lead()
		window := notifySoon
		if lead > window {
			window = lead
		}
		seen := map[string]bool{}
		for _, off := range []int{-1, 0, 1} { // just after midnight, an event late yesterday is still "now"
			d := day.AddDate(0, 0, off)
			for _, e := range k.calendarEvents() {
				if e.AllDay || e.Time == "" || !e.occursOn(time.Date(d.Year(), d.Month(), d.Day(), 12, 0, 0, 0, d.Location())) {
					continue
				}
				hm, err := time.Parse("15:04", e.Time)
				if err != nil {
					continue
				}
				start := time.Date(d.Year(), d.Month(), d.Day(), hm.Hour(), hm.Minute(), 0, 0, d.Location())
				soon(start.Add(-window))
				soon(start.Add(notifyAfter))
				eventAlert(start.Add(-lead), start.Add(notifyAlertTail))
				if now.Before(start.Add(-window)) || !now.Before(start.Add(notifyAfter)) {
					continue
				}
				id := "event:" + e.Title + ":" + d.Format("2006-01-02") + ":" + e.Time
				if seen[id] {
					continue
				}
				seen[id] = true
				body := clockText(e.Time)
				if e.End != "" {
					body += " – " + clockText(e.End)
				}
				out = append(out, notice{ID: id, Kind: "event", Title: e.Title, Body: body,
					At: start.UnixMilli(), When: start.UnixMilli(), App: "calendar",
					Params: map[string]any{"date": d.Format("2006-01-02")},
					Alert:  !quietNow && !now.Before(start.Add(-lead)) && now.Before(start.Add(notifyAlertTail))})
			}
		}
	}

	if use("timers", "clock") {
		var t struct {
			State string  `json:"state"`
			Total float64 `json:"total"`
			End   float64 `json:"end"`
			// the step of a recipe it belongs to (cook.js): said by its name, and a tap goes back there
			Cook *struct {
				ID    any     `json:"id"`
				Title string  `json:"title"`
				Step  int     `json:"step"`
				By    float64 `json:"by"`
			} `json:"cook"`
		}
		if k.KV.GetInto("clock", "timer", &t) == nil && t.State == "run" && t.End > 0 {
			end := time.UnixMilli(int64(t.End)).In(now.Location())
			alertAt(end)
			alertAt(end.Add(notifyTimerTail))
			if !end.After(now) {
				mins := int(t.Total/60000 + 0.5)
				body := "Ended at " + clockText(end.Format("15:04"))
				if mins > 0 {
					body = fmt.Sprintf("%d min timer · ", mins) + body
				}
				app, params := "clock", map[string]any{"tab": "timer"}
				if c := t.Cook; c != nil && c.Title != "" && (!kids || allowed["cook"]) && !k.lockedApp("cook") {
					body = fmt.Sprintf("%s, step %d · Ended at %s", c.Title, c.Step+1, clockText(end.Format("15:04")))
					app, params = "cook", map[string]any{"id": c.ID, "step": c.Step, "by": c.By, "only": true}
				}
				out = append(out, notice{ID: fmt.Sprintf("timer:%d", int64(t.End)), Kind: "timer", Title: "Time’s up",
					Body: body, At: end.UnixMilli(), When: end.UnixMilli(), App: app, Params: params,
					Alert: now.Before(end.Add(notifyTimerTail))})
			}
		}
	}

	if !kids && k.Update != nil {
		if u := k.Update.notice(); u != nil {
			out = append(out, *u)
		}
	}

	if !kids && k.Reports != nil {
		if r := k.Reports.notice(now); r != nil {
			out = append(out, *r)
		}
	}

	// wind-down (its own switch, in Settings › Night light)
	if !kids && k.Night != nil {
		if w := k.Night.windNotice(now); w != nil {
			out = append(out, *w)
		}
	}

	if !kids && n.on("backups") && k.Pusher != nil {
		if s := k.Pusher.status(); s.LastError != "" && s.LastTry > s.LastOK {
			out = append(out, notice{ID: fmt.Sprintf("backup:%d", s.LastTry), Kind: "backup", Title: "Backup not copied",
				Body: s.LastError, At: s.LastTry, App: "settings", Params: map[string]any{"section": "backup"}})
		}
	}

	if !kids && n.on("claude") {
		var log []claudeLog
		_ = k.KV.GetInto("notify", "log", &log)
		for _, c := range log {
			out = append(out, notice{ID: c.ID, Kind: "claude", Title: c.Title, Body: c.Body, At: c.At,
				App: "claude", Params: map[string]any{"tab": "tasks"}})
		}
	}
	if !kids && (n.on("shared") || n.on("folder")) {
		var log []claudeLog
		_ = k.KV.GetInto("notify", "shared", &log)
		for _, c := range log {
			if strings.HasPrefix(c.ID, "folder:") && !n.on("folder") || !strings.HasPrefix(c.ID, "folder:") && !n.on("shared") {
				continue
			}
			n := notice{ID: c.ID, Kind: "share", Title: c.Title, Body: c.Body, At: c.At, App: "todo"}
			if strings.HasPrefix(c.ID, "system:") { // from KindleOS itself (stock.go)
				n.Kind, n.App, n.Params = "system", "settings", map[string]any{"section": "memory", "only": true}
			} else if strings.HasPrefix(c.ID, "folder:") { // files from the computer (pcfolder.go)
				n.Kind, n.App, n.Params = "folder", "settings", map[string]any{"section": "folder", "only": true}
			}
			out = append(out, n)
		}
	}
	// a locked app's notices say only that something is there
	for i := range out {
		if !k.lockedApp(out[i].App) {
			continue
		}
		switch out[i].Kind {
		case "task":
			out[i].Title, out[i].Body = "A task is due", "To-Do is locked: open it to see"
		case "event":
			out[i].Title, out[i].Body = "An event is coming up", "Calendar is locked: open it to see"
		}
	}
	return out, next, alertNext
}

// List is what the shell shows: the notices not dismissed, alerts first, then
// the newest first; unread counts those not yet read.
func (n *Notify) List() (items []notice, unread int, next time.Time) {
	now := n.clock()
	all, next, _ := n.raw(now)
	n.mu.Lock()
	dis, read := n.marks("dismissed"), n.marks("read")
	n.mu.Unlock()
	items = []notice{}
	for _, it := range all {
		if _, gone := dis[it.ID]; gone {
			continue
		}
		_, it.Read = read[it.ID]
		if !it.Read {
			unread++
		}
		items = append(items, it)
	}
	sort.SliceStable(items, func(i, j int) bool {
		if items[i].Alert != items[j].Alert {
			return items[i].Alert
		}
		if items[i].At != items[j].At {
			return items[i].At > items[j].At
		}
		return items[i].ID < items[j].ID
	})
	return items, unread, next
}

// Alert is the notice the lock screen shows (nil: none, or the banner is off).
// Events come first, the soonest; then a finished timer.
func (n *Notify) Alert() *notice {
	if n == nil || !n.k.Settings.Bool("notify.lock", true) {
		return nil
	}
	items, _, _ := n.List()
	var best *notice
	for i := range items {
		it := &items[i]
		if !it.Alert {
			continue
		}
		if best == nil || (it.Kind == "event" && best.Kind != "event") ||
			(it.Kind == best.Kind && it.When < best.When) {
			best = it
		}
	}
	return best
}

// NextAlert is when the next lock-screen alert starts or ends (zero: none),
// for the RTC wake. Other changes to the list (midnight, an event coming
// into the hour) don't wake the Kindle.
func (n *Notify) NextAlert() time.Time {
	if n == nil || !n.k.Settings.Bool("notify.lock", true) || !n.k.Settings.Bool("notify.wake", true) {
		return time.Time{}
	}
	_, _, next := n.raw(n.clock())
	return next
}

// mark adds ids (every listed notice when ids is empty) to notify/<key> and
// drops old marks that match nothing any more.
func (n *Notify) mark(key string, ids []string) error {
	now := n.clock()
	all, _, _ := n.raw(now)
	n.mu.Lock()
	defer n.mu.Unlock()
	m := n.marks(key)
	live := map[string]bool{}
	for _, it := range all {
		live[it.ID] = true
	}
	ms := n.now().UnixMilli()
	if len(ids) == 0 {
		for id := range live {
			if _, ok := m[id]; !ok {
				m[id] = ms
			}
		}
	}
	for _, id := range ids {
		if id != "" && len(id) <= 400 {
			m[id] = ms
		}
	}
	for id, at := range m {
		if !live[id] && ms-at > notifyKeep.Milliseconds() {
			delete(m, id)
		}
	}
	if len(m) > 2000 { // a runaway caller can't grow it without end
		return errors.New("too many marks")
	}
	return n.saveMarks(key, m)
}

// QuietUntil is when quiet hours end ("07:00"), or "" when it isn't quiet now.
func (n *Notify) QuietUntil() string {
	if n == nil {
		return ""
	}
	now := n.clock()
	if !n.quietAt(now) {
		return ""
	}
	_, to, _ := n.quietSpan()
	return fmt.Sprintf("%02d:%02d", to/60, to%60)
}

// signature changes whenever what the shell shows would.
func signature(items []notice, unread int, quiet string) string {
	var b strings.Builder
	fmt.Fprintf(&b, "%d|%s|", unread, quiet)
	for _, it := range items {
		fmt.Fprintf(&b, "%s/%s/%t/%t;", it.ID, it.Body, it.Alert, it.Read)
	}
	return b.String()
}

// check publishes a "notify" event when the list changed.
func (n *Notify) check() time.Time {
	items, unread, next := n.List()
	sig := signature(items, unread, n.QuietUntil())
	n.mu.Lock()
	changed := sig != n.sig
	n.sig = sig
	n.mu.Unlock()
	if changed {
		n.k.Events.Publish("notify", map[string]any{"unread": unread, "count": len(items)})
	}
	n.ring(items)
	return next
}

// ring rings a timer that has just ended through what is connected by Bluetooth, once (bluetooth.go).
func (n *Notify) ring(items []notice) {
	for _, it := range items {
		if it.Kind != "timer" {
			continue
		}
		n.mu.Lock()
		first := n.rung != it.ID
		n.rung = it.ID
		n.mu.Unlock()
		if first && n.clock().Sub(time.UnixMilli(it.When)) < time.Minute {
			go n.k.Bluetooth.Ring()
		}
	}
}

// Run keeps the list current: at the next moment it changes by the clock
// (at most a minute away), and soon after a poke.
func (n *Notify) Run() { n.RunCtx(context.Background()) }

// RunCtx is Run until ctx ends (the Self-test's sandbox stops its own).
func (n *Notify) RunCtx(ctx context.Context) {
	for {
		next := n.check()
		wait := time.Minute
		if !next.IsZero() {
			if d := time.Until(next) + time.Second; d < wait {
				wait = d
			}
		}
		if wait < time.Second {
			wait = time.Second
		}
		select {
		case <-ctx.Done():
			return
		case <-n.poke:
			time.Sleep(300 * time.Millisecond) // let a burst of writes land
		case <-time.After(wait):
		}
	}
}

func (k *Kernel) notifyRoutes(mux *routeMux) {
	mux.HandleFunc("/api/notify", func(w http.ResponseWriter, r *http.Request) {
		items, unread, next := k.Notify.List()
		var nx int64
		if !next.IsZero() {
			nx = next.UnixMilli()
		}
		writeJSON(w, map[string]any{"items": items, "unread": unread, "next": nx, "quiet": k.Notify.QuietUntil()})
	})
	// POST {} marks everything listed read; {ids: [...]} only those.
	mux.HandleFunc("/api/notify/read", func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodPost {
			writeErr(w, 405, errors.New("POST only"))
			return
		}
		var in struct{ IDs []string }
		_ = readJSON(r, &in)
		if err := k.Notify.mark("read", in.IDs); err != nil {
			writeErr(w, 400, err)
			return
		}
		k.Notify.check()
		writeJSON(w, map[string]any{"ok": true})
	})
	// POST {id} dismisses one; {all: true} every one listed.
	mux.HandleFunc("/api/notify/dismiss", func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodPost {
			writeErr(w, 405, errors.New("POST only"))
			return
		}
		var in struct {
			ID  string
			All bool
		}
		if err := readJSON(r, &in); err != nil {
			writeErr(w, 400, err)
			return
		}
		if in.ID == "" && !in.All {
			writeErr(w, 400, errors.New("say which: id or all"))
			return
		}
		ids := []string{in.ID}
		if in.All {
			ids = nil
		}
		if err := k.Notify.mark("dismissed", ids); err != nil {
			writeErr(w, 400, err)
			return
		}
		k.Notify.check()
		writeJSON(w, map[string]any{"ok": true})
	})
}

// ---- Claude tasks
//
// Tasks run on the computer, so the kernel has to ask kosbridge how they are
// doing. It only asks while there is reason to: a chat or delegate request
// went through the proxy, or a /state answer the Claude app fetched showed a
// task running. It then asks every 30 s (with peek=1, so the bridge doesn't
// count it as the Claude app being open) until nothing runs and Claude isn't
// answering, for six hours at most.

type claudeWatch struct {
	mu      sync.Mutex
	running bool
	armed   int64           // unix ms the watch was first armed in this run: older finished tasks are history
	seen    map[string]bool // tasks seen running
	poll    time.Duration   // tests shorten it
}

type bridgeTask struct {
	ID      string `json:"id"`
	Project string `json:"project"`
	Task    string `json:"task"`
	State   string `json:"state"`
	Result  string `json:"result"`
	Ended   int64  `json:"ended"`
}

type bridgeState struct {
	Busy  bool         `json:"busy"`
	Tasks []bridgeTask `json:"tasks"`
}

// sawProxy is called for each proxied bridge request: path, method and,
// for a /state answer, its body.
func (n *Notify) sawProxy(method, path string, body []byte) {
	if n == nil {
		return
	}
	switch {
	case method == http.MethodPost && (path == "/delegate" || path == "/chat"):
		n.watchClaude()
	case path == "/state" && body != nil:
		var st bridgeState
		if json.Unmarshal(body, &st) == nil {
			if n.noteTasks(st) || st.Busy {
				n.watchClaude()
			}
		}
	}
}

// noteTasks logs tasks that finished since the watch was armed; it reports
// whether any still runs.
func (n *Notify) noteTasks(st bridgeState) bool {
	cw := &n.cw
	cw.mu.Lock()
	if cw.seen == nil {
		cw.seen = map[string]bool{}
	}
	armed := cw.armed
	var done []bridgeTask
	running := false
	for _, t := range st.Tasks {
		switch t.State {
		case "running":
			running = true
			cw.seen[t.ID] = true
		case "done", "failed":
			if cw.seen[t.ID] || (armed > 0 && t.Ended >= armed) {
				done = append(done, t)
				delete(cw.seen, t.ID)
			}
		}
	}
	cw.mu.Unlock()
	if len(done) > 0 {
		n.logClaude(done)
	}
	return running
}

func (n *Notify) logClaude(done []bridgeTask) {
	n.mu.Lock()
	defer n.mu.Unlock()
	var log []claudeLog
	_ = n.k.KV.GetInto("notify", "log", &log)
	have := map[string]bool{}
	for _, c := range log {
		have[c.ID] = true
	}
	added := false
	for _, t := range done {
		id := "claude:" + t.ID
		if have[id] || t.ID == "" {
			continue
		}
		title := "Claude finished a task"
		if t.State == "failed" {
			title = "Claude’s task failed"
		}
		task := strings.Join(strings.Fields(t.Task), " ")
		if r := []rune(task); len(r) > 120 {
			task = string(r[:119]) + "…"
		}
		body := task
		if t.Project != "" {
			body = t.Project + " · " + task
		}
		at := t.Ended
		if at == 0 {
			at = n.now().UnixMilli()
		}
		log = append([]claudeLog{{ID: id, Title: title, Body: body, At: at, Failed: t.State == "failed"}}, log...)
		have[id] = true
		added = true
	}
	if !added {
		return
	}
	cut := n.now().Add(-notifyKeep).UnixMilli()
	keep := log[:0]
	for _, c := range log {
		if c.At >= cut && len(keep) < notifyLogMax {
			keep = append(keep, c)
		}
	}
	raw, _ := json.Marshal(keep)
	if n.k.KV.Put("notify", "log", raw) == nil {
		n.k.Events.Publish("kv", map[string]string{"app": "notify", "key": "log", "by": "kernel"})
	}
	n.Poke()
}

// Post adds a notice that isn't made from other data (kv notify/shared: a
// list another Kindle stopped sharing). Kept 30 days, 50 at most.
func (n *Notify) Post(kind, title, body string) {
	n.post(kind, func(log []claudeLog) (claudeLog, []claudeLog) { return claudeLog{Title: title, Body: body}, log })
}

// Gather adds a notice about names, the newest first, and takes up into it what an earlier one of
// its kind said that nobody has read yet: files that come one by one are one notice, not twenty.
func (n *Notify) Gather(kind string, names []string, say func(names []string) (title, body string)) {
	n.post(kind, func(log []claudeLog) (claudeLog, []claudeLog) {
		read, gone := n.marks("read"), n.marks("dismissed")
		all := append([]string{}, names...)
		rest := make([]claudeLog, 0, len(log))
		for _, c := range log {
			_, r := read[c.ID]
			_, g := gone[c.ID]
			if r || g || len(c.Names) == 0 || !strings.HasPrefix(c.ID, kind+":") {
				rest = append(rest, c)
				continue
			}
			for _, x := range c.Names {
				if !slices.Contains(all, x) && len(all) < 500 {
					all = append(all, x)
				}
			}
		}
		title, body := say(all)
		return claudeLog{Title: title, Body: body, Names: all}, rest
	})
}

func (n *Notify) post(kind string, with func([]claudeLog) (claudeLog, []claudeLog)) {
	n.mu.Lock()
	var log []claudeLog
	_ = n.k.KV.GetInto("notify", "shared", &log)
	now := n.now()
	c, log := with(log)
	c.ID, c.At = kind+":"+fmt.Sprint(now.UnixNano()), now.UnixMilli()
	log = append([]claudeLog{c}, log...)
	cut := now.Add(-notifyKeep).UnixMilli()
	keep := log[:0]
	for _, c := range log {
		if c.At >= cut && len(keep) < notifyLogMax {
			keep = append(keep, c)
		}
	}
	raw, _ := json.Marshal(keep)
	_ = n.k.KV.Put("notify", "shared", raw)
	n.mu.Unlock()
	n.Poke()
}

// watchClaude starts the poller unless it runs already.
func (n *Notify) watchClaude() {
	cw := &n.cw
	cw.mu.Lock()
	if cw.armed == 0 {
		cw.armed = n.now().UnixMilli() - 5000
	}
	if cw.running {
		cw.mu.Unlock()
		return
	}
	cw.running = true
	every := cw.poll
	if every == 0 {
		every = 30 * time.Second
	}
	cw.mu.Unlock()
	go func() {
		defer func() { cw.mu.Lock(); cw.running = false; cw.mu.Unlock() }()
		stop := time.Now().Add(6 * time.Hour)
		quiet := 0 // polls in a row with nothing running
		for time.Now().Before(stop) {
			time.Sleep(every)
			st, err := n.k.bridgeState()
			if err != nil {
				quiet++
			} else if n.noteTasks(st) || st.Busy {
				quiet = 0
			} else {
				quiet++
			}
			if quiet >= 2 { // twice: a chat may delegate just after it stops being busy
				return
			}
		}
	}()
}

// bridgeState asks kosbridge for its state without counting as the Claude app.
func (k *Kernel) bridgeState() (bridgeState, error) {
	var st bridgeState
	base := k.bridgeURL()
	tok, _ := k.Secrets.Get(bridgeSecret).(string)
	if base == "" || tok == "" {
		return st, errors.New("not paired")
	}
	req, err := http.NewRequest(http.MethodGet, base+"/state?peek=1", nil)
	if err != nil {
		return st, err
	}
	req.Header.Set("X-Bridge-Token", tok)
	c := &http.Client{Timeout: 15 * time.Second}
	resp, err := c.Do(req)
	if err != nil {
		return st, err
	}
	defer resp.Body.Close()
	if resp.StatusCode != 200 {
		return st, fmt.Errorf("bridge: %d", resp.StatusCode)
	}
	raw, err := io.ReadAll(io.LimitReader(resp.Body, 4<<20))
	if err != nil {
		return st, err
	}
	err = json.NewDecoder(bytes.NewReader(raw)).Decode(&st)
	return st, err
}
