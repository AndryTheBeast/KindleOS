//go:build windows

package main

import (
	"fmt"
	"runtime"
	"syscall"
	"unsafe"
)

// makeLink writes a Windows shortcut, with Windows' own maker of shortcuts
// (IShellLinkW, called by its number in the interface's table).
func makeLink(path, target, args, about string) error {
	runtime.LockOSThread() // COM belongs to the thread
	defer runtime.UnlockOSThread()
	ole := syscall.NewLazyDLL("ole32.dll")
	if r, _, _ := ole.NewProc("CoInitializeEx").Call(0, 2); r == 0 || r == 1 { // 1: it was already
		defer ole.NewProc("CoUninitialize").Call()
	}
	type iface struct{ table *[32]uintptr }
	shellLink := syscall.GUID{Data1: 0x00021401, Data4: [8]byte{0xC0, 0, 0, 0, 0, 0, 0, 0x46}}
	asLink := syscall.GUID{Data1: 0x000214F9, Data4: [8]byte{0xC0, 0, 0, 0, 0, 0, 0, 0x46}}
	asFile := syscall.GUID{Data1: 0x0000010B, Data4: [8]byte{0xC0, 0, 0, 0, 0, 0, 0, 0x46}}
	var link, file *iface
	failed := func(what string, r uintptr) error {
		return fmt.Errorf("Windows couldn't make the shortcut (%s, %#x)", what, uint32(r))
	}
	if r, _, _ := ole.NewProc("CoCreateInstance").Call(uintptr(unsafe.Pointer(&shellLink)), 0, 1, uintptr(unsafe.Pointer(&asLink)), uintptr(unsafe.Pointer(&link))); r != 0 {
		return failed("create", r)
	}
	const queryInterface, release, setDescription, setArguments, setIcon, setPath, save = 0, 2, 7, 11, 17, 20, 6
	defer syscall.SyscallN(link.table[release], uintptr(unsafe.Pointer(link)))
	for _, s := range []struct {
		n    int
		text string
	}{{setPath, target}, {setArguments, args}, {setDescription, about}, {setIcon, target}} {
		p, err := syscall.UTF16PtrFromString(s.text)
		if err != nil {
			return err
		}
		if r, _, _ := syscall.SyscallN(link.table[s.n], uintptr(unsafe.Pointer(link)), uintptr(unsafe.Pointer(p)), 0); int32(r) < 0 {
			return failed(fmt.Sprint("part ", s.n), r)
		}
	}
	if r, _, _ := syscall.SyscallN(link.table[queryInterface], uintptr(unsafe.Pointer(link)), uintptr(unsafe.Pointer(&asFile)), uintptr(unsafe.Pointer(&file))); r != 0 {
		return failed("file", r)
	}
	defer syscall.SyscallN(file.table[release], uintptr(unsafe.Pointer(file)))
	p, err := syscall.UTF16PtrFromString(path)
	if err != nil {
		return err
	}
	if r, _, _ := syscall.SyscallN(file.table[save], uintptr(unsafe.Pointer(file)), uintptr(unsafe.Pointer(p)), 1); r != 0 {
		return failed("save", r)
	}
	return nil
}
