package main

// Bluetooth: headphones and speakers, through Amazon's own service and nothing else.
//
// The Kindle's Bluetooth is made for its screen reader, VoiceView. Its service (com.lab126.btfd, the
// program acsbtfd over btmanagerd) runs from the Kindle's start with Bluetooth off, and takes orders
// through lipc like everything of the Kindle's. What it offers was read on the owner's Kindle on
// 31 December 2026 (docs/DEVICE-REPORT.md, "stage E, step 1").
//
// The rules (the owner's; docs/NEXT-SESSION.md, "Hard limits"):
//   - Only that service's own properties. No system file, no driver, no chip, no program of anybody
//     else's; Amazon's programs are neither stopped nor replaced. What the service refuses is refused.
//   - VoiceView is never started. Two files say that it is wanted (btScreenReader): while one of them is
//     there a sound device that connects starts it, and with the second it comes back by itself after
//     every start of the Kindle. Then nothing here is done with Bluetooth, and it says why.
//   - Step by step, each with the owner's yes (setting bluetooth.step): 1 look, 2 on and off, 3 what is
//     near, 4 pair, 5 use. On a Kindle nothing of it is shown or done past the step that was allowed.
//     As it comes it is 2 since 0.5.0, marked "Experimental" (the owner, 31 December 2026: "You can put it as
//     experimental yes"): on and off were seen on a real Kindle, what comes after them never was.
//     The simulator has a stand-in (btPretend) and all five.
//   - What is near is a list to choose from and is not kept. Kept are the owner's own things: name, kind, when last.
//   - It is off as it comes, and goes off by itself with nothing connected (setting bluetooth.idleMinutes).
//
//	GET  /api/bluetooth   the state (btState)
//	POST /api/bluetooth   {on} | {look:true} | {pair|connect|disconnect|forget|test: address}
//	                      answers at once with the state, busy; the rest comes as events
//	                      {bell:true}: the bell, if somebody listens (Focus, at the end of a session)
//
// Events: "bluetooth" with the same state, at every change.

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"log"
	"net/http"
	"os"
	"os/exec"
	"regexp"
	"sort"
	"strings"
	"sync"
	"time"
)

const btService = "com.lab126.btfd"

// The steps (setting bluetooth.step).
const (
	btLook = 1 + iota
	btSwitch
	btSee
	btPair
	btUse
)

// btThing is one device. Kind: "sound", "keys" (a keyboard, a page turner, a gamepad) or "other".
type btThing struct {
	Addr string `json:"addr"`
	Name string `json:"name"`
	Kind string `json:"kind"`
	On   bool   `json:"on,omitempty"`   // connected
	Last int64  `json:"last,omitempty"` // connected last (ms)
}

type btState struct {
	Can    bool      `json:"can"`              // there is something to show
	Why    string    `json:"why,omitempty"`    // and why nothing can be done with it now
	Step   int       `json:"step"`             // how far it may go on this Kindle
	On     bool      `json:"on"`               //
	Busy   string    `json:"busy,omitempty"`   // "on", "off", "look", "pair", "connect", "disconnect", "forget", "test"
	About  string    `json:"about,omitempty"`  // the address it is busy with
	Wrong  string    `json:"wrong,omitempty"`  // what the last thing asked came to, if it went wrong
	Mine   []btThing `json:"mine"`             // the owner's things
	Near   []btThing `json:"near"`             // found just now
	Looked int64     `json:"looked,omitempty"` // when (ms)
	Idle   int       `json:"idle"`             // off by itself after so many minutes with nothing connected; 0: never
	Bell   bool      `json:"bell"`             // a timer, an alarm and Focus ring there too
	At     int64     `json:"at"`               // microseconds: of two answers the later one counts
}

// btDoor is Amazon's service, or its stand-in.
type btDoor interface {
	State() (int, error)         // 0 off, 1 on, 2 on and something connected
	Switch(on bool) error        // asked, not waited for
	Look() error                 // begins a search
	List(what string) []btThing  // "Paired", "Connected", "Discovered"
	Ask(what, addr string) error // "Bond", "Connect", "Disconnect", "Unbond": asked, not waited for
	Play(ctx context.Context, file string) error
	Shut() string // why nothing may be done now; "": nothing against it
}

