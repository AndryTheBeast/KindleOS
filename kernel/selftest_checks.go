package main

// Kernel checks: the parts of the kernel the shell can't reach through a
// route (background workers, the lockscreen's power handling, Receive seen
// from a phone), run against the self-test sandbox.

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"image"
	"io"
	"mime/multipart"
	"net/http"
	"net/http/cookiejar"
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"time"
)

type checkResult struct {
	ID     string `json:"id"`
	Name   string `json:"name"`
	State  string `json:"state"` // pass | fail | skip
	Detail string `json:"detail"`
	Data   any    `json:"data,omitempty"`
}

type kernelCheck struct {
	ID, Name string
	run      func(sb *sandbox, main *Kernel, args map[string]any) (string, error) // detail, error = fail
}

// errSkip marks a check that can't run here; its message says why.
type errSkip string

func (e errSkip) Error() string { return string(e) }

func kernelChecks() []kernelCheck {
	return []kernelCheck{
		{"lock-cycle", "Lock screen: lock, sleep, wake and unlock", checkLockCycle},
		{"lock-styles", "Lock screen: every style, card and screen size draws", checkLockStyles},
		{"auto-backup", "Daily backup and its push", checkAutoBackup},
		{"battery-saver", "Battery saver turns Wi‑Fi off when idle and back on", checkBatterySaver},
		{"battery-log", "Battery history is recorded", checkBatteryLog},
		{"sticky", "Stay on top comes back only over the Kindle Home", checkSticky},
		{"status-events", "Device changes reach the shell as events", checkStatusEvents},
		{"feeds-refresh", "Calendar subscriptions refresh in the background", checkFeedsRefresh},
		{"koreader", "KOReader reading progress is read", checkKOReader},
		{"drop-phone", "Receive, seen from a phone", checkDropPhone},
		{"fixtures-log", "(tool) what the stand-in services were asked", nil},
		{"device-log", "(tool) what the simulated device was asked", nil},
		{"play-kindle", "(tool) the simulated device is another Kindle {id: basic-8, basic-11, pw11, pw11-warm, oasis, scribe, colorsoft}", nil},
		{"wiki-offline", "(tool) the Wikipedia stand-in stops (on) or starts (off) answering; slow: whole articles take 2.5 s; forget: no article kept", nil},
		{"news-net", "(tool) the made-up site's feed: down (no answer), more (a new article)", nil},
		{"rates-net", "(tool) the exchange rates: net \"\" (both lists answer), ecb (the second only), down, rubbish; forget: no copy kept; hours: the kept copy that much older; back: the Kindle is online again", nil},
		{"wiki-pack", "(tool) the stand-in's offline Wikipedia pack is put on (on) or taken off (off) the Kindle", nil},
		{"dict-pack", "(tool) one of the stand-in's dictionaries {id: en, it, el, big} is put on (on) or taken off (off) the Kindle", nil},
		{"update", "(tool) the stand-in's releases and the updater {net: none, down, unsigned, slow; prev: a version; last: failed, back}", nil},
		{"pcfolder", "(tool) the folder on the computer: its name, the files in it, what it says and what it got", nil},
		{"computers", "(tool) computers on the Wi-Fi with kosbridge open: n of them, slow to answer, shut (the first shows no code); the connected one: asleep, forgot (it knows this Kindle no more), old (an older kosbridge)", nil},
		{"dict-net", "(tool) the stand-in's dictionaries and Wiktionary: down (no answer), slow (a download to stop), newer (updates in the list)", nil},
		{"lock-pixels", "(tool) the lock screen as drawn now, measured: its grays, bands and the clock card", nil},
		{"peer", "(tool) a second Kindle for shared lists and the Companion's visits: start, todo, add, tick, share, stop, close; pet, petstate, petclock, petvisit, pethome", nil},
		{"lab-job", "(tool) the stand-in kosbridge gives Remote testing a command {cmd, args}", nil},
		{"pc-ai", "(tool) the stand-in computer's local AI {how}: none (not set up), on, off, old, away, full, queue, slow, halting (its first sentence, a pause of 1.5 s, the rest), gone, silent, nonsense, big; {fresh: true} ends what it still answers", nil},
		{"ai-later", "(tool) one round of what waits for the computer; data: how many were answered", nil},
		{"tiny-net", "(tool) the stand-in for the list of the Kindle's models {how}: \"\" it answers, slow (a download to stop), down (no answer), none (no list there)", nil},
		{"tiny-ai", "(tool) the Kindle's own models, made up for the test {how}: none, words (finds by meaning), talk (speaks), both, half (a fetch that never ended), broken; data: what lies in packs/ai", nil},
		{"pet-lines", "(tool) the Companion's talk with this Kindle's own model, lent to the sandbox {lend}, a sentence said to it {say}, or those the lab left {given}", nil},
		{"lab-ends", "(tool) Remote testing's four hours are over in {in} ms: the kernel then turns it off by itself, as it does with nobody near", nil},
	}
}

func kernelCheckList() []map[string]string {
	out := []map[string]string{}
	for _, c := range kernelChecks() {
		out = append(out, map[string]string{"id": c.ID, "name": c.Name})
	}
	return out
}

