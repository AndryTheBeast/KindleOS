package main

import (
	"fmt"
	"image"
	"image/draw"
	"image/png"
	"math/rand"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

// partWide measures a shape on a wider sheet.
func partWide(t *testing.T, p part) float64 {
	s := &sheet{r: rand.New(rand.NewSource(7))}
	s.rect(-300, -300, 700, 500, 200)
	p.draw(&pen{s: s, ink: 0, mid: 60, lit: 255, night: true})
	g, err := svgRaster([]byte(fmt.Sprintf(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="-200 -200 400 300">%s</svg>`, s.b.String())), 400, 300)
	if err != nil {
		t.Fatal(err)
	}
	x0, x1 := 400, 0
	for y := range 300 {
		for x := range 400 {
			if v := g.Pix[y*g.Stride+x]; v < 90 || v > 235 && y > 110 && y < 190 && p.id != "lighthouse" && p.id != "fire" && p.id != "candle" && p.id != "lamp" && p.id != "lantern" {
				x0, x1 = min(x0, x), max(x1, x)
			}
		}
	}
	return float64(x1 - x0)
}

// Every thing that can be drawn is drawn, by day and by night, and is about as
// high as it says; DRAW_SHEET=DIR leaves a sheet of them all to look at.
func TestDrawParts(t *testing.T) {
	const cell, cols = 200, 9
	rows := (len(drawParts) + cols - 1) / cols
	for _, night := range []bool{false, true} {
		sheetAll := image.NewGray(image.Rect(0, 0, cols*cell, rows*cell))
		for i, p := range drawParts {
			s := &sheet{r: rand.New(rand.NewSource(7))}
			back, ink, mid, lit := 236.0, 34.0, 118.0, 246.0
			if night {
				back, ink, mid, lit = 74, 6, 120, 232
			}
			s.rect(-150, -160, 300, 300, back)
			p.draw(&pen{s: s, ink: ink, mid: mid, lit: lit, night: night})
			svg := fmt.Sprintf(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="-80 -125 160 160">%s</svg>`, s.b.String())
			g, err := svgRaster([]byte(svg), cell, cell)
			if err != nil {
				t.Fatalf("%s: %v", p.id, err)
			}
			b := g.Pix[0]
			top, foot := cell, 0
			for y := range cell {
				for x := range cell {
					if d := int(g.Pix[y*g.Stride+x]) - int(b); (d > 60 || d < -60) && x > 20 && x < cell-20 {
						top, foot = min(top, y), max(foot, y)
					}
				}
			}
			if h := float64(foot-top) * 160 / cell; h < 35 || h > 140 {
				t.Errorf("%s (night %v) is %.0f high of 100", p.id, night, h)
			}
			wide := partWide(t, p)
			if (wide < p.w*76 || wide > p.w*124) && p.id != "planet" { // (a planet is gray in gray)
				t.Errorf("%s: %.0f wide, and the list says %.0f", p.id, wide, p.w*100)
			}
			at := image.Pt(i%cols*cell, i/cols*cell)
			draw.Draw(sheetAll, image.Rectangle{at, at.Add(image.Pt(cell, cell))}, g, image.Point{}, draw.Src)
		}
		if dir := os.Getenv("DRAW_SHEET"); dir != "" {
			f, err := os.Create(filepath.Join(dir, fmt.Sprintf("parts-%v.png", night)))
			if err != nil {
				t.Fatal(err)
			}
			_ = png.Encode(f, sheetAll)
			f.Close()
		}
	}
	// no word means two things
	seen := map[string]string{}
	for _, p := range drawParts {
		for _, w := range strings.Fields(p.words) {
			if o := seen[w]; o != "" {
				t.Errorf("%q is %s and %s", w, o, p.id)
			}
			seen[w] = p.id
		}
	}
}
