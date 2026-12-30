package main

// A deaf screen. Every touch goes from the panel through the Kindle's own
// screen server (Xorg, Amazon's build of it) to the browser that shows
// KindleOS. On 30 December 2026 at 08:49:29 that server stopped taking
// touches: it went on drawing, the panel sent every tap (28 of 28, then 14 of
// 14 after locking and waking), and not one reached the page. KindleOS ran on
// as if nobody were there, which looks like a freeze, and nothing on the
// Kindle noticed: the server hadn't ended, and the page answered every
// question.
//
// So kosd listens to the panel too. That takes nothing from anybody (each
// reader of /dev/input gets every event) and costs nothing while no finger is
// on the glass. After a press it looks whether the server had it: the server
// writes each one into the system log with the time the panel gave it. Two
// presses in a row that aren't there, and the page is asked. If the page had
// none either, the screen is deaf, and from then on kosd hands the finger to
// the page itself (ui/js/finger.js): taps, holds, swipes, the keyboard. The
// first real touch that comes the old way ends it.
//
// Only KindleOS is helped: another program in front, KOReader (which reads the
// panel itself) or a locked Kindle gets nothing from here.

import (
	"encoding/json"
	"errors"
	"log"
	"net/http"
	"strconv"
	"strings"
	"sync"
	"time"
)

const fingerDeaf = 2 // presses in a row that nobody but the panel had

var (
	fingerRest  = 1200 * time.Millisecond // from a press to the look at who had it
	fingerWrote = 600 * time.Millisecond  // by then the server has written it into its log
	fingerWait  = 8 * time.Second         // the page's answer (it may be drawing)
	fingerFront = 5 * time.Second         // how long "KindleOS is in front" is believed
)

// fingerPoint is one thing a finger did: d(own), m(ove), u(p), in the screen's pixels.
type fingerPoint struct {
	N  int64  `json:"n"`
	Do string `json:"do"`
	X  int    `json:"x"`
	Y  int    `json:"y"`
	At int64  `json:"at"` // ms, by the panel's clock, which is the Kindle's
}

type fingerWatch struct {
	k *Kernel

	mu      sync.Mutex
	cond    *sync.Cond
	unheard []int64 // presses that nobody else is known to have had, by their time
	looking bool    // a look is on its way
	asked   int64   // the first press the page is being asked about, 0: not asked
	deaf    bool
	since   time.Time
	pass    bool // this press goes to the page
	points  []fingerPoint
	next    int64
	front   time.Time // when KindleOS was last seen in front

	// what it stands on, replaced in tests
	heard func(at int64) (yes, known bool) // the server's own log
	ours  func() bool                      // may the page have it: in front, unlocked, no KOReader
}

func newFingerWatch(k *Kernel) *fingerWatch {
	f := &fingerWatch{k: k, next: 1}
	f.cond = sync.NewCond(&f.mu)
	f.heard = func(at int64) (bool, bool) {
		tail, err := tailBytes(sysRoot+"/var/log/messages", 24<<10)
		if err != nil {
			return false, false
		}
		return serverHeard(tail, at)
	}
	f.ours = func() bool {
		return !k.Lock.isLocked() && !k.KO.Open() && (k.Sim || k.inFront())
	}
	return f
}

// serverHeard: does the log's tail have the press of that time? Its line:
// "Xorg: W GestureEngine:Touch::Touch down X: 766 Y: 1167 (3324233667ms)", the
// panel's time in ms, its lowest 32 bits. known: it has presses at all
// (another firmware may write none).
func serverHeard(tail string, at int64) (yes, known bool) {
	const press = "Touch::Touch down X:"
	for i := strings.Index(tail, press); i >= 0; i = strings.Index(tail, press) {
		tail = tail[i+len(press):]
		line, _, _ := strings.Cut(tail, "\n")
		_, ms, ok := strings.Cut(line, "(")
		t, err := strconv.ParseUint(strings.TrimSuffix(strings.TrimSpace(ms), "ms)"), 10, 32)
		if !ok || err != nil {
			continue
		}
		known = true
		if d := int32(uint32(at) - uint32(t)); d > -40 && d < 40 {
			return true, true
		}
	}
	return false, known
}