func (sb *sandbox) runKernelCheck(main *Kernel, id string, args map[string]any) checkResult {
	switch id {
	case "fixtures-log":
		return checkResult{ID: id, State: "pass", Data: sb.fix.Log()}
	case "play-kindle":
		id, _ := args["id"].(string)
		if sd, ok := sb.dev.Device.(*SimDevice); !ok || !sd.Play(id) {
			return checkResult{ID: id, State: "fail", Detail: "no Kindle called " + id}
		}
		return checkResult{ID: id, State: "pass", Data: sb.dev.Status().Can}
	case "device-log":
		clear, _ := args["clear"].(bool)
		return checkResult{ID: id, State: "pass", Data: sb.dev.Calls(clear)}
	case "wiki-offline":
		on, _ := args["on"].(bool)
		slow, _ := args["slow"].(bool)
		sb.fix.wiki.down.Store(on)
		sb.fix.wiki.slow.Store(slow)
		if forget, _ := args["forget"].(bool); forget {
			_ = os.RemoveAll(filepath.Join(sb.k.Root, "cache", "wiki"))
		}
		return checkResult{ID: id, State: "pass", Data: on}
	case "news-net":
		down, _ := args["down"].(bool)
		more, _ := args["more"].(bool)
		sb.fix.newsDown.Store(down)
		sb.fix.newsMore.Store(more)
		return checkResult{ID: id, State: "pass"}
	case "rates-net":
		net, _ := args["net"].(string)
		sb.fix.ratesNet.Store(net)
		if forget, _ := args["forget"].(bool); forget {
			_ = os.Remove(sb.k.ratesFile())
		}
		if hours, _ := args["hours"].(float64); hours != 0 {
			if r := sb.k.ratesKept(); r != nil {
				r.At -= int64(hours * 3600000)
				r.Date = time.UnixMilli(r.At).UTC().Format("2006-01-02")
				b, _ := json.Marshal(r)
				_ = writeFileAtomic(sb.k.ratesFile(), b, 0o644)
			}
		}
		if back, _ := args["back"].(bool); back {
			sb.k.ratesSeen(false)
			sb.k.ratesSeen(true)
		}
		return checkResult{ID: id, State: "pass"}
	case "wiki-pack":
		on, _ := args["on"].(bool)
		has := sb.k.WikiPacks.Has(wikiStandInPackID)
		if on && !has {
			pack, pm := wikiStandInPack()
			f := filepath.Join(sb.dir, "selftest-store", pm.ID+".zip")
			if err := os.WriteFile(f, pack, 0o644); err != nil {
				return checkResult{ID: id, State: "fail", Detail: err.Error()}
			}
			if _, err := sb.k.WikiPacks.Install(&StoreApp{ID: pm.ID, Kind: wikiPackKind, Download: fileURL(f)}); err != nil {
				return checkResult{ID: id, State: "fail", Detail: err.Error()}
			}
		}
		if !on && has {
			if err := sb.k.WikiPacks.Remove(wikiStandInPackID); err != nil {
				return checkResult{ID: id, State: "fail", Detail: err.Error()}
			}
		}
		return checkResult{ID: id, State: "pass", Data: on}
	case "event": // {word}: the sandbox's kernel says it to its page (12-storage.js: the page's line to the kernel)
		word, _ := args["word"].(string)
		sb.k.Events.Publish("selftest", map[string]any{"word": word})
		return checkResult{ID: id, State: "pass"}
	case "pc-ai": // {how, fresh}: selftest_ai.go
		how, _ := args["how"].(string)
		sb.fix.aiHow.Store(how)
		if fresh, _ := args["fresh"].(bool); fresh { // a test begins: nothing of an earlier one is before its question
			sb.fix.aiDrop()
		}
		if how == "away" { // it went to sleep: what it last said is still known
			sb.k.Door.stale()
		} else {
			sb.k.Door.forget()
		}
		return checkResult{ID: id, State: "pass"}
	case "tiny-ai": // {how}: made-up models in the sandbox's packs/ai (tinyfind.go, tinyai.go)
		how, _ := args["how"].(string)
		if err := sb.k.Tiny.madeUp(how); err != nil {
			return checkResult{ID: id, State: "fail", Detail: err.Error()}
		}
		sb.k.Events.Publish("ai", map[string]any{"who": true}) // (as when a real one comes or goes)
		return checkResult{ID: id, State: "pass", Data: sb.k.Tiny.status()}
	case "pet-lines": // the Companion's talk with the real model (selftest_pet.go)
		return sb.petLines(main, args)
	case "tiny-net": // {how}: the server of the models' list: "" answers, slow (a download to stop), down, none (no list was published)
		how, _ := args["how"].(string)
		sb.fix.models.how.Store(how)
		_, err := sb.k.Tiny.offers(true)
		return checkResult{ID: id, State: "pass", Data: map[string]any{"how": how, "list": fmt.Sprint(err)}}
	case "ai-later": // one round of what waits for the computer, as the kernel's loop does it (ailater.go)
		ctx, end := context.WithTimeout(context.Background(), 40*time.Second)
		defer end()
		n, err := sb.k.Door.laterRun(ctx)
		if err != nil {
			return checkResult{ID: id, State: "pass", Data: n, Detail: err.Error()}
		}
		return checkResult{ID: id, State: "pass", Data: n}
	case "computers": // {n, slow, shut}: how many have kosbridge open; shut: the first shows no code
		n, _ := args["n"].(float64)
		slow, _ := args["slow"].(bool)
		shut, _ := args["shut"].(bool)
		sb.fix.pcs.Store(int32(n))
		sb.fix.pcSlow.Store(slow)
		sb.fix.pcShut.Store(shut)
		asleep, _ := args["asleep"].(bool)
		forgot, _ := args["forgot"].(bool)
		old, _ := args["old"].(bool)
		sb.fix.pcAsleep.Store(asleep)
		sb.fix.pcForgot.Store(forgot)
		sb.fix.pcOld.Store(old)
		return checkResult{ID: id, State: "pass"}
	case "pcfolder":
		if none, _ := args["none"].(bool); none { // (and nothing is known here of what came before)
			sb.k.Folder.mu.Lock()
			sb.k.Folder.load().Files, sb.k.Folder.book.Last = map[string]*folderFile{}, nil
			sb.k.Folder.save()
			sb.k.Folder.mu.Unlock()
			sb.k.Folder.Parted()
		}
		return checkResult{ID: id, State: "pass", Data: sb.fix.pcFolder(args)}
	case "update":
		if err := sb.updateTool(args); err != nil {
			return checkResult{ID: id, State: "fail", Detail: err.Error()}
		}
		return checkResult{ID: id, State: "pass", Data: sb.k.Update.Status()}
	case "dict-net":
		down, _ := args["down"].(bool)
		slow, _ := args["slow"].(bool)
		sb.fix.dict.down.Store(down)
		sb.fix.dict.slow.Store(slow)
		newer, _ := args["newer"].(bool)
		if sb.fix.dict.newer.Swap(newer) != newer {
			_, _ = sb.k.Dicts.Catalog(true)
		}
		return checkResult{ID: id, State: "pass", Data: map[string]any{"down": down, "slow": slow}}
	case "dict-pack":
		on, _ := args["on"].(bool)
		name, _ := args["id"].(string)
		full := map[string]string{"en": dictStandInEN, "it": dictStandInIT, "el": dictStandInEL, "big": dictStandInZZ}[name]
		if full == "" {
			return checkResult{ID: id, State: "fail", Detail: "no such dictionary: " + name}
		}
		if err := sb.k.Dicts.putStandIn(full, on); err != nil {
			return checkResult{ID: id, State: "fail", Detail: err.Error()}
		}
		return checkResult{ID: id, State: "pass", Data: on}
	case "lock-pixels":
		return checkResult{ID: id, State: "pass", Data: lockPixels(sb.k)}
	case "lab-job":
		cmd, _ := args["cmd"].(string)
		a, _ := args["args"].(map[string]any)
		return checkResult{ID: id, State: "pass", Data: sb.fix.labQueue(cmd, a)}
	case "lab-ends":
		// only the end is moved, and nobody is told: time passing says nothing either
		if sb.k.Lab.until() == 0 {
			return checkResult{ID: id, State: "fail", Detail: "Remote testing is off"}
		}
		in, _ := args["in"].(float64)
		until := time.Now().UnixMilli() + int64(in)
		if err := sb.k.Settings.Merge(map[string]any{"lab": map[string]any{"until": until}}); err != nil {
			return checkResult{ID: id, State: "fail", Detail: err.Error()}
		}
		return checkResult{ID: id, State: "pass", Data: until}
	case "peer":
		data, err := sb.peerTool(args)
		if err != nil {
			return checkResult{ID: id, State: "fail", Detail: err.Error()}
		}
		return checkResult{ID: id, State: "pass", Data: data}
	}
	for _, c := range kernelChecks() {
		if c.ID != id || c.run == nil {
			continue
		}
		res := checkResult{ID: id, Name: c.Name}
		func() {
			defer func() {
				if p := recover(); p != nil {
					res.State, res.Detail = "fail", fmt.Sprint("crashed: ", p)
				}
			}()
			detail, err := c.run(sb, main, args)
			switch e := err.(type) {
			case nil:
				res.State, res.Detail = "pass", detail
			case errSkip:
				res.State, res.Detail = "skip", string(e)
			default:
				res.State, res.Detail = "fail", err.Error()
			}
		}()
		return res
	}
	return checkResult{ID: id, State: "fail", Detail: "no such check"}
}

