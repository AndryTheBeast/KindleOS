package main

// How fast an everyday thing is on this Kindle, for the lab (`kosbridge lab pace`).
//
// A page's own clock can't say it: the Kindle draws in the turn that changed the page and in
// the turns after it, and what the page calls done is not on the screen yet. So kosd does it
// from outside: the panel's own memory (/dev/fb0) is looked at every few milliseconds, from the
// finger on, until nothing in it moves any more. The finger is the page's own (lab.js: the mouse
// events a real one gives there, and the page says at what time), or with by=glass a real touch
// on the glass (touch_linux.go). The page's is the usual one: two of 185 real touches crashed the
// Kindle's screen server (Xorg, a fault of its own, 29 Dec 2026), and Amazon's watcher restarts
// the whole Kindle after a few of those. The glass adds the way through the screen server.
// Two times come out of each try, both from the moment the finger comes down:
//
//	first   the first change on the screen
//	rest    the last one: the page is done
//
// and how many bursts of drawing lay between them, which shows a page that draws itself twice.
// What the panel itself needs to turn the ink (an eighth to a half second, by the kind of
// refresh) comes on top and is the same before and after a change of ours: it isn't in here.
//
// What is done is the shell's to say (ui/js/pace.js, fetched when it is asked for): it goes
// to where the thing begins, and answers with the place to touch.

import (
	"encoding/json"
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"regexp"
	"sort"
	"strconv"
	"strings"
	"time"
)

// paceEye looks at the screen: one number for each row it looks at.
type paceEye interface {
	Look() ([]uint32, error)
	Every() int // the rows' distance in pixels
	Close() error
}

// How a try is watched (shorter in the tests).
var (
	paceStep  = 6 * time.Millisecond    // between two looks
	paceQuiet = 900 * time.Millisecond  // nothing moved for so long: at rest
	paceFirst = 4 * time.Second         // so long the first change is waited for (Quick settings took one second to it, and was called "nothing changed")
	paceLimit = 12 * time.Second        // a try that never rests ends here
	paceGap   = 120 * time.Millisecond  // a pause this long parts two bursts of drawing
	paceStill = 1200 * time.Millisecond // so long still before the finger comes down
	paceBoot  = 9 * time.Second         // the start of KindleOS has long pauses of its own
)

// paceTry is one try, in milliseconds from the finger (or the call) on.
type paceTry struct {
	First  int64 `json:"first"`            // -1: nothing on the screen changed
	Rest   int64 `json:"rest"`             //
	Bursts int   `json:"bursts"`           // stretches of drawing with a pause between them
	Up     int64 `json:"up"`               // when the finger was lifted
	Rows   []int `json:"rows"`             // from which to which row of pixels it changed
	Looks  int   `json:"looks"`            // how often the screen was looked at
	Cut    bool  `json:"cut,omitempty"`    // it still moved at the end of the time
	Screen int   `json:"screen,omitempty"` // how much of its rows changed, in percent
}

// paceSettle waits until the screen has been still for as long as asked.
func paceSettle(eye paceEye, still, limit time.Duration) error {
	last, err := eye.Look()
	if err != nil {
		return err
	}
	t0 := time.Now()
	since := t0
	for time.Since(since) < still {
		if time.Since(t0) > limit {
			return errors.New("the screen doesn’t come to rest: something on it moves by itself")
		}
		time.Sleep(paceStep * 3)
		now, err := eye.Look()
		if err != nil {
			return err
		}
		if a, _, _ := paceDiff(last, now); a >= 0 {
			since = time.Now()
			last = now
		}
	}
	return nil
}

// paceDiff: the first and the last row that differ, and how many do (-1, -1, 0: none).
func paceDiff(a, b []uint32) (from, to, n int) {
	from, to = -1, -1
	for i := range b {
		if i < len(a) && a[i] == b[i] {
			continue
		}
		if from < 0 {
			from = i
		}
		to = i
		n++
	}
	return from, to, n
}

