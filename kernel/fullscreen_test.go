package main

import "testing"

func TestFullScreenWants(t *testing.T) {
	k := newTestKernel(t)
	if !k.fullScreenWants(AppID + "\n") {
		t.Error("KindleOS open, full screen on by default: the bar should be paused")
	}
	for _, other := range []string{"com.lab126.booklet.home", "com.lab126.booklet.reader", "", "com.andrythebeast.kindleos.x"} {
		if k.fullScreenWants(other) {
			t.Errorf("%q: the Kindle's bar should be back", other)
		}
	}
	k.Settings.Set("fullScreen", false)
	if k.fullScreenWants(AppID) {
		t.Error("full screen off: the bar stays")
	}
}

func TestRestoreStatusBar(t *testing.T) {
	old := statusBarCmd
	defer func() { statusBarCmd = old }()
	var ran []string
	state := "statusbar stop/waiting"
	statusBarCmd = func(verb string) (string, error) {
		ran = append(ran, verb)
		if verb == "start" {
			state = "statusbar start/running, process 1"
		}
		return state, nil
	}
	restoreStatusBar()
	restoreStatusBar() // already back: nothing to do
	if want := []string{"status", "start", "status"}; len(ran) != 3 || ran[0] != want[0] || ran[1] != want[1] || ran[2] != want[2] {
		t.Fatalf("ran %v", ran)
	}
}