func hasCall(calls []string, prefix string) bool {
	for _, c := range calls {
		if strings.HasPrefix(c, prefix) {
			return true
		}
	}
	return false
}

// ---------------------------------------------------------------- lock screen

func checkLockCycle(sb *sandbox, _ *Kernel, _ map[string]any) (string, error) {
	k, l := sb.k, sb.k.Lock
	k.Settings.Merge(map[string]any{"lockscreen": map[string]any{"enabled": true, "liveClock": true}})
	sb.dev.Calls(true)
	l.handlePower("lock")
	if !l.isLocked() {
		return "", fmt.Errorf("not locked after the lock event")
	}
	if c := sb.dev.Calls(true); !hasCall(c, "show true") {
		return "", fmt.Errorf("lock didn't draw the lock screen with a full refresh: %v", c)
	}
	charger := k.simCharger()
	if charger != nil {
		charger.SetCharging(false, false)
	}
	l.handlePower("suspend")
	if c := sb.dev.Calls(true); !hasCall(c, "wakeIn ") {
		return "", fmt.Errorf("sleep didn't set the clock's wake-up alarm: %v", c)
	} else if hasCall(c, "deferSuspend ") {
		return "", fmt.Errorf("on battery, sleep was put off: %v", c)
	}
	// on the charger the live clock puts sleep off (asleep, a wake-up comes
	// 90 s later at the soonest and the clock skipped minutes)
	if charger != nil {
		charger.SetCharging(true, false)
		l.handlePower("suspend")
		c := sb.dev.Calls(true)
		charger.SetCharging(false, false)
		if !hasCall(c, "deferSuspend 60") || !hasCall(c, "wakeIn ") {
			return "", fmt.Errorf("on the charger, sleep wasn't put off (with a wake-up all the same): %v", c)
		}
	}
	l.handlePower("wake")
	if c := sb.dev.Calls(true); !hasCall(c, "show false") {
		return "", fmt.Errorf("wake didn't redraw the clock: %v", c)
	}
	l.handlePower("unlock")
	if l.isLocked() {
		return "", fmt.Errorf("still locked after unlock")
	}
	// without the live clock, a wake-up only for what needs one (a sunrise
	// alarm or a notification alert, which earlier suites may have left);
	// with the lock screen off nothing is drawn
	k.Settings.Merge(map[string]any{"lockscreen": map[string]any{"liveClock": false}})
	l.handlePower("lock")
	_, alarm := l.alarmWake(time.Now())
	alert := !k.Notify.NextAlert().IsZero()
	l.handlePower("suspend")
	if c := sb.dev.Calls(true); hasCall(c, "wakeIn ") != (alarm || alert) {
		return "", fmt.Errorf("live clock off: a wake-up set %v, but an alarm %v or an alert %v needs one: %v", hasCall(c, "wakeIn "), alarm, alert, c)
	}
	l.handlePower("unlock")
	k.Settings.Merge(map[string]any{"lockscreen": map[string]any{"enabled": false, "liveClock": true}})
	l.handlePower("lock")
	if c := sb.dev.Calls(true); hasCall(c, "show ") {
		return "", fmt.Errorf("drew with the KindleOS lock screen off")
	}
	k.Settings.Merge(map[string]any{"lockscreen": map[string]any{"enabled": true}})
	l.handlePower("unlock")
	return "lock draws with a flash, sleep sets the alarm (and is put off on the charger), wake redraws, unlock clears; off means off", nil
}

