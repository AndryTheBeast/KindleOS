//go:build linux

package main

// Real touches for the remote test lab: input events written to the
// touchscreen's /dev/input/eventN (multitouch protocol B), so long-presses,
// drags, gestures and the keyboard are tested by the real input path.
// Screen pixels are mapped onto the panel's range (read with EVIOCGABS);
// lab.touch.{swap,mirrorX,mirrorY} correct a panel that is turned.

import (
	"bufio"
	"bytes"
	"encoding/binary"
	"errors"
	"fmt"
	"math/bits"
	"os"
	"strconv"
	"strings"
	"syscall"
	"time"
	"unsafe"
)

const (
	evSyn         = 0
	evKey         = 1
	evAbs         = 3
	synReport     = 0
	btnTouch      = 0x14a
	absMTSlot     = 0x2f
	absMTMajor    = 0x30
	absMTX        = 0x35
	absMTY        = 0x36
	absMTTracking = 0x39
	absMTPressure = 0x3a
)

type inputEvent struct {
	Time  syscall.Timeval
	Type  uint16
	Code  uint16
	Value int32
}

type absInfo struct{ Value, Min, Max, Fuzz, Flat, Res int32 }

// touchDevice finds the input device that reports multitouch positions.
func touchDevice() (string, error) {
	f, err := os.Open("/proc/bus/input/devices")
	if err != nil {
		return "", err
	}
	defer f.Close()
	var handlers, abs string
	sc := bufio.NewScanner(f)
	check := func() string {
		if handlers == "" || !hasBit(abs, absMTX) {
			return ""
		}
		for _, h := range strings.Fields(handlers) {
			if strings.HasPrefix(h, "event") {
				return "/dev/input/" + h
			}
		}
		return ""
	}
	for sc.Scan() {
		line := sc.Text()
		switch {
		case strings.HasPrefix(line, "H: Handlers="):
			handlers = strings.TrimPrefix(line, "H: Handlers=")
		case strings.HasPrefix(line, "B: ABS="):
			abs = strings.TrimPrefix(line, "B: ABS=")
		case strings.TrimSpace(line) == "":
			if p := check(); p != "" {
				return p, nil
			}
			handlers, abs = "", ""
		}
	}
	if p := check(); p != "" {
		return p, nil
	}
	return "", errors.New("no touchscreen found in /proc/bus/input/devices")
}

// hasBit reads a kernel bitmap ("1 0 6a0000 0": the highest word first).
func hasBit(bitmap string, bit int) bool {
	words := strings.Fields(bitmap)
	w := bits.UintSize
	i := len(words) - 1 - bit/w
	if i < 0 || i >= len(words) {
		return false
	}
	v, err := strconv.ParseUint(words[i], 16, 64)
	return err == nil && v&(1<<uint(bit%w)) != 0
}

func absRange(fd uintptr, code int) (absInfo, error) {
	var a absInfo
	req := uintptr(2<<30 | uint32(unsafe.Sizeof(a))<<16 | 'E'<<8 | uint32(0x40+code))
	if _, _, e := syscall.Syscall(syscall.SYS_IOCTL, fd, req, uintptr(unsafe.Pointer(&a))); e != 0 {
		return a, e
	}
	return a, nil
}

var touchTrack int32

