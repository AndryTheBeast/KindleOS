package main

import (
	"context"
	"errors"
	"fmt"
	"log"
	"math"
	"net/http"
	"os"
	"os/exec"
	"path/filepath"
	"strconv"
	"strings"
	"sync"
	"sync/atomic"
	"time"
)

// Status is what the status bar and Settings show.
type Status struct {
	Battery    int    `json:"battery"`
	Charging   bool   `json:"charging"`
	Plugged    bool   `json:"plugged"` // on the charger, charging or not (a full Kindle stops charging)
	WifiOn     bool   `json:"wifiOn"`
	Online     bool   `json:"online"`
	SSID       string `json:"ssid"`
	Frontlight int    `json:"frontlight"`
	FrontMax   int    `json:"frontlightMax"`
	Warmth     int    `json:"warmth"`
	HasWarmth  bool   `json:"hasWarmth"`
	FreeMB     int64  `json:"freeMB"`
	TotalMB    int64  `json:"totalMB"`
	Model      string `json:"model"`
	Firmware   string `json:"firmware"`
	Uptime     int64  `json:"uptime"`
	Can        Can    `json:"can"` // what this Kindle has (can.go)
}

// RefreshMode tells the E-Ink panel how to redraw.
//   - "full":  flashing GC16 — clears ghosting; only when the person asks
//   - "clean": the whole screen without the black flash (REAGL where the
//     panel has it, else GL16): clears most ghosting, unseen as a flash
//   - "ui":    non-flashing GL16 partial refresh of a region
//   - "fast":  DU/A2, black & white only, for pen strokes and scrolling
type RefreshMode string

// Device abstracts the hardware so the kernel runs on a PC too.
type Device interface {
	Status() Status
	SetFrontlight(level int) error
	SetWarmth(level int) error
	SetWifi(on bool) error
	JoinWifi(way int) error // with Wi-Fi on: join a network it knows, without waiting for it; way: 0 to joinWays-1
	Refresh(mode RefreshMode, x, y, w, h int) error
	ShowImage(path string, flash bool) error
	Lock() error
	PreventSleep(on bool) error
	WakeIn(seconds int) error
	DeferSuspend(seconds int) error
	ExitToKindle() error
	Reboot() error
	// WatchPower streams "lock", "unlock", "suspend", "wake" events.
	WatchPower(ctx context.Context, out chan<- string)
}

// ---------------------------------------------------------------- Kindle

// sysRoot stands before the Kindle's own files (/proc, /sys, /var, /etc,
// /mnt/us). Always ""; the tests' stand-in Kindle sets a folder of its own
// (standin_test.go).
var sysRoot = ""

type KindleDevice struct {
	canMu    sync.Mutex
	canKnown bool // what it has is asked once (can.go)
	can      Can
	cleanW   atomic.Value // the waveform "clean" refreshes use (string), once found
	root     string
	fbink    string
	mu       sync.Mutex
	model    string
	fw       string

	wakeMu  sync.Mutex
	pending time.Time // a wake-up powerd refused while awake, set at readyToSuspend

	netMu   sync.Mutex
	network string // the name of the one it was connected to last
}

func NewKindleDevice(root string) *KindleDevice {
	d := &KindleDevice{root: root}
	d.fbink = findFBInk(root)
	d.model, d.fw = readKindleVersion()
	return d
}

// findFBInk looks for an FBInk binary: our own copy first, then the usual
// places jailbreak tools install it.
func findFBInk(root string) string {
	for _, p := range []string{
		filepath.Join(root, "bin", "fbink"),
		"/mnt/us/libkh/bin/fbink",
		"/mnt/us/koreader/fbink",
		"/mnt/us/extensions/MRInstaller/bin/KHF/fbink",
		"/usr/bin/fbink",
	} {
		if st, err := os.Stat(p); err == nil && !st.IsDir() {
			return p
		}
	}
	if p, err := exec.LookPath("fbink"); err == nil {
		return p
	}
	return ""
}

