package main

import (
	"encoding/json"
	"fmt"
	"net/http/httptest"
	"os"
	"strings"
	"testing"
	"time"
)

func mA(v float64) *float64 { return &v }

// lifeAt is a battery record that a test fills minute by minute.
func lifeAt(t *testing.T) (*Power, func(at time.Duration, up int64, r batteryRead, use string)) {
	t.Helper()
	k, _, _ := powerAt(t)
	p := k.Power
	p.life, p.look, p.useSecs = batteryLife{}, nil, map[string]int64{}
	zero := time.Date(2026, 12, 14, 8, 0, 0, 0, time.UTC)
	return p, func(at time.Duration, up int64, r batteryRead, use string) {
		p.mu.Lock()
		defer p.mu.Unlock()
		p.count(zero.Add(at), up, r, use)
	}
}

// What went out is put down to what the Kindle did: in use with and without
// the light, locked, asleep; and to nobody when it was off or on the cable.
func TestBatteryCountsItsUse(t *testing.T) {
	p, look := lifeAt(t)
	up := int64(100000)
	at := func(min int, pct int, mah float64, use string) {
		look(time.Duration(min)*time.Minute, up+int64(min)*60, batteryRead{Pct: pct, MAh: mA(mah), Full: mA(1021)}, use)
	}
	at(0, 90, 900, useLight)
	at(1, 90, 899, useLight)
	at(2, 89, 898, useDark) // the minute before it was still lit
	at(3, 89, 897.5, useLocked)
	at(4, 89, 897.4, useLocked)
	at(400, 86, 880, useDark) // asleep for hours: it was locked
	d := p.life.Days[0]
	if d.Used != 4 || d.High != 90 || d.Low != 86 {
		t.Errorf("the day: %+v", d)
	}
	for use, want := range map[string]batteryUse{useLight: {2, 2}, useDark: {1, 0.5}, useLocked: {397, 17.5}} {
		if got := d.Uses[use]; got == nil || *got != want {
			t.Errorf("%s: %+v, want %+v", use, got, want)
		}
	}
	// off for an hour (it starts anew): the points went, but nobody used them
	look(460*time.Minute, 60, batteryRead{Pct: 85, MAh: mA(870), Full: mA(1021)}, useLight)
	if d := p.life.Days[0]; d.Used != 5 || d.Uses[useDark].MAh != 0.5 || d.Uses[useLocked].MAh != 17.5 {
		t.Errorf("after it was off: %+v", d)
	}
	// on the cable nothing is used
	look(461*time.Minute, 120, batteryRead{Pct: 85, Plugged: true, Charging: true, MAh: mA(871)}, useLight)
	look(500*time.Minute, 160, batteryRead{Pct: 100, Plugged: true, MAh: mA(1021)}, useLight)
	look(501*time.Minute, 220, batteryRead{Pct: 100, Plugged: true, MAh: mA(1021)}, useLight)
	if d := p.life.Days[0]; d.Used != 5 || d.Fulls != 1 || d.High != 100 {
		t.Errorf("charged: %+v", d)
	}
	// powerd doesn't answer once: that is no empty battery
	look(502*time.Minute, 280, batteryRead{Pct: 0}, useDark)
	look(503*time.Minute, 340, batteryRead{Pct: 100, Plugged: true, MAh: mA(1021)}, useDark)
	if d := p.life.Days[0]; d.Low != 85 || d.Used != 5 || d.Fulls != 1 {
		t.Errorf("a look without an answer: %+v", d)
	}
	// past midnight a new day begins
	look(17*time.Hour, 5000, batteryRead{Pct: 99, MAh: mA(1010)}, useDark)
	if n := len(p.life.Days); n != 2 || p.life.Days[1].Day != "2026-12-15" || p.life.Days[1].High != 99 {
		t.Errorf("the next day: %+v", p.life.Days)
	}
}

// A discharge is counted from the cable out to the cable in; a short one isn't kept.
func TestBatteryCountsADischarge(t *testing.T) {
	p, look := lifeAt(t)
	min, up := 0, int64(5000)
	go1 := func(pct int, mah float64, cable bool) {
		min += 5
		up += 300
		look(time.Duration(min)*time.Minute, up, batteryRead{Pct: pct, Plugged: cable, MAh: mA(mah), Full: mA(1021)}, useDark)
	}
	go1(100, 1021, true)
	for pct := 100; pct >= 30; pct-- {
		go1(pct, float64(pct)*10.2, false)
	}
	go1(31, 316, true)
	if n := len(p.life.Runs); n != 1 {
		t.Fatalf("%d discharges kept", n)
	}
	if r := p.life.Runs[0]; r.From != 100 || r.To != 30 || r.MAh != 714 || r.T1-r.T0 != 70*300 || p.life.Run != nil {
		t.Errorf("%+v, going on: %+v", r, p.life.Run)
	}
	go1(60, 612, true)
	go1(60, 612, false)
	go1(40, 408, false)
	go1(41, 418, true)
	if len(p.life.Runs) != 1 {
		t.Error("twenty points are no long discharge")
	}
	// charged while KindleOS wasn't open: that ends the one that was going on
	go1(80, 816, false)
	go1(70, 714, false)
	go1(95, 969, false)
	if r := p.life.Run; r == nil || r.From != 95 || r.MAh != 0 || p.life.Days[0].Used != 70+20+10 {
		t.Errorf("after a charge nobody saw: %+v, used %d", r, p.life.Days[0].Used)
	}
	// KindleOS starts anew in the middle of one: it goes on
	p.look = nil
	go1(90, 918, false)
	if r := p.life.Run; r.From != 90 || r.To != 90 || p.life.Days[0].Used != 105 {
		t.Errorf("over a start of KindleOS: %+v, used %d", r, p.life.Days[0].Used)
	}
}

