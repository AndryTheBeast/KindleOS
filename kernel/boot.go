package main

// Start with the Kindle: an Upstart job (/etc/upstart/kindleos.conf) that
// opens KindleOS once, after the Kindle's own interface is up. The job only
// runs bin/boot.sh, which does the rest; bin/autostart.sh writes and removes
// it (from Settings › Advanced and from KUAL alike).
//
// A way out, if KindleOS ever keeps the Kindle from starting well:
//   - bin/boot.sh counts its tries in config/boot-tries, and kosd clears the
//     count once KindleOS has run well for bootWell. After three starts
//     without that, it leaves the Kindle alone until KindleOS is opened by hand.
//   - an empty file NOBOOT in the kindleos folder (over USB) stops it too.
//
//	GET  /api/boot   {on, held, sim}: is the job there; held says why it wouldn't start
//	POST /api/boot   {on}

import (
	"errors"
	"fmt"
	"log"
	"net/http"
	"os"
	"os/exec"
	"path/filepath"
	"strconv"
	"strings"
	"sync"
	"time"
)

const bootMaxTries = 3 // as in bin/boot.sh

var (
	bootConf = "/etc/upstart/kindleos.conf"
	bootWell = 3 * time.Minute
)

// bootTries waits for KindleOS to have run well for a while.
type bootTries struct {
	mu   sync.Mutex
	once bool
	at   time.Time
}

// hello: KindleOS opened (again).
func (b *bootTries) hello() {
	b.mu.Lock()
	b.at = time.Now()
	b.mu.Unlock()
}

// bootWatch clears the count once the shell has asked for events for bootWell.
func (k *Kernel) bootWatch() {
	for !k.bootOK(time.Now()) {
		time.Sleep(20 * time.Second)
	}
}

func (k *Kernel) bootOK(now time.Time) bool {
	k.hang.mu.Lock()
	poll := k.hang.poll
	k.hang.mu.Unlock()
	k.boot.mu.Lock()
	defer k.boot.mu.Unlock()
	if k.boot.once {
		return true
	}
	if k.boot.at.IsZero() || now.Sub(k.boot.at) < bootWell || now.Sub(poll) > time.Minute {
		return false
	}
	k.boot.once = true
	_ = os.Remove(k.bootTriesPath())
	return true
}

func (k *Kernel) bootTriesPath() string { return filepath.Join(k.Root, "config", "boot-tries") }

// bootJob is where the job lies: the Kindle's own folder, or a stand-in.
func (k *Kernel) bootJob() string {
	if k.Sim {
		return filepath.Join(k.Root, "cache", "pretend-kindleos.conf")
	}
	return bootConf
}

func (k *Kernel) bootState() map[string]any {
	_, err := os.Stat(k.bootJob())
	held := ""
	if b, err := os.ReadFile(k.bootTriesPath()); err == nil {
		if n, _ := strconv.Atoi(strings.TrimSpace(string(b))); n >= bootMaxTries {
			held = "tries"
		}
	}
	if _, err := os.Stat(filepath.Join(k.Root, "NOBOOT")); err == nil {
		held = "file"
	}
	return map[string]any{"on": err == nil, "held": held, "sim": k.Sim}
}

func (k *Kernel) setBoot(on bool) error {
	verb := "off"
	if on {
		verb = "on"
		_ = os.Remove(k.bootTriesPath()) // a fresh start
	}
	if k.Sim {
		if on {
			return os.WriteFile(k.bootJob(), []byte("pretend\n"), 0o644)
		}
		if err := os.Remove(k.bootJob()); err != nil && !os.IsNotExist(err) {
			return err
		}
		return nil
	}
	out, err := exec.Command("sh", filepath.Join(k.Root, "bin", "autostart.sh"), verb).CombinedOutput()
	log.Printf("boot: start with the Kindle %s: %v %s", verb, err, strings.TrimSpace(string(out)))
	if err != nil {
		return fmt.Errorf("the Kindle’s system folder couldn’t be changed: %s", strings.TrimSpace(string(out)))
	}
	return nil
}

func (k *Kernel) bootRoutes(mux *routeMux) {
	mux.HandleFunc("/api/boot", func(w http.ResponseWriter, r *http.Request) {
		if r.Method == http.MethodPost {
			var in struct{ On *bool }
			if err := readJSON(r, &in); err != nil || in.On == nil {
				writeErr(w, 400, errors.New("on is true or false"))
				return
			}
			if err := k.setBoot(*in.On); err != nil {
				writeErr(w, 500, err)
				return
			}
		}
		writeJSON(w, k.bootState())
	})
}