// paceMark says that something is so now, or was at the time given.
type paceMark func(at ...time.Time)

// paceWatch does act and watches the screen until it rests. act gets a function to
// call when its finger comes down (the times count from there) and one for the lift.
func paceWatch(eye paceEye, act func(down, up paceMark) error, quiet, limit time.Duration) (paceTry, error) {
	out := paceTry{First: -1, Rest: -1, Up: -1}
	last, err := eye.Look()
	if err != nil {
		return out, err
	}
	begin := append([]uint32(nil), last...)
	downs, ups, ended := make(chan time.Time, 1), make(chan time.Time, 1), make(chan error, 1)
	mark := func(c chan time.Time) paceMark {
		return func(at ...time.Time) {
			at = append(at, time.Now())
			select {
			case c <- at[0]:
			default:
			}
		}
	}
	go func() { ended <- act(mark(downs), mark(ups)) }()
	var down, up, moved time.Time
	acting := true
	call := time.Now()
	touched := map[int]bool{}
	low, high := -1, -1
	for {
		select {
		case down = <-downs:
		case up = <-ups:
		case err := <-ended:
			if err != nil {
				return out, err
			}
			acting = false
		default:
		}
		// (a look takes a while itself: what it saw was there before its end)
		now, err := eye.Look()
		if err != nil {
			return out, err
		}
		at := time.Now()
		out.Looks++
		if from, to, n := paceDiff(last, now); n > 0 {
			if out.First < 0 {
				out.First = at.Sub(call).Milliseconds()
				out.Bursts = 1
			} else if at.Sub(moved) > paceGap {
				out.Bursts++
			}
			moved = at
			out.Rest = at.Sub(call).Milliseconds()
			if low < 0 || from < low {
				low = from
			}
			if to > high {
				high = to
			}
			for i := range now {
				if last[i] != now[i] {
					touched[i] = true
				}
			}
			last = now
		}
		since := call
		if !moved.IsZero() {
			since = moved
		}
		if !up.IsZero() && up.After(since) {
			since = up
		}
		enough := quiet
		if moved.IsZero() && enough < paceFirst {
			enough = paceFirst
		}
		if !acting && time.Since(since) > enough {
			break
		}
		if time.Since(call) > limit {
			out.Cut = !moved.IsZero() && time.Since(moved) < quiet
			break
		}
		time.Sleep(paceStep)
	}
	select {
	case down = <-downs:
	default:
	}
	select {
	case up = <-ups:
	default:
	}
	if !down.IsZero() {
		d := down.Sub(call).Milliseconds()
		if out.First >= 0 {
			out.First, out.Rest = max(0, out.First-d), max(0, out.Rest-d)
		}
		if !up.IsZero() {
			out.Up = up.Sub(down).Milliseconds()
		}
	}
	if low >= 0 {
		out.Rows = []int{low * eye.Every(), high * eye.Every()}
		out.Screen = len(touched) * 100 / max(1, len(begin))
	}
	return out, nil
}

// paceSum: the middle one of the tries and the slowest, for each of the two times.
func paceSum(tries []paceTry) map[string]any {
	pick := func(of func(paceTry) int64) (mid, worst int64) {
		var l []int64
		for _, t := range tries {
			if v := of(t); v >= 0 {
				l = append(l, v)
			}
		}
		if len(l) == 0 {
			return -1, -1
		}
		sort.Slice(l, func(i, j int) bool { return l[i] < l[j] })
		mid = l[len(l)/2]
		if len(l)%2 == 0 {
			mid = (l[len(l)/2-1] + l[len(l)/2]) / 2
		}
		return mid, l[len(l)-1]
	}
	f, fw := pick(func(t paceTry) int64 { return t.First })
	r, rw := pick(func(t paceTry) int64 { return t.Rest })
	b, bw := pick(func(t paceTry) int64 { return int64(t.Bursts) })
	return map[string]any{"first": f, "firstWorst": fw, "rest": r, "restWorst": rw, "bursts": b, "burstsWorst": bw}
}

