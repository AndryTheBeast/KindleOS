package main

import (
	"encoding/json"
	"os"
	"path/filepath"
	"testing"
	"time"
)

// What the lab says of the processor, from a folder that stands for the
// Kindle's /proc: a name with a space and a bracket in it, a program that ends
// and one that starts in between.
func TestCPUUse(t *testing.T) {
	old := sysRoot
	sysRoot = t.TempDir()
	defer func() { sysRoot = old }()
	if _, err := cpuUse(time.Millisecond); err == nil {
		t.Error("without /proc")
	}
	put := func(rel, s string) {
		p := filepath.Join(sysRoot, filepath.FromSlash(rel))
		_ = os.MkdirAll(filepath.Dir(p), 0o755)
		if err := os.WriteFile(p, []byte(s), 0o644); err != nil {
			t.Fatal(err)
		}
	}
	stat := func(pid, name, user, sys string) {
		put("proc/"+pid+"/stat", pid+" ("+name+") S 1 1 1 0 -1 4194560 100 0 0 0 "+user+" "+sys+" 0 0 20 0 1 0 100\n")
	}
	put("proc/stat", "cpu  100 0 100 800 0 0 0 0 0 0\ncpu0 1 1 1 1\n")
	stat("7", "cvm", "50", "10")
	stat("8", "web (x) y", "5", "5")
	stat("9", "ends", "5", "5")
	put("proc/10/stat", "nonsense")
	put("sys/devices/system/cpu/online", "0-1\n")
	put("sys/devices/system/cpu/cpu0/cpufreq/scaling_cur_freq", "598000\n")
	put("sys/devices/system/cpu/cpu0/cpufreq/scaling_governor", "powersave\n")
	defer func() { cpuPause = time.Sleep }()
	cpuPause = func(time.Duration) {
		stat("7", "cvm", "80", "20")      // 40 ticks
		stat("8", "web (x) y", "10", "5") // 5
		stat("11", "new", "3", "0")
		_ = os.RemoveAll(filepath.Join(sysRoot, "proc", "9"))
		put("proc/stat", "cpu  140 0 110 850 0 0 0 0 0 0\n") // 100 ticks, half of them idle
	}
	got, err := cpuUse(250 * time.Millisecond)
	if err != nil {
		t.Fatal(err)
	}
	if got["busy"] != 50.0 || got["cores"] != "0-1" || got["mhz"] != 598 || got["governor"] != "powersave" || got["allowedMHz"] != nil {
		t.Errorf("%v", got)
	}
	if b, _ := json.Marshal(got["top"]); string(b) != `[{"name":"cvm 7","percent":40},{"name":"web (x) y 8","percent":5},{"name":"new 11","percent":3}]` {
		t.Errorf("busiest: %s", b)
	}
}

func TestProcLook(t *testing.T) {
	old := sysRoot
	sysRoot = t.TempDir()
	defer func() { sysRoot = old }()
	if _, err := procLook(7); err == nil {
		t.Error("a program that isn't there")
	}
	for p, s := range map[string]string{"7/cmdline": "lipc-daemon\x00-f\x00", "7/stat": "7 (lipc-daemon) S 1 1", "7/task/7/stat": "7 (lipc-daemon) S 1 1", "7/task/7/wchan": "futex_wait",
		"7/task/9/stat": "9 (a (b) c) D 1 1", "7/task/9/syscall": "3 0x1", "8/stat": "8 (sh) Z 7 1", "9/stat": "9 (other) S 1 1"} {
		p = filepath.Join(sysRoot, "proc", filepath.FromSlash(p))
		_ = os.MkdirAll(filepath.Dir(p), 0o755)
		_ = os.WriteFile(p, []byte(s+"\n"), 0o644)
	}
	got, err := procLook(7)
	if got["stat"] != "7 (lipc-daemon) S 1 1" || got["uptime"] != "" {
		t.Errorf("%v", got)
	}
	delete(got, "stat")
	delete(got, "uptime")
	b, _ := json.Marshal(got)
	if want := `{"children":["8 (sh) Z"],"cmd":"lipc-daemon -f","files":[],"threads":["7 S futex_wait ","9 D  3 0x1"]}`; err != nil || string(b) != want {
		t.Errorf("%s %v, want %s", b, err, want)
	}
}
