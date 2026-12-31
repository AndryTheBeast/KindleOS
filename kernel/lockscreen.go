package main

import (
	"bytes"
	"context"
	"embed"
	"encoding/json"
	"fmt"
	"image"
	"image/color"
	"image/png"
	"log"
	"net/http"
	"os"
	"path/filepath"
	"regexp"
	"sort"
	"strconv"
	"strings"
	"sync"
	"sync/atomic"
	"time"

	"golang.org/x/image/font"
	"golang.org/x/image/font/opentype"
	"golang.org/x/image/math/fixed"
	"golang.org/x/text/unicode/norm"
)

// Lockscreen draws KindleOS's own lock screen over Amazon's screensaver.
//
//	goingToScreenSaver → render a PNG and push it to the panel with FBInk
//	readyToSuspend     → set an RTC alarm for the next minute (live clock)
//	wakeupFromSuspend  → redraw (no flash), the Kindle then sleeps again
//
// The same renderer serves /api/lockscreen/preview.png for Settings.

//go:embed fonts/*.ttf
var lockFonts embed.FS

type Lockscreen struct {
	k       *Kernel
	mu      sync.Mutex
	locked  bool
	redraws int
	letGo   bool      // kosd let go of the hold to lock it (lockNow)
	saver   bool      // in the screensaver (locked), lock screen on or off
	powerAt time.Time // the last lock, unlock or wake (the hang watch waits after one)
	drawn   time.Time // when the lock screen was last drawn (the awake ticker's guide)
	w, h    int
	fonts   map[string]*opentype.Font
	trail   []lockTrail // recent power events and draws, for the self-test
	early   *lockEarly  // the picture being made ahead of a lock (prepare)

	pressing atomic.Bool // kosd is locking it now (lockNow)

	rmu   sync.Mutex // one render at a time: alert and brief belong to it
	alert *notice    // the notification this render shows (notify.go), or nil
	brief *lockBrief // the morning brief this render shows (lockscreen_brief.go), or nil

	petCard *lockPet // the pet's card this render shows (petaround.go), or nil
}

// lockTrail is one power event ("lock", "suspend"…) or one draw ("draw",
// with the error if it failed), kept so the self-test can follow a real
// lock, sleep, wake and unlock.
type lockTrail struct {
	What string `json:"what"`
	At   int64  `json:"at"` // ms
	Err  string `json:"err,omitempty"`
}

func (l *Lockscreen) remember(what string, err error) {
	t := lockTrail{What: what, At: time.Now().UnixMilli()}
	if err != nil {
		t.Err = err.Error()
	}
	l.mu.Lock()
	l.trail = append(l.trail, t)
	if len(l.trail) > 100 {
		l.trail = l.trail[len(l.trail)-100:]
	}
	l.mu.Unlock()
}

// Trail returns the power events and draws since a time (ms).
func (l *Lockscreen) Trail(since int64) []lockTrail {
	l.mu.Lock()
	defer l.mu.Unlock()
	out := []lockTrail{}
	for _, t := range l.trail {
		if t.At >= since {
			out = append(out, t)
		}
	}
	return out
}

func NewLockscreen(k *Kernel) *Lockscreen {
	l := &Lockscreen{k: k, w: 1072, h: 1448, fonts: map[string]*opentype.Font{}}
	// Lato (SIL Open Font License, see fonts/OFL.txt). "light" draws the big clock.
	for name, file := range map[string]string{"regular": "Lato-Regular.ttf", "medium": "Lato-Bold.ttf", "bold": "Lato-Bold.ttf", "light": "Lato-Light.ttf"} {
		ttf, err := lockFonts.ReadFile("fonts/" + file)
		if err != nil {
			continue
		}
		f, err := opentype.Parse(ttf)
		if err == nil {
			l.fonts[name] = f
		}
	}
	// Optional custom fonts: ui/fonts/lock-{regular,medium,bold}.ttf
	for _, name := range []string{"regular", "medium", "bold", "light"} {
		if b, err := os.ReadFile(filepath.Join(k.ui(), "fonts", "lock-"+name+".ttf")); err == nil {
			if f, err := opentype.Parse(b); err == nil {
				l.fonts[name] = f
			}
		}
	}
	return l
}

// detectScreen asks FBInk for the real panel size (1072×1448 on the Kindle
// 11th gen, 1236×1648 on the Paperwhite 11th gen).
func (l *Lockscreen) detectScreen() {
	kd, ok := l.k.Dev.(*KindleDevice)
	if !ok || kd.fbink == "" {
		return
	}
	if w, h := panelSize(kd.fbink); w > 0 {
		l.w, l.h = w, h
	}
}

// panelSize asks FBInk for the screen's size; 0, 0: it doesn't say.
func panelSize(fbink string) (w, h int) {
	if fbink == "" {
		return
	}
	out, err := run(fbink, "-e")
	if err != nil {
		return
	}
	if m := regexp.MustCompile(`viewWidth=(\d+)[;,] *viewHeight=(\d+)`).FindStringSubmatch(out); m != nil {
		w, _ = strconv.Atoi(m[1])
		h, _ = strconv.Atoi(m[2])
	}
	return
}

// handlePower reacts to one power event (also fed by the self-test).
func (l *Lockscreen) handlePower(ev string) {
	if draw, flash, wait := l.react(ev); draw {
		// the picture is made during the wait, not after it: at a lock the
		// Kindle's own screensaver was on screen for the wait and then for
		// the 2.5 s the drawing takes (seen by the user, 2026-12-21)
		l.paint(flash, l.isLocked, time.Now().Add(wait))
	}
}