func readKindleVersion() (model, fw string) {
	b, _ := os.ReadFile(sysRoot + "/etc/prettyversion.txt")
	fw = strings.TrimSpace(string(b))
	if i := strings.Index(fw, "("); i > 0 {
		fw = strings.TrimSpace(fw[:i])
	}
	fw = strings.TrimPrefix(fw, "Kindle ")
	model = "Kindle"
	if out, err := run("cat", "/proc/usid"); err == nil && len(out) >= 6 {
		model = kindleModel(strings.TrimSpace(out))
	}
	return
}

// kindleCodes are the model codes of the Kindles since 2015, as KOReader's
// developers have collected them.
var kindleCodes = map[string]string{
	"Kindle 8th gen":                       "0DU 0K9 0KA",
	"Kindle 10th gen":                      "10L 0WF 0WG 0WH 0WJ 0VB",
	"Kindle 11th gen":                      "22D 25T 23A 2AQ 2AP 1XH 22C",
	"Kindle 11th gen (2024)":               "A89 3L2 3L3 3L4 3L5 3L6 3KM",
	"Kindle Paperwhite 7th gen":            "0G1 0G2 0G4 0G5 0G6 0G7 0KB 0KC 0KD 0KE 0KF 0KG 0LK 0LL",
	"Kindle Paperwhite 10th gen":           "0PP 0T1 0T2 0T3 0T4 0T5 0T6 0T7 0TJ 0TK 0TL 0TM 0TN 102 103 16Q 16R 16S 16T 16U 16V",
	"Kindle Paperwhite 11th gen":           "1Q0 1PX 1VD 21A 2BJ 2DK",
	"Kindle Paperwhite Signature 11th gen": "1LG 219 2BH",
	"Kindle Paperwhite 12th gen":           "33W 33X 346 349 3H3 3H5 3H8 3HA 3J5 3JS",
	"Kindle Oasis 8th gen":                 "0GC 0GD 0GR 0GS 0GT 0GU",
	"Kindle Oasis 9th gen":                 "0LM 0LN 0LP 0LQ 0P1 0P2 0P6 0P7 0P8 0S1 0S2 0S3 0S4 0S7 0SA",
	"Kindle Oasis 10th gen":                "11L 0WQ 0WP 0WN 0WM 0WL",
	"Kindle Scribe":                        "27J 2BL 263 227 2BM 23L 23M 270",
	"Kindle Scribe (2024)":                 "3V0 3V1 3X5 3UV 3X4 3X3 41E 410",
	"Kindle Colorsoft":                     "3H2 3H4 3H6 3H7 3H9 3JT 3J6 455 456 4EP 34X 3HB",
}

// kindleModel names a Kindle by its serial number: in one that begins with G,
// the 4th to the 6th character are the model's code. Any other: "Kindle".
func kindleModel(serial string) string {
	if len(serial) >= 6 && serial[0] == 'G' {
		for name, codes := range kindleCodes {
			for _, c := range strings.Fields(codes) {
				if c == serial[3:6] {
					return name
				}
			}
		}
	}
	return "Kindle"
}

// systemDirs are where the Kindle keeps lipc-*, sqlite3, iptables, wpa_cli
// and busybox's tools.
var systemDirs = []string{"/usr/local/bin", "/usr/bin", "/bin", "/usr/sbin", "/sbin"}

// systemPath is PATH with every system folder it lacks added at the end.
func systemPath(path string) string {
	have := map[string]bool{}
	var parts []string
	for _, p := range strings.Split(path, ":") {
		if p != "" && !have[p] {
			have[p] = true
			parts = append(parts, p)
		}
	}
	for _, d := range systemDirs {
		if !have[d] {
			parts = append(parts, d)
		}
	}
	return strings.Join(parts, ":")
}

func run(name string, args ...string) (string, error) {
	return runFor(8*time.Second, name, args...)
}

// runFor is run with another limit than its 8 seconds.
func runFor(most time.Duration, name string, args ...string) (string, error) {
	ctx, cancel := context.WithTimeout(context.Background(), most)
	defer cancel()
	out, err := exec.CommandContext(ctx, name, args...).CombinedOutput()
	return strings.TrimSpace(string(out)), err
}

