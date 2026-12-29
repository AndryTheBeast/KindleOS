package main

import (
	"encoding/binary"
	"encoding/json"
	"fmt"
	"io"
	"net"
	"net/http"
	"os"
	"os/exec"
	"path/filepath"
	"runtime"
	"strconv"
	"strings"
	"time"
)

const launchLabel = "com.andrythebeast.kosbridge"

// ---------------------------------------------------------------- talking to the running bridge

func localURL(cfg *Config, path string) string {
	return fmt.Sprintf("http://127.0.0.1:%d%s", cfg.Port, path)
}

// serverInfo returns GET / of the bridge on this computer, or nil if none answers.
func serverInfo(cfg *Config) map[string]any {
	c := &http.Client{Timeout: 2 * time.Second}
	resp, err := c.Get(localURL(cfg, "/"))
	if err != nil {
		return nil
	}
	defer resp.Body.Close()
	var m map[string]any
	if json.NewDecoder(resp.Body).Decode(&m) != nil || m["name"] == nil {
		return nil
	}
	return m
}

// stopServer asks a running bridge to quit and waits until it has.
func stopServer(cfg *Config) bool {
	if serverInfo(cfg) == nil {
		return false
	}
	req, _ := http.NewRequest("POST", localURL(cfg, "/admin/shutdown"), nil)
	req.Header.Set("X-Bridge-Token", cfg.Token)
	c := &http.Client{Timeout: 3 * time.Second}
	if resp, err := c.Do(req); err == nil {
		io.Copy(io.Discard, resp.Body)
		resp.Body.Close()
	}
	for i := 0; i < 50; i++ {
		time.Sleep(100 * time.Millisecond)
		if serverInfo(cfg) == nil {
			time.Sleep(300 * time.Millisecond) // let the process exit and release its exe
			return true
		}
	}
	return true
}

func waitForServer(cfg *Config, d time.Duration) bool {
	for end := time.Now().Add(d); time.Now().Before(end); time.Sleep(200 * time.Millisecond) {
		if serverInfo(cfg) != nil {
			return true
		}
	}
	return false
}

// startDetached runs `exe run` in the background, without a window.
func startDetached(exe string) error {
	cmd := exec.Command(exe, "run")
	detach(cmd)
	cmd.Env = os.Environ()
	if err := cmd.Start(); err != nil {
		return err
	}
	return cmd.Process.Release()
}

// ---------------------------------------------------------------- addresses

// lanAddresses lists this computer's non-loopback IPv4 addresses, Tailscale (100.64/10) last.
func lanAddresses() []string {
	var ts, lan []string
	_, cgnat, _ := net.ParseCIDR("100.64.0.0/10")
	ifs, _ := net.Interfaces()
	for _, ifc := range ifs {
		if ifc.Flags&net.FlagUp == 0 || ifc.Flags&net.FlagLoopback != 0 {
			continue
		}
		addrs, _ := ifc.Addrs()
		for _, a := range addrs {
			ipn, ok := a.(*net.IPNet)
			if !ok {
				continue
			}
			ip := ipn.IP.To4()
			if ip == nil || ip.IsLoopback() || ip.IsLinkLocalUnicast() {
				continue
			}
			if cgnat.Contains(ip) {
				ts = append(ts, ip.String())
			} else {
				lan = append(lan, ip.String())
			}
		}
	}
	// The one this computer reaches the network by comes first: others may be
	// those of virtual machines. (A "connected" UDP socket sends nothing.)
	if c, err := net.Dial("udp4", "192.0.2.1:9"); err == nil {
		me := c.LocalAddr().(*net.UDPAddr).IP.String()
		c.Close()
		for i, a := range lan {
			if a == me {
				copy(lan[1:i+1], lan[:i])
				lan[0] = me
			}
		}
	}
	return append(lan, ts...)
}

func printAddresses(cfg *Config) {
	addrs := lanAddresses()
	if len(addrs) == 0 {
		fmt.Println("  (no network address found: connect this computer to the Kindle's Wi-Fi)")
	}
	_, cgnat, _ := net.ParseCIDR("100.64.0.0/10")
	for _, a := range addrs {
		note := ""
		if cgnat.Contains(net.ParseIP(a)) {
			note = "   (Tailscale)"
		}
		fmt.Printf("  Address:  %s:%d%s\n", a, cfg.Port, note)
	}
}

