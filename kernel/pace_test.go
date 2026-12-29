package main

import (
	"encoding/json"
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"testing"
	"time"
)

// pretendScreen is a panel whose rows change at set times after the finger came down.
type pretendScreen struct {
	mu    sync.Mutex
	rows  []uint32
	busy  bool // something on it moves by itself
	close int
	fail  bool
}

func (p *pretendScreen) Every() int   { return 6 }
func (p *pretendScreen) Close() error { p.mu.Lock(); defer p.mu.Unlock(); p.close++; return nil }
func (p *pretendScreen) Look() ([]uint32, error) {
	p.mu.Lock()
	defer p.mu.Unlock()
	if p.fail {
		return nil, errors.New("no screen")
	}
	if p.busy {
		p.rows[0]++
	}
	return append([]uint32(nil), p.rows...), nil
}
func (p *pretendScreen) draw(after time.Duration, rows ...int) {
	time.AfterFunc(after, func() {
		p.mu.Lock()
		defer p.mu.Unlock()
		for _, r := range rows {
			p.rows[r]++
		}
	})
}

func quickPace(t *testing.T) {
	a, b, c, d, e, f := paceStep, paceQuiet, paceLimit, paceGap, paceStill, paceFirst
	paceStep, paceQuiet, paceLimit, paceGap, paceStill, paceFirst = time.Millisecond, 250*time.Millisecond, 2*time.Second, 60*time.Millisecond, 40*time.Millisecond, 500*time.Millisecond
	t.Cleanup(func() { paceStep, paceQuiet, paceLimit, paceGap, paceStill, paceFirst = a, b, c, d, e, f })
}

func paceNear(got int64, want, by int64) bool { return got >= want-5 && got <= want+by }

// The first change and the last one are counted from the finger, two bursts are two, and the
// rows that changed are said in pixels.
func TestPaceWatch(t *testing.T) {
	quickPace(t)
	p := &pretendScreen{rows: make([]uint32, 200)}
	got, err := paceWatch(p, func(down, up paceMark) error {
		time.Sleep(30 * time.Millisecond) // (what comes before the finger is not counted)
		down()
		p.draw(60*time.Millisecond, 10, 11)
		p.draw(75*time.Millisecond, 12)
		p.draw(200*time.Millisecond, 10, 50)
		time.Sleep(20 * time.Millisecond)
		up()
		return nil
	}, paceQuiet, paceLimit)
	if err != nil {
		t.Fatal(err)
	}
	if !paceNear(got.First, 60, 60) || !paceNear(got.Rest, 200, 60) || got.Bursts != 2 || !paceNear(got.Up, 20, 40) || got.Cut {
		t.Fatalf("%+v", got)
	}
	if len(got.Rows) != 2 || got.Rows[0] != 60 || got.Rows[1] != 300 || got.Screen != 2 {
		t.Fatalf("rows %+v", got)
	}
	// nothing moved: it says so, and doesn't call it fast
	got, err = paceWatch(p, func(down, up paceMark) error { down(); up(); return nil }, paceQuiet, paceLimit)
	if err != nil || got.First != -1 || got.Rest != -1 || got.Bursts != 0 {
		t.Fatalf("nothing changed: %+v %v", got, err)
	}
	// what takes longer to begin than a rest lasts is waited for (Quick settings, 29 Dec 2026)
	got, err = paceWatch(p, func(down, up paceMark) error { down(); p.draw(380*time.Millisecond, 7); up(); return nil }, paceQuiet, paceLimit)
	if err != nil || !paceNear(got.First, 380, 60) || got.Bursts != 1 {
		t.Fatalf("a late first change: %+v %v", got, err)
	}
	// it never rests: ended, and marked
	paceLimit = 300 * time.Millisecond
	p.busy = true
	got, err = paceWatch(p, func(down, up paceMark) error { down(); up(); return nil }, paceQuiet, paceLimit)
	if err != nil || !got.Cut {
		t.Fatalf("a screen that never rests: %+v %v", got, err)
	}
	if err := paceSettle(p, paceStill, 200*time.Millisecond); err == nil || !strings.Contains(err.Error(), "doesn’t come to rest") {
		t.Fatalf("settle: %v", err)
	}
	p.busy, p.fail = false, true
	if _, err := paceWatch(p, func(down, up paceMark) error { return nil }, paceQuiet, paceLimit); err == nil {
		t.Fatal("a screen that can't be read")
	}
	if err := paceSettle(p, paceStill, time.Second); err == nil {
		t.Fatal("settle on a screen that can't be read")
	}
	p.fail = false
	if _, err := paceWatch(p, func(down, up paceMark) error { return errors.New("no glass") }, paceQuiet, paceLimit); err == nil || err.Error() != "no glass" {
		t.Fatalf("a finger that failed: %v", err)
	}
}