func lipcGet(service, prop string) string {
	out, err := run("lipc-get-prop", service, prop)
	if err != nil {
		return ""
	}
	return out
}

// lipcGetStr reads a string property as one: asked without -s, appmgrd
// first tried it as a number and wrote a warning to the Kindle's system log
// each time (once a second from full screen, enough to rotate the log every
// few minutes; seen 2026-12-18)
func lipcGetStr(service, prop string) string {
	out, err := run("lipc-get-prop", "-s", service, prop)
	if err != nil {
		return ""
	}
	return out
}

func lipcGetInt(service, prop string) int {
	n, _ := strconv.Atoi(lipcGet(service, prop))
	return n
}

func lipcSetInt(service, prop string, v int) error {
	out, err := run("lipc-set-prop", "-i", service, prop, strconv.Itoa(v))
	if err != nil && out != "" {
		return fmt.Errorf("%s %s: %v: %s", service, prop, err, out) // lipc says why
	}
	return err
}

// powerSupplyFacts reads Linux's power supplies (for the lab): each one's
// state, and what its charge counter says where there is one.
func powerSupplyFacts() map[string]map[string]string {
	out := map[string]map[string]string{}
	dirs, _ := filepath.Glob(sysRoot + "/sys/class/power_supply/*")
	for _, d := range dirs {
		m := map[string]string{}
		for _, f := range []string{"type", "online", "status", "capacity", "charge_now", "charge_full", "current_now", "current_avg", "voltage_now",
			"temp", "cycle_count", "charge_full_design", "usb_type"} {
			if b, err := os.ReadFile(filepath.Join(d, f)); err == nil {
				m[f] = strings.TrimSpace(string(b))
			}
		}
		out[filepath.Base(d)] = m
	}
	return out
}

// powerSupplyOnline: a supply other than the battery is online (a cable is
// in). powerd's isCharging is 0 on the charger once the battery is full.
func powerSupplyOnline() bool {
	for _, m := range powerSupplyFacts() {
		if m["type"] != "Battery" && m["online"] == "1" {
			return true
		}
	}
	return false
}

func (d *KindleDevice) Status() Status {
	can := d.has()
	s := Status{Model: d.model, Firmware: d.fw, FrontMax: can.Light, HasWarmth: can.Warm > 0, Can: can}
	s.Battery = lipcGetInt("com.lab126.powerd", "battLevel")
	s.Charging = lipcGetInt("com.lab126.powerd", "isCharging") == 1
	s.Plugged = s.Charging || powerSupplyOnline()
	// A Kindle without warm light answers "not registered" and logs two
	// warnings and an error each time (seen on the Kindle 11th gen): asked once.
	if can.Light > 0 {
		s.Frontlight = lipcGetInt("com.lab126.powerd", "flIntensity")
	}
	if can.Warm > 0 {
		s.Warmth = lipcGetInt("com.lab126.powerd", "currentAmberLevel")
	}
	s.WifiOn = lipcGetInt("com.lab126.cmd", "wirelessEnable") == 1
	s.Online = strings.EqualFold(lipcGetStr("com.lab126.wifid", "cmState"), "CONNECTED")
	if s.Online {
		if out, err := run("wpa_cli", "status"); err == nil {
			for _, l := range strings.Split(out, "\n") {
				if strings.HasPrefix(l, "ssid=") {
					s.SSID = strings.TrimPrefix(l, "ssid=")
					d.netMu.Lock()
					d.network = s.SSID
					d.netMu.Unlock()
				}
			}
		}
	}
	s.FreeMB, s.TotalMB = diskSpace(sysRoot + "/mnt/us")
	if b, err := os.ReadFile(sysRoot + "/proc/uptime"); err == nil {
		f := strings.Fields(string(b))
		if len(f) > 0 {
			v, _ := strconv.ParseFloat(f[0], 64)
			s.Uptime = int64(v)
		}
	}
	return s
}

