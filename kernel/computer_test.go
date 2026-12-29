package main

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync"
	"testing"
	"time"
)

// pcStand is kosbridge as computer.go sees it: awake or not, with this token or another, new or old.
type pcStand struct {
	*httptest.Server
	mu    sync.Mutex
	how   string
	asked int
}

func newPCStand(t *testing.T) *pcStand {
	s := &pcStand{}
	s.Server = httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		s.mu.Lock()
		how := s.how
		if r.URL.Path == "/about" {
			s.asked++
		}
		s.mu.Unlock()
		if r.URL.Path == "/hello" {
			writeJSON(w, map[string]any{"proof": bridgeProof("tok", r.URL.Query().Get("nonce"))})
			return
		}
		switch {
		case how == "asleep":
			c, _, err := w.(http.Hijacker).Hijack()
			if err == nil {
				c.Close()
			}
		case how == "forgot" || r.Header.Get("X-Bridge-Token") != "tok":
			writeErr(w, 401, errNoPC)
		case how == "strange":
			_, _ = w.Write([]byte("<html>a printer</html>"))
		case r.URL.Path == "/about" && how != "old":
			writeJSON(w, map[string]any{"host": "study", "version": "0.3.0", "claude": map[string]bool{"on": true, "there": true}, "folder": "Notes"})
		case r.URL.Path == "/state" && how == "old":
			writeJSON(w, map[string]any{"host": "attic"})
		default:
			http.NotFound(w, r)
		}
	}))
	t.Cleanup(s.Close)
	return s
}

func (s *pcStand) set(how string) { s.mu.Lock(); s.how = how; s.mu.Unlock() }

func pcAsk(t *testing.T, k *Kernel, method, path string) (int, map[string]any) {
	t.Helper()
	mux := newRouteMux()
	k.computerRoutes(mux)
	k.claudeRoutes(mux)
	k.devRoutes(mux)
	w := httptest.NewRecorder()
	mux.ServeHTTP(w, httptest.NewRequest(method, path, nil))
	var d map[string]any
	_ = json.Unmarshal(w.Body.Bytes(), &d)
	return w.Code, d
}

// pcStat: what is known of it, without asking.
func pcStat(t *testing.T, k *Kernel) map[string]any {
	t.Helper()
	_, d := pcAsk(t, k, "GET", "/api/computer")
	return d
}

