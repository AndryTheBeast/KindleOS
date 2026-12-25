package main

import (
	"log"
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"time"
)

// The Kindle's lipc-daemon answers for com.lab126.system (the serial number
// among others) by splitting off a copy of itself that runs a small command.
// Now and then such a copy freezes before it gets that far: the daemon waits
// for it for ever and answers nobody any more, until the Kindle restarts. The
// Java framework asks it four times while it starts, 10 s each, so it needed
// 90 s instead of 45, close to the 105 after which the Kindle calls it a crash
// (seen 2026-12-24; the copy had hung there for hours).

const lipcdStuck = 30 // seconds a copy may live; a good one is gone in less than one

var lipcdAgain = (lipcdStuck + 5) * time.Second // until a copy made just now would be called frozen

// clearLipcd ends the frozen copy, and the next ones too: the questions that
// waited meanwhile make new copies at once, and one of those can freeze again.
// It gives up after eight; the Kindle's own restart is what helps then.
func clearLipcd() {
	for i := 0; i < 8; i++ {
		if freeLipcd() == 0 {
			if i > 0 {
				log.Printf("lipc-daemon: no frozen copy left (ended %d)", i)
			}
			return
		}
		time.Sleep(lipcdAgain)
	}
	log.Printf("lipc-daemon: its copies keep freezing; only restarting the Kindle helps")
}

// freeLipcd ends such a frozen copy, and only that: a process with the
// daemon's own command line whose parent is the daemon. The daemon then
// answers again. It returns how many there were.
func freeLipcd() int {
	up, err := os.ReadFile(sysRoot + "/proc/uptime")
	if err != nil {
		return 0
	}
	now, _ := strconv.ParseFloat(strings.SplitN(string(up), " ", 2)[0], 64)
	cmd := func(pid string) string {
		b, _ := os.ReadFile(sysRoot + "/proc/" + pid + "/cmdline")
		return strings.ReplaceAll(string(b), "\x00", " ") // (some of the Kindle's own rewrite theirs)
	}
	n := 0
	dirs, _ := filepath.Glob(sysRoot + "/proc/[0-9]*")
	for _, d := range dirs {
		pid := filepath.Base(d)
		own := cmd(pid)
		if !strings.HasPrefix(own, "lipc-daemon ") {
			continue
		}
		b, err := os.ReadFile(filepath.Join(d, "stat"))
		if err != nil {
			continue
		}
		f := strings.Fields(string(b[strings.LastIndexByte(string(b), ')')+1:]))
		if len(f) < 20 || f[1] == "1" || cmd(f[1]) != own {
			continue // the daemon itself
		}
		began, _ := strconv.ParseFloat(f[19], 64) // in 1/100 s since the Kindle started
		age := now - began/100
		if age < lipcdStuck {
			continue
		}
		p, _ := strconv.Atoi(pid)
		if err := endProc(p); err != nil {
			log.Printf("lipc-daemon: a frozen copy (%d) can’t be ended: %v", p, err)
			continue
		}
		log.Printf("lipc-daemon: ended a copy of it frozen for %d minutes", int(age/60))
		n++
	}
	return n
}