// injectTouch presses at the first point, moves to the next ones over d,
// and lets go. Points are in screen pixels.
func injectTouch(pts [][2]float64, d time.Duration, screen []int, cal map[string]bool) (string, error) {
	path, err := touchDevice()
	if err != nil {
		return "", err
	}
	f, err := os.OpenFile(path, os.O_WRONLY, 0)
	if err != nil {
		return path, err
	}
	defer f.Close()
	ax, errX := absRange(f.Fd(), absMTX)
	ay, errY := absRange(f.Fd(), absMTY)
	if errX != nil || errY != nil || ax.Max <= ax.Min || ay.Max <= ay.Min {
		return path, errors.New("the touchscreen's range couldn't be read")
	}
	sw, sh := float64(screen[0]-1), float64(screen[1]-1)
	at := func(x, y float64) (int32, int32) {
		u, v := x/sw, y/sh
		if cal["swap"] {
			u, v = v, u
		}
		if cal["mirrorX"] {
			u = 1 - u
		}
		if cal["mirrorY"] {
			v = 1 - v
		}
		return ax.Min + int32(u*float64(ax.Max-ax.Min)+0.5), ay.Min + int32(v*float64(ay.Max-ay.Min)+0.5)
	}
	send := func(evs ...[3]int) error {
		for _, e := range evs {
			var tv syscall.Timeval
			_ = syscall.Gettimeofday(&tv)
			if err := binary.Write(f, binary.LittleEndian, inputEvent{tv, uint16(e[0]), uint16(e[1]), int32(e[2])}); err != nil {
				return err
			}
		}
		return nil
	}
	// the same sequence as a real finger on the Kindle 11th gen (recorded with
	// "lab touchrec", 2026-12-17): BTN_TOUCH first, a small tracking id, X,
	// Y, the contact size, SYN; moves send X/Y and SYN; up is BTN_TOUCH 0
	// and tracking id -1. The slot comes first: a real finger's isn't in the
	// recording, because the kernel leaves out what hasn't changed, but after
	// two fingers at once the panel stands at the second one's, and a touch
	// put there reached nobody (2026-12-23). The contact size comes twice, one
	// smaller first, for the same reason: with the size of the touch before, the
	// kernel says nothing of it, and a screen server that has started since takes
	// it for a contact without a size, and gives it to nobody (2026-12-29).
	touchTrack = (touchTrack + 1) % 1000
	x, y := at(pts[0][0], pts[0][1])
	if err := send([3]int{evAbs, absMTSlot, 0}, [3]int{evKey, btnTouch, 1}, [3]int{evAbs, absMTTracking, int(touchTrack)}, [3]int{evAbs, absMTX, int(x)}, [3]int{evAbs, absMTY, int(y)},
		[3]int{evAbs, absMTMajor, 27}, [3]int{evAbs, absMTMajor, 28}, [3]int{evSyn, synReport, 0}); err != nil {
		return path, err
	}
	if len(pts) > 1 {
		steps := int(d / (12 * time.Millisecond)) // the panel reports about every 12 ms
		if steps < 2 {
			steps = 2
		}
		for i := 1; i <= steps; i++ {
			t := float64(i) / float64(steps)
			x, y = at(pts[0][0]+(pts[1][0]-pts[0][0])*t, pts[0][1]+(pts[1][1]-pts[0][1])*t)
			time.Sleep(d / time.Duration(steps))
			if err := send([3]int{evAbs, absMTX, int(x)}, [3]int{evAbs, absMTY, int(y)}, [3]int{evSyn, synReport, 0}); err != nil {
				return path, err
			}
		}
	} else {
		time.Sleep(d)
	}
	return path, send([3]int{evKey, btnTouch, 0}, [3]int{evAbs, absMTTracking, -1}, [3]int{evSyn, synReport, 0})
}

// recordTouch reads the touchscreen's raw events for d (another reader beside
// the Kindle's own; nothing is taken from it): what a real finger sends, so
// injected touches can match it. It also gives the axes' ranges.
func recordTouch(d time.Duration) (map[string]any, error) {
	path, err := touchDevice()
	if err != nil {
		return nil, err
	}
	f, err := os.OpenFile(path, os.O_RDONLY|syscall.O_NONBLOCK, 0)
	if err != nil {
		return nil, err
	}
	defer f.Close()
	ranges := map[string]any{}
	for name, code := range map[string]int{"x": 0, "y": 1, "mtX": absMTX, "mtY": absMTY, "slot": absMTSlot, "tracking": absMTTracking, "major": absMTMajor, "pressure": absMTPressure} {
		if a, err := absRange(f.Fd(), code); err == nil && a.Max != 0 {
			ranges[name] = []int32{a.Min, a.Max, a.Value} // and where it stands now
		}
	}
	var evs []string
	size := int(unsafe.Sizeof(inputEvent{}))
	buf := make([]byte, size*64)
	end := time.Now().Add(d)
	var t0 int64
	for time.Now().Before(end) && len(evs) < 2000 {
		n, err := syscall.Read(int(f.Fd()), buf)
		if err != nil || n <= 0 {
			time.Sleep(5 * time.Millisecond)
			continue
		}
		for o := 0; o+size <= n; o += size {
			var e inputEvent
			if binary.Read(bytes.NewReader(buf[o:o+size]), binary.LittleEndian, &e) != nil {
				break
			}
			us := int64(e.Time.Sec)*1e6 + int64(e.Time.Usec)
			if t0 == 0 {
				t0 = us
			}
			evs = append(evs, fmt.Sprintf("%d ms  type %d  code 0x%x  value %d", (us-t0)/1000, e.Type, e.Code, e.Value))
		}
	}
	return map[string]any{"device": path, "ranges": ranges, "events": evs}, nil
}
