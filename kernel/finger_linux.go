//go:build linux

package main

import (
	"encoding/binary"
	"errors"
	"log"
	"os"
	"syscall"
	"time"
	"unsafe"
)

// Run reads the panel for as long as kosd runs. The read waits in the kernel:
// nothing runs until a finger is there.
func (f *fingerWatch) Run() {
	told := false
	for {
		if err := f.read(); err != nil && !told {
			told = true
			log.Printf("finger: the touch panel can't be read beside the screen server: %v", err)
		}
		time.Sleep(30 * time.Second) // (the panel's device comes anew after some sleeps)
	}
}

func (f *fingerWatch) read() error {
	path, err := touchDevice()
	if err != nil {
		return err
	}
	dev, err := os.OpenFile(path, os.O_RDONLY|syscall.O_NONBLOCK, 0)
	if err != nil {
		return err
	}
	defer dev.Close()
	size := int(unsafe.Sizeof(inputEvent{}))
	long := int(unsafe.Sizeof(syscall.Timeval{}.Sec))
	buf := make([]byte, size*64)
	num := func(b []byte) int64 {
		if long == 8 {
			return int64(binary.LittleEndian.Uint64(b))
		}
		return int64(int32(binary.LittleEndian.Uint32(b)))
	}
	var g glass
	for {
		n, err := dev.Read(buf)
		if err != nil {
			return err
		}
		if n < size {
			return errors.New("half an event")
		}
		for o := 0; o+size <= n; o += size {
			e := buf[o : o+size]
			at := num(e)*1000 + num(e[long:])/1000
			g.event(binary.LittleEndian.Uint16(e[2*long:]), binary.LittleEndian.Uint16(e[2*long+2:]), int32(binary.LittleEndian.Uint32(e[2*long+4:])), at, f.feed)
		}
	}
}
