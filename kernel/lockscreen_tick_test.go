package main

import (
	"testing"
	"time"
)

// On a charger the Kindle stays awake behind the lock screen: the ticker
// redraws when the minute turns, and only then.
func TestLockscreenTickDue(t *testing.T) {
	k := newTestKernel(t)
	l := k.Lock
	k.Settings.Merge(map[string]any{"lockscreen": map[string]any{"wakeMinutes": 1, "smartWake": false}})
	at := time.Date(2026, 12, 18, 0, 2, 10, 0, time.Local)
	if l.tickDue(at) {
		t.Fatal("not locked: no tick")
	}
	l.mu.Lock()
	l.locked, l.drawn = true, at
	l.mu.Unlock()
	if l.tickDue(at.Add(30 * time.Second)) {
		t.Fatal("same minute: no tick")
	}
	if !l.tickDue(at.Add(55 * time.Second)) {
		t.Fatal("the minute turned: tick")
	}
	k.Settings.Merge(map[string]any{"lockscreen": map[string]any{"wakeMinutes": 5}})
	if l.tickDue(at.Add(55*time.Second)) || !l.tickDue(at.Add(3*time.Minute)) {
		t.Fatal("every 5 minutes: ticks at :05")
	}
	k.Settings.Merge(map[string]any{"lockscreen": map[string]any{"liveClock": false}})
	if l.tickDue(at.Add(10 * time.Minute)) {
		t.Fatal("live clock off: no tick")
	}
}
