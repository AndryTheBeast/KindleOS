package main

import (
	"encoding/json"
	"errors"
	"log"
	"math"
	"net/http"
	"os"
	"path/filepath"
	"sync"
	"time"
)

// Battery saver and battery history.
//
//   - Every 10 minutes the kernel records the charge in cache/battery.json
//     (kept for 48 hours; cache/ is never packaged or backed up). Settings
//     draws the last 24 hours as E-Ink bars.
//   - With batterySaver.enabled, Wi-Fi is turned off after
//     batterySaver.idleMinutes without use (never while charging). The shell
//     reports use with POST /api/system/activity. With
//     batterySaver.restoreWifi, the next use turns Wi-Fi back on, but only if
//     the saver was the one that turned it off.

const (
	sampleEvery = 10 * time.Minute
	keepSamples = 48 * time.Hour
)

// BatterySample is one point of the battery history.
type BatterySample struct {
	T    int64 `json:"t"` // unix seconds
	Pct  int   `json:"pct"`
	Chg  bool  `json:"chg"`
	Boot int64 `json:"b,omitempty"` // when the Kindle started: the same after a long gap, and it only slept
}

type Power struct {
	k    *Kernel
	path string
	now  func() time.Time // replaced in tests

	mu         sync.Mutex
	samples    []BatterySample
	lastSample time.Time
	lastActive time.Time
	offBySaver bool
	offAt      time.Time

	// batterylife.go: the battery in detail
	life      batteryLife
	lifePath  string
	lifeSaved time.Time
	look      *batteryLook     // the last minute's
	useSecs   map[string]int64 // seconds that aren't a whole minute yet
}

func NewPower(k *Kernel) *Power {
	p := &Power{k: k, path: filepath.Join(k.Root, "cache", "battery.json"), now: time.Now}
	p.lastActive = p.now()
	p.useSecs = map[string]int64{}
	p.loadLife()
	if b, err := os.ReadFile(p.path); err == nil {
		_ = json.Unmarshal(b, &p.samples)
	}
	if k.Sim && len(p.samples) == 0 {
		p.samples = simHistory(p.now(), k.Dev.Status().Battery)
	}
	if n := len(p.samples); n > 0 {
		p.lastSample = time.Unix(p.samples[n-1].T, 0)
	}
	return p
}

// simHistory fakes a believable last day for the simulator: a slow drain,
// with a charge in the night, ending at the current level.
func simHistory(now time.Time, pct int) []BatterySample {
	var out []BatterySample
	level := float64(pct)
	// Walk backwards from now in 10-minute steps.
	for i := 0; i < 24*6; i++ {
		t := now.Add(-time.Duration(i) * sampleEvery)
		hoursAgo := float64(i) / 6
		chg := hoursAgo >= 13 && hoursAgo < 15
		out = append(out, BatterySample{T: t.Unix(), Pct: clamp(int(math.Round(level)), 1, 100), Chg: chg})
		if chg {
			level -= 4 // going back in time while charging: lower before
		} else {
			level += 0.25 // going back while draining: higher before
		}
		if level > 100 {
			level = 100
		}
	}
	// Oldest first.
	for i, j := 0, len(out)-1; i < j; i, j = i+1, j-1 {
		out[i], out[j] = out[j], out[i]
	}
	return out
}

// Touch records that the user is using the Kindle.
func (p *Power) Touch() {
	p.mu.Lock()
	p.lastActive = p.now()
	restore := p.offBySaver && p.k.Settings.Bool("batterySaver.restoreWifi", true)
	if p.offBySaver {
		p.offBySaver = false
	}
	p.mu.Unlock()
	if restore {
		if err := p.k.Dev.SetWifi(true); err != nil {
			log.Printf("battery saver: wifi on: %v", err)
		}
		p.k.Events.Publish("system", p.k.Dev.Status())
	}
}

// ManualWifi is called when the user switches Wi-Fi themselves: from then on
// the saver doesn't undo their choice.
func (p *Power) ManualWifi() {
	p.mu.Lock()
	p.offBySaver = false
	p.lastActive = p.now()
	p.mu.Unlock()
}

func idleLimit(k *Kernel) time.Duration {
	m := int(k.Settings.Float("batterySaver.idleMinutes"))
	if m <= 0 {
		m = 15
	}
	return time.Duration(clamp(m, 1, 240)) * time.Minute
}