type Bluetooth struct {
	k    *Kernel
	door btDoor

	opMu sync.Mutex // one thing at a time
	mu   sync.Mutex
	st   btState
	t    btTimes
	idle *time.Timer
	rest time.Duration // what it was set to
	said time.Time     // when something went wrong last
}

// btTimes are how long it waits. (Each kernel's own: the Self-test's sandbox lives in the same program as the
// real one, and is in more of a hurry.)
type btTimes struct {
	tick     time.Duration
	onMost   time.Duration // to go on or off
	lookFor  time.Duration // a search
	bondMost time.Duration // to pair, or to connect
	minute   time.Duration
}

var btUsual = btTimes{500 * time.Millisecond, 20 * time.Second, 15 * time.Second, 40 * time.Second, time.Minute}

// btWrongFor: so long it says what went wrong last. (An hour later "It didn't come on." is no news.)
const btWrongFor = time.Minute

func (b *Bluetooth) times() btTimes {
	b.mu.Lock()
	defer b.mu.Unlock()
	return b.t
}

var btAddr = regexp.MustCompile(`^(?i)[0-9a-f]{2}(:[0-9a-f]{2}){5}$`)

func newBluetooth(k *Kernel) *Bluetooth {
	b := &Bluetooth{k: k, t: btUsual}
	if k.Sim {
		b.door = newBtPretend()
	} else {
		b.door = btLipc{}
	}
	return b
}

// step is how far it may go here.
func (b *Bluetooth) step() int {
	return b.number("bluetooth.step", map[bool]int{true: btUse, false: btSwitch}[b.k.Sim], btLook, btUse)
}

// State is what is known, asked anew.
func (b *Bluetooth) State() btState {
	step := b.step()
	can := step >= btSwitch && b.k.Dev != nil && b.k.Dev.Status().Can.Bluetooth
	n, why, on := 0, "", false
	if can {
		why = b.door.Shut()
		var err error
		if n, err = b.door.State(); err != nil && why == "" {
			why = "The Kindle’s Bluetooth service doesn’t answer."
		}
		on = n > 0
	}
	var there []btThing
	if n == 2 {
		there = b.door.List("Connected")
	}
	b.mu.Lock()
	defer b.mu.Unlock()
	if on && b.idle != nil && b.rest != time.Duration(b.idleMinutes())*b.t.minute { // (another time was chosen since)
		go b.settle()
	}
	b.st.Step, b.st.Can, b.st.Why, b.st.On = step, can, why, on
	b.st.Idle, b.st.Bell, b.st.At = b.idleMinutes(), b.k.Settings.Bool("bluetooth.bell", true), time.Now().UnixMicro()
	b.st.Mine = b.mine(there)
	if b.st.Wrong != "" && time.Since(b.said) > btWrongFor {
		b.st.Wrong = ""
	}
	if !on {
		b.st.Near = nil
		b.st.Looked = 0
	}
	return b.copyLocked()
}

func (b *Bluetooth) copyLocked() btState {
	s := b.st
	s.Mine, s.Near = append([]btThing{}, b.st.Mine...), append([]btThing{}, b.st.Near...)
	return s
}

func (b *Bluetooth) idleMinutes() int { return b.number("bluetooth.idleMinutes", 10, 0, 120) }

func (b *Bluetooth) number(path string, def, lo, hi int) int {
	if v, ok := b.k.Settings.Path(path).(float64); ok {
		def = int(v)
	}
	return clamp(def, lo, hi)
}

// kept are the owner's things as they were written down (kv bluetooth/things).
func (b *Bluetooth) kept() []btThing {
	var l []btThing
	_ = b.k.KV.GetInto("bluetooth", "things", &l)
	out := l[:0]
	for _, t := range l {
		if btAddr.MatchString(t.Addr) {
			t.On = false
			out = append(out, t)
		}
	}
	return out
}

// mine: the owner's things, what is connected first, then by when they were last.
func (b *Bluetooth) mine(there []btThing) []btThing {
	l := b.kept()
	for i := range l {
		for _, t := range there {
			l[i].On = l[i].On || strings.EqualFold(t.Addr, l[i].Addr)
		}
	}
	sort.SliceStable(l, func(i, j int) bool {
		if l[i].On != l[j].On {
			return l[i].On
		}
		return l[i].Last > l[j].Last
	})
	return l
}

