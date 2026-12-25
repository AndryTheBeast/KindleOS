package main

import (
	"image"
	"image/png"
	"os"
	"path/filepath"
	"testing"

	"golang.org/x/image/font"
)

// TestBriefInkCentred measures the line of the morning at a glance: its sky
// stands in the middle of the degrees beside it, as far from them whatever the
// sky, and the whole line in the middle of the page. A moon stood low and far
// from its words (the user's photo of 24 Dec 2026).
func TestBriefInkCentred(t *testing.T) {
	const W, H = 900, 200
	l := newTestKernel(t).Lock
	for _, size := range []float64{32, 36} {
		for _, white := range []bool{true, false} {
			fg, bg := uint8(0), uint8(255)
			if !white {
				fg, bg = 255, 0
			}
			for _, sky := range []string{"sun", "cloud-sun", "cloud", "rain", "drizzle", "storm", "snow", "fog"} {
				for _, night := range []bool{false, true} {
					c := &canvas{img: image.NewGray(image.Rect(0, 0, W, H)), fonts: l.fonts, faces: map[string]font.Face{}}
					for i := range c.img.Pix {
						c.img.Pix[i] = bg
					}
					l.drawBriefLine(c, W/2, 120, W, size, 1, &lockBrief{Icon: sky, Night: night, Temp: "11°", Sky: "Clear", Tasks: true}, fg, bg, fg)
					// the picture ends where the first wide gap begins
					left, _, right, _ := inkBox(c.img, 0, 0, W, H)
					end, empty := left, 0
					for x := left; empty < 10; x++ {
						if columnInk(c.img, x) {
							end, empty = x, 0
						} else {
							empty++
						}
					}
					_, it, _, ib := inkBox(c.img, 0, 0, end+1, H)
					first := end + 1
					for !columnInk(c.img, first) {
						first++
					}
					// "11": two digits' height, without the ring of the °
					_, dt, _, db := inkBox(c.img, end+2, 0, first+int(size*0.4), H)
					what := sky
					if night {
						what += " at night"
					}
					if d := (it + ib) - (dt + db); d > 2 || d < -2 {
						t.Errorf("%s, %.0f px: its middle %.1f px off the digits'", what, size, float64(d)/2)
					}
					if gap := first - end - 1; gap < 12 || gap > 19 {
						t.Errorf("%s, %.0f px: %d px between it and the degrees", what, size, gap)
					}
					if d := left - (W - 1 - right); d > 3 || d < -3 {
						t.Errorf("%s, %.0f px: %d px on the left, %d on the right", what, size, left, W-1-right)
					}
				}
			}
		}
	}
	if dir := os.Getenv("KOS_SHOT"); dir != "" { // one to look at, as on the photo
		k := cloudyKernel(t)
		k.Weather.mu.Lock()
		for _, v := range k.Weather.cache {
			v.data.Icon, v.data.IsDay, v.data.Text, v.data.Temp = "sun", false, "Clear", 11
		}
		k.Weather.mu.Unlock()
		for _, style := range []string{"tab", "classic"} {
			_ = k.Settings.Merge(map[string]any{"lockscreen": map[string]any{"style": style, "brief": true, "widget": "none", "propertyText": "Kindle"}})
			g := k.Lock.render(1072, 1448, true)
			f, _ := os.Create(filepath.Join(dir, "brief-"+style+".png"))
			_ = png.Encode(f, g)
			f.Close()
		}
	}
}

// columnInk: is anything drawn in this column?
func columnInk(g *image.Gray, x int) bool {
	bg := int(g.GrayAt(0, 0).Y)
	for y := g.Rect.Min.Y; y < g.Rect.Max.Y; y++ {
		if d := int(g.GrayAt(x, y).Y) - bg; d > 60 || d < -60 {
			return true
		}
	}
	return false
}
