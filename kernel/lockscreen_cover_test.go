package main

import (
	"sync/atomic"
	"testing"
	"time"
)

// pressDev counts the power-button presses kosd makes and its awake hold.
type pressDev struct {
	Device
	locks   atomic.Int32
	prevent atomic.Bool
}

func (d *pressDev) Lock() error                { d.locks.Add(1); return nil }
func (d *pressDev) PreventSleep(on bool) error { d.prevent.Store(on); return nil }

// TestCoverWhileKeptAwake: powerd ignores the cover and the power button
// while the Kindle is held awake, so on a close kosd lets go of the hold and
// locks; the unlock (powerd follows the cover again) puts the hold back.
// Only while held, and never on a Kindle already locked.
func TestCoverWhileKeptAwake(t *testing.T) {
	for _, lockscreen := range []bool{true, false} {
		k := newTestKernel(t)
		d := &pressDev{Device: k.Dev}
		k.Dev = d
		k.Settings.Merge(map[string]any{"lockscreen": map[string]any{"enabled": lockscreen}})
		l := k.Lock
		check := func(locks int32, prevent bool, when string) {
			t.Helper()
			for i := 0; i < 100 && (d.locks.Load() < locks || l.pressing.Load()); i++ {
				time.Sleep(5 * time.Millisecond) // the press is made beside the watcher
			}
			if d.locks.Load() != locks || d.prevent.Load() != prevent {
				t.Fatalf("lock screen %v, %s: %d presses, held %v; want %d, %v", lockscreen, when, d.locks.Load(), d.prevent.Load(), locks, prevent)
			}
		}

		// nobody holds it awake: powerd follows the cover itself
		l.react("cover-closed")
		check(0, false, "not held, closed")

		k.Awake("lab", true)
		check(0, true, "held")
		l.react("cover-closed")
		check(1, false, "held, closed")
		l.react("lock") // powerd's goingToScreenSaver after the press
		l.react("cover-closed")
		check(1, false, "closed again while locked")
		l.react("cover-opened")
		l.react("unlock") // powerd follows the open cover
		check(1, true, "opened")

		// locked by the power button, then the cover closed: no press
		l.react("lock")
		l.react("cover-closed")
		l.react("unlock")
		check(1, true, "closed on a power-button lock")
		k.Awake("lab", false)
	}
}
