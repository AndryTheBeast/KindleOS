//go:build linux

package main

// Our own framebuffer grab: the E-Ink panel's memory (/dev/fb0) read through
// the standard Linux framebuffer ioctls and saved as a PNG. FW 5.17 on the
// Kindle 11th gen has no fbgrab (found on the device, 2026-12-17), so kosd
// doesn't depend on one; a fbgrab in kindleos/bin or on the system is only
// the fallback when this fails.

import (
	"encoding/binary"
	"fmt"
	"os"
	"syscall"
	"unsafe"
)

const (
	fbioGetVScreenInfo = 0x4600
	fbioGetFScreenInfo = 0x4602
)

func readFBInfo(f *os.File) (fbInfo, error) {
	var in fbInfo
	var v [160]byte // fb_var_screeninfo: 40 × __u32
	if _, _, e := syscall.Syscall(syscall.SYS_IOCTL, f.Fd(), fbioGetVScreenInfo, uintptr(unsafe.Pointer(&v[0]))); e != 0 {
		return in, fmt.Errorf("FBIOGET_VSCREENINFO: %v", e)
	}
	u := func(i int) uint32 { return binary.LittleEndian.Uint32(v[i*4:]) }
	in.xres, in.yres, in.xoff, in.yoff, in.bpp, in.gray = u(0), u(1), u(4), u(5), u(6), u(7)
	in.red = [2]uint32{u(8), u(9)}
	in.green = [2]uint32{u(11), u(12)}
	in.blue = [2]uint32{u(14), u(15)}
	var fx [96]byte // fb_fix_screeninfo (68 bytes on 32-bit, 80 on 64-bit)
	if _, _, e := syscall.Syscall(syscall.SYS_IOCTL, f.Fd(), fbioGetFScreenInfo, uintptr(unsafe.Pointer(&fx[0]))); e != 0 {
		return in, fmt.Errorf("FBIOGET_FSCREENINFO: %v", e)
	}
	// id[16], smem_start (unsigned long), smem_len, type, type_aux, visual,
	// xpanstep, ypanstep, ywrapstep (u16 each, then 2 bytes of padding), line_length
	ul := int(unsafe.Sizeof(uintptr(0)))
	in.lineLen = binary.LittleEndian.Uint32(fx[16+ul+4*4+3*2+2:])
	return in, nil
}

// grabFramebuffer saves the visible part of /dev/fb0 as a grey PNG.
func grabFramebuffer(dev, path string) error {
	f, err := os.Open(dev)
	if err != nil {
		return err
	}
	defer f.Close()
	in, err := readFBInfo(f)
	if err != nil {
		return err
	}
	return fbToPNG(f, in, path)
}
