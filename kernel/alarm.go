package main

// Alarms with a sunrise: the Kindle has no speaker, so an alarm is light.
// Before the alarm time the front light rises from off to the alarm's level
// (slowly at first, as dawn does) and, on a Kindle with warm light, from amber
// towards the usual warmth; at the alarm time the shell shows the alarm screen
// at full light until Stop or Snooze, or for 30 minutes.
//
// The alarms are Clock's kv clock/alarms:
//
//	[{id, time "07:00", days [1..5] (0 Sunday; none: once), on, sunrise (min), level, label}]
//
// A sleeping Kindle can't run timers: the lock screen's RTC wake-up includes
// the next sunrise (NextWake), and a "wake" power event pokes the loop, which
// works from the wall clock. While an alarm runs the Kindle is kept awake and
// its screen woken (screenWaker, where the device has one).

import (
	"context"
	"encoding/json"
	"errors"
	"math"
	"net/http"
	"strings"
	"sync"
	"time"
)

const (
	alarmRingFor   = 30 * time.Minute // then it stops by itself
	alarmStep      = 15 * time.Second // the light changes this often during a sunrise
	alarmTryFor    = 60 * time.Second // "Try the sunrise" in Clock
	alarmSnoozeMin = 9
)

type alarmDef struct {
	ID      string `json:"id"`
	Time    string `json:"time"`
	Days    []int  `json:"days"`
	On      bool   `json:"on"`
	Sunrise int    `json:"sunrise"` // minutes; 0: no sunrise, the light comes on at the time
	Level   int    `json:"level"`   // the front light it rises to (1 to the device's maximum)
	Label   string `json:"label"`
}

// alarmRun is an alarm in progress (or a try).
type alarmRun struct {
	ID     string    `json:"id"`
	Label  string    `json:"label"`
	At     time.Time `json:"-"`
	Start  time.Time `json:"-"`
	AtMs   int64     `json:"at"`
	Level  int       `json:"level"`
	State  string    `json:"state"` // "sunrise", "ring"
	Try    bool      `json:"try"`
	Snooze bool      `json:"snooze"`

	prevLight, prevWarmth int
	hasWarmth             bool
	lastLight             int
}

// screenWaker is a device that can leave the screensaver (the Kindle).
type screenWaker interface{ WakeScreen() error }

type Alarms struct {
	k      *Kernel
	mu     sync.Mutex
	poke   chan struct{}
	now    func() time.Time // for tests
	active *alarmRun
	snooze map[string]time.Time // id → when it rings again
	done   map[string]time.Time // id → the ring time already handled
	last   time.Time            // the last look with nothing on: a ring since then (the Kindle slept through it, or another alarm was on) still rings
	aside  []*alarmRun          // sunrises another alarm rang into: they go on after it
}

func NewAlarms(k *Kernel) *Alarms {
	return &Alarms{k: k, poke: make(chan struct{}, 1), snooze: map[string]time.Time{}, done: map[string]time.Time{}}
}

func (a *Alarms) clock() time.Time {
	t := wall()
	if a.now != nil {
		t = a.now()
	}
	// the clock on the screen: the zone set in Settings, when one is
	if loc := a.k.Location(); loc != nil {
		t = t.In(loc)
	}
	return t
}

func (a *Alarms) Poke() {
	select {
	case a.poke <- struct{}{}:
	default:
	}
}

func (a *Alarms) list() []alarmDef {
	var l []alarmDef
	_ = a.k.KV.GetInto("clock", "alarms", &l)
	return l
}

// nextRing is when an alarm rings next, after `after` (zero: never).
func nextRing(al alarmDef, after time.Time) time.Time {
	hm, err := time.Parse("15:04", al.Time)
	if err != nil || !al.On {
		return time.Time{}
	}
	days := map[int]bool{}
	for _, d := range al.Days {
		if d >= 0 && d <= 6 {
			days[d] = true
		}
	}
	for i := 0; i <= 7; i++ {
		d := time.Date(after.Year(), after.Month(), after.Day()+i, hm.Hour(), hm.Minute(), 0, 0, after.Location())
		if !d.After(after) {
			continue
		}
		if len(days) == 0 || days[int(d.Weekday())] {
			return d
		}
	}
	return time.Time{}
}

type alarmNext struct {
	def   alarmDef
	at    time.Time
	start time.Time
	snz   bool
}

