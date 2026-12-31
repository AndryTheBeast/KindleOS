package main

// Kids profile: KindleOS shows only the apps a parent picked, without the
// Store, Settings or a way back to the Kindle's own UI, until someone enters
// the PIN.
//
// The state is the "kids" setting ({on, apps}), so the shell sees it like any
// other setting and it survives a restart. The PIN lives in the secrets store as
// a salted SHA-256, never in settings and never sent back. While the profile is
// on, the kernel refuses the calls that would undo it or reach outside it (see
// kidsBlocked), so a page can't simply post its way out.
//
// Wrong PINs: after five in a row the next try waits 30 s, doubling with every
// further miss up to 15 minutes.

import (
	"crypto/rand"
	"crypto/sha256"
	"crypto/subtle"
	"encoding/hex"
	"encoding/json"
	"errors"
	"net/http"
	"strings"
	"sync"
	"time"
)

const (
	kidsPinSecret = "kidsPin"
	kidsFreeTries = 5
	kidsFirstWait = 30 * time.Second
	kidsMaxWait   = 15 * time.Minute
)

type kidsGate struct {
	mu    sync.Mutex
	fails int
	until time.Time
	now   func() time.Time // for tests
}

func (g *kidsGate) clock() time.Time {
	if g.now != nil {
		return g.now()
	}
	return time.Now()
}

// wait is how long until the next PIN try is allowed (0: now).
func (g *kidsGate) wait() time.Duration {
	g.mu.Lock()
	defer g.mu.Unlock()
	if d := g.until.Sub(g.clock()); d > 0 {
		return d
	}
	return 0
}

// miss records a wrong PIN and returns the wait it starts.
func (g *kidsGate) miss() time.Duration {
	g.mu.Lock()
	defer g.mu.Unlock()
	g.fails++
	if g.fails < kidsFreeTries {
		return 0
	}
	d := kidsFirstWait
	for i := kidsFreeTries; i < g.fails && d < kidsMaxWait; i++ {
		d *= 2
	}
	if d > kidsMaxWait {
		d = kidsMaxWait
	}
	g.until = g.clock().Add(d)
	return d
}

func (g *kidsGate) reset() {
	g.mu.Lock()
	g.fails = 0
	g.until = time.Time{}
	g.mu.Unlock()
}

// validPin: 4 to 8 digits.
func validPin(p string) bool {
	if len(p) < 4 || len(p) > 8 {
		return false
	}
	for _, c := range p {
		if c < '0' || c > '9' {
			return false
		}
	}
	return true
}

func hashPin(salt, pin string) string {
	sum := sha256.Sum256([]byte(salt + ":" + pin))
	return hex.EncodeToString(sum[:])
}

func (k *Kernel) kidsOn() bool { return k.Settings.Bool("kids.on", false) }

func (k *Kernel) kidsHasPin() bool {
	s, _ := k.Secrets.Get(kidsPinSecret).(string)
	return strings.Contains(s, "$")
}

func (k *Kernel) kidsPinOK(pin string) bool {
	s, _ := k.Secrets.Get(kidsPinSecret).(string)
	i := strings.IndexByte(s, '$')
	if i < 0 {
		return false
	}
	return subtle.ConstantTimeCompare([]byte(hashPin(s[:i], pin)), []byte(s[i+1:])) == 1
}

func (k *Kernel) setKidsPin(pin string) error {
	b := make([]byte, 16)
	if _, err := rand.Read(b); err != nil {
		return err
	}
	salt := hex.EncodeToString(b)
	return k.Secrets.Set(kidsPinSecret, salt+"$"+hashPin(salt, pin))
}

// kidsNever are the apps a Kids profile never has, whatever was picked: the
// Store and Settings change the Kindle, the Self-test drives the whole OS,
// Today lets you tick off the owner's tasks and habits, Wallet and Cooking hold
// the owner's cards and recipes, News what the owner follows, and the Browser is the whole web. The shell keeps the same list
// (KOS.kids.never in shell.js).
var kidsNever = map[string]bool{"store": true, "settings": true, "selftest": true, "today": true, "wallet": true, "cook": true, "wall": true, "web": true, "news": true, "koreader": true}

// kidsApps is the allowed list from settings (a profile saved before an app
// joined kidsNever loses it here).
func (k *Kernel) kidsApps() []string {
	out := []string{}
	if l, ok := k.Settings.Path("kids.apps").([]any); ok {
		for _, v := range l {
			if s, ok := v.(string); ok && validID(s) && !kidsNever[s] {
				out = append(out, s)
			}
		}
	}
	return out
}

func (k *Kernel) setKids(on bool, apps []string) error {
	l := make([]any, 0, len(apps))
	for _, a := range apps {
		l = append(l, a)
	}
	v := map[string]any{"on": on, "apps": l}
	if err := k.Settings.Set("kids", v); err != nil {
		return err
	}
	k.Events.Publish("settings", map[string]any{"kids": v})
	return nil
}

