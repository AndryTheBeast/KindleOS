package main

// Device checks: what only a real Kindle has. Each check leaves the Kindle as
// it found it (the front light goes back to its level, Wi‑Fi comes back on, a
// test file is deleted). Checks that need the person (looking at the screen,
// pressing the power button) say so and the Self-test app asks. A few leave
// KindleOS on purpose (the Kindle's Home, a restart): their result is
// recorded when KindleOS comes back. In the simulator every device check is
// skipped, with the reason.

import (
	"bytes"
	"encoding/json"
	"errors"
	"fmt"
	"image"
	"image/color"
	"image/png"
	"io"
	"net"
	"net/http"
	"os"
	"os/exec"
	"path/filepath"
	"strconv"
	"strings"
	"time"
)

type deviceCheck struct {
	ID, Name string
	Kind     string // auto | ask (the app asks a question after it) | person (needs the person) | leave (leaves KindleOS)
	Note     string // what the person sees or does
	run      func(k *Kernel, args map[string]any) (string, error)
}

func deviceChecks() []deviceCheck {
	return []deviceCheck{
		{"status", "Battery, model, storage and uptime are read", "auto", "", devStatus},
		{"fbink", "FBInk is installed and knows the screen size", "auto", "", devFBInk},
		{"draw", "FBInk draws a picture on the screen", "ask", "A test card with a black square appears for a moment.", devDraw},
		{"refresh", "The screen refreshes (full, partial and fast)", "auto", "The screen flashes once.", devRefresh},
		{"frontlight", "The front light changes and comes back", "auto", "The light dims by one step and returns.", devFrontlight},
		{"warmth", "The warm light changes and comes back", "auto", "", devWarmth},
		{"sleep-block", "Sleep can be held off and allowed again", "auto", "", devPreventSleep},
		{"rtc", "The wake-up alarm can be set", "auto", "", devRTC},
		{"fbgrab", "A screenshot can be taken (the framebuffer)", "auto", "", devFbgrab},
		{"ccdb", "The Kindle library is read (cc.db with sqlite3)", "auto", "", devCCDB},
		{"koreader", "KOReader progress is read", "auto", "", devKOReader},
		{"clippings", "My Clippings.txt is read", "auto", "", devClippings},
		{"token", "The shell's token file is in place", "auto", "", devToken},
		{"backups", "The backups folder can be written", "auto", "", devBackupsDir},
		{"storage", "There is room on the Kindle", "auto", "", devDisk},
		{"stock-ui", "The Kindle's own app manager answers (for Stay on top)", "auto", "", devAppMgr},
		{"programs", "KindleOS finds, holds still and ends a program of its own", "auto", "", devPrograms},
		{"firewall", "Receive can open and close its port (iptables)", "auto", "", devFirewall},
		{"wifi-listen", "Receive can listen on the Wi‑Fi address", "auto", "", devListen},
		{"tls", "Secure connections work (TLS to GitHub and Open-Meteo)", "auto", "", devTLS},
		{"weather-live", "The real weather service answers", "auto", "", devWeatherLive},
		{"store-live", "The real Store catalog can be fetched", "auto", "", devStoreLive},
		{"gemini-live", "Your Gemini key works (lists the models; no chat, no cost)", "auto", "", devGeminiLive},
		{"claude-live", "Your kosbridge answers (reads its state; no chat, no cost)", "auto", "", devClaudeLive},
		{"push-live", "Your backup destination answers (read only, nothing is copied)", "auto", "", devPushLive},
		{"wifi", "Wi‑Fi turns off and back on", "auto", "Wi‑Fi is off for a few seconds.", devWifi},
		{"power", "Lock, sleep, wake-up alarm and unlock", "person", "The Kindle locks. Wait until the clock on the lock screen moves on (up to 2 minutes), then unlock it.", devPower},
		{"book", "A book opens in the Kindle reader", "leave", "Your most recent book opens in the Kindle reader. Come back with Home, then KindleOS.", devBook},
		{"leave", "Leaving to the Kindle Home and coming back", "leave", "The Kindle Home opens. Come back by starting KindleOS from KUAL.", devLeave},
		{"restart", "The Kindle restarts and KindleOS comes back", "leave", "The Kindle restarts (about 2 minutes). Start KindleOS again to see the result.", devRestart},
	}
}

