package main

import (
	"encoding/json"
	"errors"
	"log"
	"math"
	"net/http"
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"time"
)

// The battery in detail (Settings > Battery > Battery details): what its own
// chip says at this moment, and what KindleOS counted itself over the days.
// A figure that this Kindle doesn't give is left out, never made up.
//
// Kept in config/battery.json, which no backup carries: a backup may go to
// another Kindle, and this is about the battery of this one.

const (
	lifeDays    = 31                 // days kept: the page shows 30
	lifeFulls   = 600                // what it holds when full, once a week: over eleven years
	lifeRuns    = 12                 // long discharges kept
	longRun     = 50                 // a discharge of this many points counts as a long one
	asleepAfter = 3 * time.Minute    // a minute's tick that comes this late: the Kindle slept
	fullEvery   = 7 * 24 * time.Hour // what it holds when full is noted this often
	saveEvery   = 55 * time.Minute   // and the file written this often
	slowCharge  = 100                // mA: less than this into a battery that isn't full is slow
	bootSame    = int64(120)         // seconds two readings of the same start may differ
)

// What the battery was used for, by what the Kindle did in that minute.
const (
	useLocked = "locked" // on its lock screen, or asleep
	useLight  = "light"  // in use, the front light on
	useDark   = "dark"   // in use, the light off
)

// batteryUse is how long the Kindle did one thing, and what that took.
type batteryUse struct {
	Min int     `json:"min"`
	MAh float64 `json:"mah"`
}

type batteryDay struct {
	Day   string                 `json:"day"`  // 2026-12-29, the Kindle's own day
	Used  int                    `json:"used"` // points that went out
	Low   int                    `json:"low"`
	High  int                    `json:"high"`
	Fulls int                    `json:"fulls,omitempty"` // times it was charged to the top
	Uses  map[string]*batteryUse `json:"uses,omitempty"`
}

// batteryFull is what the Kindle said its battery holds when full.
type batteryFull struct {
	T   int64   `json:"t"`
	MAh float64 `json:"mah"`
}

// batteryRun is one discharge, from the cable out to the cable in.
type batteryRun struct {
	T0   int64   `json:"t0"`
	T1   int64   `json:"t1"`
	From int     `json:"from"`
	To   int     `json:"to"`
	MAh  float64 `json:"mah"` // that really went out, by the battery's counter
}

type batteryLife struct {
	Since  int64         `json:"since"`
	Full   []batteryFull `json:"full,omitempty"`
	Days   []batteryDay  `json:"days,omitempty"`
	Run    *batteryRun   `json:"run,omitempty"`
	Runs   []batteryRun  `json:"runs,omitempty"`
	Topped bool          `json:"topped,omitempty"` // it was full since the cable went in
}

// batteryRead is one look at the battery. A nil: this Kindle doesn't say.
type batteryRead struct {
	Pct      int
	Plugged  bool
	Charging bool
	MAh      *float64 // in it now
	Full     *float64 // when full, by its own word
	Maker    *float64 // when new, by its maker's
	Volts    *float64
	Now      *float64 // mA: minus is out, plus is in
	Avg      *float64
	Temp     *float64 // °C
	Cycles   *float64
	Cable    string // what is at the other end: "charger", "computer", "" not known
	CableV   *float64
}

// batteryLook is a minute's look, kept until the next.
type batteryLook struct {
	t, boot int64
	r       batteryRead
	use     string
}

// bootAt is when the Kindle started (0: not known).
func bootAt(now, uptime int64) int64 {
	if uptime <= 0 {
		return 0
	}
	return now - uptime
}

// sameStart: the Kindle ran on between two looks, awake or asleep. Where the
// start isn't known, a gap longer than two samples counts as switched off.
func sameStart(a, b, gap int64) bool {
	if a == 0 || b == 0 {
		return gap <= int64(2*sampleEvery/time.Second)
	}
	return a-b <= bootSame && b-a <= bootSame
}

// supplies is what the power supplies say; the simulator plays them.
func (k *Kernel) supplies() map[string]map[string]string {
	d := k.Dev
	if rd, ok := d.(*recDevice); ok {
		d = rd.Device
	}
	if s, ok := d.(interface {
		Supplies() map[string]map[string]string
	}); ok {
		return s.Supplies()
	}
	return powerSupplyFacts()
}

// figure reads a number of Linux's; per: how many of its units make one of ours.
func figure(m map[string]string, name string, per float64, digits int) *float64 {
	v, err := strconv.ParseFloat(m[name], 64)
	if err != nil {
		return nil
	}
	p := math.Pow(10, float64(digits))
	v = math.Round(v/per*p) / p
	return &v
}

