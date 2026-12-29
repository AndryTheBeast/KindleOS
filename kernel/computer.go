package main

// The owner's computer, as one thing (item 82, the owner's point 8): kosbridge
// there brings Claude, the local AI, the Markdown folder and Remote testing,
// and Settings › Your computer is where it is connected, tried and taken off.
// The pages' shared part is ui/js/pc.js (KOS.computer).
//
//	GET  /api/computer          what is known, without asking it
//	GET  /api/computer?ask=1    asked now, unless it answered a moment ago (≤ 3 s)
//	POST /api/computer/check    asked now; if nothing answers, looked for at
//	                            another address (bridgefind.go), and asked there
//
// state: "" (not asked), "here", "away" (nothing answers: asleep, off,
// elsewhere), "forgot" (it no longer knows this Kindle's token), "strange"
// (something answers there that isn't kosbridge). What it last said of itself
// and when it last answered is kept, so that the pages know it while it sleeps.
//
// The pairing itself keeps its old names (claude.bridge, /api/claude/…,
// claudebridge.go): a Kindle that is connected stays connected.

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"reflect"
	"strings"
	"sync"
	"time"
)

var (
	errNoPC     = errors.New("No computer is connected yet: Settings › Your computer")
	errPCForgot = errors.New("Your computer no longer knows this Kindle: connect it again in Settings › Your computer")
)

const (
	pcAskFor  = 3 * time.Second
	pcFresh   = 20 * time.Second // so long an answer stands for "it is there"
	pcKeepFor = 10 * time.Minute // "last seen" is written down at most this often while it answers
)

// pcSays is what kosbridge says of itself (its GET /about).
type pcSays struct {
	Host    string `json:"host,omitempty"`
	Version string `json:"version,omitempty"`
	Claude  *struct {
		On    bool `json:"on"`    // offered to the Kindle
		There bool `json:"there"` // Claude Code is on the computer
	} `json:"claude,omitempty"`
	Folder string `json:"folder"` // the Markdown folder's name, "" when none is chosen
}

// pcKept lies in the key-value store ("ai", "pc"), beside what the local AI last said.
type pcKept struct {
	pcSays
	Seen  int64 `json:"seen,omitempty"`  // when it last answered
	Since int64 `json:"since,omitempty"` // connected since
}

type pcLine struct {
	mu     sync.Mutex
	loaded bool
	kept   pcKept
	saved  int64 // the "seen" that is written down
	state  string
	ms     int64
	at     time.Time     // when it was asked last
	asking chan struct{} // one question at a time: who else asks waits for its answer
	gen    int           // another pairing: an answer to the one before counts for nothing
}

// bridgePaired: a computer is connected.
func (k *Kernel) bridgePaired() bool {
	tok, _ := k.Secrets.Get(bridgeSecret).(string)
	return tok != "" && k.bridgeURL() != ""
}

func (l *pcLine) load(k *Kernel) { // lock held
	if !l.loaded {
		l.loaded = true
		_ = k.KV.GetInto("ai", "pc", &l.kept)
		l.saved = l.kept.Seen
	}
}

func (l *pcLine) save(k *Kernel) { // lock held
	l.saved = l.kept.Seen
	if b, err := json.Marshal(l.kept); err == nil {
		_ = k.KV.Put("ai", "pc", b)
	}
}

// pcHeard: an answer was read into out. Something of what was asked for is in it: that was
// kosbridge. A hotel's sign-in page or another program at its address leaves out as it was, and
// "It last answered today at 14:05" was then said of a computer at home (29 Dec 2026).
func (k *Kernel) pcHeard(out any) {
	if v := reflect.ValueOf(out); v.Kind() == reflect.Pointer && !v.IsNil() && !v.Elem().IsZero() {
		k.pcSeen()
	}
}

// pcSeen: whatever asked it, it answered.
func (k *Kernel) pcSeen() {
	if !k.bridgePaired() { // (an answer still on its way when it was disconnected)
		return
	}
	l := &k.pc
	l.mu.Lock()
	defer l.mu.Unlock()
	l.load(k)
	l.kept.Seen = time.Now().UnixMilli()
	if l.state != "" {
		l.state = "here"
	}
	if l.kept.Seen-l.saved > pcKeepFor.Milliseconds() {
		l.save(k)
	}
}

// pcRefused: it answered whoever asked with tok that it doesn't know it: it was told there to forget
// this Kindle. Every page knows it from then on. (Claude's page, which had heard it, showed the
// page for a new code; that one, asked again later, was still told "here", and closed itself.)
func (k *Kernel) pcRefused(tok string) error {
	if now, _ := k.Secrets.Get(bridgeSecret).(string); now == tok && k.bridgePaired() { // (else: said of the pairing before)
		k.pc.mu.Lock()
		k.pc.state = "forgot"
		k.pc.mu.Unlock()
	}
	return errPCForgot
}

// pcGone: it doesn't answer. When it last did is worth writing down now.
func (k *Kernel) pcGone() {
	l := &k.pc
	l.mu.Lock()
	defer l.mu.Unlock()
	l.load(k)
	if l.kept.Seen > l.saved {
		l.save(k)
	}
}

