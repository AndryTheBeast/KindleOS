package main

import (
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"
)

// What the panel sent on the Kindle ("lab touchrec", 30 Dec 2026), and a swipe.
func TestGlass(t *testing.T) {
	var g glass
	got := ""
	out := func(do string, x, y int, at int64) { got += fmt.Sprintf("%s%d,%d@%d ", do, x, y, at) }
	for _, e := range [][4]int64{
		{0, 1, 0x14a, 1}, {0, 3, 0x39, 0}, {0, 3, 0x35, 944}, {0, 3, 0x36, 1362}, {0, 3, 0x30, 44}, {0, 0, 0, 0},
		{60, 3, 0x30, 62}, {60, 0, 0, 0}, // only how hard: no move
		{123, 1, 0x14a, 0}, {123, 3, 0x39, -1}, {123, 0, 0, 0},
		// the next at the same X, which the panel doesn't say again
		{300, 1, 0x14a, 1}, {300, 3, 0x39, 1}, {300, 3, 0x36, 1000}, {300, 0, 0, 0},
		{320, 3, 0x36, 900}, {320, 0, 0, 0},
		// a second finger comes and goes: nothing of it
		{330, 3, 0x2f, 1}, {330, 3, 0x39, 2}, {330, 3, 0x35, 10}, {330, 3, 0x36, 10}, {330, 0, 0, 0},
		{340, 3, 0x39, -1}, {340, 0, 0, 0},
		{350, 3, 0x2f, 0}, {350, 3, 0x36, 700}, {350, 0, 0, 0},
		// events were lost: a lift, and nothing hangs
		{360, 0, 3, 0},
		{400, 1, 0x14a, 1}, {400, 3, 0x39, 5}, {400, 3, 0x35, 5}, {400, 3, 0x36, 6}, {400, 0, 0, 0},
		{410, 1, 0x14a, 0}, {410, 0, 0, 0}, // a panel that sends no -1
	} {
		g.event(uint16(e[1]), uint16(e[2]), int32(e[3]), e[0], out)
	}
	want := "d944,1362@0 u944,1362@123 d944,1000@300 m944,900@320 m944,700@350 u944,700@360 d5,6@400 u5,6@410 "
	if got != want {
		t.Errorf("got  %s\nwant %s", got, want)
	}
}

func TestServerHeard(t *testing.T) {
	tail := "261230:084923 Xorg: W GestureEngine:Touch::Fail open keypad\n261230:084923 Xorg: W GestureEngine:Touch::Touch down X: 766 Y: 1167 (3324233667ms)\n261230:084923 Xorg: W GestureEngine:Touch::Touch up X: 825 Y: 850 (3324233965ms)\nX: cut"
	for at, want := range map[int64]bool{1798620563395: true, 1798620563380: true, 1798620563693: false, 1798620565988: false} {
		if yes, known := serverHeard(tail, at); yes != want || !known {
			t.Errorf("%d: %v %v, want %v", at, yes, known, want)
		}
	}
	if yes, known := serverHeard("nothing of touches here", 1798620563395); yes || known {
		t.Error("a log without presses")
	}
}

func fingerKernel(t *testing.T) (*Kernel, *fingerWatch, http.Handler) {
	t.Helper()
	was := []time.Duration{fingerRest, fingerWrote, fingerWait}
	fingerRest, fingerWrote, fingerWait = 40*time.Millisecond, 10*time.Millisecond, 300*time.Millisecond
	k := newTestKernel(t)
	f := k.Finger
	f.heard = func(int64) (bool, bool) { return false, true }
	f.ours = func() bool { return true }
	t.Cleanup(func() {
		time.Sleep(60 * time.Millisecond)
		fingerRest, fingerWrote, fingerWait = was[0], was[1], was[2]
	})
	return k, f, k.Routes()
}

// asked: the page's question that came since, or nil.
func lastEvent(k *Kernel, typ string, n int) any {
	k.Events.mu.Lock()
	defer k.Events.mu.Unlock()
	for i := len(k.Events.recent) - 1; i >= n && i >= 0; i-- {
		if k.Events.recent[i].Type == typ {
			return k.Events.recent[i].Data
		}
	}
	return nil
}

