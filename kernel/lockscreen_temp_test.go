package main

import (
	"image"
	"testing"
)

// TestLockTempOverWords: the weather card's big temperature begins, by its
// ink, where the words under it do, whatever its first figure (a 1 has white
// of its own before it: seen on the Kindle, 25 Dec 2026).
func TestLockTempOverWords(t *testing.T) {
	k := cloudyKernel(t)
	_ = k.Settings.Merge(map[string]any{"lockscreen": map[string]any{
		"style": "tab", "widget": "none", "propertyText": "Kindle", "showWeather": true, "showEvents": false, "showTasks": false, "showBattery": false}})
	draw := func(temp float64) *image.Gray {
		k.Weather.mu.Lock()
		for _, c := range k.Weather.cache {
			c.data.Temp = temp
			for i := range c.data.Hourly {
				c.data.Hourly[i].Temp = temp // (the card says this hour's)
			}
		}
		k.Weather.mu.Unlock()
		return k.Lock.Render(1072, 1448).(*image.Gray)
	}
	// where the number is: the rows and columns that differ between two temperatures
	a, b := draw(10), draw(77)
	l, top, r, bot := 1072, 1448, -1, -1
	for y := 300; y < 1300; y++ {
		for x := 0; x < 580; x++ {
			if d := int(a.GrayAt(x, y).Y) - int(b.GrayAt(x, y).Y); d > 100 || d < -100 {
				l, top, r, bot = min(l, x), min(top, y), max(r, x), max(bot, y)
			}
		}
	}
	if r < 0 || bot-top > 100 || bot-top < 30 {
		t.Fatalf("the number wasn't found: %d %d %d %d", l, top, r, bot)
	}
	for _, temp := range []float64{10, 21, 7, 38, -4, 0} {
		g := draw(temp)
		n, _, _, _ := inkBox(g, l-25, top, 580, bot+1)
		w, _, _, _ := inkBox(g, l-25, bot+8, 580, bot+46)
		if d := n - w; d < -1 || d > 1 {
			t.Errorf("%v°: its ink begins at %d, the words' at %d", temp, n, w)
		}
	}
}