// devPrograms tries every call of proc_linux.go on "sleep" programs of its
// own: no test on the computer can run them.
func devPrograms(k *Kernel, _ map[string]any) (string, error) {
	stat := func(pid int) []string { // state, parent, group, session, …
		b, _ := os.ReadFile(fmt.Sprintf("/proc/%d/stat", pid))
		return append(strings.Fields(string(b[strings.LastIndexByte(string(b), ')')+1:])), "", "", "", "")
	}
	is := func(pid, n int, want string) bool {
		for i := 0; i < 20; i++ {
			if stat(pid)[n] == want {
				return true
			}
			time.Sleep(50 * time.Millisecond)
		}
		return false
	}
	me := os.Getpid()
	if stat(me)[2] != strconv.Itoa(me) {
		return "", errors.New("KindleOS isn’t in a group of its own")
	}
	cmd := exec.Command("sleep", "97")
	dieWithParent(cmd)
	if err := cmd.Start(); err != nil {
		return "", err
	}
	pid, ended := cmd.Process.Pid, make(chan bool)
	go func() { _ = cmd.Wait(); close(ended) }()
	defer func() { _ = cmd.Process.Kill() }()
	found := false
	for _, p := range procTable() {
		found = found || p.PID == pid && p.PPID == me && p.Name == "sleep"
	}
	if !found {
		return "", errors.New("the program isn’t in the table")
	}
	if err := freeze(pid, true); err != nil || !is(pid, 0, "T") {
		return "", fmt.Errorf("it doesn’t hold still: %v", err)
	}
	if err := freeze(pid, false); err != nil || !is(pid, 0, "S") {
		return "", fmt.Errorf("it doesn’t go on: %v", err)
	}
	if err := endProc(pid); err != nil {
		return "", err
	}
	select {
	case <-ended:
	case <-time.After(2 * time.Second):
		return "", errors.New("it doesn’t end")
	}
	own := exec.Command("sleep", "98")
	detached(own)
	if err := own.Start(); err != nil {
		return "", err
	}
	apart := is(own.Process.Pid, 3, strconv.Itoa(own.Process.Pid))
	_ = own.Process.Kill()
	_ = own.Wait()
	if !apart {
		return "", errors.New("it has no session of its own")
	}
	// one left behind by a KindleOS that ended
	if err := exec.Command("sh", "-c", "sleep 96 >/dev/null 2>&1 &").Run(); err != nil {
		return "", err
	}
	time.Sleep(200 * time.Millisecond)
	if n := killStrays("sleep", "96"); n != 1 {
		return "", fmt.Errorf("ended %d left behind, not 1", n)
	}
	m := memFacts()
	if mb, _ := m["MemTotal"].(int); mb < 100 {
		return "", fmt.Errorf("memory: %v", m["MemTotal"])
	}
	return fmt.Sprintf("%v MB of memory, %v programs", m["MemTotal"], m["processes"]), nil
}

func (k *Kernel) deviceCheckList() map[string]any {
	list := []map[string]string{}
	for _, c := range deviceChecks() {
		list = append(list, map[string]string{"id": c.ID, "name": c.Name, "kind": c.Kind, "note": c.Note})
	}
	return map[string]any{"checks": list, "sim": k.Sim, "results": k.deviceResults()}
}

func (k *Kernel) deviceResultsPath() string {
	return filepath.Join(k.Root, "cache", "selftest-device.json")
}

// deviceResults are the last results of the checks that leave KindleOS
// (kept in cache/, so they survive the restart they test).
func (k *Kernel) deviceResults() map[string]checkResult {
	out := map[string]checkResult{}
	if b, err := os.ReadFile(k.deviceResultsPath()); err == nil {
		_ = json.Unmarshal(b, &out)
	}
	return out
}

func (k *Kernel) saveDeviceResult(r checkResult) {
	all := k.deviceResults()
	all[r.ID] = r
	b, _ := json.Marshal(all)
	_ = writeFileAtomic(k.deviceResultsPath(), b, 0o644)
}

