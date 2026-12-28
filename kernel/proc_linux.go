package main

import (
	"bytes"
	"log"
	"os"
	"os/exec"
	"path/filepath"
	"strconv"
	"strings"
	"syscall"
)

// dieWithParent makes cmd end when kosd ends (an installed update or a
// restart killed kosd and left its lipc-wait-event running, one per restart).
// On the Kindle that wasn't enough (six were left after six installs,
// 2026-12-17), so killStrays also clears them when kosd starts.
func dieWithParent(cmd *exec.Cmd) {
	cmd.SysProcAttr = &syscall.SysProcAttr{Pdeathsig: syscall.SIGKILL} // it ignored SIGTERM (seen on the device)
}

// killStrays ends processes an earlier kosd left behind: their parent is
// init (pid 1) and their command line is exactly args. Only such orphans,
// so the Kindle's own lipc-wait-event processes are never touched.
func killStrays(args ...string) int {
	want := []byte(strings.Join(args, "\x00") + "\x00")
	// lipc-wait-event splits its comma list in place, so its commas read as
	// NULs in /proc (seen on the Kindle): either form is the same command
	split := bytes.ReplaceAll(want, []byte(","), []byte("\x00"))
	dirs, _ := filepath.Glob("/proc/[0-9]*")
	n := 0
	for _, d := range dirs {
		pid, err := strconv.Atoi(filepath.Base(d))
		if err != nil || pid == os.Getpid() {
			continue
		}
		cl, err := os.ReadFile(filepath.Join(d, "cmdline"))
		if err != nil || !bytes.Equal(cl, want) && !bytes.Equal(cl, split) {
			continue
		}
		if procParent(d) != 1 {
			continue
		}
		if syscall.Kill(pid, syscall.SIGKILL) == nil {
			n++
		}
	}
	if n > 0 {
		log.Printf("kosd: ended %d %s left by an earlier kosd", n, filepath.Base(args[0]))
	}
	return n
}

// freeze holds a program still (or lets it go on): held, it ends without a
// word when its job is stopped (stock.go).
func freeze(pid int, on bool) error {
	return syscall.Kill(pid, map[bool]syscall.Signal{true: syscall.SIGSTOP, false: syscall.SIGCONT}[on])
}

// endProc ends a program that can't be asked to (a variable for the tests).
var endProc = func(pid int) error { return syscall.Kill(pid, syscall.SIGKILL) }

// detached gives cmd a session of its own: it lives on when kosd ends.
func detached(cmd *exec.Cmd) { cmd.SysProcAttr = &syscall.SysProcAttr{Setsid: true} }

// procParent reads the parent pid from /proc/<pid>/stat (after the
// command's closing parenthesis: state, then ppid).
func procParent(dir string) int {
	st, err := os.ReadFile(filepath.Join(dir, "stat"))
	if err != nil {
		return -1
	}
	i := bytes.LastIndexByte(st, ')')
	if i < 0 {
		return -1
	}
	f := strings.Fields(string(st[i+1:]))
	if len(f) < 2 {
		return -1
	}
	p, _ := strconv.Atoi(f[1])
	return p
}

// memFacts is the Kindle's memory and the biggest processes' resident size
// (MB), for the lab: the shell's browser crashed twice in long self-test runs
// (2026-12-18), so the facts show whether it grows until it is killed.
func memFacts() map[string]any {
	out := map[string]any{}
	if b, err := os.ReadFile("/proc/meminfo"); err == nil {
		for _, ln := range strings.Split(string(b), "\n") {
			f := strings.Fields(ln)
			if len(f) >= 2 {
				switch strings.TrimSuffix(f[0], ":") {
				case "MemTotal", "MemFree", "MemAvailable", "Cached", "SwapTotal", "SwapFree":
					kb, _ := strconv.Atoi(f[1])
					out[strings.TrimSuffix(f[0], ":")] = kb / 1024
				}
			}
		}
	}
	top, parked := map[string]int{}, map[string]int{}
	small, count := 0, 0
	dirs, _ := filepath.Glob("/proc/[0-9]*")
	for _, d := range dirs {
		b, err := os.ReadFile(filepath.Join(d, "status"))
		if err != nil {
			continue
		}
		name, rss, swap := "", 0, 0
		for _, ln := range strings.Split(string(b), "\n") {
			if strings.HasPrefix(ln, "Name:") {
				name = strings.TrimSpace(ln[5:])
			} else if strings.HasPrefix(ln, "VmRSS:") {
				f := strings.Fields(ln)
				if len(f) >= 2 {
					rss, _ = strconv.Atoi(f[1])
				}
			} else if strings.HasPrefix(ln, "VmSwap:") {
				if f := strings.Fields(ln); len(f) >= 2 {
					swap, _ = strconv.Atoi(f[1])
				}
			}
		}
		if rss+swap == 0 {
			continue // the Linux kernel's own threads
		}
		count++
		if rss+swap < 2*1024 {
			small += rss + swap
			continue
		}
		id := name + " " + filepath.Base(d)
		top[id] = (rss + 512) / 1024
		if swap >= 1024 {
			parked[id] = (swap + 512) / 1024
		}
	}
	out["processesMB"] = top      // in memory now, every process of 2 MB or more with its swap
	out["swappedMB"] = parked     // what of it lies in the swap
	out["smallMB"] = small / 1024 // all the smaller ones together
	out["processes"] = count
	return out
}

