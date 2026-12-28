package main

// A stand-in Kindle for the tests: a folder instead of / (sysRoot) and the
// Kindle's own programs (lipc-get-prop, fbink, sqlite3, iptables, reboot …)
// played by this test binary under their names, the only ones on the PATH.
// Each keeps what it is told in small files, so a test reads what the Kindle
// would have been asked and says what it answers.

import (
	"fmt"
	"os"
	"path/filepath"
	"runtime"
	"slices"
	"strings"
	"testing"
	"time"
)

var standInPrograms = []string{"lipc-get-prop", "lipc-set-prop", "lipc-wait-event", "fbink", "fbgrab", "sqlite3", "cat", "wpa_cli",
	"lipc-send-event", "reboot", "iptables", "status", "start", "stop", "sh", "setsid"}

var standInBin string // the programs' folder, made once

func TestMain(m *testing.M) {
	name := strings.TrimSuffix(filepath.Base(os.Args[0]), ".exe")
	if dir := os.Getenv("KOS_STANDIN"); dir != "" && slices.Contains(standInPrograms, name) {
		os.Exit(standInRun(dir, name, os.Args[1:]))
	}
	// the Kindle's own AI is this same program, started with -ai (tinyai.go)
	if len(os.Args) > 1 && os.Args[1] == "-ai" {
		tinyHelperMain(os.Args[2:])
		os.Exit(0)
	}
	code := m.Run()
	if standInBin != "" {
		_ = os.RemoveAll(standInBin)
	}
	os.Exit(code)
}

func standInRead(dir, name string) (string, bool) {
	b, err := os.ReadFile(filepath.Join(dir, name))
	return string(b), err == nil
}

func standInRun(dir, name string, args []string) int {
	line := strings.TrimSpace(name + " " + strings.Join(args, " "))
	if f, err := os.OpenFile(filepath.Join(dir, "calls"), os.O_APPEND|os.O_CREATE|os.O_WRONLY, 0o644); err == nil {
		fmt.Fprintln(f, line)
		f.Close()
	}
	var plain []string
	for _, a := range args {
		if a != "-i" && a != "-s" && a != "-m" {
			plain = append(plain, a)
		}
	}
	if e, ok := standInRead(dir, "fail-"+name); ok && (e == "" || strings.Contains(line, strings.TrimSpace(strings.SplitN(e, "\n", 2)[0]))) {
		_, say, _ := strings.Cut(e, "\n")
		fmt.Print(say)
		return 1
	}
	switch name {
	case "lipc-get-prop":
		if v, ok := standInRead(dir, plain[0]+"."+plain[1]); ok {
			fmt.Println(v)
			return 0
		}
		fmt.Println("lipc-get-prop: no such property")
		return 1
	case "lipc-set-prop":
		if plain[0] == "com.lab126.blanket" { // its parts, put away and taken back
			p := filepath.Join(dir, "com.lab126.blanket.load")
			v, there := standInRead(dir, "com.lab126.blanket.load")
			parts := slices.DeleteFunc(strings.Fields(v), func(f string) bool { return f == plain[2] })
			if plain[1] == "load" {
				parts = append(parts, plain[2])
			}
			if there {
				_ = os.WriteFile(p, []byte(strings.Join(parts, " ")), 0o644)
			}
			return 0
		}
		_ = os.WriteFile(filepath.Join(dir, plain[0]+"."+plain[1]), []byte(plain[2]), 0o644)
		if plain[1] == "powerButton" { // as powerd: only while the framework is there
			if up, _ := standInRead(dir, "com.lab126.kaf.frameworkStarted"); up == "1" {
				was, _ := standInRead(dir, "com.lab126.powerd.state")
				_ = os.WriteFile(filepath.Join(dir, "com.lab126.powerd.state"), []byte(map[bool]string{true: "screenSaver", false: "active"}[was == "active"]), 0o644)
			}
		}
		if plain[1] == "wirelessEnable" {
			_ = os.WriteFile(filepath.Join(dir, "com.lab126.wifid.cmState"), []byte(map[string]string{"1": "CONNECTED", "0": "NA"}[plain[2]]), 0o644)
		}
	case "lipc-wait-event":
		// what is waiting is told once, then nothing more for a moment
		p := filepath.Join(dir, "events-"+plain[0])
		if b, err := os.ReadFile(p); err == nil {
			_ = os.Remove(p)
			fmt.Print(string(b))
		}
		time.Sleep(200 * time.Millisecond)
	case "fbgrab":
		b, _ := os.ReadFile(filepath.Join(dir, "screen.png"))
		return map[bool]int{true: 0, false: 1}[os.WriteFile(args[len(args)-1], b, 0o644) == nil]
	case "iptables": // -C asks, -D takes one away, -I puts one in
		p := filepath.Join(dir, "rule")
		_, there := standInRead(dir, "rule")
		switch {
		case args[0] == "-I":
			_ = os.WriteFile(p, nil, 0o644)
		case !there:
			return 1
		case args[0] == "-D":
			_ = os.Remove(p)
		}
	case "start", "stop":
		_ = os.WriteFile(filepath.Join(dir, "say-status"), []byte("statusbar "+map[string]string{"start": "start/running", "stop": "stop/waiting"}[name]), 0o644)
	default:
		if v, ok := standInRead(dir, "say-"+name); ok {
			fmt.Println(v)
		}
	}
	return 0
}