// What it holds when full is noted once a week, and at once when it changes.
func TestBatteryCapacityOverTime(t *testing.T) {
	p, look := lifeAt(t)
	day := func(d int, full float64) {
		look(time.Duration(d)*24*time.Hour, 0, batteryRead{Pct: 80, MAh: mA(800), Full: mA(full)}, useDark)
	}
	for d := 0; d < 29; d++ {
		day(d, 1021)
	}
	if n := len(p.life.Full); n != 5 {
		t.Errorf("%d notes in 28 days", n)
	}
	if n := len(p.life.Days); n != 29 {
		t.Errorf("%d days", n)
	}
	p.k.Dev.(*SimDevice).Play("basic-11")
	if a := p.Details(); a["age"] != nil || a["fullMoves"] != false || a["new"] != 1023.0 {
		t.Errorf("a figure that never moved makes no age: %v", a)
	}
	day(29, 1009)
	if n := len(p.life.Full); n != 6 {
		t.Errorf("a change is noted at once: %d", n)
	}
	if a := p.Details(); a["age"] != 100.0 || a["fullMoves"] != true {
		t.Errorf("1021 of 1023: %v", a["age"])
	}
	for d := 30; d < 100; d++ {
		day(d, 1009)
	}
	if len(p.life.Days) != lifeDays {
		t.Errorf("%d days kept", len(p.life.Days))
	}
	for i := 0; i < lifeFulls+50; i++ {
		day(100+i, float64(900-i%2))
	}
	if len(p.life.Full) != lifeFulls {
		t.Errorf("%d notes kept", len(p.life.Full))
	}
}

// The figures as Linux writes them, from several kinds of Kindle and cables.
func TestReadBattery(t *testing.T) {
	full := map[string]string{"type": "Battery", "charge_now": "889000", "charge_full": "1021000", "voltage_now": "4198000", "current_now": "-17000", "current_avg": "-31000", "temp": "224"}
	bat := func(st Status, cable map[string]string) batteryRead {
		return readBattery(st, map[string]map[string]string{"battery": full, "bd71827_ac": cable})
	}
	r := bat(Status{Battery: 86}, map[string]string{"type": "USB_DCP", "online": "0", "voltage_now": "0"})
	if *r.MAh != 889 || *r.Full != 1021 || *r.Volts != 4.198 || *r.Now != -17 || *r.Avg != -31 || *r.Temp != 22.4 || r.Maker != nil || r.Cycles != nil || r.Cable != "" || r.CableV != nil {
		t.Errorf("on battery: %+v", r)
	}
	for kind, want := range map[string]string{"USB_DCP": "charger", "Mains": "charger", "USB": "computer", "USB_CDP": "computer", "USB_SDP": "computer", "Wireless": ""} {
		if r := bat(Status{Battery: 86, Plugged: true}, map[string]string{"type": kind, "online": "1", "voltage_now": "5104000"}); r.Cable != want || *r.CableV != 5.1 {
			t.Errorf("%s: %q, %v V", kind, r.Cable, *r.CableV)
		}
	}
	for v, want := range map[string]float64{"21": 21, "0": 0, "-15": -15, "60": 60, "224": 22.4, "-52": -5.2, "61": 6.1} {
		if r := readBattery(Status{}, map[string]map[string]string{"b": {"type": "Battery", "temp": v}}); r.Temp == nil || *r.Temp != want {
			t.Errorf("a temperature of %q: %v, want %v", v, *r.Temp, want)
		}
	}
	old := readBattery(Status{Battery: 40}, map[string]map[string]string{"battery": {"type": "Battery", "capacity": "40", "charge_now": "0", "current_now": "", "cycle_count": "0"}})
	if old.MAh != nil || old.Full != nil || old.Now != nil || old.Cycles != nil || old.Pct != 40 {
		t.Errorf("a Kindle that says little: %+v", old)
	}
}