func (b *Bluetooth) keep(t btThing) {
	l := b.kept()
	for i := range l {
		if strings.EqualFold(l[i].Addr, t.Addr) {
			l = append(l[:i], l[i+1:]...)
			break
		}
	}
	t.On, t.Last = false, time.Now().UnixMilli()
	b.write(append([]btThing{t}, l...))
}

func (b *Bluetooth) write(l []btThing) {
	raw, err := json.Marshal(l)
	if err == nil {
		err = b.k.KV.Put("bluetooth", "things", raw)
	}
	if err != nil {
		log.Printf("bluetooth: %v", err)
	}
}

// Woke: the Kindle has slept. Amazon's service turns Bluetooth off for the sleep and leaves it off (it brings
// it back for its screen reader alone; seen on the Kindle, 31 December 2026), and tells nobody that KindleOS
// listens to: the tile stood black over a Bluetooth that was off. Left off: whoever wants it turns it on.
// Called when it is unlocked, not at each wake-up: locked, it wakes every minute for its clock, and the service
// doesn't answer before the Kindle is wholly up. Asked in that moment, the page said "doesn't answer" from then on.
func (b *Bluetooth) Woke() {
	b.mu.Lock()
	was, most := b.st.On, b.t.onMost
	b.mu.Unlock()
	if was {
		go func() {
			b.until(most, func() bool { _, err := b.door.State(); return err == nil })
			b.publish()
		}()
	}
}

func (b *Bluetooth) publish() { b.k.Events.Publish("bluetooth", b.State()) }

// begin takes the turn for one thing asked; false: another one goes on.
func (b *Bluetooth) begin(what, addr string) bool {
	if !b.opMu.TryLock() {
		return false
	}
	b.mu.Lock()
	b.st.Busy, b.st.About, b.st.Wrong = what, addr, ""
	b.mu.Unlock()
	return true
}

func (b *Bluetooth) end(err error) {
	b.mu.Lock()
	what := b.st.Busy
	b.st.Busy, b.st.About, b.st.Wrong = "", "", ""
	if err != nil {
		b.st.Wrong, b.said = err.Error(), time.Now()
	}
	b.mu.Unlock()
	b.opMu.Unlock()
	if err != nil {
		log.Printf("bluetooth: %s: %v", what, err) // (never whose: the names are the owner's)
	}
	b.settle()
	b.publish()
}

// until asks again and again whether it has come to be.
func (b *Bluetooth) until(most time.Duration, ok func() bool) bool {
	tick := b.times().tick
	for end := time.Now().Add(most); ; {
		if ok() {
			return true
		}
		if time.Now().After(end) {
			return false
		}
		time.Sleep(tick)
	}
}

// settle arms "off by itself with nothing connected" anew. ("Never" looks again all the same, for the setting
// may be another one by then.)
func (b *Bluetooth) settle() {
	b.mu.Lock()
	defer b.mu.Unlock()
	if b.idle != nil {
		b.idle.Stop()
	}
	b.rest = time.Duration(b.idleMinutes()) * b.t.minute
	wait := b.rest
	if wait == 0 {
		wait = 10 * b.t.minute
	}
	b.idle = time.AfterFunc(wait, func() {
		n, err := b.door.State()
		switch {
		case err != nil || n == 0: // off already, or nothing to be known: the next thing asked arms it again
		case n == 2 || b.idleMinutes() == 0:
			b.settle() // it is in use, or to stay: another look later
		case b.begin("off", ""):
			b.end(b.turn(false))
		}
	})
}

func (b *Bluetooth) turn(on bool) error {
	if n, err := b.door.State(); err == nil && (n > 0) == on {
		return nil
	}
	if err := b.door.Switch(on); err != nil {
		return errors.New("The Kindle’s Bluetooth service said no.")
	}
	if !b.until(b.times().onMost, func() bool { n, err := b.door.State(); return err == nil && (n > 0) == on }) {
		return errors.New(map[bool]string{true: "It didn’t come on.", false: "It didn’t go off."}[on])
	}
	return nil
}

