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

// A Wi-Fi change somebody asked for is announced at once, and again when the
// Kindle has settled: the bar and Settings › Wi-Fi waited for the half-minute
// look, with the switch still "on" over a Wi-Fi that was off (26 Dec 2026).
func TestWifiChangeIsAnnouncedAtOnce(t *testing.T) {
	k := newTestKernel(t)
	was := statusSettles
	statusSettles = []time.Duration{20 * time.Millisecond, 20 * time.Millisecond}
	t.Cleanup(func() { statusSettles = was })
	h := k.Routes()
	wifi := func() []bool {
		var out []bool
		k.Events.mu.Lock()
		defer k.Events.mu.Unlock()
		for _, e := range k.Events.recent {
			if s, ok := e.Data.(Status); ok && e.Type == "system" {
				out = append(out, s.WifiOn)
			}
		}
		return out
	}
	if code, _ := call(t, h, "POST", "/api/system/wifi", map[string]any{"on": false}); code != 200 {
		t.Fatalf("off: %d", code)
	}
	if got := wifi(); len(got) != 1 || got[0] {
		t.Fatalf("turned off, the page was told %v", got)
	}
	// what changes a moment later (the network joined, or left) is told too
	if code, _ := call(t, h, "POST", "/api/system/wifi", map[string]any{"on": true}); code != 200 {
		t.Fatalf("on: %d", code)
	}
	if got := wifi(); len(got) != 2 || !got[1] {
		t.Fatalf("turned on, the page was told %v", got)
	}
	_ = k.Dev.SetWifi(false) // by itself, while it settles
	deadline := time.Now().Add(2 * time.Second)
	for len(wifi()) < 3 && time.Now().Before(deadline) {
		time.Sleep(10 * time.Millisecond)
	}
	if got := wifi(); len(got) != 3 || got[2] {
		t.Fatalf("a change while it settled: told %v", got)
	}
	// and nothing is said twice
	time.Sleep(100 * time.Millisecond)
	if got := wifi(); len(got) != 3 {
		t.Fatalf("told again with nothing new: %v", got)
	}
}