// ---------------------------------------------------------------- autostart

const niceName = "KindleOS bridge"

func startMenu(rest ...string) string {
	return filepath.Join(append([]string{os.Getenv("APPDATA"), "Microsoft", "Windows", "Start Menu", "Programs"}, rest...)...)
}

// startupVBS is how earlier versions started with Windows.
func startupVBS() string { return startMenu("Startup", niceName+".vbs") }

// menuPath is where this system lists its programs ("": there the program
// itself is in the list, or there is no list).
func menuPath() string {
	switch {
	case trialDir != "" && runtime.GOOS == "windows":
		return filepath.Join(trialDir, niceName+".lnk")
	case trialDir != "":
		return filepath.Join(trialDir, "kosbridge.desktop")
	case runtime.GOOS == "windows":
		return startMenu(niceName + ".lnk")
	case runtime.GOOS == "darwin":
		return ""
	}
	base := os.Getenv("XDG_DATA_HOME")
	if base == "" {
		base = filepath.Join(homeDir(), ".local", "share")
	}
	return filepath.Join(base, "applications", "kosbridge.desktop")
}

// installMenu puts the window among this computer's programs, so that it can be
// opened again when the download is long gone.
func installMenu(exe string) error {
	p := menuPath()
	if p == "" {
		return nil
	}
	if err := os.MkdirAll(filepath.Dir(p), 0o755); err != nil {
		return err
	}
	if runtime.GOOS == "windows" {
		return makeLink(p, exe, "", "KindleOS on this computer")
	}
	icon := filepath.Join(installDir(), "kosbridge.png")
	if b, err := windowFiles.ReadFile("window/icon.png"); err == nil {
		_ = os.WriteFile(icon, b, 0o644)
	}
	return os.WriteFile(p, []byte("[Desktop Entry]\nType=Application\nName="+niceName+"\nComment=KindleOS on this computer\nExec="+strconv.Quote(exe)+"\nIcon="+icon+"\nCategories=Utility;\n"), 0o644)
}

func launchAgentPlist() string {
	return filepath.Join(homeDir(), "Library", "LaunchAgents", launchLabel+".plist")
}

func systemdUnit() string {
	base := os.Getenv("XDG_CONFIG_HOME")
	if base == "" {
		base = filepath.Join(homeDir(), ".config")
	}
	return filepath.Join(base, "systemd", "user", "kosbridge.service")
}

func autostartPath() string {
	if trialDir != "" {
		return filepath.Join(trialDir, "starts-with-the-computer.lnk")
	}
	switch runtime.GOOS {
	case "windows":
		return startMenu("Startup", niceName+".lnk")
	case "darwin":
		return launchAgentPlist()
	default:
		return systemdUnit()
	}
}

var xmlEscape = strings.NewReplacer("&", "&amp;", "<", "&lt;", ">", "&gt;", `"`, "&quot;", "'", "&apos;").Replace

