package prep

import (
	"bytes"
	"encoding/binary"
	"errors"
	"image"
	_ "image/gif"
	_ "image/jpeg"
	"image/png"
	"math"
	"os"
	"path/filepath"
	"strings"

	"github.com/AndryTheBeast/KindleOS/kernel/bookread"
	_ "golang.org/x/image/bmp"
	_ "golang.org/x/image/tiff"
	_ "golang.org/x/image/webp"
)

// Look is how a user wants the pictures. (Exact work, done here at once: no AI is asked. A model
// that writes words can't make a picture gray, and one that could would draw another picture.)
type Look struct {
	Fill bool   `json:"fill"` // fills the screen, its edges cut; else the whole picture is seen
	Turn bool   `json:"turn"` // a wide one is turned on its side, so it is larger
	Tone int    `json:"tone"` // -2 darker to 2 lighter
	Kind string `json:"kind"` // photo, drawing, "" told by itself
}

const picMost = 120e6 // dots; more isn't opened

var picExt = map[string]bool{".jpg": true, ".jpeg": true, ".png": true, ".gif": true, ".webp": true, ".bmp": true, ".tif": true, ".tiff": true}

// IsPicture: a file of this name is a picture that can be made ready.
func IsPicture(name string) bool { return picExt[strings.ToLower(filepath.Ext(name))] }

// Pictures of a kind that is known, and not read here.
var otherPic = map[string]string{".heic": "HEIC", ".heif": "HEIF", ".avif": "AVIF", ".psd": "Photoshop", ".raw": "raw", ".cr2": "raw", ".nef": "raw", ".svg": "SVG"}

// decode is a picture in grays, the right way up.
func decode(raw []byte) (*image.Gray, error) {
	c, _, err := image.DecodeConfig(bytes.NewReader(raw))
	if err != nil {
		return nil, errors.New("this picture can’t be read")
	}
	if float64(c.Width)*float64(c.Height) > picMost || c.Width < 1 || c.Height < 1 {
		return nil, errors.New("this picture is too large to be opened")
	}
	img, _, err := image.Decode(bytes.NewReader(raw))
	if err != nil {
		return nil, errors.New("this picture can’t be read: it may be damaged")
	}
	return upright(bookread.OnPaper(img), orientation(raw)), nil
}

// orientation: how the camera was held, as a JPEG says it (Exif tag 0x0112), 1 to 8.
func orientation(b []byte) int {
	if len(b) < 4 || b[0] != 0xff || b[1] != 0xd8 {
		return 1
	}
	for i := 2; i+4 < len(b) && b[i] == 0xff; {
		kind, n := b[i+1], int(binary.BigEndian.Uint16(b[i+2:]))
		if kind == 0xda || n < 2 || i+2+n > len(b) {
			break
		}
		if d := b[i+4 : i+2+n]; kind == 0xe1 && len(d) > 14 && string(d[:6]) == "Exif\x00\x00" {
			t := d[6:]
			var o binary.ByteOrder = binary.BigEndian
			if t[0] == 'I' {
				o = binary.LittleEndian
			}
			at := int(o.Uint32(t[4:]))
			if at < 8 || at+2 > len(t) {
				return 1
			}
			for k, l := 0, int(o.Uint16(t[at:])); k < l; k++ {
				e := at + 2 + 12*k
				if e+12 > len(t) {
					return 1
				}
				if o.Uint16(t[e:]) == 0x0112 {
					if v := int(o.Uint16(t[e+8:])); v >= 1 && v <= 8 {
						return v
					}
				}
			}
			return 1
		}
		i += 2 + n
	}
	return 1
}

func upright(g *image.Gray, how int) *image.Gray {
	if how <= 1 {
		return g
	}
	w, h := g.Rect.Dx(), g.Rect.Dy()
	W, H := w, h
	if how >= 5 {
		W, H = h, w
	}
	out := image.NewGray(image.Rect(0, 0, W, H))
	for y := 0; y < h; y++ {
		for x := 0; x < w; x++ {
			X, Y := x, y
			switch how {
			case 2:
				X = w - 1 - x
			case 3:
				X, Y = w-1-x, h-1-y
			case 4:
				Y = h - 1 - y
			case 5:
				X, Y = y, x
			case 6:
				X, Y = h-1-y, x
			case 7:
				X, Y = h-1-y, w-1-x
			case 8:
				X, Y = y, w-1-x
			}
			out.Pix[Y*out.Stride+X] = g.Pix[y*g.Stride+x]
		}
	}
	return out
}

// fit makes it no larger than w × h, whole.
func fit(g *image.Gray, w, h int) *image.Gray {
	k := math.Min(1, math.Min(float64(w)/float64(g.Rect.Dx()), float64(h)/float64(g.Rect.Dy())))
	return bookread.ShrinkGray(g, max(1, int(math.Round(float64(g.Rect.Dx())*k))), max(1, int(math.Round(float64(g.Rect.Dy())*k))))
}

func cut(g *image.Gray, r image.Rectangle) *image.Gray {
	out := image.NewGray(image.Rect(0, 0, r.Dx(), r.Dy()))
	for y := 0; y < r.Dy(); y++ {
		copy(out.Pix[y*out.Stride:], g.Pix[(r.Min.Y+y)*g.Stride+r.Min.X:(r.Min.Y+y)*g.Stride+r.Max.X])
	}
	return out
}

// drawing: mostly paper and ink, little between: lines stay lines, no dots are strewn.
func drawing(g *image.Gray) bool {
	ends, all := 0, 0
	for y := 0; y < g.Rect.Dy(); y += 3 {
		for x := 0; x < g.Rect.Dx(); x += 3 {
			if v := g.Pix[y*g.Stride+x]; v < 40 || v > 225 {
				ends++
			}
			all++
		}
	}
	return ends*100 >= all*82
}

