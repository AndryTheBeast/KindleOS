// mkcover draws the KindleOS Library cover (PNG) used by the scriptlet.
// Usage: go run ./cmd/mkcover out.png
package main

import (
	"image"
	"image/color"
	"image/draw"
	"image/png"
	"os"

	"golang.org/x/image/font"
	"golang.org/x/image/font/gofont/gobold"
	"golang.org/x/image/font/gofont/goregular"
	"golang.org/x/image/font/opentype"
	"golang.org/x/image/math/fixed"

	"github.com/AndryTheBeast/KindleOS/kernel/cmd/osmark"
)

func face(ttf []byte, size float64) font.Face {
	f, _ := opentype.Parse(ttf)
	fc, _ := opentype.NewFace(f, &opentype.FaceOptions{Size: size, DPI: 72, Hinting: font.HintingFull})
	return fc
}

func text(img draw.Image, s string, f font.Face, y int, c color.Color) {
	w := font.MeasureString(f, s).Round()
	d := &font.Drawer{Dst: img, Src: image.NewUniform(c), Face: f, Dot: fixed.P((img.Bounds().Dx()-w)/2, y)}
	d.DrawString(s)
}

func rect(img draw.Image, x, y, w, h int, c color.Color) {
	draw.Draw(img, image.Rect(x, y, x+w, y+h), image.NewUniform(c), image.Point{}, draw.Src)
}

func main() {
	W, H := 400, 600
	img := image.NewGray(image.Rect(0, 0, W, H))
	black, white, gray := color.Gray{0}, color.Gray{255}, color.Gray{170}
	rect(img, 0, 0, W, H, black)
	// the mark, as far above the title as the picture lets it breathe
	const high = 176
	osmark.Draw(img, (W-osmark.Width(high))/2, 104, high, white)
	text(img, "KindleOS", face(gobold.TTF, 70), 380, white)
	text(img, "your Kindle, reimagined", face(goregular.TTF, 25), 425, gray)
	text(img, "AndryTheBeast", face(gobold.TTF, 24), 555, white)
	out, err := os.Create(os.Args[1])
	if err != nil {
		panic(err)
	}
	defer out.Close()
	_ = png.Encode(out, img)
}
