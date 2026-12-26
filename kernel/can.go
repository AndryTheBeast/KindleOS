package main

import (
	"os"
	"path/filepath"
	"strconv"
	"strings"
)

// What this Kindle has. Asked once, when kosd starts, and part of
// GET /api/system: KindleOS offers a setting, a sentence, a Find result or a
// page of the manual that needs one of these only where it is there
// (KOS.can in ui/js/shell.js). Only what was found is claimed: a Kindle that
// says nothing about a light sensor has none, as far as KindleOS knows.

type Can struct {
	Light     int  `json:"light"`     // the front light's steps; 0: it has none
	Warm      int  `json:"warm"`      // the warm light's steps; 0: it has none
	Sensor    bool `json:"sensor"`    // a light sensor
	Pen       bool `json:"pen"`       // a pen writes on it
	Buttons   bool `json:"buttons"`   // buttons that turn pages
	Bluetooth bool `json:"bluetooth"` // headphones; there is no speaker in any of them
	Cellular  bool `json:"cellular"`
	Color     bool `json:"color"`
	Width     int  `json:"width"` // of the screen, in dots; 0: not known
	Height    int  `json:"height"`
}

// keyBits reads a line "B: KEY=" of /proc/bus/input/devices: the keys a part
// of the Kindle can send, as hexadecimal words with the highest first. bits
// is the size of a word: that of the program that reads it.
func keyBits(line string, bits int) func(key int) bool {
	words := strings.Fields(line)
	return func(key int) bool {
		i := len(words) - 1 - key/bits
		if i < 0 {
			return false
		}
		v, err := strconv.ParseUint(words[i], 16, 64)
		return err == nil && v>>(key%bits)&1 == 1
	}
}

// keysOf says whether a pen, or page buttons, are among the Kindle's parts.
func keysOf(devices string, bits int) (pen, buttons bool) {
	const pageUp, pageDown, toolPen, stylus = 104, 109, 320, 331
	for _, l := range strings.Split(devices, "\n") {
		if l = strings.TrimSpace(l); strings.HasPrefix(l, "B: KEY=") {
			has := keyBits(strings.TrimPrefix(l, "B: KEY="), bits)
			pen = pen || has(toolPen) || has(stylus)
			buttons = buttons || has(pageUp) && has(pageDown)
		}
	}
	return
}

// has is what this Kindle has, asked once powerd answers (kosd can start with
// the Kindle, before it).
func (d *KindleDevice) has() Can {
	d.canMu.Lock()
	defer d.canMu.Unlock()
	if !d.canKnown {
		d.can = d.findCan()
		d.canKnown = lipcGet("com.lab126.powerd", "battLevel") != ""
	}
	return d.can
}

// findCan asks the Kindle. Read-only, about half a second.
func (d *KindleDevice) findCan() Can {
	c := Can{Light: lipcGetInt("com.lab126.powerd", "flMaxIntensity")}
	if lipcGet("com.lab126.powerd", "currentAmberLevel") != "" {
		c.Warm = 24
	}
	if c.Light == 0 && lipcGet("com.lab126.powerd", "flMaxIntensity") == "" && lipcGet("com.lab126.powerd", "flIntensity") != "" {
		c.Light = 24 // an older firmware, which doesn't say how far it goes
	}
	if b, err := os.ReadFile(sysRoot + "/proc/bus/input/devices"); err == nil {
		c.Pen, c.Buttons = keysOf(string(b), strconv.IntSize)
	}
	for _, p := range []string{"/sys/bus/iio/devices/*/in_illuminance*", "/sys/class/i2c-dev/*/device/*/als_lux", "/sys/bus/i2c/devices/*/als_lux"} {
		if l, _ := filepath.Glob(sysRoot + p); len(l) > 0 {
			c.Sensor = true
		}
	}
	c.Sensor = c.Sensor || lipcGet("com.lab126.powerd", "alsLux") != ""
	c.Bluetooth = lipcGet("com.lab126.btfd", "BTstate") != ""
	_, err := run("lipc-probe", "com.lab126.wan")
	c.Cellular = err == nil
	c.Color = strings.Contains(d.model, "Colorsoft")
	c.Width, c.Height = panelSize(d.fbink)
	return c
}

// simKindles are the Kindles the simulator plays (KOS_SIM_KINDLE, and the
// self-test's play-kindle).
var simKindles = map[string]struct {
	name string
	can  Can
}{
	"basic-8":   {"Kindle 8th gen", Can{Width: 600, Height: 800}},
	"basic-11":  {"Kindle 11th gen", Can{Light: 24, Bluetooth: true, Width: 1072, Height: 1448}},
	"pw11":      {"Kindle Paperwhite 11th gen", Can{Light: 24, Warm: 24, Bluetooth: true, Width: 1236, Height: 1648}},
	"pw11-warm": {"Kindle Paperwhite Signature 11th gen", Can{Light: 24, Warm: 24, Sensor: true, Bluetooth: true, Width: 1236, Height: 1648}},
	"oasis":     {"Kindle Oasis 10th gen", Can{Light: 24, Warm: 24, Sensor: true, Buttons: true, Bluetooth: true, Cellular: true, Width: 1264, Height: 1680}},
	"scribe":    {"Kindle Scribe", Can{Light: 24, Warm: 24, Sensor: true, Pen: true, Bluetooth: true, Width: 1860, Height: 2480}},
	"colorsoft": {"Kindle Colorsoft", Can{Light: 24, Warm: 24, Sensor: true, Bluetooth: true, Color: true, Width: 1264, Height: 1680}},
}

// Play makes the simulator another Kindle; false: there is none by that name.
func (d *SimDevice) Play(id string) bool {
	k, ok := simKindles[id]
	if ok {
		d.mu.Lock()
		d.st.Model, d.st.Can, d.st.HasWarmth, d.st.FrontMax = "Simulator ("+k.name+")", k.can, k.can.Warm > 0, k.can.Light
		d.st.Frontlight, d.st.Warmth = min(d.st.Frontlight, k.can.Light), min(d.st.Warmth, k.can.Warm)
		d.mu.Unlock()
	}
	return ok
}