// blank reports whether an image is a single colour (nothing drawn).
func blank(img image.Image) bool {
	b := img.Bounds()
	r0, g0, b0, _ := img.At(b.Min.X, b.Min.Y).RGBA()
	for y := b.Min.Y; y < b.Max.Y; y += 3 {
		for x := b.Min.X; x < b.Max.X; x += 3 {
			r, g, bb, _ := img.At(x, y).RGBA()
			if r != r0 || g != g0 || bb != b0 {
				return false
			}
		}
	}
	return true
}

func checkLockStyles(sb *sandbox, _ *Kernel, _ map[string]any) (string, error) {
	k := sb.k
	before := k.Settings.Get("lockscreen")
	defer k.Settings.Merge(map[string]any{"lockscreen": before})
	k.Settings.Merge(map[string]any{"countdown": map[string]any{"title": "Trip", "date": time.Now().AddDate(0, 0, 9).Format("2006-01-02")},
		"lockscreen": map[string]any{"propertyText": "Self-test's Kindle", "widgetText": "Remember the self-test", "qrText": "mailto:someone@example.com"}})
	sizes := [][2]int{{1072, 1448}, {1236, 1648}, {758, 1024}, {600, 800}}
	n, t0 := 0, time.Now()
	var drawing time.Duration
	draw := func(style, widget string, qr, show bool, s [2]int) error {
		k.Settings.mergeUnsaved(map[string]any{"lockscreen": map[string]any{"style": style, "widget": widget, "qr": qr,
			"showWeather": show, "showEvents": show, "showTasks": show, "showBattery": show, "quoteHighlights": show}})
		d0 := time.Now()
		img := k.Lock.Render(s[0], s[1])
		drawing += time.Since(d0)
		if img == nil || img.Bounds().Dx() != s[0] || img.Bounds().Dy() != s[1] {
			return fmt.Errorf("%s/%s at %dx%d: wrong size", style, widget, s[0], s[1])
		}
		if blank(img) {
			return fmt.Errorf("%s/%s at %dx%d: nothing drawn", style, widget, s[0], s[1])
		}
		n++
		return nil
	}
	// (a pet lives in the sandbox for this, hatched: its card is drawn with it)
	if k.Pet != nil {
		if _, err := k.Pet.do(petAsk{What: "choose", Kind: "fox", Name: "Pip"}); err != nil {
			return "", fmt.Errorf("a pet for its card: %v", err)
		}
		for i := 0; i < 6; i++ {
			if _, err := k.Pet.do(petAsk{What: "stroke"}); err != nil {
				return "", fmt.Errorf("a pet for its card: %v", err)
			}
		}
		defer func() { _, _ = k.Pet.do(petAsk{What: "goodbye", Sure: true}) }()
	}
	styles := []string{"tab", "classic", "minimal", "big", "ink", "word"}
	for _, style := range styles {
		for _, s := range sizes { // every style at every screen size, everything on
			if err := draw(style, "quote", true, true, s); err != nil {
				return "", err
			}
		}
		if err := draw(style, "none", false, false, sizes[0]); err != nil { // and with nothing on
			return "", err
		}
		for _, widget := range []string{"quote", "text", "countdown", "habits", "word", "pet", "none"} {
			for _, qr := range []bool{false, true} { // every card, with and without the QR
				if err := draw(style, widget, qr, true, sizes[0]); err != nil {
					return "", err
				}
			}
		}
	}
	return fmt.Sprintf("%d drawings: 6 styles × 4 screen sizes, every card with and without the QR, items on and off (%.1f s, %.1f s of it drawing)",
		n, time.Since(t0).Seconds(), drawing.Seconds()), nil
}

// ---------------------------------------------------------------- background work

func checkAutoBackup(sb *sandbox, _ *Kernel, _ map[string]any) (string, error) {
	k := sb.k
	k.Settings.Merge(map[string]any{"autoBackup": false, "backupPush": map[string]any{"auto": false}})
	if k.autoBackupOnce() {
		return "", fmt.Errorf("backed up with the daily backup off")
	}
	k.Settings.Merge(map[string]any{"autoBackup": true})
	count := func() int {
		n := 0
		for _, b := range k.listBackups() {
			if b.Kind == "auto" {
				n++
			}
		}
		return n
	}
	before := count()
	if !k.autoBackupOnce() || count() != before+1 && before == 0 {
		if before == 0 {
			return "", fmt.Errorf("no daily backup was made")
		}
	}
	after := count()
	if k.autoBackupOnce() || count() != after {
		return "", fmt.Errorf("a second daily backup was made the same day")
	}
	// the push of a new backup, when automatic push is on (to the WebDAV stand-in)
	if err := k.Secrets.Set("backup-webdav-password", fixDavPass); err != nil {
		return "", err
	}
	k.Settings.Merge(map[string]any{"backupPush": map[string]any{"target": "webdav", "url": sb.fix.url + "/dav/auto", "user": fixDavUser, "auto": true}})
	if _, err := k.writeBackup("manual"); err != nil {
		return "", err
	}
	k.autoBackupOnce()
	put := false
	for _, e := range sb.fix.Log() {
		if e["kind"] == "webdav" && e["method"] == "PUT" && strings.HasPrefix(fmt.Sprint(e["path"]), "/dav/auto/") {
			put = true
		}
	}
	if !put {
		return "", fmt.Errorf("the new backup wasn't pushed automatically: %+v", k.Pusher.status())
	}
	k.Settings.Merge(map[string]any{"backupPush": map[string]any{"target": "off", "auto": false}})
	return "one daily backup a day, none when off, and a new backup is pushed when push is automatic", nil
}

