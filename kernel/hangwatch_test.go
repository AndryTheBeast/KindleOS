package main

import (
	"testing"
	"time"
)

// TestHangDue: a hang only when the shell has been quiet for hangAfter while
// it should be asking: in front, unlocked, and not just after a sleep.
func TestHangDue(t *testing.T) {
	now := time.Now()
	long, short := now.Add(-hangAfter-time.Second), now.Add(-10*time.Second)
	for _, c := range []struct {
		name          string
		poll, power   time.Time
		locked, front bool
		want          bool
	}{
		{"quiet too long", long, long, false, true, true},
		{"asked lately", short, long, false, true, false},
		{"never asked yet (starting)", time.Time{}, long, false, true, false},
		{"locked", long, long, true, true, false},
		{"another app in front", long, long, false, false, false},
		{"just woke up", long, short, false, true, false},
	} {
		if got := hangDue(now, c.poll, c.power, c.locked, c.front); got != c.want {
			t.Errorf("%s: %v, want %v", c.name, got, c.want)
		}
	}
	k := newTestKernel(t)
	k.shellPolled()
	if k.hang.poll.IsZero() {
		t.Fatal("a poll wasn't noted")
	}
	k.Lock.react("wake")
	if time.Since(k.Lock.powerAt) > time.Second {
		t.Fatal("a wake wasn't noted")
	}
}