func (k *Kernel) runDeviceCheck(id string, args map[string]any) checkResult {
	for _, c := range deviceChecks() {
		if c.ID != id {
			continue
		}
		res := checkResult{ID: id, Name: c.Name}
		if k.Sim {
			res.State, res.Detail = "skip", "the simulator has no Kindle hardware: run the self-test on the Kindle"
			return res
		}
		func() {
			defer func() {
				if p := recover(); p != nil {
					res.State, res.Detail = "fail", fmt.Sprint("crashed: ", p)
				}
			}()
			detail, err := c.run(k, args)
			switch e := err.(type) {
			case nil:
				res.State, res.Detail = "pass", detail
			case errSkip:
				res.State, res.Detail = "skip", string(e)
			case errPending:
				res.State, res.Detail = "pending", string(e)
			default:
				res.State, res.Detail = "fail", err.Error()
			}
		}()
		return res
	}
	return checkResult{ID: id, State: "fail", Detail: "no such check"}
}

// errPending: the check continues after KindleOS comes back.
type errPending string

func (e errPending) Error() string { return string(e) }

// selftestOnBoot finishes the checks that left KindleOS: called when the
// shell says hello (start-up, or coming back from the Kindle Home).
func (k *Kernel) selftestOnHello() {
	all := k.deviceResults()
	changed := false
	now := time.Now()
	for _, id := range []string{"leave", "restart", "book"} {
		r, ok := all[id]
		if !ok || r.State != "pending" {
			continue
		}
		at, _ := r.Data.(float64)
		gone := now.Sub(time.UnixMilli(int64(at)))
		switch {
		case gone > 30*time.Minute:
			r.State, r.Detail = "fail", "KindleOS didn't come back within 30 minutes"
		case id == "restart":
			if up := k.Dev.Status().Uptime; up > 0 && time.Duration(up)*time.Second < gone+time.Minute {
				r.State, r.Detail = "pass", fmt.Sprintf("restarted and back after %s", gone.Round(time.Second))
			} else {
				r.State, r.Detail = "fail", "KindleOS came back, but the Kindle hadn't restarted"
			}
		default:
			if gone < 2*time.Second {
				continue // the shell reloading right away, not a return
			}
			r.State, r.Detail = "pass", fmt.Sprintf("back after %s", gone.Round(time.Second))
		}
		all[id] = r
		changed = true
	}
	if changed {
		b, _ := json.Marshal(all)
		_ = writeFileAtomic(k.deviceResultsPath(), b, 0o644)
	}
}

// ---------------------------------------------------------------- checks

func (k *Kernel) kindle() (*KindleDevice, error) {
	kd, ok := k.Dev.(*KindleDevice)
	if !ok {
		return nil, errors.New("not running on a Kindle")
	}
	return kd, nil
}

func devStatus(k *Kernel, _ map[string]any) (string, error) {
	s := k.Dev.Status()
	switch {
	case s.Battery <= 0 || s.Battery > 100:
		return "", fmt.Errorf("battery level %d%%", s.Battery)
	case s.Model == "" || s.Firmware == "":
		return "", fmt.Errorf("model %q, firmware %q", s.Model, s.Firmware)
	case s.TotalMB <= 0:
		return "", errors.New("the storage size is unknown")
	case s.Uptime <= 0:
		return "", errors.New("the uptime is unknown")
	}
	chg := ""
	if s.Charging {
		chg = ", charging"
	}
	return fmt.Sprintf("%s, firmware %s, battery %d%%%s, %d of %d MB free", s.Model, s.Firmware, s.Battery, chg, s.FreeMB, s.TotalMB), nil
}

func devFBInk(k *Kernel, _ map[string]any) (string, error) {
	kd, err := k.kindle()
	if err != nil {
		return "", err
	}
	if kd.fbink == "" {
		return "", errors.New("FBInk isn't installed: copy it to kindleos/bin/fbink")
	}
	out, err := run(kd.fbink, "-e")
	if err != nil {
		return "", fmt.Errorf("fbink -e: %v", err)
	}
	if !strings.Contains(out, "viewWidth=") {
		return "", fmt.Errorf("fbink didn't report the screen: %.120s", out)
	}
	k.Lock.detectScreen()
	return fmt.Sprintf("%s, screen %d×%d", kd.fbink, k.Lock.w, k.Lock.h), nil
}