// pcForget: another pairing, or none.
func (k *Kernel) pcForget(paired bool) {
	l := &k.pc
	l.mu.Lock()
	defer l.mu.Unlock()
	l.loaded, l.kept, l.saved, l.state, l.ms, l.at = true, pcKept{}, 0, "", 0, time.Time{}
	l.gen++
	if !paired {
		_ = k.KV.Delete("ai", "pc")
		return
	}
	l.kept.Since = time.Now().UnixMilli()
	l.kept.Seen = l.kept.Since
	l.state = "here"
	l.save(k)
}

// pcMet: just connected. Who it is, at once, so that every page can name it from here on. The
// answer doesn't count as "it is there": whoever needs it next asks for themself.
func (k *Kernel) pcMet(ctx context.Context) {
	k.pcForget(true)
	k.askPC(ctx, true)
	k.pc.mu.Lock()
	k.pc.at = time.Time{}
	k.pc.mu.Unlock()
}

// askPC asks the computer who it is; fresh: also when it answered a moment ago.
func (k *Kernel) askPC(ctx context.Context, fresh bool) {
	l := &k.pc
	came := time.Now()
	l.mu.Lock()
	l.load(k)
	for l.asking != nil {
		w := l.asking
		l.mu.Unlock()
		select {
		case <-w:
		case <-ctx.Done():
			return
		}
		l.mu.Lock()
		if l.at.After(came) { // that answer is this one's too
			l.mu.Unlock()
			return
		} // (else whoever asked went away before it came: asked again)
	}
	if !fresh && l.state == "here" && l.kept.Host != "" && time.Since(l.at) < pcFresh {
		l.mu.Unlock()
		return
	}
	w, gen := make(chan struct{}), l.gen
	l.asking = w
	l.mu.Unlock()

	c, end := context.WithTimeout(ctx, pcAskFor)
	defer end()
	t0 := time.Now()
	said, err := k.pcAbout(c)
	ms := time.Since(t0).Milliseconds()

	l.mu.Lock()
	defer l.mu.Unlock()
	l.asking = nil
	close(w)
	if gen != l.gen || ctx.Err() != nil {
		return
	}
	l.at, l.ms = time.Now(), 0
	switch {
	case err == nil:
		was := l.kept
		l.state, l.ms = "here", max(ms, 1)
		l.kept.pcSays = *said
		l.kept.Seen = l.at.UnixMilli()
		a, _ := json.Marshal(was.pcSays)
		if b, _ := json.Marshal(l.kept.pcSays); string(a) != string(b) || l.kept.Seen-l.saved > pcKeepFor.Milliseconds() {
			l.save(k)
		}
	case errors.Is(err, errPCAway):
		l.state = "away"
		if l.kept.Seen > l.saved {
			l.save(k)
		}
	case errors.Is(err, errPCForgot):
		l.state = "forgot"
	default:
		l.state = "strange"
	}
}

// pcAbout: GET /about; an older kosbridge has none, its Claude page's state says who it is.
func (k *Kernel) pcAbout(ctx context.Context) (*pcSays, error) {
	var said pcSays
	err := k.AI.bridgeCall(ctx, "GET", "/about", nil, &said, true)
	if err == nil && said.Host != "" {
		return &said, nil
	}
	if err != nil && !errors.Is(err, errOldBridge) {
		return nil, err
	}
	var old struct{ Host string }
	if err := k.AI.bridgeCall(ctx, "GET", "/state?peek=1", nil, &old, true); err != nil {
		return nil, err
	}
	if old.Host == "" {
		return nil, errOdd
	}
	return &pcSays{Host: old.Host}, nil
}

// pcStatus is the answer to the pages.
func (k *Kernel) pcStatus() map[string]any {
	paired := k.bridgePaired()
	out := map[string]any{"paired": paired, "address": strings.TrimPrefix(k.bridgeURL(), "http://")}
	if !paired {
		return out
	}
	l := &k.pc
	l.mu.Lock()
	defer l.mu.Unlock()
	l.load(k)
	out["state"], out["ms"] = l.state, l.ms
	out["host"], out["version"], out["claude"], out["folder"] = l.kept.Host, l.kept.Version, l.kept.Claude, l.kept.Folder
	out["seen"], out["since"] = l.kept.Seen, l.kept.Since
	return out
}

func (k *Kernel) computerRoutes(mux *routeMux) {
	mux.HandleFunc("/api/computer", func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Query().Get("ask") == "1" && k.bridgePaired() {
			k.askPC(r.Context(), false)
		}
		writeJSON(w, k.pcStatus())
	})
	mux.HandleFunc("/api/computer/check", func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodPost {
			writeErr(w, 405, errors.New("POST only"))
			return
		}
		if !k.bridgePaired() {
			writeErr(w, 409, errNoPC)
			return
		}
		k.askPC(r.Context(), true)
		out := k.pcStatus()
		if out["state"] == "away" && k.lookForMoved() {
			k.askPC(r.Context(), true)
			out = k.pcStatus()
			out["moved"] = true
		}
		writeJSON(w, out)
	})
}