func (d *KindleDevice) SetFrontlight(level int) error {
	most := d.has().Light
	if most == 0 {
		return errors.New("this Kindle has no light")
	}
	return lipcSetInt("com.lab126.powerd", "flIntensity", clamp(level, 0, most))
}

func (d *KindleDevice) SetWarmth(level int) error {
	most := d.has().Warm
	if most == 0 {
		return errors.New("this Kindle has no warm light")
	}
	return lipcSetInt("com.lab126.powerd", "currentAmberLevel", clamp(level, 0, most))
}

func (d *KindleDevice) SetWifi(on bool) error {
	v := 0
	if on {
		v = 1
	}
	return lipcSetInt("com.lab126.cmd", "wirelessEnable", v)
}

// joinWays: how many ways of asking there are.
const joinWays = 3

// JoinWifi asks for a connection: any network it knows, as the Kindle's own
// programs do; the one it was on last, from the Wi-Fi service itself; or that
// one by its name as the first way.
//
// Before it asks, the service has to get up. wifid lies down before the Kindle
// sleeps and gets up at powerd's "resuming", which powerd holds back when only
// the clock woke it: every request was thrown away ("request-discarded,
// reason=inactive", its log of 25 Dec 2026, three wake-ups in a row).
// sendPendingResume is powerd's own switch for a program that needs the rest of
// the Kindle awake: on the network 2 to 6 s later, ten times out of ten. The
// lock screen stays, and the Kindle sleeps on. In the minute between the lock
// and the sleep nothing is pending: there only the second way joined.
func (d *KindleDevice) JoinWifi(way int) error {
	d.netMu.Lock()
	name := d.network
	d.netMu.Unlock()
	if err := lipcSetInt("com.lab126.powerd", "sendPendingResume", 1); err != nil {
		log.Printf("locked: waking the Wi-Fi service: %v", err)
	}
	to, prop, val := "com.lab126.cmd", "ensureConnection", "wifi"
	if name != "" && way == 1 {
		to, prop, val = "com.lab126.wifid", "cmConnect", name
	} else if name != "" && way == 2 {
		val = "wifi:" + name
	}
	_, err := run("lipc-set-prop", "-s", to, prop, val)
	return err
}

// Refresh asks FBInk to redraw the panel. With no FBInk we fall back to the
// kernel's own refresh trigger, which only does a full-screen update.
func (d *KindleDevice) Refresh(mode RefreshMode, x, y, w, h int) error {
	if d.fbink == "" {
		return os.WriteFile(sysRoot+"/proc/eink_fb/update_display", []byte("1"), 0o644)
	}
	args := []string{"-q", "-s"}
	if w > 0 && h > 0 {
		args = append(args, fmt.Sprintf("top=%d,left=%d,width=%d,height=%d", y, x, w, h))
	}
	switch mode {
	case "full":
		args = append(args, "-f", "-W", "GC16")
	case "clean":
		return d.cleanRefresh(args)
	case "fast":
		args = append(args, "-W", "DU")
	default:
		args = append(args, "-W", "GL16")
	}
	_, err := run(d.fbink, args...)
	return err
}

// cleanWaves: the no-flash waveforms to try for a "clean" refresh, best
// first. REAGL is the panel's own ghost-free update (the stock reader's page
// turn); a FBInk or panel without it falls back to GL16.
var cleanWaves = []string{"REAGL", "GL16"}

// cleanRefresh refreshes with the first of cleanWaves this Kindle takes, and
// keeps to it after.
func (d *KindleDevice) cleanRefresh(args []string) error {
	if w, ok := d.cleanW.Load().(string); ok {
		_, err := run(d.fbink, append(args, "-W", w)...)
		return err
	}
	var err error
	for _, w := range cleanWaves {
		if _, err = run(d.fbink, append(append([]string{}, args...), "-W", w)...); err == nil {
			d.cleanW.Store(w)
			log.Printf("screen: clean refreshes use %s", w)
			return nil
		}
		log.Printf("screen: %s refresh: %v", w, err)
	}
	return err
}