func above0(v *float64) *float64 {
	if v == nil || *v <= 0 {
		return nil
	}
	return v
}

func readBattery(st Status, supplies map[string]map[string]string) batteryRead {
	r := batteryRead{Pct: st.Battery, Plugged: st.Plugged, Charging: st.Charging}
	for name, m := range supplies {
		if m["type"] == "Battery" {
			r.MAh = above0(figure(m, "charge_now", 1000, 1))
			r.Full = above0(figure(m, "charge_full", 1000, 1))
			r.Maker = above0(figure(m, "charge_full_design", 1000, 1))
			r.Volts = above0(figure(m, "voltage_now", 1e6, 3))
			r.Now = figure(m, "current_now", 1000, 1)
			r.Avg = figure(m, "current_avg", 1000, 1)
			r.Temp = figure(m, "temp", 10, 1)
			if r.Temp != nil && *r.Temp >= -2 && *r.Temp <= 6 {
				// Linux wants tenths of a degree; the Kindle 11th gen writes whole ones
				// ("21" where powerd says 71 °F, 29 Dec 2026). Tenths would make that a
				// battery of 2 °C, in a room.
				r.Temp = figure(m, "temp", 1, 0)
			}
			r.Cycles = above0(figure(m, "cycle_count", 1, 0))
			continue
		}
		if m["online"] != "1" {
			continue
		}
		// (Linux names the plug: DCP is a wall charger, SDP and CDP are a computer's)
		kind := strings.ToUpper(m["type"] + " " + m["usb_type"] + " " + name)
		switch {
		case strings.Contains(kind, "DCP"), strings.Contains(kind, "MAINS"):
			r.Cable = "charger"
		case strings.Contains(kind, "CDP"), strings.Contains(kind, "SDP"), m["type"] == "USB" && r.Cable == "":
			r.Cable = "computer"
		}
		if v := above0(figure(m, "voltage_now", 1e6, 2)); v != nil {
			r.CableV = v
		}
	}
	return r
}

// ------------------------------------------------------------ counting

func (p *Power) loadLife() {
	p.lifePath = filepath.Join(p.k.Root, "config", "battery.json")
	if b, err := os.ReadFile(p.lifePath); err == nil {
		if json.Unmarshal(b, &p.life) != nil {
			p.life = batteryLife{} // damaged: it begins again
		}
	}
	if p.k.Sim && p.life.Since == 0 {
		p.life = simLife(p.now(), p.k.Dev.Status().Battery)
	}
	p.lifeSaved = p.now()
}

// localDay is the Kindle's own day.
func (p *Power) localDay(t time.Time) string {
	if loc := p.k.Location(); loc != nil {
		t = t.In(loc)
	}
	return t.Format("2006-01-02")
}

// day is the day's own entry, made when it isn't there. Under p.mu.
func (p *Power) day(name string, pct int) *batteryDay {
	d := p.life.Days
	if n := len(d); n == 0 || d[n-1].Day != name {
		d = append(d, batteryDay{Day: name, Low: pct, High: pct})
		if len(d) > lifeDays {
			d = append([]batteryDay{}, d[len(d)-lifeDays:]...)
		}
		p.life.Days = d
	}
	return &p.life.Days[len(p.life.Days)-1]
}

