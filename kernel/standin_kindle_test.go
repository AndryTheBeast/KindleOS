package main

// What only a Kindle runs, run against the stand-in Kindle (standin_test.go).

import (
	"compress/gzip"
	"context"
	"errors"
	"image/png"
	"net"
	"net/http"
	"net/http/httptest"
	"net/url"
	"os"
	"path/filepath"
	"runtime"
	"strings"
	"testing"
	"time"

	"golang.org/x/net/dns/dnsmessage"
)

func TestKindleDevice(t *testing.T) {
	k, s := newStandIn(t)
	d := k.Dev.(*KindleDevice)
	st := d.Status()
	if st.Model != "Kindle 11th gen" || st.Firmware != "5.17.1.0.3" || st.Battery != 84 || st.Charging || st.Plugged ||
		st.Frontlight != 19 || st.HasWarmth || !st.WifiOn || !st.Online || st.SSID != "Harbour" || st.Uptime != 90061 {
		t.Fatalf("status: %+v", st)
	}
	s.called("lipc-get-prop com.lab126.powerd battLevel", "wpa_cli status", "currentAmberLevel")
	// a Kindle without warm light is asked for it once
	d.Status()
	if c := s.calls(); strings.Contains(c, "currentAmberLevel") {
		t.Fatal("asked for the warm light again")
	}
	s.file("/sys/class/power_supply/usb/online", "1\n")
	if !d.Status().Plugged || powerKey() == "{}" {
		t.Fatal("the cable isn't seen")
	}
	// another Kindle: warm light, no network
	d2 := NewKindleDevice(k.Root)
	s.set("com.lab126.powerd.currentAmberLevel", "7")
	s.set("com.lab126.wifid.cmState", "NA")
	if st := d2.Status(); !st.HasWarmth || st.Warmth != 7 || st.Online || st.SSID != "" {
		t.Fatalf("status: %+v", st)
	}
	for _, c := range []struct {
		do   func() error
		want string
	}{
		{func() error { return d.SetFrontlight(30) }, "lipc-set-prop -i com.lab126.powerd flIntensity 24"},
		{func() error {
			s.set("com.lab126.powerd.currentAmberLevel", "7")
			d.canKnown = false
			return d.SetWarmth(-3)
		}, "lipc-set-prop -i com.lab126.powerd currentAmberLevel 0"},
		{func() error { return d.SetWifi(false) }, "lipc-set-prop -i com.lab126.cmd wirelessEnable 0"},
		{func() error { return d.SetWifi(true) }, "lipc-set-prop -i com.lab126.cmd wirelessEnable 1"},
		{func() error { return d2.JoinWifi(1) }, "lipc-set-prop -s com.lab126.cmd ensureConnection wifi"}, // never on a network yet
		// the Wi-Fi service has to get up before it hears anybody
		{func() error { return d.JoinWifi(0) }, "lipc-set-prop -i com.lab126.powerd sendPendingResume 1\nlipc-set-prop -s com.lab126.cmd ensureConnection wifi\n"},
		{func() error { return d.JoinWifi(1) }, "sendPendingResume 1\nlipc-set-prop -s com.lab126.wifid cmConnect "},
		{func() error { return d.JoinWifi(2) }, "sendPendingResume 1\nlipc-set-prop -s com.lab126.cmd ensureConnection wifi:"},
		{d.Lock, "lipc-set-prop -i com.lab126.powerd powerButton 1"},
		{d.Wake, "lipc-set-prop -i com.lab126.powerd powerButton 1"},
		{func() error { return d.PreventSleep(true) }, "preventScreenSaver 1"},
		{func() error { return d.PreventSleep(false) }, "preventScreenSaver 0"},
		{func() error { return d.DeferSuspend(90) }, "deferSuspend 90"},
		{func() error { return d.Refresh("full", 0, 0, 0, 0) }, "fbink -q -s -f -W GC16"},
		{func() error { return d.Refresh("fast", 10, 20, 30, 40) }, "fbink -q -s top=20,left=10,width=30,height=40 -W DU"},
		{func() error { return d.Refresh("ui", 0, 0, 0, 0) }, "fbink -q -s -W GL16"},
		{func() error { return d.Refresh("clean", 0, 0, 0, 0) }, "fbink -q -s -W REAGL"},
		{func() error { return d.Refresh("clean", 0, 0, 0, 0) }, "fbink -q -s -W REAGL"},
		{func() error { return d.ShowImage("/x.png", true) }, "fbink -q -c -g file=/x.png -f"},
		{d.ExitToKindle, "stop.sh"},
		{d.Reboot, "reboot"},
	} {
		if err := c.do(); err != nil {
			t.Fatalf("%s: %v", c.want, err)
		}
		if got := s.calls(); !strings.Contains(strings.ReplaceAll(got, `\`, "/"), c.want) {
			t.Errorf("wanted %q, asked %q", c.want, got)
		}
	}
	// a panel without REAGL: the next one, and it is remembered
	d3 := NewKindleDevice(k.Root)
	s.set("fail-fbink", "REAGL\nno such waveform")
	if err := d3.Refresh("clean", 0, 0, 0, 0); err != nil {
		t.Fatal(err)
	}
	s.called("-W REAGL", "-W GL16")
	_ = d3.Refresh("clean", 0, 0, 0, 0)
	if c := s.calls(); strings.Contains(c, "REAGL") {
		t.Fatal("tried REAGL again")
	}
	s.set("fail-fbink", "")
	if err := NewKindleDevice(k.Root).Refresh("clean", 0, 0, 0, 0); err == nil {
		t.Fatal("no waveform works and nobody says so")
	}
	// no FBInk at all
	d4 := &KindleDevice{}
	s.file("/proc/eink_fb/update_display", "")
	if err := d4.Refresh("full", 0, 0, 0, 0); err != nil {
		t.Fatal(err)
	}
	if b, _ := os.ReadFile(filepath.Join(s.sys, "proc", "eink_fb", "update_display")); string(b) != "1" {
		t.Fatal("the kernel's own refresh isn't asked for")
	}
	if d4.ShowImage("x", false) == nil {
		t.Fatal("a picture without FBInk")
	}
	// lipc says why it refuses
	s.set("fail-lipc-set-prop", "flIntensity\nlipcErrAccessDenied")
	if err := d.SetFrontlight(3); err == nil || !strings.Contains(err.Error(), "lipcErrAccessDenied") {
		t.Fatalf("refused: %v", err)
	}
	// where FBInk may be: our own first
	own := filepath.Join(k.Root, "bin", "fbink")
	_ = os.MkdirAll(filepath.Dir(own), 0o755)
	_ = os.WriteFile(own, nil, 0o755)
	_ = os.WriteFile(filepath.Join(k.Root, "bin", "fbgrab"), nil, 0o755)
	if findFBInk(k.Root) != own || fbgrabPath(k.Root) != filepath.Join(k.Root, "bin", "fbgrab") {
		t.Fatal("our own programs come first")
	}
	t.Setenv("PATH", t.TempDir())
	if findFBInk(t.TempDir()) != "" || fbgrabPath(t.TempDir()) != "" || lipcGet("a", "b") != "" || lipcGetStr("a", "b") != "" || lipcGetInt("a", "b") != 0 {
		t.Fatal("something out of nothing")
	}
}

func TestKindleModels(t *testing.T) {
	for in, want := range map[string]string{"G0922D01": "Kindle 11th gen", "G0021A01": "Kindle Paperwhite 11th gen", "G001LG01": "Kindle Paperwhite Signature 11th gen",
		"G0011L99": "Kindle Oasis 10th gen", "G0023L99": "Kindle Scribe", "G000T6": "Kindle Paperwhite 10th gen", "G00ZZZ01": "Kindle", "G0022": "Kindle", "B022D": "Kindle", "B0022D01": "Kindle", "": "Kindle"} {
		if got := kindleModel(in); got != want {
			t.Errorf("%q: %q", in, got)
		}
	}
	_, s := newStandIn(t)
	s.file("/etc/prettyversion.txt", "")
	s.set("say-cat", "")
	if m, fw := readKindleVersion(); m != "Kindle" || fw != "" {
		t.Fatalf("%q %q", m, fw)
	}
}

// A code belongs to one Kindle alone.
func TestKindleCodes(t *testing.T) {
	whose := map[string]string{}
	for name, codes := range kindleCodes {
		for _, c := range strings.Fields(codes) {
			if len(c) != 3 || whose[c] != "" {
				t.Errorf("%q: %s and %q", c, name, whose[c])
			}
			whose[c] = name
		}
	}
}

// The wake-up asked for while awake waits for the way to sleep; the earlier
// of two wins.
func TestKindleWakeUps(t *testing.T) {
	k, s := newStandIn(t)
	d := k.Dev.(*KindleDevice)
	if !d.PendingWake().IsZero() || secondsUntil(time.Now().Add(-time.Hour)) != 1 || secondsUntil(time.Now().Add(time.Minute)) != 60 {
		t.Fatal("nothing asked yet")
	}
	s.set("fail-lipc-set-prop", "rtcWakeup\nlipcPropErrInvalidState")
	if err := d.WakeIn(600); err != nil {
		t.Fatal(err)
	}
	if err := d.WakeIn(3000); err != nil {
		t.Fatal(err)
	}
	if n := secondsUntil(d.PendingWake()); n < 595 || n > 600 {
		t.Fatalf("kept: in %d s", n)
	}
	s.unset("fail-lipc-set-prop")
	s.calls()
	// the events, as lipc-wait-event tells them
	s.set("events-com.lab126.powerd", "goingToScreenSaver 2\nsomething else\nreadyToSuspend 1\nresuming\nwakeupFromSuspend 7\noutOfScreenSaver 1\n")
	s.set("events-com.lab126.hal", "magSensorClosed\nmagSensorOpened\npowerButtonPressed\n")
	ctx, cancel := context.WithCancel(context.Background())
	out := make(chan string, 20)
	go d.WatchPower(ctx, out)
	seen := map[string]int{}
	for i := 0; i < 8; i++ {
		select {
		case e := <-out:
			seen[e]++
		case <-time.After(15 * time.Second):
			t.Fatalf("only %v", seen)
		}
	}
	cancel()
	for e, n := range map[string]int{"lock": 1, "suspend": 1, "wake": 2, "unlock": 1, "cover-closed": 1, "cover-opened": 1, "button": 1} {
		if seen[e] != n {
			t.Errorf("%s: %d of %d", e, seen[e], n)
		}
	}
	s.called("lipc-set-prop -i com.lab126.powerd rtcWakeup")
	if v := s.get("com.lab126.powerd.rtcWakeup"); v < "590" || v > "600" || len(v) != 3 {
		t.Fatalf("set at sleep: %q", v)
	}
	// a wake-up powerd takes at once isn't kept
	d.pending = time.Time{}
	if err := d.WakeIn(90); err != nil || !d.PendingWake().IsZero() {
		t.Fatal("kept a wake-up powerd took")
	}
	d.setPendingWake()
	// the alarm: is it locked, and light the screen
	if d.LockedNow() {
		t.Fatal("locked?")
	}
	s.calls()
	if err := d.WakeScreen(); err != nil || strings.Contains(s.calls(), "powerButton") {
		t.Fatal("the power button on a Kindle that is awake locks it")
	}
	s.set("com.lab126.powerd.state", "screenSaver")
	if !d.LockedNow() || d.WakeScreen() != nil {
		t.Fatal("not locked?")
	}
	s.called("powerButton 1")
}

// The checks of "On this Kindle" (Self-test) themselves, on a Kindle that
// answers and on one that doesn't.
func TestKindleDeviceChecks(t *testing.T) {
	k, s := newStandIn(t)
	var shot strings.Builder
	if err := png.Encode(&shot, testCard(600, 800)); err != nil {
		t.Fatal(err)
	}
	s.set("screen.png", shot.String())
	s.file("/var/local/cc.db", "")
	s.file("/mnt/us/documents/Dune.kfx", "book")
	s.set("say-sqlite3", s.sys+"/mnt/us/documents/Dune.kfx\x1fDune\x1f41.6\x1f1798000000\n/mnt/us/documents/Emma.kfx\x1fEmma\x1f3\x1f1797000000\nbroken line")
	if runtime.GOOS == "windows" {
		s.set("say-sqlite3", strings.ReplaceAll(s.get("say-sqlite3"), `\`, "/"))
	}
	_ = os.WriteFile(filepath.Join(k.ui(), "token.js"), []byte("window.KOS_TOKEN=\""+k.Token+"\";\n"), 0o644)
	check := func(id, state, word string) checkResult {
		t.Helper()
		r := k.runDeviceCheck(id, map[string]any{"step": "start"})
		if r.State != state || !strings.Contains(r.Detail, word) {
			t.Errorf("%s: %s, %q; wanted %s, %q", id, r.State, r.Detail, state, word)
		}
		return r
	}
	check("status", "fail", "storage size") // only Linux knows how big the storage is
	check("fbink", "pass", "1072×1448")
	check("draw", "pass", "test card")
	check("refresh", "pass", "partial")
	check("frontlight", "pass", "19 → 18 → 19")
	check("warmth", "skip", "no warm light")
	check("sleep-block", "pass", "held off")
	check("rtc", "pass", "powerd reports 3600")
	check("fbgrab", "pass", "600×800")
	check("ccdb", "pass", "2 books")
	check("koreader", "skip", "no KOReader books")
	check("clippings", "skip", "no My Clippings")
	check("token", "pass", "ui")
	check("backups", "pass", "backups")
	check("storage", "fail", "MB free")
	check("stock-ui", "pass", AppID)
	check("firewall", "pass", "opened and closed")
	check("wifi", "pass", "connected again")
	check("gemini-live", "skip", "no Gemini key")
	check("claude-live", "skip", "isn't paired")
	check("push-live", "skip", "isn't set up")
	check("power", "pending", "locked")
	check("no-such", "fail", "no such check")

	// the lock check reads what happened since
	since := map[string]any{"since": 0.0}
	for _, c := range []struct{ add, want string }{{"lock", "wasn't drawn"}, {"draw", "didn't go to sleep"}, {"suspend", "never woke"},
		{"wake", "wasn't redrawn"}, {"draw", "unlock wasn't"}, {"unlock", ""}} {
		k.Lock.remember(c.add, nil)
		if r := k.runDeviceCheck("power", since); !strings.Contains(r.Detail, c.want) || (r.State == "pass") != (c.want == "") {
			t.Errorf("after %s: %+v", c.add, r)
		}
	}
	if len(k.Lock.Trail(time.Now().Add(time.Hour).UnixMilli())) != 0 {
		t.Error("a trail of the future")
	}

	// leaving and coming back
	s.calls()
	// (no check opens a book in Amazon's reader any more: nothing in KindleOS does, 28 Dec 2026)
	check("book", "fail", "no such check")
	if strings.Contains(s.get("calls"), "app://com.lab126.booklet.reader") {
		t.Error("Amazon's reader was asked for")
	}
	check("leave", "pending", "left")
	s.waitFor("the Kindle's Home", func() bool { return strings.Contains(s.get("calls"), "app://com.lab126.booklet.home") })
	check("restart", "pending", "left")
	s.waitFor("the restart", func() bool { return strings.Contains(s.get("calls"), "\nreboot") })

	// a Kindle that answers nothing
	s.set("fail-lipc-set-prop", "")
	s.set("fail-lipc-get-prop", "")
	s.set("fail-fbink", "")
	s.set("fail-sqlite3", "")
	for _, id := range []string{"status", "fbink", "draw", "refresh", "frontlight", "sleep-block", "rtc", "ccdb", "stock-ui", "wifi", "power"} {
		check(id, "fail", "")
	}
	for _, id := range []string{"tls", "weather-live", "store-live", "wifi-listen"} {
		check(id, "skip", "not on Wi‑Fi")
	}
	k.Dev = NewSimDevice()
	for _, id := range []string{"fbink", "draw", "stock-ui", "leave", "restart"} {
		check(id, "fail", "not running on a Kindle")
	}
	if errPending("x").Error() != "x" || errSkip("y").Error() != "y" {
		t.Error("the states' own words")
	}
}

func TestKindleCheckWifiThatWasOff(t *testing.T) {
	k, s := newStandIn(t)
	s.set("com.lab126.cmd.wirelessEnable", "0")
	if r := k.runDeviceCheck("wifi", nil); r.State != "pass" || s.get("com.lab126.cmd.wirelessEnable") != "0" {
		t.Fatalf("%+v", r)
	}
	s.set("com.lab126.powerd.currentAmberLevel", "24")
	k.Dev = NewKindleDevice(k.Root)
	if r := k.runDeviceCheck("warmth", nil); r.State != "pass" || r.Detail != "24 → 23 → 24" {
		t.Fatalf("%+v", r)
	}
}

// The browser crashes under KindleOS: it starts again, but not for ever.
func TestKindleCrashAndHang(t *testing.T) {
	k, s := newStandIn(t)
	was := crashWait
	crashWait = time.Millisecond
	defer func() { crashWait = was }()
	log := func(at time.Time, exit string) {
		s.file("/var/log/messages", strings.Repeat("x", 70<<10)+"\n"+at.Format("060102:150405")+" appmgrd[1683]: I appmgr:SIGCHILD:exited_app="+AppID+",pid=20657,exitcode=139,abnormal_exit="+exit+":\n")
	}
	line := "processExited " + AppID
	now := time.Now()
	log(now, "1")
	s.calls()
	if r := k.crashLine("processExited com.lab126.other", nil); r != nil || s.calls() != "" {
		t.Fatal("another program's end")
	}
	var recent []time.Time
	for i := 1; i <= crashMax+1; i++ {
		k.Stock.Back()
		recent = k.crashLine(line, recent)
		if k.Stock.coming.IsZero() == (i <= crashMax) {
			t.Fatalf("crash %d: Amazon's programs must stay stopped while KindleOS starts again, and only then", i)
		}
		if started := strings.Contains(s.calls(), "start app://"+AppID); started != (i <= crashMax) || len(recent) != i {
			t.Fatalf("crash %d: started again %v, %d counted", i, started, len(recent))
		}
	}
	log(now, "0") // closed as it should be
	if len(k.crashLine(line, recent)) != len(recent) {
		t.Fatal("a normal end counted")
	}
	log(now.Add(-time.Hour), "1")
	if len(k.crashLine(line, recent)) != len(recent) {
		t.Fatal("an old crash counted")
	}
	if _, err := tailBytes(filepath.Join(s.sys, "none"), 10); err == nil {
		t.Fatal("a log that isn't there")
	}
	// an update's script ended it and opens KindleOS itself
	log(now, "1")
	k.Stock = &Stock{k: k}
	note := filepath.Join(k.Root, "cache", "stock-wait")
	_ = os.MkdirAll(filepath.Dir(note), 0o755)
	_ = os.WriteFile(note, []byte("1\n"), 0o644)
	s.calls()
	if k.crashLine(line, nil); strings.Contains(s.calls(), "start app://") {
		t.Fatal("KindleOS opened while the update's script does it")
	}
	_ = os.Remove(note)
	log(now, "1")
	k.KO.open = true
	s.calls()
	if k.crashLine(line, nil); strings.Contains(s.calls(), "start app://") {
		t.Fatal("KindleOS came over KOReader")
	}
	// it hangs: only with KindleOS open, unlocked, and nothing asked for long
	if k.hangLook() {
		t.Fatal("under KOReader")
	}
	k.KO.open = false
	k.hang.poll = now.Add(-hangAfter - time.Minute)
	s.set("com.lab126.appmgrd.activeApp", "com.lab126.booklet.reader")
	if k.inFront() {
		t.Fatal("a book is in front")
	}
	if k.hangLook() {
		t.Fatal("a book is open")
	}
	s.set("com.lab126.appmgrd.activeApp", AppID)
	if !k.inFront() {
		t.Fatal("KindleOS is in front")
	}
	if !k.hangLook() || k.hangLook() {
		t.Fatal("a hang is ended once")
	}
	if time.Since(k.hang.poll) < hangAfter {
		t.Fatal("ending it counted as a sign of life: Amazon's programs would never come back to a KindleOS that doesn't")
	}
	k.hang.tried = now.Add(-hangAfter - time.Minute)
	if !k.hangLook() {
		t.Fatal("and once more when it still doesn't answer three minutes later")
	}
	k.shellPolled()
	// the watch itself hears of it
	log(time.Now(), "1")
	s.set("events-com.lab126.appmgrd", line+"\n")
	go k.runCrashWatch()
	s.waitFor("KindleOS again", func() bool { return strings.Contains(s.get("calls"), "start app://"+AppID) })
	s.waitFor("the watch goes on", func() bool { return strings.Count(s.get("calls"), "lipc-wait-event -m com.lab126.appmgrd") > 1 })
}

// The browser ends because KindleOS wants it to: Amazon's popups are off from
// before the end until the new page has said hello, whatever happens between.
func TestPopupsHeldBack(t *testing.T) {
	k, s := newStandIn(t)
	oldPID, oldKill, oldHello, oldMost, oldEnd, oldWait := shellPID, killPID, popupHello, popupMost, endWait, crashWait
	defer func() {
		k.releasePopups()
		shellPID, killPID, popupHello, popupMost, endWait, crashWait = oldPID, oldKill, oldHello, oldMost, oldEnd, oldWait
	}()
	popupHello, crashWait = 0, time.Millisecond
	hung, ended := false, 0
	shellPID = func() int { // ends when asked, unless it hangs
		if ended > 0 || !hung && strings.Contains(s.get("calls"), AppID+" kill 1") {
			return 0
		}
		return 4711
	}
	killPID = func(pid int) error { ended = pid; return nil }
	off, on := pillow+" disableEnablePillow disable", pillow+" disableEnablePillow enable"
	note := k.popupNote()
	noted := func() bool { _, err := os.Stat(note); return err == nil }

	if pid, err := k.endShell(); pid != 4711 || err != nil || ended != 0 {
		t.Fatalf("asked to end: %d, %v, killed %d", pid, err, ended)
	}
	c := s.calls()
	if a, b := strings.Index(c, off), strings.Index(c, " kill 1"); a < 0 || b < a || strings.Contains(c, on) || !noted() {
		t.Fatalf("the popups go off before the end: %q", c)
	}
	// a clean end, and KindleOS all the same again
	s.file("/var/log/messages", time.Now().Format("060102:150405")+" appmgrd[1]: I appmgr:SIGCHILD:exited_app="+AppID+",pid=4711,exitcode=0,abnormal_exit=0:\n")
	if len(k.crashLine("processExited "+AppID, nil)) != 1 || !strings.Contains(s.calls(), "start app://"+AppID) {
		t.Fatal("KindleOS wasn't opened again")
	}
	if k.endedByUs(time.Now()) {
		t.Fatal("one end was ours, not every one after it")
	}
	k.popupsHello()
	s.waitFor("the popups on again", func() bool { return strings.Contains(s.get("calls"), on) && !noted() })
	s.calls()
	k.popupsHello() // every later page: nothing to do
	time.Sleep(30 * time.Millisecond)
	if c := s.calls(); strings.Contains(c, pillow) {
		t.Fatalf("switched again: %q", c)
	}

	// it hangs: ended without its answer; and no page comes: on again by itself
	hung, endWait, popupMost = true, 150*time.Millisecond, 400*time.Millisecond
	if pid, err := k.endShell(); pid != 4711 || err != nil || ended != 4711 {
		t.Fatalf("a hung one: %d, %v, killed %d", pid, err, ended)
	}
	s.waitFor("on again without a page", func() bool { return strings.Contains(s.get("calls"), on) && !noted() })
	if _, err := k.endShell(); err == nil {
		t.Fatal("no browser: nothing to end")
	}
	if !k.endedByUs(time.Now()) {
		t.Fatal("that end was ours")
	}

	// a real crash: the popup is there already, and goes
	popupMost = time.Minute
	s.file("/var/log/messages", time.Now().Format("060102:150405")+" appmgrd[1]: I appmgr:SIGCHILD:exited_app="+AppID+",pid=4712,exitcode=139,abnormal_exit=1:\n")
	s.calls()
	k.crashLine("processExited "+AppID, nil)
	if c := s.calls(); !strings.Contains(c, off) || !strings.Contains(c, "start app://"+AppID) {
		t.Fatalf("after a crash: %q", c)
	}
	// kosd ends in between: the next one puts them on again
	next := newTestKernel(t)
	next.Root, next.Sim = k.Root, false
	next.popupsStart()
	if c := s.calls(); !strings.Contains(c, on) || noted() {
		t.Fatalf("a new kosd: %q", c)
	}
	next.popupsStart()
	if c := s.calls(); c != "" {
		t.Fatalf("nothing was off: %q", c)
	}

	// the screen server crashed, and Amazon's init started it again without the
	// program that shows the dialogs: nobody answers, so that one is started too
	o, wasStarts := newStockPretend(0), popupStarts
	popupStarts = 20 * time.Millisecond
	defer func() { popupStarts = wasStarts }()
	o.jobs = append(o.jobs, stockJob{Name: "pillow"})
	next.Stock.os = o
	s.set("fail-lipc-set-prop", pillow)
	next.holdPopups()
	next.releasePopups()
	if !runs(o, "pillow") {
		t.Fatal("the dialog program wasn't started again")
	}
	_ = os.Remove(filepath.Join(s.dir, "fail-lipc-set-prop"))
	s.waitFor("the popups on again once it runs", func() bool { return !noted() })
	if next.pillowBack() {
		t.Fatal("it runs: nothing to start")
	}
}

// The lock picture's second showing, just as the Kindle is unlocked: the page
// under it is told to paint itself, as after the first.
func TestShownAgainAtTheUnlock(t *testing.T) {
	k, _ := newStandIn(t)
	repaints := func() (n int) {
		k.Events.mu.Lock()
		defer k.Events.mu.Unlock()
		for _, e := range k.Events.recent {
			if e.Type == "screen" && e.Data == "repaint" {
				n++
			}
		}
		return
	}
	k.Lock.react("lock")
	k.Lock.reshow()
	if n := repaints(); n != 0 {
		t.Fatalf("locked: %d repaints", n)
	}
	k.Lock.react("unlock")
	was := repaints()
	k.Lock.reshow()
	if n := repaints(); n != was+1 {
		t.Fatalf("unlocked meanwhile: %d repaints, want one", n-was)
	}
}

func TestKindleFullScreen(t *testing.T) {
	k, s := newStandIn(t)
	k.fullScreenLook()
	if v := s.get("say-status"); !strings.Contains(v, "stop/") {
		t.Fatalf("KindleOS is open and the bar is %q", v)
	}
	s.calls()
	k.fullScreenLook()
	if c := s.calls(); strings.Contains(c, "stop") {
		t.Fatal("stopped twice")
	}
	s.set("com.lab126.appmgrd.activeApp", "com.lab126.booklet.reader")
	k.fullScreenLook()
	if v := s.get("say-status"); !strings.Contains(v, "start/") {
		t.Fatalf("a book is open and the bar is %q", v)
	}
	s.set("com.lab126.appmgrd.activeApp", AppID)
	s.set("fail-stop", "")
	k.fullScreenLook() // refused: logged, no more
	s.unset("fail-stop")
	k.fullScreenLook()
	restoreStatusBar()
	if v := s.get("say-status"); !strings.Contains(v, "start/") {
		t.Fatalf("kosd stopped and the bar is %q", v)
	}
	s.set("say-status", "")
	k.runFullScreen() // no such job on this firmware: it ends by itself
}

func TestKindleBooksAndCovers(t *testing.T) {
	k, s := newStandIn(t)
	if _, err := kindleBooks(k.userRoot()); err == nil {
		t.Fatal("no cc.db")
	}
	s.file("/var/local/cc.db", "")
	s.set("say-sqlite3", "/mnt/us/documents/Emma.kfx\x1fEmma\x1f101\x1f1797000000\n/mnt/us/documents/KPPMainAppV2_11691_007-juno_17010003_cava_bellatrix-435189_crash_Dec_23_22.48.04_2026.txt\x1fKPPMainAppV2\x1f1\x1f1797000001\n\x1f\x1f\x1f\nshort")
	b, err := kindleBooks(k.userRoot())
	if err != nil || len(b) != 1 || b[0].Title != "Emma" || b[0].Percent != 100 || b[0].LastRead != 1797000000000 || b[0].Source != "kindle" {
		t.Fatalf("%+v %v", b, err)
	}
	book := &ReadingBook{Path: "documents/Emma's.kfx", Source: "kindle"}
	s.set("say-sqlite3", "B00KEY\x1fEBOK")
	s.calls()
	if k.Lock.readingCover(book) != nil {
		t.Fatal("a cover that isn't there")
	}
	s.called("Emma''s.kfx") // a name with an apostrophe ends no query
	var pic strings.Builder
	_ = png.Encode(&pic, testCard(60, 90))
	s.file("/mnt/us/system/thumbnails/thumbnail_B00KEY_EBOK_portrait.png", pic.String())
	if c := k.Lock.readingCover(book); c == nil || c.Bounds().Dx() != 60 {
		t.Fatal("no cover")
	}
	for _, v := range []string{"", "\x1fEBOK", "one"} {
		s.set("say-sqlite3", v)
		if coverFile("/x") != "" {
			t.Fatalf("%q gave a cover", v)
		}
	}
	s.set("fail-sqlite3", "")
	if _, err := kindleBooks(k.userRoot()); err == nil || coverFile("/x") != "" {
		t.Fatal("sqlite3 failed and nobody says so")
	}
	t.Setenv("PATH", t.TempDir())
	if _, err := kindleBooks(k.userRoot()); err == nil || coverFile("/x") != "" {
		t.Fatal("no sqlite3")
	}
}

func TestKindleLab(t *testing.T) {
	k, s := newStandIn(t)
	do := func(cmd string, a map[string]any) (map[string]any, error) {
		v, _, err := k.Lab.labDo(labJob{ID: "1", Cmd: cmd, Args: a}, a)
		m, _ := v.(map[string]any)
		return m, err
	}
	if m, err := do("lipc", map[string]any{"service": "com.lab126.powerd", "prop": "flIntensity"}); err != nil || m["out"] != "19" {
		t.Fatal(m, err)
	}
	if m, err := do("lipc", map[string]any{"service": "com.lab126.powerd", "prop": "flIntensity", "value": 5.0, "type": "int"}); err != nil || m["cmd"] != "lipc-set-prop -i com.lab126.powerd flIntensity 5" {
		t.Fatal(m, err)
	}
	s.file("/var/log/messages", "one\ntwo OOM\nthree\nfour oom\n")
	if m, err := do("syslog", map[string]any{"match": "oom", "lines": 1.0}); err != nil || m["text"] != "four oom\n" {
		t.Fatal(m, err)
	}
	if _, err := do("syslog", map[string]any{"back": 1.0}); err == nil {
		t.Fatal("an archive out of nothing")
	}
	for i, name := range []string{"messages_1.gz", "messages_2.gz"} {
		var b strings.Builder
		z := gzip.NewWriter(&b)
		_, _ = z.Write([]byte("archived in " + name + "\n"))
		_ = z.Close()
		s.file("/var/local/log/"+name, b.String())
		at := time.Now().Add(time.Duration(i-5) * time.Hour)
		_ = os.Chtimes(filepath.Join(s.sys, "var", "local", "log", name), at, at)
	}
	s.file("/var/local/log/messages_0.gz", "no gzip")
	at := time.Now().Add(-24 * time.Hour)
	_ = os.Chtimes(filepath.Join(s.sys, "var", "local", "log", "messages_0.gz"), at, at)
	if v, err := archivedLog(1); err != nil || v != "messages_2.gz\narchived in messages_2.gz\n" {
		t.Fatalf("%q %v", v, err)
	}
	if _, err := archivedLog(3); err == nil {
		t.Fatal("rubbish read as a log")
	}
	s.calls()
	if m, err := do("lock", map[string]any{"wake": 1.0}); err != nil || m["wake"] != 10 {
		t.Fatal(m, err)
	}
	s.called("rtcWakeup 10", "powerButton 1")
	if m, err := do("wake", nil); err != nil || m["woken"] != true {
		t.Fatal(m, err)
	}
	if m, err := do("jobs", nil); err == nil && m["jobs"] == nil {
		t.Fatal(m)
	}
	if got := k.screenSize(); len(got) != 2 || got[0] != 1072 {
		t.Fatal(got)
	}
	if runtime.GOOS != "linux" {
		for _, cmd := range []string{"touch", "swipe", "touchrec", "crash"} {
			if _, err := do(cmd, map[string]any{"x": 5.0, "y": 5.0, "x1": 5.0, "y1": 5.0, "x2": 9.0, "y2": 9.0}); err == nil {
				t.Errorf("%s without a Kindle's touchscreen", cmd)
			}
		}
	}
	// a restart: the swap script starts, with its list
	if _, err := do("restart", nil); err != nil {
		t.Fatal(err)
	}
	s.called("run.sh")
	if j, ok := k.swapJob(); !ok || j.ID != "1" || j.Kind != "lab" || !k.swapGoing() {
		t.Fatal(j, ok)
	}
	if _, err := do("restart", nil); err == nil {
		t.Fatal("two swaps at once")
	}
	_ = os.WriteFile(filepath.Join(k.swapDir(), "state"), []byte("ok\n"), 0o644)
	s.set("fail-sh", "")
	if _, err := do("restart", nil); err == nil {
		t.Fatal("the script didn't start and nobody says so")
	}
	if k.swapGoing() {
		t.Fatal("a swap that never was still counts as one")
	}
}

func TestKindleKOReader(t *testing.T) {
	k, s := newStandIn(t)
	env := strings.Join(koEnv(filepath.Join(k.Root, "cache", "koreader")), "\n")
	if !strings.Contains(env, "PATH="+filepath.Join(k.Root, "cache", "koreader")+":") {
		t.Fatalf("its PATH: %s", env)
	}
	if b, err := os.ReadFile(filepath.Join(k.Root, "cache", "koreader", "lipc-set-prop")); err != nil || !strings.Contains(string(b), "lipc-set-prop") {
		t.Fatal(string(b), err)
	}
	_ = os.WriteFile(filepath.Join(k.Root, "in-the-way"), nil, 0o644)
	if koEnv(filepath.Join(k.Root, "in-the-way", "x")) != nil {
		t.Fatal("no folder: it runs as it always ran")
	}
	if runtime.GOOS != "linux" {
		if err := runKOReader(filepath.Join(k.Root, "no.sh"), nil); err == nil {
			t.Fatal("a script that isn't there")
		}
	}
	// closed: KindleOS comes to the front
	o := NewKOReader(k)
	s.calls()
	o.open = true
	o.closed(errors.New("KOReader closed again at once."))
	s.called("start app://" + AppID)
	if o.Open() || koOffline(nil).Error() == "" {
		t.Fatal("still open")
	}
	o.Adopt() // none runs
	// the drawn lock picture, shown once more
	k.Lock.reshow()
	s.called("kindleos-lock.png")
	s.set("fail-fbink", "")
	k.Lock.reshow()
	if upTime() != 90061250*time.Millisecond {
		t.Fatal(upTime())
	}
	s.file("/proc/uptime", "")
	if upTime() != 0 {
		t.Fatal("up for how long?")
	}
	if (&SimDevice{lock: make(chan string, 1)}).Wake() != nil {
		t.Fatal("the simulator's own wake")
	}
}

// The DNS look the lab takes, against a nameserver of our own.
func TestDNSProbe(t *testing.T) {
	pc, err := net.ListenPacket("udp", "127.0.0.1:0")
	if err != nil {
		t.Skip(err)
	}
	defer pc.Close()
	answer := func(q []byte) []byte {
		var m dnsmessage.Message
		if m.Unpack(q) != nil {
			return []byte("rubbish")
		}
		m.Response, m.Additionals = true, nil
		if strings.HasPrefix(m.Questions[0].Name.String(), "none.") {
			m.RCode = dnsmessage.RCodeNameError
		} else {
			m.Answers = []dnsmessage.Resource{{Header: dnsmessage.ResourceHeader{Name: m.Questions[0].Name, Type: dnsmessage.TypeA, Class: dnsmessage.ClassINET, TTL: 60},
				Body: &dnsmessage.AResource{A: [4]byte{192, 0, 2, 7}}}}
		}
		b, _ := m.Pack()
		return b
	}
	go func() {
		buf := make([]byte, 1500)
		for {
			n, from, err := pc.ReadFrom(buf)
			if err != nil {
				return
			}
			_, _ = pc.WriteTo(answer(buf[:n]), from)
		}
	}()
	at := pc.LocalAddr().String()
	for _, edns := range []bool{false, true} {
		if d := rawDNS(at, "harbour.example", edns); !strings.Contains(d, "RCodeSuccess") || !strings.Contains(d, "AN harbour.example.") || !strings.Contains(d, "192") {
			t.Fatal(d)
		}
	}
	if d := rawDNS(at, "none.example", false); !strings.Contains(d, "NameError") {
		t.Fatal(d)
	}
	if d := rawDNS(at, strings.Repeat("x", 300), false); d == "" {
		t.Fatal("a name too long")
	}
	old := sysRoot
	defer func() { sysRoot = old }()
	sysRoot = t.TempDir()
	if m := dnsProbe("localhost", 1); m["resolv.conf"] == nil || m["kosd ip4"] == nil {
		t.Fatal(m)
	}
}

func TestSmallWords(t *testing.T) {
	if e := netErr(&url.Error{Op: "Get", URL: "https://secret.example/token", Err: errors.New("refused")}); strings.Contains(e.Error(), "secret") || !strings.Contains(e.Error(), "refused") {
		t.Error(e)
	}
	srv := httptest.NewServer(http.HandlerFunc(func(http.ResponseWriter, *http.Request) { time.Sleep(300 * time.Millisecond) }))
	defer srv.Close()
	if _, err := (&http.Client{Timeout: 30 * time.Millisecond}).Get(srv.URL); netErr(err).Error() != "the server didn't answer in time" {
		t.Error(netErr(err))
	}
	if e := errors.New("plain"); netErr(e) != e {
		t.Error("a plain one changed")
	}
	for in, want := range map[string]string{"no answer": "No answer.", "Is it on?": "Is it on?", "": "", "done.": "Done."} {
		if got := newsSay(errors.New(in)).Error(); got != want {
			t.Errorf("%q: %q", in, got)
		}
	}
	for _, c := range []struct {
		a, b string
		same bool
	}{{"10.0.0.1:80", "10.0.0.1:81", true}, {"10.0.0.1:80", "10.0.0.2:80", false}, {"", "", false}, {"[fe80::1]:1", "[fe80::1]:2", true}} {
		if sameHost(c.a, c.b) != c.same {
			t.Error(c)
		}
	}
	mine := map[string]bool{}
	addrs, _ := net.InterfaceAddrs()
	for _, a := range addrs {
		if n, ok := a.(*net.IPNet); ok {
			mine[n.IP.String()] = true
		}
	}
	for _, h := range localHosts() {
		if ip := net.ParseIP(h); ip == nil || !ip.IsPrivate() {
			t.Fatalf("not a neighbour: %s", h)
		}
	}
	// only the days asked for stay (every month's Mondays and Fridays)
	r := &rrule{byDay: []weekdayNum{{day: time.Monday}, {day: time.Friday}}}
	if got := r.filterWeekdays([]int{1, 2, 3, 4, 5, 6, 7, 32}, 2026, time.December, time.UTC); len(got) != 3 || got[0] != 4 || got[1] != 7 {
		t.Error(got)
	}
}