func (d *KindleDevice) ShowImage(path string, flash bool) error {
	if d.fbink == "" {
		return errors.New("FBInk not found: install it to /mnt/us/kindleos/bin/fbink")
	}
	args := []string{"-q", "-c", "-g", "file=" + path}
	if flash {
		args = append(args, "-f")
	}
	_, err := run(d.fbink, args...)
	return err
}

// Lock presses the power button, which locks a Kindle that is awake (and
// would wake one that is locked: then it does nothing). With Amazon's
// framework stopped (Free memory) powerd ignores the button unless somebody
// answers for the framework at that moment (dbus.go).
func (d *KindleDevice) Lock() error {
	if d.LockedNow() {
		return nil
	}
	press := func() error {
		if err := lipcSetInt("com.lab126.powerd", "powerButton", 1); err != nil {
			return err
		}
		for end := time.Now().Add(pressTaken); time.Now().Before(end); time.Sleep(50 * time.Millisecond) {
			if d.LockedNow() {
				return nil
			}
		}
		return errors.New("powerd ignored the press")
	}
	if lipcGet("com.lab126.kaf", "frameworkStarted") == "1" {
		return press()
	}
	asked, err := answerWhile("com.lab126.kaf", map[string]int32{"frameworkStarted": 1}, press)
	if err != nil {
		return fmt.Errorf("%w (without the framework; it asked: %s)", err, strings.Join(asked, ", "))
	}
	return nil
}

// pressTaken: powerd has asked its question and locked by then.
var pressTaken = 1500 * time.Millisecond

// Wake presses the power button again: on the lock screen that wakes the
// Kindle (the remote test lab's "wake").
func (d *KindleDevice) Wake() error {
	return lipcSetInt("com.lab126.powerd", "powerButton", 1)
}

func (d *KindleDevice) PreventSleep(on bool) error {
	v := 0
	if on {
		v = 1
	}
	return lipcSetInt("com.lab126.powerd", "preventScreenSaver", v)
}

// DeferSuspend asks powerd, while it counts down to sleep (readyToSuspend),
// to wait so many seconds more. Unlike preventScreenSaver it leaves the
// power button alone. powerd takes it only during that countdown (any other
// time: lipcPropErrInvalidState, FW 5.17, 2026-12-19). The lock screen uses
// it on the charger: an RTC wake-up never comes sooner than 90 s, so a
// sleeping Kindle's clock skipped minutes.
func (d *KindleDevice) DeferSuspend(seconds int) error {
	err := lipcSetInt("com.lab126.powerd", "deferSuspend", seconds)
	log.Printf("power: sleep put off %ds: %v", seconds, err)
	return err
}

// WakeIn sets the RTC alarm so a sleeping Kindle wakes up to redraw the
// lockscreen clock, then goes straight back to sleep.
// WakeIn asks for an RTC wake-up in so many seconds. powerd takes
// rtcWakeup only on the way to sleep (any other time it answers
// lipcPropErrInvalidState: found on FW 5.17, 2026-12-17), so a wake-up asked
// for while awake is kept and set at readyToSuspend. Whichever wake-up is
// due first wins, since the RTC holds one.
func (d *KindleDevice) WakeIn(seconds int) error {
	at := wall().Add(time.Duration(seconds) * time.Second) // kept while it sleeps
	d.wakeMu.Lock()
	defer d.wakeMu.Unlock()
	if p := d.pending; p.After(time.Now()) && p.Before(at) {
		at = p
	}
	err := lipcSetInt("com.lab126.powerd", "rtcWakeup", secondsUntil(at))
	if err != nil && strings.Contains(err.Error(), "InvalidState") {
		d.pending = at
		log.Printf("rtc: wake-up at %s kept for the next sleep", at.Format("15:04:05"))
		return nil
	}
	// logged: on the Kindle one wake-up came and the next didn't (2026-12-18)
	log.Printf("rtc: wake-up in %ds (at %s): %v", secondsUntil(at), at.Format("15:04:05"), err)
	return err
}

