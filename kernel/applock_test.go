package main

import (
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"
)

func TestAppLock(t *testing.T) {
	k := newTestKernel(t)
	h := k.Routes()
	tok := k.Token
	call := func(method, path, body string) (int, map[string]any) {
		t.Helper()
		return kidsCall(t, h, tok, method, path, body)
	}

	// no PIN: nothing is locked and the list can't be set
	if c, out := call("GET", "/api/applock", ""); c != 200 || out["hasPin"] != false || len(out["apps"].([]any)) != 0 {
		t.Fatalf("fresh: %d %v", c, out)
	}
	if c, _ := call("POST", "/api/applock/apps", `{"pin":"1234","apps":["journal"]}`); c != 400 {
		t.Fatalf("apps without a PIN: %d, want 400", c)
	}
	if c, _ := call("POST", "/api/applock/pin", `{"pin":"12"}`); c != 400 {
		t.Fatalf("short PIN: %d, want 400", c)
	}
	if c, _ := call("POST", "/api/applock/pin", `{"pin":"1357"}`); c != 200 {
		t.Fatalf("set PIN: %d", c)
	}
	s, _ := k.Secrets.Get(appLockPinSecret).(string) // (salt and hash, never the PIN itself)
	if salt, hash, ok := strings.Cut(s, "$"); !ok || len(hash) != 64 || hash != hashPin(salt, "1357") {
		t.Fatalf("stored PIN looks wrong: %q", s)
	}
	// the list: wrong PIN refused; selftest and welcome left out; no doubles
	if c, _ := call("POST", "/api/applock/apps", `{"pin":"0000","apps":["journal"]}`); c != 403 {
		t.Fatalf("apps with a wrong PIN: %d, want 403", c)
	}
	c, out := call("POST", "/api/applock/apps", `{"pin":"1357","apps":["journal","selftest","welcome","journal","notes","../x"]}`)
	if c != 200 {
		t.Fatalf("apps: %d %v", c, out)
	}
	if got := k.appLockApps(); strings.Join(got, ",") != "journal,notes" {
		t.Fatalf("apps = %v", got)
	}
	if !k.lockedApp("notes") || k.lockedApp("todo") {
		t.Fatal("lockedApp is wrong")
	}
	// settings can't change it (the key is dropped from a patch), and a reset keeps it
	if c, _ := call("POST", "/api/settings", `{"appLock":{"apps":[]},"owner":"Ada"}`); c != 200 || len(k.appLockApps()) != 2 || k.Settings.String("owner") != "Ada" {
		t.Fatalf("settings change: %d, apps %v", c, k.appLockApps())
	}
	if c, _ := call("POST", "/api/settings/reset", `{}`); c != 200 {
		t.Fatalf("reset: %d", c)
	}
	if got := k.appLockApps(); len(got) != 2 {
		t.Fatalf("after a reset: %v", got)
	}
	// check
	if c, _ := call("POST", "/api/applock/check", `{"pin":"1357"}`); c != 200 {
		t.Fatalf("check: %d", c)
	}
	// changing the PIN needs the old one
	if c, _ := call("POST", "/api/applock/pin", `{"pin":"2468","old":"1111"}`); c != 403 {
		t.Fatalf("new PIN, wrong old: %d, want 403", c)
	}
	if c, _ := call("POST", "/api/applock/pin", `{"pin":"2468","old":"1357"}`); c != 200 {
		t.Fatalf("new PIN: %d", c)
	}
	if !k.appLockPinOK("2468") || k.appLockPinOK("1357") {
		t.Fatal("the PIN didn't change")
	}
	// five wrong tries, then a wait (even for the right one)
	for i := 0; i < 5; i++ {
		c, _ := call("POST", "/api/applock/check", `{"pin":"9999"}`)
		if c != 403 {
			t.Fatalf("miss %d: %d", i, c)
		}
	}
	if c, out := call("POST", "/api/applock/check", `{"pin":"2468"}`); c != 429 || out["wait"].(float64) < 1 {
		t.Fatalf("after five misses: %d %v, want 429", c, out)
	}
	k.appLock.reset()
	// the Kids profile can't touch it
	k.Settings.Set("kids", map[string]any{"on": true, "apps": []any{"notes"}})
	for _, p := range []string{"/api/applock/pin", "/api/applock/apps", "/api/applock/off"} {
		if c, _ := call("POST", p, `{"pin":"2468","old":"2468","apps":[]}`); c != 403 {
			t.Fatalf("%s in the Kids profile: %d, want 403", p, c)
		}
	}
	k.Settings.Set("kids", nil)
	// off: forgets the PIN and the list
	if c, _ := call("POST", "/api/applock/off", `{"pin":"1"}`); c != 403 {
		t.Fatalf("off with a wrong PIN: %d", c)
	}
	if c, _ := call("POST", "/api/applock/off", `{"pin":"2468"}`); c != 200 {
		t.Fatalf("off: %d", c)
	}
	if k.appLockHasPin() || len(k.appLockApps()) != 0 {
		t.Fatal("off left something")
	}
	// a list with no PIN (restored from a backup) locks nothing
	k.Settings.Set("appLock", map[string]any{"apps": []any{"journal"}})
	if k.lockedApp("journal") {
		t.Fatal("a list without a PIN must lock nothing")
	}
}