// feed takes what the panel sent. do is d, m or u.
func (f *fingerWatch) feed(do string, x, y int, at int64) {
	f.mu.Lock()
	defer f.mu.Unlock()
	if do == "d" {
		f.pass = f.deaf && f.mayPass()
		f.unheard = append(f.unheard, at)
		if len(f.unheard) > 20 {
			f.unheard = f.unheard[len(f.unheard)-20:]
		}
		f.lookSoon()
	}
	if f.pass {
		// (a move nobody has fetched yet: the newer one in its place)
		if n := len(f.points); do == "m" && n > 0 && f.points[n-1].Do == "m" {
			f.points = f.points[:n-1]
		}
		f.points = append(f.points, fingerPoint{N: f.next, Do: do, X: x, Y: y, At: at})
		f.next++
		if len(f.points) > 200 {
			f.points = f.points[len(f.points)-200:]
		}
		f.cond.Broadcast()
	}
}

func (f *fingerWatch) lookSoon() { // locked
	if !f.looking {
		f.looking = true
		time.AfterFunc(fingerRest, f.look)
	}
}

// mayPass (locked): KindleOS in front is asked of the app manager, which
// takes a tenth of a second, so it is believed for a while.
func (f *fingerWatch) mayPass() bool {
	if f.k.Lock.isLocked() || f.k.KO.Open() {
		return false
	}
	if time.Since(f.front) < fingerFront {
		return true
	}
	if !f.ours() {
		return false
	}
	f.front = time.Now()
	return true
}

// look: a press is a moment old. Had the server it?
func (f *fingerWatch) look() {
	f.mu.Lock()
	f.looking = false
	n, by := 0, time.Now().Add(-fingerWrote).UnixMilli()
	for n < len(f.unheard) && f.unheard[n] <= by {
		n++
	}
	if n < len(f.unheard) {
		f.lookSoon() // (one of just now: at the next look)
	}
	if n == 0 {
		f.mu.Unlock()
		return
	}
	last, first, deaf := f.unheard[n-1], f.unheard[0], f.deaf
	f.mu.Unlock()
	if yes, _ := f.heard(last); yes {
		f.hears(last, "the screen server has it in its log")
		return
	}
	if deaf || n < fingerDeaf {
		return
	}
	if !f.ours() { // somebody else's screen, or none: nothing to be said of it
		f.mu.Lock()
		f.unheard = nil
		f.mu.Unlock()
		return
	}
	f.mu.Lock()
	if f.asked != 0 {
		f.mu.Unlock()
		return
	}
	f.asked = first
	f.mu.Unlock()
	f.k.Events.Publish("fingerAsk", map[string]any{"since": first})
	time.AfterFunc(fingerWait, func() { // a page that is busy or gone says nothing: the hang watch's matter
		f.mu.Lock()
		if f.asked == first {
			f.asked = 0
		}
		f.mu.Unlock()
	})
}

// said: the page's answer, when it last had a real press (0: never).
func (f *fingerWatch) said(heard int64) {
	f.mu.Lock()
	first := f.asked
	f.asked = 0
	f.mu.Unlock()
	if first == 0 {
		return
	}
	if heard >= first-300 {
		f.hears(heard, "the page has it")
		return
	}
	f.goDeaf()
}

func (f *fingerWatch) goDeaf() {
	f.mu.Lock()
	if f.deaf {
		f.mu.Unlock()
		return
	}
	f.deaf, f.since, f.points, f.front = true, f.k.now(), nil, time.Time{}
	n := len(f.unheard)
	f.mu.Unlock()
	log.Printf("finger: the Kindle's screen server takes no touches any more (%d presses on the glass, none of them came): kosd hands them to the page itself", n)
	f.tell()
}

// hears: the press of that time came the ordinary way, and with it all before it.
func (f *fingerWatch) hears(at int64, why string) {
	f.mu.Lock()
	was := f.deaf
	var later []int64
	for _, t := range f.unheard {
		if t > at {
			later = append(later, t)
		}
	}
	f.unheard, f.asked, f.deaf, f.pass = later, 0, false, false
	f.mu.Unlock()
	if was {
		log.Printf("finger: touches come the ordinary way again (%s)", why)
		f.cond.Broadcast()
		f.tell()
	}
}

func (f *fingerWatch) tell() {
	f.mu.Lock()
	d := map[string]any{"deaf": f.deaf}
	f.mu.Unlock()
	f.k.Events.Publish("finger", d)
}

// hello: a new page doesn't know it yet.
func (f *fingerWatch) hello() {
	f.mu.Lock()
	deaf := f.deaf
	f.mu.Unlock()
	if deaf {
		f.tell()
	}
}

