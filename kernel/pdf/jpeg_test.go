package pdf

import (
	"bytes"
	"image"
	"image/color"
	"image/jpeg"
	"math"
	"os"
	"path/filepath"
	"runtime"
	"strings"
	"testing"
)

// the pictures Go itself is tested with
func goPictures(t testing.TB, like string) map[string][]byte {
	out := map[string][]byte{}
	l, _ := filepath.Glob(filepath.Join(runtime.GOROOT(), "src", "image", "testdata", like))
	for _, f := range l {
		if b, err := os.ReadFile(f); err == nil {
			out[filepath.Base(f)] = b
		}
	}
	if len(out) == 0 {
		t.Skip("Go's own pictures aren't here")
	}
	return out
}

func grayOf(p *picture) []uint8 {
	out := make([]uint8, p.w*p.h)
	for y := 0; y < p.h; y++ {
		p.gray(y, out[y*p.w:(y+1)*p.w])
	}
	return out
}

// far is how far two pictures are apart: the most, and on average.
func far(a, b []uint8) (most int, mean float64) {
	for i := range a {
		d := int(a[i]) - int(b[i])
		if d < 0 {
			d = -d
		}
		most, mean = max(most, d), mean+float64(d)
	}
	return most, mean / float64(max(1, len(a)))
}

func TestJPEGLikeGo(t *testing.T) {
	for name, b := range goPictures(t, "*.jpeg") {
		img, err := jpeg.Decode(bytes.NewReader(b))
		if err != nil {
			continue
		}
		d := &Doc{}
		p := d.jpeg(b, nil, nil)
		if p == nil {
			t.Errorf("%s: %v", name, d.missed)
			continue
		}
		r := img.Bounds()
		if p.w != r.Dx() || p.h != r.Dy() {
			t.Errorf("%s: %d by %d, not %v", name, p.w, p.h, r)
			continue
		}
		want := make([]uint8, p.w*p.h)
		for y := 0; y < p.h; y++ {
			for x := 0; x < p.w; x++ {
				switch m := img.(type) {
				case *image.YCbCr:
					want[y*p.w+x] = m.Y[m.YOffset(x, y)]
				case *image.CMYK:
					continue // (Go turns the inks round: looked at below)
				default:
					want[y*p.w+x] = color.GrayModel.Convert(m.At(x, y)).(color.Gray).Y
				}
			}
		}
		if _, ok := img.(*image.CMYK); ok {
			continue
		}
		if most, mean := far(grayOf(p), want); most > 6 || mean > 1 {
			t.Errorf("%s: %d off, %.2f on average", name, most, mean)
		}
	}
}

// added makes a picture w by h dots, each the mean of those it covers.
func added(a []uint8, aw, ah, w, h int) []uint8 {
	out := make([]uint8, w*h)
	k, l := (aw+w-1)/w, (ah+h-1)/h
	for y := 0; y < h; y++ {
		for x := 0; x < w; x++ {
			s, c := 0, 0
			for v := min(ah-1, y*l); v < min(ah, y*l+l); v++ {
				for u := min(aw-1, x*k); u < min(aw, x*k+k); u++ {
					s, c = s+int(a[v*aw+u]), c+1
				}
			}
			out[y*w+x] = uint8(s / max(1, c))
		}
	}
	return out
}

// Smaller, it is the same picture: like the large one with its dots added up.
func TestJPEGSmaller(t *testing.T) {
	for name, b := range goPictures(t, "video-001*.jpeg") {
		d := &Doc{}
		whole := d.jpeg(b, nil, nil)
		if whole == nil {
			t.Errorf("%s: %v", name, d.missed)
			continue
		}
		full := grayOf(whole)
		for _, n := range []int{2, 4, 8} {
			d.want = [2]int{(whole.w + n - 1) / n, (whole.h + n - 1) / n}
			p := d.jpeg(b, nil, nil)
			if p.w < (whole.w+n-1)/n || p.h < (whole.h+n-1)/n || p.w > whole.w {
				t.Errorf("%s at 1/%d: %d by %d", name, n, p.w, p.h)
				continue
			}
			// both at the size that was asked for (one whose main plane has fewer
			// dots than the picture stays larger)
			w, h := (whole.w+n-1)/n, (whole.h+n-1)/n
			if _, mean := far(added(grayOf(p), p.w, p.h, w, h), added(full, whole.w, whole.h, w, h)); mean > 4 {
				t.Errorf("%s at 1/%d: %.2f off on average", name, n, mean)
			}
			d.want = [2]int{whole.w/n + 1, whole.h/n + 1}
			if p := d.jpeg(b, nil, nil); p.w < min(whole.w, whole.w/n+1) {
				t.Errorf("%s: %d dots for %d", name, p.w, whole.w/n+1)
			}
			d.want = [2]int{}
		}
	}
}