// The page's answer on battery, charging, full on the cable, with a cable that
// gives nothing and one that gives little; and on Kindles of another kind.
func TestBatteryDetails(t *testing.T) {
	k, dev, now := powerAt(t)
	p := k.Power
	cable := func(d map[string]any) map[string]any { c, _ := d["cable"].(map[string]any); return c }
	d := p.Details()
	if d["mah"] != 888.0 || d["lasts"] != 28.6 || d["mw"] != 70.0 || d["cable"] != nil || d["tempC"] != 21.0 || d["cycles"] != nil {
		t.Errorf("on battery: %v", d)
	}
	dev.SetCharging(true, false)
	hours := (1021.0 - 888) / 398
	d = p.Details()
	if c := cable(d); c["state"] != "charging" || c["kind"] != "charger" || c["volts"] != 5.1 || d["lasts"] != nil ||
		c["fullAt"] != now.Add(time.Duration(hours*float64(time.Hour))).Unix() {
		t.Errorf("charging: %v", d)
	}
	dev.SetCharging(true, true)
	if c := cable(p.Details()); c["state"] != "nothing" || c["fullAt"] != nil {
		t.Errorf("a cable that gives nothing at 87%%: %v", c)
	}
	dev.mu.Lock()
	dev.st.Battery = 97
	dev.mu.Unlock()
	if c := cable(p.Details()); c["state"] != "full" {
		t.Errorf("full on the cable: %v", c)
	}
	dev.SetCharging(false, false)
	dev.Play("basic-8")
	d = p.Details()
	for _, no := range []string{"mah", "full", "new", "volts", "maNow", "maAvg", "mw", "tempC", "lasts", "age"} {
		if d[no] != nil {
			t.Errorf("a Kindle that doesn't say: %s = %v", no, d[no])
		}
	}
	dev.Play("oasis")
	if d = p.Details(); d["new"] != 1130.0 || d["cycles"] != 212.0 || d["tempC"] != 22.4 {
		t.Errorf("one that says more: %v", d)
	}
	// (little comes in: 60 mA)
	if r := readBattery(Status{Battery: 50, Plugged: true, Charging: true}, map[string]map[string]string{"b": {"type": "Battery", "current_avg": "60000"}}); *r.Avg >= slowCharge {
		t.Error("60 mA is slow")
	}
	// the route answers the same, and only to a question
	rec := batteryAsk(k, "GET")
	var got map[string]any
	if rec.Code != 200 || json.Unmarshal(rec.Body.Bytes(), &got) != nil || got["battery"] == nil || got["days"] == nil {
		t.Errorf("%d %s", rec.Code, rec.Body)
	}
	if rec := batteryAsk(k, "POST"); rec.Code != 405 {
		t.Error("POST", rec.Code)
	}
}

// The record lies on the disk, a start later it goes on, a damaged one begins again.
func TestBatteryRecordOnDisk(t *testing.T) {
	k, _, now := powerAt(t)
	p := k.Power
	p.life = batteryLife{}
	p.Tick()
	b, err := os.ReadFile(p.lifePath)
	if err != nil || !strings.Contains(string(b), `"since"`) || !strings.Contains(string(b), `"mah":1021`) {
		t.Fatalf("%v %s", err, b)
	}
	st, _ := os.Stat(p.lifePath)
	for i := 0; i < 50; i++ {
		*now = now.Add(time.Minute)
		p.Tick()
	}
	if s2, _ := os.Stat(p.lifePath); !s2.ModTime().Equal(st.ModTime()) {
		t.Error("written again within the hour, with nothing new")
	}
	*now = now.Add(10 * time.Minute)
	p.Tick()
	next := &Power{k: k, now: p.now, useSecs: map[string]int64{}}
	next.loadLife()
	if a, b := fmt.Sprint(next.life.Days), fmt.Sprint(p.life.Days); len(next.life.Days) != 1 || next.life.Since != p.life.Since || len(a) == 0 || len(b) == 0 {
		t.Errorf("after a start: %s, before %s", a, b)
	}
	_ = os.WriteFile(p.lifePath, []byte(`{"since":12,"days":[{`), 0o644)
	next.life = batteryLife{}
	next.k.Sim = false
	next.loadLife()
	next.k.Sim = true
	if next.life.Since != 0 || next.life.Days != nil {
		t.Errorf("a damaged record: %+v", next.life)
	}
	// and no backup carries it: it is about this Kindle's battery
	snap, err := k.snapshot("manual")
	raw, _ := json.Marshal(snap)
	if err != nil || strings.Contains(string(raw), `"runs"`) {
		t.Error("the battery's record is in a backup")
	}
}

// Asleep counts for what was used, switched off doesn't.
func TestDrainAsleep(t *testing.T) {
	h := int64(3600)
	s := []BatterySample{{T: 0, Pct: 80, Boot: -500}, {T: 10 * h, Pct: 75, Boot: -480}, {T: 20 * h, Pct: 60, Boot: 15 * h}, {T: 20*h + 600, Pct: 59, Boot: 15 * h}}
	if used, rate := drain(s); used != 6 || rate < 0.58 || rate > 0.60 {
		t.Errorf("used %d, %.2f an hour", used, rate)
	}
}

func batteryAsk(k *Kernel, method string) *httptest.ResponseRecorder {
	mux := newRouteMux()
	k.batteryLifeRoutes(mux)
	w := httptest.NewRecorder()
	mux.ServeHTTP(w, httptest.NewRequest(method, "/api/system/battery/details", nil))
	return w
}