// kidsBlocked says whether a request is refused while the profile is on:
// anything that changes the profile, installs or removes apps, replaces the
// data, deletes a file for good, writes a secret, changes Flashcards' decks, or leaves KindleOS for
// the Kindle's own UI.
// (A settings change that touches "kids" is refused in its handler.)
func kidsBlocked(r *http.Request) bool {
	p := r.URL.Path
	if strings.HasPrefix(p, "/api/web") || strings.HasPrefix(p, "/api/news") { // the whole web is one tap from anywhere
		return true
	}
	if r.Method == http.MethodGet || r.Method == http.MethodHead {
		return false
	}
	switch p {
	case "/api/settings/reset", "/api/store/install", "/api/store/uninstall",
		"/api/backups/restore", "/api/kids/pin", "/api/kids/start",
		"/api/system/home", "/api/koreader/open", "/api/koreader/install", "/api/koreader/stop", "/api/koreader/remove", "/api/system/exit", "/api/stock", "/api/boot",
		"/api/applock/pin", "/api/applock/apps", "/api/applock/off",
		"/api/dict/install", "/api/dict/stop", "/api/dict/remove",
		"/api/ask",                                                                // (Translate and Ask send what is marked to Google or the computer)
		"/api/ai/brief",                                                           // (the morning line: the owner's day goes to the computer for it)
		"/api/tiny/remove", "/api/tiny/find", "/api/tiny/get", "/api/tiny/offers", // (the Kindle's own models are the owner's to remove, and so are the owner's things to search)
		"/api/report/preview", "/api/report/send", "/api/report/take",
		"/api/fs/erase": // (Files moves things to the trash there; nobody empties it)
		return true
	}
	// Flashcards' decks can be reviewed, not changed (the Kids profile has
	// its own progress: flashcards.go)
	if p == "/api/kv/cards/decks" || p == "/api/cards/import" || p == "/api/cards/tidy" {
		return true
	}
	// nor work things at home, or point the Wall at another Home Assistant
	if p == "/api/ha/config" || p == "/api/ha/toggle" || p == "/api/ha/climate" {
		return true
	}
	// nor install an app from the computer, or another KindleOS
	if strings.HasPrefix(p, "/api/update/") || p == "/api/lab" || p == "/api/lab/reply" || p == "/api/dev/pull" || p == "/api/mdsync/now" || p == "/api/folder/now" || strings.HasPrefix(p, "/api/user/") || p == "/api/claude/pair" || p == "/api/claude/unpair" || p == "/api/claude/find" || p == "/api/computer/check" || p == "/api/beam" || p == "/api/highlights/send" || p == "/api/share/sync" || p == "/api/share/stop" || p == "/api/peers/forget" {
		return true
	}
	// nor show the Wi-Fi password as a QR code
	if strings.HasPrefix(p, "/api/wifi/") {
		return true
	}
	// nor pair or forget the owner's headphones (Focus may ring there)
	if p == "/api/bluetooth" && r.Method != http.MethodGet {
		return true
	}
	return strings.HasPrefix(p, "/api/secrets/") || strings.HasPrefix(p, "/api/selftest/")
}

func (k *Kernel) kidsRoutes(mux *routeMux) {
	mux.HandleFunc("/api/kids", func(w http.ResponseWriter, r *http.Request) {
		writeJSON(w, map[string]any{
			"on": k.kidsOn(), "apps": k.kidsApps(), "hasPin": k.kidsHasPin(),
			"wait": int(k.kids.wait().Round(time.Second) / time.Second),
		})
	})
	// Sets or changes the PIN (only from outside the profile).
	mux.HandleFunc("/api/kids/pin", func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodPost {
			writeErr(w, 405, errors.New("POST only"))
			return
		}
		var in struct{ Pin string }
		if err := readJSON(r, &in); err != nil || !validPin(in.Pin) {
			writeErr(w, 400, errors.New("the PIN is 4 to 8 digits"))
			return
		}
		if err := k.setKidsPin(in.Pin); err != nil {
			writeErr(w, 500, err)
			return
		}
		k.kids.reset()
		writeJSON(w, map[string]bool{"ok": true})
	})
	// Starts the profile with the allowed apps.
	mux.HandleFunc("/api/kids/start", func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodPost {
			writeErr(w, 405, errors.New("POST only"))
			return
		}
		var in struct{ Apps []string }
		if err := readJSON(r, &in); err != nil {
			writeErr(w, 400, err)
			return
		}
		apps := []string{}
		seen := map[string]bool{}
		for _, a := range in.Apps {
			if validID(a) && !seen[a] && !kidsNever[a] {
				seen[a] = true
				apps = append(apps, a)
			}
		}
		if len(apps) == 0 {
			writeErr(w, 400, errors.New("pick at least one app"))
			return
		}
		if !k.kidsHasPin() {
			writeErr(w, 400, errors.New("set a PIN first"))
			return
		}
		if err := k.setKids(true, apps); err != nil {
			writeErr(w, 500, err)
			return
		}
		writeJSON(w, map[string]any{"on": true, "apps": apps})
	})
	// Leaves the profile with the PIN.
	mux.HandleFunc("/api/kids/leave", func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodPost {
			writeErr(w, 405, errors.New("POST only"))
			return
		}
		var in struct{ Pin string }
		_ = readJSON(r, &in)
		if !k.kidsOn() {
			writeJSON(w, map[string]bool{"on": false})
			return
		}
		k.pinForgotten()
		if d := k.kids.wait(); d > 0 {
			writeJSONStatus(w, 429, map[string]any{"error": "too many wrong PINs", "wait": int((d + time.Second - 1) / time.Second)})
			return
		}
		// no PIN stored (a restore can bring the setting without the secret):
		// nothing to check against, so the profile simply ends
		if k.kidsHasPin() && !k.kidsPinOK(in.Pin) {
			d := k.kids.miss()
			writeJSONStatus(w, 403, map[string]any{"error": "wrong PIN", "wait": int((d + time.Second - 1) / time.Second)})
			return
		}
		k.kids.reset()
		if err := k.setKids(false, k.kidsApps()); err != nil {
			writeErr(w, 500, err)
			return
		}
		writeJSON(w, map[string]bool{"on": false})
	})
}

func writeJSONStatus(w http.ResponseWriter, code int, v any) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.Header().Set("Cache-Control", "no-store")
	w.WriteHeader(code)
	_ = json.NewEncoder(w).Encode(v)
}
