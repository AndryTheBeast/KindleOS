package main

import (
	"fmt"
	"image"
	"math"
	"testing"
	"time"
)

// cloudSD is weatherIcon's cloud shape (kept in step with it by hand).
func cloudSD(ox, oy, k float64) func(px, py float64) float64 {
	return func(px, py float64) float64 {
		pill := sdRoundRect(px, py, ox+0.06*k, oy+0.52*k, 0.88*k, 0.28*k, 0.14*k)
		c1 := math.Hypot(px-(ox+0.31*k), py-(oy+0.53*k)) - 0.19*k
		c2 := math.Hypot(px-(ox+0.6*k), py-(oy+0.43*k)) - 0.25*k
		return smin(pill, smin(c1, c2, 0.045*k), 0.045*k)
	}
}

// TestBandMatchesOutline: band (one distance per sample) draws the cloud's
// stroke as outline (33 inside tests per sample) did, at the lock screen's
// icon sizes, so the 30× quicker drawing looks the same.
func TestBandMatchesOutline(t *testing.T) {
	for _, s := range []float64{43, 60, 92, 128} {
		th := math.Max(2, s/13)
		sd := cloudSD(10, 10, s)
		x0, y0, x1, y1 := 10-2*th, 10-2*th, 10+s+2*th, 10+s+2*th
		n := int(s) + 40
		a := &canvas{img: image.NewGray(image.Rect(0, 0, n, n))}
		b := &canvas{img: image.NewGray(image.Rect(0, 0, n, n))}
		for i := range a.img.Pix {
			a.img.Pix[i], b.img.Pix[i] = 255, 255
		}
		a.outline(x0, y0, x1, y1, th, 0, func(px, py float64) bool { return sd(px, py) <= 0 })
		b.band(x0, y0, x1, y1, th, 0, sd)
		ink, off, worst := 0, 0, 0
		for i := range a.img.Pix {
			if a.img.Pix[i] < 128 {
				ink++
			}
			d := int(a.img.Pix[i]) - int(b.img.Pix[i])
			if d < 0 {
				d = -d
			}
			if d > worst {
				worst = d
			}
			if d > 64 {
				off++
			}
		}
		if ink == 0 || off*100 > ink { // at most 1% of the ink a quarter off
			t.Errorf("size %.0f: %d of %d ink pixels differ by over 64 (worst %d)", s, off, ink, worst)
		}
	}
}

// cloudyKernel: a test kernel whose cached forecast is overcast all day,
// the lock screen that took 15 s to draw on the Kindle (2026-12-18).
func cloudyKernel(tb testing.TB) *Kernel {
	k := newTestKernel(tb)
	seedCloudy(tb, k, time.Now())
	return k
}

// seedCloudy gives it the forecast from an hour on, which must be the kernel's own (its zone may be another).
func seedCloudy(tb testing.TB, k *Kernel, now time.Time) {
	f := &Forecast{Place: "Quebec", Temp: 16, Code: 3, Text: "Overcast", Icon: "cloud", IsDay: true}
	for i := 0; i < 24; i++ {
		f.Hourly = append(f.Hourly, Hour{Time: now.Add(time.Duration(i) * time.Hour).Format("2006-01-02T15:00"), Temp: 15, Code: 3, Rain: 85})
	}
	for i := 0; i < 4; i++ {
		f.Daily = append(f.Daily, Day{Date: now.AddDate(0, 0, i).Format("2006-01-02"), Max: 16, Min: 14, Code: 3, Text: "Overcast", Icon: "cloud", Rain: 85})
	}
	key := fmt.Sprintf("%.3f,%.3f,%s", k.Settings.Float("location.lat"), k.Settings.Float("location.lon"), k.Settings.String("units"))
	k.Weather.mu.Lock()
	if k.Weather.cache == nil {
		k.Weather.cache = map[string]cachedWeather{}
	}
	k.Weather.cache[key] = cachedWeather{at: time.Now(), data: f}
	k.Weather.mu.Unlock()
	if k.Weather.Cached() == nil {
		tb.Fatal("the forecast isn't the cached one")
	}
}

func BenchmarkLockRenderCloudy(b *testing.B) {
	k := cloudyKernel(b)
	b.ResetTimer()
	for i := 0; i < b.N; i++ {
		k.Lock.Render(1072, 1448)
	}
}

// TestWeatherIconKept: an icon pasted from the cache is the very pixels of
// one drawn straight on the screen, moved to the middle of its box, for every
// icon, by day and by night, on the light and the dark lock screen, the
// second time as the first.
func TestWeatherIconKept(t *testing.T) {
	for _, name := range []string{"sun", "cloud-sun", "cloud", "rain", "drizzle", "storm", "snow", "fog"} {
		for _, night := range []bool{false, true} {
			for _, col := range [][2]uint8{{0, 255}, {255, 0}} {
				fg, bg := col[0], col[1]
				fresh := func() *canvas {
					c := &canvas{img: image.NewGray(image.Rect(0, 0, 300, 300))}
					for i := range c.img.Pix {
						c.img.Pix[i] = bg
					}
					return c
				}
				want := fresh()
				want.drawWeatherIcon(name, night, 100.25, 90.5, 60, fg, bg)
				box := func(c *canvas) (l, t, r, b int) {
					l, t = 300, 300
					for i, v := range c.img.Pix {
						if v != bg {
							l, t, r, b = min(l, i%300), min(t, i/300), max(r, i%300), max(b, i/300)
						}
					}
					return
				}
				wl, wt, wr, wb := box(want)
				for pass := 1; pass <= 2; pass++ {
					got := fresh()
					got.weatherIcon(name, night, 100.25, 90.5, 60, fg, bg)
					gl, gt, gr, gb := box(got)
					// (the box: 100.25 to 160.25 across, 90.5 to 150.5 down)
					if dx, dy := float64(gl+gr+1)/2-130.25, float64(gt+gb+1)/2-120.5; math.Abs(dx) > 0.75 || math.Abs(dy) > 0.75 {
						t.Fatalf("%s night=%v: %.2f and %.2f off the middle of its box", name, night, dx, dy)
					}
					if gr-gl != wr-wl || gb-gt != wb-wt {
						t.Fatalf("%s night=%v fg=%d, pass %d: another size than drawn straight", name, night, fg, pass)
					}
					for y := 0; y <= gb-gt; y++ {
						for x := 0; x <= gr-gl; x++ {
							if g, w := got.img.GrayAt(gl+x, gt+y).Y, want.img.GrayAt(wl+x, wt+y).Y; g != w {
								t.Fatalf("%s night=%v fg=%d, pass %d: pixel %d,%d is %d, drawn straight %d", name, night, fg, pass, x, y, g, w)
							}
						}
					}
				}
			}
		}
	}
}
