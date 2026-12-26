package main

import (
	"bytes"
	"image"
	"image/png"
	"os"
	"path/filepath"
	"testing"
)

// The Kindle 11th gen's panel is 8-bit grey with rows padded past the visible
// width; others are inverted grey, RGB565 or 32-bit.
func TestFramebufferToPNG(t *testing.T) {
	dir := t.TempDir()
	read := func(in fbInfo, mem []byte) *image.Gray {
		t.Helper()
		p := filepath.Join(dir, "shot.png")
		if err := fbToPNG(bytes.NewReader(mem), in, p); err != nil {
			t.Fatal(err)
		}
		f, _ := os.Open(p)
		defer f.Close()
		img, err := png.Decode(f)
		if err != nil {
			t.Fatal(err)
		}
		return img.(*image.Gray)
	}
	// 3×2 visible, stride 8, panned down one row
	mem := make([]byte, 8*3)
	copy(mem[8:], []byte{0, 128, 255})
	copy(mem[16:], []byte{10, 20, 30})
	g := read(fbInfo{xres: 3, yres: 2, yoff: 1, bpp: 8, lineLen: 8}, mem)
	if g.Bounds().Dx() != 3 || g.Bounds().Dy() != 2 || g.GrayAt(1, 0).Y != 128 || g.GrayAt(2, 1).Y != 30 {
		t.Fatalf("8-bit: %v", g.Pix)
	}
	if g := read(fbInfo{xres: 3, yres: 1, yoff: 1, bpp: 8, gray: 2, lineLen: 8}, mem); g.GrayAt(0, 0).Y != 255 || g.GrayAt(2, 0).Y != 0 {
		t.Fatalf("inverted: %v", g.Pix)
	}
	if g := read(fbInfo{xres: 2, yres: 1, bpp: 16, lineLen: 4}, []byte{0xff, 0xff, 0, 0}); g.GrayAt(0, 0).Y != 255 || g.GrayAt(1, 0).Y != 0 {
		t.Fatalf("RGB565: %v", g.Pix)
	}
	in32 := fbInfo{xres: 1, yres: 1, bpp: 32, lineLen: 4, red: [2]uint32{16, 8}, green: [2]uint32{8, 8}, blue: [2]uint32{0, 8}}
	if g := read(in32, []byte{255, 255, 255, 0}); g.GrayAt(0, 0).Y != 255 {
		t.Fatalf("32-bit: %v", g.Pix)
	}
	if err := fbToPNG(bytes.NewReader(mem), fbInfo{xres: 3, yres: 9, bpp: 8, lineLen: 8}, filepath.Join(dir, "x.png")); err == nil {
		t.Fatal("a short framebuffer should fail")
	}
	if err := fbToPNG(bytes.NewReader(mem), fbInfo{xres: 3, yres: 1, bpp: 4}, filepath.Join(dir, "x.png")); err == nil {
		t.Fatal("4-bit should be refused")
	}
}

// kosd started with no PATH (the Library on FW 5.17) still finds lipc-*.
func TestSystemPath(t *testing.T) {
	if got := systemPath(""); got != "/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin" {
		t.Fatal(got)
	}
	if got := systemPath("/mnt/us/bin:/usr/bin:/mnt/us/bin"); got != "/mnt/us/bin:/usr/bin:/usr/local/bin:/bin:/usr/sbin:/sbin" {
		t.Fatal(got)
	}
}