// paceReady is what the shell answers when a thing is ready to be done.
type paceReady struct {
	X, Y  float64
	To    []float64 `json:"to"`   // a drag's end
	Wide  float64   `json:"w"`    // the page's width, in its own pixels
	None  string    `json:"none"` // why it can't be measured here
	Names []string  `json:"names"`
}

// pace does one everyday thing a few times and says how long each took.
//
//	id=   what (ui/js/pace.js); "" lists them. Two more are kosd's own:
//	      "wake" (the lock screen to the page) and "start" (a new browser to Home)
//	times=10
//	by=   "page" (as it is without a word) or "glass"
func (l *Lab) pace(a map[string]any) (any, error) {
	k := l.k
	id, times := argStr(a, "id"), int(argNum(a, "times", 10))
	if times < 1 || times > 30 {
		return nil, errors.New("times is between 1 and 30")
	}
	glass := false
	switch argStr(a, "by") {
	case "", "page":
	case "glass":
		glass = true
	default:
		return nil, errors.New("by is page or glass")
	}
	ask := func(step string, wait time.Duration) (paceReady, error) {
		var out paceReady
		raw, err := l.shell(map[string]any{"op": "pace", "id": id, "step": step}, wait)
		if err == nil && len(raw) > 0 {
			err = json.Unmarshal(raw, &out)
		}
		return out, err
	}
	if id == "" {
		r, err := ask("list", 20*time.Second)
		return map[string]any{"names": append(r.Names, "wake", "start")}, err
	}
	eye, err := k.paceEye()
	if err != nil {
		return nil, err
	}
	defer eye.Close()
	if id == "page" {
		if err := k.paceBook(); err != nil {
			return nil, err
		}
		defer os.Remove(filepath.Join(k.Root, "cache", paceBookName))
	}
	size := k.screenSize()
	if len(size) < 2 {
		return nil, errors.New("the screen size couldn’t be read")
	}
	var tries []paceTry
	why := ""
	for i := 0; i < times; i++ {
		if glass { // (looked at before each: the one before may have been too much)
			if err := touchAllowed(a); err != nil {
				return nil, err
			}
		}
		var act func(down, up paceMark) error
		quiet, limit := paceQuiet, paceLimit
		switch id {
		case "wake":
			if err := l.paceLock(); err != nil {
				return nil, err
			}
			w, ok := k.Dev.(interface{ Wake() error })
			if !ok {
				return nil, errors.New("this Kindle can’t be woken from here")
			}
			quiet = 2 * time.Second
			act = func(down, up paceMark) error { down(); return w.Wake() }
		case "start":
			// (the page keeps what is open, says yes, and kosd ends its browser: "fresh")
			quiet, limit = paceBoot, 90*time.Second
			act = func(down, up paceMark) error { down(); k.memAsk(wall(), pageMB(), "must"); return nil }
		default:
			r, err := ask("ready", 40*time.Second)
			if err != nil {
				return nil, fmt.Errorf("try %d of %q: %v", i+1, id, err)
			}
			if r.None != "" {
				why = r.None
			}
			if r.Wide <= 0 {
				r.Wide = float64(size[0])
			}
			f := float64(size[0]) / r.Wide
			pts, ms := [][2]float64{{r.X * f, r.Y * f}}, 60*time.Millisecond
			if len(r.To) == 2 {
				pts, ms = append(pts, [2]float64{r.To[0] * f, r.To[1] * f}), 300*time.Millisecond
			}
			act = func(down, up paceMark) error { return l.pageTouch(pts, ms, size, down, up) }
			if glass {
				act = func(down, up paceMark) error { return k.paceTouch(pts, ms, size, down, up) }
			}
		}
		if why != "" {
			break
		}
		if err := paceSettle(eye, paceStill, 25*time.Second); err != nil {
			return nil, fmt.Errorf("before try %d of %q: %v", i+1, id, err)
		}
		t, err := paceWatch(eye, act, quiet, limit)
		if err != nil {
			return nil, err
		}
		tries = append(tries, t)
	}
	if id != "wake" && id != "start" {
		_, _ = ask("done", 20*time.Second)
	}
	out := paceSum(tries)
	if glass {
		out["by"] = "glass"
	}
	out["id"], out["tries"], out["build"], out["at"] = id, tries, k.build(), k.now().Format("2006-01-02 15:04")
	if why != "" {
		out["none"] = why
	}
	return out, nil
}