func TestPaceSum(t *testing.T) {
	s := paceSum([]paceTry{{First: 100, Rest: 400, Bursts: 1}, {First: 300, Rest: 900, Bursts: 3}, {First: 120, Rest: 500, Bursts: 1}, {First: -1, Rest: -1}})
	if s["first"] != int64(120) || s["firstWorst"] != int64(300) || s["rest"] != int64(500) || s["restWorst"] != int64(900) {
		t.Fatalf("%v", s)
	}
	if s := paceSum(nil); s["first"] != int64(-1) {
		t.Fatalf("%v", s)
	}
	if s := paceSum([]paceTry{{First: 100, Rest: 200}, {First: 200, Rest: 400}}); s["first"] != int64(150) {
		t.Fatalf("two tries: the middle of them: %v", s)
	}
}

// The whole of it: the shell says where, the finger goes there in the screen's own pixels, and
// the book for the page turns is made and taken away again.
func TestPaceCommand(t *testing.T) {
	quickPace(t)
	k, _ := labKernel(t)
	p := &pretendScreen{rows: make([]uint32, 200)}
	k.eye = p
	var at [][2]float64
	k.touchFor = func(pts [][2]float64, d time.Duration, down, up paceMark) error {
		at = append(at, pts...)
		down()
		p.draw(30*time.Millisecond, 3)
		up()
		return nil
	}
	book := filepath.Join(k.Root, "cache", paceBookName)
	var steps []string
	var byPage [][2]float64
	notSaid := false
	stop := answerShell(t, k, func(ev map[string]any) labReply {
		id, _ := ev["id"].(string)
		step, _ := ev["step"].(string)
		steps = append(steps, id+":"+step)
		switch {
		case ev["op"] == "touch":
			pts, _ := ev["points"].([][2]float64)
			byPage = append(byPage, pts...)
			steps = steps[:len(steps)-1]
			if notSaid {
				return labReply{OK: true, Data: json.RawMessage(`{"at":[100,50]}`)}
			}
			t0 := time.Now()
			p.draw(30*time.Millisecond, 3)
			time.Sleep(60 * time.Millisecond)
			return labReply{OK: true, Data: json.RawMessage(fmt.Sprintf(`{"down":%d,"up":%d}`, t0.UnixMilli(), t0.UnixMilli()+60))}
		case step == "list":
			return labReply{OK: true, Data: json.RawMessage(`{"names":["home","back"]}`)}
		case step == "done":
			return labReply{OK: true, Data: json.RawMessage(`{}`)}
		case id == "gone":
			return labReply{OK: true, Data: json.RawMessage(`{"none":"this Kindle has no such app"}`)}
		case id == "broken":
			return labReply{Error: "nothing to touch there"}
		case id == "scroll":
			return labReply{OK: true, Data: json.RawMessage(`{"x":100,"y":400,"to":[100,50],"w":536}`)}
		case id == "page":
			if b, err := os.ReadFile(book); err != nil || len(b) < 60000 || !strings.Contains(string(b), "Chapter 12") {
				return labReply{Error: "the book is not there"}
			}
		}
		return labReply{OK: true, Data: json.RawMessage(`{"x":100,"y":50,"w":536}`)}
	})
	defer stop()
	run := func(a map[string]any) (map[string]any, error) {
		v, _, err := k.Lab.labDo(labJob{Cmd: "pace"}, a)
		m, _ := v.(map[string]any)
		return m, err
	}
	r, err := run(map[string]any{})
	if err != nil || strings.Join(r["names"].([]string), " ") != "home back wake start" {
		t.Fatalf("the list: %v %v", r, err)
	}
	// the page's own finger, unless the glass is asked for: no real touch goes out
	r, err = run(map[string]any{"id": "home", "times": 2.0})
	if err != nil || len(r["tries"].([]paceTry)) != 2 || !paceNear(r["first"].(int64), 30, 60) || r["by"] != nil {
		t.Fatalf("by the page: %v %v", r, err)
	}
	if up := r["tries"].([]paceTry)[0].Up; up != 60 {
		t.Fatalf("the page's finger was lifted after %d ms", up)
	}
	if len(at) != 0 || len(byPage) != 2 || byPage[0] != [2]float64{200, 100} {
		t.Fatalf("the glass was touched at %v, the page at %v", at, byPage)
	}
	notSaid = true
	if _, err = run(map[string]any{"id": "home", "times": 1.0}); err == nil || !strings.Contains(err.Error(), "didn’t say when") {
		t.Fatalf("a page that doesn't say when: %v", err)
	}
	notSaid = false
	if _, err = run(map[string]any{"id": "home", "times": 1.0, "by": "nose"}); err == nil {
		t.Fatal("by the nose")
	}
	steps = steps[:1]
	r, err = run(map[string]any{"id": "home", "times": 3.0, "by": "glass"})
	if err != nil || len(r["tries"].([]paceTry)) != 3 || !paceNear(r["first"].(int64), 30, 60) || r["by"] != "glass" {
		t.Fatalf("home: %v %v", r, err)
	}
	if len(at) != 3 || at[0] != [2]float64{200, 100} {
		t.Fatalf("the finger went to %v, not to the screen's own pixels", at)
	}
	if got := strings.Join(steps, " "); got != ":list home:ready home:ready home:ready home:done" {
		t.Fatalf("asked the shell: %s", got)
	}
	at = nil
	if _, err = run(map[string]any{"id": "scroll", "times": 1.0, "by": "glass"}); err != nil || len(at) != 2 || at[1] != [2]float64{200, 100} {
		t.Fatalf("a drag: %v %v", at, err)
	}
	if r, err = run(map[string]any{"id": "page", "times": 1.0}); err != nil || len(r["tries"].([]paceTry)) != 1 {
		t.Fatalf("a page: %v %v", r, err)
	}
	if _, err := os.Stat(book); err == nil {
		t.Fatal("the book for it is still there")
	}
	if r, err = run(map[string]any{"id": "gone", "times": 2.0}); err != nil || r["none"] != "this Kindle has no such app" || r["first"] != int64(-1) {
		t.Fatalf("what isn't there: %v %v", r, err)
	}
	if _, err = run(map[string]any{"id": "broken"}); err == nil || !strings.Contains(err.Error(), "nothing to touch there") {
		t.Fatalf("a shell that can't: %v", err)
	}
	if _, err = run(map[string]any{"id": "home", "times": 99.0}); err == nil {
		t.Fatal("ninety-nine tries")
	}
	if p.close == 0 {
		t.Fatal("the screen was not let go")
	}
	k.eye = nil
	if _, err = run(map[string]any{"id": "home", "times": 1.0}); err == nil {
		t.Fatal("the simulator has no panel to look at")
	}
}