// TestComputer: what /api/computer says of a computer in every state, and what it keeps.
func TestComputer(t *testing.T) {
	k := newTestKernel(t)
	pc := newPCStand(t)
	if code, d := pcAsk(t, k, "GET", "/api/computer?ask=1"); code != 200 || d["paired"] != false || d["state"] != nil {
		t.Fatal(code, d)
	}
	if code, d := pcAsk(t, k, "POST", "/api/computer/check"); code != 409 || !strings.Contains(d["error"].(string), "Settings › Your computer") {
		t.Error(code, d)
	}
	if code, _ := pcAsk(t, k, "GET", "/api/computer/check"); code != 405 {
		t.Error(code)
	}

	// connected before this version: the old setting and the old token are enough
	_ = k.Secrets.Set(bridgeSecret, "tok")
	k.Settings.Merge(map[string]any{"claude": map[string]any{"bridge": pc.URL}})
	if _, d := pcAsk(t, k, "GET", "/api/computer"); d["paired"] != true || d["state"] != "" || d["address"] != strings.TrimPrefix(pc.URL, "http://") || pc.asked != 0 {
		t.Error("not asked yet:", d, pc.asked)
	}
	is := func(path, state, host string) map[string]any {
		t.Helper()
		method := "GET"
		if strings.HasSuffix(path, "check") {
			method = "POST"
		}
		_, d := pcAsk(t, k, method, path)
		if d["state"] != state || d["host"] != host {
			t.Errorf("%s: %v, want %q of %q", path, d, state, host)
		}
		return d
	}
	d := is("/api/computer?ask=1", "here", "study")
	if d["version"] != "0.3.0" || d["folder"] != "Notes" || d["claude"].(map[string]any)["there"] != true || d["ms"].(float64) < 1 || d["seen"].(float64) < 1 {
		t.Error(d)
	}
	// an answer of a moment ago stands; the check asks all the same
	n := pc.asked
	is("/api/computer?ask=1", "here", "study")
	if pc.asked != n {
		t.Error("asked again at once")
	}
	is("/api/computer/check", "here", "study")
	if pc.asked != n+1 {
		t.Error("the check didn't ask")
	}

	// asleep: what it said and when it last answered are kept, over a restart too
	pc.set("asleep")
	d = is("/api/computer/check", "away", "study")
	if d["seen"].(float64) < 1 || d["ms"].(float64) != 0 || d["folder"] != "Notes" {
		t.Error(d)
	}
	k.pc = pcLine{}
	if d = is("/api/computer", "", "study"); d["seen"].(float64) < 1 {
		t.Error("after a restart:", d)
	}
	is("/api/computer/check", "away", "study")
	// anything else that hears from it says so here
	k.pcSeen()
	is("/api/computer", "here", "study")

	// what answers in its place (a hotel's sign-in page, a printer) isn't it: nobody saw the computer
	is("/api/computer/check", "away", "study")
	seen := pcStat(t, k)["seen"]
	for _, how := range []string{"strange", "forgot"} {
		pc.set(how)
		state := map[string]string{"strange": "away", "forgot": "forgot"}[how]
		time.Sleep(3 * time.Millisecond)
		if code, d := pcAsk(t, k, "GET", "/api/claude/b/state"); code < 400 {
			t.Error(how, code, d)
		}
		_ = k.MdSync.bridge("GET", "/sync/files", nil, &struct{ Folder string }{})
		_ = k.AI.bridgeCall(context.Background(), "GET", "/ai", nil, &struct{ Ready bool }{}, true)
		if d := pcStat(t, k); d["seen"] != seen || d["state"] != state {
			t.Errorf("%s counts as seen: %v, before %v; want %q", how, d, seen, state)
		}
	}
	// its own answer does
	pc.set("old")
	time.Sleep(3 * time.Millisecond)
	if code, d := pcAsk(t, k, "GET", "/api/claude/b/state"); code != 200 || d["host"] != "attic" {
		t.Error(code, d)
	}
	if d := pcStat(t, k); d["seen"] == seen || d["state"] != "here" {
		t.Error("its own answer isn't counted:", d)
	}

	pc.set("forgot")
	is("/api/computer/check", "forgot", "study")
	pc.set("strange")
	is("/api/computer/check", "strange", "study")
	pc.set("old")
	if d = is("/api/computer/check", "here", "attic"); d["claude"] != nil || d["version"] != "" {
		t.Error("an older one says only its name:", d)
	}

	// disconnected: nothing of it stays, and a late answer brings nothing back
	pc.set("")
	if code, _ := pcAsk(t, k, "POST", "/api/claude/unpair"); code != 200 {
		t.Fatal(code)
	}
	k.pcSeen()
	if b, err := k.KV.Get("ai", "pc"); err != nil || string(b) != "null" {
		t.Error("what it said is kept:", string(b), err)
	}
	if _, d := pcAsk(t, k, "GET", "/api/computer?ask=1"); d["paired"] != false || d["host"] != nil {
		t.Error(d)
	}
}

// An answer that comes after another pairing says nothing of the new one.
func TestComputerLateAnswer(t *testing.T) {
	k := newTestKernel(t)
	held, asked := make(chan struct{}), make(chan struct{}, 4)
	ts := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		asked <- struct{}{}
		<-held
		writeJSON(w, map[string]any{"host": "the one before"})
	}))
	defer ts.Close()
	_ = k.Secrets.Set(bridgeSecret, "tok")
	k.Settings.Merge(map[string]any{"claude": map[string]any{"bridge": ts.URL}})
	done := make(chan struct{})
	go func() { k.askPC(t.Context(), true); close(done) }()
	<-asked
	k.pcForget(true)
	close(held)
	<-done
	if st := k.pcStatus(); st["host"] != "" || st["state"] != "here" {
		t.Error(st)
	}
}

// It was told there to forget this Kindle: whoever hears it first, every page knows it, and the
// first real answer after that takes it back. Said of the pairing before, it counts for nothing.
func TestComputerForgotIsKnownToAll(t *testing.T) {
	k := newTestKernel(t)
	pc := newPCStand(t)
	_ = k.Secrets.Set(bridgeSecret, "tok")
	k.Settings.Merge(map[string]any{"claude": map[string]any{"bridge": pc.URL}})
	for name, ask := range map[string]func(){
		"Claude's page":       func() { pcAsk(t, k, "GET", "/api/claude/b/state") },
		"the Markdown folder": func() { _ = k.MdSync.bridge("GET", "/about", nil, &struct{ Host string }{}) },
		"Local AI":            func() { _ = k.AI.bridgeCall(t.Context(), "GET", "/about", nil, &struct{ Host string }{}, true) },
		"Remote testing":      func() { _, _ = k.Lab.request("GET", "/about", nil, &struct{ Host string }{}) },
	} {
		pc.set("")
		if _, d := pcAsk(t, k, "POST", "/api/computer/check"); d["state"] != "here" {
			t.Fatal(name, d)
		}
		pc.set("forgot")
		ask()
		if d := pcStat(t, k); d["state"] != "forgot" || d["paired"] != true {
			t.Errorf("%s heard it, the pages are told %v", name, d)
		}
		pc.set("")
		if name == "Claude's page" { // (that one reads the state)
			pc.set("old")
		}
		ask()
		if d := pcStat(t, k); d["state"] != "here" {
			t.Errorf("%s: it knows the Kindle again, the pages are told %v", name, d)
		}
	}
	if err := k.pcRefused("the token before"); err != errPCForgot {
		t.Error(err)
	}
	if d := pcStat(t, k); d["state"] != "here" {
		t.Error("said of the pairing before:", d)
	}
}