// pageTouch lets the page itself do what a finger does there; it says when.
func (l *Lab) pageTouch(pts [][2]float64, d time.Duration, screen []int, down, up paceMark) error {
	raw, err := l.shell(map[string]any{"op": "touch", "points": pts, "ms": d.Milliseconds(), "screen": screen}, d+10*time.Second)
	if err != nil {
		return err
	}
	var at struct{ Down, Up int64 }
	if json.Unmarshal(raw, &at) != nil || at.Down == 0 || at.Up == 0 {
		return errors.New("the page didn’t say when it touched")
	}
	down(time.UnixMilli(at.Down))
	up(time.UnixMilli(at.Up))
	return nil
}

// screenCrashes: how often the Kindle's screen server has ended by itself since the Kindle
// started, as Amazon's own watcher counts it (x_monitor: "RESTART_LIMIT=5, REBOOT_LIMIT=1",
// after which it restarts the Kindle).
func screenCrashes() int {
	b, err := os.ReadFile(sysRoot + "/var/run/upstart/x.restarts")
	if err != nil {
		return 0
	}
	n, _ := strconv.Atoi(regexp.MustCompile(`\d+`).FindString(string(b)))
	return n
}

// touchAllowed refuses a real touch while the screen server has crashed too often for another
// one: the Kindle would restart, and that is its owner's to say (sure=1).
const touchCrashes = 3

func touchAllowed(a map[string]any) error {
	if n := screenCrashes(); n >= touchCrashes && argNum(a, "sure", 0) != 1 {
		return fmt.Errorf("the Kindle’s screen server has crashed %d times since the Kindle started, and after a few more the Kindle restarts itself: no real touches (sure=1 does it all the same; shell op=tap needs none)", n)
	}
	return nil
}

// paceLock locks the Kindle and leaves it awake (as `lab lock stay=1`).
func (l *Lab) paceLock() error {
	_, _, err := l.labDo(labJob{Cmd: "lock"}, map[string]any{"stay": 1.0})
	return err
}

// The book whose pages are turned: words of our own, made for the occasion and taken away
// after it, so that no book of the owner's gets a new place, and no day a page they didn't read.
const paceBookName = "pace-book.txt"

func (k *Kernel) paceBook() error {
	lines := []string{
		"The lamp in the harbour office was lit every evening at six, whether a ship was due or not.",
		"Nobody could say who had begun it, and nobody had ever asked for it to stop.",
		"On clear nights it could be seen from the hills, a small steady point below the darker line of the sea.",
		"The keeper wrote the hour in a book, turned the wick down a little, and sat by the window with his tea.",
		"When the wind came from the west the glass hummed, and he would lay two fingers against it until it was quiet.",
	}
	var b strings.Builder
	for ch := 1; ch <= 12; ch++ {
		fmt.Fprintf(&b, "Chapter %d\n\n", ch)
		for p := 0; p < 24; p++ {
			for i := 0; i < 4+p%3; i++ {
				b.WriteString(lines[(ch+p+i)%len(lines)])
				b.WriteByte(' ')
			}
			b.WriteString("\n\n")
		}
	}
	dir := filepath.Join(k.Root, "cache")
	if err := os.MkdirAll(dir, 0o755); err != nil {
		return err
	}
	return os.WriteFile(filepath.Join(dir, paceBookName), []byte(b.String()), 0o644)
}
