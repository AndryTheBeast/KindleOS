package main

import (
	"context"
	"encoding/binary"
	"encoding/json"
	"net/http/httptest"
	"os"
	"strings"
	"testing"
	"time"
)

func btFast(k *Kernel) *btPretend {
	k.Bluetooth.t = btTimes{2 * time.Millisecond, 150 * time.Millisecond, 60 * time.Millisecond, 150 * time.Millisecond, time.Minute}
	p, _ := k.Bluetooth.door.(*btPretend)
	if p != nil {
		p.slow = 0
	}
	return p
}

func btAsk(t *testing.T, k *Kernel, method, body string) (int, btState, string) {
	t.Helper()
	mux := newRouteMux()
	k.bluetoothRoutes(mux)
	w := httptest.NewRecorder()
	mux.ServeHTTP(w, httptest.NewRequest(method, "/api/bluetooth", strings.NewReader(body)))
	var st btState
	var e struct{ Error string }
	_ = json.Unmarshal(w.Body.Bytes(), &st)
	_ = json.Unmarshal(w.Body.Bytes(), &e)
	return w.Code, st, e.Error
}

// btDone waits until it is at nothing, and says how it stands.
func btDone(t *testing.T, k *Kernel) btState {
	t.Helper()
	for i := 0; i < 2000; i++ {
		if st := k.Bluetooth.State(); st.Busy == "" {
			return st
		}
		time.Sleep(2 * time.Millisecond)
	}
	t.Fatal("it is busy for good")
	return btState{}
}

func btGive(t *testing.T, k *Kernel, body string) btState {
	t.Helper()
	if c, _, e := btAsk(t, k, "POST", body); c != 200 {
		t.Fatalf("%s: %d %s", body, c, e)
	}
	return btDone(t, k)
}

// TestBluetooth: everything it does, with the stand-in: on, look, pair, disconnect, connect, a sound, forget, off.
func TestBluetooth(t *testing.T) {
	k := newTestKernel(t)
	p := btFast(k)
	const phones, speaker, keys = "02:00:5E:10:00:01", "02:00:5E:10:00:02", "02:00:5E:10:00:03"

	c, st, _ := btAsk(t, k, "GET", "")
	if c != 200 || !st.Can || st.On || st.Step != btUse || len(st.Mine) != 0 || len(st.Near) != 0 || st.Idle != 10 {
		t.Fatalf("as it comes: %d %+v", c, st)
	}
	// off: nothing but "on" is taken
	for _, b := range []string{`{"look":true}`, `{"pair":"` + phones + `"}`, `{"test":"` + phones + `"}`} {
		if c, _, e := btAsk(t, k, "POST", b); c != 409 || e != "Bluetooth is off." {
			t.Errorf("off, %s: %d %q", b, c, e)
		}
	}
	for _, b := range []string{`{}`, `{"on":true,"look":true}`, `{"on":"yes"}`} {
		if c, _, _ := btAsk(t, k, "POST", b); c != 400 {
			t.Errorf("%s was taken: %d", b, c)
		}
	}
	if st = btGive(t, k, `{"on":true}`); !st.On || st.Wrong != "" {
		t.Fatalf("on: %+v", st)
	}
	if st = btGive(t, k, `{"look":true}`); len(st.Near) != 4 || st.Looked == 0 {
		t.Fatalf("near: %+v", st.Near)
	}
	// what is no sound is in the list, and isn't paired
	if c, _, e := btAsk(t, k, "POST", `{"pair":"`+keys+`"}`); c != 409 || !strings.Contains(e, "headphones and speakers only") {
		t.Errorf("a keyboard: %d %q", c, e)
	}
	for b, want := range map[string]int{`{"pair":"nobody"}`: 400, `{"pair":"02:00:5E:10:00:77"}`: 404, `{"pair":"02:00:5E:10:00:01; reboot"}`: 400} {
		if c, _, _ := btAsk(t, k, "POST", b); c != want {
			t.Errorf("%s: %d, not %d", b, c, want)
		}
	}
	st = btGive(t, k, `{"pair":"`+phones+`"}`)
	if len(st.Mine) != 1 || !st.Mine[0].On || st.Mine[0].Name != "Ada’s headphones" || st.Mine[0].Last == 0 || len(st.Near) != 3 || st.Wrong != "" {
		t.Fatalf("paired: %+v", st)
	}
	if btGive(t, k, `{"test":"`+phones+`"}`); p.played != 1 {
		t.Errorf("the bell was played %d times", p.played)
	}
	st = btGive(t, k, `{"pair":"`+speaker+`"}`)
	if len(st.Mine) != 2 || st.Mine[0].Name != "Kitchen speaker" || !st.Mine[0].On || st.Mine[1].On {
		t.Fatalf("the second one takes over: %+v", st.Mine)
	}
	if c, _, e := btAsk(t, k, "POST", `{"test":"`+phones+`"}`); c != 409 || !strings.Contains(e, "isn’t connected") {
		t.Errorf("a sound where nobody listens: %d %q", c, e)
	}
	if st = btGive(t, k, `{"disconnect":"`+speaker+`"}`); st.Mine[0].On || !st.On {
		t.Fatalf("let go: %+v", st)
	}
	if st = btGive(t, k, `{"connect":"`+phones+`"}`); st.Mine[0].Name != "Ada’s headphones" || !st.Mine[0].On {
		t.Fatalf("connected again, it comes first: %+v", st.Mine)
	}
	if st = btGive(t, k, `{"forget":"`+phones+`"}`); len(st.Mine) != 1 || st.Mine[0].Name != "Kitchen speaker" {
		t.Fatalf("forgotten: %+v", st.Mine)
	}
	// off: what was near is not kept, the owner's things are
	st = btGive(t, k, `{"on":false}`)
	if st.On || len(st.Near) != 0 || len(st.Mine) != 1 {
		t.Fatalf("off: %+v", st)
	}
	if raw, _ := k.KV.Get("bluetooth", "things"); strings.Contains(string(raw), "keyboard") || strings.Contains(string(raw), "headphones") {
		t.Errorf("kept: %s", raw)
	}
}