// testCard is a white page with a black square and a frame: easy to tell on
// sight that FBInk drew it.
func testCard(w, h int) image.Image {
	img := image.NewGray(image.Rect(0, 0, w, h))
	for i := range img.Pix {
		img.Pix[i] = 255
	}
	s := w / 3
	for y := h/2 - s/2; y < h/2+s/2; y++ {
		for x := w/2 - s/2; x < w/2+s/2; x++ {
			img.SetGray(x, y, color.Gray{Y: 0})
		}
	}
	for x := 0; x < w; x++ {
		for t := 0; t < 12; t++ {
			img.SetGray(x, t, color.Gray{})
			img.SetGray(x, h-1-t, color.Gray{})
		}
	}
	for y := 0; y < h; y++ {
		for t := 0; t < 12; t++ {
			img.SetGray(t, y, color.Gray{})
			img.SetGray(w-1-t, y, color.Gray{})
		}
	}
	return img
}

func devDraw(k *Kernel, _ map[string]any) (string, error) {
	kd, err := k.kindle()
	if err != nil {
		return "", err
	}
	if kd.fbink == "" {
		return "", errors.New("FBInk not found")
	}
	k.Lock.detectScreen()
	// a card in the middle, two thirds wide and half high, drawn without
	// clearing the screen: the Kindle's own status bar above KindleOS is
	// never touched (a full-screen card stayed there, 2026-12-17), and the
	// shell repaints all of its own area afterwards
	cw, ch := k.Lock.w*2/3, k.Lock.h/2
	p := filepath.Join(os.TempDir(), "kindleos-selftest-card.png")
	var buf bytes.Buffer
	if err := png.Encode(&buf, testCard(cw, ch)); err != nil {
		return "", err
	}
	if err := os.WriteFile(p, buf.Bytes(), 0o644); err != nil {
		return "", err
	}
	defer os.Remove(p)
	if _, err := run(kd.fbink, "-q", "-g", fmt.Sprintf("file=%s,x=%d,y=%d", p, (k.Lock.w-cw)/2, (k.Lock.h-ch)/2)); err != nil {
		return "", err
	}
	time.Sleep(1500 * time.Millisecond)
	// the card is in the framebuffer behind WebKit's back: have the shell
	// repaint the whole page, or its black stays where nothing redraws
	k.Events.Publish("screen", "repaint")
	return fmt.Sprintf("drew a %d×%d test card in the middle of the %d×%d screen", cw, ch, k.Lock.w, k.Lock.h), nil
}

func devRefresh(k *Kernel, _ map[string]any) (string, error) {
	for _, m := range []RefreshMode{"ui", "fast", "full"} {
		if err := k.Dev.Refresh(m, 0, 0, 0, 0); err != nil {
			return "", fmt.Errorf("%s refresh: %v", m, err)
		}
	}
	if err := k.Dev.Refresh("ui", 10, 10, 200, 100); err != nil {
		return "", fmt.Errorf("a partial region: %v", err)
	}
	return "full, partial, fast and a region", nil
}

func devFrontlight(k *Kernel, _ map[string]any) (string, error) {
	before := k.Dev.Status().Frontlight
	to := before - 1
	if before == 0 {
		to = 1
	}
	if err := k.Dev.SetFrontlight(to); err != nil {
		return "", err
	}
	time.Sleep(400 * time.Millisecond)
	got := k.Dev.Status().Frontlight
	if err := k.Dev.SetFrontlight(before); err != nil {
		return "", fmt.Errorf("couldn't put the light back to %d: %v", before, err)
	}
	time.Sleep(400 * time.Millisecond)
	if got != to {
		return "", fmt.Errorf("asked for %d, the Kindle reports %d", to, got)
	}
	if back := k.Dev.Status().Frontlight; back != before {
		return "", fmt.Errorf("the light is at %d, it was %d", back, before)
	}
	return fmt.Sprintf("%d → %d → %d", before, to, before), nil
}

func devWarmth(k *Kernel, _ map[string]any) (string, error) {
	s := k.Dev.Status()
	if !s.HasWarmth {
		return "", errSkip("this Kindle has no warm light")
	}
	before := s.Warmth
	to := before + 1
	if before >= 24 {
		to = before - 1
	}
	if err := k.Dev.SetWarmth(to); err != nil {
		return "", err
	}
	time.Sleep(400 * time.Millisecond)
	got := k.Dev.Status().Warmth
	if err := k.Dev.SetWarmth(before); err != nil {
		return "", err
	}
	if got != to {
		return "", fmt.Errorf("asked for %d, the Kindle reports %d", to, got)
	}
	return fmt.Sprintf("%d → %d → %d", before, to, before), nil
}