// A locked app's notices say only that something is there; the lock screen
// leaves its data out.
func TestAppLockHidesData(t *testing.T) {
	k, _ := notifyAt(t, time.Date(2026, 12, 16, 9, 0, 0, 0, time.Local))
	putKV(t, k, "todo", "items", []map[string]any{{"id": "t1", "text": "Secret gift", "due": "2026-12-16"}})
	items, _, _ := k.Notify.List()
	if len(items) != 1 || items[0].Title != "Secret gift" {
		t.Fatalf("unlocked: %+v", items)
	}
	if err := k.setAppLockPin("1357"); err != nil {
		t.Fatal(err)
	}
	_ = k.setAppLock([]string{"todo", "calendar"})
	items, _, _ = k.Notify.List()
	if len(items) != 1 || items[0].Title != "A task is due" || strings.Contains(items[0].Body, "Secret") {
		t.Fatalf("locked: %+v", items)
	}
	putKV(t, k, "calendar", "events", []map[string]any{{"id": "e1", "title": "Secret date", "date": "2026-12-16", "time": "10:00"}})
	if evs := k.shownEvents(); len(evs) != 0 {
		t.Fatalf("lock screen events while Calendar is locked: %v", evs)
	}
	if len(k.calendarEvents()) != 1 {
		t.Fatal("Notifications still need the events")
	}
}

// The way out of a forgotten PIN: a file in the kindleos folder, once.
func TestForgottenPin(t *testing.T) {
	for _, name := range forgotPinFiles {
		k := newTestKernel(t)
		h, tok := k.Routes(), k.Token
		if err := k.setAppLockPin("1357"); err != nil {
			t.Fatal(err)
		}
		_ = k.setAppLock([]string{"journal"})
		if err := k.setKidsPin("2468"); err != nil {
			t.Fatal(err)
		}
		for i := 0; i < 6; i++ { // the pad rests: the file helps all the same
			kidsCall(t, h, tok, "POST", "/api/applock/check", `{"pin":"0000"}`)
		}
		p := filepath.Join(k.Root, name)
		if err := os.WriteFile(p, nil, 0o644); err != nil {
			t.Fatal(err)
		}
		c, out := kidsCall(t, h, tok, "POST", "/api/applock/check", `{"pin":"0000"}`)
		if c != 200 || out["forgotten"] != true {
			t.Fatalf("%s: %d %v", name, c, out)
		}
		if _, err := os.Stat(p); err == nil {
			t.Fatalf("%s stays: it would open every lock for good", name)
		}
		if k.appLockHasPin() || k.kidsHasPin() || len(k.appLockApps()) != 0 {
			t.Fatal("a PIN or the list is still there")
		}
		// a new PIN holds
		if c, _ := kidsCall(t, h, tok, "POST", "/api/applock/pin", `{"pin":"9753"}`); c != 200 {
			t.Fatalf("a new PIN: %d", c)
		}
		if c, _ := kidsCall(t, h, tok, "POST", "/api/applock/check", `{"pin":"0000"}`); c != 403 {
			t.Fatalf("a wrong PIN after it: %d, want 403", c)
		}
	}
	// a folder of that name is left alone
	k := newTestKernel(t)
	_ = os.MkdirAll(filepath.Join(k.Root, "forgot-pin.txt"), 0o755)
	if k.pinForgotten() {
		t.Fatal("a folder opened the lock")
	}
}