// TestBluetoothWrong: a service that refuses, is silent, doesn't move; a thing that doesn't answer; VoiceView; two at once.
func TestBluetoothWrong(t *testing.T) {
	k := newTestKernel(t)
	p := btFast(k)
	const phones = "02:00:5E:10:00:01"
	how := func(h string) { _ = p.play(h, phones, nil) }

	how("stuck")
	if st := btGive(t, k, `{"on":true}`); st.On || st.Wrong != "It didn’t come on." {
		t.Errorf("stuck: %+v", st)
	}
	k.Bluetooth.said = k.Bluetooth.said.Add(-2 * btWrongFor)
	if st := k.Bluetooth.State(); st.Wrong != "" {
		t.Errorf("two minutes later it still says %q", st.Wrong)
	}
	how("no")
	if st := btGive(t, k, `{"on":true}`); st.Wrong != "The Kindle’s Bluetooth service said no." {
		t.Errorf("refused: %+v", st)
	}
	how("silent")
	if c, _, e := btAsk(t, k, "POST", `{"on":true}`); c != 409 || !strings.Contains(e, "doesn’t answer") {
		t.Errorf("silent: %d %q", c, e)
	}
	how("reader")
	if c, _, e := btAsk(t, k, "POST", `{"on":true}`); c != 409 || !strings.Contains(e, "VoiceView") || p.on {
		t.Errorf("VoiceView: %d %q", c, e)
	}
	how("")
	if st := btGive(t, k, `{"on":true}`); !st.On || st.Wrong != "" {
		t.Fatalf("well again: %+v", st)
	}
	how("empty")
	if st := btGive(t, k, `{"look":true}`); len(st.Near) != 0 || st.Looked == 0 {
		t.Errorf("nothing near: %+v", st)
	}
	how("")
	btGive(t, k, `{"look":true}`)
	how("shy")
	if st := btGive(t, k, `{"pair":"`+phones+`"}`); len(st.Mine) != 0 || !strings.Contains(st.Wrong, "Ada’s headphones didn’t answer") {
		t.Errorf("shy: %+v", st)
	}
	// two at once: the second is told to wait
	p.mu.Lock()
	p.shy, p.slow = "", 1
	p.mu.Unlock()
	if c, st, _ := btAsk(t, k, "POST", `{"look":true}`); c != 200 || st.Busy != "look" {
		t.Errorf("looking: %d %+v", c, st)
	}
	if c, _, e := btAsk(t, k, "POST", `{"on":false}`); c != 409 || !strings.Contains(e, "still at the last thing") {
		t.Errorf("two at once: %d %q", c, e)
	}
	btDone(t, k)
}