// react is the quick part of a power event: everything but drawing. It
// returns whether to draw, with a full refresh or not, and after how long.
// On the Kindle a draw never holds it up: powerd's last readyToSuspend
// comes seconds before the Kindle sleeps, and only a wake-up set after it
// counts. A 15 s draw once made kosd miss it, and the lock screen's clock
// stopped for five hours (2026-12-18).
func (l *Lockscreen) react(ev string) (draw, flash bool, wait time.Duration) {
	l.remember(ev, nil)
	if ev == "cover-closed" || ev == "cover-opened" {
		l.coverEvent(ev)
		return false, false, 0
	}
	if ev == "button" {
		go l.buttonEvent() // it waits for powerd's own answer
		return false, false, 0
	}
	if ev == "lock" || ev == "unlock" || ev == "wake" {
		l.mu.Lock()
		l.powerAt = time.Now()
		l.mu.Unlock()
	}
	if ev == "lock" || ev == "unlock" {
		l.mu.Lock()
		was := l.saver
		l.saver = ev == "lock"
		l.mu.Unlock()
		if ev == "unlock" {
			l.holdAgain()
		} else if !was {
			l.k.onlineLocked()
		}
	}
	l.k.Events.Publish("power", ev)
	if ev == "unlock" && l.k.Bluetooth != nil {
		l.k.Bluetooth.Woke()
	}
	if ev == "wake" && l.k.Alarms != nil {
		l.k.Alarms.Poke() // timers don't run while the Kindle sleeps
		l.k.Night.Poke()
	}
	if l.isSaver() {
		switch ev {
		case "wake", "tick":
			if ev == "wake" && l.k.online.busy() {
				return false, false, 0 // the "resuming" it asked for itself: drawn a moment ago, and drawn again with the new data
			}
			l.k.onlineTry() // new data while locked (lockonline.go)
		case "suspend":
			// A try that is due starts here too. Begun with the minute's drawing
			// after powerd's last word, nothing put the sleep off any more and
			// the Kindle slept off in the middle (on the Kindle, 25 Dec 2026).
			l.k.onlineTry()
			if l.k.online.busy() {
				_ = l.k.Dev.DeferSuspend(15) // not before it is all fetched
			} else if len(l.k.awakeBy()) > 0 {
				// Somebody holds it awake (an alarm that rings, a page that
				// cooks, the lab). powerd's preventScreenSaver keeps a Kindle
				// from locking, not from sleeping once the countdown runs: it
				// fell asleep all the same (on the Kindle, 25 Dec 2026).
				_ = l.k.Dev.DeferSuspend(60)
			}
		}
	}
	if !l.k.Settings.Bool("lockscreen.enabled", true) {
		// no lock screen to draw, but an alarm still needs its wake-up, and so
		// does new data
		if ev == "suspend" {
			s, ok := l.alarmWake(time.Now())
			if o, on := l.k.onlineWake(time.Now()); on && l.isSaver() && (!ok || o < s) {
				s, ok = o, true
			}
			if ok {
				_ = l.k.Dev.WakeIn(s)
			}
		}
		return false, false, 0
	}
	switch ev {
	case "lock":
		l.mu.Lock()
		l.locked, l.redraws = true, 0
		l.mu.Unlock()
		if l.k.lockPic.Off() {
			return true, true, 0 // the Kindle's own picture isn't coming
		}
		return true, true, lockWait // let the stock screensaver finish drawing first
	case "suspend":
		if l.isLocked() {
			// on the charger the live clock keeps the Kindle awake: asleep it
			// can't wake sooner than 90 s, and the clock skipped minutes
			if l.liveClock() && l.k.Dev.Status().Plugged {
				_ = l.k.Dev.DeferSuspend(60)
			}
			// the wake-up all the same, in case powerd sleeps anyway
			if s, ok := l.wakeSeconds(time.Now()); ok {
				_ = l.k.Dev.WakeIn(s)
			}
		}
	case "wake", "tick":
		if l.isLocked() {
			l.mu.Lock()
			l.redraws++
			flash := l.redraws%15 == 0 // clean ghosting every ~15 redraws
			l.mu.Unlock()
			return true, flash, 0
		}
	case "unlock":
		l.mu.Lock()
		l.locked = false
		l.mu.Unlock()
		if l.k.Folder != nil {
			l.k.Folder.Woke()
		}
	}
	return false, false, 0
}

// coverEvent: while something holds the Kindle awake (Remote testing,
// standby, a ringing alarm), preventScreenSaver is on and powerd ignores the
// cover: closing it left the screen lit and unlocked (seen on the Kindle,
// 2026-12-21). Then kosd locks it. With no one holding it awake powerd
// follows the cover itself and kosd only gets its picture ready.
func (l *Lockscreen) coverEvent(ev string) {
	if ev != "cover-closed" || l.isSaver() {
		return
	}
	l.prepare()
	if len(l.k.awakeBy()) > 0 {
		go l.lockNow("the cover closed") // the watcher goes on: powerd's "lock" comes through it
	}
}

// buttonWait: powerd's own answer to a press comes at once; after this long
// it ignored it. buttonOld: a lock, unlock or wake this long before the press
// was heard is that press's (two programs tell them, in any order).
var (
	buttonWait = 250 * time.Millisecond
	buttonOld  = time.Second
	lockTaken  = 2 * time.Second
)

// buttonEvent: the power button was pressed. powerd ignores it while the
// Kindle is held awake, and while Amazon's framework is stopped (Free
// memory): then the button did nothing at all (the owner, 2026-12-23), and
// kosd locks the Kindle. Not while an alarm rings: Stop and Snooze are on the
// screen, and a hand that looks for the Kindle in the dark must not hide them.
func (l *Lockscreen) buttonEvent() {
	at := time.Now()
	if l.isSaver() {
		return // it wakes: powerd does that by itself
	}
	l.prepare()
	// held awake or without the framework powerd ignores it for certain
	if len(l.k.awakeBy()) == 0 && l.k.Stock.os.FrameworkUp() {
		time.Sleep(buttonWait)
	}
	l.mu.Lock()
	done := l.saver || l.powerAt.After(at.Add(-buttonOld))
	l.mu.Unlock()
	if done || l.k.Alarms != nil && l.k.Alarms.Running() {
		return
	}
	l.lockNow("the power button")
}

// lockNow locks a Kindle that didn't lock by itself: it lets go of the hold
// (with it on powerd ignores the button) and presses. Whoever held it awake
// holds it again at the unlock, or at once if it didn't lock after all.
func (l *Lockscreen) lockNow(why string) {
	if !l.pressing.CompareAndSwap(false, true) {
		return // the cover and the button at once: the second press would wake it
	}
	defer l.pressing.Store(false)
	by := l.k.awakeBy()
	log.Printf("lock: %s, and the Kindle doesn’t lock by itself (held awake by: %s)", why, strings.Join(by, ", "))
	if len(by) > 0 {
		l.mu.Lock()
		l.letGo = true
		l.mu.Unlock()
		_ = l.k.Dev.PreventSleep(false)
	}
	err := l.k.Dev.Lock()
	if err != nil {
		time.Sleep(300 * time.Millisecond) // powerd was still busy with the hold
		err = l.k.Dev.Lock()
	}
	if err != nil {
		log.Printf("lock: %v", err)
	}
	time.AfterFunc(lockTaken, func() {
		if !l.isSaver() {
			l.holdAgain()
		}
	})
}