func (b *Bluetooth) look() error {
	if err := b.door.Look(); err != nil {
		return errors.New("The Kindle’s Bluetooth service said no.")
	}
	was := -1
	b.until(b.times().lookFor, func() bool { // (each thing is on the page as it is found)
		b.near()
		b.mu.Lock()
		n := len(b.st.Near)
		b.mu.Unlock()
		if n != was {
			was = n
			b.publish()
		}
		return false
	})
	return nil
}

// near: what was found, without what is the owner's already.
func (b *Bluetooth) near() {
	have := map[string]bool{}
	for _, t := range b.kept() {
		have[strings.ToLower(t.Addr)] = true
	}
	var out []btThing
	for _, t := range b.door.List("Discovered") {
		if a := strings.ToLower(t.Addr); !have[a] {
			have[a] = true
			out = append(out, t)
		}
	}
	b.mu.Lock()
	b.st.Near, b.st.Looked = out, time.Now().UnixMilli()
	b.mu.Unlock()
}

func (b *Bluetooth) find(addr string) (btThing, bool) {
	b.mu.Lock()
	l := append([]btThing{}, b.st.Near...)
	b.mu.Unlock()
	for _, t := range append(l, b.kept()...) {
		if strings.EqualFold(t.Addr, addr) {
			return t, true
		}
	}
	return btThing{}, false
}

func hasThing(l []btThing, addr string) bool {
	for _, t := range l {
		if strings.EqualFold(t.Addr, addr) {
			return true
		}
	}
	return false
}

func (b *Bluetooth) do(what string, t btThing) error {
	connected := func() bool { return hasThing(b.door.List("Connected"), t.Addr) }
	switch what {
	case "pair", "connect":
		if what == "pair" {
			if err := b.door.Ask("Bond", t.Addr); err != nil {
				return errors.New("The Kindle’s Bluetooth service said no.")
			}
			if !b.until(b.times().bondMost, func() bool { return hasThing(b.door.List("Paired"), t.Addr) || connected() }) {
				return fmt.Errorf("%s didn’t answer. Put it into pairing and hold it near the Kindle.", t.Name)
			}
			b.keep(t)
			b.mu.Lock()
			b.st.Near = dropThing(b.st.Near, t.Addr)
			b.mu.Unlock()
			b.publish()
		}
		if connected() { // (some do so by themselves once they are paired)
			b.keep(t)
			return nil
		}
		if err := b.door.Ask("Connect", t.Addr); err != nil {
			return errors.New("The Kindle’s Bluetooth service said no.")
		}
		if !b.until(b.times().bondMost, connected) {
			return fmt.Errorf("%s didn’t answer. Is it switched on, near, and not connected to something else?", t.Name)
		}
		b.keep(t)
	case "disconnect":
		if err := b.door.Ask("Disconnect", t.Addr); err != nil {
			return errors.New("The Kindle’s Bluetooth service said no.")
		}
		if !b.until(b.times().onMost, func() bool { return !connected() }) {
			return fmt.Errorf("%s is still connected.", t.Name)
		}
	case "forget":
		if err := b.door.Ask("Unbond", t.Addr); err != nil {
			return errors.New("The Kindle’s Bluetooth service said no.")
		}
		if !b.until(b.times().onMost, func() bool { return !hasThing(b.door.List("Paired"), t.Addr) }) {
			return fmt.Errorf("The Kindle still knows %s.", t.Name)
		}
		b.write(dropThing(b.kept(), t.Addr))
	case "test":
		file, err := b.k.bell()
		if err != nil {
			return errors.New("The sound couldn’t be made: " + err.Error())
		}
		ctx, cancel := context.WithTimeout(context.Background(), 15*time.Second)
		defer cancel()
		if err := b.door.Play(ctx, file); err != nil {
			return errors.New("The Kindle couldn’t play it.")
		}
	}
	return nil
}