// installAutostart makes the bridge start at login and starts it now. It reports whether the
// service manager started it (otherwise the caller starts it itself).
func installAutostart(exe string, note func(string)) (started bool, err error) {
	if trialDir != "" && runtime.GOOS != "windows" {
		return false, os.WriteFile(autostartPath(), []byte(exe+" run\n"), 0o644)
	}
	switch runtime.GOOS {
	case "windows":
		// (a shortcut in the Startup folder needs no administrator)
		if err := os.MkdirAll(filepath.Dir(autostartPath()), 0o755); err != nil {
			return false, err
		}
		_ = os.Remove(startupVBS())
		return false, makeLink(autostartPath(), exe, "run", "Lets your Kindle reach this computer")
	case "darwin":
		plist := `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key><string>` + launchLabel + `</string>
  <key>ProgramArguments</key><array><string>` + xmlEscape(exe) + `</string><string>run</string></array>
  <key>RunAtLoad</key><true/>
  <key>KeepAlive</key><dict><key>SuccessfulExit</key><false/></dict>
  <key>EnvironmentVariables</key><dict><key>PATH</key><string>` + xmlEscape(os.Getenv("PATH")) + `</string></dict>
  <key>StandardOutPath</key><string>/dev/null</string>
  <key>StandardErrorPath</key><string>` + xmlEscape(filepath.Join(dataDir(), "launchd.err")) + `</string>
</dict>
</plist>
`
		if err := os.MkdirAll(filepath.Dir(launchAgentPlist()), 0o755); err != nil {
			return false, err
		}
		_ = exec.Command("launchctl", "unload", launchAgentPlist()).Run()
		if err := os.WriteFile(launchAgentPlist(), []byte(plist), 0o644); err != nil {
			return false, err
		}
		if out, err := exec.Command("launchctl", "load", "-w", launchAgentPlist()).CombinedOutput(); err != nil {
			note(fmt.Sprintf("launchctl load: %v %s", err, strings.TrimSpace(string(out))))
			return false, nil
		}
		return true, nil
	default:
		unit := "[Unit]\nDescription=KindleOS Claude bridge\nAfter=network-online.target\n\n" +
			"[Service]\nExecStart=" + strconv.Quote(exe) + " run\nRestart=on-failure\nRestartSec=5\n" +
			"Environment=" + strconv.Quote("PATH="+os.Getenv("PATH")) + "\n\n" +
			"[Install]\nWantedBy=default.target\n"
		if err := os.MkdirAll(filepath.Dir(systemdUnit()), 0o755); err != nil {
			return false, err
		}
		if err := os.WriteFile(systemdUnit(), []byte(unit), 0o644); err != nil {
			return false, err
		}
		_ = exec.Command("systemctl", "--user", "daemon-reload").Run()
		if out, err := exec.Command("systemctl", "--user", "enable", "--now", "kosbridge.service").CombinedOutput(); err != nil {
			note(fmt.Sprintf("systemctl --user enable: %v %s", err, strings.TrimSpace(string(out))))
			note("Without systemd, start it at login yourself: " + exe + " run")
			return false, nil
		}
		return true, nil
	}
}

func removeAutostart() (removed bool) {
	if trialDir != "" {
		return os.Remove(autostartPath()) == nil
	}
	switch runtime.GOOS {
	case "darwin":
		_ = exec.Command("launchctl", "unload", "-w", launchAgentPlist()).Run()
	case "windows":
		removed = os.Remove(startupVBS()) == nil
	default:
		_ = exec.Command("systemctl", "--user", "disable", "--now", "kosbridge.service").Run()
	}
	removed = os.Remove(autostartPath()) == nil || removed
	if runtime.GOOS == "linux" {
		_ = exec.Command("systemctl", "--user", "daemon-reload").Run()
	}
	return removed
}

// ---------------------------------------------------------------- copying ourselves

func copySelf() (string, error) {
	self, err := os.Executable()
	if err != nil {
		return "", err
	}
	if r, err := filepath.EvalSymlinks(self); err == nil {
		self = r
	}
	dst := installedExe()
	if samePath(self, dst) {
		return dst, nil
	}
	if err := os.MkdirAll(installDir(), 0o755); err != nil {
		return "", err
	}
	b, err := os.ReadFile(self)
	if err != nil {
		return "", err
	}
	noConsole(b)
	tmp := dst + ".new"
	if err := os.WriteFile(tmp, b, 0o755); err != nil {
		return "", err
	}
	_ = os.Remove(dst + ".old")
	err = os.Rename(tmp, dst)
	if err != nil { // Windows: a window of the old one is open. It may be moved, not replaced.
		if os.Rename(dst, dst+".old") == nil {
			if err = os.Rename(tmp, dst); err != nil {
				_ = os.Rename(dst+".old", dst)
			}
		}
	}
	if err != nil {
		os.Remove(tmp)
		return "", fmt.Errorf("replacing %s: %w (is an old bridge still running? stop it in Task Manager)", dst, err)
	}
	return dst, nil
}

