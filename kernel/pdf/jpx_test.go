package pdf

import (
	"os"
	"path/filepath"
	"testing"
	"time"
)

// Pictures made by ffmpeg (both kinds of waves, tiles, layers, every order of
// packets), and what it reads in them itself.
func TestJPXLikeOthers(t *testing.T) {
	l, _ := filepath.Glob("testdata/*.j[p2][2k]")
	if len(l) < 6 {
		t.Fatal("the pictures are missing")
	}
	for _, f := range l {
		b, _ := os.ReadFile(f)
		want, _ := os.ReadFile(f + ".gray")
		p := decodeJPX(b, 1<<20, 1<<20)
		if p == nil || len(want) != p.w*p.h {
			t.Errorf("%s: %v", f, p)
			continue
		}
		if most, _ := far(grayOf(p), want); most > 2 {
			t.Errorf("%s: %d off", f, most)
		}
		h := decodeJPX(b, p.w/2, p.h/2)
		if h.w >= p.w || h.w < p.w/2 {
			t.Errorf("%s: %d dots for %d", f, h.w, p.w/2)
		}
	}
}

// Damaged or cut off: what is there, or nothing; never a crash or a long wait.
func TestJPXDamaged(t *testing.T) {
	from := time.Now()
	l, _ := filepath.Glob("testdata/*.j[p2][2k]")
	for _, f := range l {
		b, _ := os.ReadFile(f)
		for i := 0; i < len(b); i++ {
			if i > 260 && i%23 != 0 {
				continue
			}
			for _, x := range []byte{0xff, 0x01, 0x80} {
				c := append([]byte(nil), b...)
				c[i] ^= x
				if p := decodeJPX(c, 1<<20, 1<<20); p != nil && p.w*p.h < 1<<20 {
					grayOf(p)
				}
			}
			if i%5 == 0 {
				decodeJPX(b[:i], 20, 20)
			}
		}
	}
	if d := time.Since(from); d > 60*time.Second {
		t.Errorf("it took %v", d)
	}
}