// Ring plays the bell to whoever listens through Bluetooth, and says whether anybody did. It comes beside what
// the screen shows and never in its place: a timer, an alarm and Focus are seen as ever.
func (b *Bluetooth) Ring() bool {
	if b == nil || b.step() < btUse || !b.k.Settings.Bool("bluetooth.bell", true) || b.door.Shut() != "" {
		return false
	}
	if n, err := b.door.State(); err != nil || n != 2 {
		return false
	}
	file, err := b.k.bell()
	if err != nil {
		return false
	}
	ctx, cancel := context.WithTimeout(context.Background(), 15*time.Second)
	defer cancel()
	return b.door.Play(ctx, file) == nil
}

func dropThing(l []btThing, addr string) []btThing {
	out := make([]btThing, 0, len(l))
	for _, t := range l {
		if !strings.EqualFold(t.Addr, addr) {
			out = append(out, t)
		}
	}
	return out
}

// btNeeds is the step each thing asked belongs to.
var btNeeds = map[string]int{"on": btSwitch, "off": btSwitch, "look": btSee, "pair": btPair, "connect": btPair, "disconnect": btPair, "forget": btPair, "test": btUse}

// Do begins what was asked and comes back at once.
func (b *Bluetooth) Do(what, addr string) (int, error) {
	st := b.State()
	switch {
	case !st.Can || st.Step < btNeeds[what]:
		return 409, errors.New("Not tried on this Kindle yet.")
	case st.Why != "":
		return 409, errors.New(st.Why)
	case what != "on" && what != "off" && !st.On:
		return 409, errors.New("Bluetooth is off.")
	}
	var t btThing
	if addr != "" || btNeeds[what] >= btPair {
		if !btAddr.MatchString(addr) {
			return 400, errors.New("no such address")
		}
		var ok bool
		if t, ok = b.find(addr); !ok {
			return 404, errors.New("It isn’t in the list any more. Look again.")
		}
	}
	if (what == "pair" || what == "connect") && t.Kind != "sound" {
		return 409, errors.New("KindleOS connects headphones and speakers only, so far.")
	}
	if what == "test" && !hasThing(b.door.List("Connected"), addr) {
		return 409, fmt.Errorf("%s isn’t connected.", t.Name)
	}
	if !b.begin(what, t.Addr) {
		return 409, errors.New("One moment: it is still at the last thing.")
	}
	b.publish()
	go func() {
		var err error
		switch what {
		case "on", "off":
			err = b.turn(what == "on")
		case "look":
			err = b.look()
		default:
			err = b.do(what, t)
		}
		b.end(err)
	}()
	return 200, nil
}

func (k *Kernel) bluetoothRoutes(mux *routeMux) {
	mux.HandleFunc("/api/bluetooth", func(w http.ResponseWriter, r *http.Request) {
		if r.Method == http.MethodGet {
			writeJSON(w, k.Bluetooth.State())
			return
		}
		if r.Method != http.MethodPost {
			writeErr(w, 405, errors.New("GET or POST"))
			return
		}
		var in struct {
			On                                      *bool
			Look, Bell                              bool
			Pair, Connect, Disconnect, Forget, Test string
		}
		if err := readJSON(r, &in); err != nil {
			writeErr(w, 400, err)
			return
		}
		if in.Bell {
			go k.Bluetooth.Ring()
			writeJSON(w, map[string]any{"ok": true})
			return
		}
		var what, addr string
		n := 0
		one := func(w, a string, asked bool) {
			if asked {
				what, addr = w, a
				n++
			}
		}
		one("on", "", in.On != nil && *in.On)
		one("off", "", in.On != nil && !*in.On)
		one("look", "", in.Look)
		one("pair", in.Pair, in.Pair != "")
		one("connect", in.Connect, in.Connect != "")
		one("disconnect", in.Disconnect, in.Disconnect != "")
		one("forget", in.Forget, in.Forget != "")
		one("test", in.Test, in.Test != "")
		if n != 1 {
			writeErr(w, 400, errors.New("one thing at a time: on, look, pair, connect, disconnect, forget or test"))
			return
		}
		if code, err := k.Bluetooth.Do(what, addr); err != nil {
			writeErr(w, code, err)
			return
		}
		writeJSON(w, k.Bluetooth.State())
	})
}

// ---- Amazon's service ----

type btLipc struct{}

