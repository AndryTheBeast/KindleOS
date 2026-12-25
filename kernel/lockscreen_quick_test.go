package main

import (
	"bytes"
	"image"
	"image/color"
	"image/draw"
	"image/png"
	"math/rand/v2"
	"testing"
)

// The quick ways to fill a rectangle and a rounded one give the very same
// points as the slow ones they replaced.
func TestQuickShapesAreTheSame(t *testing.T) {
	rnd := rand.New(rand.NewPCG(1, 2))
	slow, quick := &canvas{img: image.NewGray(image.Rect(0, 0, 90, 70))}, &canvas{img: image.NewGray(image.Rect(0, 0, 90, 70))}
	same := func(what string, v ...any) {
		t.Helper()
		if !bytes.Equal(slow.img.Pix, quick.img.Pix) {
			t.Fatalf("%s %v: another picture", what, v)
		}
	}
	for i := 0; i < 1500; i++ {
		g := uint8(rnd.IntN(256))
		x, y, w, h := rnd.IntN(110)-10, rnd.IntN(90)-10, rnd.IntN(60)-3, rnd.IntN(60)-3
		if w >= 0 && h >= 0 {
			draw.Draw(slow.img, image.Rect(x, y, x+w, y+h), image.NewUniform(color.Gray{g}), image.Point{}, draw.Src)
		}
		quick.rect(x, y, w, h, g)
		same("rect", x, y, w, h)
		fx, fy, fw, fh := rnd.Float64()*100-10, rnd.Float64()*80-10, rnd.Float64()*60, rnd.Float64()*50
		r := rnd.Float64() * min(fw, fh) / 2
		if i%3 == 0 { // on whole points, as most are
			fx, fy, fw, fh, r = float64(int(fx)), float64(int(fy)), float64(int(fw)), float64(int(fh)), float64(int(r))
		}
		g = uint8(rnd.IntN(256))
		slow.paint(fx-1, fy-1, fx+fw+1, fy+fh+1, g, func(px, py float64) bool { return inRoundRect(px, py, fx, fy, fw, fh, r) })
		quick.roundRect(fx, fy, fw, fh, r, g)
		same("roundRect", fx, fy, fw, fh, r)
	}
	// and what the panel gets is what was drawn
	var b bytes.Buffer
	if err := shownPNG.Encode(&b, quick.img); err != nil {
		t.Fatal(err)
	}
	if im, err := png.Decode(&b); err != nil || !bytes.Equal(im.(*image.Gray).Pix, quick.img.Pix) {
		t.Fatal("the picture changed on its way", err)
	}
}
