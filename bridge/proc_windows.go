//go:build windows

package main

import (
	"os"
	"os/exec"
	"path/filepath"
	"strconv"
	"syscall"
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
