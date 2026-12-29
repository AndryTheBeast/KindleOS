//go:build linux

package main

import (
	"errors"
	"hash/crc32"
	"os"
	"time"
)

// fbEye looks at every sixth row of the panel's memory: a letter is some 25 rows high, so
// nothing that is drawn falls between two of them, and a look takes about a millisecond.
type fbEye struct {
	f   *os.File
	in  fbInfo
	row []byte
}

const fbEyeEvery = 6

func (k *Kernel) paceEye() (paceEye, error) {
	if k.eye != nil {
		return k.eye, nil
	}
	if k.Sim {
		return nil, errors.New("the simulator’s computer isn’t a Kindle")
	}
	f, err := os.Open("/dev/fb0")
	if err != nil {
		return nil, err
	}
	in, err := readFBInfo(f)
	if err == nil && (in.yres < 100 || in.lineLen == 0) {
		err = errors.New("the screen’s memory has an odd size")
	}
	if err != nil {
		f.Close()
		return nil, err
	}
	return &fbEye{f: f, in: in, row: make([]byte, in.xres*in.bpp/8)}, nil
}

func (e *fbEye) Every() int   { return fbEyeEvery }
func (e *fbEye) Close() error { return e.f.Close() }

func (e *fbEye) Look() ([]uint32, error) {
	out := make([]uint32, 0, e.in.yres/fbEyeEvery+1)
	for y := uint32(0); y < e.in.yres; y += fbEyeEvery {
		off := int64(y+e.in.yoff)*int64(e.in.lineLen) + int64(e.in.xoff*e.in.bpp/8)
		if _, err := e.f.ReadAt(e.row, off); err != nil {
			return nil, err
		}
		out = append(out, crc32.ChecksumIEEE(e.row))
	}
	return out, nil
}

// paceTouch is injectTouch, and says when the finger comes down and when it is lifted.
func (k *Kernel) paceTouch(pts [][2]float64, d time.Duration, screen []int, down, up paceMark) error {
	if k.touchFor != nil {
		return k.touchFor(pts, d, down, up)
	}
	cal := map[string]bool{"swap": k.Settings.Bool("lab.touch.swap", false),
		"mirrorX": k.Settings.Bool("lab.touch.mirrorX", false), "mirrorY": k.Settings.Bool("lab.touch.mirrorY", false)}
	down()
	_, err := injectTouch(pts, d, screen, cal)
	up()
	return err
}
