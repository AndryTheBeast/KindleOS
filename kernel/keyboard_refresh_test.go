package main

import "testing"

// The keyboard asks for a fast refresh of a key and its field in CSS px; the
// kernel scales it to the panel, which the page fills under the title bar.
func TestCSSToPanel(t *testing.T) {
	cases := []struct {
		name               string
		x, y, w, h, vw, vh int
		pw, ph             int
		wx, wy, ww, wh     int
	}{
		{"simulator size, no title bar", 10, 500, 100, 50, 536, 724, 1072, 1448, 20, 1000, 200, 100},
		// a page 40 CSS px shorter than the panel: it sits 80 panel px lower
		{"under the stock title bar", 0, 0, 536, 10, 536, 684, 1072, 1448, 0, 80, 1072, 20},
		{"fractions round outwards", 1, 1, 1, 1, 400, 0, 1000, 1500, 2, 2, 3, 3},
		{"clipped to the panel", 500, 700, 100, 100, 536, 724, 1072, 1448, 1000, 1400, 72, 48},
		{"nothing left", 600, 0, 10, 10, 536, 724, 1072, 1448, 0, 0, 0, 0},
		{"no page size: unchanged", 5, 6, 7, 8, 0, 0, 1072, 1448, 5, 6, 7, 8},
	}
	for _, c := range cases {
		x, y, w, h := cssToPanel(c.x, c.y, c.w, c.h, c.vw, c.vh, c.pw, c.ph)
		if x != c.wx || y != c.wy || w != c.ww || h != c.wh {
			t.Errorf("%s: got %d,%d %dx%d, want %d,%d %dx%d", c.name, x, y, w, h, c.wx, c.wy, c.ww, c.wh)
		}
	}
}