func devPreventSleep(k *Kernel, _ map[string]any) (string, error) {
	if err := k.Dev.PreventSleep(true); err != nil {
		return "", err
	}
	if err := k.Dev.PreventSleep(false); err != nil {
		return "", err
	}
	return "held off, then allowed", nil
}

func devRTC(k *Kernel, _ map[string]any) (string, error) {
	// a far alarm: harmless if the Kindle sleeps, and the power check below
	// tests a real wake-up
	if err := k.Dev.WakeIn(3600); err != nil {
		return "", err
	}
	if pw, ok := k.Dev.(interface{ PendingWake() time.Time }); ok && !pw.PendingWake().IsZero() {
		// FW 5.17: powerd takes a wake-up only on the way to sleep
		return "powerd took the request; it is set as the Kindle goes to sleep (the lock check proves a real wake-up)", nil
	}
	if v := lipcGet("com.lab126.powerd", "rtcWakeup"); v != "" {
		return "the alarm took (powerd reports " + v + ")", nil
	}
	return "the alarm took", nil
}

func devFbgrab(k *Kernel, _ map[string]any) (string, error) {
	p := filepath.Join(os.TempDir(), "kindleos-selftest-shot.png")
	defer os.Remove(p)
	if err := k.grabScreen(p); err != nil {
		return "", err
	}
	f, err := os.Open(p)
	if err != nil {
		return "", err
	}
	defer f.Close()
	cfg, err := png.DecodeConfig(f)
	if err != nil {
		return "", fmt.Errorf("the screenshot isn't a PNG: %v", err)
	}
	if cfg.Width < 300 || cfg.Height < 300 {
		return "", fmt.Errorf("the screenshot is only %d×%d", cfg.Width, cfg.Height)
	}
	return fmt.Sprintf("%d×%d PNG", cfg.Width, cfg.Height), nil
}

func devCCDB(k *Kernel, _ map[string]any) (string, error) {
	if _, err := os.Stat(ccDB()); err != nil {
		return "", fmt.Errorf("%s isn't there", ccDB())
	}
	books, err := kindleBooks(k.userRoot())
	if err != nil {
		return "", err
	}
	return fmt.Sprintf("%d books with reading progress", len(books)), nil
}

func devKOReader(k *Kernel, _ map[string]any) (string, error) {
	books := koreaderBooks(k.userRoot())
	if len(books) == 0 {
		return "", errSkip("no KOReader books on this Kindle (nothing to read; the reader itself is checked in the sandbox)")
	}
	return fmt.Sprintf("%d books", len(books)), nil
}

func devClippings(k *Kernel, _ map[string]any) (string, error) {
	p := k.Highlights.path()
	b, err := os.ReadFile(p)
	if err != nil {
		return "", errSkip("no My Clippings.txt yet: highlight something in a book first")
	}
	clips := parseClippings(b, k.Location())
	if len(clips) == 0 && len(bytes.TrimSpace(b)) > 0 {
		return "", errors.New("My Clippings.txt has text but no highlight could be read")
	}
	return fmt.Sprintf("%d highlights and notes", len(clips)), nil
}

func devToken(k *Kernel, _ map[string]any) (string, error) {
	want := "window.KOS_TOKEN=\"" + k.Token + "\";\n"
	found := []string{}
	for _, dir := range []string{k.ui(), "/var/local/mesquite/kindleos"} {
		b, err := os.ReadFile(filepath.Join(dir, "token.js"))
		if err != nil {
			continue
		}
		if string(b) != want {
			return "", fmt.Errorf("%s/token.js is out of date", dir)
		}
		found = append(found, dir)
	}
	if len(found) == 0 {
		return "", errors.New("no token.js: the shell can't talk to the kernel")
	}
	return strings.Join(found, ", "), nil
}

