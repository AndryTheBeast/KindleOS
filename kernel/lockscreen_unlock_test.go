package main

import (
	"sync/atomic"
	"testing"
)

// showDev counts lock screens shown; onShow runs as one is shown.
type showDev struct {
	Device
	shown  atomic.Int32
	onShow func()
}

func (d *showDev) ShowImage(path string, flash bool) error {
	d.shown.Add(1)
	if d.onShow != nil {
		d.onShow()
	}
	return nil
}

func lateEvents(k *Kernel) int {
	k.Events.mu.Lock()
	defer k.Events.mu.Unlock()
	n := 0
	for _, e := range k.Events.recent {
		if e.Type == "screen" && e.Data == "repaint" {
			n++
		}
	}
	return n
}

// TestLockDrawAfterUnlock: opening the cover wakes and unlocks at once. The
// wake's draw must not cover KindleOS: not shown once unlocked, and if the
// unlock comes while it is shown, the shell is told to paint itself again.
func TestLockDrawAfterUnlock(t *testing.T) {
	k := newTestKernel(t)
	d := &showDev{Device: k.Dev}
	k.Dev = d
	l := k.Lock
	set := func(locked bool) { l.mu.Lock(); l.locked = locked; l.mu.Unlock() }

	set(true)
	l.drawLocked(false)
	if d.shown.Load() != 1 || lateEvents(k) != 0 {
		t.Fatalf("locked: shown %d, late %d; want 1, 0", d.shown.Load(), lateEvents(k))
	}

	set(false)
	l.drawLocked(false)
	if d.shown.Load() != 1 {
		t.Fatalf("unlocked before the draw ended: shown anyway")
	}

	set(true)
	d.onShow = func() { set(false) } // the unlock lands while it is shown
	l.drawLocked(false)
	if d.shown.Load() != 2 || lateEvents(k) != 1 {
		t.Fatalf("unlocked while shown: shown %d, late %d; want 2, 1", d.shown.Load(), lateEvents(k))
	}

	// the wake and the unlock of the cover, as powerd sends them
	d.onShow = nil
	set(true)
	l.handlePower("unlock")
	if draw, _, _ := l.react("wake"); draw {
		t.Fatal("a wake after the unlock asked for a lock screen")
	}
}
