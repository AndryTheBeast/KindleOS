package main

import (
	"bytes"
	"errors"
	"os"
	"strings"
	"testing"
	"time"
)

func quickLock(t *testing.T) {
	a, b, c := buttonWait, buttonOld, lockTaken
	buttonWait, buttonOld, lockTaken = 80*time.Millisecond, 200*time.Millisecond, 600*time.Millisecond
	t.Cleanup(func() { buttonWait, buttonOld, lockTaken = a, b, c })
}

// The power button when powerd ignores it (held awake, or with Amazon's
// framework stopped): kosd locks the Kindle, once, and never in the way of
// powerd's own answer.
func TestButtonPowerdIgnores(t *testing.T) {
	quickLock(t)
	k := newTestKernel(t)
	d := &pressDev{Device: k.Dev}
	k.Dev = d
	l := k.Lock
	want := func(locks int32, prevent bool, when string) {
		t.Helper()
		if d.locks.Load() != locks || d.prevent.Load() != prevent {
			t.Fatalf("%s: %d presses, held %v; want %d, %v", when, d.locks.Load(), d.prevent.Load(), locks, prevent)
		}
	}
	old := func() { l.mu.Lock(); l.powerAt = time.Time{}; l.mu.Unlock() }

	l.buttonEvent()
	want(1, false, "ignored by powerd")
	l.react("lock")
	l.buttonEvent()
	want(1, false, "a press on a locked Kindle wakes it")
	l.react("unlock")
	l.buttonEvent()
	want(1, false, "the press that has just opened it")

	// powerd answers by itself, a little after the button was heard
	old()
	go func() { time.Sleep(20 * time.Millisecond); l.react("lock") }()
	l.buttonEvent()
	want(1, false, "powerd locked it itself")
	l.react("unlock")

	// held awake: let go for the lock, held again at the unlock
	old()
	k.Awake("lab", true)
	l.buttonEvent()
	want(2, false, "held awake")
	l.react("lock")
	l.react("unlock")
	want(2, true, "opened again")
	// and held again too when the Kindle didn't lock after all
	old()
	l.buttonEvent()
	want(3, false, "pressed")
	for i := 0; i < 100 && !d.prevent.Load(); i++ {
		time.Sleep(20 * time.Millisecond)
	}
	want(3, true, "not locked after all")
	k.Awake("lab", false)

	// an alarm rings: its Stop and Snooze stay on the screen
	old()
	k.Alarms.mu.Lock()
	k.Alarms.active = &alarmRun{State: "ring"}
	k.Alarms.mu.Unlock()
	l.buttonEvent()
	want(3, false, "an alarm rings")

	// as the watcher tells it: at once, without holding up the next event
	k.Alarms.mu.Lock()
	k.Alarms.active = nil
	k.Alarms.mu.Unlock()
	t0 := time.Now()
	if draw, _, _ := l.react("button"); draw || time.Since(t0) > buttonWait/2 {
		t.Fatal("the button drew something or held up the watcher")
	}
	for i := 0; i < 100 && d.locks.Load() == 3; i++ {
		time.Sleep(20 * time.Millisecond)
	}
	want(4, false, "through the watcher")
}

// The lock picture is begun at the press: shown once, never an old one.
func TestLockPictureAhead(t *testing.T) {
	k := newTestKernel(t)
	d := &showDev{Device: k.Dev}
	k.Dev = d
	l := k.Lock
	l.w, l.h = 268, 362
	l.prepare()
	l.mu.Lock()
	e := l.early
	l.mu.Unlock()
	l.prepare() // the cover closes in the same moment: still the one
	l.mu.Lock()
	same := l.early == e
	l.locked = true
	l.mu.Unlock()
	if e == nil || !same {
		t.Fatal("not begun, or begun twice")
	}
	<-e.done
	e.png = []byte("the one made ahead")
	l.drawLocked(true)
	if b, _ := os.ReadFile(lockPNGPath()); string(b) != "the one made ahead" || d.shown.Load() != 1 {
		t.Fatalf("showed %.20q", b)
	}
	l.drawLocked(false) // the next minute has its own
	if b, _ := os.ReadFile(lockPNGPath()); !bytes.HasPrefix(b, []byte("\x89PNG")) {
		t.Fatalf("showed %.20q", b)
	}
	l.prepare()
	l.mu.Lock()
	l.early.at = time.Now().Add(-earlyFor - time.Second)
	l.mu.Unlock()
	if l.takeEarly() != nil {
		t.Fatal("an old picture shown")
	}
	// one that couldn't be made isn't shown
	done := make(chan struct{})
	close(done)
	l.mu.Lock()
	l.early = &lockEarly{at: time.Now(), done: done, err: errors.New("no")}
	l.mu.Unlock()
	n := d.shown.Load()
	if l.drawLocked(false); d.shown.Load() != n {
		t.Fatal("showed nothing at all")
	}
	k.Settings.Merge(map[string]any{"lockscreen": map[string]any{"enabled": false}})
	if l.prepare(); l.takeEarly() != nil {
		t.Fatal("drawn with the lock screen off")
	}
}

