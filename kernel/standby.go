package main

// Standby while charging, and who keeps the Kindle awake.
//
// With the "standby" setting on ({on, after}), a Kindle on the charger stays
// awake: the shell shows its desk clock (shell.js, KOS.standby) after `after`
// minutes untouched. The kernel's part is the staying awake.
//
// Several things can want the Kindle awake at once (an alarm, standby): each
// holds it under its own name (Awake), and powerd's preventScreenSaver is on
// while anyone holds it, so one letting go doesn't wake-lock the other off.

import (
	"context"
	"errors"
	"net/http"
	"sort"
	"time"
)

type awakeHolds struct {
	by map[string]bool
	on bool
}

// Awake holds (on) or lets go of (off) the Kindle awake for `who`.
func (k *Kernel) Awake(who string, on bool) {
	k.awakeMu.Lock()
	defer k.awakeMu.Unlock()
	if k.awake.by == nil {
		k.awake.by = map[string]bool{}
	}
	if on {
		k.awake.by[who] = true
	} else {
		delete(k.awake.by, who)
	}
	want := len(k.awake.by) > 0
	if want != k.awake.on {
		k.awake.on = want
		_ = k.Dev.PreventSleep(want)
	}
}

// awakeBy lists who holds the Kindle awake (sorted).
func (k *Kernel) awakeBy() []string {
	k.awakeMu.Lock()
	defer k.awakeMu.Unlock()
	out := []string{}
	for w := range k.awake.by {
		out = append(out, w)
	}
	sort.Strings(out)
	return out
}

// standbyCheck holds the Kindle awake while standby is on and it is on its
// charger. Full, it says it isn't charging, with the cable still in: the desk
// clock went away then (found on the Kindle, 25 Dec 2026).
func (k *Kernel) standbyCheck() bool {
	on := k.Settings.Bool("standby.on", false) && k.Dev.Status().Plugged
	k.Awake("standby", on)
	return on
}

// selftestAwake holds the Kindle awake while a self-test is running: a run
// takes from a quarter of an hour to five hours and nobody touches the
// screen meanwhile, so the Kindle fell asleep ten minutes in unless Remote
// testing happened to be on (and a night's run outlives its four hours). A
// run is "running" while its sandbox was asked something in the last
// selftestBusy; a run that died lets go by itself.
func (k *Kernel) selftestAwake() bool {
	sb := k.sandbox()
	on := sb != nil && time.Since(time.Unix(sb.last.Load(), 0)) < selftestBusy
	k.Awake("selftest", on)
	return on
}

func (k *Kernel) runStandby(ctx context.Context) {
	t := time.NewTicker(20 * time.Second)
	defer t.Stop()
	for {
		k.standbyCheck()
		k.selftestAwake()
		select {
		case <-ctx.Done():
			return
		case <-k.standbyPoke:
		case <-t.C:
		}
	}
}

func (k *Kernel) pokeStandby() {
	select {
	case k.standbyPoke <- struct{}{}:
	default:
	}
}

// simCharger is the simulator's device (also inside the self-test's recorder).
type simCharger interface{ SetCharging(on, full bool) }

func (k *Kernel) simCharger() simCharger {
	var d Device = k.Dev
	if rd, ok := d.(*recDevice); ok {
		d = rd.Device
	}
	c, _ := d.(simCharger)
	return c
}

// SetCharging: full, the cable stays in and nothing charges any more.
func (d *SimDevice) SetCharging(on, full bool) {
	d.mu.Lock()
	d.st.Charging, d.st.Plugged = on && !full, on
	d.mu.Unlock()
}

func (k *Kernel) standbyRoutes(mux *routeMux) {
	// GET: is it charging, is standby holding it awake, and who holds it.
	mux.HandleFunc("/api/standby", func(w http.ResponseWriter, r *http.Request) {
		st := k.Dev.Status()
		writeJSON(w, map[string]any{"charging": st.Charging, "plugged": st.Plugged, "on": k.standbyCheck(), "awake": k.awakeBy()})
	})
	// The simulator only: plug the charger in {on: true} or out; {on: true,
	// full: true}: in, and the battery is full.
	mux.HandleFunc("/api/sim/storage", func(w http.ResponseWriter, r *http.Request) { // {freeMB}; 0: as usual
		dev := k.Dev
		if rec, ok := dev.(*recDevice); ok { // (the self-test's)
			dev = rec.Device
		}
		d, ok := dev.(*SimDevice)
		if !ok {
			writeErr(w, 404, errors.New("only in the simulator"))
			return
		}
		var in struct{ FreeMB int64 }
		if r.Method != http.MethodPost {
			writeErr(w, 405, errors.New("POST only"))
			return
		}
		if err := readJSON(r, &in); err != nil {
			writeErr(w, 400, err)
			return
		}
		if in.FreeMB <= 0 {
			in.FreeMB = simFreeMB
		}
		d.mu.Lock()
		d.st.FreeMB = in.FreeMB
		d.mu.Unlock()
		writeJSON(w, map[string]int64{"freeMB": in.FreeMB})
	})
	mux.HandleFunc("/api/sim/charging", func(w http.ResponseWriter, r *http.Request) {
		c := k.simCharger()
		if c == nil {
			writeErr(w, 404, errors.New("only in the simulator"))
			return
		}
		if r.Method != http.MethodPost {
			writeErr(w, 405, errors.New("POST only"))
			return
		}
		var in struct{ On, Full bool }
		if err := readJSON(r, &in); err != nil {
			writeErr(w, 400, err)
			return
		}
		c.SetCharging(in.On, in.Full)
		k.standbyCheck()
		k.publishStatus("")
		writeJSON(w, map[string]bool{"charging": in.On && !in.Full, "plugged": in.On})
	})
}

const simFreeMB = 9800 // what the simulated Kindle has free
