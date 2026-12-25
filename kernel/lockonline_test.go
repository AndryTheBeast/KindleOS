package main

import (
	"fmt"
	"net/http"
	"net/http/httptest"
	"sync"
	"testing"
	"time"
)

// nightKindle is a Kindle whose Wi-Fi is there but joined only when asked, and
// only after a while; reach false: no network it knows is near.
type nightKindle struct {
	*SimDevice
	mu     sync.Mutex
	st     Status
	reach  bool
	after  time.Duration
	joins  int   // tries (the first way of each)
	asks   []int // the ways, one after the other
	only   int   // the one way that joins here (-1: any)
	defers []int
	wakes  []int
	unlock int // presses of the button
}

func (d *nightKindle) Status() Status { d.mu.Lock(); defer d.mu.Unlock(); return d.st }
func (d *nightKindle) JoinWifi(way int) error {
	d.mu.Lock()
	defer d.mu.Unlock()
	d.asks = append(d.asks, way)
	if d.only < 0 && way == 0 {
		d.joins++
	}
	if d.reach && (d.only < 0 || way == d.only) {
		time.AfterFunc(d.after, func() { d.set(func(s *Status) { s.Online = true }) })
	}
	return nil
}
func (d *nightKindle) set(fn func(*Status)) { d.mu.Lock(); fn(&d.st); d.mu.Unlock() }
func (d *nightKindle) DeferSuspend(s int) error {
	d.mu.Lock()
	d.defers = append(d.defers, s)
	d.mu.Unlock()
	return nil
}
func (d *nightKindle) WakeIn(s int) error {
	d.mu.Lock()
	d.wakes = append(d.wakes, s)
	d.mu.Unlock()
	return nil
}
func (d *nightKindle) Wake() error { d.mu.Lock(); d.unlock++; d.mu.Unlock(); return nil }
func (d *nightKindle) asked() int  { d.mu.Lock(); defer d.mu.Unlock(); return d.joins }

func nightAt(t *testing.T) (*Kernel, *nightKindle, *int) {
	step, wait, ask := onlineStep, onlineWait, onlineAsk
	onlineStep, onlineWait, onlineAsk = 5*time.Millisecond, 300*time.Millisecond, 100*time.Millisecond
	t.Cleanup(func() { onlineStep, onlineWait, onlineAsk = step, wait, ask })
	k := newTestKernel(t)
	d := &nightKindle{SimDevice: k.Dev.(*SimDevice), st: Status{WifiOn: true, Battery: 60}, reach: true, after: 30 * time.Millisecond, only: -1}
	k.Dev = d
	var mu sync.Mutex
	asked := new(int)
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		mu.Lock()
		*asked++
		mu.Unlock()
		now := time.Now().UTC()
		fmt.Fprintf(w, `{"current":{"time":"%s","temperature_2m":9,"weather_code":0,"is_day":0},"hourly":{"time":["%s"],"temperature_2m":[9],"weather_code":[0]},"daily":{"time":["%s"],"weather_code":[0],"temperature_2m_max":[12],"temperature_2m_min":[5]}}`,
			now.Format("2006-01-02T15:00"), now.Format("2006-01-02T15:00"), now.Format("2006-01-02"))
	}))
	t.Cleanup(srv.Close)
	k.ext = map[string]string{"meteo": srv.URL}
	_ = k.Settings.Merge(map[string]any{"location": map[string]any{"name": "Quebec", "lat": 46.813, "lon": -71.208}, "lockscreen": map[string]any{"online": true, "enabled": true, "liveClock": false}})
	return k, d, asked
}

func (o *lockOnline) pace() time.Duration { o.mu.Lock(); defer o.mu.Unlock(); return o.every }

// ago moves the last try back, as if the Kindle had slept that long.
func (o *lockOnline) ago(d time.Duration) { o.mu.Lock(); o.last = wall().Add(-d); o.mu.Unlock() }

func (o *lockOnline) idle(t *testing.T) int {
	t.Helper()
	for end := time.Now().Add(10 * time.Second); ; time.Sleep(5 * time.Millisecond) {
		o.mu.Lock()
		quiet, missed := o.since.IsZero(), o.missed
		o.mu.Unlock()
		if quiet {
			return missed
		}
		if time.Now().After(end) {
			t.Fatal("it never ended")
		}
	}
}