func devBackupsDir(k *Kernel, _ map[string]any) (string, error) {
	dir := filepath.Join(k.Root, "backups")
	if err := os.MkdirAll(dir, 0o755); err != nil {
		return "", err
	}
	p := filepath.Join(dir, ".selftest-probe")
	if err := os.WriteFile(p, []byte("probe"), 0o644); err != nil {
		return "", err
	}
	if err := os.Remove(p); err != nil {
		return "", err
	}
	return fmt.Sprintf("%s (%d backups)", dir, len(k.listBackups())), nil
}

func devDisk(k *Kernel, _ map[string]any) (string, error) {
	s := k.Dev.Status()
	if s.FreeMB < 50 {
		return "", fmt.Errorf("only %d MB free: backups and downloads may fail", s.FreeMB)
	}
	return fmt.Sprintf("%d MB free", s.FreeMB), nil
}

func devAppMgr(k *Kernel, _ map[string]any) (string, error) {
	if _, err := k.kindle(); err != nil {
		return "", err
	}
	a := lipcGetStr("com.lab126.appmgrd", "activeApp")
	if a == "" {
		return "", errors.New("the app manager didn't say which app is open")
	}
	return "open now: " + a, nil
}

func devFirewall(k *Kernel, _ map[string]any) (string, error) {
	if _, err := exec.LookPath("iptables"); err != nil {
		return "", errors.New("iptables isn't on this Kindle: phones can't reach Receive")
	}
	rule := []string{"INPUT", "-i", "wlan0", "-p", "tcp", "--dport", strconv.Itoa(dropPort), "-j", "ACCEPT"}
	has := func() bool { return exec.Command("iptables", append([]string{"-C"}, rule...)...).Run() == nil }
	if k.Drop.State().On {
		if !has() {
			return "", errors.New("Receive is open but its port isn't")
		}
		return "Receive is open and its port is open", nil
	}
	k.Drop.firewall(true)
	opened := has()
	k.Drop.firewall(false)
	closed := !has()
	if !opened {
		return "", errors.New("the port didn't open")
	}
	if !closed {
		return "", errors.New("the port didn't close again")
	}
	return "opened and closed port " + strconv.Itoa(dropPort), nil
}

func devListen(k *Kernel, _ map[string]any) (string, error) {
	if !k.Dev.Status().Online {
		return "", errSkip("not on Wi‑Fi")
	}
	ip, err := k.Drop.defaultAddr()
	if err != nil {
		return "", err
	}
	host, _, _ := net.SplitHostPort(ip)
	if host == "" {
		host = ip
	}
	ln, err := net.Listen("tcp", net.JoinHostPort(host, "0"))
	if err != nil {
		return "", fmt.Errorf("can't listen on %s: %v", host, err)
	}
	addr := ln.Addr().String()
	ln.Close()
	// Not a call to itself: on the Kindle that goes through loopback, where
	// the stock firewall drops it (found on the device, 2026-12-17), so it
	// proved nothing about a phone. A phone needs the firewall check too.
	return "can listen on the Wi‑Fi address " + addr + " (a phone also needs the firewall check)", nil
}

func online(k *Kernel) error {
	if !k.Dev.Status().Online {
		return errSkip("not on Wi‑Fi")
	}
	return nil
}

func devTLS(k *Kernel, _ map[string]any) (string, error) {
	if err := online(k); err != nil {
		return "", err
	}
	c := &http.Client{Timeout: 20 * time.Second, Transport: safeTransport(false)}
	for _, u := range []string{"https://api.github.com/zen", "https://api.open-meteo.com/v1/forecast?latitude=0&longitude=0&current=temperature_2m"} {
		resp, err := c.Get(u)
		if err != nil {
			return "", fmt.Errorf("%s: %v", strings.SplitN(u, "/", 4)[2], err)
		}
		resp.Body.Close()
	}
	return "GitHub and Open-Meteo over TLS", nil
}

func devWeatherLive(k *Kernel, _ map[string]any) (string, error) {
	if err := online(k); err != nil {
		return "", err
	}
	places, err := k.Weather.Geocode("Lisbon")
	if err != nil {
		return "", err
	}
	if len(places) == 0 {
		return "", errors.New("the city search found nothing for Lisbon")
	}
	return fmt.Sprintf("the city search found %d places", len(places)), nil
}