// PendingWake is the wake-up kept for the next sleep (zero if none).
func (d *KindleDevice) PendingWake() time.Time {
	d.wakeMu.Lock()
	defer d.wakeMu.Unlock()
	if d.pending.After(time.Now()) {
		return d.pending
	}
	return time.Time{}
}

// setPendingWake hands a kept wake-up to powerd (at readyToSuspend).
func (d *KindleDevice) setPendingWake() {
	d.wakeMu.Lock()
	defer d.wakeMu.Unlock()
	if p := d.pending; p.After(time.Now()) {
		err := lipcSetInt("com.lab126.powerd", "rtcWakeup", secondsUntil(p))
		log.Printf("rtc: the kept wake-up (%s) set at sleep: %v", p.Format("15:04:05"), err)
	}
}

func secondsUntil(t time.Time) int {
	s := int(time.Until(t).Round(time.Second) / time.Second)
	if s < 1 {
		s = 1
	}
	return s
}

func (d *KindleDevice) ExitToKindle() error {
	_, err := run("sh", filepath.Join(d.root, "bin", "stop.sh"))
	return err
}

func (d *KindleDevice) Reboot() error {
	_, err := run("reboot")
	return err
}

// powerWatch is the watcher's command line (killStrays matches it exactly).
var powerWatch = []string{"lipc-wait-event", "-m", "com.lab126.powerd",
	"goingToScreenSaver,outOfScreenSaver,readyToSuspend,resuming,wakeupFromSuspend"}

// coverWatch: the cover's magnet, as the HAL sends it. powerd ignores the
// cover while preventScreenSaver is on ("Prevent screen saver set. Ignoring
// mag sensor", FW 5.17, 2026-12-21), so kosd follows it itself (lockscreen.go).
// The power button too: powerd ignores it then, and with Amazon's framework
// stopped as well (dbus.go).
var coverWatch = []string{"lipc-wait-event", "-m", "com.lab126.hal", "magSensorClosed,magSensorOpened,powerButtonPressed"}

func (d *KindleDevice) WatchPower(ctx context.Context, out chan<- string) {
	go d.watchEvents(ctx, coverWatch, out)
	d.watchEvents(ctx, powerWatch, out)
}

// watchEvents runs one lipc-wait-event (again if it dies) and sends on the
// events powerEvent knows.
func (d *KindleDevice) watchEvents(ctx context.Context, watch []string, out chan<- string) {
	killStrays(watch...)
	for ctx.Err() == nil {
		cmd := exec.CommandContext(ctx, watch[0], watch[1:]...)
		dieWithParent(cmd)
		pipe, err := cmd.StdoutPipe()
		if err == nil && cmd.Start() == nil {
			buf := make([]byte, 512)
			var line strings.Builder
			for {
				n, err := pipe.Read(buf)
				for _, c := range buf[:n] {
					if c == '\n' {
						if ev := powerEvent(line.String()); ev != "" {
							log.Printf("power: %s", strings.TrimSpace(line.String())) // for the lab: when it slept and woke
							if ev == "suspend" {
								d.setPendingWake() // the lock screen may set an earlier one after
							}
							out <- ev
						}
						line.Reset()
					} else {
						line.WriteByte(c)
					}
				}
				if err != nil {
					break
				}
			}
			_ = cmd.Wait()
		}
		time.Sleep(3 * time.Second) // lipc-wait-event died; try again
	}
}

func powerEvent(line string) string {
	switch {
	case strings.HasPrefix(line, "goingToScreenSaver"):
		return "lock"
	case strings.HasPrefix(line, "outOfScreenSaver"):
		return "unlock"
	case strings.HasPrefix(line, "readyToSuspend"):
		return "suspend"
	case strings.HasPrefix(line, "wakeupFromSuspend"), strings.HasPrefix(line, "resuming"):
		return "wake"
	case strings.HasPrefix(line, "magSensorClosed"):
		return "cover-closed"
	case strings.HasPrefix(line, "magSensorOpened"):
		return "cover-opened"
	case strings.HasPrefix(line, "powerButtonPressed"):
		return "button"
	}
	return ""
}

// ---------------------------------------------------------------- Simulator