func (f *fingerWatch) state() map[string]any {
	f.mu.Lock()
	defer f.mu.Unlock()
	out := map[string]any{"deaf": f.deaf, "last": f.next - 1}
	if f.deaf {
		out["since"] = f.since.UnixMilli()
	}
	return out
}

// wait gives what the finger did after number n, as soon as there is any.
func (f *fingerWatch) wait(r *http.Request, n int64) map[string]any {
	end := time.Now().Add(25 * time.Second)
	t := time.AfterFunc(25*time.Second, f.cond.Broadcast)
	defer t.Stop()
	f.mu.Lock()
	defer f.mu.Unlock()
	for {
		out := []fingerPoint{}
		for _, p := range f.points {
			if p.N > n {
				out = append(out, p)
			}
		}
		if len(out) > 0 || !f.deaf || time.Now().After(end) || r.Context().Err() != nil {
			return map[string]any{"deaf": f.deaf, "last": f.next - 1, "points": out}
		}
		f.cond.Wait()
	}
}

func (k *Kernel) fingerRoutes(mux *routeMux) {
	mux.HandleFunc("/api/system/finger", func(w http.ResponseWriter, r *http.Request) {
		if r.Method == http.MethodPost {
			var in struct {
				Heard *int64            // the answer to "fingerAsk"
				Again bool              // a real press came while the screen was deaf
				Glass []json.RawMessage // the simulator: ["d", x, y], …: what a panel would send
			}
			if err := readJSON(r, &in); err != nil {
				writeErr(w, 400, err)
				return
			}
			switch {
			case in.Again:
				k.Finger.hears(time.Now().UnixMilli(), "the page has one")
			case in.Heard != nil:
				k.Finger.said(*in.Heard)
			case len(in.Glass) > 0:
				if !k.Sim {
					writeErr(w, 403, errors.New("only the simulator has no glass of its own"))
					return
				}
				for _, g := range in.Glass {
					var p []any
					if json.Unmarshal(g, &p) != nil || len(p) != 3 {
						writeErr(w, 400, errors.New("a point is [\"d\", x, y]"))
						return
					}
					do, _ := p[0].(string)
					x, _ := p[1].(float64)
					y, _ := p[2].(float64)
					k.Finger.feed(do, int(x), int(y), time.Now().UnixMilli())
				}
			}
			writeJSON(w, k.Finger.state())
			return
		}
		if v := r.URL.Query().Get("after"); v != "" {
			n, _ := strconv.ParseInt(v, 10, 64)
			writeJSON(w, k.Finger.wait(r, n))
			return
		}
		writeJSON(w, k.Finger.state())
	})
}

// glass turns the panel's events (multitouch protocol B) into what one finger
// does. A second finger is not followed: nothing in KindleOS takes two.
type glass struct {
	slot, first int
	on, was     bool
	x, y        int
	px, py      int
	at          int64
}

// event takes one input event; out is called for each thing the finger did.
func (g *glass) event(typ, code uint16, v int32, at int64, out func(do string, x, y int, at int64)) {
	switch typ {
	case 3: // EV_ABS
		switch code {
		case 0x2f:
			g.slot = int(v)
		case 0x39: // the tracking id: -1, that finger is gone
			if v >= 0 && !g.on {
				g.on, g.first = true, g.slot
			} else if v < 0 && g.on && g.slot == g.first {
				g.on = false
			}
		case 0x35:
			if g.slot == g.first {
				g.x = int(v)
			}
		case 0x36:
			if g.slot == g.first {
				g.y = int(v)
			}
		}
	case 1: // BTN_TOUCH off: no finger at all (some panels send no -1)
		if code == 0x14a && v == 0 {
			g.on = false
		}
	case 0: // EV_SYN
		switch code {
		case 0: // the report is whole
			switch {
			case g.on && !g.was:
				g.was, g.px, g.py, g.at = true, g.x, g.y, at
				out("d", g.x, g.y, at)
			case !g.on && g.was:
				g.was = false
				out("u", g.x, g.y, at)
			case g.on && (g.x != g.px || g.y != g.py):
				g.px, g.py = g.x, g.y
				out("m", g.x, g.y, at)
			}
		case 3: // SYN_DROPPED: some were lost; what is left counts as a lift
			if g.was {
				out("u", g.x, g.y, at)
			}
			*g = glass{}
		}
	}
}
