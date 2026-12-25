package main

// App lock: apps that ask for a PIN before they open (Journal, Notes…).
//
// The list is the "appLock" setting ({apps}); the PIN is a salted SHA-256 in
// the secrets store, like the Kids profile's, never sent back. The list only
// changes through /api/applock/* with the PIN, never through /api/settings
// (a settings reset keeps it), so an unlocked Kindle can't just switch it off.
//
// What a locked app holds stays out of sight elsewhere too: the lock screen
// leaves out its tasks, events, habits or highlights, and Notifications says
// only that something is due (lockedApp).
//
// Wrong PINs wait like the Kids profile's: five free, then 30 s doubling up
// to 15 minutes.

import (
	"crypto/rand"
	"crypto/subtle"
	"encoding/hex"
	"errors"
	"net/http"
	"os"
	"path/filepath"
	"strings"
	"time"
)

const appLockPinSecret = "appLockPin"

// appLockNever can't be locked: the Self-test drives the whole OS (it would
// stop at the PIN), and Welcome runs before there is one.
var appLockNever = map[string]bool{"selftest": true, "welcome": true}

func (k *Kernel) appLockHasPin() bool {
	s, _ := k.Secrets.Get(appLockPinSecret).(string)
	return strings.Contains(s, "$")
}

func (k *Kernel) appLockPinOK(pin string) bool {
	s, _ := k.Secrets.Get(appLockPinSecret).(string)
	i := strings.IndexByte(s, '$')
	if i < 0 {
		return false
	}
	return subtle.ConstantTimeCompare([]byte(hashPin(s[:i], pin)), []byte(s[i+1:])) == 1
}

func (k *Kernel) setAppLockPin(pin string) error {
	b := make([]byte, 16)
	if _, err := rand.Read(b); err != nil {
		return err
	}
	salt := hex.EncodeToString(b)
	return k.Secrets.Set(appLockPinSecret, salt+"$"+hashPin(salt, pin))
}

// appLockApps: the locked apps (none without a PIN: nothing could open them).
func (k *Kernel) appLockApps() []string {
	out := []string{}
	if !k.appLockHasPin() {
		return out
	}
	if l, ok := k.Settings.Path("appLock.apps").([]any); ok {
		seen := map[string]bool{}
		for _, v := range l {
			if s, ok := v.(string); ok && validID(s) && !appLockNever[s] && !seen[s] {
				seen[s] = true
				out = append(out, s)
			}
		}
	}
	return out
}

// lockedApp: is this app's data to stay out of sight?
func (k *Kernel) lockedApp(app string) bool {
	for _, a := range k.appLockApps() {
		if a == app {
			return true
		}
	}
	return false
}

func (k *Kernel) setAppLock(apps []string) error {
	l := make([]any, 0, len(apps))
	for _, a := range apps {
		l = append(l, a)
	}
	v := map[string]any{"apps": l}
	if err := k.Settings.Set("appLock", v); err != nil {
		return err
	}
	k.Events.Publish("settings", map[string]any{"appLock": v})
	k.Notify.Poke()
	return nil
}

// forgotPinFiles is the way out of a forgotten PIN: an empty file of this name
// in the kindleos folder, put there from a computer. The next time a PIN is
// asked for, App lock's and the Kids profile's are gone, and the file with them.
// (Windows hides ".txt": typed whole, the name ends in it twice.)
var forgotPinFiles = []string{"forgot-pin.txt", "forgot-pin.txt.txt", "forgot-pin"}

func (k *Kernel) pinForgotten() bool {
	there := false
	for _, n := range forgotPinFiles {
		p := filepath.Join(k.Root, n)
		if fi, err := os.Stat(p); err != nil || !fi.Mode().IsRegular() {
			continue
		}
		if err := os.Remove(p); err != nil {
			return false // it would open every lock for good
		}
		there = true
	}
	if !there {
		return false
	}
	_ = k.Secrets.Set(appLockPinSecret, nil)
	_ = k.Secrets.Set(kidsPinSecret, nil)
	_ = k.setAppLock(nil)
	k.appLock.reset()
	k.kids.reset()
	return true
}

