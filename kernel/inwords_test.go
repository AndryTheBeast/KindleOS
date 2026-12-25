package main

import (
	"errors"
	"fmt"
	"os"
	"syscall"
	"testing"
)

// What went wrong with a file, in words: no path, no "mkdir …:".
func TestFileErrorsInWords(t *testing.T) {
	for _, c := range []struct {
		err  error
		want string
	}{
		{&os.PathError{Op: "mkdir", Path: "/mnt/us/x", Err: syscall.ENAMETOOLONG}, "that name is too long"},
		{&os.PathError{Op: "open", Path: "/mnt/us/x", Err: syscall.ENOSPC}, "the Kindle is full"},
		{fmt.Errorf("not saved: %w", &os.PathError{Op: "open", Path: "/mnt/us/x", Err: syscall.EROFS}), "not saved: the Kindle doesn’t allow it"},
		{&os.LinkError{Op: "rename", Old: "/a", New: "/b", Err: os.ErrExist}, "there is one with that name already"},
		{&os.PathError{Op: "stat", Path: "/mnt/us/x", Err: os.ErrNotExist}, "it isn’t there any more"},
		{errors.New("as it is"), "as it is"},
	} {
		if got := inWords(c.err); got != c.want {
			t.Errorf("%v: %q, want %q", c.err, got, c.want)
		}
	}
}
