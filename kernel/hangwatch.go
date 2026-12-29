package main

// A hung shell. On the Kindle, 160% text with large tap targets made the
// shell's JavaScript measure fonts for minutes (2026-12-21): KindleOS showed
// a half-drawn page and took no taps, and only the lab could start it again.
// A working shell asks /api/events at least every 25 s (a long poll), so when
// KindleOS is the app in front, the Kindle is awake and unlocked, nothing
// slept or woke for a while, and the shell hasn't asked for hangAfter, its
// browser hangs: kosd ends it, and the crash watch (crashwatch.go) starts
// KindleOS again, at most crashMax times in crashSpan.

import (
	"log"
	"strings"
	"sync"
	"time"
)

const hangAfter = 3 * time.Minute

type hangWatch struct {
	mu    sync.Mutex
	poll  time.Time // the shell's last /api/events
	tried time.Time // when its browser was last ended for hanging
}

// shellPolled: the shell asked for events (it is alive).
func (k *Kernel) shellPolled() {
	k.hang.mu.Lock()
	k.hang.poll = time.Now()
	k.hang.mu.Unlock()
}

// hangDue: the shell hasn't asked for hangAfter, while it should have.
// poll is zero until the shell first asks (kosd starts before it).
func hangDue(now, poll, power time.Time, locked, inFront bool) bool {
	return !poll.IsZero() && inFront && !locked &&
		now.Sub(poll) > hangAfter && now.Sub(power) > hangAfter
}

func (k *Kernel) runHangWatch() {
	for range time.Tick(20 * time.Second) {
		k.hangLook()
	}
}

// hangLook ends the browser if it hangs with KindleOS open in it (true: it did).
func (k *Kernel) hangLook() bool {
	k.hang.mu.Lock()
	poll, tried := k.hang.poll, k.hang.tried
	k.hang.mu.Unlock()
	k.Lock.mu.Lock()
	locked, power := k.Lock.saver, k.Lock.powerAt
	k.Lock.mu.Unlock()
	if !poll.IsZero() {
		poll = latest(poll, tried) // one try per hangAfter
	}
	if k.KO.Open() || !hangDue(time.Now(), poll, power, locked, true) {
		return false
	}
	// only now ask appmgrd (it is slow): KindleOS in front?
	if !strings.Contains(lipcGetStr("com.lab126.appmgrd", "activeApp"), AppID) {
		return false
	}
	log.Printf("kosd: KindleOS hasn't asked for anything in %s: its browser hangs; ending it (the crash watch starts it again)", time.Since(poll).Round(time.Second))
	if pid, err := k.endShell(); err != nil {
		log.Printf("kosd: the hung browser: %v", err)
	} else {
		log.Printf("kosd: ended the hung browser (%d)", pid)
	}
	// (not noted as a sign of life: the watch over Amazon's programs, stock.go, wants the real one)
	k.hang.mu.Lock()
	k.hang.tried = time.Now()
	k.hang.mu.Unlock()
	return true
}