// tones: what is darkest becomes black, what is lightest white (half a percent at each end counts
// for nothing), and the middle a little lighter than on a lit screen, as E-Ink shows it darker.
func tones(g *image.Gray, tone int, line bool) {
	var h [256]int
	for y := 0; y < g.Rect.Dy(); y++ {
		for _, v := range g.Pix[y*g.Stride : y*g.Stride+g.Rect.Dx()] {
			h[v]++
		}
	}
	all := g.Rect.Dx() * g.Rect.Dy()
	lo, hi := 0, 255
	for n := 0; lo < 255; lo++ {
		if n += h[lo]; n > all/200 {
			break
		}
	}
	for n := 0; hi > 0; hi-- {
		if n += h[hi]; n > all/200 {
			break
		}
	}
	lo, hi = min(lo, 90), max(hi, 150) // (a picture of fog stays one)
	if hi-lo < 40 {
		lo, hi = 0, 255
	}
	gamma := 0.88 * math.Pow(1.25, float64(-tone))
	if line {
		gamma = 1.15 * math.Pow(1.25, float64(-tone))
	}
	var l [256]uint8
	for i := range l {
		v := math.Max(0, math.Min(1, float64(i-lo)/float64(hi-lo)))
		l[i] = uint8(math.Round(255 * math.Pow(v, gamma)))
	}
	for i, v := range g.Pix {
		g.Pix[i] = l[v]
	}
}

// sharpen a little: making it smaller has softened every edge.
func sharpen(g *image.Gray) *image.Gray {
	w, h := g.Rect.Dx(), g.Rect.Dy()
	out := image.NewGray(g.Rect)
	copy(out.Pix, g.Pix)
	for y := 1; y < h-1; y++ {
		for x := 1; x < w-1; x++ {
			i := y*g.Stride + x
			v := int(g.Pix[i])
			d := 4*v - int(g.Pix[i-1]) - int(g.Pix[i+1]) - int(g.Pix[i-g.Stride]) - int(g.Pix[i+g.Stride])
			out.Pix[i] = uint8(max(0, min(255, v+d/6)))
		}
	}
	return out
}

// strew makes 16 grays of 256 and hands what is lost to the dots beside (Floyd and Steinberg), so
// that a sky has no steps.
func strew(g *image.Gray) {
	w, h := g.Rect.Dx(), g.Rect.Dy()
	now, next := make([]int, w+2), make([]int, w+2)
	for y := 0; y < h; y++ {
		row := g.Pix[y*g.Stride : y*g.Stride+w]
		for x := range row {
			v := int(row[x])*16 + now[x+1]
			q := max(0, min(15, (v+136)/272))
			row[x] = uint8(q * 17)
			e := v - q*272
			now[x+2] += e * 7 / 16
			next[x] += e * 3 / 16
			next[x+1] += e * 5 / 16
			next[x+2] += e / 16
		}
		now, next = next, now
		for i := range next {
			next[i] = 0
		}
	}
}

// ready is the picture for the Kindle's screen.
func ready(raw []byte, l Look) (*image.Gray, error) {
	g, err := decode(raw)
	if err != nil {
		return nil, err
	}
	W, H := bookread.ShotW, bookread.ShotH
	if l.Turn && g.Rect.Dx() > g.Rect.Dy()*11/10 {
		g = upright(g, 6)
	}
	line := l.Kind == "drawing" || l.Kind == "" && drawing(g)
	large := g.Rect.Dx() > W || g.Rect.Dy() > H
	if l.Fill && g.Rect.Dx()*2 >= W && g.Rect.Dy()*2 >= H { // (a small one would be blown up)
		w, h := g.Rect.Dx(), g.Rect.Dy()
		cw, ch := w, h
		if w*H > h*W {
			cw = h * W / H
		} else {
			ch = w * H / W
		}
		g = cut(g, image.Rect((w-cw)/2, (h-ch)/2, (w-cw)/2+cw, (h-ch)/2+ch))
	}
	g = fit(g, W, H)
	tones(g, l.Tone, line)
	if large {
		g = sharpen(g)
	}
	if !line {
		strew(g)
	}
	return g, nil
}

// Picture makes a picture ready: the right way up, the screen's size, 16 grays, PNG.
func Picture(p, dir string, l Look) (*Result, error) {
	raw, err := os.ReadFile(p)
	if err != nil {
		return nil, err
	}
	if what := otherPic[strings.ToLower(filepath.Ext(p))]; what != "" {
		return nil, errors.New("a picture of the kind " + what + " can’t be read here: save it as JPEG or PNG")
	}
	g, err := ready(raw, l)
	if err != nil {
		return nil, err
	}
	b, err := bookread.Gray16PNG(g)
	if err != nil {
		return nil, err
	}
	out, err := newFile(dir, p, ".png")
	if err != nil {
		return nil, err
	}
	if err := os.WriteFile(out, b, 0o644); err != nil {
		return nil, err
	}
	return &Result{Path: out, Ext: ".png"}, nil
}

// Preview is a picture before (in grays, only made small) and after, no wider than w.
func Preview(p string, l Look, w int, after bool) ([]byte, error) {
	raw, err := os.ReadFile(p)
	if err != nil {
		return nil, err
	}
	var g *image.Gray
	if after {
		g, err = ready(raw, l)
	} else {
		g, err = decode(raw)
	}
	if err != nil {
		return nil, err
	}
	var b bytes.Buffer
	err = (&png.Encoder{CompressionLevel: png.BestSpeed}).Encode(&b, fit(g, w, w*bookread.ShotH/bookread.ShotW))
	return b.Bytes(), err
}
