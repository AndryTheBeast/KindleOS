package bookread

import (
	"bytes"
	"image"
	"image/color"
	"image/draw"
	"image/png"
)

const ( // the Kindle's screen
	ShotW = 1072
	ShotH = 1448
)

// OnPaper is a picture in grays; what is see-through is white.
func OnPaper(img image.Image) *image.Gray {
	r := img.Bounds()
	if g, ok := img.(*image.Gray); ok && r.Min == (image.Point{}) {
		return g
	}
	g := image.NewGray(image.Rect(0, 0, r.Dx(), r.Dy()))
	draw.Draw(g, g.Rect, image.White, image.Point{}, draw.Src)
	draw.Draw(g, g.Rect, img, r.Min, draw.Over)
	return g
}

// ShrinkGray makes g smaller, each new dot the average of all it covers (the
// Kindle's browser skips dots instead, which breaks thin lines).
func ShrinkGray(g *image.Gray, w, h int) *image.Gray {
	gw, gh := g.Rect.Dx(), g.Rect.Dy()
	if w >= gw && h >= gh {
		return g
	}
	out := image.NewGray(image.Rect(0, 0, w, h))
	// across first, in 1/256 of a dot, then down
	mid := make([]uint32, w*gh)
	step := uint64(gw) << 8 / uint64(w)
	for y := 0; y < gh; y++ {
		row := g.Pix[y*g.Stride : y*g.Stride+gw]
		for x := 0; x < w; x++ {
			mid[y*w+x] = span256(func(i int) uint32 { return uint32(row[i]) << 8 }, uint64(x)*step, step, gw)
		}
	}
	step = uint64(gh) << 8 / uint64(h)
	for x := 0; x < w; x++ {
		for y := 0; y < h; y++ {
			v := span256(func(i int) uint32 { return mid[i*w+x] }, uint64(y)*step, step, gh)
			out.Pix[y*out.Stride+x] = uint8(min((v+128)>>8, 255))
		}
	}
	return out
}

// span256 is the average of n dots over [from, from+size), both in 1/256 of a dot.
func span256(at func(int) uint32, from, size uint64, n int) uint32 {
	var sum, all uint64
	for end := from + size; from < end; {
		i := from >> 8
		if i >= uint64(n) {
			break
		}
		part := min((i+1)<<8, end) - from
		sum += uint64(at(int(i))) * part
		all += part
		from += part
	}
	if all == 0 {
		return at(n - 1)
	}
	return uint32(sum / all)
}

var grays16 = func() color.Palette {
	p := make(color.Palette, 16)
	for i := range p {
		p[i] = color.Gray{Y: uint8(i * 17)}
	}
	return p
}()

func Gray16PNG(g *image.Gray) ([]byte, error) {
	w, h := g.Rect.Dx(), g.Rect.Dy()
	p := image.NewPaletted(image.Rect(0, 0, w, h), grays16)
	for y := 0; y < h; y++ {
		src, dst := g.Pix[y*g.Stride:y*g.Stride+w], p.Pix[y*p.Stride:y*p.Stride+w]
		for x, v := range src {
			dst[x] = uint8((int(v) + 8) / 17)
		}
	}
	var b bytes.Buffer
	err := png.Encode(&b, p)
	return b.Bytes(), err
}