// count adds what happened since the last look, a minute ago (or longer: then
// the Kindle slept, or was off). use: what it does now. Under p.mu.
func (p *Power) count(now time.Time, up int64, r batteryRead, use string) (save bool) {
	t := now.Unix()
	was := p.look
	p.look = &batteryLook{t: t, boot: bootAt(t, up), r: r, use: use}
	L := &p.life
	if L.Since == 0 {
		L.Since, save = t, true
	}
	if r.Pct <= 0 {
		p.look = was // powerd didn't answer: this look says nothing
		return save
	}
	fresh := len(L.Days) == 0 || L.Days[len(L.Days)-1].Day != p.localDay(now)
	d := p.day(p.localDay(now), r.Pct)
	save = save || fresh
	d.Low, d.High = min(d.Low, r.Pct), max(d.High, r.Pct)

	if r.Full != nil {
		n := len(L.Full)
		if n == 0 || L.Full[n-1].MAh != *r.Full || t-L.Full[n-1].T >= int64(fullEvery/time.Second) {
			L.Full = append(L.Full, batteryFull{T: t, MAh: *r.Full})
			if len(L.Full) > lifeFulls {
				L.Full = append([]batteryFull{}, L.Full[1:]...)
			}
			save = true
		}
	}

	if r.Plugged {
		if r.Pct >= 100 && !L.Topped {
			L.Topped = true
			d.Fulls++
			save = true
		}
		return p.endRun() || save
	}
	L.Topped = false
	charged := was != nil && r.Pct > was.r.Pct+2 || L.Run != nil && r.Pct > L.Run.To+2 // while nobody looked
	if charged {
		p.endRun()
		save = true
	}
	if L.Run == nil {
		L.Run = &batteryRun{T0: t, T1: t, From: r.Pct, To: r.Pct}
	}
	if was == nil || was.r.Plugged || charged {
		// (after a start of KindleOS the points still go on from where the run was)
		if L.Run.To > r.Pct && was == nil {
			d.Used += L.Run.To - r.Pct
			L.Run.From -= L.Run.To - r.Pct // what the counter said meanwhile isn't known: those points aren't in the run's mAh
		}
		L.Run.To, L.Run.T1 = r.Pct, t
		return save
	}
	if r.Pct < was.r.Pct {
		d.Used += was.r.Pct - r.Pct
	}
	L.Run.To, L.Run.T1 = min(L.Run.To, r.Pct), t
	if was.r.MAh == nil || r.MAh == nil {
		return save
	}
	out := *was.r.MAh - *r.MAh
	L.Run.MAh = math.Round((L.Run.MAh+out)*10) / 10
	if !sameStart(was.boot, p.look.boot, t-was.t) {
		return save // it was off: nobody used that
	}
	did := was.use
	if t-was.t > int64(asleepAfter/time.Second) {
		did = useLocked // asleep: it does that only locked
	}
	if d.Uses == nil {
		d.Uses = map[string]*batteryUse{}
	}
	if d.Uses[did] == nil {
		d.Uses[did] = &batteryUse{}
	}
	p.useSecs[did] += t - was.t
	d.Uses[did].Min += int(p.useSecs[did] / 60)
	p.useSecs[did] %= 60
	d.Uses[did].MAh = math.Round((d.Uses[did].MAh+out)*10) / 10
	return save
}

// endRun closes the discharge that was going on; a long one is kept.
func (p *Power) endRun() bool {
	L := &p.life
	if L.Run == nil {
		return false
	}
	run := *L.Run
	L.Run = nil
	if run.From-run.To >= longRun && run.MAh > 0 {
		L.Runs = append(L.Runs, run)
		if len(L.Runs) > lifeRuns {
			L.Runs = append([]batteryRun{}, L.Runs[1:]...)
		}
	}
	return true
}

// tickLife is the minute's look (Power.Tick).
func (p *Power) tickLife(st Status) {
	r := readBattery(st, p.k.supplies())
	use := useDark
	if p.k.Lock.isSaver() {
		use = useLocked
	} else if st.Frontlight > 0 {
		use = useLight
	}
	p.mu.Lock()
	now := p.now()
	var b []byte
	if p.count(now, st.Uptime, r, use) || now.Round(0).Sub(p.lifeSaved.Round(0)) >= saveEvery {
		b, _ = json.Marshal(p.life)
		p.lifeSaved = now
	}
	p.mu.Unlock()
	if b != nil {
		if err := writeFileAtomic(p.lifePath, b, 0o644); err != nil {
			log.Printf("battery record: %v", err)
		}
	}
}

// ------------------------------------------------------------ the page