// Locked for half an hour, the Kindle joins its network by itself, asks for the
// forecast and draws it; not sooner, not unlocked, not with the switch off.
func TestOnlineWhileLocked(t *testing.T) {
	k, d, asked := nightAt(t)
	l := k.Lock
	k.online.ago(time.Hour)
	l.react("wake")
	if d.asked() != 0 {
		t.Fatal("it went online on an open Kindle")
	}
	l.react("lock")
	l.react("wake")
	if d.asked() != 0 {
		t.Fatal("it went online a moment after the lock")
	}
	k.online.ago(onlineEvery + time.Second)
	_ = k.Settings.Merge(map[string]any{"lockscreen": map[string]any{"online": false}})
	l.react("wake")
	if d.asked() != 0 {
		t.Fatal("it went online with the switch off")
	}
	_ = k.Settings.Merge(map[string]any{"lockscreen": map[string]any{"online": true}})
	l.react("wake")
	l.react("tick") // the clock's own next minute: one try is enough
	l.react("suspend")
	d.mu.Lock()
	kept := fmt.Sprint(d.defers)
	d.mu.Unlock()
	if kept != "[15]" {
		t.Fatalf("while it fetches the Kindle must stay awake: %s", kept)
	}
	if missed := k.online.idle(t); missed != 0 || d.asked() != 1 || *asked != 1 {
		t.Fatalf("missed %d, joined %d times, the forecast asked %d times", missed, d.asked(), *asked)
	}
	if f := k.Weather.Cached(); f == nil || f.Temp != 9 {
		t.Fatalf("the forecast didn't arrive: %+v", f)
	}
	l.react("lock") // powerd says it again after a sleep: the half hour goes on
	k.online.ago(onlineEvery / 2)
	l.react("lock")
	if left := time.Until(k.online.due()); left > onlineEvery/2+time.Minute {
		t.Fatalf("a second word of the same lock began the half hour anew: %s left", left)
	}
	// still online (the charger): it only fetches
	k.online.ago(onlineEvery + time.Second)
	k.Weather.mu.Lock()
	for key, c := range k.Weather.cache {
		c.at = wall().Add(-29 * time.Minute)
		k.Weather.cache[key] = c
	}
	k.Weather.mu.Unlock()
	l.react("tick")
	if k.online.idle(t); d.asked() != 1 || *asked != 2 {
		t.Fatalf("online already: joined %d times, the forecast asked %d times", d.asked(), *asked)
	}
	l.react("unlock")
	k.online.ago(time.Hour)
	l.react("wake")
	if k.online.idle(t); *asked != 2 {
		t.Fatal("it fetched after the unlock")
	}
}

// The Kindle's clock wakes it a few seconds early: that counts, or it would wake
// a second time for the try alone. And the "resuming" kosd asks for itself
// comes back to it as one more wake-up: no second drawing.
func TestOnlineOneWakeUpOneDrawing(t *testing.T) {
	k, d, _ := nightAt(t)
	l := k.Lock
	l.react("lock")
	k.online.ago(onlineEvery - 2*time.Minute)
	if draw, _, _ := l.react("wake"); !draw || d.asked() != 0 {
		t.Fatalf("two minutes early: drawn %v, joined %d times", draw, d.asked())
	}
	k.online.ago(onlineEvery - 10*time.Second)
	if draw, _, _ := l.react("wake"); !draw {
		t.Fatal("the wake-up itself wasn't drawn")
	}
	if draw, _, _ := l.react("wake"); draw {
		t.Fatal("drawn a second time, for the event it asked for itself")
	}
	if missed := k.online.idle(t); missed != 0 || d.asked() != 1 {
		t.Fatalf("ten seconds early: missed %d, joined %d times", missed, d.asked())
	}
	if draw, _, _ := l.react("wake"); !draw {
		t.Fatal("the next wake-up wasn't drawn")
	}
}

// Held awake by the lab on a lock screen with no network, nobody could reach the
// Kindle: the lab joins one itself. Not in its nap, not open, not with the Wi-Fi off.
func TestLabJoinsWhileLocked(t *testing.T) {
	k, d, _ := nightAt(t)
	l := k.Lab
	ways := func() string { d.mu.Lock(); defer d.mu.Unlock(); return fmt.Sprint(d.asks) }
	try := func(want, why string) {
		t.Helper()
		l.rejoin()
		if got := ways(); got != want {
			t.Fatalf("%s: asked %s, not %s", why, got, want)
		}
	}
	_ = k.Settings.Merge(map[string]any{"claude": map[string]any{"bridge": "http://127.0.0.1:9"}})
	_ = k.Secrets.Set(bridgeSecret, "tok")
	if err := l.setOn(true); err != nil {
		t.Fatal(err)
	}
	try("[]", "open")
	k.Lock.react("lock")
	l.mu.Lock()
	l.napUntil = wall().Add(time.Minute)
	l.mu.Unlock()
	try("[]", "in its nap")
	l.mu.Lock()
	l.napUntil = time.Time{}
	l.mu.Unlock()
	d.set(func(s *Status) { s.WifiOn = false })
	try("[]", "the Wi-Fi is off")
	d.set(func(s *Status) { s.WifiOn = true })
	try("[0]", "locked and alone")
	try("[0]", "a moment later: a join takes a few seconds")
	time.Sleep(onlineAsk)
	try("[0 1]", "the next way")
	_ = l.setOn(false)
	time.Sleep(onlineAsk)
	try("[0 1]", "Remote testing is off")
}

