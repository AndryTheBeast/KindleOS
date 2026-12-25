package main

// Amazon's popups while KindleOS's own browser ends and starts again.
//
// The browser is ended on purpose when its page has taken too much memory
// (memwatch.go) or hangs (hangwatch.go), and now and then it crashes. Amazon's
// app manager answers every end of the app in front, a clean one too, with
// "Application Error. The selected application could not be started." It lay
// over KindleOS until somebody tapped CLOSE; under the lock screen nobody saw
// it come, the lock picture was painted over it, and a piece of that picture
// stood on every page afterwards (seen on the Kindle, 25 Dec 2026).
//
// The program that shows it (pillow) has a switch of its own, the one KOReader
// uses too: off, the popup can't come, and one that is there goes away; on
// again, everything is as before. So it is off from the end of the old page
// until the new one has said hello. All tried on the Kindle that day.

import (
	"log"
	"os"
	"path/filepath"
	"sync"
	"time"
)

const pillow = "com.lab126.pillow"

type popups struct {
	mu    sync.Mutex
	held  bool
	ended time.Time // when KindleOS last ended its own browser
	timer *time.Timer
}

var (
	popupHello = 2 * time.Second  // from the new page's hello to the switch
	popupMost  = 45 * time.Second // on again by then, whatever happened
	endWait    = 3 * time.Second  // for a browser asked to end
	endedOurs  = 30 * time.Second // an end within this of our asking was ours
)

// shellPID: the browser that runs KindleOS (a variable for the tests).
var shellPID = pagePID

// popupNote says that the switch is off: a kosd that starts puts it on again.
func (k *Kernel) popupNote() string { return filepath.Join(k.Root, "cache", "popups-held") }

// holdPopups turns Amazon's popups off, for popupMost at the longest.
func (k *Kernel) holdPopups() {
	p := &k.popups
	p.mu.Lock()
	defer p.mu.Unlock()
	if p.timer != nil {
		p.timer.Stop()
	}
	p.timer = time.AfterFunc(popupMost, k.releasePopups)
	if p.held {
		return
	}
	p.held = true
	_ = os.MkdirAll(filepath.Dir(k.popupNote()), 0o755)
	_ = os.WriteFile(k.popupNote(), []byte(time.Now().Format(time.RFC3339)+"\n"), 0o644)
	if out, err := run("lipc-set-prop", pillow, "disableEnablePillow", "disable"); err != nil {
		log.Printf("popups: off: %v %s", err, out)
	}
}

// releasePopups turns them on again, if they are off.
func (k *Kernel) releasePopups() {
	p := &k.popups
	p.mu.Lock()
	defer p.mu.Unlock()
	if p.timer != nil {
		p.timer.Stop()
		p.timer = nil
	}
	if !p.held {
		return
	}
	if out, err := run("lipc-set-prop", pillow, "disableEnablePillow", "enable"); err != nil {
		log.Printf("popups: on again: %v %s", err, out)
		p.timer = time.AfterFunc(popupMost, k.releasePopups) // once more, later
		return
	}
	p.held = false
	_ = os.Remove(k.popupNote())
	log.Printf("popups: on again")
}

// popupsStart: a kosd that ended in between left them off.
func (k *Kernel) popupsStart() {
	if _, err := os.Stat(k.popupNote()); err != nil {
		return
	}
	k.popups.mu.Lock()
	k.popups.held = true
	k.popups.mu.Unlock()
	k.releasePopups()
}

// popupsHello: a new page has begun.
func (k *Kernel) popupsHello() {
	k.popups.mu.Lock()
	held := k.popups.held
	k.popups.mu.Unlock()
	if held {
		time.AfterFunc(popupHello, k.releasePopups)
	}
}

// endShell ends the browser that shows KindleOS: asked first, which takes no
// time and leaves no crash report, and ended if it doesn't answer. The crash
// watch opens KindleOS again.
func (k *Kernel) endShell() (int, error) {
	pid := shellPID()
	if pid == 0 {
		return 0, os.ErrNotExist
	}
	k.popups.mu.Lock()
	k.popups.ended = time.Now()
	k.popups.mu.Unlock()
	k.holdPopups()
	_, _ = runFor(endWait, "lipc-set-prop", AppID, "kill", "1")
	for t0 := time.Now(); time.Since(t0) < endWait; time.Sleep(100 * time.Millisecond) {
		if shellPID() != pid {
			return pid, nil
		}
	}
	log.Printf("kosd: the page's browser (%d) doesn't end when asked", pid)
	return pid, killPID(pid)
}

// endedByUs: KindleOS ended its browser itself just now. Told once: a crash
// right after it is a crash (26 s after, on the Kindle, it was taken for ours
// and its popup stayed).
func (k *Kernel) endedByUs(now time.Time) bool {
	k.popups.mu.Lock()
	defer k.popups.mu.Unlock()
	at := k.popups.ended
	k.popups.ended = time.Time{}
	return !at.IsZero() && now.Sub(at).Abs() < endedOurs
}