// upcoming: the next alarm to start (its sunrise, or its ring), counting the
// rings since the last look, so one the Kindle slept through still rings;
// a ring already handled is skipped.
func (a *Alarms) upcoming(now time.Time) *alarmNext {
	return a.pick(now, func(n, best alarmNext) bool { return n.start.Before(best.start) }, nil)
}

// due: the alarm whose own time (not its sunrise) has come, the earliest first.
func (a *Alarms) due(now time.Time) *alarmNext {
	return a.pick(now, func(n, best alarmNext) bool { return n.at.Before(best.at) }, func(n alarmNext) bool { return !now.Before(n.at) })
}

func (a *Alarms) pick(now time.Time, first func(n, best alarmNext) bool, only func(n alarmNext) bool) *alarmNext {
	var best *alarmNext
	from := a.last
	if from.IsZero() || from.After(now) {
		from = now.Add(-time.Second)
	}
	if from.Before(now.Add(-alarmRingFor)) {
		from = now.Add(-alarmRingFor)
	}
	consider := func(n alarmNext) {
		if n.at.IsZero() || !n.at.After(from) {
			return
		}
		if d, ok := a.done[n.def.ID]; ok && d.Equal(n.at) {
			return
		}
		if only != nil && !only(n) {
			return
		}
		if best == nil || first(n, *best) {
			c := n
			best = &c
		}
	}
	defs := a.list()
	for _, al := range defs {
		at := nextRing(al, from)
		sr := time.Duration(clamp(al.Sunrise, 0, 60)) * time.Minute
		consider(alarmNext{def: al, at: at, start: at.Add(-sr)})
	}
	for id, at := range a.snooze {
		for _, al := range defs {
			if al.ID == id {
				consider(alarmNext{def: al, at: at, start: at, snz: true})
			}
		}
	}
	return best
}

// NextWake is when a sleeping Kindle must wake for an alarm (zero: no need).
func (a *Alarms) NextWake() time.Time {
	a.mu.Lock()
	defer a.mu.Unlock()
	if a.active != nil || len(a.aside) > 0 {
		return a.clock().Add(alarmStep)
	}
	if n := a.upcoming(a.clock()); n != nil {
		return n.start
	}
	return time.Time{}
}

// step moves the alarms on to now and says when to look again (within a
// minute, so the window for rings slept through stays short).
func (a *Alarms) step() time.Duration {
	a.mu.Lock()
	defer a.mu.Unlock()
	now := a.clock()
	defer func() {
		// while one is on the others wait: what falls in that time rings after it
		if a.active == nil && len(a.aside) == 0 {
			a.last = now
		}
	}()
	if n := len(a.aside); a.active == nil && n > 0 {
		r := a.aside[n-1]
		a.aside = a.aside[:n-1]
		if now.Sub(r.At) < alarmRingFor {
			a.start(r, now)
			return time.Second
		}
	}
	// a snooze that has passed without ringing (the Kindle was off) is dropped
	for id, at := range a.snooze {
		if now.Sub(at) > alarmRingFor {
			delete(a.snooze, id)
		}
	}
	if r := a.active; r != nil {
		switch {
		case r.Try && !now.Before(r.At):
			a.stopLocked(true)
		case r.State == "sunrise" && a.due(now) != nil:
			// another one's time comes while this one's light still rises
			n := a.due(now)
			if r.Try {
				a.stopLocked(true)
			} else {
				a.aside = append(a.aside, r)
			}
			a.begin(n, now)
			a.active.prevLight, a.active.prevWarmth = r.prevLight, r.prevWarmth
			return time.Second
		case r.State == "sunrise" && !now.Before(r.At):
			r.State = "ring"
			a.light(r, 1)
			a.bell(r)
			a.publish()
		case r.State == "sunrise":
			a.light(r, float64(now.Sub(r.Start))/float64(r.At.Sub(r.Start)))
			return minDur(alarmStep, r.At.Sub(now))
		case r.State == "ring" && now.Sub(r.At) >= alarmRingFor:
			a.stopLocked(true)
		}
		if a.active != nil {
			return minDur(time.Minute, a.active.At.Add(alarmRingFor).Sub(now))
		}
	}
	n := a.upcoming(now)
	if n == nil {
		return time.Minute
	}
	if now.Before(n.start) {
		return minDur(time.Minute, n.start.Sub(now))
	}
	a.begin(n, now)
	return time.Second
}

func minDur(a, b time.Duration) time.Duration {
	if b < time.Second {
		b = time.Second
	}
	if b < a {
		return b
	}
	return a
}