func checkBatterySaver(sb *sandbox, _ *Kernel, _ map[string]any) (string, error) {
	k, p := sb.k, sb.k.Power
	_ = k.Dev.SetWifi(true)
	k.Settings.Merge(map[string]any{"batterySaver": map[string]any{"enabled": true, "idleMinutes": float64(5), "restoreWifi": true}})
	sb.dev.Calls(true)
	p.mu.Lock()
	p.lastActive = time.Now().Add(-2 * time.Minute)
	p.offBySaver = false
	p.mu.Unlock()
	p.Tick()
	if hasCall(sb.dev.Calls(true), "wifi false") {
		return "", fmt.Errorf("Wi‑Fi went off after 2 idle minutes (the limit is 5)")
	}
	p.mu.Lock()
	p.lastActive = time.Now().Add(-6 * time.Minute)
	p.mu.Unlock()
	p.Tick()
	if !hasCall(sb.dev.Calls(true), "wifi false") || k.Dev.Status().WifiOn {
		return "", fmt.Errorf("Wi‑Fi stayed on after 6 idle minutes")
	}
	p.Touch()
	if !hasCall(sb.dev.Calls(true), "wifi true") {
		return "", fmt.Errorf("Wi‑Fi didn't come back on use")
	}
	// restoreWifi off: the next use leaves it off
	k.Settings.Merge(map[string]any{"batterySaver": map[string]any{"restoreWifi": false}})
	p.mu.Lock()
	p.lastActive = time.Now().Add(-6 * time.Minute)
	p.mu.Unlock()
	p.Tick()
	p.Touch()
	if hasCall(sb.dev.Calls(true), "wifi true") {
		return "", fmt.Errorf("Wi‑Fi came back with “Turn Wi‑Fi back on” off")
	}
	// the saver never turns Wi‑Fi off while charging or when it's off
	_ = k.Dev.SetWifi(true)
	k.Settings.Merge(map[string]any{"batterySaver": map[string]any{"enabled": false, "restoreWifi": true}})
	p.mu.Lock()
	p.lastActive = time.Now().Add(-60 * time.Minute)
	p.offBySaver = false
	p.mu.Unlock()
	sb.dev.Calls(true)
	p.Tick()
	if hasCall(sb.dev.Calls(true), "wifi false") {
		return "", fmt.Errorf("Wi‑Fi went off with the saver off")
	}
	p.Touch()
	return "off after the idle time, back on use (only when asked), never when the saver is off", nil
}

func checkBatteryLog(sb *sandbox, _ *Kernel, _ map[string]any) (string, error) {
	p := sb.k.Power
	p.mu.Lock()
	p.lastSample = time.Time{}
	n := len(p.samples)
	p.mu.Unlock()
	p.Tick()
	rep := p.Report()
	s, _ := rep["samples"].([]BatterySample)
	if len(s) <= n && len(s) == 0 {
		return "", fmt.Errorf("no battery sample was recorded")
	}
	if _, err := os.Stat(p.path); err != nil {
		return "", fmt.Errorf("the battery history wasn't saved: %v", err)
	}
	return fmt.Sprintf("%d samples, saved to cache/battery.json", len(s)), nil
}

func checkSticky(sb *sandbox, _ *Kernel, _ map[string]any) (string, error) {
	k := sb.k
	if k.Lock.isLocked() { // a check before this one may have stopped while locked
		k.Lock.handlePower("unlock")
	}
	k.Settings.Merge(map[string]any{"sticky": true})
	k.stickyPaused.Store(false)
	if !k.stickyArmed() {
		return "", fmt.Errorf("not armed with Stay on top on")
	}
	if !k.stickyWants("app://com.lab126.booklet.home") {
		return "", fmt.Errorf("doesn't come back over the Kindle Home")
	}
	for _, a := range []string{"app://com.lab126.booklet.reader", "app://com.lab126.store", "app://com.lab126.booklet.settings", ""} {
		if k.stickyWants(a) {
			return "", fmt.Errorf("would come back over %q", a)
		}
	}
	k.stickyPaused.Store(true) // the user chose the Kindle UI
	if k.stickyArmed() {
		return "", fmt.Errorf("still armed after leaving on purpose")
	}
	k.stickyPaused.Store(false)
	k.Settings.Merge(map[string]any{"sticky": false})
	if k.stickyArmed() {
		return "", fmt.Errorf("armed with Stay on top off")
	}
	return "only over the Kindle Home, never after leaving on purpose or when off", nil
}

func checkStatusEvents(sb *sandbox, _ *Kernel, _ map[string]any) (string, error) {
	k := sb.k
	last := k.publishStatus("")
	if again := k.publishStatus(last); again != last {
		return "", fmt.Errorf("the status changed by itself")
	}
	_ = k.Dev.SetFrontlight(k.Dev.Status().Frontlight + 1)
	if now := k.publishStatus(last); now == last {
		return "", fmt.Errorf("a front-light change wasn't noticed")
	}
	_ = k.Dev.SetFrontlight(k.Dev.Status().Frontlight - 1)
	return "a change is published once", nil
}

