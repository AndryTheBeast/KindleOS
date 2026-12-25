package main

import (
	"math"
	"os"
	"path/filepath"
	"sort"
	"strconv"
	"strings"
	"time"
)

// cpuLook is the processor's clock at one moment, in ticks: all of it, the
// idle part, and what each program has used since it started.
type cpuLook struct {
	total, idle int64
	procs       map[string]int64 // "cvm 5770"
}

func lookCPU() (c cpuLook, err error) {
	b, err := os.ReadFile(sysRoot + "/proc/stat")
	if err != nil {
		return c, err
	}
	first, _, _ := strings.Cut(string(b), "\n")
	for i, f := range strings.Fields(first) {
		n, _ := strconv.ParseInt(f, 10, 64)
		if i > 0 && i < 9 { // guest time is in the user's already
			c.total += n
		}
		if i == 4 || i == 5 { // idle, and waiting for the disk
			c.idle += n
		}
	}
	c.procs = map[string]int64{}
	dirs, _ := filepath.Glob(sysRoot + "/proc/[0-9]*")
	for _, d := range dirs {
		b, err := os.ReadFile(filepath.Join(d, "stat"))
		if err != nil {
			continue // it ended meanwhile
		}
		s := string(b)
		i, j := strings.IndexByte(s, '('), strings.LastIndexByte(s, ')')
		if i < 0 || j < i {
			continue
		}
		f := strings.Fields(s[j+1:])
		if len(f) < 13 {
			continue
		}
		user, _ := strconv.ParseInt(f[11], 10, 64)
		sys, _ := strconv.ParseInt(f[12], 10, 64)
		c.procs[s[i+1:j]+" "+filepath.Base(d)] = user + sys
	}
	return c, nil
}

// cpuPause waits between the two looks (a variable for the tests).
var cpuPause = time.Sleep

// cpuUse is what the processor did over d, in percent of all its cores, the
// busiest programs first, and how fast it runs: for the lab, to find what
// keeps a Kindle busy (and its battery empty).
func cpuUse(d time.Duration) (map[string]any, error) {
	a, err := lookCPU()
	if err != nil {
		return nil, err
	}
	cpuPause(d)
	b, err := lookCPU()
	if err != nil {
		return nil, err
	}
	all := b.total - a.total
	if all <= 0 {
		all = 1
	}
	pc := func(n int64) float64 { return math.Round(float64(n)*1000/float64(all)) / 10 }
	type use struct {
		Name string  `json:"name"`
		Pc   float64 `json:"percent"`
	}
	top := []use{}
	for name, n := range b.procs {
		if p := pc(n - a.procs[name]); p >= 0.1 { // a program that just started: all it has used
			top = append(top, use{name, p})
		}
	}
	sort.Slice(top, func(i, j int) bool {
		if top[i].Pc != top[j].Pc {
			return top[i].Pc > top[j].Pc
		}
		return top[i].Name < top[j].Name
	})
	if len(top) > 20 {
		top = top[:20]
	}
	out := map[string]any{"busy": pc(all - (b.idle - a.idle)), "top": top, "ms": d.Milliseconds()}
	for name, file := range map[string]string{"cores": "online", "mhz": "cpu0/cpufreq/scaling_cur_freq", "allowedMHz": "cpu0/cpufreq/scaling_max_freq",
		"mostMHz": "cpu0/cpufreq/cpuinfo_max_freq", "governor": "cpu0/cpufreq/scaling_governor"} {
		b, err := os.ReadFile(sysRoot + "/sys/devices/system/cpu/" + file)
		if err != nil {
			continue
		}
		s := strings.TrimSpace(string(b))
		if khz, err := strconv.Atoi(s); err == nil && file != "online" {
			out[name] = khz / 1000
		} else {
			out[name] = s
		}
	}
	return out, nil
}

// procLook is what one program is doing: running, asleep or stuck, on what in
// the system it waits, its threads, its children and its open files. For the
// lab: one of the Kindle's own services had stopped answering (2026-12-24).
func procLook(pid int) (map[string]any, error) {
	d := sysRoot + "/proc/" + strconv.Itoa(pid)
	read := func(p string) string {
		b, _ := os.ReadFile(p)
		return strings.TrimSpace(strings.ReplaceAll(string(b), "\x00", " "))
	}
	if _, err := os.Stat(d); err != nil {
		return nil, err
	}
	out := map[string]any{"cmd": read(d + "/cmdline"), "stat": read(d + "/stat"), "uptime": read(sysRoot + "/proc/uptime")}
	threads := []string{}
	tasks, _ := filepath.Glob(d + "/task/[0-9]*")
	for _, t := range tasks {
		s := read(t + "/stat")
		if i := strings.LastIndexByte(s, ')'); i > 0 && len(s) > i+2 {
			s = s[i+2 : i+3]
		}
		threads = append(threads, strings.Join([]string{filepath.Base(t), s, read(t + "/wchan"), read(t + "/syscall")}, " "))
	}
	out["threads"] = threads
	files := []string{}
	fds, _ := os.ReadDir(d + "/fd")
	for _, f := range fds {
		to, _ := os.Readlink(d + "/fd/" + f.Name())
		files = append(files, f.Name()+" "+to)
	}
	out["files"] = files
	children := []string{}
	all, _ := filepath.Glob(sysRoot + "/proc/[0-9]*")
	for _, p := range all {
		s := read(p + "/stat")
		if i := strings.LastIndexByte(s, ')'); i > 0 {
			if f := strings.Fields(s[i+1:]); len(f) > 1 && f[1] == strconv.Itoa(pid) {
				children = append(children, s[:i+1]+" "+f[0])
			}
		}
	}
	out["children"] = children
	return out, nil
}