func madeJPEG(t testing.TB, w, h int) ([]byte, []uint8) {
	m := image.NewRGBA(image.Rect(0, 0, w, h))
	for y := 0; y < h; y++ {
		for x := 0; x < w; x++ {
			v := uint8(127 + 100*math.Sin(float64(x)/9)*math.Cos(float64(y)/7))
			m.Set(x, y, color.RGBA{v, uint8(x), uint8(y), 255})
		}
	}
	var b bytes.Buffer
	if err := jpeg.Encode(&b, m, &jpeg.Options{Quality: 90}); err != nil {
		t.Fatal(err)
	}
	p := (&Doc{}).jpeg(b.Bytes(), nil, nil)
	if p == nil || p.w != w || p.h != h {
		t.Fatalf("%d by %d didn't open", w, h)
	}
	return b.Bytes(), grayOf(p)
}

// A picture with a fault in it is shown as far as it goes.
func TestJPEGDamaged(t *testing.T) {
	b, good := madeJPEG(t, 333, 217)
	for _, at := range []int{len(b) / 2, len(b) * 3 / 4, len(b) - 3} {
		d := &Doc{}
		p := d.jpeg(b[:at], nil, nil)
		if p == nil {
			t.Fatalf("cut at %d: nothing", at)
		}
		top := 333 * (217 * (at - 700) / len(b) * 8 / 10)
		if most, _ := far(grayOf(p)[:top], good[:top]); most > 0 {
			t.Errorf("cut at %d: the part that is there is %d off", at, most)
		}
	}
	// every byte of the head and some of the rest changed, one at a time: no crash, no hang
	for i := 0; i < len(b); i++ {
		if i > 900 && i%37 != 0 {
			continue
		}
		c := append([]byte(nil), b...)
		c[i] ^= 0x55
		if p := (&Doc{}).jpeg(c, nil, nil); p != nil && p.w*p.h < 4<<20 {
			grayOf(p)
		}
	}
	for name, b := range goPictures(t, "*progressive*.jpeg") {
		for i := 0; i < len(b); i += 1 + len(b)/400 {
			c := append([]byte(nil), b...)
			c[i] ^= 0x2a
			if p := (&Doc{}).jpeg(c, nil, nil); p != nil && p.w*p.h < 4<<20 {
				grayOf(p)
			}
			(&Doc{}).jpeg(b[:i], nil, nil)
		}
		_ = name
	}
	for _, s := range []string{"", "\xff\xd8", "\xff\xd8\xff\xd9", "\xff\xd8\xff\xda", strings.Repeat("\xff", 500)} {
		if (&Doc{}).jpeg([]byte(s), nil, nil) != nil {
			t.Errorf("%q is a picture?", s)
		}
	}
}

func BenchmarkJPEG(b *testing.B) {
	f, _ := madeJPEG(b, 2480, 3508)
	run := func(name string, w int) {
		b.Run(name, func(b *testing.B) {
			b.ReportAllocs()
			for i := 0; i < b.N; i++ {
				(&Doc{want: [2]int{w, w}}).jpeg(f, nil, nil)
			}
		})
	}
	run("whole", 0)
	run("half", 1240)
	run("quarter", 620)
	b.Run("Go", func(b *testing.B) {
		b.ReportAllocs()
		for i := 0; i < b.N; i++ {
			_, _ = jpeg.Decode(bytes.NewReader(f))
		}
	})
}
