package main

// The simulator's Bluetooth: a service as Amazon's is taken to be, with a few things near it, so that
// the tile, the page and the tests have somebody to talk to. How the real one names and times things
// is learnt on the Kindle, step by step (docs/DEVICE-REPORT.md); this follows what was seen there.
//
//	POST /api/sim/bluetooth {how, addr?, factor?, minute?}   (tests; the simulator only)
//	  how: "reset" as it was first · "shy" the thing at addr answers nobody · "no" the service refuses
//	       everything · "silent" it doesn't answer · "reader" VoiceView is on · "stuck" it doesn't go on
//	       or off · "leaves" what is connected goes out of reach · "empty" nothing is near · "many" thirty are ·
//	       "sleep" the Kindle has slept and is unlocked: off, nobody was told, and the
//	       service doesn't answer in the first moment
//	  factor: how slow it is, and how long the kernel waits for it (0: at once); minute: how long one is (ms)
//	Answers {played}: how often a sound was played.

import (
	"context"
	"errors"
	"fmt"
	"net/http"
	"strings"
	"sync"
	"time"
)

type btPretend struct {
	mu        sync.Mutex
	on        bool
	how       string
	deaf      time.Time // until then it answers nobody
	shy       string
	paired    map[string]bool
	connected map[string]bool
	looked    time.Time
	slow      float64
	played    int
}

// (addresses that nobody has: the first half is kept for examples)
var btAround = []btThing{
	{Addr: "02:00:5E:10:00:01", Name: "Ada’s headphones", Kind: "sound"},
	{Addr: "02:00:5E:10:00:02", Name: "Kitchen speaker", Kind: "sound"},
	{Addr: "02:00:5E:10:00:03", Name: "Folding keyboard", Kind: "keys"},
	{Addr: "02:00:5E:10:00:04", Name: "No name", Kind: "other"},
}

func newBtPretend() *btPretend {
	return &btPretend{paired: map[string]bool{}, connected: map[string]bool{}, slow: 1}
}

func (p *btPretend) after(ms int, fn func()) {
	d := time.Duration(float64(ms)*p.slow) * time.Millisecond
	if d == 0 {
		p.mu.Lock()
		defer p.mu.Unlock()
		fn()
		return
	}
	time.AfterFunc(d, func() {
		p.mu.Lock()
		defer p.mu.Unlock()
		fn()
	})
}

func (p *btPretend) is() (how, shy string) {
	p.mu.Lock()
	defer p.mu.Unlock()
	return p.how, p.shy
}

func (p *btPretend) State() (int, error) {
	p.mu.Lock()
	defer p.mu.Unlock()
	switch {
	case p.how == "silent" || time.Now().Before(p.deaf):
		return 0, errors.New("no answer")
	case !p.on:
		return 0, nil
	case len(p.connected) > 0:
		return 2, nil
	}
	return 1, nil
}

func (p *btPretend) Switch(on bool) error {
	how, _ := p.is()
	if how == "no" {
		return errors.New("refused")
	}
	if how != "stuck" {
		p.after(700, func() {
			p.on = on
			if !on {
				p.connected = map[string]bool{}
			}
		})
	}
	return nil
}

func (p *btPretend) Look() error {
	if how, _ := p.is(); how == "no" {
		return errors.New("refused")
	}
	p.mu.Lock()
	p.looked = time.Now()
	p.mu.Unlock()
	return nil
}

func (p *btPretend) around() []btThing {
	switch p.how {
	case "empty":
		return nil
	case "many":
		l := append([]btThing{}, btAround...)
		for i := 5; i <= 30; i++ {
			l = append(l, btThing{Addr: fmt.Sprintf("02:00:5E:10:00:%02X", i), Name: fmt.Sprintf("A speaker with a name that goes on for much longer than a line has room for, number %d", i), Kind: "sound"})
		}
		return l
	}
	return btAround
}

func (p *btPretend) List(what string) []btThing {
	p.mu.Lock()
	defer p.mu.Unlock()
	if !p.on || p.how == "silent" {
		return nil
	}
	var out []btThing
	since := float64(time.Since(p.looked).Milliseconds())
	for i, t := range p.around() {
		if what == "Paired" && p.paired[t.Addr] || what == "Connected" && p.connected[t.Addr] ||
			what == "Discovered" && !p.looked.IsZero() && since >= float64(600+400*min(i, 6))*p.slow {
			out = append(out, t)
		}
	}
	return out
}

