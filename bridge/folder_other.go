//go:build !windows

package main

import (
	"io/fs"
	"os"
	"path/filepath"
	"strings"
)

func hiddenFile(fs.FileInfo) bool { return false } // (a name with a dot in front, which is passed by)

func hideFile(string) {}

// disks: what is plugged in.
func disks() []string {
	out := []string{}
	for _, top := range []string{"/Volumes", "/media/" + os.Getenv("USER"), "/run/media/" + os.Getenv("USER"), "/mnt"} {
		l, _ := os.ReadDir(top)
		for _, d := range l {
			if d.IsDir() && !strings.HasPrefix(d.Name(), ".") {
				out = append(out, filepath.Join(top, d.Name()))
			}
		}
	}
	return out
}