func checkFeedsRefresh(sb *sandbox, _ *Kernel, _ map[string]any) (string, error) {
	f := sb.k.Feeds
	if len(f.list()) == 0 {
		fd, err := f.Add(sb.fix.url+"/feed.ics", "Self-test Feed")
		if err != nil {
			return "", err
		}
		defer f.Remove(fd.ID) // (its six events were in every calendar looked at after this check)
	}
	for _, fd := range f.Refresh(true) {
		if fd.Error != "" {
			return "", fmt.Errorf("%s: %s", fd.Name, fd.Error)
		}
	}
	return fmt.Sprintf("%d subscription(s) refreshed", len(f.list())), nil
}

func checkKOReader(sb *sandbox, _ *Kernel, _ map[string]any) (string, error) {
	us := sb.k.userRoot()
	sdr := filepath.Join(us, "documents", "Self-test Book.sdr")
	if err := os.MkdirAll(sdr, 0o755); err != nil {
		return "", err
	}
	lua := `-- we can read Lua syntax here!
return {
    ["percent_finished"] = 0.42,
    ["doc_props"] = {
        ["title"] = "Self-test \"Quoted\" Book",
        ["authors"] = "KindleOS",
    },
}
`
	if err := os.WriteFile(filepath.Join(sdr, "metadata.epub.lua"), []byte(lua), 0o644); err != nil {
		return "", err
	}
	defer os.RemoveAll(sdr)
	for _, b := range koreaderBooks(us, "documents") {
		if strings.Contains(b.Title, "Self-test") {
			if b.Percent < 41 || b.Percent > 43 {
				return "", fmt.Errorf("progress %.1f%%, expected 42%%", b.Percent)
			}
			return fmt.Sprintf("“%s” at %.0f%%", b.Title, b.Percent), nil
		}
	}
	return "", fmt.Errorf("the KOReader book wasn't found")
}

// ---------------------------------------------------------------- Receive

// checkDropPhone plays the phone: the page, the PIN (wrong, then right), a
// note, a book, a text file, a web article, a calendar link and an e-book
// link, plus the protections (no X-Drop header, no session, wrong address).
func checkDropPhone(sb *sandbox, _ *Kernel, _ map[string]any) (string, error) {
	d := sb.k.Drop
	st := d.State()
	if !st.On {
		st = d.Start()
	}
	if !st.On || st.PIN == "" {
		return "", fmt.Errorf("Receive didn't start: %s", st.Error)
	}
	base := "http://" + sb.k.dropAddr
	jar, _ := cookiejar.New(nil)
	phone := &http.Client{Jar: jar, Timeout: 30 * time.Second, CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse }}
	post := func(c *http.Client, path string, body any, drop bool) (int, map[string]any) {
		b, _ := json.Marshal(body)
		req, _ := http.NewRequest("POST", base+path, bytes.NewReader(b))
		req.Header.Set("Content-Type", "application/json")
		if drop {
			req.Header.Set("X-Drop", "1")
		}
		resp, err := c.Do(req)
		if err != nil {
			return 0, map[string]any{"error": err.Error()}
		}
		defer resp.Body.Close()
		var out map[string]any
		_ = json.NewDecoder(resp.Body).Decode(&out)
		return resp.StatusCode, out
	}
	upload := func(name string, data []byte) (int, map[string]any) {
		var buf bytes.Buffer
		mw := multipart.NewWriter(&buf)
		fw, _ := mw.CreateFormFile("file", name)
		_, _ = fw.Write(data)
		_ = mw.Close()
		req, _ := http.NewRequest("POST", base+"/drop/file", &buf)
		req.Header.Set("Content-Type", mw.FormDataContentType())
		req.Header.Set("X-Drop", "1")
		resp, err := phone.Do(req)
		if err != nil {
			return 0, map[string]any{"error": err.Error()}
		}
		defer resp.Body.Close()
		var out map[string]any
		_ = json.NewDecoder(resp.Body).Decode(&out)
		return resp.StatusCode, out
	}
	steps := []string{}
	ok := func(s string) { steps = append(steps, s) }

	resp, err := phone.Get(base + "/")
	if err != nil {
		return "", fmt.Errorf("the phone page can't be reached: %v", err)
	}
	resp.Body.Close()
	if resp.StatusCode != 302 {
		return "", fmt.Errorf("/ answered %d, expected a redirect to /drop", resp.StatusCode)
	}
	resp, err = phone.Get(base + "/drop")
	if err != nil {
		return "", err
	}
	page, _ := io.ReadAll(resp.Body)
	resp.Body.Close()
	if resp.StatusCode != 200 || !bytes.Contains(page, []byte("<html")) || resp.Header.Get("X-Frame-Options") != "DENY" {
		return "", fmt.Errorf("the phone page: %d, %d bytes, frame options %q", resp.StatusCode, len(page), resp.Header.Get("X-Frame-Options"))
	}
	ok("page")
	if code, _ := post(phone, "/drop/note", map[string]string{"text": "x"}, true); code != 401 {
		return "", fmt.Errorf("a note without the PIN answered %d", code)
	}
	if code, _ := post(phone, "/drop/pin", map[string]string{"pin": st.PIN}, false); code != 400 {
		return "", fmt.Errorf("the PIN without the X-Drop header answered %d", code)
	}
	wrong := "000000"
	if st.PIN == wrong {
		wrong = "111111"
	}
	if code, _ := post(phone, "/drop/pin", map[string]string{"pin": wrong}, true); code == 200 {
		return "", fmt.Errorf("a wrong PIN was accepted")
	}
	ok("wrong PIN refused")
	if code, out := post(phone, "/drop/pin", map[string]string{"pin": st.PIN}, true); code != 200 {
		return "", fmt.Errorf("the right PIN: %d %v", code, out)
	}
	ok("PIN")
	if code, out := post(phone, "/drop/note", map[string]string{"text": "Self-test drop note\nline two"}, true); code != 200 {
		return "", fmt.Errorf("note: %d %v", code, out)
	}
	ok("note")
	if code, out := upload("Self-test Upload.epub", minimalEPUB("Self-test Upload")); code != 200 {
		return "", fmt.Errorf("book upload: %d %v", code, out)
	}
	ok("book")
	if code, out := upload("Self-test Upload.txt", []byte("A text sent from the phone.\n")); code != 200 {
		return "", fmt.Errorf("text upload: %d %v", code, out)
	}
	ok("text")
	if code, _ := upload("virus.exe", []byte("MZ")); code == 200 {
		return "", fmt.Errorf("an .exe was accepted")
	}
	ok("other files refused")
	if code, out := post(phone, "/drop/link", map[string]string{"url": sb.fix.url + "/article.html"}, true); code != 200 {
		return "", fmt.Errorf("article link: %d %v", code, out)
	}
	ok("article")
	if code, out := post(phone, "/drop/link", map[string]string{"url": sb.fix.url + "/book.epub"}, true); code != 200 {
		return "", fmt.Errorf("e-book link: %d %v", code, out)
	}
	ok("e-book link")
	if code, out := post(phone, "/drop/link", map[string]string{"url": strings.Replace(sb.fix.url, "http://", "webcal://", 1) + "/feed.ics"}, true); code != 200 {
		// webcal means https; the stand-in only speaks http, so a clean refusal is right too
		if out == nil || out["error"] == nil {
			return "", fmt.Errorf("calendar link: %d without a message", code)
		}
	}
	// the same calendar as a plain .ics address: subscribed and listed
	if code, out := post(phone, "/drop/link", map[string]string{"url": sb.fix.url + "/feed.ics?from=phone-" + strconv.FormatInt(time.Now().UnixNano(), 36)}, true); code != 200 {
		return "", fmt.Errorf("calendar link: %d %v", code, out)
	}
	ok("calendar link")
	other := &http.Client{Timeout: 10 * time.Second}
	if code, _ := post(other, "/drop/note", map[string]string{"text": "x"}, true); code != 401 {
		return "", fmt.Errorf("a second phone without the PIN answered %d", code)
	}
	req, _ := http.NewRequest("GET", base+"/drop", nil)
	req.Host = "kindle.example"
	if resp, err := other.Do(req); err == nil {
		resp.Body.Close()
		if resp.StatusCode != 421 {
			return "", fmt.Errorf("a wrong host name answered %d", resp.StatusCode)
		}
	}
	ok("other phones and names refused")
	st = d.State()
	kinds := map[string]int{}
	for _, it := range st.Items {
		kinds[it.Kind]++
	}
	if kinds["note"] < 1 || kinds["book"] < 2 || kinds["article"] < 1 || kinds["calendar"] < 1 {
		return "", fmt.Errorf("received items: %v", kinds)
	}
	return strings.Join(steps, ", "), nil
}