// noConsole marks a Windows program as one with a window: started by Windows
// itself it then opens no black box. (Releases are built so already.)
func noConsole(b []byte) {
	if len(b) < 0x40 || string(b[:2]) != "MZ" {
		return
	}
	at := int(binary.LittleEndian.Uint32(b[0x3C:])) // "PE", 20 bytes of file header, the optional header
	if at < 0 || at+24+70 > len(b) || string(b[at:at+4]) != "PE\x00\x00" {
		return
	}
	if kind := b[at+24+68:]; binary.LittleEndian.Uint16(kind) == 3 {
		binary.LittleEndian.PutUint16(kind, 2)
	}
}

// deleteSelf: Windows doesn't delete a program that runs. It is moved out of
// the way, and deleted when this one has ended.
func deleteSelf() func() {
	self, err := os.Executable()
	if runtime.GOOS != "windows" || err != nil || !samePath(self, installedExe()) {
		return func() {}
	}
	gone := filepath.Join(os.TempDir(), fmt.Sprintf("kosbridge-removed-%d.exe", os.Getpid()))
	if os.Rename(self, gone) != nil {
		return func() {}
	}
	return func() {
		cmd := exec.Command("cmd.exe")
		hideChild(cmd, `cmd.exe /d /s /c "ping -n 3 127.0.0.1 >nul & del "`+gone+`""`)
		_ = cmd.Start()
	}
}

// atEnd is called when the program ends.
var atEnd = func() {}

// ---------------------------------------------------------------- commands

// setup is what is put in place: by `kosbridge install`, or by the window.
type setup struct {
	Autostart, Start, Claude bool
}

// setUp puts the program in its place, tells Claude Code about it, makes it
// start with the computer and starts it. say gets each step as it is done.
func setUp(o setup, say func(what, how string)) (*Config, error) {
	cfg, err := loadConfig(true)
	if err != nil {
		return nil, err
	}
	say("Data folder", dataDir())
	if stopServer(cfg) {
		say("", "Stopped the running bridge.")
	}
	exe, err := copySelf()
	if err != nil {
		return nil, err
	}
	say("Program", exe)
	if err := installMenu(exe); err != nil {
		say("", err.Error())
	}
	if cfg.ClaudeOff == o.Claude {
		cfg.ClaudeOff = !o.Claude
		if err := cfg.save(); err != nil {
			return nil, err
		}
	}
	settings := claudeSettingsPath()
	hooks := cfg
	if !o.Claude {
		hooks = nil // takes them away, if they were there
	}
	if _, err := editHooks(settings, hooks); err != nil {
		return nil, err
	}
	if o.Claude {
		say("Hooks", "added to "+settings)
		if exists(settings + ".kindleos-backup") {
			say("", "(your original is in "+settings+".kindleos-backup)")
		}
	}
	started := false
	if !o.Autostart {
		removeAutostart()
		say("Autostart", "off")
	} else {
		if started, err = installAutostart(exe, func(s string) { say("", s) }); err != nil {
			return nil, fmt.Errorf("setting up autostart: %w", err)
		}
		say("Autostart", autostartPath())
	}
	if o.Start {
		if !started {
			if err := startDetached(exe); err != nil {
				return nil, fmt.Errorf("starting the bridge: %w", err)
			}
		}
		if !waitForServer(cfg, 8*time.Second) {
			return cfg, fmt.Errorf("the bridge doesn't answer on port %d: another program may be using it. What happened is in %s", cfg.Port, logPath())
		}
		say("Bridge", fmt.Sprintf("running on port %d", cfg.Port))
	}
	return cfg, nil
}

