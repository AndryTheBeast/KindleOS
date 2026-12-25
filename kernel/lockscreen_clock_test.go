package main

import (
	"image"
	"image/color"
	"image/draw"
	"testing"
	"time"

	"golang.org/x/image/font"
)

// TestClockCentredEveryMinute: the clock stands in the middle of the page by
// what is drawn, whatever digits the time begins and ends with (at 00:25 it
// stood 1.5 px off, found by a run at 00:25 on 25 December 2026), in every
// style's size, on 24 and on 12 hours.
func TestClockCentredEveryMinute(t *testing.T) {
	k := newTestKernel(t)
	c := &canvas{img: image.NewGray(image.Rect(0, 0, 1072, 520)), fonts: k.Lock.fonts, faces: map[string]font.Face{}}
	g := c.img
	white := image.NewUniform(color.Gray{255})
	worst, n := 0, 0
	for _, l := range []struct {
		weight string
		size   float64
	}{{"light", 250}, {"bold", 380}, {"bold", 250}, {"light", 300}, {"light", 200}} {
		for _, h24 := range []bool{true, false} {
			for m := 0; m < 24*60; m++ {
				if m%60%10 != 0 && m/60%6 != 0 { // (the last digit of every hour's tens, and every minute of four hours)
					continue
				}
				now := time.Date(2026, 12, 25, m/60, m%60, 0, 0, time.UTC)
				draw.Draw(g, g.Bounds(), white, image.Point{}, draw.Src)
				c.clock(now, h24, 1072, 420, l.weight, l.size, 40, 1072-128, 0, 0)
				le, r := -1, -1
				for x := 0; x < 1072; x++ {
					for y := 60; y < 440; y += 1 {
						if g.Pix[y*g.Stride+x] < 155 {
							if le < 0 {
								le = x
							}
							r = x
							break
						}
					}
				}
				n++
				if d := le - (1071 - r); d > 1 || d < -1 {
					worst++
					if worst <= 12 {
						t.Errorf("%s %s %.0f, 24 hours %v: %d on the left, %d on the right", now.Format("15:04"), l.weight, l.size, h24, le, 1071-r)
					}
				}
			}
		}
	}
	if worst > 0 {
		t.Errorf("%d of %d times off", worst, n)
	}
}
