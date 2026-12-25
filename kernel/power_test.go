package main

import (
	"testing"
	"time"
)

func TestWaitPower(t *testing.T) {
	n := 0
	plug := func() string { // the cable goes in at the fourth look
		n++
		if n > 3 {
			return "in"
		}
		return "out"
	}
	start := time.Now()
	if !waitPower(plug, 5*time.Second, 5*time.Millisecond) || time.Since(start) > 2*time.Second {
		t.Fatal("a change of the power supply must end the wait at once")
	}
	if waitPower(func() string { return "out" }, 30*time.Millisecond, 5*time.Millisecond) {
		t.Fatal("no change: the wait runs its time out")
	}
}