// tearDown takes everything away again; with purge the data too.
func tearDown(purge bool, say func(string)) error {
	cfg, err := loadConfig(false)
	if err != nil {
		cfg = defaultConfig() // no config: still remove hooks and autostart
	}
	if stopServer(cfg) {
		say("Stopped the bridge.")
	}
	n, err := editHooks(claudeSettingsPath(), nil)
	if err != nil {
		return err
	}
	say(fmt.Sprintf("Removed %d hook(s) from %s", n, claudeSettingsPath()))
	if removeAutostart() {
		say("Removed autostart: " + autostartPath())
	}
	if p := menuPath(); p != "" {
		_ = os.Remove(p)
	}
	if !purge {
		say("Kept " + dataDir() + " (chat, token). `kosbridge uninstall --purge` deletes it.")
		return nil
	}
	atEnd = deleteSelf()
	for _, d := range []string{installDir(), dataDir()} {
		if err := os.RemoveAll(d); err != nil {
			say(fmt.Sprintf("Could not delete all of %s: %v", d, err))
		} else {
			say("Deleted " + d)
		}
	}
	return nil
}

func cmdInstall(noAutostart, noStart bool) error {
	cfg, err := setUp(setup{Autostart: !noAutostart, Start: !noStart, Claude: true}, func(what, how string) {
		if what != "" {
			what += ":"
		}
		fmt.Printf("%-13s %s\n", what, how)
	})
	if err != nil {
		return err
	}
	if bin, err := findClaude(cfg.Claude); err != nil {
		fmt.Println("\nWarning: " + err.Error())
	} else {
		fmt.Println("Claude Code:  " + bin)
	}

	code, exp, err := newPairCode()
	if err != nil {
		return err
	}
	fmt.Println("\nOn the Kindle, open Settings › Your computer: it finds this computer by itself. Type the code there.")
	fmt.Printf("  Code:     %s   (valid until %s; `kosbridge pair` makes a new one)\n", code, exp.Format("15:04"))
	printAddresses(cfg)
	fmt.Println("\nClaude Code sessions started from now on report to the bridge (restart running ones).")
	if runtime.GOOS == "windows" {
		fmt.Println("If Windows Firewall asks, allow kosbridge on private networks.")
	}
	return nil
}

func cmdUninstall(purge bool) error {
	return tearDown(purge, func(s string) { fmt.Println(s) })
}

func cmdPair() error {
	cfg, err := loadConfig(false)
	if err != nil {
		return err
	}
	code, exp, err := newPairCode()
	if err != nil {
		return err
	}
	fmt.Println("On the Kindle, open Settings › Your computer: it finds this computer by itself. Type the code there.")
	fmt.Printf("  Code:     %s   (valid until %s, once)\n", code, exp.Format("15:04"))
	printAddresses(cfg)
	if serverInfo(cfg) == nil {
		fmt.Println("\nNote: the bridge isn't running. Start it with `kosbridge run` (or log in again).")
	}
	return nil
}

func cmdStatus() error {
	fmt.Println("kosbridge " + Version + " (" + runtime.GOOS + "/" + runtime.GOARCH + ")")
	fmt.Println("Data folder:  " + dataDir())
	cfg, err := loadConfig(false)
	if err != nil {
		fmt.Println("Not installed: " + err.Error())
		return nil
	}
	if info := serverInfo(cfg); info != nil {
		fmt.Printf("Bridge:       running on port %d (version %v)\n", cfg.Port, info["version"])
	} else {
		fmt.Printf("Bridge:       not running (port %d)\n", cfg.Port)
	}
	fmt.Printf("Hooks:        %d of %d in %s\n", hooksInstalled(claudeSettingsPath()), len(hookEvents(cfg.Hold)), claudeSettingsPath())
	if exists(autostartPath()) {
		fmt.Println("Autostart:    " + autostartPath())
	} else {
		fmt.Println("Autostart:    not set up")
	}
	if bin, err := findClaude(cfg.Claude); err != nil {
		fmt.Println("Claude Code:  " + err.Error())
	} else {
		fmt.Println("Claude Code:  " + bin)
	}
	fmt.Printf("Devices:      %d paired\n", len(cfg.Devices))
	for _, d := range cfg.Devices {
		fmt.Printf("  - %s (%s)\n", d.Name, time.UnixMilli(d.Paired).Format("2006-01-02 15:04"))
	}
	if len(cfg.Projects) > 0 {
		fmt.Println("Projects:")
		for _, n := range cfg.projectNames() {
			fmt.Printf("  - %s: %s\n", n, cfg.Projects[n])
		}
	}
	printAddresses(cfg)
	return nil
}
