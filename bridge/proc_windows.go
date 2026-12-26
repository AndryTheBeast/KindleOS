//go:build windows

package main

import (
	"os"
	"os/exec"
	"path/filepath"
	"strconv"
	"syscall"
	"unsafe"
)

const (
	createNoWindow        = 0x08000000
	createNewProcessGroup = 0x00000200
)

// hideChild gives a child process no console window. cmdLine, if set, replaces the command line
// Go would build (needed for cmd.exe /s /c "...").
func hideChild(cmd *exec.Cmd, cmdLine string) {
	cmd.SysProcAttr = &syscall.SysProcAttr{HideWindow: true, CreationFlags: createNoWindow, CmdLine: cmdLine}
}

// detach makes a process that outlives the terminal that started it, without a window.
func detach(cmd *exec.Cmd) {
	cmd.SysProcAttr = &syscall.SysProcAttr{HideWindow: true, CreationFlags: createNoWindow | createNewProcessGroup}
}

// killTree ends a process and everything it started (claude starts node, shells, MCP servers...).
func killTree(cmd *exec.Cmd) {
	if cmd == nil || cmd.Process == nil {
		return
	}
	tk := "taskkill.exe"
	if root := os.Getenv("SystemRoot"); root != "" {
		tk = filepath.Join(root, "System32", "taskkill.exe")
	}
	k := exec.Command(tk, "/T", "/F", "/PID", strconv.Itoa(cmd.Process.Pid))
	hideChild(k, "")
	if k.Run() != nil {
		_ = cmd.Process.Kill()
	}
}

// attachConsole: the release is a program without a console, so that a double
// click opens its window and nothing else. Started from a terminal it takes
// that one, unless its output already goes somewhere (a pipe, a file).
func attachConsole() {
	if h, err := syscall.GetStdHandle(syscall.STD_OUTPUT_HANDLE); err == nil && h != 0 && h != syscall.InvalidHandle {
		return
	}
	const parent = ^uintptr(0) // ATTACH_PARENT_PROCESS
	if r, _, _ := syscall.NewLazyDLL("kernel32.dll").NewProc("AttachConsole").Call(parent); r == 0 {
		return
	}
	if f, err := os.OpenFile("CONOUT$", os.O_RDWR, 0); err == nil {
		os.Stdout, os.Stderr = f, f
	}
	if f, err := os.OpenFile("CONIN$", os.O_RDWR, 0); err == nil {
		os.Stdin = f
	}
}

// tellInWindow: a program that was double-clicked has nowhere to print to.
func tellInWindow(msg string) {
	text, err := syscall.UTF16PtrFromString(msg)
	title, _ := syscall.UTF16PtrFromString("KindleOS bridge")
	if err == nil {
		_, _, _ = syscall.NewLazyDLL("user32.dll").NewProc("MessageBoxW").Call(0, uintptr(unsafe.Pointer(text)), uintptr(unsafe.Pointer(title)), 0x30)
	}
}