// Amazon's Home opens itself once it has started again: KindleOS comes back
// over it, but not when the owner went there.
func TestStockHomeStaysBehind(t *testing.T) {
	a, b := stockFrontFor, stockFrontStep
	stockFrontFor, stockFrontStep = 4*time.Second, 20*time.Millisecond // (1.2 s were over on a busy computer before the stand-in had said what is in front)
	defer func() { stockFrontFor, stockFrontStep = a, b }()
	for _, app := range []string{"com.lab126.KPPMainApp", "com.lab126.booklet.home", "com.lab126.booklet.reader"} {
		for _, leaves := range []bool{false, true} {
			k, s := newStandIn(t)
			k.Stock = &Stock{k: k, os: newStockPretend(0)}
			done := make(chan struct{})
			s.calls()
			go func() { k.Stock.keepFront(); close(done) }()
			if leaves {
				_, _ = k.Stock.Leave("back to the Kindle", func() error { return nil })
				<-done // it doesn't watch any longer
			}
			s.set("com.lab126.appmgrd.activeApp", app)
			for i := 0; i < 30 && !strings.Contains(s.get("calls"), "start app://"+AppID); i++ {
				time.Sleep(20 * time.Millisecond)
			}
			s.set("com.lab126.appmgrd.activeApp", AppID)
			<-done
			want := !leaves && app != "com.lab126.booklet.reader"
			if got := strings.Contains(s.calls(), "start app://"+AppID); got != want {
				t.Fatalf("%s in front, left %v: KindleOS came back %v", app, leaves, got)
			}
		}
	}
}

// The Kindle's own lock picture is away only while KindleOS has the screen.
func TestKindleLockPicture(t *testing.T) {
	k, s := newStandIn(t)
	away := func(want bool, when string) {
		t.Helper()
		if parts := s.get("com.lab126.blanket.load"); k.lockPic.Off() != want || strings.Contains(parts, "screensaver") == want || !strings.Contains(parts, "usb") {
			t.Fatalf("%s: away %v, parts %q", when, k.lockPic.Off(), parts)
		}
	}
	k.lockPicLook(AppID, false)
	away(false, "the Kindle's bar is still there")
	k.lockPicLook(AppID, true)
	away(true, "KindleOS has the screen")
	if _, _, wait := k.Lock.react("lock"); wait != 0 {
		t.Fatal("it waits for a picture that isn't coming")
	}
	k.lockPicLook("com.lab126.booklet.home", false)
	away(true, "locked: left as it is")
	k.Lock.react("unlock")
	k.lockPicLook("com.lab126.booklet.home", false)
	away(false, "Amazon's Home")
	if _, _, wait := k.Lock.react("lock"); wait != lockWait {
		t.Fatal("it doesn't wait for the Kindle's picture")
	}
	k.Lock.react("unlock")
	k.lockPicLook(AppID, true)
	k.Settings.Merge(map[string]any{"lockscreen": map[string]any{"enabled": false}})
	k.lockPicLook(AppID, true)
	away(false, "the lock screen is off")
	k.Settings.Merge(map[string]any{"lockscreen": map[string]any{"enabled": true}})
	k.KO.open = true
	k.lockPicLook(AppID, true)
	away(false, "KOReader has the screen")
	k.KO.open = false
	k.lockPicLook(AppID, true)
	away(true, "back")
	k.lockPicSet(false) // kosd stops
	away(false, "kosd stopped")
	// refused, said without doing it, and a Kindle without that program
	s.set("fail-lipc-set-prop", "com.lab126.blanket\nno")
	k.lockPicLook(AppID, true)
	away(false, "refused")
	s.unset("fail-lipc-set-prop")
	s.unset("com.lab126.blanket.load")
	s.calls()
	if k.lockPicLook(AppID, true); k.lockPic.Off() || strings.Contains(s.calls(), "unload") {
		t.Fatal("put away what isn't there")
	}
}