// TestBluetoothRests: with nothing connected it goes off by itself, with something it stays, and 0 is never.
// After a sleep Amazon's service has it off, and says so to nobody: the pages hear it from the wake-up.
func TestBluetoothSleeps(t *testing.T) {
	k := newTestKernel(t)
	p := btFast(k)
	btGive(t, k, `{"on":true}`)
	btDone(t, k)
	k.Events.mu.Lock()
	since := k.Events.next
	k.Events.mu.Unlock()
	_ = p.play("sleep", "", nil)
	k.Bluetooth.t.onMost = 5 * time.Second
	k.Lock.react("unlock")
	if !k.Bluetooth.until(5*time.Second, func() bool {
		k.Events.mu.Lock()
		defer k.Events.mu.Unlock()
		for _, e := range k.Events.recent {
			if st, ok := e.Data.(btState); ok && e.ID >= since && !st.On {
				if st.Why != "" {
					t.Errorf("told too early: %q", st.Why)
				}
				return true
			}
		}
		return false
	}) {
		t.Fatal("awake again, and nobody heard that Bluetooth is off")
	}
}

func TestBluetoothRests(t *testing.T) {
	k := newTestKernel(t)
	p := btFast(k)
	k.Bluetooth.t.onMost, k.Bluetooth.t.minute = 5*time.Second, 3*time.Millisecond
	btGive(t, k, `{"on":true}`)
	if !k.Bluetooth.until(3*time.Second, func() bool { n, _ := p.State(); return n == 0 }) {
		t.Fatal("it stays on with nobody there")
	}
	btDone(t, k)
	_ = k.Settings.Merge(map[string]any{"bluetooth": map[string]any{"idleMinutes": 0.0}})
	btGive(t, k, `{"on":true}`)
	time.Sleep(80 * time.Millisecond)
	if n, _ := p.State(); n == 0 {
		t.Error("never, and it went off")
	}
	p.mu.Lock() // (first: the look that "never" goes on having would find nobody there, and another time chosen)
	p.connected["02:00:5E:10:00:01"] = true
	p.mu.Unlock()
	_ = k.Settings.Merge(map[string]any{"bluetooth": map[string]any{"idleMinutes": 1.0}})
	k.Bluetooth.settle()
	time.Sleep(80 * time.Millisecond)
	if n, _ := p.State(); n != 2 {
		t.Error("in use, and it went off")
	}
	p.play("leaves", "", nil)
	if !k.Bluetooth.until(3*time.Second, func() bool { n, _ := p.State(); return n == 0 }) {
		t.Error("what was connected has gone, and it stays on")
	}
}

