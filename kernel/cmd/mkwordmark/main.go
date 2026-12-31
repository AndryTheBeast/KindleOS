// mkwordmark draws the KindleOS wordmark for the README: KindleOS's mark
// (a Kindle with a K) beside "KindleOS", on a transparent background, in
// white (for dark pages) and black (for light pages).
// Usage: go run ./cmd/mkwordmark docs
// writes docs/wordmark-dark.png and docs/wordmark-light.png (1040×240).
package main

import (
	"image"
	"image/color"
	"image/png"
	"os"
	"path/filepath"

	"golang.org/x/image/font"
	"golang.org/x/image/font/gofont/gobold"
	"golang.org/x/image/font/opentype"
	"golang.org/x/image/math/fixed"

	"github.com/AndryTheBeast/KindleOS/kernel/cmd/osmark"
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

	f, _ := opentype.Parse(gobold.TTF)
	face, _ := opentype.NewFace(f, &opentype.FaceOptions{Size: 150, DPI: 72, Hinting: font.HintingFull})
	word := "KindleOS"
	b, _ := font.BoundString(face, word) // the drawn ink, from the pen's origin
	inkW := (b.Max.X - b.Min.X).Ceil()
	inkTop, inkBot := b.Min.Y.Floor(), b.Max.Y.Ceil() // relative to the baseline

	// the mark, higher than the capitals, and the word: centred by their ink,
	// each on the middle of the picture's height
	const high, gap = 154, 46
	markW := osmark.Width(high)
	x0 := (W - markW - gap - inkW) / 2
	osmark.Draw(img, x0, (H-high)/2, high, ink)

	d := &font.Drawer{Dst: img, Src: fill, Face: face,
		Dot: fixed.P(x0+markW+gap-b.Min.X.Floor(), (H-inkTop-inkBot)/2)}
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