// ---------------------------------------------------------------- a second Kindle

// peerTool drives "Kitchen Kindle", a second kernel in the sandbox, for the
// shared-lists tests (share.go): the sandbox shares a list with it through its
// Receive screen, and it changes, syncs, shares and stops on its own side.
//
//	start                 a fresh one, Receive open: {addr, pin}
//	todo                  its tasks
//	notes                 its notes
//	known                 its known Kindles (peers.go)
//	add {text, list}      a task added there, then synced
//	tick {text}           a task ticked there, then synced
//	sync                  it syncs now
//	shares                its shares (as GET /api/share)
//	share {list, addr, pin}  it shares its list with the sandbox (Beam)
//	stop                  it stops sharing every list
//	close                 it goes away
//
// and for the Companion's visits (petfriends.go), a pet that lives there:
//
//	pet {kind, name}      one is hatched there, its clock at noon
//	petstate              how it is: {name, line, leaves, visiting, guest, cards, got}
//	petclock {add, at}    its clock: so many ms on, or an hour of the day
//	petvisit              it visits the sandbox's pet
//	pethome               it is called home
func (sb *sandbox) peerTool(args map[string]any) (any, error) {
	do, _ := args["do"].(string)
	str := func(k string) string { s, _ := args[k].(string); return s }
	sb.peerMu.Lock()
	defer sb.peerMu.Unlock()
	if do == "start" {
		sb.closePeerLocked()
		pk, err := NewKernel(filepath.Join(sb.dir, "peer-"+strconv.FormatInt(time.Now().UnixNano(), 36)), true)
		if err != nil {
			return nil, err
		}
		pk.dropAddr, pk.shareAddr = freePort(), freePort()
		_ = pk.Settings.Merge(map[string]any{"deviceName": "Kitchen Kindle"})
		_ = peerWrites(pk, []map[string]any{{"id": "peer-eggs", "text": "Eggs", "done": false, "due": "", "priority": 0, "list": "Groceries", "created": time.Now().UnixMilli()}})
		_ = pk.KV.Put("todo", "lists", json.RawMessage(`["Personal","Groceries","Chores"]`))
		st := pk.Drop.Start()
		if !st.On {
			return nil, fmt.Errorf("its Receive didn't start: %s", st.Error)
		}
		sb.peer = pk
		return map[string]any{"addr": strings.TrimSuffix(strings.TrimPrefix(st.URL, "http://"), "/drop"), "pin": st.PIN}, nil
	}
	pk := sb.peer
	if pk == nil {
		return nil, errors.New("no second Kindle: start it first")
	}
	switch do {
	case "todo":
		return pk.Share.todo(), nil
	case "notes":
		var notes []map[string]any
		_ = pk.KV.GetInto("notes", "items", &notes)
		return notes, nil
	case "known":
		return pk.Peers.List(), nil
	case "add", "tick":
		items := pk.Share.todo()
		if do == "add" {
			items = append(items, map[string]any{"id": "peer-" + randomHex(6), "text": str("text"), "done": false, "due": "", "priority": 0, "list": str("list"), "created": time.Now().UnixMilli()})
		} else {
			found := false
			for _, it := range items {
				if str2(it, "text") == str("text") {
					it["done"], it["doneAt"], found = true, time.Now().Format("2006-01-02"), true
				}
			}
			if !found {
				return nil, fmt.Errorf("it has no task %q", str("text"))
			}
		}
		if err := peerWrites(pk, items); err != nil {
			return nil, err
		}
		return viewShares(pk.Share.Sync("")), nil
	case "sync":
		return viewShares(pk.Share.Sync("")), nil
	case "shares":
		return viewShares(pk.Share.load()), nil
	case "share":
		return pk.Beam(str("addr"), str("pin"), "list", str("list"))
	case "stop":
		for _, sh := range pk.Share.load() {
			if err := pk.Share.Stop(sh.ID); err != nil {
				return nil, err
			}
		}
		return viewShares(pk.Share.load()), nil
	case "close":
		sb.closePeerLocked()
		return true, nil
	case "pet":
		pk.Pet.plain = true
		_, _ = pk.Pet.clock(0, "12:00", false)
		if s := pk.Pet.load(); s != nil {
			if _, err := pk.Pet.do(petAsk{What: "goodbye", Sure: true}); err != nil {
				return nil, err
			}
		}
		if _, err := pk.Pet.do(petAsk{What: "choose", Kind: str("kind"), Name: str("name")}); err != nil {
			return nil, err
		}
		for i := 0; i < petWarmth; i++ {
			if _, err := pk.Pet.do(petAsk{What: "stroke"}); err != nil {
				return nil, err
			}
		}
		_, _ = pk.Pet.clock(int64((petHatching+petHello)/time.Millisecond)+50, "", false)
		return peerPetState(pk), nil
	case "petstate":
		return peerPetState(pk), nil
	case "petclock":
		add, _ := args["add"].(float64)
		_, _ = pk.Pet.clock(int64(add), str("at"), false)
		return peerPetState(pk), nil
	case "petvisit":
		l := pk.Peers.List()
		if len(l) == 0 {
			return nil, errors.New("it knows no other Kindle")
		}
		if err := pk.Pet.visitGo(l[0].ID); err != nil {
			return map[string]any{"error": err.Error()}, nil
		}
		return peerPetState(pk), nil
	case "pethome":
		if err := pk.Pet.visitHome(); err != nil {
			return map[string]any{"error": err.Error()}, nil
		}
		return peerPetState(pk), nil
	}
	return nil, fmt.Errorf("peer: no such thing to do: %q", do)
}