// TestBluetoothKindle: on a Kindle nothing is asked past the step its owner allowed, VoiceView shuts it, and each
// order is the one word meant for it.
func TestBluetoothKindle(t *testing.T) {
	k, s := newStandIn(t)
	k.Bluetooth = newBluetooth(k)
	btFast(k)
	s.set("com.lab126.btfd.BTstate", "0")
	step := func(n float64) { _ = k.Settings.Merge(map[string]any{"bluetooth": map[string]any{"step": n}}) }
	k.Dev = NewKindleDevice(k.Root)
	s.calls()
	// as it comes on a Kindle: on and off, marked "Experimental" (0.5.0), and off until somebody turns it on
	if st := k.Bluetooth.State(); !st.Can || st.Step != btSwitch || st.On {
		t.Fatalf("as it comes on a Kindle: %+v", st)
	}
	step(1)
	if st := k.Bluetooth.State(); st.Can || st.Step != btLook {
		t.Fatalf("looking alone: %+v", st)
	}
	if c, _, _ := btAsk(t, k, "POST", `{"on":true}`); c != 409 {
		t.Errorf("switched on without a word: %d", c)
	}
	if got := s.calls(); strings.Contains(got, "lipc-set-prop") {
		t.Fatalf("something was set:\n%s", got)
	}
	step(2)
	if st := k.Bluetooth.State(); !st.Can || st.On {
		t.Fatalf("step 2: %+v", st)
	}
	for _, b := range []string{`{"look":true}`, `{"pair":"02:00:5E:10:00:01"}`, `{"test":"02:00:5E:10:00:01"}`} {
		if c, _, e := btAsk(t, k, "POST", b); c != 409 || e != "Not tried on this Kindle yet." {
			t.Errorf("step 2, %s: %d %q", b, c, e)
		}
	}
	// the stand-in's BTstate stays at 0: it says that it didn't come on
	s.calls()
	if st := btGive(t, k, `{"on":true}`); st.Wrong != "It didn’t come on." {
		t.Errorf("%+v", st)
	}
	s.called("lipc-set-prop -s com.lab126.btfd BTenable 1:1")
	s.set("com.lab126.btfd.BTstate", "1")
	s.calls()
	btGive(t, k, `{"on":false}`)
	s.called("lipc-set-prop -s com.lab126.btfd BTenable 0:1")
	// VoiceView
	for _, f := range btScreenReader {
		s.file(f, "")
		if c, _, e := btAsk(t, k, "POST", `{"on":true}`); c != 409 || !strings.Contains(e, "VoiceView") {
			t.Errorf("with %s: %d %q", f, c, e)
		}
		_ = os.Remove(s.sys + f)
	}
	s.set("com.lab126.btfd.isAudibleAvailable", "0")
	if st := k.Bluetooth.State(); !strings.Contains(st.Why, "Amazon has Bluetooth switched off") {
		t.Errorf("not registered: %+v", st)
	}
	if got := s.calls(); strings.Contains(got, "startVoiceView") {
		t.Error("VoiceView was started")
	}
}

func TestBluetoothList(t *testing.T) {
	got := btList(`{ [0] = { DEVICE_NAME = "Soft \"One\"", DEVICE_ADDR = "02:00:5E:10:00:01", CLASS = (2360324) }, [1] = { name = "Keys", addr = "02:00:5e:10:00:03", class = (1344) },
 [2] = { addr = "02:00:5E:10:00:09" }, [3] = { name = "without an address" } }`)
	if len(got) != 3 || got[0].Name != `Soft "One"` || got[0].Kind != "sound" || got[1].Kind != "keys" || got[2].Name != "No name" {
		t.Errorf("%+v", got)
	}
	if l := btList("lipc-hash-prop: no such property"); len(l) != 0 {
		t.Errorf("%+v", l)
	}
}

// TestBell: a whole sound file, neither silent nor cut off with a click.
func TestBell(t *testing.T) {
	b := bellWave()
	if string(b[:4]) != "RIFF" || string(b[8:16]) != "WAVEfmt " || int(binary.LittleEndian.Uint32(b[40:])) != len(b)-44 || int(binary.LittleEndian.Uint32(b[4:])) != len(b)-8 {
		t.Fatal("no whole WAV file")
	}
	most, last := 0, 0
	for i := 44; i+3 < len(b); i += 4 {
		l, r := int(int16(binary.LittleEndian.Uint16(b[i:]))), int(int16(binary.LittleEndian.Uint16(b[i+2:])))
		if l != r {
			t.Fatal("the two sides differ")
		}
		most, last = max(most, l, -l), l
	}
	if most < 15000 || most > 22000 || last > 200 || last < -200 {
		t.Errorf("loudest %d, ends at %d", most, last)
	}
	k := newTestKernel(t)
	p, err := k.bell()
	if err != nil {
		t.Fatal(err)
	}
	if st, err := os.Stat(p); err != nil || st.Size() != int64(len(b)) {
		t.Error("not written")
	}
	_ = k.Bluetooth.door.Play(context.Background(), p)
}
