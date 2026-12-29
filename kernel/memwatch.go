package main

// The page's memory. The Kindle's browser never gives back what it once took:
// every new address of a picture, every page read, stays until the browser
// ends (measured on the Kindle, 2026-12-24: a page loaded anew frees nothing).
// On that day the lock screen's minute pictures had taken 327 of its 474 MB,
// nothing on the Kindle answered any more, and only the power button held for
// long helped. That leak is mended (ui/js/shell.js, lockCover); this is the
// net under the next one: kosd looks at the browser's memory once a minute.
//
//   - from memSoft on, while nobody uses the Kindle (locked, or untouched for
//     memIdle), it asks the page to begin anew. The page saves what is open
//     and says yes, or, with something written and not saved, nothing.
//   - from memFull on it asks at once, whoever uses it, and ends the browser
//     after memPatience if no answer comes.
//
// kosd then ends the browser, the crash watch (crashwatch.go) opens KindleOS
// again, and the new page opens the app that was in front (the Wall, a clock).

import (
	"errors"
	"log"
	"net/http"
	"regexp"
	"strings"
	"sync"
	"time"
)

const (
	memSoft     = 200 // MB; Home has about 85
	memFull     = 300 // MB of 474
	memIdle     = 10 * time.Minute
	memPatience = 3 * time.Minute
	memAgain    = 10 * time.Minute // asked and unanswered: again after this
	memOpen     = 3 * time.Minute  // the app in front is opened again within this
)

type memWatch struct {
	mu     sync.Mutex
	asked  time.Time // the last ask (zero: not asked, or the page has begun anew)
	must   time.Time // since when it must
	app    string    // the app in front when the page said yes
	appAt  time.Time
	logged int // the last size written to the log, in steps of memStep
}

const memStep = 50 // MB: each such step is written to kosd.log once

var memApp = regexp.MustCompile(`^[A-Za-z0-9._-]{1,80}$`)

// memDue: what a page of mb megabytes calls for: "" nothing, "ask" it to
// begin anew, "must" the same with no way out, "end" it without its answer.
func memDue(mb int, quiet bool, asked, must time.Duration) string {
	switch {
	case mb < memSoft:
		return ""
	case mb >= memFull && must > memPatience:
		return "end"
	case mb >= memFull && must == 0:
		return "must"
	case mb < memFull && quiet && (asked == 0 || asked > memAgain):
		return "ask"
	}
	return ""
}

func (k *Kernel) runMemWatch() {
	k.capLogs(wall())
	n := 0
	for range time.Tick(time.Minute) {
		k.memLook(wall())
		if n++; n%60 == 0 {
			k.capLogs(wall()) // (logcap.go: its own log has an end too)
		}
	}
}

// memLook looks once; it returns what it did (memDue's words).
func (k *Kernel) memLook(now time.Time) string {
	mb := pageMB()
	m := &k.mem
	m.mu.Lock()
	if step := mb / memStep; step > m.logged {
		log.Printf("kosd: the page takes %d MB", mb)
		m.logged = step
	} else if step < m.logged {
		m.logged = step
	}
	since := func(t time.Time) time.Duration {
		if t.IsZero() {
			return 0
		}
		return max(now.Sub(t), 1)
	}
	if mb < memSoft {
		m.asked, m.must = time.Time{}, time.Time{}
	}
	asked, must := since(m.asked), since(m.must)
	m.mu.Unlock()
	if mb < memSoft || k.KO.Open() || k.selftestAwake() || k.Stock.scripted(now) {
		return ""
	}
	k.Power.mu.Lock()
	idle := now.Sub(k.Power.lastActive)
	k.Power.mu.Unlock()
	do := memDue(mb, k.Lock.isLocked() || idle >= memIdle, asked, must)
	// (only now ask appmgrd, it is slow: opened again over a book of Amazon's
	// reader KindleOS would take the screen away)
	if do == "" || !memFront() {
		return ""
	}
	k.memAsk(now, mb, do)
	return do
}

// memAsk does what memDue said.
func (k *Kernel) memAsk(now time.Time, mb int, do string) {
	m := &k.mem
	m.mu.Lock()
	m.asked = now
	if do == "must" {
		m.must = now
	}
	if do == "end" {
		m.must = time.Time{}
	}
	m.mu.Unlock()
	if do == "end" {
		log.Printf("kosd: the page takes %d MB and doesn't answer: ending its browser (the crash watch opens KindleOS again)", mb)
		k.endPage()
		return
	}
	log.Printf("kosd: the page takes %d MB: asking it to begin anew", mb)
	k.Events.Publish("fresh", map[string]any{"mb": mb, "must": do == "must"})
}

// memFront: KindleOS is the app in front (a variable for the tests).
var memFront = func() bool {
	return strings.Contains(lipcGetStr("com.lab126.appmgrd", "activeApp"), AppID)
}

// endPage ends the browser that shows KindleOS; the simulator's page is told
// to load itself again instead.
func (k *Kernel) endPage() {
	if k.Sim {
		k.Events.Publish("reload", "fresh-"+time.Now().Format("150405.000"))
		return
	}
	if pid, err := k.endShell(); err != nil {
		log.Printf("kosd: the page's browser: %v", err)
	} else {
		k.Stock.Coming(time.Now()) // the crash watch opens it again
		log.Printf("kosd: ended the page's browser (%d)", pid)
	}
}

// again: the app to open in a page that has just begun, once.
func (m *memWatch) again(now time.Time) string {
	m.mu.Lock()
	defer m.mu.Unlock()
	app := m.app
	if now.Sub(m.appAt).Abs() > memOpen {
		app = ""
	}
	m.app, m.asked, m.must = "", time.Time{}, time.Time{}
	return app
}

func (k *Kernel) memRoutes(mux *routeMux) {
	// The page has saved everything and may be ended: {app: what was in front}.
	mux.HandleFunc("/api/system/fresh", func(w http.ResponseWriter, r *http.Request) {
		var in struct{ App string }
		if r.Method != http.MethodPost || readJSON(r, &in) != nil || (in.App != "" && !memApp.MatchString(in.App)) {
			writeErr(w, 400, errors.New("POST {app}"))
			return
		}
		m, now := &k.mem, wall()
		m.mu.Lock()
		ok := k.Sim || (!m.asked.IsZero() && now.Sub(m.asked) < memAgain)
		if ok {
			m.app, m.appAt = in.App, now
		}
		m.mu.Unlock()
		if !ok {
			writeErr(w, 409, errors.New("nobody asked"))
			return
		}
		writeJSON(w, map[string]bool{"ok": true})
		time.AfterFunc(memGo, k.endPage) // (the answer reaches the page first)
	})
}

// memGo: from the page's yes to its end (a variable for the tests).
var memGo = 500 * time.Millisecond