// holdAgain: the Kindle kosd let go of to lock it is open again: whoever held
// it awake holds it again.
func (l *Lockscreen) holdAgain() {
	l.mu.Lock()
	let := l.letGo
	l.letGo = false
	l.mu.Unlock()
	if let && len(l.k.awakeBy()) > 0 {
		_ = l.k.Dev.PreventSleep(true)
	}
}

// lockWarm: this long after kosd's start.
const lockWarm = 15 * time.Second

// later starts f at once and gives a way to wait for what it returns.
func later[T any](f func() T) func() T {
	var v T
	done := make(chan struct{})
	go func() {
		defer close(done)
		v = f()
	}()
	return func() T { <-done; return v }
}

// isSaver: the Kindle is locked, lock screen on or off.
func (l *Lockscreen) isSaver() bool {
	l.mu.Lock()
	defer l.mu.Unlock()
	return l.saver
}

// lockEarly is a lock picture made ahead of the lock.
type lockEarly struct {
	at   time.Time
	done chan struct{}
	png  []byte
	err  error
}

// earlyFor: a picture made ahead is used this long (it shows the time).
const earlyFor = 5 * time.Second

// prepare starts on the lock picture at the press or the closing cover, not
// when powerd says it is locked: the drawing takes a second on the Kindle.
func (l *Lockscreen) prepare() {
	if !l.k.Settings.Bool("lockscreen.enabled", true) {
		return
	}
	l.mu.Lock()
	defer l.mu.Unlock()
	if l.early != nil && time.Since(l.early.at) < earlyFor {
		return
	}
	e := &lockEarly{at: wall(), done: make(chan struct{})}
	l.early = e
	go func() {
		defer close(e.done)
		e.png, e.err = l.picture()
	}()
}

// picture draws the lock screen and gives it as a PNG.
func (l *Lockscreen) picture() ([]byte, error) {
	var buf bytes.Buffer
	err := shownPNG.Encode(&buf, l.Render(l.w, l.h))
	return buf.Bytes(), err
}

// takeEarly gives the picture made ahead, once, if it is fresh.
func (l *Lockscreen) takeEarly() *lockEarly {
	l.mu.Lock()
	e := l.early
	l.early = nil
	l.mu.Unlock()
	if e == nil || time.Since(e.at) > earlyFor {
		return nil
	}
	<-e.done
	return e
}

type lockDraw struct {
	flash bool
	wait  time.Duration
	again bool // the same picture once more, a little later
}

func (l *Lockscreen) Run() {
	l.detectScreen()
	events := make(chan string, 8)
	// the first picture takes four times as long (1.9 s on the Kindle): it is
	// made once for nothing, when everything has started
	time.AfterFunc(lockWarm, func() {
		if l.k.Settings.Bool("lockscreen.enabled", true) {
			_, _ = l.picture()
		}
	})
	go l.k.Dev.WatchPower(context.Background(), events)
	// kosd started while the Kindle was already locked (an update or a crash
	// behind the lock screen): without this it took the Kindle for unlocked,
	// set no wake-up before the sleep, and the lock screen's clock stood
	// still until the power button (seen on the Kindle, 2026-12-21: locked
	// 16:57:10, kosd restarted 16:57:41, the clock at 16:57 for 9 minutes)
	if d, ok := l.k.Dev.(interface{ LockedNow() bool }); ok && d.LockedNow() {
		log.Printf("lockscreen: the Kindle was already locked when kosd started")
		events <- "lock"
	}
	go func() {
		for range time.Tick(5 * time.Second) {
			if l.tickDue(time.Now()) {
				events <- "tick"
			}
		}
	}()
	// draws on their own: the requests that came while one was drawing make
	// one more draw (a full refresh if any asked for one)
	draws := make(chan lockDraw, 4)
	go func() {
		for d := range draws {
			for more := true; more; {
				select {
				case d2 := <-draws:
					d.flash = d.flash || d2.flash
					if d2.wait > d.wait {
						d.wait = d2.wait
					}
					d.again = d.again || d2.again
				default:
					more = false
				}
			}
			// the picture is made during the wait (for the Kindle's own
			// screensaver to finish drawing), not after it
			if l.isLocked() {
				l.paint(d.flash, l.isLocked, time.Now().Add(d.wait))
				// at a lock, the same picture once more a little later, with
				// no flash: when the Kindle's screensaver is late it paints
				// over ours, and ours came back only with the next minute
				// (seen by the user, 2026-12-21: theirs for a full minute)
				// (and when the Kindle's isn't coming, the window it took away
				// at the lock may have painted a corner of ours)
				if d.again {
					time.Sleep(lockAgain)
					if l.isLocked() {
						l.reshow()
					}
				}
			}
		}
	}()
	for ev := range events {
		if draw, flash, wait := l.react(ev); draw {
			select {
			case draws <- lockDraw{flash, wait, ev == "lock"}:
			default: // draws are waiting already: one of them draws this too
			}
		}
	}
}

// tickDue: the Kindle is locked but awake (on a charger powerd doesn't let
// it sleep, so no RTC wake-up comes: seen on the Kindle, the clock stayed
// at 00:02 for minutes) and the live clock's minute has turned since the
// last draw. A Kindle that sleeps freezes this ticker and redraws on "wake".
func (l *Lockscreen) tickDue(now time.Time) bool {
	if !l.k.Settings.Bool("lockscreen.enabled", true) || !l.liveClock() {
		return false
	}
	l.mu.Lock()
	locked, drawn := l.locked, l.drawn
	l.mu.Unlock()
	if !locked || drawn.IsZero() {
		return false
	}
	every := time.Duration(wakeEvery(int(l.k.Settings.Float("lockscreen.wakeMinutes")),
		l.k.Settings.Bool("lockscreen.smartWake", true), l.k.Dev.Status())) * time.Minute
	return now.Truncate(every).After(drawn)
}

func (l *Lockscreen) isLocked() bool {
	l.mu.Lock()
	defer l.mu.Unlock()
	return l.locked
}

// wakeEvery is the lockscreen's redraw interval in minutes. With "smart wake"
// on (the default) it is every minute while charging, and stretches to at least
// 15 minutes when the battery is low, since each wake costs a little power.
func wakeEvery(setting int, smart bool, st Status) int {
	every := setting
	if every < 1 {
		every = 1
	}
	if !smart {
		return every
	}
	switch {
	case st.Plugged: // (a full Kindle on its cable says it isn't charging)
		return 1
	case st.Battery > 0 && st.Battery < 20 && every < 15:
		return 15
	}
	return every
}