func (btLipc) State() (int, error) {
	v := lipcGet(btService, "BTstate")
	if v == "" {
		return 0, errors.New("no answer")
	}
	return lipcGetInt(btService, "BTstate"), nil
}

func (btLipc) set(prop, v string) error {
	out, err := run("lipc-set-prop", "-s", btService, prop, v)
	if err != nil {
		return fmt.Errorf("%s: %v: %s", prop, err, out)
	}
	return nil
}

// "on:mode". Mode 1 is the screen reader's: the service's own log has "prvSetBTEnable enter: enableMode: 1" and
// MODE_NONE_TO_MODE_ASR (step 2, 31 December 2026), and there is a "non-ASR" one whose number nobody has written
// down; the web knows "1:1" and "0:1" only. In mode 1 it turns on and off in a second, starts audiomgrd with it and
// stops it again, starts no VoiceView, and is off after a sleep. "0:1" also takes back what it noted ("ASR value = 0").
func (d btLipc) Switch(on bool) error {
	return d.set("BTenable", map[bool]string{true: "1:1", false: "0:1"}[on])
}

func (btLipc) Look() error { return lipcSetInt(btService, "triggerBTscan", 1) }

func (btLipc) List(what string) []btThing {
	out, err := run("lipc-hash-prop", "-n", btService, "List"+what)
	if err != nil {
		return nil
	}
	return btList(out)
}

func (d btLipc) Ask(what, addr string) error { return d.set(what, addr) }

func (btLipc) Play(ctx context.Context, file string) error {
	return exec.CommandContext(ctx, "mplay", file).Run()
}

// btScreenReader: the files that say VoiceView is wanted (read in the Kindle's own jobs asr_setup and asr_bt_reboot).
var btScreenReader = []string{"/var/local/IN_ASR_MODE", "/var/local/ASR_ON"}

const btReaderOn = "The Kindle’s screen reader, VoiceView, is on, and Bluetooth belongs to it then. Turn VoiceView off in the Kindle’s own settings first."

func (btLipc) Shut() string {
	for _, f := range btScreenReader {
		if _, err := os.Stat(sysRoot + f); err == nil {
			return btReaderOn
		}
	}
	if lipcGet(btService, "isAudibleAvailable") == "0" {
		return "Amazon has Bluetooth switched off on this Kindle: it isn’t registered, or there is none in its country."
	}
	return ""
}

// btList reads what lipc-hash-prop prints: things in braces, each "name = "text"" or "name = (number)". How
// the service names them is not written anywhere: whatever holds an address is a thing, and its name is
// what the word "name" is in. (To be set right by step 3.)
var (
	btField = regexp.MustCompile(`([A-Za-z_]\w*)\s*=\s*(?:"((?:[^"\\]|\\.)*)"|\(?(-?\d+)\)?)`)
	btInner = regexp.MustCompile(`\{[^{}]*\}`)
)

func btList(out string) []btThing {
	l := []btThing{}
	for _, one := range btInner.FindAllString(out, -1) {
		var t btThing
		for _, f := range btField.FindAllStringSubmatch(one, -1) {
			key, v := strings.ToLower(f[1]), f[2]
			switch {
			case btAddr.MatchString(v):
				t.Addr = v
			case strings.Contains(key, "name") && v != "":
				t.Name = strings.TrimSpace(strings.ReplaceAll(v, `\"`, `"`))
			case strings.Contains(key, "class") || strings.Contains(key, "type") || strings.Contains(key, "cod"):
				t.Kind = btKind(v + f[3])
			}
		}
		if t.Addr == "" {
			continue
		}
		if t.Name == "" {
			t.Name = "No name"
		}
		if t.Kind == "" {
			t.Kind = "sound" // (what its own search is for: DiscoverA2DP)
		}
		l = append(l, t)
	}
	return l
}

// btKind of a Bluetooth class of device: its major class is in bits 8 to 12 (4: sound, 5: keys and pointers).
func btKind(v string) string {
	n := 0
	if _, err := fmt.Sscanf(strings.TrimSpace(v), "%v", &n); err != nil {
		return ""
	}
	switch n >> 8 & 31 {
	case 4:
		return "sound"
	case 5:
		return "keys"
	case 0:
		return ""
	}
	return "other"
}