// Whoever asked first went away (the page was closed) before the answer came: the one who
// waited for that answer asks for themself, and isn't told what was known before.
func TestComputerWhoWaitsIsAnswered(t *testing.T) {
	k := newTestKernel(t)
	asked, n := make(chan struct{}, 4), 0
	var mu sync.Mutex
	ts := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		mu.Lock()
		n++
		first := n == 1
		mu.Unlock()
		asked <- struct{}{}
		if first {
			<-r.Context().Done()
			return
		}
		writeJSON(w, map[string]any{"host": "study"})
	}))
	defer ts.Close()
	_ = k.Secrets.Set(bridgeSecret, "tok")
	k.Settings.Merge(map[string]any{"claude": map[string]any{"bridge": ts.URL}})
	ctx, leave := context.WithCancel(t.Context())
	go k.askPC(ctx, true)
	<-asked
	done := make(chan struct{})
	go func() { k.askPC(t.Context(), false); close(done) }()
	time.Sleep(50 * time.Millisecond)
	leave()
	select {
	case <-done:
	case <-time.After(10 * time.Second):
		t.Fatal("it waits for good")
	}
	if st := k.pcStatus(); st["state"] != "here" || st["host"] != "study" {
		t.Error(st)
	}
}

// TestComputerFoundAgain: its address changed; the check looks for it, and says so.
func TestComputerFoundAgain(t *testing.T) {
	k := newTestKernel(t)
	pc := newPCStand(t)
	_ = k.Secrets.Set(bridgeSecret, "tok")
	k.Settings.Merge(map[string]any{"claude": map[string]any{"bridge": "http://127.0.0.1:1"}})
	was := bridgeCandidates
	defer func() { bridgeCandidates = was }()
	bridgeCandidates = func(oldHost, port string) []string { return []string{pc.URL} }
	k.findInSim = true
	code, d := pcAsk(t, k, "POST", "/api/computer/check")
	if code != 200 || d["state"] != "here" || d["moved"] != true || d["host"] != "study" || k.bridgeURL() != pc.URL {
		t.Fatal(code, d, k.bridgeURL())
	}
	// nowhere: it is away, and the address stays what it was
	pc.set("asleep")
	bridgeCandidates = func(oldHost, port string) []string { return nil }
	if _, d := pcAsk(t, k, "POST", "/api/computer/check"); d["state"] != "away" || d["moved"] != nil || k.bridgeURL() != pc.URL {
		t.Error(d, k.bridgeURL())
	}
}

// Whoever uses only Live reload has its computer looked for too when it doesn't answer.
func TestComputerQuietCounts(t *testing.T) {
	k := newTestKernel(t)
	_ = k.Secrets.Set(bridgeSecret, "tok")
	k.Settings.Merge(map[string]any{"claude": map[string]any{"bridge": "http://127.0.0.1:1"}})
	if code, d := pcAsk(t, k, "POST", "/api/dev/pull"); code != 502 {
		t.Error(code, d)
	}
	k.finder.mu.Lock()
	n := k.finder.fails
	k.finder.mu.Unlock()
	if n == 0 {
		t.Error("the failure wasn't counted")
	}
}

// The Kids profile connects, disconnects and looks for nothing; what is known may be read.
func TestComputerKids(t *testing.T) {
	for _, p := range []string{"/api/claude/pair", "/api/claude/unpair", "/api/claude/find", "/api/computer/check"} {
		if !kidsBlocked(httptest.NewRequest("POST", p, nil)) {
			t.Error(p, "is open to the Kids profile")
		}
	}
}

// "Last seen" is written down now and then, not with every answer.
func TestComputerSeenIsWrittenSeldom(t *testing.T) {
	k := newTestKernel(t)
	_ = k.Secrets.Set(bridgeSecret, "tok")
	k.Settings.Merge(map[string]any{"claude": map[string]any{"bridge": "http://127.0.0.1:1"}})
	k.pcForget(true)
	first := k.pc.saved
	time.Sleep(3 * time.Millisecond)
	for i := 0; i < 100; i++ {
		k.pcSeen()
	}
	if k.pc.saved != first || k.pc.kept.Seen <= first {
		t.Error("written with every answer", first, k.pc.saved, k.pc.kept.Seen)
	}
	k.pcGone()
	if k.pc.saved != k.pc.kept.Seen {
		t.Error("it went away, and when it last answered isn't written")
	}
}