func (l *Lockscreen) secondsToNextTick() int {
	every := wakeEvery(int(l.k.Settings.Float("lockscreen.wakeMinutes")),
		l.k.Settings.Bool("lockscreen.smartWake", true), l.k.Dev.Status())
	now := time.Now()
	next := now.Truncate(time.Duration(every) * time.Minute).Add(time.Duration(every) * time.Minute)
	s := int(next.Sub(now).Seconds())
	if s < 20 { // too close: the Kindle needs a moment to go to sleep
		s += every * 60
	}
	return s
}

// wakeSeconds is when the sleeping Kindle should wake to redraw: the live
// clock's next tick, or sooner when a notification alert starts or ends
// (notify.wake). ok is false when nothing needs a wake.
func (l *Lockscreen) wakeSeconds(now time.Time) (int, bool) {
	s, ok := 0, false
	if l.liveClock() {
		s, ok = l.secondsToNextTick(), true
	}
	if next := l.k.Notify.NextAlert(); !next.IsZero() {
		a := int(next.Sub(now).Seconds()) + 1
		if a < 20 { // the Kindle needs a moment to go to sleep
			a = 20
		}
		if a <= 24*3600 && (!ok || a < s) {
			s, ok = a, true
		}
	}
	if a, aok := l.alarmWake(now); aok && (!ok || a < s) {
		s, ok = a, true
	}
	if a, aok := l.k.onlineWake(now); aok && (!ok || a < s) {
		s, ok = a, true
	}
	// the morning brief's start and end, and the hours at which the Companion's
	// card changes (its morning word, noon, its evening look back)
	for _, next := range []time.Time{l.briefWake(now), l.petWake(now)} {
		if next.IsZero() {
			continue
		}
		a := int(next.Sub(now).Seconds()) + 1
		if a < 20 {
			a = 20
		}
		if a <= 24*3600 && (!ok || a < s) {
			s, ok = a, true
		}
	}
	return s, ok
}

// alarmWake is the seconds until an alarm's sunrise needs the Kindle awake.
func (l *Lockscreen) alarmWake(now time.Time) (int, bool) {
	if l.k.Alarms == nil {
		return 0, false
	}
	next := l.k.Alarms.NextWake()
	if next.IsZero() {
		return 0, false
	}
	a := int(next.Sub(now).Seconds()) + 1
	if a < 20 {
		a = 20
	}
	return a, a <= 24*3600
}

func (l *Lockscreen) draw(flash bool) { l.paint(flash, nil, time.Time{}) }

// drawLocked draws the lock screen only while the Kindle is still locked.
// Opening the cover wakes and unlocks at once: the wake's draw, a second
// later, covered KindleOS with the lock screen and nothing painted it
// again (seen on the Kindle, 2026-12-19). Unlocked by the time it is drawn,
// it isn't shown; unlocked while it was being shown, the shell is told to
// paint itself again ("lockscreen" event "late").
func (l *Lockscreen) drawLocked(flash bool) { l.paint(flash, l.isLocked, time.Time{}) }

// hello: a shell has just begun. On a locked Kindle (its browser crashed or was
// restarted under the cover) it painted itself over the lock screen: draw that
// again, and the page takes it too (shell.js, lockCover).
func (l *Lockscreen) hello() {
	if l.isLocked() {
		time.AfterFunc(lockHello, func() { l.drawLocked(false) })
	}
}

// lockHello: a new page has painted itself by then (a variable for the tests).
var lockHello = 2 * time.Second

// paint renders the lock screen and shows it, not before notBefore (the
// time the Kindle's own screensaver needs to finish drawing at a lock).
func (l *Lockscreen) paint(flash bool, still func() bool, notBefore time.Time) {
	l.mu.Lock()
	l.drawn = wall()
	l.mu.Unlock()
	t0 := time.Now()
	var pic []byte
	var err error
	if e := l.takeEarly(); e != nil {
		pic, err = e.png, e.err
	} else {
		pic, err = l.picture()
	}
	p := lockPNGPath()
	if err == nil {
		err = os.WriteFile(p, pic, 0o644)
	}
	if err != nil {
		l.remember("draw", err)
		return
	}
	t2 := time.Now()
	if d := time.Until(notBefore); d > 0 {
		time.Sleep(d)
	}
	t3 := time.Now()
	if still != nil && !still() {
		log.Printf("lockscreen: unlocked while drawing (%d ms): not shown", time.Since(t0).Milliseconds())
		return
	}
	err = l.k.Dev.ShowImage(p, flash)
	if err != nil {
		log.Printf("lockscreen: %v", err)
	}
	if still != nil && l.k.lockPic.Off() {
		// with no window of the Kindle's over KindleOS, the page takes the
		// picture too, so nothing it repaints shows through (shell.js)
		l.k.Events.Publish("lockscreen", map[string]any{"at": time.Now().UnixMilli()})
	}
	if still != nil && !still() {
		log.Printf("lockscreen: shown just as it unlocked: the shell repaints")
		l.k.Events.Publish("screen", "repaint")
	}
	// how long each part takes on the Kindle's CPU (a preview took 15 s there)
	log.Printf("lockscreen: drawn in %d ms (picture %d, waited %d, show %d)", time.Since(t0).Milliseconds(),
		t2.Sub(t0).Milliseconds(), t3.Sub(t2).Milliseconds(), time.Since(t3).Milliseconds())
	l.remember("draw", err)
}

// lockWait: from the lock to our picture. The Kindle's own screensaver
// draws first and must be done by then: 1.5 s was enough only while the
// drawing itself came on top of it (2.5 to 4.5 s in all); shown at 1.5 s
// sharp, ours was painted over. lockAgain: the second showing after it.
const (
	lockWait  = 3 * time.Second
	lockAgain = 2500 * time.Millisecond
)

// reshow puts the last drawn lock picture on the panel again, as it is.
func (l *Lockscreen) reshow() {
	if err := l.k.Dev.ShowImage(lockPNGPath(), false); err != nil {
		log.Printf("lockscreen: shown again: %v", err)
		return
	}
	log.Printf("lockscreen: shown again after the lock")
	if !l.isLocked() { // in that very moment: the page under it paints itself
		log.Printf("lockscreen: shown just as it unlocked: the shell repaints")
		l.k.Events.Publish("screen", "repaint")
	}
}

// lockPNGPath: the picture shown last.
func lockPNGPath() string { return filepath.Join(os.TempDir(), "kindleos-lock.png") }