// pinGate answers 429 while waiting and 403 for a wrong PIN; true when it's right.
func (k *Kernel) appLockGate(w http.ResponseWriter, pin string) bool {
	if d := k.appLock.wait(); d > 0 {
		writeJSONStatus(w, 429, map[string]any{"error": "too many wrong PINs", "wait": int((d + time.Second - 1) / time.Second)})
		return false
	}
	if !k.appLockPinOK(pin) {
		d := k.appLock.miss()
		writeJSONStatus(w, 403, map[string]any{"error": "wrong PIN", "wait": int((d + time.Second - 1) / time.Second)})
		return false
	}
	k.appLock.reset()
	return true
}

func (k *Kernel) appLockRoutes(mux *routeMux) {
	mux.HandleFunc("/api/applock", func(w http.ResponseWriter, r *http.Request) {
		writeJSON(w, map[string]any{
			"apps": k.appLockApps(), "hasPin": k.appLockHasPin(),
			"wait": int(k.appLock.wait().Round(time.Second) / time.Second),
		})
	})
	// Sets the PIN; changing it needs the old one.
	mux.HandleFunc("/api/applock/pin", func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodPost {
			writeErr(w, 405, errors.New("POST only"))
			return
		}
		var in struct{ Pin, Old string }
		if err := readJSON(r, &in); err != nil || !validPin(in.Pin) {
			writeErr(w, 400, errors.New("the PIN is 4 to 8 digits"))
			return
		}
		if k.appLockHasPin() && !k.appLockGate(w, in.Old) {
			return
		}
		if err := k.setAppLockPin(in.Pin); err != nil {
			writeErr(w, 500, err)
			return
		}
		k.appLock.reset()
		writeJSON(w, map[string]bool{"ok": true})
	})
	// Checks the PIN (opening a locked app, or Settings › App lock).
	mux.HandleFunc("/api/applock/check", func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodPost {
			writeErr(w, 405, errors.New("POST only"))
			return
		}
		var in struct{ Pin string }
		_ = readJSON(r, &in)
		if k.pinForgotten() {
			writeJSON(w, map[string]bool{"ok": true, "forgotten": true})
			return
		}
		if !k.appLockHasPin() {
			writeJSON(w, map[string]bool{"ok": true})
			return
		}
		if k.appLockGate(w, in.Pin) {
			writeJSON(w, map[string]bool{"ok": true})
		}
	})
	// Sets the locked apps, with the PIN.
	mux.HandleFunc("/api/applock/apps", func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodPost {
			writeErr(w, 405, errors.New("POST only"))
			return
		}
		var in struct {
			Pin  string
			Apps []string
		}
		if err := readJSON(r, &in); err != nil {
			writeErr(w, 400, err)
			return
		}
		if !k.appLockHasPin() {
			writeErr(w, 400, errors.New("set a PIN first"))
			return
		}
		if !k.appLockGate(w, in.Pin) {
			return
		}
		apps := []string{}
		seen := map[string]bool{}
		for _, a := range in.Apps {
			if validID(a) && !seen[a] && !appLockNever[a] {
				seen[a] = true
				apps = append(apps, a)
			}
		}
		if err := k.setAppLock(apps); err != nil {
			writeErr(w, 500, err)
			return
		}
		writeJSON(w, map[string]any{"apps": apps})
	})
	// Turns App lock off: forgets the PIN and the list.
	mux.HandleFunc("/api/applock/off", func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodPost {
			writeErr(w, 405, errors.New("POST only"))
			return
		}
		var in struct{ Pin string }
		_ = readJSON(r, &in)
		if k.appLockHasPin() && !k.appLockGate(w, in.Pin) {
			return
		}
		if err := k.Secrets.Set(appLockPinSecret, nil); err != nil {
			writeErr(w, 500, err)
			return
		}
		if err := k.setAppLock(nil); err != nil {
			writeErr(w, 500, err)
			return
		}
		k.appLock.reset()
		writeJSON(w, map[string]bool{"ok": true})
	})
}