// A try that is due as the countdown to the sleep runs begins there and puts the
// sleep off, instead of beginning with the next drawing and falling asleep in it.
func TestOnlineDueInTheCountdown(t *testing.T) {
	k, d, asked := nightAt(t)
	k.Lock.react("lock")
	k.Lock.react("suspend")
	if d.asked() != 0 {
		t.Fatal("it went online a moment after the lock")
	}
	k.online.ago(onlineEvery - 30*time.Second)
	k.Lock.react("suspend")
	d.mu.Lock()
	kept := fmt.Sprint(d.defers)
	d.mu.Unlock()
	if kept != "[15]" {
		t.Fatalf("a try is due and the Kindle goes to sleep: %s", kept)
	}
	k.Lock.react("suspend") // the next word of the countdown: one try is enough
	if missed := k.online.idle(t); missed != 0 || d.asked() != 1 || *asked != 1 {
		t.Fatalf("missed %d, joined %d times, the forecast asked %d times", missed, d.asked(), *asked)
	}
}

// Held awake (an alarm, the lab) a locked Kindle doesn't sleep, although the
// countdown to the sleep has begun; let go, it does.
func TestHeldAwakeWhileLocked(t *testing.T) {
	k, d, _ := nightAt(t)
	defers := func() string { d.mu.Lock(); defer d.mu.Unlock(); return fmt.Sprint(d.defers) }
	k.Lock.react("lock")
	k.Lock.react("suspend")
	if got := defers(); got != "[]" {
		t.Fatalf("nobody holds it and the sleep was put off: %s", got)
	}
	k.Awake("alarm", true)
	k.Lock.react("suspend")
	if got := defers(); got != "[60]" {
		t.Fatalf("an alarm holds it awake, the sleep was put off by %s", got)
	}
	k.Awake("alarm", false)
	k.Lock.react("suspend")
	if got := defers(); got != "[60]" {
		t.Fatalf("let go and still kept from sleeping: %s", got)
	}
}

// The lab's "lock online=1": a try that finds no network unlocks the Kindle, or
// the lab could never come back to it; one that joins leaves it locked.
func TestLabComesBackWithoutANetwork(t *testing.T) {
	for _, reach := range []bool{false, true} {
		k, d, _ := nightAt(t)
		d.reach = reach
		_ = k.Secrets.Set(bridgeSecret, "tok")
		_ = k.Settings.Merge(map[string]any{"claude": map[string]any{"bridge": "http://127.0.0.1:9"}})
		if err := k.Lab.setOn(true); err != nil {
			t.Fatal(err)
		}
		k.Lock.react("lock")
		done := make(chan bool)
		go func() { k.Lab.onlineSoon(d, 45*time.Second, 10*time.Minute); done <- true }()
		for end := time.Now().Add(5 * time.Second); time.Until(k.online.due()) > 5*time.Minute || k.online.pace() != 10*time.Minute; time.Sleep(time.Millisecond) {
			if time.Now().After(end) {
				t.Fatal("the try wasn't brought forward")
			}
		}
		k.online.ago(onlineEvery)
		k.Lock.react("wake")
		if reach { // locked, it stays there for the next try; the unlock ends it
			if missed := k.online.idle(t); missed != 0 || d.unlock != 0 {
				t.Fatalf("missed %d, unlocked %d times", missed, d.unlock)
			}
			k.Lock.react("unlock")
		}
		select {
		case <-done:
		case <-time.After(10 * time.Second):
			t.Fatal("it never ended")
		}
		if d.unlock > 0 == reach {
			t.Fatalf("a network in reach: %v, unlocked %d times", reach, d.unlock)
		}
	}
}