// lockPNG encodes fast: FBInk reads it straight away and it is never kept
var lockPNG = png.Encoder{CompressionLevel: png.BestSpeed}

// shownPNG: the one for the panel isn't packed at all. It lives in memory
// until the next one, and packing it was a sixth of the wait for a lock.
var shownPNG = png.Encoder{CompressionLevel: png.NoCompression}

// ------------------------------------------------------------ rendering

type canvas struct {
	img     *image.Gray
	fonts   map[string]*opentype.Font
	faces   map[string]font.Face
	status  func() Status // the battery: asked beside the drawing (a tenth of a second on the Kindle)
	measure bool          // only where things would go: nothing is drawn (renderTab)
}

func (c *canvas) face(weight string, size float64) font.Face {
	key := fmt.Sprintf("%s-%.0f", weight, size)
	if f, ok := c.faces[key]; ok {
		return f
	}
	f, err := opentype.NewFace(c.fonts[weight], &opentype.FaceOptions{Size: size, DPI: 72, Hinting: font.HintingFull})
	if err != nil {
		f, _ = opentype.NewFace(c.fonts["regular"], &opentype.FaceOptions{Size: size, DPI: 72})
	}
	c.faces[key] = f
	return f
}

func (c *canvas) width(s, weight string, size float64) int {
	s = norm.NFC.String(s)
	return font.MeasureString(c.face(weight, size), s).Round()
}

// text draws s with its baseline at y. align: "l", "c" or "r" relative to x.
func (c *canvas) text(s string, x, y int, weight string, size float64, gray uint8, align string) {
	if c.measure {
		return
	}
	s = norm.NFC.String(s) // "o" and an accent of its own are one letter here
	f := c.face(weight, size)
	w := font.MeasureString(f, s).Round()
	switch align {
	case "c":
		// by what is drawn: a letter's own white left and right of it is not
		// the same ("13°", "T"), so the middle of its width is not its middle
		l, r := inkSpan(f, s)
		x -= (l + r) >> 1
	case "r":
		x -= w
	}
	d := &font.Drawer{Dst: c.img, Src: image.NewUniform(color.Gray{gray}), Face: f, Dot: fixed.P(x, y)}
	// a time's colon stands on the middle of its figures, as in the clock
	for {
		at := timeColon.FindStringIndex(s)
		if at == nil {
			break
		}
		d.DrawString(s[:at[0]+1])
		d.Dot.Y -= fixed.I(c.colonLift(weight, size))
		d.DrawString(":")
		d.Dot.Y = fixed.I(y)
		s = s[at[0]+2:]
	}
	d.DrawString(s)
}

// timeColon finds "8:38" in "18:38 Dentist" (the pages do the same: ui.times).
var timeColon = regexp.MustCompile(`[0-9]:[0-9]{2}`)

// battery draws the battery with its right edge at x, h high, on the middle of
// the figures in the rows from..to beside it (c.figures), in whole pixels: the same white above, below and left of the fill. By
// rounded parts of a scale the older styles had 5 px above it and 6 below
// (24 Dec 2026). It gives the left edge.
func (c *canvas) battery(x, from, to int, h float64, pct int, gray uint8) int {
	H := int(h + 0.5)
	H += (H + from + to) & 1 // (odd beside odd figures: then both have the same middle)
	line, gap := max(2, int(h/7+0.5)), max(2, int(h*0.107+0.5))
	W, knob := (H*25+7)/14, H/2 // (the shape of the bar's battery: shell.js batteryIcon)
	knob += (H - knob) & 1
	left := x - W - max(2, H/20) - line
	top := (from + to - H) / 2
	c.frame(float64(left), float64(top), float64(W), float64(H), h/4, float64(line), gray)
	c.roundRect(float64(x-line), float64(top+(H-knob)/2), float64(line), float64(knob), float64(line)/2.5, gray)
	if pct = clamp(pct, 0, 100); pct > 0 {
		room := W - 2*line - 2*gap
		c.roundRect(float64(left+line+gap), float64(top+line+gap), float64(max(gap, (room*pct+50)/100)), float64(H-2*line-2*gap), h/14, gray)
	}
	return left
}

// figures are the rows (from, and up to) that a figure on the line y fills.
func (c *canvas) figures(y int, weight string, size float64) (int, int) {
	b, _ := font.BoundString(c.face(weight, size), "0")
	return y + b.Min.Y.Round(), y + b.Max.Y.Round()
}

// clock draws the time across the middle of the page, W wide, with its colon
// raised to the middle of the digits. A font's colon stands on the baseline,
// as in a sentence: its dots are at the height of small letters, lower than
// the digits' middle, and beside tall digits it looked dropped (seen by the
// user, 2026-12-21). On a 12-hour clock a small AM or PM follows, and both
// together stand in the middle, by their ink; no wider than most (the Big
// style's PM went off the page, and the Word style had none).
func (c *canvas) clock(now time.Time, h24 bool, W, y int, weight string, size float64, small, most int, fg, mid uint8) {
	if c.measure {
		return
	}
	s, ap := clockWords(now, h24)
	left, width := c.clockSpan(s, ap, weight, size, small)
	if width > most {
		_, digits := c.clockSpan(s, "", weight, size, small)
		size *= float64(most-width+digits) / float64(digits) // (the AM or PM keeps its size)
		left, width = c.clockSpan(s, ap, weight, size, small)
	}
	f := c.face(weight, size)
	src := image.NewUniform(color.Gray{fg})
	i := strings.Index(s, ":")
	d := &font.Drawer{Dst: c.img, Src: src, Face: f, Dot: fixed.P((W-width)/2-left, y)}
	d.DrawString(s[:i])
	d.Dot.Y -= fixed.I(c.colonLift(weight, size))
	d.DrawString(":")
	d.Dot.Y = fixed.I(y)
	d.DrawString(s[i+1:])
	if ap != "" {
		_, r := inkSpan(c.face("bold", float64(small)), ap)
		c.text(ap, (W+width)/2-r, y, "bold", float64(small), mid, "l")
	}
}

// clockWords is the time and, on a 12-hour clock, its AM or PM.
func clockWords(now time.Time, h24 bool) (string, string) {
	if h24 {
		return now.Format("15:04"), ""
	}
	return now.Format("3:04"), now.Format("PM")
}

// clockSpan is where the clock's ink begins, from the first digit's place,
// and how wide it is with its AM or PM.
func (c *canvas) clockSpan(s, ap, weight string, size float64, small int) (int, int) {
	left, right := inkSpan(c.face(weight, size), s)
	width := right - left
	if ap != "" {
		l, r := inkSpan(c.face("bold", float64(small)), ap)
		width += small*2/3 + r - l
	}
	return left, width
}

