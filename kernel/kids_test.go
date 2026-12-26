package main

import (
	"bytes"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"
)

func kidsCall(t *testing.T, h http.Handler, tok, method, path, body string) (int, map[string]any) {
	t.Helper()
	req := httptest.NewRequest(method, path, bytes.NewBufferString(body))
	req.Header.Set("X-KOS-Token", tok)
	rec := httptest.NewRecorder()
	h.ServeHTTP(rec, req)
	out := map[string]any{}
	_ = json.Unmarshal(rec.Body.Bytes(), &out)
	return rec.Code, out
}

func TestKidsProfile(t *testing.T) {
	k := newTestKernel(t)
	h := k.Routes()
	tok := k.Token

	// a PIN is needed before the profile can start
	if c, _ := kidsCall(t, h, tok, "POST", "/api/kids/start", `{"apps":["notes"]}`); c != 400 {
		t.Fatalf("start without a PIN: %d, want 400", c)
	}
	for _, bad := range []string{`{"pin":"12"}`, `{"pin":"12345678901"}`, `{"pin":"12a4"}`} {
		if c, _ := kidsCall(t, h, tok, "POST", "/api/kids/pin", bad); c != 400 {
			t.Fatalf("pin %s: %d, want 400", bad, c)
		}
	}
	// the PIN is stored salted and hashed, never as itself (eight digits: a
	// hash holds any four of them by chance once in seven hundred runs)
	if s := hashPin("salt", "24682468"); strings.Contains(s, "24682468") || s == hashPin("other", "24682468") {
		t.Fatalf("the hash gives the PIN away: %q", s)
	}
	if c, _ := kidsCall(t, h, tok, "POST", "/api/kids/pin", `{"pin":"2468"}`); c != 200 {
		t.Fatalf("set pin: %d", c)
	}
	s, _ := k.Secrets.Get(kidsPinSecret).(string)
	if salt, hash, ok := strings.Cut(s, "$"); !ok || len(hash) != 64 || hash != hashPin(salt, "2468") {
		t.Fatalf("stored PIN looks wrong: %q", s)
	}
	// store and settings can't be allowed; the list needs one app
	if c, _ := kidsCall(t, h, tok, "POST", "/api/kids/start", `{"apps":["store","settings","selftest","today"]}`); c != 400 {
		t.Fatalf("start with only store/settings/selftest/today: %d, want 400", c)
	}
	c, out := kidsCall(t, h, tok, "POST", "/api/kids/start", `{"apps":["notes","sketch","notes","store","today"]}`)
	if c != 200 {
		t.Fatalf("start: %d %v", c, out)
	}
	if got := k.kidsApps(); len(got) != 2 || got[0] != "notes" || got[1] != "sketch" {
		t.Fatalf("apps = %v, want [notes sketch]", got)
	}
	if !k.kidsOn() {
		t.Fatal("profile should be on")
	}
	// a profile saved with Today in it (before Today was left out) loses it
	k.Settings.Merge(map[string]any{"kids": map[string]any{"apps": []any{"today", "notes"}}})
	if got := k.kidsApps(); len(got) != 1 || got[0] != "notes" {
		t.Fatalf("saved apps with today = %v, want [notes]", got)
	}
	k.Settings.Merge(map[string]any{"kids": map[string]any{"apps": []any{"notes", "sketch"}}})

	// while on: the ways out and around are refused
	for _, p := range []struct{ path, body string }{
		{"/api/store/install", `{"id":"x"}`},
		{"/api/store/uninstall", `{"id":"x"}`},
		{"/api/fs/erase", `{"path":".trash"}`},
		{"/api/settings/reset", `{}`},
		{"/api/backups/restore", `{}`},
		{"/api/secrets/gemini", `{"value":"x"}`},
		{"/api/selftest/start", `{}`},
		{"/api/kids/pin", `{"pin":"0000"}`},
		{"/api/system/home", `{}`},
		{"/api/settings", `{"kids":{"on":false}}`},
	} {
		if c, _ := kidsCall(t, h, tok, "POST", p.path, p.body); c != 403 {
			t.Fatalf("%s while on: %d, want 403", p.path, c)
		}
	}
	// other settings still work (the theme, the text size)
	if c, _ := kidsCall(t, h, tok, "POST", "/api/settings", `{"theme":"ink"}`); c != 200 {
		t.Fatalf("theme while on: %d", c)
	}
	// reading the state never shows the PIN
	_, st := kidsCall(t, h, tok, "GET", "/api/kids", "")
	if st["on"] != true || st["hasPin"] != true {
		t.Fatalf("state = %v", st)
	}
	if b, _ := json.Marshal(st); strings.Contains(string(b), "2468") {
		t.Fatal("state leaks the PIN")
	}

	// wrong PINs: four free tries, then a wait that doubles
	now := time.Date(2026, 12, 15, 10, 0, 0, 0, time.UTC)
	k.kids.now = func() time.Time { return now }
	for i := 1; i <= 4; i++ {
		c, out := kidsCall(t, h, tok, "POST", "/api/kids/leave", `{"pin":"1111"}`)
		if c != 403 || out["wait"].(float64) != 0 {
			t.Fatalf("miss %d: %d %v", i, c, out)
		}
	}
	c, out = kidsCall(t, h, tok, "POST", "/api/kids/leave", `{"pin":"1111"}`)
	if c != 403 || out["wait"].(float64) != 30 {
		t.Fatalf("5th miss: %d %v, want wait 30", c, out)
	}
	// even the right PIN waits
	if c, out := kidsCall(t, h, tok, "POST", "/api/kids/leave", `{"pin":"2468"}`); c != 429 || out["wait"].(float64) != 30 {
		t.Fatalf("during the wait: %d %v", c, out)
	}
	now = now.Add(31 * time.Second)
	if c, out := kidsCall(t, h, tok, "POST", "/api/kids/leave", `{"pin":"9999"}`); c != 403 || out["wait"].(float64) != 60 {
		t.Fatalf("6th miss: %d %v, want wait 60", c, out)
	}
	now = now.Add(61 * time.Second)
	if c, _ := kidsCall(t, h, tok, "POST", "/api/kids/leave", `{"pin":"2468"}`); c != 200 {
		t.Fatalf("right PIN: %d", c)
	}
	if k.kidsOn() {
		t.Fatal("profile should be off")
	}
	if k.kids.wait() != 0 || k.kids.fails != 0 {
		t.Fatal("the counter should reset after the right PIN")
	}
	// the allowed list stays for next time, and the store works again
	if got := k.kidsApps(); len(got) != 2 {
		t.Fatalf("apps after leaving = %v", got)
	}
	if c, _ := kidsCall(t, h, tok, "POST", "/api/settings/reset", `{}`); c == 403 {
		t.Fatal("reset still blocked after leaving")
	}
}

func TestKidsWaitCaps(t *testing.T) {
	g := &kidsGate{now: func() time.Time { return time.Unix(0, 0) }}
	var d time.Duration
	for i := 0; i < 30; i++ {
		d = g.miss()
	}
	if d != kidsMaxWait {
		t.Fatalf("wait after 30 misses = %v, want %v", d, kidsMaxWait)
	}
}

// A restore can bring "kids on" without the PIN (secrets aren't backed up):
// leaving then needs no PIN instead of locking the Kindle for good.
func TestKidsLeaveWithoutStoredPin(t *testing.T) {
	k := newTestKernel(t)
	_ = k.Settings.Set("kids", map[string]any{"on": true, "apps": []any{"notes"}})
	c, _ := kidsCall(t, k.Routes(), k.Token, "POST", "/api/kids/leave", `{"pin":""}`)
	if c != 200 || k.kidsOn() {
		t.Fatalf("leave without a stored PIN: %d, on=%v", c, k.kidsOn())
	}
}