func TestFinger(t *testing.T) {
	k, f, h := fingerKernel(t)
	post := func(body string) map[string]any {
		w := httptest.NewRecorder()
		r := httptest.NewRequest("POST", "/api/system/finger", strings.NewReader(body))
		r.Header.Set("X-KOS-Token", k.Token)
		r.Header.Set("Content-Type", "application/json")
		h.ServeHTTP(w, r)
		var out map[string]any
		_ = json.Unmarshal(w.Body.Bytes(), &out)
		if w.Code != 200 {
			t.Fatalf("%s: %d %s", body, w.Code, w.Body)
		}
		return out
	}
	tap := func(x, y int) { post(fmt.Sprintf(`{"glass":[["d",%d,%d],["u",%d,%d]]}`, x, y, x, y)) }
	rest := func() { time.Sleep(90 * time.Millisecond) }
	is := func(want bool, what string) {
		t.Helper()
		if post(`{}`)["deaf"] != want {
			t.Fatalf("%s: deaf is %v", what, !want)
		}
	}

	// the server has them: the page isn't even asked
	f.heard = func(int64) (bool, bool) { return true, true }
	for range 5 {
		tap(10, 10)
	}
	rest()
	if lastEvent(k, "fingerAsk", 0) != nil {
		t.Error("the page was asked about presses that the server had")
	}
	// one that nobody had is nothing yet; two are a question
	f.heard = func(int64) (bool, bool) { return false, true }
	tap(10, 10)
	rest()
	if lastEvent(k, "fingerAsk", 0) != nil {
		t.Error("asked after one press")
	}
	tap(10, 10)
	rest()
	if lastEvent(k, "fingerAsk", 0) == nil {
		t.Fatal("two presses that nobody had, and the page isn't asked")
	}
	// the page had them (the log says nothing on some Kindles): all is well
	post(fmt.Sprintf(`{"heard":%d}`, time.Now().UnixMilli()))
	is(false, "the page had them")
	rest()
	// an answer nobody asked for changes nothing
	post(`{"heard":0}`)
	is(false, "an answer without a question")
	// the page had none: the screen is deaf, and what comes now goes to the page
	tap(1, 1)
	tap(2, 2)
	rest()
	post(`{"heard":0}`)
	is(true, "the page had none")
	if d, _ := lastEvent(k, "finger", 0).(map[string]any); d["deaf"] != true {
		t.Errorf("the page wasn't told: %v", d)
	}
	n := int64(post(`{}`)["last"].(float64))
	r := httptest.NewRequest("GET", "/api/system/finger?after=0", nil)
	go func() {
		time.Sleep(30 * time.Millisecond)
		f.feed("d", 500, 600, 1000)
		f.feed("m", 500, 590, 1010)
		f.feed("m", 500, 500, 1020)
		f.feed("u", 500, 500, 1030)
	}()
	got := ""
	for !strings.Contains(got, "u") {
		a := f.wait(r, n)
		for _, p := range a["points"].([]fingerPoint) {
			got += fmt.Sprintf("%s%d,%d ", p.Do, p.X, p.Y)
			n = p.N
		}
		if a["deaf"] != true {
			t.Fatal("not deaf any more?")
		}
	}
	if got != "d500,600 m500,500 u500,500 " && got != "d500,600 m500,590 m500,500 u500,500 " {
		t.Errorf("what the page gets: %q", got)
	}
	// somebody else's screen: nothing is handed over
	f.mu.Lock()
	f.front = time.Time{}
	f.mu.Unlock()
	f.ours = func() bool { return false }
	before := f.state()["last"]
	tap(3, 3)
	if f.state()["last"] != before {
		t.Error("a tap on another program's page went to KindleOS")
	}
	f.ours = func() bool { return true }
	// a new page is told
	ev := len(k.Events.recent)
	f.hello()
	if lastEvent(k, "finger", ev) == nil {
		t.Error("a new page isn't told")
	}
	// the server takes one again: over
	f.heard = func(int64) (bool, bool) { return true, true }
	tap(4, 4)
	rest()
	is(false, "the server is back")
	if a := f.wait(r, 0); a["deaf"] != false {
		t.Error("the page waits on")
	}
	// deaf once more, and a real press reaches the page
	f.heard = func(int64) (bool, bool) { return false, false }
	tap(1, 1)
	tap(2, 2)
	rest()
	post(`{"heard":5}`)
	is(true, "deaf again")
	post(`{"again":true}`)
	is(false, "a real press came")
	// a page that says nothing (it hangs): asked once more later, never deaf by itself
	tap(1, 1)
	tap(2, 2)
	rest()
	is(false, "no answer")
	time.Sleep(320 * time.Millisecond)
	ev = len(k.Events.recent)
	tap(5, 5)
	rest()
	if lastEvent(k, "fingerAsk", ev) == nil {
		t.Error("not asked again after a page that said nothing")
	}
	// in front of nobody's page nothing is concluded
	post(`{"again":true}`)
	f.ours = func() bool { return false }
	ev = len(k.Events.recent)
	tap(1, 1)
	tap(2, 2)
	rest()
	if lastEvent(k, "fingerAsk", ev) != nil {
		t.Error("asked about taps on another program")
	}
}