func (p *btPretend) Ask(what, addr string) error {
	how, shy := p.is()
	if how == "no" {
		return errors.New("refused")
	}
	if strings.EqualFold(shy, addr) {
		return nil // (asked; nobody answers)
	}
	p.after(900, func() {
		switch what {
		case "Bond":
			p.paired[addr] = true
		case "Unbond":
			delete(p.paired, addr)
			delete(p.connected, addr)
		case "Connect": // (one at a time, as a Kindle has one voice)
			p.connected = map[string]bool{addr: true}
		case "Disconnect":
			delete(p.connected, addr)
		}
	})
	return nil
}

func (p *btPretend) Play(ctx context.Context, _ string) error {
	how, _ := p.is()
	if how == "no" {
		return errors.New("refused")
	}
	p.mu.Lock()
	d := time.Duration(1200*p.slow) * time.Millisecond
	p.played++
	p.mu.Unlock()
	select {
	case <-ctx.Done():
	case <-time.After(d):
	}
	return nil
}

func (p *btPretend) Shut() string {
	if how, _ := p.is(); how == "reader" {
		return btReaderOn
	}
	return ""
}

// play sets how the stand-in behaves.
func (p *btPretend) play(how, addr string, factor *float64) error {
	p.mu.Lock()
	defer p.mu.Unlock()
	if factor != nil {
		p.slow = *factor
	}
	switch how {
	case "reset":
		p.on, p.how, p.shy, p.looked, p.played = false, "", "", time.Time{}, 0
		p.paired, p.connected = map[string]bool{}, map[string]bool{}
	case "leaves":
		p.connected = map[string]bool{}
	case "sleep":
		p.on, p.connected, p.deaf = false, map[string]bool{}, time.Now().Add(400*time.Millisecond)
	case "shy":
		p.shy = addr
	case "no", "silent", "reader", "stuck", "empty", "many", "":
		p.how = how
	default:
		return errors.New("no such way: " + how)
	}
	return nil
}

func (k *Kernel) simBluetoothRoutes(mux *routeMux) {
	mux.HandleFunc("/api/sim/bluetooth", func(w http.ResponseWriter, r *http.Request) {
		p, ok := k.Bluetooth.door.(*btPretend)
		if !ok {
			writeErr(w, 404, errors.New("the simulator only"))
			return
		}
		var in struct {
			How, Addr string
			Factor    *float64
			Minute    int
		}
		if err := readJSON(r, &in); err != nil {
			writeErr(w, 400, err)
			return
		}
		if err := p.play(in.How, in.Addr, in.Factor); err != nil {
			writeErr(w, 400, err)
			return
		}
		if in.How == "reset" {
			_ = k.KV.Delete("bluetooth", "things")
			k.Bluetooth.mu.Lock()
			k.Bluetooth.st = btState{}
			k.Bluetooth.mu.Unlock()
		}
		k.Bluetooth.hurry(in.Factor, in.Minute, in.How == "reset")
		if in.How == "sleep" {
			k.Lock.react("unlock")
		} else {
			k.Bluetooth.publish()
		}
		p.mu.Lock()
		n := p.played
		p.mu.Unlock()
		writeJSON(w, map[string]any{"ok": true, "played": n})
	})
}

// hurry: the kernel's own waits, shortened as the stand-in's are.
func (b *Bluetooth) hurry(factor *float64, minute int, usual bool) {
	b.mu.Lock()
	defer b.mu.Unlock()
	if usual {
		b.t = btUsual
	}
	if factor != nil {
		least := func(d time.Duration, no int) time.Duration {
			return max(time.Duration(float64(d)**factor), time.Duration(no)*time.Millisecond)
		}
		b.t = btTimes{least(btUsual.tick, 50), least(btUsual.onMost, 1500), least(btUsual.lookFor, 800), least(btUsual.bondMost, 1500), b.t.minute}
	}
	if minute > 0 {
		b.t.minute = time.Duration(minute) * time.Millisecond
	}
}
