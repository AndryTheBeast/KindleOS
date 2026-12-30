package main

import (
	"image"
	"image/png"
	"os"
	"path/filepath"
	"strconv"
	"testing"
)

// inkBox is the box around what is drawn in a part of the picture: left,
// top, right and bottom of the pixels that stand out from its first one.
func inkBox(g *image.Gray, x0, y0, x1, y1 int) (int, int, int, int) {
	l, t, r, b := x1, y1, -1, -1
	bg := int(g.GrayAt(x0, y0).Y)
	for y := y0; y < y1; y++ {
		for x := x0; x < x1; x++ {
			if d := int(g.GrayAt(x, y).Y) - bg; d > 100 || d < -100 {
				l, t, r, b = min(l, x), min(t, y), max(r, x), max(b, y)
			}
		}
	}
	return l, t, r, b
}

// TestLockInkCentred measures the Tab and Word styles' pictures: what stands
// in a box stands in its middle, by its ink, on 24 and on 12 hours.
func TestLockInkCentred(t *testing.T) {
	k := cloudyKernel(t)
	atNoon(t, k)
	now := k.now()
	seedCloudy(t, k, now) // (in the zone where it is noon: else at night its hours are another day's)
	putKV(t, k, "calendar", "events", []map[string]any{
		{"id": "a", "title": "Gym", "date": now.Format("2006-01-02"), "time": "23:58"},
		{"id": "b", "title": "A walk", "date": now.Format("2006-01-02"), "allDay": true},
	})
	putKV(t, k, "todo", "items", []map[string]any{
		{"id": "a", "text": "Water the plants", "due": now.AddDate(0, 0, -2).Format("2006-01-02")},
		{"id": "b", "text": "Read 30 pages", "due": now.Format("2006-01-02")},
	})
	draw := func(style string, h24 bool) *image.Gray {
		_ = k.Settings.Merge(map[string]any{"clock24h": h24, "lockscreen": map[string]any{
			"style": style, "widget": "none", "propertyText": "Kindle", "showWeather": true, "showEvents": true, "showTasks": true, "showBattery": true}})
		g := k.Lock.Render(1072, 1448).(*image.Gray)
		if dir := os.Getenv("KOS_SHOT"); dir != "" {
			f, _ := os.Create(filepath.Join(dir, "ink-"+style+map[bool]string{true: "24", false: "12"}[h24]+".png"))
			_ = png.Encode(f, g)
			f.Close()
		}
		return g
	}
	near := func(what string, a, b, most int) {
		t.Helper()
		if a-b > most || b-a > most {
			t.Errorf("%s: %d on one side, %d on the other", what, a, b)
		}
	}
	for _, h24 := range []bool{true, false} {
		g := draw("tab", h24)
		// the name in its black tab, which ends where the rule goes on alone
		tabW := 0
		for g.GrayAt(tabW, 100).Y < 100 || g.GrayAt(tabW, 121).Y < 100 {
			tabW++
		}
		l, top, r, b := inkBox(g, 2, 60, tabW-26, 118)
		near("the name in its tab", l, tabW-1-r, 2)
		near("the name in its tab, up and down", top-48, 127-b, 3)
		// today's box in the week: its letter
		wd := (int(now.Weekday()) + 6) % 7
		cx := 64 + int(float64(944)/7*(float64(wd)+0.5))
		l, _, r, _ = inkBox(g, cx-40, 545, cx+40, 572)
		near("today's letter in its box", l-(cx-52), cx+51-r, 1)
		// the weather card: find its frame, then what stands in it
		cardT := 640
		for g.GrayAt(333, cardT).Y > 100 { // (333: between two days of the week. 400 is in the box around a Wednesday)
			cardT++
		}
		cardB := cardT + 215
		_, it, _, ib := inkBox(g, 90, cardT+8, 235, cardB-8)
		near("the cloud in its card", it-cardT, cardB-ib, 3)
		_, wt, _, wb := inkBox(g, 245, cardT+8, 585, cardB-8)
		near("the lines beside it", wt-cardT, cardB-wb, 3)
		_, ht, _, hb := inkBox(g, 610, cardT+8, 995, cardB-8)
		near("the hours", ht-cardT, cardB-hb, 2)
		_, st, _, sb := inkBox(g, 610, cardT+62, 995, cardT+152)
		_, _, _, hours := inkBox(g, 610, cardT+8, 995, cardT+60)
		_, temps, _, _ := inkBox(g, 610, cardT+152, 995, cardB-8)
		near("the skies between the hours and the degrees", st-hours, temps-sb, 2)
		near("the lines and the hours", wt, ht, 3)
		// TODAY in its tab, on the rule under it
		headT := cardB + 20
		for g.GrayAt(70, headT).Y > 100 {
			headT++
		}
		headW := 64
		for g.GrayAt(headW, headT+40).Y < 100 {
			headW++
		}
		l, top, r, b = inkBox(g, 66, headT+4, headW-14, headT+43)
		near("TODAY in its tab", l-64, headW-1-r, 2)
		near("TODAY in its tab, up and down", top-headT, headT+46-b, 2)
		for _, style := range []string{"tab", "word"} {
			g := draw(style, h24)
			// the foot: the padlock and the words, side by side in the middle
			l, _, r, _ := inkBox(g, 20, 1355, 1052, 1440)
			near(style+": the foot", l, 1071-r, 2)
			l, _, r, _ = inkBox(g, 2, 180, 1070, 400)
			near(style+": the clock", l, 1071-r, 2)
			l, _, _, _ = inkBox(g, 20, 1355, 1052, 1440)
			_, lt, lr, lb := inkBox(g, 20, 1355, l+40, 1440)
			_, ct, _, cb := inkBox(g, lr+4, 1355, lr+4+27, 1440) // the P
			near(style+": the padlock beside its words", lt+lb, ct+cb, 2)
		}
	}
	// the other styles: the same lines, each in the middle of the page
	for _, style := range []string{"classic", "minimal", "big", "ink"} {
		for _, h24 := range []bool{true, false} {
			g := draw(style, h24)
			at := map[string][2]int{"the clock": {200, 440}, "the date": {470, 502}, "the weather": {545, 575}, "the foot": {1300, 1345}}
			if style == "big" {
				at = map[string][2]int{"the clock": {200, 540}, "the date": {570, 602}, "the weather": {645, 675}, "the foot": {1300, 1345}}
			}
			for what, y := range at {
				l, _, r, _ := inkBox(g, 2, y[0], 1070, y[1])
				near(style+": "+what, l, 1071-r, 2)
				if l < 70 {
					t.Errorf("%s: %s stands %d from the page's edge", style, what, l)
				}
			}
		}
	}
	// 12 hours reach every style
	if got := k.lockClock("23:58"); got != "11:58 PM" {
		t.Fatalf("23:58 by a 12-hour clock: %q", got)
	}
	_ = k.Settings.Merge(map[string]any{"clock24h": true})
	if got := k.lockClock("23:58"); got != "23:58" {
		t.Fatalf("23:58 by a 24-hour clock: %q", got)
	}
}