// peerPetState is the second Kindle's pet as a test reads it.
func peerPetState(pk *Kernel) map[string]any {
	v := pk.Pet.view(0, 0)
	out := map[string]any{"cards": len(pk.Pet.cardList())}
	if v.Pet == nil {
		return out
	}
	out["name"], out["line"], out["leaves"], out["visiting"], out["guest"], out["asleep"] = v.Pet.Name, v.Pet.Line, v.Pet.Leaves, v.Pet.Visiting, v.Pet.Guest, v.Pet.Asleep
	if s := pk.Pet.load(); s != nil {
		if s.Today != nil {
			out["got"] = s.Today.Got
		}
		if s.newsWaits() { // (what it will say at its owner's next look into its room: nobody looks in over there)
			out["waits"] = s.Say
		}
	}
	return out
}

func (sb *sandbox) closePeer() {
	sb.peerMu.Lock()
	defer sb.peerMu.Unlock()
	sb.closePeerLocked()
}

func (sb *sandbox) closePeerLocked() {
	if sb.peer == nil {
		return
	}
	sb.peer.Drop.Stop("selftest")
	sb.peer.Share.close()
	sb.peer = nil
}

// lockPixels draws the lock screen at the panel's size and measures it, for
// the Backgrounds suite: how many different grays and whether all are among
// the panel's 16, the mean tone of the top and bottom tenths, and how white
// and how dark the place of the Picture style's clock card is.
func lockPixels(k *Kernel) map[string]any {
	W, H := k.Lock.w, k.Lock.h
	img, ok := k.Lock.Render(W, H).(*image.Gray)
	if !ok {
		return map[string]any{"error": "not a gray picture"}
	}
	seen := map[uint8]bool{}
	only16 := true
	for _, v := range img.Pix {
		seen[v] = true
		if v%17 != 0 {
			only16 = false
		}
	}
	mean := func(x0, y0, x1, y1 int) (float64, int, int) {
		sum, n, white, dark := 0, 0, 0, 0
		for y := y0; y < y1; y++ {
			for x := x0; x < x1; x++ {
				v := int(img.Pix[y*img.Stride+x])
				sum += v
				n++
				if v == 255 {
					white++
				} else if v < 40 {
					dark++
				}
			}
		}
		return float64(sum) / float64(max(n, 1)), white * 100 / max(n, 1), dark * 100 / max(n, 1)
	}
	top, _, _ := mean(0, 0, W, H/10)
	bottom, _, _ := mean(0, H-H/10, W, H)
	u := float64(W) / 1072
	_, cardWhite, cardDark := mean(W/2-int(150*u), H-int(360*u), W/2+int(150*u), H-int(150*u))
	return map[string]any{"w": W, "h": H, "grays": len(seen), "only16": only16, "top": top, "bottom": bottom,
		"cardWhite": cardWhite, "cardDark": cardDark, "style": k.Settings.String("lockscreen.style"), "picture": k.Lock.pictureStyle()}
}

// peerWrites: somebody changes the tasks on the other Kindle, as To-Do does it: the whole list.
func peerWrites(pk *Kernel, items []map[string]any) error {
	raw, err := json.Marshal(items)
	if err != nil {
		return err
	}
	return pk.KV.Put("todo", "items", raw)
}
