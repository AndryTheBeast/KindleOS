package main

// The Kindle's own lock picture, left out while KindleOS is in front.
//
// At a lock the Kindle's window program (blanket) shows Amazon's picture, and
// KindleOS's lock screen could only come over it three seconds later: Amazon's
// was seen for a moment every time, which the owner doesn't want (2026-12-23).
// blanket keeps that picture in a part of its own, "screensaver", which it can
// put away and take back while it runs. It is away only while
//   - KindleOS is in front and has the whole screen (Settings › Display ›
//     Full screen), so there is a page to hold ours (shell.js, lockCover), and
//   - the lock screen is on (Settings › Lock screen).
// It comes back when another program of the Kindle's opens, when KOReader has
// the screen, when kosd stops, in bin/stop.sh, and with every restart of the
// Kindle. No file of Amazon's is touched.
//
// Tried once before without the page's own copy: KindleOS's clock and bottom
// bar painted over the lock screen (2026-12-18), so it was put back then.

import (
	"log"
	"strings"
	"sync/atomic"
	"time"
)

const (
	lockPicService = "com.lab126.blanket"
	lockPicPart    = "screensaver"
)

type lockPicture struct{ off atomic.Bool }

// Off: the Kindle shows no lock picture of its own now.
func (p *lockPicture) Off() bool { return p.off.Load() }

// lockPicShown asks blanket which parts it has.
func lockPicShown() (shown, known bool) {
	parts := lipcGetStr(lockPicService, "load")
	for _, f := range strings.Fields(parts) {
		if f == lockPicPart {
			return true, true
		}
	}
	return false, parts != ""
}

// lockPicLook puts the Kindle's lock picture away or takes it back, as the
// program in front asks for. Never while it is locked: taken back then, it
// could paint over ours.
func (k *Kernel) lockPicLook(front string, barHidden bool) {
	if k.Lock.isSaver() {
		return
	}
	want := barHidden && strings.TrimSpace(front) == AppID && k.Settings.Bool("lockscreen.enabled", true) && !k.KO.Open()
	if want != k.lockPic.Off() {
		k.lockPicSet(want)
	}
}

func (k *Kernel) lockPicSet(off bool) {
	shown, known := lockPicShown()
	if !known {
		return // a Kindle without this blanket: its picture stays
	}
	if shown == off {
		verb := map[bool]string{true: "unload", false: "load"}[off]
		if out, err := run("lipc-set-prop", "-s", lockPicService, verb, lockPicPart); err != nil {
			log.Printf("lock picture: %s: %v %s", verb, err, out)
			return
		}
		for i := 0; shown == off && i < 20; i++ { // it says so a moment later
			time.Sleep(100 * time.Millisecond)
			shown, _ = lockPicShown()
		}
		if shown == off {
			log.Printf("lock picture: the Kindle didn’t %s its own", verb)
			return
		}
		log.Printf("lock picture: the Kindle’s own %sed", verb)
	}
	k.lockPic.off.Store(off)
}
