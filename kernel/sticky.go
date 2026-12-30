package main

import (
	"net/http"
	"strings"
	"time"
)

// Sticky mode keeps KindleOS in front: when the stock Home screen becomes
// the active app (after closing a book, or a stray Home tap), KindleOS is
// relaunched. "Exit to Kindle" pauses it until KindleOS is opened again.
//
// EXPERIMENTAL: it reads appmgrd's activeApp property. If your firmware
// doesn't expose it, sticky mode simply does nothing.

const AppID = "com.andrythebeast.kindleos"

func (k *Kernel) runSticky() {
	if k.Sim {
		return
	}
	for {
		time.Sleep(2 * time.Second)
		if !k.stickyArmed() {
			continue
		}
		if k.stickyWants(lipcGetStr("com.lab126.appmgrd", "activeApp")) {
			openKindleOS()
			time.Sleep(4 * time.Second)
		}
	}
}

// stickyArmed: Stay on top is on, the user didn't leave on purpose, and the
// Kindle isn't locked.
func (k *Kernel) stickyArmed() bool {
	return !k.stickyPaused.Load() && k.Settings.Bool("sticky", false) && !k.Lock.isLocked() && !k.KO.Open()
}

// stickyWants says whether KindleOS should come back over this stock app:
// only over the Kindle's own Home, never over a book or the store.
func (k *Kernel) stickyWants(active string) bool {
	return stockHome(active)
}

// activeApp is the app in front, as the Kindle's app manager calls it.
func activeApp() string { return strings.TrimSpace(lipcGetStr("com.lab126.appmgrd", "activeApp")) }

func (k *Kernel) inFront() bool { return activeApp() == AppID }

func openKindleOS() { _, _ = run("lipc-set-prop", "com.lab126.appmgrd", "start", "app://"+AppID) }

func (k *Kernel) stickyRoutes(mux *routeMux) {
	// The shell calls this on start-up, so opening KindleOS re-arms sticky mode.
	mux.HandleFunc("/api/system/hello", func(w http.ResponseWriter, r *http.Request) {
		var in struct{ Stamp string } // which copy of the shell this is (reload.go)
		_ = readJSON(r, &in)
		k.reload.said(in.Stamp)
		k.stickyPaused.Store(false)
		k.Stock.Back()
		k.boot.hello()
		k.selftestOnHello()
		k.Lock.hello()
		k.popupsHello()
		k.Finger.hello()
		writeJSON(w, map[string]any{"ok": true, "version": Version, "sim": k.Sim, "open": k.mem.again(wall())})
	})
	// Leave to the stock Kindle UI without being pulled back.
	mux.HandleFunc("/api/system/home", func(w http.ResponseWriter, r *http.Request) {
		k.stickyPaused.Store(true)
		// with Free memory its Home has to start first (stock.go): the shell
		// shows that, and "stockReady" says when it's done
		starting, _ := k.Stock.Leave("back to the Kindle", func() error {
			if !k.Sim {
				go func() { _, _ = run("lipc-set-prop", "com.lab126.appmgrd", "start", "app://com.lab126.booklet.home") }()
			}
			return nil
		})
		writeJSON(w, map[string]bool{"ok": true, "starting": starting})
	})
}