// A firmware on which only one way of asking joins: the others are tried in
// turn, and the one that did it comes first the next time.
func TestOnlineFindsTheWay(t *testing.T) {
	k, d, asked := nightAt(t)
	l := k.Lock
	d.only = 2
	l.react("lock")
	for _, want := range []string{"[0 1 2]", "[2]", "[2]"} {
		d.set(func(s *Status) { s.Online = false })
		d.mu.Lock()
		d.asks = nil
		d.mu.Unlock()
		k.online.ago(onlineEvery + time.Second)
		l.react("wake")
		missed := k.online.idle(t)
		d.mu.Lock()
		got := fmt.Sprint(d.asks)
		d.mu.Unlock()
		if missed != 0 || got != want {
			t.Fatalf("missed %d, the ways asked were %s, not %s", missed, got, want)
		}
	}
	if *asked == 0 {
		t.Fatal("and nothing was fetched")
	}
}

// Without a network in reach it tries less and less often; with Wi-Fi off or a
// nearly empty battery it doesn't try, and doesn't wake the Kindle for it again
// and again.
func TestOnlineWithoutANetwork(t *testing.T) {
	k, d, asked := nightAt(t)
	l := k.Lock
	d.reach = false
	l.react("lock")
	for i, want := range []time.Duration{time.Hour, 2 * time.Hour, 4 * time.Hour, 4 * time.Hour} {
		k.online.ago(5 * time.Hour)
		l.react("wake")
		if missed := k.online.idle(t); missed != i+1 || d.asked() != i+1 {
			t.Fatalf("try %d: missed %d, asked %d times", i+1, missed, d.asked())
		}
		if left := time.Until(k.online.due()); left < want-time.Minute || left > want+time.Minute {
			t.Fatalf("after %d misses the next try is %s away, not %s", i+1, left, want)
		}
	}
	d.set(func(s *Status) { s.WifiOn = false })
	k.online.ago(5 * time.Hour)
	l.react("wake")
	l.react("wake")
	if k.online.idle(t); d.asked() != 4 {
		t.Fatal("it asked for a network with Wi-Fi off")
	}
	if s, ok := l.wakeSeconds(time.Now()); !ok || s < 3*3600 {
		t.Fatalf("Wi-Fi off: the Kindle would wake again in %d s", s)
	}
	d.set(func(s *Status) { s.WifiOn, s.Battery = true, 9 })
	k.online.ago(5 * time.Hour)
	l.react("wake")
	if k.online.idle(t); d.asked() != 4 {
		t.Fatal("it asked for a network on a nearly empty battery")
	}
	d.set(func(s *Status) { s.Plugged = true })
	d.reach = true
	k.online.ago(5 * time.Hour)
	l.react("wake")
	if missed := k.online.idle(t); missed != 0 || d.asked() != 5 || *asked != 1 {
		t.Fatalf("on the charger, in reach again: missed %d, joined %d, the forecast %d", missed, d.asked(), *asked)
	}
}

// The sleeping Kindle is woken for it: with the lock screen's clock off, and
// with KindleOS's lock screen off altogether.
func TestOnlineWakesTheKindle(t *testing.T) {
	k, d, _ := nightAt(t)
	l := k.Lock
	l.react("lock")
	last := func() int {
		d.mu.Lock()
		defer d.mu.Unlock()
		if len(d.wakes) == 0 {
			return 0
		}
		return d.wakes[len(d.wakes)-1]
	}
	l.react("suspend")
	if s := last(); s < 29*60 || s > 31*60 {
		t.Fatalf("the clock off: a wake-up in %d s, not in half an hour", s)
	}
	k.online.ago(20 * time.Minute)
	_ = k.Settings.Merge(map[string]any{"lockscreen": map[string]any{"enabled": false}})
	l.react("suspend")
	if s := last(); s < 9*60 || s > 11*60 {
		t.Fatalf("no lock screen of ours: a wake-up in %d s, not in ten minutes", s)
	}
	n := len(d.wakes)
	_ = k.Settings.Merge(map[string]any{"lockscreen": map[string]any{"online": false}})
	l.react("suspend")
	if len(d.wakes) != n {
		t.Fatal("the switch is off and it is woken all the same")
	}
}

// The battery saver leaves the Wi-Fi on for it, but only while locked.
func TestSaverLeavesTheWifiWhileLocked(t *testing.T) {
	k, dev, now := powerAt(t)
	_ = k.Settings.Merge(map[string]any{"batterySaver": map[string]any{"enabled": true, "idleMinutes": 5.0}, "lockscreen": map[string]any{"online": true}})
	k.Lock.react("lock")
	*now = now.Add(time.Hour)
	k.Power.Tick()
	if !dev.Status().WifiOn {
		t.Fatal("the saver turned the Wi-Fi off although new data is wanted while locked")
	}
	k.Lock.react("unlock")
	k.Power.Tick()
	if dev.Status().WifiOn {
		t.Fatal("unlocked and idle, the saver should have turned the Wi-Fi off")
	}
}
