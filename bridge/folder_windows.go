//go:build windows

package main

import (
	"io/fs"
	"syscall"
	"unsafe"
)

const (
	attrHidden = 0x2
	attrSystem = 0x4
	attrAway   = 0x1000 | 0x400000 // only in the cloud: reading it would fetch it
)

// hiddenFile: hidden, the system's, or not really on this computer.
func hiddenFile(info fs.FileInfo) bool {
	a, ok := info.Sys().(*syscall.Win32FileAttributeData)
	return ok && a.FileAttributes&(attrHidden|attrSystem|attrAway) != 0
}

func hideFile(p string) {
	if u, err := syscall.UTF16PtrFromString(p); err == nil {
		_ = syscall.SetFileAttributes(u, attrHidden)
	}
}

// disks: the drives a folder can be on (its own and those that are plugged in; none of the network).
func disks() []string {
	out := []string{}
	mask, _, _ := k32.NewProc("GetLogicalDrives").Call()
	kind := k32.NewProc("GetDriveTypeW")
	for i := 0; i < 26; i++ {
		if mask&(1<<i) == 0 {
			continue
		}
		d := string(rune('A'+i)) + `:\`
		u, _ := syscall.UTF16PtrFromString(d)
		if t, _, _ := kind.Call(uintptr(unsafe.Pointer(u))); t == 2 || t == 3 {
			out = append(out, d)
		}
	}
	return out
}