// begin starts an alarm: the light from off (or straight to its level without
// a sunrise), the Kindle kept awake and its screen woken.
func (a *Alarms) begin(n *alarmNext, now time.Time) {
	st := a.k.Dev.Status()
	lvl := clamp(n.def.Level, 1, maxInt(st.FrontMax, 1))
	r := &alarmRun{ID: n.def.ID, Label: n.def.Label, At: n.at, Start: n.start, AtMs: n.at.UnixMilli(), Level: lvl,
		State: "sunrise", Snooze: n.snz, prevLight: st.Frontlight, prevWarmth: st.Warmth, hasWarmth: st.HasWarmth, lastLight: -1}
	a.done[n.def.ID] = n.at
	delete(a.snooze, n.def.ID)
	// a once-only alarm is off once it has started
	if len(n.def.Days) == 0 && !n.snz {
		var defs []alarmDef
		was, _ := a.k.KV.Get("clock", "alarms")
		_ = json.Unmarshal(was, &defs)
		for i := range defs {
			if defs[i].ID == n.def.ID {
				defs[i].On = false
			}
		}
		if raw, err := json.Marshal(defs); err == nil {
			_, _ = a.k.KV.PutItems("clock", "alarms", was, raw)
			a.k.Events.Publish("kv", map[string]string{"app": "clock", "key": "alarms"})
		}
	}
	a.start(r, now)
}

// start puts an alarm on: its light, the Kindle awake, the alarm screen.
func (a *Alarms) start(r *alarmRun, now time.Time) {
	a.active, r.lastLight = r, -1
	a.k.Awake("alarm", true)
	if w, ok := a.k.Dev.(screenWaker); ok {
		_ = w.WakeScreen()
	}
	if !now.Before(r.At) {
		r.State = "ring"
		a.light(r, 1)
		a.bell(r)
	} else {
		a.light(r, float64(now.Sub(r.Start))/float64(r.At.Sub(r.Start)))
	}
	a.publish()
}

// bell rings an alarm through what is connected by Bluetooth, over and over until it stops (bluetooth.go).
// With nothing connected it does nothing: the light and the screen are the alarm.
func (a *Alarms) bell(r *alarmRun) {
	go func() {
		for on := true; on && a.k.Bluetooth.Ring(); {
			time.Sleep(alarmBellRest)
			a.mu.Lock()
			on = a.active == r && r.State == "ring"
			a.mu.Unlock()
		}
	}()
}

var alarmBellRest = 1500 * time.Millisecond

// light sets the front light (and warmth) for a sunrise this far along (0..1).
// Dawn starts slowly: the level follows the square of the time.
func (a *Alarms) light(r *alarmRun, frac float64) {
	frac = math.Max(0, math.Min(1, frac))
	lv := int(math.Round(float64(r.Level) * frac * frac))
	if lv < 1 {
		lv = 1
	}
	if lv != r.lastLight {
		_ = a.k.Dev.SetFrontlight(lv)
		r.lastLight = lv
		if r.hasWarmth {
			// from the warmest towards the warmth the Kindle had
			_ = a.k.Dev.SetWarmth(int(math.Round(24 - float64(24-r.prevWarmth)*frac)))
		}
	}
}

// stopLocked ends the alarm. restore puts the light back as it was (when
// nobody stopped it, or after a try); Stop and Snooze keep it on to read by.
func (a *Alarms) stopLocked(restore bool) {
	r := a.active
	if r == nil {
		return
	}
	a.active = nil
	if restore {
		_ = a.k.Dev.SetFrontlight(r.prevLight)
		if r.hasWarmth {
			_ = a.k.Dev.SetWarmth(r.prevWarmth)
		}
	}
	a.k.Awake("alarm", false)
	a.publish()
}

// publish tells the shell (the alarm screen) what is happening.
// Running: a sunrise or a ringing alarm is on.
func (a *Alarms) Running() bool {
	a.mu.Lock()
	defer a.mu.Unlock()
	return a.active != nil
}

func (a *Alarms) publish() {
	a.k.Events.Publish("alarm", a.stateLocked())
}

func (a *Alarms) stateLocked() map[string]any {
	out := map[string]any{"active": nil, "next": nil}
	if a.active != nil {
		out["active"] = *a.active
	}
	if n := a.upcoming(a.clock()); n != nil {
		out["next"] = map[string]any{"id": n.def.ID, "label": n.def.Label, "at": n.at.UnixMilli(), "start": n.start.UnixMilli(), "snooze": n.snz}
	}
	return out
}