// inkSpan is where the ink of s begins and ends, in pixels from its start: of
// what is really drawn, column by column. A letter's own figures for it hold
// its curves' far points too: by them the clock stood 1 to 2 px off the
// middle at 270 of 3,600 times ("00:25", 25 Dec 2026).
func inkSpan(f font.Face, s string) (int, int) {
	rs := []rune(s)
	at := make([]fixed.Point26_6, len(rs))
	x := fixed.Int26_6(0)
	for i, r := range rs {
		if i > 0 {
			x += f.Kern(rs[i-1], r)
		}
		at[i].X = x
		a, _ := f.GlyphAdvance(r)
		x += a
	}
	left, right := 0, x.Round()
	for i, r := range rs {
		if l, _, ok := inkColumns(f, at[i], r); ok {
			left = l
			break
		}
	}
	for i := len(rs) - 1; i >= 0; i-- {
		if _, r, ok := inkColumns(f, at[i], rs[i]); ok {
			right = r
			break
		}
	}
	return left, right
}

// inkColumns: the first column a letter draws in, and the one after its last.
func inkColumns(f font.Face, at fixed.Point26_6, r rune) (int, int, bool) {
	dr, mask, mp, _, ok := f.Glyph(at, r)
	if !ok {
		return 0, 0, false
	}
	inked := func(x int) bool {
		for y := 0; y < dr.Dy(); y++ {
			if _, _, _, a := mask.At(mp.X+x, mp.Y+y).RGBA(); a > 0x6600 {
				return true
			}
		}
		return false
	}
	l, e := 0, dr.Dx()
	for l < e && !inked(l) {
		l++
	}
	for e > l && !inked(e-1) {
		e--
	}
	return dr.Min.X + l, dr.Min.X + e, e > l
}

// colonLift is how many pixels a colon goes up to have its middle on the
// middle of a digit's ink.
func (c *canvas) colonLift(weight string, size float64) int {
	f := c.face(weight, size)
	digit, _ := font.BoundString(f, "0")
	colon, _ := font.BoundString(f, ":")
	return ((colon.Min.Y + colon.Max.Y) - (digit.Min.Y + digit.Max.Y)).Round() / 2
}

// fit shortens s with an ellipsis so it fits in maxW pixels.
func (c *canvas) fit(s, weight string, size float64, maxW int) string {
	if c.width(s, weight, size) <= maxW {
		return s
	}
	r := []rune(s)
	for len(r) > 1 {
		r = r[:len(r)-1]
		if last := r[len(r)-1]; last == ' ' || last == ',' || last == ';' || last == ':' || last == '·' {
			continue // the dots stand at a word, not after a space or a comma ("Pip …", 27 Dec 2026)
		}
		if c.width(string(r)+"…", weight, size) <= maxW {
			return string(r) + "…"
		}
	}
	return s
}

func (c *canvas) rect(x, y, w, h int, gray uint8) {
	r := image.Rect(x, y, x+w, y+h).Intersect(c.img.Bounds())
	if r.Empty() || w < 0 || h < 0 {
		return
	}
	// byte by byte: image/draw has no quick way into a grey picture, and the
	// white page alone took a quarter of the time of a lock screen
	first := c.img.Pix[c.img.PixOffset(r.Min.X, r.Min.Y):][:r.Dx()]
	for i := range first {
		first[i] = gray
	}
	for y := r.Min.Y + 1; y < r.Max.Y; y++ {
		copy(c.img.Pix[c.img.PixOffset(r.Min.X, y):][:r.Dx()], first)
	}
}

// roundTR rounds the top-right corner of a filled block whose right edge is
// x and top edge is y, by painting the outside of a quarter circle with gray.
func (c *canvas) roundTR(x, y, r int, gray uint8) {
	for dy := 0; dy < r; dy++ {
		for dx := 0; dx < r; dx++ {
			cx, cy := float64(dx)+0.5, float64(r-dy)-0.5
			if cx*cx+cy*cy > float64(r*r) {
				c.img.SetGray(x-r+dx, y+dy, color.Gray{gray})
			}
		}
	}
}

func (c *canvas) box(x, y, w, h, t int, gray uint8) {
	c.rect(x, y, w, t, gray)
	c.rect(x, y+h-t, w, t, gray)
	c.rect(x, y, t, h, gray)
	c.rect(x+w-t, y, t, h, gray)
}

type lockTask struct {
	Text string `json:"text"`
	Done bool   `json:"done"`
	Due  string `json:"due"`
	Prio int    `json:"priority"`
}

type lockEvent struct {
	Title  string `json:"title"`
	Date   string `json:"date"`
	Time   string `json:"time"`
	End    string `json:"end"`
	Repeat string `json:"repeat"`
	AllDay bool   `json:"allDay"`
}

// shownEvents: the events for the lock screen, none while Calendar is locked.
func (k *Kernel) shownEvents() []lockEvent {
	if k.lockedApp("calendar") {
		return nil
	}
	return k.calendarEvents()
}

// calendarEvents is the user's events and their subscriptions' events, in
// the order the Calendar shows a day: all-day first, then by time, then title.
func (k *Kernel) calendarEvents() []lockEvent {
	var own, feeds []lockEvent
	_ = k.KV.GetInto("calendar", "events", &own)
	_ = k.KV.GetInto("calendar", "feedEvents", &feeds)
	all := append(own, feeds...)
	sort.SliceStable(all, func(i, j int) bool {
		ti, tj := all[i].Time, all[j].Time
		if all[i].AllDay {
			ti = ""
		}
		if all[j].AllDay {
			tj = ""
		}
		if ti != tj {
			return ti < tj
		}
		return strings.ToLower(all[i].Title) < strings.ToLower(all[j].Title)
	})
	return all
}

// occursOn reports whether a (possibly repeating) event happens on day.
func (e lockEvent) occursOn(day time.Time) bool {
	start, err := time.ParseInLocation("2006-01-02", e.Date, day.Location())
	if err != nil {
		return false
	}
	d := day.Format("2006-01-02")
	if e.Date == d {
		return true
	}
	// From noon to noon: where the clock changes at midnight (Santiago,
	// Havana, Cairo) that day has no 00:00, and the start fell on the day before
	sd, _ := time.Parse("2006-01-02", e.Date)
	start = time.Date(sd.Year(), sd.Month(), sd.Day(), 12, 0, 0, 0, day.Location())
	day = time.Date(day.Year(), day.Month(), day.Day(), 12, 0, 0, 0, day.Location())
	if start.After(day) {
		return false
	}
	switch e.Repeat {
	case "daily":
		return true
	case "weekly":
		return start.Weekday() == day.Weekday()
	case "monthly":
		return start.Day() == day.Day()
	case "yearly":
		return start.Day() == day.Day() && start.Month() == day.Month()
	}
	return false
}

