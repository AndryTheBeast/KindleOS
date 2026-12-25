// mkwordmark draws the KindleOS wordmark for the README: the open-book mark
// of the Library cover beside "KindleOS", on a transparent background, in
// white (for dark pages) and black (for light pages).
// Usage: go run ./cmd/mkwordmark docs
// writes docs/wordmark-dark.png and docs/wordmark-light.png (1040×240).
package main

import (
	"image"
	"image/color"
	"image/draw"
	"image/png"
	"os"
	"path/filepath"

	"golang.org/x/image/font"
	"golang.org/x/image/font/gofont/gobold"
	"golang.org/x/image/font/opentype"
	"golang.org/x/image/math/fixed"
)

const W, H = 1040, 240

func main() {
	dir := "."
	if len(os.Args) > 1 {
		dir = os.Args[1]
	}
	for name, ink := range map[string]color.Color{
		"wordmark-dark.png":  color.White,
		"wordmark-light.png": color.Black,
	} {
		if err := write(filepath.Join(dir, name), draw1(ink)); err != nil {
			panic(err)
		}
	}
}

func draw1(ink color.Color) *image.RGBA {
	img := image.NewRGBA(image.Rect(0, 0, W, H))
	fill := image.NewUniform(ink)
	rect := func(x, y, w, h int) { draw.Draw(img, image.Rect(x, y, x+w, y+h), fill, image.Point{}, draw.Src) }

	f, _ := opentype.Parse(gobold.TTF)
	face, _ := opentype.NewFace(f, &opentype.FaceOptions{Size: 150, DPI: 72, Hinting: font.HintingFull})
	word := "KindleOS"
	b, _ := font.BoundString(face, word) // the drawn ink, from the pen's origin
	inkW := (b.Max.X - b.Min.X).Ceil()
	inkTop, inkBot := b.Min.Y.Floor(), b.Max.Y.Ceil() // relative to the baseline

	// the mark: two pages of six lines and a spine, as tall as the capitals
	// as on the cover: the gap each side of the spine is one line thick
	const pageW, gap = 96, 56
	capH := -inkTop
	line := capH / 10
	step := (capH - line) / 5
	markW := 2*pageW + 3*line
	total := markW + gap + inkW
	x0 := (W - total) / 2
	// centre all the ink: from the spine's top to the lower of the spine's
	// foot and the letters' bottom
	below := inkBot
	if line > below {
		below = line
	}
	baseline := (H-(capH+line+below))/2 + capH + line
	top := baseline - capH
	for i := 0; i < 6; i++ {
		y := top + i*step
		rect(x0, y, pageW, line)
		rect(x0+markW-pageW, y, pageW, line)
	}
	rect(x0+markW/2-line/2, top-line, line, capH+2*line)

	d := &font.Drawer{Dst: img, Src: fill, Face: face,
		Dot: fixed.P(x0+markW+gap-b.Min.X.Floor(), baseline)}
	d.DrawString(word)
	return img
}

func write(path string, img image.Image) error {
	out, err := os.Create(path)
	if err != nil {
		return err
	}
	defer out.Close()
	return png.Encode(out, img)
}