// TestLockBattery: on every style and size of screen the battery's fill has
// the same white above, below and on its left, to the pixel, and the battery
// stands on the middle of the figures beside it. (Seen by the user on the
// bar, 24 Dec 2026; the older lock screens had 5 px above and 6 below.)
func TestLockBattery(t *testing.T) {
	k := cloudyKernel(t)
	for _, wh := range [][2]int{{1072, 1448}, {758, 1024}, {1236, 1648}, {1264, 1680}, {1860, 2480}} {
		for _, style := range []string{"tab", "word", "classic", "big", "minimal", "ink"} {
			_ = k.Settings.Merge(map[string]any{"clock24h": true, "lockscreen": map[string]any{
				"style": style, "widget": "none", "propertyText": "", "showBattery": true}})
			W := wh[0]
			g := k.Lock.Render(W, wh[1]).(*image.Gray)
			bg := g.GrayAt(W/2, 3).Y
			ink := func(x, y int) bool { d := int(g.GrayAt(x, y).Y) - int(bg); return d > 110 || d < -110 }
			top, bottom := W/40, W*map[bool]int{true: 122, false: 140}[style == "tab" || style == "word"]/1072
			column := func(x int) bool {
				for y := top; y < bottom; y++ {
					if ink(x, y) {
						return true
					}
				}
				return false
			}
			// from the right: the knob, its gap, the body
			x := W - 2
			for !column(x) {
				x--
			}
			for column(x) {
				x--
			}
			for !column(x) {
				x--
			}
			right := x
			for column(x) {
				x--
			}
			left := x + 1
			// down through the body, a third in: line, white, fill, white, line
			var runs, starts []int
			last := false
			for y := top; y < bottom; y++ {
				if on := ink(left+(right-left)/3, y); on != last {
					starts = append(starts, y)
					last = on
				}
			}
			for i := 1; i < len(starts); i++ {
				runs = append(runs, starts[i]-starts[i-1])
			}
			name := style + " at " + strconv.Itoa(W)
			if len(runs) != 5 || runs[0] != runs[4] || runs[1] != runs[3] {
				t.Errorf("%s: down through the battery %v", name, runs)
				continue
			}
			across, y := 0, (starts[0]+starts[5])/2
			for x = left; ink(x, y); x++ {
			}
			for ; !ink(x, y); x++ {
				across++
			}
			if across != runs[1] {
				t.Errorf("%s: %d px of white at the fill's left, %d above it", name, across, runs[1])
			}
			// the figures left of it (their % is as tall)
			for x = left - 1; !column(x); x-- {
			}
			_, ft, _, fb := inkBox(g, x-W/20, top, left-2, bottom)
			if d := (ft + fb + 1) - (starts[0] + starts[5]); d > 2 || d < -2 {
				t.Errorf("%s: figures in rows %d to %d, battery in %d to %d", name, ft, fb, starts[0], starts[5]-1)
			}
		}
	}
}