type SimDevice struct {
	mu    sync.Mutex
	st    Status
	lock  chan string
	start time.Time
}

func NewSimDevice() *SimDevice {
	d := &SimDevice{
		st: Status{Battery: 87, WifiOn: true, Online: true, SSID: "Simulator", Frontlight: 12, FrontMax: 24,
			FreeMB: simFreeMB, TotalMB: 13000, Firmware: "5.17.1.0.3"},
		lock:  make(chan string, 4),
		start: time.Now(),
	}
	if !d.Play(os.Getenv("KOS_SIM_KINDLE")) {
		d.Play("basic-11")
	}
	return d
}

// The simulated battery drains 1% every 15 minutes (never below 5%), so the
// battery report and the status bar have something real to show.
func (d *SimDevice) Status() Status {
	d.mu.Lock()
	defer d.mu.Unlock()
	s := d.st
	s.Plugged = s.Plugged || s.Charging
	s.Battery = clamp(s.Battery-int(time.Since(d.start)/(15*time.Minute)), 5, 100)
	return s
}
func (d *SimDevice) SetFrontlight(l int) error {
	d.mu.Lock()
	d.st.Frontlight = clamp(l, 0, d.st.Can.Light)
	d.mu.Unlock()
	return nil
}
func (d *SimDevice) SetWarmth(l int) error {
	d.mu.Lock()
	d.st.Warmth = clamp(l, 0, d.st.Can.Warm)
	d.mu.Unlock()
	return nil
}
func (d *SimDevice) SetWifi(on bool) error {
	d.mu.Lock()
	d.st.WifiOn, d.st.Online = on, on
	d.mu.Unlock()
	return nil
}
func (d *SimDevice) JoinWifi(int) error                            { return nil }
func (d *SimDevice) Refresh(RefreshMode, int, int, int, int) error { return nil }
func (d *SimDevice) ShowImage(string, bool) error                  { return nil }
func (d *SimDevice) Lock() error                                   { d.lock <- "lock"; return nil }
func (d *SimDevice) Wake() error                                   { d.lock <- "unlock"; return nil }
func (d *SimDevice) PreventSleep(bool) error                       { return nil }
func (d *SimDevice) WakeIn(int) error                              { return nil }
func (d *SimDevice) DeferSuspend(int) error                        { return nil }
func (d *SimDevice) ExitToKindle() error                           { return nil }
func (d *SimDevice) Reboot() error                                 { return nil }
func (d *SimDevice) WatchPower(ctx context.Context, out chan<- string) {
	for {
		select {
		case <-ctx.Done():
			return
		case ev := <-d.lock:
			out <- ev
		}
	}
}

func clamp(v, lo, hi int) int {
	if v < lo {
		return lo
	}
	if v > hi {
		return hi
	}
	return v
}

// ---------------------------------------------------------------- routes

