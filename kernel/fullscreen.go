package main

import (
	"log"
	"os/exec"
	"strings"
	"time"
)

// Full screen (setting "fullScreen", on by default): while KindleOS is the
// open app, the Kindle's own status bar (the clock, battery and the
// "loading" spinner over KindleOS's top edge) is paused, so only KindleOS
// shows. On FW 5.16+ that bar is its own program, JunoStatusBarDriver, run
// by the upstart job "statusbar"; stopping it gives the page the whole
// screen. It comes back within a second of leaving KindleOS (a book, the
// Kindle's Home), when kosd stops, and on every restart of the Kindle.
// Proved on the Kindle 11th gen, FW 5.17, 2026-12-17.

// fullScreenWants: should the stock bar be paused for this active app?
func (k *Kernel) fullScreenWants(active string) bool {
	return k.Settings.Bool("fullScreen", true) && strings.TrimSpace(active) == AppID
}

// statusBarCmd runs upstart's start/stop/status for the bar's job.
var statusBarCmd = func(verb string) (string, error) {
	out, err := exec.Command(verb, "statusbar").CombinedOutput()
	return strings.TrimSpace(string(out)), err
}

// statusBarHidden reads the job's state ("statusbar stop/waiting").
func statusBarHidden() (hidden, known bool) {
	out, err := statusBarCmd("status")
	if err != nil || out == "" {
		return false, false
	}
	return strings.Contains(out, "stop/"), true
}

func (k *Kernel) runFullScreen() {
	if k.Sim {
		return
	}
	if _, known := statusBarHidden(); !known {
		log.Printf("full screen: no statusbar job on this firmware; the Kindle's bar stays")
		return
	}
	for {
		k.fullScreenLook()
		time.Sleep(time.Second)
	}
}

// fullScreenLook pauses or brings back the Kindle's bar, whichever the open
// app asks for.
func (k *Kernel) fullScreenLook() {
	hidden, _ := statusBarHidden()
	front := lipcGetStr("com.lab126.appmgrd", "activeApp")
	want := k.fullScreenWants(front)
	k.lockPicLook(front, hidden && want)
	if want == hidden {
		return
	}
	verb := map[bool]string{true: "stop", false: "start"}[want]
	if out, err := statusBarCmd(verb); err != nil {
		log.Printf("full screen: %s statusbar: %v %s", verb, err, out)
	}
}

// restoreStatusBar brings the Kindle's bar back (kosd is stopping).
func restoreStatusBar() {
	if hidden, known := statusBarHidden(); known && hidden {
		_, _ = statusBarCmd("start")
	}
}