func devStoreLive(k *Kernel, _ map[string]any) (string, error) {
	if err := online(k); err != nil {
		return "", err
	}
	urls := k.Store.registryURLs()
	if len(urls) == 0 {
		return "", errors.New("no Store address is set")
	}
	b, err := k.Store.get(urls[0], 4<<20)
	if err != nil {
		return "", fmt.Errorf("%s: %v", urls[0], err)
	}
	var reg Registry
	if err := json.Unmarshal(b, &reg); err != nil {
		return "", fmt.Errorf("the catalog isn't valid: %v", err)
	}
	return fmt.Sprintf("%d apps in %s", len(reg.Apps), reg.Name), nil
}

func devGeminiLive(k *Kernel, _ map[string]any) (string, error) {
	if key, _ := k.Secrets.Get("gemini").(string); key == "" {
		return "", errSkip("no Gemini key is set")
	}
	if err := online(k); err != nil {
		return "", err
	}
	models, err := k.AI.geminiModels()
	if err != nil {
		return "", err
	}
	return fmt.Sprintf("the key works: %d models", len(models)), nil
}

func devClaudeLive(k *Kernel, _ map[string]any) (string, error) {
	tok, _ := k.Secrets.Get(bridgeSecret).(string)
	base := k.bridgeURL()
	if tok == "" || base == "" {
		return "", errSkip("this Kindle isn't paired with kosbridge")
	}
	req, _ := http.NewRequest("GET", base+"/state", nil)
	req.Header.Set("X-Bridge-Token", tok)
	resp, err := (&http.Client{Timeout: 10 * time.Second}).Do(req)
	if err != nil {
		return "", errors.New("the bridge is offline: is the computer awake and kosbridge running?")
	}
	defer resp.Body.Close()
	if resp.StatusCode != 200 {
		return "", fmt.Errorf("the bridge answered %d", resp.StatusCode)
	}
	var st struct {
		Host string `json:"host"`
	}
	_ = json.NewDecoder(io.LimitReader(resp.Body, 1<<20)).Decode(&st)
	return "connected to " + st.Host + " at " + base, nil
}

func devPushLive(k *Kernel, _ map[string]any) (string, error) {
	c, err := k.Pusher.config()
	if err != nil {
		return "", errSkip("copying backups off the Kindle isn't set up")
	}
	if err := online(k); err != nil {
		return "", err
	}
	switch c.Target {
	case "github":
		var repo struct {
			Private bool `json:"private"`
		}
		if _, err := k.Pusher.github(c, "GET", "/repos/"+c.Repo, nil, &repo); err != nil {
			return "", err
		}
		if !repo.Private {
			return "", errors.New("the repository is public: backups only go to a private one")
		}
		return "GitHub: " + c.Repo + " (private) is reachable with your token", nil
	default:
		req, _ := http.NewRequest("PROPFIND", strings.TrimRight(c.URL, "/")+"/", nil)
		req.Header.Set("Depth", "0")
		if c.User != "" || c.Secret != "" {
			req.SetBasicAuth(c.User, c.Secret)
		}
		resp, err := k.Pusher.client.Do(req)
		if err != nil {
			return "", netErr(err)
		}
		resp.Body.Close()
		switch {
		case resp.StatusCode == 401 || resp.StatusCode == 403:
			return "", errors.New("the server refused the user or password")
		case resp.StatusCode >= 500:
			return "", fmt.Errorf("the server answered %d", resp.StatusCode)
		}
		return fmt.Sprintf("WebDAV answered %d", resp.StatusCode), nil
	}
}

func devWifi(k *Kernel, _ map[string]any) (string, error) {
	was := k.Dev.Status()
	wait := func(cond func(Status) bool, limit time.Duration) bool {
		for end := time.Now().Add(limit); time.Now().Before(end); time.Sleep(time.Second) {
			if cond(k.Dev.Status()) {
				return true
			}
		}
		return false
	}
	if !was.WifiOn {
		if err := k.Dev.SetWifi(true); err != nil {
			return "", err
		}
		ok := wait(func(s Status) bool { return s.WifiOn }, 15*time.Second)
		_ = k.Dev.SetWifi(false)
		if !ok {
			return "", errors.New("Wi‑Fi didn't turn on")
		}
		return "turned on and off again (it was off)", nil
	}
	if err := k.Dev.SetWifi(false); err != nil {
		return "", err
	}
	off := wait(func(s Status) bool { return !s.WifiOn }, 15*time.Second)
	if err := k.Dev.SetWifi(true); err != nil {
		return "", fmt.Errorf("couldn't turn Wi‑Fi back on: %v", err)
	}
	if !off {
		return "", errors.New("Wi‑Fi didn't turn off")
	}
	if !wait(func(s Status) bool { return s.WifiOn }, 15*time.Second) {
		return "", errors.New("Wi‑Fi didn't turn back on")
	}
	if was.Online && !wait(func(s Status) bool { return s.Online }, 60*time.Second) {
		return "", errors.New("Wi‑Fi is on but didn't reconnect within a minute")
	}
	return "off, on, and connected again", nil
}