// Tick runs once a minute: sample the battery, then apply the saver.
func (p *Power) Tick() {
	st := p.k.Dev.Status()
	now := p.now()
	p.tickLife(st)

	p.mu.Lock()
	if p.lastSample.IsZero() || now.Sub(p.lastSample) >= sampleEvery-30*time.Second {
		p.samples = append(p.samples, BatterySample{T: now.Unix(), Pct: st.Battery, Chg: st.Plugged, Boot: bootAt(now.Unix(), st.Uptime)})
		cut := now.Add(-keepSamples).Unix()
		i := 0
		for i < len(p.samples) && p.samples[i].T < cut {
			i++
		}
		p.samples = p.samples[i:]
		p.lastSample = now
		b, _ := json.Marshal(p.samples)
		p.mu.Unlock()
		if err := writeFileAtomic(p.path, b, 0o644); err != nil {
			log.Printf("battery log: %v", err)
		}
		p.mu.Lock()
	}
	turnOff := p.k.Settings.Bool("batterySaver.enabled", false) && st.WifiOn && !st.Plugged && // (a full Kindle on its cable says it isn't charging)
		!p.offBySaver && now.Sub(p.lastActive) >= idleLimit(p.k) && !p.k.Lab.active() && // remote testing needs the Wi-Fi
		!(p.k.onlineOn() && p.k.Lock.isSaver()) // and so does new data while locked
	if turnOff {
		p.offBySaver = true
		p.offAt = now
	}
	p.mu.Unlock()

	if turnOff {
		log.Printf("battery saver: idle for %s, turning Wi-Fi off", idleLimit(p.k))
		if err := p.k.Dev.SetWifi(false); err != nil {
			log.Printf("battery saver: wifi off: %v", err)
		}
		p.k.Events.Publish("system", p.k.Dev.Status())
	}
}

func (p *Power) Run() {
	for {
		p.Tick()
		time.Sleep(time.Minute)
	}
}

// Report is what Settings → Battery shows.
func (p *Power) Report() map[string]any {
	st := p.k.Dev.Status()
	now := p.now()
	p.mu.Lock()
	defer p.mu.Unlock()
	cut := now.Add(-24 * time.Hour).Unix()
	day := []BatterySample{}
	for _, s := range p.samples {
		if s.T >= cut {
			day = append(day, s)
		}
	}
	used, rate := drain(day)
	out := map[string]any{
		"battery":     st.Battery,
		"charging":    st.Charging,
		"plugged":     st.Plugged,
		"wifiOn":      st.WifiOn,
		"samples":     day,
		"usedPct":     used,
		"ratePerHour": math.Round(rate*100) / 100,
		"idleSec":     int(now.Sub(p.lastActive).Seconds()),
		"offBySaver":  p.offBySaver,
		"sim":         p.k.Sim,
		"now":         now.Unix(),
	}
	if p.offBySaver {
		out["offAt"] = p.offAt.Unix()
	}
	if rate > 0.05 && !st.Plugged {
		out["hoursLeft"] = math.Round(float64(st.Battery) / rate)
	}
	return out
}

// drain sums the charge lost between consecutive samples while not charging,
// and returns it with the average loss per hour over that time.
func drain(s []BatterySample) (used int, perHour float64) {
	var secs int64
	for i := 1; i < len(s); i++ {
		a, b := s[i-1], s[i]
		if a.Chg || b.Chg || b.Pct > a.Pct || !sameStart(a.Boot, b.Boot, b.T-a.T) {
			continue // charging, or the Kindle was off (asleep counts: it uses the battery too)
		}
		used += a.Pct - b.Pct
		secs += b.T - a.T
	}
	if secs > 0 {
		perHour = float64(used) / (float64(secs) / 3600)
	}
	return used, perHour
}

func (k *Kernel) powerRoutes(mux *routeMux) {
	k.batteryLifeRoutes(mux)
	mux.HandleFunc("/api/system/battery", func(w http.ResponseWriter, r *http.Request) {
		writeJSON(w, k.Power.Report())
	})
	// The shell calls this (at most once a minute) when the user taps or types.
	mux.HandleFunc("/api/system/activity", func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodPost {
			writeErr(w, 405, errors.New("use POST"))
			return
		}
		k.Power.Touch()
		writeJSON(w, map[string]bool{"ok": true})
	})
}
