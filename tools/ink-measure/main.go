package main

import (
	"fmt"
	"image"
	_ "image/jpeg"
	_ "image/png"
	"os"
	"strconv"
)

// ink-measure: is every glyph in a strip really centred? It reads a
// screenshot (PNG or JPEG) of a strip (the bottom bar, a row, a button),
// groups the dark columns into glyphs and prints each glyph's ink rows and
// how far its centre is from the strip's middle. Boxes can be centred while
// the drawing in them is not (a font's digits sit high); this sees the ink.
//
//	go run . <image> [top] [bottom] [threshold] [ink]
//
// top: the strip's first row, or -1 = just under the last full-width rule;
// bottom: one past its last row, or -1 = the image's end; threshold: what
// counts as dark (default 140); "ink" measures light-on-dark (the Ink theme).
// A screenshot of the simulator is ~1.5 px per CSS px, so ±0.5 is noise.
func main() {
	f, _ := os.Open(os.Args[1])
	im, _, err := image.Decode(f)
	if err != nil {
		panic(err)
	}
	b := im.Bounds()
	W, H := b.Dx(), b.Dy()
	thr := 140
	if len(os.Args) > 4 {
		thr, _ = strconv.Atoi(os.Args[4])
	}
	inv := len(os.Args) > 5 && os.Args[5] == "ink"
	dark := func(x, y int) bool {
		r, g, bb, _ := im.At(b.Min.X+x, b.Min.Y+y).RGBA()
		l := int((r + g + bb) / 3 >> 8)
		if inv {
			return l > 255-thr
		}
		return l < thr
	}
	full := func(y int) bool {
		n := 0
		for x := 0; x < W; x++ {
			if dark(x, y) {
				n++
			}
		}
		return n > W*9/10
	}
	top, _ := strconv.Atoi(os.Args[2])
	bot, _ := strconv.Atoi(os.Args[3])
	if top < 0 {
		for y := 0; y < H; y++ {
			if full(y) {
				top = y + 1
			}
		}
	}
	if bot < 0 {
		bot = H
	}
	mid := float64(top+bot-1) / 2
	fmt.Printf("size %dx%d inner rows %d..%d mid %.1f\n", W, H, top, bot-1, mid)
	cols := make([]bool, W)
	for x := 0; x < W; x++ {
		for y := top; y < bot; y++ {
			if dark(x, y) {
				cols[x] = true
				break
			}
		}
	}
	for x := 0; x < W; {
		if !cols[x] {
			x++
			continue
		}
		s := x
		gap := 0
		for x < W && gap <= 4 {
			if cols[x] {
				gap = 0
			} else {
				gap++
			}
			x++
		}
		e := x - gap - 1
		t, bm := bot, top
		for xx := s; xx <= e; xx++ {
			for y := top; y < bot; y++ {
				if dark(xx, y) {
					if y < t {
						t = y
					}
					if y > bm {
						bm = y
					}
				}
			}
		}
		c := float64(t+bm) / 2
		fmt.Printf("x %4d-%4d  rows %d-%d  centre %.1f  off %+.1f\n", s, e, t, bm, c, c-mid)
	}
}