// devPower locks the Kindle through the API; the person waits for the clock
// to move and unlocks. Called twice: {"step":"start"} locks, then
// {"step":"check","since":ms} reads what happened.
func devPower(k *Kernel, args map[string]any) (string, error) {
	if _, err := k.kindle(); err != nil {
		return "", err
	}
	if step, _ := args["step"].(string); step == "start" {
		if !k.Settings.Bool("lockscreen.enabled", true) || !k.Settings.Bool("lockscreen.liveClock", true) {
			return "", errSkip("turn on the KindleOS lock screen and its live clock first (Settings › Lock screen)")
		}
		if err := k.Dev.Lock(); err != nil {
			return "", err
		}
		return "", errPending("locked")
	}
	since, _ := args["since"].(float64)
	trail := k.Lock.Trail(int64(since))
	seen := map[string]int{}
	var drawErr string
	for _, t := range trail {
		seen[t.What]++
		if t.What == "draw" && t.Err != "" {
			drawErr = t.Err
		}
	}
	switch {
	case seen["lock"] == 0:
		return "", errors.New("the Kindle never reported locking")
	case drawErr != "":
		return "", fmt.Errorf("drawing the lock screen failed: %s", drawErr)
	case seen["draw"] == 0:
		return "", errors.New("the lock screen wasn't drawn")
	case seen["suspend"] == 0:
		return "", errors.New("the Kindle didn't go to sleep (wait longer before unlocking)")
	case seen["wake"] == 0:
		return "", errors.New("the wake-up alarm never woke the Kindle to move the clock")
	case seen["draw"] < 2:
		return "", errors.New("the clock wasn't redrawn after the wake-up")
	case seen["unlock"] == 0:
		return "", errors.New("the unlock wasn't reported")
	}
	return fmt.Sprintf("locked, drawn, slept, woke %d× and redrew, unlocked", seen["wake"]), nil
}

func (k *Kernel) pendingLeave(id string) error {
	k.saveDeviceResult(checkResult{ID: id, State: "pending", Detail: "waiting for KindleOS to come back", Data: float64(time.Now().UnixMilli())})
	return errPending("left")
}

func devBook(k *Kernel, _ map[string]any) (string, error) {
	kd, err := k.kindle()
	if err != nil {
		return "", err
	}
	books, _ := kindleBooks(k.userRoot())
	if len(books) == 0 {
		return "", errSkip("no book with reading progress to open")
	}
	_ = kd
	p := filepath.Join(k.userRoot(), filepath.FromSlash(books[0].Path))
	if _, err := os.Stat(p); err != nil {
		return "", fmt.Errorf("%s isn't there", books[0].Path)
	}
	if err := k.pendingLeave("book"); err != nil {
		go func() { time.Sleep(500 * time.Millisecond); _ = openInReader(p) }()
		return "", err
	}
	return "", nil
}

func devLeave(k *Kernel, _ map[string]any) (string, error) {
	if _, err := k.kindle(); err != nil {
		return "", err
	}
	err := k.pendingLeave("leave")
	k.stickyPaused.Store(true)
	go func() {
		time.Sleep(500 * time.Millisecond)
		_, _ = run("lipc-set-prop", "com.lab126.appmgrd", "start", "app://com.lab126.booklet.home")
	}()
	return "", err
}

func devRestart(k *Kernel, _ map[string]any) (string, error) {
	if _, err := k.kindle(); err != nil {
		return "", err
	}
	err := k.pendingLeave("restart")
	go func() { time.Sleep(1500 * time.Millisecond); _ = k.Dev.Reboot() }()
	return "", err
}
