package main

import (
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"reflect"
	"strings"
	"testing"
	"time"
)

// Only a copy of the daemon that has hung for a while is ended: never the
// daemon, a fresh copy, the command it runs, or anybody else's program.
func TestFreeLipcd(t *testing.T) {
	old, oldEnd := sysRoot, endProc
	sysRoot = t.TempDir()
	defer func() { sysRoot, endProc = old, oldEnd }()
	var ended []int
	endProc = func(pid int) error { ended = append(ended, pid); return nil }
	if freeLipcd() != 0 {
		t.Error("without /proc")
	}
	put := func(rel, s string) {
		p := filepath.Join(sysRoot, "proc", filepath.FromSlash(rel))
		_ = os.MkdirAll(filepath.Dir(p), 0o755)
		if err := os.WriteFile(p, []byte(s), 0o644); err != nil {
			t.Fatal(err)
		}
	}
	proc := func(pid, parent int, cmd string, began int) {
		put(fmt.Sprintf("%d/cmdline", pid), cmd)
		put(fmt.Sprintf("%d/stat", pid), fmt.Sprintf("%d (m.lab126.system) S %d 1 1 0 -1 0 0 0 0 0 0 0 0 0 20 0 1 0 %d 0 0\n", pid, parent, began))
	}
	const daemon = "lipc-daemon\x00-f\x00-p\x00/etc/lipc-daemon-props.conf\x00"
	put("uptime", "48000.50 90000.00\n")
	proc(2192, 1, daemon, 900)
	proc(496, 2192, daemon, 4000000)                // hung for 8,000 s
	proc(497, 2192, daemon, 4799000)                // 10 s old
	proc(498, 2192, "sh\x00-c\x00cat\x00", 4000000) // the command itself
	proc(499, 700, daemon, 4000000)                 // somebody else's child
	proc(700, 1, "sh\x00", 900)
	put("800/cmdline", daemon) // it ended just now: no stat
	if n := freeLipcd(); n != 1 || !reflect.DeepEqual(ended, []int{496}) {
		t.Errorf("%d: ended %v", n, ended)
	}
	endProc = func(int) error { return errors.New("no") }
	if n := freeLipcd(); n != 0 {
		t.Error("counted one it couldn't end")
	}
	// the next ones too, until none is left; or it gives up
	lipcdAgain = 0
	defer func() { lipcdAgain = (lipcdStuck + 5) * time.Second }()
	left := 3
	endProc = func(int) error {
		if left--; left == 0 {
			_ = os.RemoveAll(filepath.Join(sysRoot, "proc", "496"))
		}
		return nil
	}
	if clearLipcd(); left != 0 {
		t.Errorf("%d left", left)
	}
	proc(496, 2192, daemon, 4000000)
	left = 100
	if clearLipcd(); left != 92 {
		t.Errorf("gave up after %d", 100-left)
	}
}

// On the Kindle sysRoot is empty, and filepath.Join leaves out empty parts:
// Join(sysRoot, "proc") was the folder "proc" beside the program, so nothing
// was ever found there while the tests passed (2026-12-24).
func TestNoJoinOnSysRoot(t *testing.T) {
	files, _ := filepath.Glob("*.go")
	for _, f := range files {
		if strings.HasSuffix(f, "_test.go") {
			continue
		}
		if b, _ := os.ReadFile(f); strings.Contains(string(b), "Join(sysRoot,") {
			t.Errorf("%s: sysRoot + \"/…\", not Join", f)
		}
	}
}
