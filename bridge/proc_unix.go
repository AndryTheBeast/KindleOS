//go:build !windows

package main

import (
	"os/exec"
	"syscall"
)

// hideChild puts a child in its own process group so killTree can end all it started.
func hideChild(cmd *exec.Cmd, _ string) {
	cmd.SysProcAttr = &syscall.SysProcAttr{Setpgid: true}
}

// detach makes a process that outlives the terminal that started it.
func detach(cmd *exec.Cmd) {
	cmd.SysProcAttr = &syscall.SysProcAttr{Setsid: true}
}

func killTree(cmd *exec.Cmd) {
	if cmd == nil || cmd.Process == nil {
		return
	}
	_ = syscall.Kill(-cmd.Process.Pid, syscall.SIGKILL)
	_ = cmd.Process.Kill()
}

func attachConsole() {} // Windows only

func tellInWindow(string) {} // (there it is printed)