var lockQuotes = []string{
	"Small steps every day.",
	"Read more. Scroll less.",
	"Do the hard thing first.",
	"Make it simple, then make it beautiful.",
	"The best time to start is now.",
	"Stay curious.",
	"One page at a time.",
	"Quiet mind, clear work.",
	"Progress, not perfection.",
	"Be kind. Work hard. Rest well.",
}

// Render draws the lockscreen for the current settings and data.
func (l *Lockscreen) Render(W, H int) image.Image { return l.render(W, H, false) }

// render draws it; briefAlways shows the morning brief whatever the time
// (the preview's brief=1, for the Self-test).
func (l *Lockscreen) render(W, H int, briefAlways bool) image.Image {
	k := l.k
	l.rmu.Lock()
	defer l.rmu.Unlock()
	l.alert = nil
	if k.Notify != nil {
		l.alert = k.Notify.Alert()
	}
	c := &canvas{img: image.NewGray(image.Rect(0, 0, W, H)), fonts: l.fonts, faces: map[string]font.Face{}, status: later(k.Dev.Status)}
	style := k.Settings.String("lockscreen.style")
	dark := style == "ink"
	bg, fg, mid, soft := uint8(255), uint8(0), uint8(85), uint8(170)
	if dark {
		bg, fg, mid, soft = 0, 255, 200, 110
	}
	c.rect(0, 0, W, H, bg)

	now := time.Now()
	if loc := k.Location(); loc != nil {
		now = now.In(loc)
	}
	l.brief = nil // the alert and the QR card come first
	if l.alert == nil && !l.foundOn() {
		l.brief = l.briefNow(now, briefAlways)
	}
	l.petCard = l.lockPet(now) // the pet's card, when it is the bottom card and nothing takes its place
	u := float64(W) / 1072.0   // scale unit: designs are in Kindle 11th gen pixels
	if id := l.pictureStyle(); id != "" {
		// the picture alone: no alert, no card, no brief over it
		if pic := k.Backgrounds.Picture(id, W, H, k.Settings.String("lockscreen.pictureMode")); pic != nil {
			return l.renderPicture(c, pic, W, H, now, u)
		}
	}
	if style == "picture" {
		style = "tab" // its picture is gone
	}
	if style == "tab" || style == "" {
		return l.renderTab(c, W, H, now, u)
	}
	if style == "word" {
		return l.renderWord(c, W, H, now, u)
	}
	px := func(v float64) int { return int(v * u) }
	sz := func(v float64) float64 { return v * u }
	m := px(72) // side margin

	// ---- top row: property text + battery
	prop := k.Settings.String("lockscreen.propertyText")
	c.text(strings.ToUpper(c.fit(prop, "medium", sz(26), W-2*m-px(200))), m, px(100), "medium", sz(26), mid, "l")
	if k.Settings.Bool("lockscreen.showBattery", true) {
		st := c.status()
		// on one line with the name at the left
		from, to := c.figures(px(100), "medium", sz(26))
		left := c.battery(W-m, from, to, sz(28), st.Battery, fg)
		c.text(fmt.Sprintf("%d%%", st.Battery), left-px(14), px(100), "medium", sz(26), mid, "r")
	}

	// ---- clock
	clockSize := sz(300)
	if style == "minimal" {
		clockSize = sz(220)
	}
	y := px(420)
	if style == "big" {
		clockSize, y = sz(380), px(520)
	}
	clockWeight := "light"
	if style == "big" || style == "ink" {
		clockWeight = "bold"
	}
	c.clock(now, k.Settings.Bool("clock24h", true), W, y, clockWeight, clockSize, px(40), W-2*m, fg, mid)
	if style != "minimal" { // (Minimal is the clock and nothing else)
		l.drawPetByClock(c, now, W, y, m, clockWeight, clockSize, u, bg == 0) // the Companion, where there is one (petlife.go)
	}
	y += px(90)
	c.text(now.Format("Monday, 2 January"), W/2, y, "regular", sz(48), fg, "c")
	y += px(70)

	// ---- weather
	if k.Settings.Bool("lockscreen.showWeather", true) {
		if f := k.Weather.Cached(); f != nil {
			// said as Home and the Wall say it: "13° Rain · 13° / 11° · Athens"
			line := degText(f.Temp) + " " + f.Text
			if len(f.Daily) > 0 {
				line += " · " + degText(f.Daily[0].Max) + " / " + degText(f.Daily[0].Min)
			}
			if f.Place != "" {
				line += " · " + f.Place
			}
			c.text(c.fit(line, "regular", sz(34), W-2*m), W/2, y, "regular", sz(34), mid, "c")
			y += px(40)
		}
	}
	if style == "minimal" {
		if l.foundOn() {
			l.drawFoundCard(c, m, classicCardTop(H, px), W-2*m, u, fg, bg, mid)
		}
		if l.alert != nil {
			l.drawAlertCard(c, W, m, H-px(310), W-2*m, px(96), u, fg, bg, now)
		}
		if l.brief != nil {
			l.drawBriefLine(c, W/2, H-px(250), W-2*m, sz(36), u, l.brief, mid, bg, mid) // grey, like the other bottom lines
		}
		l.footer(c, W, H, px, sz, mid)
		return c.img
	}

	y += px(40)
	c.rect(m, y, W-2*m, px(3), fg)
	y += px(70)

	// ---- today: events + tasks
	today := now.Format("2006-01-02")
	section := func(title string) {
		c.text(strings.ToUpper(title), m, y, "bold", sz(28), mid, "l")
		y += px(56)
	}
	// the last row's baseline must stay clear of the bottom card's text
	// (baseline H-250, about 36 px tall) or, with no card, of the footer
	bottomLimit := H - px(320)
	if w := k.Settings.String("lockscreen.widget"); w == "none" && l.brief == nil {
		bottomLimit = H - px(200)
	}
	if l.alert != nil {
		bottomLimit = H - px(310) - px(50) // the alert card's top, less a row's descenders and a gap
	} else if l.foundOn() {
		bottomLimit = classicCardTop(H, px) - px(40)
	} else if hl := l.quoteHighlight(); hl != nil && len(c.wrap(quoted(hl.Text), "regular", sz(36), W-2*m, 2)) > 1 {
		bottomLimit -= px(hlClassicLift) // room for the second line
	}
	// fits reports whether a section header and its first row fit above
	// the bottom card; an empty section is never drawn.
	fits := func() bool { return y+px(66) <= bottomLimit }
	if k.Settings.Bool("lockscreen.showEvents", true) {
		evs := k.shownEvents()
		todays := []lockEvent{}
		for _, e := range evs {
			if e.occursOn(now) {
				todays = append(todays, e)
			}
		}
		if len(todays) > 0 && fits() {
			section("Today")
			for i, e := range todays {
				if i >= 4 || y > bottomLimit {
					break
				}
				when := k.lockClock(e.Time)
				if e.AllDay || when == "" {
					when = "All day"
				}
				c.text(when, m, y, "medium", sz(34), fg, "l")
				c.text(c.fit(e.Title, "regular", sz(36), W-2*m-px(190)), m+px(190), y, "regular", sz(36), fg, "l")
				y += px(58)
			}
			y += px(30)
		}
	}
	if k.Settings.Bool("lockscreen.showTasks", true) {
		var tasks []lockTask
		if !k.lockedApp("todo") {
			_ = k.KV.GetInto("todo", "items", &tasks)
		}
		open := []lockTask{}
		for _, t := range tasks {
			if !t.Done && (t.Due == "" || t.Due <= today) {
				open = append(open, t)
			}
		}
		if len(open) > 0 && fits() {
			section(fmt.Sprintf("Tasks · %d open", len(open)))
			for i, t := range open {
				if i >= 5 || y > bottomLimit {
					break
				}
				c.box(m, y-px(30), px(32), px(32), px(3), fg)
				label := t.Text
				if t.Due != "" && t.Due < today {
					label += " · overdue"
				}
				c.text(c.fit(label, "regular", sz(36), W-2*m-px(60)), m+px(56), y, "regular", sz(36), fg, "l")
				y += px(58)
			}
			y += px(30)
		}
	}

	// ---- widget (the QR card takes its place when it's on)
	widget := k.Settings.String("lockscreen.widget")
	if l.foundOn() {
		l.drawFoundCard(c, m, classicCardTop(H, px), W-2*m, u, fg, bg, mid)
		widget = "found"
	}
	if l.alert != nil { // a notification takes the bottom card's place
		l.drawAlertCard(c, W, m, H-px(310), W-2*m, px(96), u, fg, bg, now)
		widget = "alert"
	}
	if l.brief != nil { // and in the morning, the brief
		widget = "brief"
	}
	switch widget {
	case "brief":
		l.drawBriefLine(c, W/2, H-px(250), W-2*m, sz(36), u, l.brief, mid, bg, mid) // grey, like the other bottom lines
	case "word":
		drawWordCard(c, W, H-px(250), W-2*m, now, sz, fg, mid)
	case "reading":
		if b := l.nowReading(); b != nil {
			drawReadingClassic(c, W, H-px(250), W-2*m, b, sz, mid)
		}
	case "pet": // the Classic styles have no card: its line alone
		if l.petCard != nil {
			c.text(l.petCard.single(c, "regular", sz(36), W-2*m), W/2, H-px(250), "regular", sz(36), mid, "c")
		}
	case "quote":
		if hl := l.quoteHighlight(); hl != nil {
			drawHighlightClassic(c, W, H, W-2*m, hl, sz, px, mid)
			break
		}
		q := lockQuotes[now.YearDay()%len(lockQuotes)]
		c.text("“"+q+"”", W/2, H-px(250), "regular", sz(36), mid, "c")
	case "text":
		if t := k.Settings.String("lockscreen.widgetText"); t != "" {
			c.text(c.fit(t, "regular", sz(36), W-2*m), W/2, H-px(250), "regular", sz(36), mid, "c")
		}
	case "countdown":
		// widgetText: "2027-01-01 New Year"
		parts := strings.SplitN(k.Settings.String("lockscreen.widgetText"), " ", 2)
		if d, err := time.ParseInLocation("2006-01-02", parts[0], now.Location()); err == nil {
			days := int(d.Sub(now).Hours()/24) + 1
			label := ""
			if len(parts) > 1 {
				label = parts[1]
			}
			c.text(fmt.Sprintf("%d days until %s", days, label), W/2, H-px(250), "medium", sz(36), mid, "c")
		}
	}
	_ = soft
	l.footer(c, W, H, px, sz, mid)
	return c.img
}

