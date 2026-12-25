package main

// The framebuffer's pixels to a PNG (the ioctls that read its layout are in
// fbgrab_linux.go); here so the conversion is tested on any system.

import (
	"encoding/binary"
	"errors"
	"fmt"
	"image"
	"image/png"
	"os"
)

// fbInfo is what the grab needs from fb_var_screeninfo and fb_fix_screeninfo.
type fbInfo struct {
	xres, yres, xoff, yoff, bpp, gray uint32
	red, green, blue                  [2]uint32 // offset, length
	lineLen                           uint32
}

// fbToPNG converts the framebuffer's pixels (8-bit grey, possibly inverted;
// RGB565; 24/32-bit by the channel offsets) to a grey PNG.
func fbToPNG(r interface {
	ReadAt([]byte, int64) (int, error)
}, in fbInfo, path string) error {
	if in.xres == 0 || in.yres == 0 || in.xres > 8192 || in.yres > 8192 {
		return fmt.Errorf("odd framebuffer size %d×%d", in.xres, in.yres)
	}
	bytesPP := in.bpp / 8
	if in.bpp != 8 && in.bpp != 16 && in.bpp != 24 && in.bpp != 32 {
		return fmt.Errorf("a %d-bit framebuffer isn't supported", in.bpp)
	}
	if in.lineLen < in.xres*bytesPP {
		in.lineLen = (in.xres + in.xoff) * bytesPP
	}
	img := image.NewGray(image.Rect(0, 0, int(in.xres), int(in.yres)))
	row := make([]byte, in.xres*bytesPP)
	for y := uint32(0); y < in.yres; y++ {
		off := int64(y+in.yoff)*int64(in.lineLen) + int64(in.xoff*bytesPP)
		if n, err := r.ReadAt(row, off); n < len(row) {
			if err == nil {
				err = errors.New("short read")
			}
			return fmt.Errorf("reading row %d: %v", y, err)
		}
		dst := img.Pix[int(y)*img.Stride:]
		for x := uint32(0); x < in.xres; x++ {
			var g uint8
			switch in.bpp {
			case 8:
				g = row[x]
				if in.gray == 2 { // GRAYSCALE_8BIT_INVERTED
					g = 255 - g
				}
			case 16:
				p := uint32(binary.LittleEndian.Uint16(row[x*2:]))
				r5, g6, b5 := (p>>11)&31, (p>>5)&63, p&31
				g = uint8((r5*255/31*299 + g6*255/63*587 + b5*255/31*114) / 1000)
			default:
				var p uint32
				for i := uint32(0); i < bytesPP; i++ {
					p |= uint32(row[x*bytesPP+i]) << (8 * i)
				}
				ch := func(c [2]uint32) uint32 {
					if c[1] == 0 {
						return 0
					}
					return ((p >> c[0]) & (1<<c[1] - 1)) * 255 / (1<<c[1] - 1)
				}
				g = uint8((ch(in.red)*299 + ch(in.green)*587 + ch(in.blue)*114) / 1000)
			}
			dst[x] = g
		}
	}
	out, err := os.Create(path)
	if err != nil {
		return err
	}
	if err := png.Encode(out, img); err != nil {
		out.Close()
		os.Remove(path)
		return err
	}
	return out.Close()
}