func (k *Kernel) systemRoutes(mux *routeMux) {
	mux.HandleFunc("/api/system", func(w http.ResponseWriter, r *http.Request) {
		writeJSON(w, k.Dev.Status())
	})
	mux.HandleFunc("/api/system/frontlight", func(w http.ResponseWriter, r *http.Request) {
		var in struct {
			Level  *int `json:"level"`
			Warmth *int `json:"warmth"`
		}
		if err := readJSON(r, &in); err != nil {
			writeErr(w, 400, err)
			return
		}
		var err error
		if in.Level != nil {
			err = k.Dev.SetFrontlight(*in.Level)
		}
		if err == nil && in.Warmth != nil {
			err = k.Dev.SetWarmth(*in.Warmth)
		}
		if err != nil {
			writeErr(w, 500, err)
			return
		}
		writeJSON(w, k.Dev.Status())
	})
	mux.HandleFunc("/api/system/wifi", func(w http.ResponseWriter, r *http.Request) {
		var in struct{ On bool }
		if err := readJSON(r, &in); err != nil {
			writeErr(w, 400, err)
			return
		}
		if err := k.Dev.SetWifi(in.On); err != nil {
			writeErr(w, 500, err)
			return
		}
		k.Power.ManualWifi()
		k.statusSoon()
		writeJSON(w, map[string]bool{"ok": true})
	})
	mux.HandleFunc("/api/system/refresh", func(w http.ResponseWriter, r *http.Request) {
		var in struct {
			Mode       RefreshMode
			X, Y, W, H int
			// with the page's size (CSS px), the region is in CSS px too and
			// is scaled to the panel (the keyboard's key presses)
			VW, VH int
		}
		_ = readJSON(r, &in)
		if in.Mode == "" {
			in.Mode = "full"
		}
		if in.VW > 0 && in.W > 0 && in.H > 0 {
			k.Lock.mu.Lock()
			pw, ph := k.Lock.w, k.Lock.h
			k.Lock.mu.Unlock()
			in.X, in.Y, in.W, in.H = cssToPanel(in.X, in.Y, in.W, in.H, in.VW, in.VH, pw, ph)
		}
		if err := k.Dev.Refresh(in.Mode, in.X, in.Y, in.W, in.H); err != nil {
			writeErr(w, 500, err)
			return
		}
		writeJSON(w, map[string]bool{"ok": true})
	})
	mux.HandleFunc("/api/system/lock", func(w http.ResponseWriter, r *http.Request) {
		if err := k.Dev.Lock(); err != nil {
			writeErr(w, 500, err)
			return
		}
		writeJSON(w, map[string]bool{"ok": true})
	})
	mux.HandleFunc("/api/system/exit", func(w http.ResponseWriter, r *http.Request) {
		k.stickyPaused.Store(true)
		writeJSON(w, map[string]bool{"ok": true})
		go func() {
			time.Sleep(300 * time.Millisecond)
			_, _ = k.Stock.Leave("KindleOS stops", k.Dev.ExitToKindle)
		}()
	})
	mux.HandleFunc("/api/system/reboot", func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodPost {
			writeErr(w, 405, errors.New("POST only"))
			return
		}
		writeJSON(w, map[string]bool{"ok": true})
		go func() { time.Sleep(500 * time.Millisecond); _ = k.Dev.Reboot() }()
	})
	mux.HandleFunc("/api/system/time", func(w http.ResponseWriter, r *http.Request) {
		now := time.Now()
		if loc := k.Location(); loc != nil {
			now = now.In(loc)
		}
		_, off := now.Zone()
		writeJSON(w, map[string]any{"unix": now.Unix(), "offsetMin": off / 60, "zone": now.Location().String()})
	})
}

// Location returns the user's chosen time zone, or nil for the system one.
func (k *Kernel) Location() *time.Location {
	tz, _ := k.Settings.Get("timezone").(string)
	if tz == "" || tz == "system" {
		return nil
	}
	loc, err := time.LoadLocation(tz)
	if err != nil {
		return nil
	}
	return loc
}

// cssToPanel turns a region in the page's CSS pixels into panel pixels. The
// page fills the panel's width; the stock title bar above it (which can't be
// hidden) takes what is left of the height, so the page sits at the bottom.
// The result is clipped to the panel.
func cssToPanel(x, y, w, h, vw, vh, pw, ph int) (int, int, int, int) {
	if vw <= 0 || pw <= 0 {
		return x, y, w, h
	}
	s := float64(pw) / float64(vw)
	top := 0.0
	if vh > 0 && float64(ph) > float64(vh)*s {
		top = float64(ph) - float64(vh)*s
	}
	x0 := int(math.Floor(float64(x) * s))
	y0 := int(math.Floor(top + float64(y)*s))
	x1 := int(math.Ceil(float64(x+w) * s))
	y1 := int(math.Ceil(top + float64(y+h)*s))
	if x0 < 0 {
		x0 = 0
	}
	if y0 < 0 {
		y0 = 0
	}
	if x1 > pw {
		x1 = pw
	}
	if ph > 0 && y1 > ph {
		y1 = ph
	}
	if x1 <= x0 || y1 <= y0 {
		return 0, 0, 0, 0
	}
	return x0, y0, x1 - x0, y1 - y0
}