// procTable is every program that runs now, with its parent and memory (MB).
func procTable() []stockProc {
	var out []stockProc
	dirs, _ := filepath.Glob("/proc/[0-9]*")
	for _, d := range dirs {
		b, err := os.ReadFile(filepath.Join(d, "status"))
		if err != nil {
			continue
		}
		p := stockProc{}
		p.PID, _ = strconv.Atoi(filepath.Base(d))
		rss, swap := 0, 0
		for _, ln := range strings.Split(string(b), "\n") {
			i := strings.IndexByte(ln, ':')
			if i < 0 {
				continue
			}
			v := strings.TrimSpace(ln[i+1:])
			switch ln[:i] {
			case "Name":
				p.Name = v
			case "PPid":
				p.PPID, _ = strconv.Atoi(v)
			case "VmRSS":
				rss, _ = strconv.Atoi(strings.TrimSuffix(v, " kB"))
			case "VmSwap":
				swap, _ = strconv.Atoi(strings.TrimSuffix(v, " kB"))
			}
		}
		if rss+swap == 0 {
			continue // the Linux kernel's own threads
		}
		p.MB, p.Swap = (rss+512)/1024, (swap+512)/1024
		out = append(out, p)
	}
	return out
}

// ownGroup gives kosd a process group of its own: Upstart ends a job with
// everything in its group, so a kosd started from the Library would end with
// the Java framework it was started by.
func ownGroup() {
	if syscall.Getpgrp() != os.Getpid() {
		if err := syscall.Setpgid(0, 0); err != nil {
			log.Printf("kosd: its own process group: %v", err)
		}
	}
}

// pagePID is the browser process that runs KindleOS, 0 if there is none.
func pagePID() int {
	dirs, _ := filepath.Glob("/proc/[0-9]*")
	for _, d := range dirs {
		cl, err := os.ReadFile(filepath.Join(d, "cmdline"))
		if err != nil || !bytes.Contains(cl, []byte("mesquite")) || !bytes.Contains(cl, []byte(AppID)) {
			continue
		}
		pid, _ := strconv.Atoi(filepath.Base(d))
		return pid
	}
	return 0
}

// pageMB is what that browser takes, with what of it lies in the swap (a
// variable for the tests).
var pageMB = func() int {
	pid := pagePID()
	if pid == 0 {
		return 0
	}
	b, _ := os.ReadFile("/proc/" + strconv.Itoa(pid) + "/status")
	kb := 0
	for _, ln := range strings.Split(string(b), "\n") {
		if f := strings.Fields(ln); len(f) >= 2 && (f[0] == "VmRSS:" || f[0] == "VmSwap:") {
			n, _ := strconv.Atoi(f[1])
			kb += n
		}
	}
	return (kb + 512) / 1024
}

// killPID ends a program that doesn't end by itself (a variable for the tests).
var killPID = func(pid int) error { return syscall.Kill(pid, syscall.SIGKILL) }

// crashShell sends SIGSEGV to the browser process running KindleOS, as the
// real crash did (the lab's "crash", to prove crashWatch on the Kindle).
func crashShell() (int, error) {
	pid := pagePID()
	if pid == 0 {
		return 0, os.ErrNotExist
	}
	return pid, syscall.Kill(pid, syscall.SIGSEGV)
}

// lowPriority puts this program behind the others (nice 10): the Kindle's
// own AI thinks with what the page and the kernel leave.
func lowPriority() { _ = syscall.Setpriority(syscall.PRIO_PROCESS, 0, 10) }