func (l *Lockscreen) footer(c *canvas, W, H int, px func(float64) int, sz func(float64) float64, gray uint8) {
	c.text("Press the power button to unlock", W/2, H-px(110), "regular", sz(28), gray, "c")
}

func (l *Lockscreen) Routes(mux *routeMux) {
	mux.HandleFunc("/api/lockscreen/preview.png", func(w http.ResponseWriter, r *http.Request) {
		W, H := l.w, l.h
		if v, _ := strconv.Atoi(r.URL.Query().Get("w")); v > 200 && v < 4000 {
			W = v
			H = v * l.h / l.w
		}
		w.Header().Set("Content-Type", "image/png")
		w.Header().Set("Cache-Control", "no-store")
		t0 := time.Now()
		img := l.render(W, H, r.URL.Query().Get("brief") == "1")
		t1 := time.Now()
		_ = lockPNG.Encode(w, img)
		if r.URL.Query().Get("timed") == "1" { // for the lab: where the time goes on the Kindle
			log.Printf("lockscreen preview %dx%d: render %d ms, png %d ms", W, H, t1.Sub(t0).Milliseconds(), time.Since(t1).Milliseconds())
		}
	})
	// the picture on the panel now, as it was drawn (for the shell's own copy)
	mux.HandleFunc("/api/lockscreen/shown.png", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Cache-Control", "no-store")
		http.ServeFile(w, r, lockPNGPath())
	})
	// Lock now (Kindle: simulates the power button; simulator: emits a lock event).
	mux.HandleFunc("/api/lockscreen/show", func(w http.ResponseWriter, r *http.Request) {
		go l.draw(true)
		writeJSON(w, map[string]any{"ok": true})
	})
	mux.HandleFunc("/api/lockscreen/state", func(w http.ResponseWriter, r *http.Request) {
		b, _ := json.Marshal(map[string]any{"locked": l.isLocked(), "width": l.w, "height": l.h})
		w.Header().Set("Content-Type", "application/json")
		_, _ = w.Write(b)
	})
}
