package main

import (
	"image"
	"image/color"
	"image/png"
	"os"
	"path/filepath"
	"testing"
)

// cardRows counts the dark pixels in rows y0..y1 of a gray image.
func darkIn(g *image.Gray, y0, y1 int) int {
	n := 0
	for y := y0; y < y1; y++ {
		for x := 0; x < g.Bounds().Dx(); x++ {
			if g.GrayAt(x, y).Y < 128 {
				n++
			}
		}
	}
	return n
}

// TestReadingCard draws the Now reading card in the Tab and Classic styles
// (the simulator's sample books), and checks it goes when Library is locked.
// KOS_SHOT=<folder> keeps the pictures to look at.
func TestReadingCard(t *testing.T) {
	for _, style := range []string{"tab", "classic"} {
		k := newTestKernel(t)
		b := k.Lock.nowReading()
		if b == nil || b.Title == "" {
			t.Fatalf("no book now reading: %v", b)
		}
		draw := func(widget string) *image.Gray {
			_ = k.Settings.Merge(map[string]any{"lockscreen": map[string]any{"style": style, "widget": widget, "showTasks": false, "showEvents": false}})
			return k.Lock.Render(1072, 1448).(*image.Gray)
		}
		none, card := draw("none"), draw("reading")
		if dir := os.Getenv("KOS_SHOT"); dir != "" {
			f, _ := os.Create(filepath.Join(dir, "reading-"+style+".png"))
			_ = png.Encode(f, card)
			f.Close()
		}
		// the card is in the lower part of the screen
		if d := darkIn(card, 900, 1448) - darkIn(none, 900, 1448); d < 500 {
			t.Fatalf("%s: the card added only %d dark pixels", style, d)
		}
		// App lock on Library: no card
		_ = k.Settings.Merge(map[string]any{"appLock": map[string]any{"apps": []any{"library"}}})
		_ = k.Secrets.Set(appLockPinSecret, "salt$hash")
		if k.Lock.nowReading() != nil {
			t.Fatalf("%s: a book shown with Library locked", style)
		}
	}
}

// TestDrawScaled: a cover is cropped to the box's shape and averaged.
func TestDrawScaled(t *testing.T) {
	src := image.NewGray(image.Rect(0, 0, 300, 300)) // square: cropped to 2:3
	for y := 0; y < 300; y++ {
		for x := 0; x < 300; x++ {
			v := uint8(255)
			if x < 150 {
				v = 0
			}
			src.SetGray(x, y, color.Gray{v})
		}
	}
	c := &canvas{img: image.NewGray(image.Rect(0, 0, 100, 100))}
	c.drawScaled(src, 10, 10, 40, 60)
	if c.img.GrayAt(15, 40).Y != 0 || c.img.GrayAt(45, 40).Y != 255 {
		t.Fatalf("left %d right %d", c.img.GrayAt(15, 40).Y, c.img.GrayAt(45, 40).Y)
	}
	if c.img.GrayAt(5, 5).Y != 0 || c.img.GrayAt(55, 40).Y != 0 { // untouched outside (zero)
		t.Fatal("drew outside the box")
	}
}
