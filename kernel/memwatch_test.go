package main

import (
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"
)

func TestMemDue(t *testing.T) {
	m := time.Minute
	for _, c := range []struct {
		name        string
		mb          int
		quiet       bool
		asked, must time.Duration
		want        string
	}{
		{"an ordinary page", 90, true, 0, 0, ""},
		{"large, in use", memSoft, false, 0, 0, ""},
		{"large, nobody there", memSoft, true, 0, 0, "ask"},
		{"asked just now", memSoft, true, m, 0, ""},
		{"asked long ago (something was written)", memSoft, true, memAgain + m, 0, "ask"},
		{"nearly full, in use", memFull, false, 0, 0, "must"},
		{"nearly full, asked politely before", memFull, true, m, 0, "must"},
		{"told a moment ago", memFull, false, m, m, ""},
		{"told and no answer", memFull, false, memPatience + m, memPatience + m, "end"},
	} {
		if got := memDue(c.mb, c.quiet, c.asked, c.must); got != c.want {
			t.Errorf("%s: %q, want %q", c.name, got, c.want)
		}
	}
}

// A page that grows under the cover: asked, answered, ended, and the app that
// was in front is opened again, once.
func TestMemWatch(t *testing.T) {
	k := newTestKernel(t)
	mb, front := 90, true
	oldMB, oldFront, oldGo := pageMB, memFront, memGo
	defer func() { pageMB, memFront, memGo = oldMB, oldFront, oldGo }()
	pageMB, memFront, memGo = func() int { return mb }, func() bool { return front }, 0
	events := func(typ string) (n int, last Event) {
		k.Events.mu.Lock()
		defer k.Events.mu.Unlock()
		for _, e := range k.Events.recent {
			if e.Type == typ {
				n, last = n+1, e
			}
		}
		return
	}
	post := func(body string) int {
		w := httptest.NewRecorder()
		r := httptest.NewRequest(http.MethodPost, "/api/system/fresh", strings.NewReader(body))
		k.Sim = false // (the guard is the Kindle's)
		mux := newRouteMux()
		k.memRoutes(mux)
		mux.ServeMux.ServeHTTP(w, r)
		k.Sim = true
		return w.Code
	}
	now := wall()
	k.Power.Touch()
	if got := k.memLook(now); got != "" {
		t.Fatalf("90 MB: %q", got)
	}
	if c := post(`{"app":"wall"}`); c != 409 {
		t.Errorf("a page that nobody asked: %d, want 409", c)
	}
	mb = 230
	if got := k.memLook(now); got != "" {
		t.Errorf("in use: %q", got)
	}
	front = false
	k.Lock.react("lock")
	if got := k.memLook(now); got != "" {
		t.Errorf("another app in front: %q", got)
	}
	front = true
	if got := k.memLook(now); got != "ask" {
		t.Fatalf("locked, 230 MB: %q", got)
	}
	if n, e := events("fresh"); n != 1 || e.Data.(map[string]any)["must"] != false {
		t.Errorf("the page was asked %d times: %v", n, e.Data)
	}
	if got := k.memLook(now.Add(time.Minute)); got != "" {
		t.Errorf("a minute later: %q", got)
	}
	for body, want := range map[string]int{`{"app":"../x"}`: 400, `nonsense`: 400} {
		if c := post(body); c != want {
			t.Errorf("%s: %d, want %d", body, c, want)
		}
	}
	if c := post(`{"app":"wall"}`); c != 200 {
		t.Fatalf("the page's yes: %d", c)
	}
	if a := k.mem.again(wall()); a != "wall" {
		t.Errorf("the new page opens %q, want the Wall", a)
	}
	if a := k.mem.again(wall()); a != "" {
		t.Errorf("the page after that opens %q", a)
	}
	// the page hangs: told, and ended when it doesn't answer
	mb = 320
	k.Lock.react("unlock")
	k.Power.Touch()
	now = wall().Add(time.Hour)
	if got := k.memLook(now); got != "must" {
		t.Fatalf("320 MB: %q", got)
	}
	if got := k.memLook(now.Add(memPatience / 2)); got != "" {
		t.Errorf("still waiting: %q", got)
	}
	if got := k.memLook(now.Add(memPatience + time.Minute)); got != "end" {
		t.Errorf("no answer: %q", got)
	}
}