// Details is what Settings > Battery > Battery details shows; the lab reads the same.
func (p *Power) Details() map[string]any {
	st := p.k.Dev.Status()
	r := readBattery(st, p.k.supplies())
	now := p.now()
	out := map[string]any{"now": now.Unix(), "battery": r.Pct, "charging": r.Charging, "plugged": r.Plugged, "sim": p.k.Sim}
	put := func(name string, v *float64) {
		if v != nil {
			out[name] = *v
		}
	}
	put("mah", r.MAh)
	put("full", r.Full)
	put("volts", r.Volts)
	put("maNow", r.Now)
	put("maAvg", r.Avg)
	put("tempC", r.Temp)
	put("cycles", r.Cycles)
	if r.Now != nil && r.Volts != nil {
		out["mw"] = math.Round(math.Abs(*r.Now) * *r.Volts)
	}
	put("new", r.Maker)
	if r.Plugged {
		c := map[string]any{"kind": r.Cable}
		if r.CableV != nil {
			c["volts"] = *r.CableV
		}
		switch {
		case r.Pct >= 90 && !r.Charging:
			c["state"] = "full" // it stops near the top, and begins again further down
		case !r.Charging:
			c["state"] = "nothing"
		case r.Pct < 90 && r.Avg != nil && *r.Avg < slowCharge:
			c["state"] = "slow"
		default:
			c["state"] = "charging"
		}
		if r.Charging && r.Avg != nil && *r.Avg >= 20 && r.MAh != nil && r.Full != nil && *r.Full > *r.MAh {
			if h := (*r.Full - *r.MAh) / *r.Avg; h <= 24 {
				c["fullAt"] = now.Add(time.Duration(h * float64(time.Hour))).Unix()
			}
		}
		out["cable"] = c
	} else if r.Avg != nil && *r.Avg <= -1 && r.MAh != nil {
		out["lasts"] = math.Round(*r.MAh/-*r.Avg*10) / 10 // hours at this rate
	}

	p.mu.Lock()
	defer p.mu.Unlock()
	L := p.life
	out["since"] = L.Since
	days := append([]batteryDay{}, L.Days...)
	for i := range days { // (the maps go on being written)
		uses := map[string]*batteryUse{}
		for id, u := range days[i].Uses {
			c := *u
			uses[id] = &c
		}
		days[i].Uses = uses
	}
	out["days"] = days
	out["today"] = p.localDay(now)
	out["fulls"] = append([]batteryFull{}, L.Full...)
	moved := false
	for _, f := range L.Full {
		moved = moved || f.MAh != L.Full[0].MAh
	}
	out["fullMoves"] = moved
	// An age only from a figure that was measured: one that never moved in all
	// the time KindleOS looked may be a fixed number, and an age made from it a guess.
	if moved && r.Full != nil && r.Maker != nil {
		out["age"] = math.Round(*r.Full / *r.Maker * 100)
	}
	if n := len(L.Runs); n > 0 {
		out["run"] = L.Runs[n-1]
	}
	if L.Run != nil {
		out["running"] = *L.Run
	}
	return out
}

func (k *Kernel) batteryLifeRoutes(mux *routeMux) {
	mux.HandleFunc("/api/system/battery/details", func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodGet {
			writeErr(w, 405, errors.New("use GET"))
			return
		}
		writeJSON(w, k.Power.Details())
	})
}

// ------------------------------------------------------------ the simulator

// Supplies plays the power supplies of the Kindle that is played: the basic
// one as it was read on the real one (29 Dec 2026), one that counts nothing
// and one that says more.
func (d *SimDevice) Supplies() map[string]map[string]string {
	st := d.Status()
	full := 1021
	mah := full * st.Battery / 100
	now, avg, state := -17000, -31000, "Discharging"
	if st.Charging {
		now, avg, state = 412000, 398000, "Charging"
	} else if st.Plugged {
		now, avg = -700, -1700
	}
	b := map[string]string{"type": "Battery", "status": state, "capacity": strconv.Itoa(st.Battery)}
	if !strings.Contains(st.Model, "8th gen") { // (the old one says no more than how full it is)
		for n, v := range map[string]int{"charge_now": mah * 1000, "charge_full": full * 1000, "current_now": now, "current_avg": avg,
			"voltage_now": 3500000 + 7000*st.Battery, "temp": 21, "charge_full_design": 1023000} {
			b[n] = strconv.Itoa(v)
		}
	}
	if strings.Contains(st.Model, "Oasis") {
		b["charge_full_design"], b["cycle_count"], b["temp"] = "1130000", "212", "224"
	}
	c := map[string]string{"type": "USB_DCP", "online": "0"}
	if st.Plugged {
		c["online"], c["voltage_now"] = "1", "5100000"
	}
	return map[string]map[string]string{"battery": b, "charger": c}
}

// simLife is a believable month for the simulator.
func simLife(now time.Time, pct int) batteryLife {
	L := batteryLife{Since: now.Add(-40 * 24 * time.Hour).Unix()}
	for i := lifeDays - 1; i >= 0; i-- {
		d := now.AddDate(0, 0, -i)
		used := 12 + (d.Day()*7+int(d.Weekday())*5)%23
		x := batteryDay{Day: d.Format("2006-01-02"), Used: used, Low: 30 + d.Day(), High: min(100, 60+d.Day()), Uses: map[string]*batteryUse{
			useLocked: {Min: 1080, MAh: float64(used) * 3}, useLight: {Min: 90, MAh: float64(used) * 5}, useDark: {Min: 70, MAh: float64(used) * 2.2}}}
		if d.Day()%6 == 0 {
			x.Fulls, x.High = 1, 100
		}
		L.Days = append(L.Days, x)
	}
	for w := 5; w >= 0; w-- {
		L.Full = append(L.Full, batteryFull{T: now.Add(-time.Duration(w) * fullEvery).Unix(), MAh: 1021})
	}
	L.Runs = []batteryRun{{T0: now.Add(-9 * 24 * time.Hour).Unix(), T1: now.Add(-5 * 24 * time.Hour).Unix(), From: 96, To: 20, MAh: 780}}
	return L
}
