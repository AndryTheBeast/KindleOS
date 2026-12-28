//go:build !linux

package main

import (
	"os"
	"os/exec"
)

// dieWithParent: only Linux has a parent-death signal; the simulator
// doesn't start long-lived helpers.
func dieWithParent(cmd *exec.Cmd) {}

// detached: a session of its own, only on the Kindle.
func detached(cmd *exec.Cmd) {}

// freeze: only the Kindle's programs.
func freeze(pid int, on bool) error { return os.ErrNotExist }

// endProc: likewise (a variable for the tests).
var endProc = func(pid int) error { return os.ErrNotExist }

// killStrays: nothing to clear off the Kindle.
func killStrays(args ...string) int { return 0 }

// memFacts: the simulator's memory isn't the Kindle's.
func memFacts() map[string]any { return nil }

// procTable, ownGroup: only on the Kindle.
func procTable() []stockProc { return nil }
func ownGroup()              {}

// pageMB: the simulator's page lives in the computer's own browser (a variable
// for the tests).
var pageMB = func() int { return 0 }

// pagePID, killPID: likewise.
func pagePID() int { return 0 }

var killPID = func(pid int) error { return os.ErrNotExist }

// crashShell: there is no Kindle browser to crash in the simulator.
func crashShell() (int, error) { return 0, os.ErrNotExist }

// lowPriority: only on the Kindle.
func lowPriority() {}