type fakeKindle struct {
	t   *testing.T
	dir string // what the programs keep
	sys string // the Kindle's /
}

// newStandIn gives a kernel that thinks it runs on a Kindle.
func newStandIn(t *testing.T) (*Kernel, *fakeKindle) {
	t.Helper()
	s := &fakeKindle{t: t, dir: testDir(t), sys: testDir(t)}
	if standInBin == "" {
		me, err := os.Executable()
		if err != nil {
			t.Skip(err)
		}
		if standInBin, err = os.MkdirTemp("", "kindleos-standin-"); err != nil {
			t.Fatal(err)
		}
		ext := map[bool]string{true: ".exe"}[runtime.GOOS == "windows"]
		for _, n := range standInPrograms {
			if err := os.Link(me, filepath.Join(standInBin, n+ext)); err != nil {
				t.Skip("no links here: ", err)
			}
		}
	}
	t.Setenv("PATH", standInBin)
	t.Setenv("KOS_STANDIN", s.dir)
	s.file("/etc/prettyversion.txt", "Kindle 5.17.1.0.3 (4378290011)\n")
	s.file("/proc/uptime", "90061.25 1000.00\n")
	s.file("/sys/class/power_supply/battery/type", "Battery\n")
	s.file("/sys/class/power_supply/battery/online", "1\n")
	s.file("/sys/class/power_supply/usb/type", "USB\n")
	s.file("/sys/class/power_supply/usb/online", "0\n")
	s.set("say-cat", "G0022D0123456789")
	s.set("say-fbink", "viewWidth=1072;viewHeight=1448;screenWidth=1072;screenHeight=1448;")
	s.set("say-wpa_cli", "bssid=00:11\nssid=Harbour\nwpa_state=COMPLETED")
	s.set("say-status", "statusbar start/running")
	for p, v := range map[string]string{"powerd.battLevel": "84", "powerd.isCharging": "0", "powerd.flIntensity": "19", "powerd.state": "active",
		"cmd.wirelessEnable": "1", "wifid.cmState": "CONNECTED", "appmgrd.activeApp": AppID, "kaf.frameworkStarted": "1",
		"blanket.load": "screensaver langpicker blankwindow usb"} {
		s.set("com.lab126."+p, v)
	}
	k := newTestKernel(t)
	old := sysRoot
	sysRoot = s.sys
	t.Cleanup(func() { sysRoot = old })
	k.Sim = false
	k.Dev = NewKindleDevice(k.Root)
	if err := os.MkdirAll(filepath.Join(s.sys, "mnt", "us", "documents"), 0o755); err != nil {
		t.Fatal(err)
	}
	return k, s
}

func (s *fakeKindle) file(p, text string) {
	s.t.Helper()
	p = filepath.Join(s.sys, filepath.FromSlash(p))
	if err := os.MkdirAll(filepath.Dir(p), 0o755); err != nil {
		s.t.Fatal(err)
	}
	if err := os.WriteFile(p, []byte(text), 0o644); err != nil {
		s.t.Fatal(err)
	}
}
func (s *fakeKindle) set(name, v string) {
	s.t.Helper()
	if err := os.WriteFile(filepath.Join(s.dir, name), []byte(v), 0o644); err != nil {
		s.t.Fatal(err)
	}
}
func (s *fakeKindle) unset(name string)      { _ = os.Remove(filepath.Join(s.dir, name)) }
func (s *fakeKindle) get(name string) string { v, _ := standInRead(s.dir, name); return v }

// calls are the programs run since the last asking, one a line.
func (s *fakeKindle) calls() string {
	v := s.get("calls")
	s.unset("calls")
	return v
}
func (s *fakeKindle) called(want ...string) {
	s.t.Helper()
	got := s.calls()
	for _, w := range want {
		if !strings.Contains(got, w) {
			s.t.Errorf("never asked %q, only:\n%s", w, got)
		}
	}
}
func (s *fakeKindle) waitFor(what string, ok func() bool) {
	s.t.Helper()
	for end := time.Now().Add(15 * time.Second); time.Now().Before(end); time.Sleep(20 * time.Millisecond) {
		if ok() {
			return
		}
	}
	s.t.Fatalf("never came: %s", what)
}
