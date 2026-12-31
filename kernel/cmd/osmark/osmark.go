// Package osmark holds KindleOS's own mark for the programs that draw the
// Library cover (mkcover) and the README's wordmark (mkwordmark). mark.png is
// made by tools/os-icon.js from the drawing "kindleos" in ui/js/icons.js.
package osmark

import (
	"bytes"
	_ "embed"
	"image"
	"image/color"
	"image/draw"
	"image/png"

	xdraw "golang.org/x/image/draw"
)

//go:embed mark.png
var file []byte

// mask is the mark's drawn ink alone, cut to its edges.
func mask() *image.Alpha {
	src, err := png.Decode(bytes.NewReader(file))
	if err != nil {
		panic(err)
	}
	b, ink := src.Bounds(), image.Rectangle{}
	all := image.NewAlpha(b)
	for y := b.Min.Y; y < b.Max.Y; y++ {
		for x := b.Min.X; x < b.Max.X; x++ {
			_, _, _, a := src.At(x, y).RGBA()
			all.SetAlpha(x, y, color.Alpha{A: uint8(a >> 8)})
			if a > 0x7fff {
				ink = ink.Union(image.Rect(x, y, x+1, y+1))
			}
		}
	}
	return all.SubImage(ink).(*image.Alpha)
}

// Width is how wide the mark's ink is when it is h high.
func Width(h int) int {
	b := mask().Bounds()
	return (b.Dx()*h + b.Dy()/2) / b.Dy()
}

// Draw puts the mark's ink into dst, h high, its upper left corner at x, y.
func Draw(dst draw.Image, x, y, h int, ink color.Color) {
	m := mask()
	r := image.Rect(0, 0, Width(h), h)
	small := image.NewAlpha(r)
	xdraw.CatmullRom.Scale(small, r, m, m.Bounds(), xdraw.Src, nil)
	draw.DrawMask(dst, r.Add(image.Pt(x, y)), image.NewUniform(ink), image.Point{}, small, image.Point{}, draw.Over)
}