// The Kindle's screen server crashed at a real touch, and Amazon's watcher restarts the Kindle
// after a few such ends: from the third on the lab touches no glass, unless told to.
func TestNoTouchAfterCrashes(t *testing.T) {
	k, s := newStandIn(t)
	if screenCrashes() != 0 || touchAllowed(nil) != nil {
		t.Fatal("a Kindle whose screen server never ended")
	}
	for said, want := range map[string]int{"2\n": 2, "RESTART=4\n": 4, "": 0, "x": 0} {
		s.file("/var/run/upstart/x.restarts", said)
		if n := screenCrashes(); n != want {
			t.Errorf("%q is %d crashes, want %d", said, n, want)
		}
		if err := touchAllowed(map[string]any{}); (err != nil) != (want >= touchCrashes) {
			t.Errorf("after %d crashes: %v", want, err)
		}
	}
	s.file("/var/run/upstart/x.restarts", "3")
	if touchAllowed(map[string]any{"sure": 1.0}) != nil {
		t.Error("its owner said yes")
	}
	k.Sim = false
	if n := k.Lab.facts()["screenCrashes"]; n != 3 {
		t.Errorf("the facts say %v", n)
	}
	k.eye = &pretendScreen{rows: make([]uint32, 200)}
	touched := false
	k.touchFor = func([][2]float64, time.Duration, paceMark, paceMark) error { touched = true; return nil }
	if _, err := k.Lab.pace(map[string]any{"id": "home", "times": 1.0, "by": "glass"}); err == nil || touched {
		t.Errorf("measured all the same: %v", err)
	}
}

// What kosd's own answers cost: the slow ones are listed, the quick ones and the long
// question for events are not.
func TestSlowRoutes(t *testing.T) {
	k := newTestKernel(t)
	if len(k.slowRoutes(50)) != 0 {
		t.Fatal("before anything was asked")
	}
	m := newRouteMux()
	k.routes = m
	m.time("/api/quick", time.Now())
	m.time("/api/slow", time.Now().Add(-80*time.Millisecond))
	m.time("/api/slow", time.Now())
	m.time("/api/slower", time.Now().Add(-200*time.Millisecond))
	m.time("/api/events", time.Now().Add(-25*time.Second))
	l := k.slowRoutes(50)
	if len(l) != 2 || l[0]["path"] != "/api/slower" || l[1]["path"] != "/api/slow" || l[1]["answers"] != 2 || l[1]["late"] != 1 {
		t.Fatalf("%v", l)
	}
	v, _, err := k.Lab.labDo(labJob{Cmd: "slow"}, map[string]any{"over": 100.0})
	if r := v.(map[string]any)["routes"].([]map[string]any); err != nil || len(r) != 1 {
		t.Fatalf("%v %v", v, err)
	}
}
