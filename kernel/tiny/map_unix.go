//go:build linux || darwin

package tiny

import (
	"errors"
	"os"
	"strings"
	"syscall"
)

// under is the same file below the layer the Kindle lays over its storage:
// /mnt/us is a file system in a program of Amazon's (fsp), which passes
// every reading on to /mnt/base-us. Read through /mnt/us, the system keeps
// a file in memory twice, once for each: a model of 136 MB then pushes 272 MB
// of other things out, the page's own files first. Read from below, once.
// (Only read there: what is written goes through /mnt/us as always.)
func under(path string) string {
	const over, below = "/mnt/us/", "/mnt/base-us/"
	if !strings.HasPrefix(path, over) {
		return path
	}
	alt := below + path[len(over):]
	a, err := os.Stat(path)
	if err != nil {
		return path
	}
	b, err := os.Stat(alt)
	if err != nil || b.Size() != a.Size() || !os.SameFile(a, b) && b.ModTime().Sub(a.ModTime()).Abs().Seconds() > 2 {
		return path
	}
	return alt
}

// mapFile maps a file into memory, to read only: its pages come from the
// disk and may be dropped again when memory is short.
func mapFile(path string) ([]byte, func(), error) {
	f, err := os.Open(under(path))
	if err != nil {
		return nil, nil, err
	}
	defer f.Close()
	st, err := f.Stat()
	if err != nil {
		return nil, nil, err
	}
	if st.Size() == 0 || st.Size() > 1<<30 {
		return nil, nil, errors.New("tiny: " + path + " is empty or too large")
	}
	b, err := syscall.Mmap(int(f.Fd()), 0, int(st.Size()), syscall.PROT_READ, syscall.MAP_SHARED)
	if err != nil {
		return nil, nil, err
	}
	// all of it will be wanted, and soon: the system reads it in one go and
	// in order, instead of page by page as the first piece stumbles over them
	// (on the Kindle's flash that was the larger part of a first answer)
	_ = syscall.Madvise(b, syscall.MADV_WILLNEED)
	return b, func() { syscall.Munmap(b) }, nil
}

var warmSink byte

// warmMap goes through a mapped file once, in order: every page of it is
// then in memory and in this program's own tables (pages that were only
// read are the first the system drops again; those in use it keeps).
func warmMap(b []byte) {
	const step = 4 << 20
	var x byte
	for at := 0; at < len(b); at += step {
		end := at + step
		if end > len(b) {
			end = len(b)
		}
		for i := at; i < end; i += 4096 {
			x += b[i]
		}
		Progress.Add(1)
	}
	warmSink = x
}