func (a *Alarms) RunCtx(ctx context.Context) {
	for {
		wait := a.step()
		select {
		case <-ctx.Done():
			return
		case <-a.poke:
			time.Sleep(200 * time.Millisecond)
		case <-time.After(wait):
		}
	}
}

func (a *Alarms) Run() { a.RunCtx(context.Background()) }

// ---------------------------------------------------------------- Kindle

// WakeScreen leaves the screensaver, as the power button does, so the alarm
// screen and the rising light can be seen. (Untested on the device.)
func (d *KindleDevice) WakeScreen() error {
	st := strings.ToLower(lipcGetStr("com.lab126.powerd", "state"))
	if strings.Contains(st, "screensaver") || strings.Contains(st, "suspend") {
		return lipcSetInt("com.lab126.powerd", "powerButton", 1)
	}
	return nil
}

// LockedNow: powerd says the screensaver is up (or the Kindle is on its way
// to sleep). Asked once when kosd starts.
func (d *KindleDevice) LockedNow() bool {
	st := strings.ToLower(lipcGetStr("com.lab126.powerd", "state"))
	return strings.Contains(st, "screensaver") || strings.Contains(st, "suspend")
}

// ---------------------------------------------------------------- routes

func (k *Kernel) alarmRoutes(mux *routeMux) {
	mux.HandleFunc("/api/alarm", func(w http.ResponseWriter, r *http.Request) {
		k.Alarms.mu.Lock()
		out := k.Alarms.stateLocked()
		k.Alarms.mu.Unlock()
		writeJSON(w, out)
	})
	// Stop: the light stays on to read by. With nothing ringing it cancels a
	// snooze ("I'm up").
	mux.HandleFunc("/api/alarm/stop", func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodPost {
			writeErr(w, 405, errors.New("POST only"))
			return
		}
		a := k.Alarms
		a.mu.Lock()
		if a.active == nil && len(a.snooze) > 0 {
			a.snooze = map[string]time.Time{}
			a.publish()
		}
		a.stopLocked(a.active != nil && a.active.Try)
		a.mu.Unlock()
		a.Poke()
		writeJSON(w, map[string]bool{"ok": true})
	})
	// Snooze {minutes} (9 when left out): rings again, without a sunrise.
	mux.HandleFunc("/api/alarm/snooze", func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodPost {
			writeErr(w, 405, errors.New("POST only"))
			return
		}
		var in struct{ Minutes int }
		_ = readJSON(r, &in)
		if in.Minutes <= 0 {
			in.Minutes = alarmSnoozeMin
		}
		a := k.Alarms
		a.mu.Lock()
		if a.active == nil || a.active.Try {
			a.mu.Unlock()
			writeErr(w, 409, errors.New("no alarm is ringing"))
			return
		}
		at := a.clock().Add(time.Duration(clamp(in.Minutes, 1, 60)) * time.Minute).Truncate(time.Second)
		a.snooze[a.active.ID] = at
		a.stopLocked(false)
		a.mu.Unlock()
		a.Poke()
		writeJSON(w, map[string]any{"at": at.UnixMilli()})
	})
	// Try {level}: a one-minute sunrise, then the light as it was.
	mux.HandleFunc("/api/alarm/try", func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodPost {
			writeErr(w, 405, errors.New("POST only"))
			return
		}
		var in struct{ Level int }
		_ = readJSON(r, &in)
		a := k.Alarms
		a.mu.Lock()
		if a.active != nil && !a.active.Try {
			a.mu.Unlock()
			writeErr(w, 409, errors.New("an alarm is on"))
			return
		}
		a.stopLocked(true)
		now := a.clock()
		st := k.Dev.Status()
		a.active = &alarmRun{ID: "try", Label: "Sunrise", At: now.Add(alarmTryFor), Start: now, AtMs: now.Add(alarmTryFor).UnixMilli(),
			Level: clamp(in.Level, 1, maxInt(st.FrontMax, 1)), State: "sunrise", Try: true,
			prevLight: st.Frontlight, prevWarmth: st.Warmth, hasWarmth: st.HasWarmth, lastLight: -1}
		k.Awake("alarm", true)
		a.light(a.active, 0)
		a.publish()
		a.mu.Unlock()
		a.Poke()
		writeJSON(w, map[string]bool{"ok": true})
	})
}
