package main

import (
	"encoding/json"
	"strings"
	"testing"
)

// The parts of a few Kindles as Linux lists them (their keys only).
const (
	partsTouch  = "N: Name=\"mtk-kpd\"\nB: KEY=100000 0 0 0\n\nN: Name=\"bd71828-pwrkey\"\nB: KEY=100000 0 0 0\n\nN: Name=\"goodix-ts\"\nB: KEY=400 0 0 0 0 0 0 0 0 0 0\n"
	partsButton = "N: Name=\"gpio-keys\"\nB: KEY=2100 0 0 0\n" // 104 and 109
	partsPen    = "N: Name=\"Wacom I2C Digitizer\"\nB: KEY=1c03 0 0 0 0 0 0 0 0 0 0\n"
)

func TestCanKeys(t *testing.T) {
	for _, c := range []struct {
		parts        string
		bits         int
		pen, buttons bool
	}{
		{partsTouch, 32, false, false}, {partsTouch + partsButton, 32, false, true}, {partsPen + partsTouch, 32, true, false}, {"", 32, false, false}, {"B: KEY=", 32, false, false},
		{"B: KEY=zz 0 0 0\nB: KEY", 32, false, false}, {"B: KEY=210000000000 0", 64, false, true},
	} {
		if pen, buttons := keysOf(c.parts, c.bits); pen != c.pen || buttons != c.buttons {
			t.Errorf("%q: pen %v, buttons %v", c.parts, pen, buttons)
		}
	}
}

func TestCanKindle(t *testing.T) {
	k, s := newStandIn(t)
	d := k.Dev.(*KindleDevice)
	s.set("com.lab126.powerd.battLevel", "80")
	s.set("com.lab126.powerd.flMaxIntensity", "24")
	s.set("com.lab126.powerd.flIntensity", "7")
	s.file("/proc/bus/input/devices", partsTouch)
	d.canKnown = false
	st := d.Status()
	if st.Can.Light != 24 || st.FrontMax != 24 || st.Frontlight != 7 || st.HasWarmth || st.Can.Warm != 0 || st.Can.Pen || st.Can.Sensor || st.Can.Bluetooth {
		t.Fatalf("a Kindle 11th gen: %+v", st)
	}
	// asked once: what comes later isn't seen
	s.set("com.lab126.powerd.currentAmberLevel", "3")
	if st = d.Status(); st.HasWarmth {
		t.Error("asked again")
	}
	d.canKnown = false
	s.set("com.lab126.btfd.BTstate", "0")
	s.file("/sys/bus/iio/devices/iio0/in_illuminance_raw", "12")
	if st = d.Status(); !st.HasWarmth || st.Warmth != 3 || st.Can.Warm != 24 || !st.Can.Sensor || !st.Can.Bluetooth {
		t.Errorf("one with everything: %+v", st)
	}
	b, _ := json.Marshal(st)
	if !strings.Contains(string(b), `"can":{"light":24,"warm":24,"sensor":true,`) {
		t.Error(string(b))
	}
}

func TestSimulatorPlaysKindles(t *testing.T) {
	d := NewSimDevice()
	if st := d.Status(); st.HasWarmth || st.FrontMax != 24 || !strings.Contains(st.Model, "(Kindle 11th gen)") {
		t.Errorf("%+v", st)
	}
	if d.Play("nothing") {
		t.Error("a Kindle nobody made")
	}
	for id, k := range simKindles {
		if !d.Play(id) {
			t.Fatal(id)
		}
		_, _ = d.SetFrontlight(24), d.SetWarmth(24)
		if st := d.Status(); st.Frontlight != k.can.Light || st.Warmth != k.can.Warm || st.HasWarmth != (k.can.Warm > 0) || !strings.Contains(st.Model, k.name) {
			t.Errorf("%s: %+v", id, st)
		}
	}
	t.Setenv("KOS_SIM_KINDLE", "scribe")
	if !NewSimDevice().Status().Can.Pen {
		t.Error("KOS_SIM_KINDLE")
	}
}
