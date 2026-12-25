package main

// Remote testing: Claude, on the paired computer, tests this Kindle.
//
// With Remote testing on (Self-test › Remote testing; never in the Kids
// profile), the kernel long-polls the paired kosbridge for work (GET
// <bridge>/lab/next), does it and posts the result (POST <bridge>/lab/result).
// The Kindle asks and the computer answers, so nothing listens on the Kindle
// and its firewall doesn't matter; over USB (USBNetwork) the same protocol
// runs on the USB link. The bridge takes commands only from its own computer
// (`kosbridge lab …`, see bridge/lab.go). It turns itself off after four
// hours; while it is on the Kindle stays awake and the battery saver leaves
// the Wi‑Fi alone. Every command is written to kosd.log.
//
//	GET  /api/lab         {on, until, paired, kids, count, last, at, error, build}
//	POST /api/lab         {on}: turn Remote testing on (for 4 hours) or off
//	POST /api/lab/reply   {rid, ok, data, error}: the shell's answer to a
//	                      "lab" event (it drives the screen for the lab)
//
// Commands: facts, log, kv, screenshot, shell, touch, swipe, lock, wake,
// device, jobs, stock, install, restart. See labDo.

import (
	"bytes"
	"compress/gzip"
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"log"
	"net/http"
	"net/url"
	"os"
	"os/exec"
	"path"
	"path/filepath"
	"sort"
	"strconv"
	"strings"
	"sync"
	"time"
)

const (
	labLasts     = 4 * time.Hour
	labShellWait = 30 * time.Second
	labMaxFile   = 64 << 20
)

type labReply struct {
	OK    bool            `json:"ok"`
	Data  json.RawMessage `json:"data"`
	Error string          `json:"error"`
}

type Lab struct {
	k       *Kernel
	mu      sync.Mutex
	replies map[string]chan labReply
	seq     int
	count   int    // commands done since it was turned on
	last    string // the last command
	at      int64
	err     string
	awake   bool
	client  *http.Client
	runID   string // this kosd, for the bridge; had: the last job it handed over
	had     string
	// napUntil: after "lock wake=", the lab lets the Kindle sleep until then
	napUntil time.Time
	joinWay  int       // rejoin: the next way of asking,
	joinAt   time.Time // and when it asked last
}

var labRetry = 3 * time.Second // until a result that didn't get through is sent again

func NewLab(k *Kernel) *Lab {
	return &Lab{k: k, replies: map[string]chan labReply{}, client: &http.Client{Timeout: 70 * time.Second}}
}

// until is when Remote testing turns itself off (0: it is off).
func (l *Lab) until() int64 {
	if !l.k.Settings.Bool("lab.on", false) {
		return 0
	}
	return int64(l.k.Settings.Float("lab.until"))
}

// active: on, not run out, not in the Kids profile, and paired.
func (l *Lab) active() bool {
	if l == nil {
		return false
	}
	u := l.until()
	if u == 0 || time.Now().UnixMilli() >= u || l.k.kidsOn() {
		return false
	}
	tok, _ := l.k.Secrets.Get(bridgeSecret).(string)
	return tok != "" && l.k.bridgeURL() != ""
}

func (l *Lab) setOn(on bool) error {
	if on {
		if l.k.kidsOn() {
			return errors.New("not in the Kids profile")
		}
		tok, _ := l.k.Secrets.Get(bridgeSecret).(string)
		if tok == "" || l.k.bridgeURL() == "" {
			return errors.New("Pair with kosbridge first: open Claude")
		}
	}
	until := int64(0)
	if on {
		until = time.Now().Add(labLasts).UnixMilli()
	}
	patch := map[string]any{"lab": map[string]any{"on": on, "until": until}}
	if err := l.k.Settings.Merge(patch); err != nil {
		return err
	}
	l.mu.Lock()
	if on {
		l.count, l.err = 0, ""
	}
	l.mu.Unlock()
	log.Printf("lab: remote testing %s", map[bool]string{true: "on for 4 hours", false: "off"}[on])
	l.k.Events.Publish("settings", patch)
	l.hold(on)
	return nil
}

// hold keeps the Kindle awake (and the saver off the Wi‑Fi) while on.
func (l *Lab) hold(on bool) {
	l.mu.Lock()
	changed := l.awake != on
	l.awake = on
	l.mu.Unlock()
	if changed {
		l.k.Awake("lab", on)
	}
}

func (l *Lab) status() map[string]any {
	tok, _ := l.k.Secrets.Get(bridgeSecret).(string)
	l.mu.Lock()
	defer l.mu.Unlock()
	u := l.until()
	return map[string]any{"on": u > 0 && time.Now().UnixMilli() < u, "until": u, "paired": tok != "" && l.k.bridgeURL() != "",
		"bridge": l.k.bridgeURL(), "kids": l.k.kidsOn(), "count": l.count, "last": l.last, "at": l.at, "error": l.err, "build": l.k.build()}
}

// build is the id of the build the lab installed last ("" for one copied by hand).
func (k *Kernel) build() string {
	b, _ := os.ReadFile(filepath.Join(k.Root, "BUILD"))
	return strings.TrimSpace(string(b))
}

// ------------------------------------------------------------ the loop

func (l *Lab) request(method, p string, body any, out any) (int, error) {
	var rd io.Reader
	if body != nil {
		b, err := json.Marshal(body)
		if err != nil {
			return 0, err
		}
		rd = bytes.NewReader(b)
	}
	req, err := http.NewRequest(method, l.k.bridgeURL()+p, rd)
	if err != nil {
		return 0, err
	}
	tok, _ := l.k.Secrets.Get(bridgeSecret).(string)
	req.Header.Set("X-Bridge-Token", tok)
	req.Header.Set("Content-Type", "application/json")
	resp, err := l.client.Do(req)
	if err != nil {
		l.k.bridgeFailed() // enough of these and kosd looks for it (bridgefind.go)
		return 0, errors.New("can’t reach kosbridge: is the computer awake and the bridge running?")
	}
	defer resp.Body.Close()
	l.k.bridgeOK()
	if resp.StatusCode == 401 || resp.StatusCode == 403 {
		return resp.StatusCode, errors.New("kosbridge no longer accepts this Kindle: pair again")
	}
	if resp.StatusCode == 404 && strings.HasPrefix(p, "/lab/next") {
		return 404, errors.New("this kosbridge has no remote testing: update it on the computer")
	}
	if resp.StatusCode != 200 {
		var e struct{ Error string }
		_ = json.NewDecoder(io.LimitReader(resp.Body, 1<<16)).Decode(&e)
		if resp.StatusCode != 204 && e.Error == "" {
			e.Error = fmt.Sprintf("kosbridge answered %d", resp.StatusCode)
		}
		if e.Error != "" {
			return resp.StatusCode, errors.New(e.Error)
		}
		return resp.StatusCode, nil
	}
	if out == nil {
		return 200, nil
	}
	if raw, ok := out.(*[]byte); ok {
		*raw, err = io.ReadAll(io.LimitReader(resp.Body, labMaxFile))
		return 200, err
	}
	return 200, json.NewDecoder(io.LimitReader(resp.Body, labMaxFile)).Decode(out)
}

type labJob struct {
	ID   string         `json:"id"`
	Cmd  string         `json:"cmd"`
	Args map[string]any `json:"args"`
}

// labOut is a command's result; File is sent as base64 (a screenshot).
type labOut struct {
	ID    string `json:"id"`
	OK    bool   `json:"ok"`
	Error string `json:"error,omitempty"`
	Data  any    `json:"data,omitempty"`
	File  []byte `json:"file,omitempty"`
	Name  string `json:"name,omitempty"`
}

// Run asks the bridge for work while Remote testing is on.
func (l *Lab) Run() { l.RunCtx(context.Background()) }

// RunCtx is Run until ctx ends (a self-test sandbox's lab).
func (l *Lab) RunCtx(ctx context.Context) {
	for ctx.Err() == nil {
		if !l.active() {
			if u := l.until(); u > 0 && time.Now().UnixMilli() >= u || u > 0 && l.k.kidsOn() {
				_ = l.setOn(false)
			}
			l.hold(false)
			sleepCtx(ctx, 2*time.Second)
			continue
		}
		l.mu.Lock()
		napping := time.Now().Before(l.napUntil)
		l.mu.Unlock()
		l.hold(!napping)
		start := time.Now()
		l.Once()
		if time.Since(start) < time.Second {
			sleepCtx(ctx, time.Second) // a bridge that answers at once is never asked in a tight loop
		}
	}
	l.hold(false)
}

func sleepCtx(ctx context.Context, d time.Duration) {
	select {
	case <-ctx.Done():
	case <-time.After(d):
	}
}

// rejoin: woken from its nap by the clock, a locked Kindle is held awake for the
// lab, but it is on no network until somebody presses the button, and nobody
// answered for half an hour (on the Kindle, 25 Dec 2026). So the lab asks for
// the network itself, another way each time, as "Stay online while locked" does.
func (l *Lab) rejoin() {
	l.mu.Lock()
	wait, way := time.Now().Before(l.napUntil) || time.Since(l.joinAt) < onlineAsk, l.joinWay
	l.mu.Unlock()
	if wait || !l.active() || !l.k.Lock.isSaver() || l.k.online.busy() || !l.k.Dev.Status().WifiOn {
		return
	}
	l.mu.Lock()
	l.joinWay, l.joinAt = (way+1)%joinWays, time.Now()
	l.mu.Unlock()
	log.Printf("lab: locked and nobody answers: joining the Wi-Fi, way %d: %v", way, l.k.Dev.JoinWifi(way))
}

// Once reports a finished install, then asks for one job and does it.
func (l *Lab) Once() {
	l.reportInstall()
	var job labJob
	dev := url.QueryEscape(l.k.Settings.String("deviceName"))
	l.mu.Lock()
	if l.runID == "" {
		l.runID = strconv.FormatInt(time.Now().UnixNano(), 36)
	}
	had := "&run=" + l.runID + "&had=" + url.QueryEscape(l.had)
	l.mu.Unlock()
	code, err := l.request("GET", "/lab/next?wait=25&device="+dev+had, nil, &job)
	if err != nil {
		l.mu.Lock()
		l.err = err.Error()
		l.mu.Unlock()
		l.rejoin()
		time.Sleep(5 * time.Second)
		return
	}
	l.mu.Lock()
	l.err = ""
	l.mu.Unlock()
	if code == 204 || job.ID == "" {
		return
	}
	l.mu.Lock()
	l.had = job.ID
	l.mu.Unlock()
	out := l.Do(job)
	for try := 1; ; try++ { // the network drops now and then
		_, err := l.request("POST", "/lab/result", out, nil)
		if err == nil {
			return
		}
		if try == 3 {
			log.Printf("lab: %s: the result didn't reach kosbridge: %v", job.Cmd, err)
			return
		}
		time.Sleep(labRetry)
	}
}

// Do runs one command (logged) and returns its result.
func (l *Lab) Do(job labJob) labOut {
	args := job.Args
	if args == nil {
		args = map[string]any{}
	}
	log.Printf("lab: %s %s", job.Cmd, labArgsLog(args))
	start := time.Now()
	data, file, err := l.labDo(job, args)
	out := labOut{ID: job.ID, OK: err == nil, Data: data, File: file}
	if err != nil {
		out.Error = err.Error()
		log.Printf("lab: %s failed: %v", job.Cmd, err)
	}
	if file != nil {
		out.Name = "screen.png"
	}
	l.mu.Lock()
	l.count++
	l.last, l.at = job.Cmd, time.Now().UnixMilli()
	l.mu.Unlock()
	l.k.Events.Publish("lab", map[string]any{"cmd": job.Cmd, "ms": time.Since(start).Milliseconds()})
	return out
}

// labArgsLog writes the arguments for the log, with typed text and code cut.
func labArgsLog(args map[string]any) string {
	keys := make([]string, 0, len(args))
	for k := range args {
		keys = append(keys, k)
	}
	sort.Strings(keys)
	var b strings.Builder
	for _, k := range keys {
		s := fmt.Sprint(args[k])
		if len(s) > 60 {
			s = s[:60] + "…"
		}
		fmt.Fprintf(&b, "%s=%q ", k, s)
	}
	return strings.TrimSpace(b.String())
}

func argStr(a map[string]any, k string) string { s, _ := a[k].(string); return s }
func argNum(a map[string]any, k string, def float64) float64 {
	if f, ok := a[k].(float64); ok {
		return f
	}
	return def
}

func (l *Lab) labDo(job labJob, a map[string]any) (any, []byte, error) {
	k := l.k
	switch job.Cmd {
	case "ping":
		return map[string]any{"pong": true}, nil, nil
	case "facts":
		return l.facts(), nil, nil
	case "log":
		s, err := tailFile(filepath.Join(k.Root, "logs", "kosd.log"), int(argNum(a, "lines", 200)))
		return map[string]any{"text": s}, nil, err
	case "kv":
		app, key := argStr(a, "app"), argStr(a, "key")
		raw, err := k.KV.Get(app, key)
		if err != nil {
			return nil, nil, err
		}
		var v any
		if len(raw) > 0 {
			_ = json.Unmarshal(raw, &v)
		}
		return map[string]any{"value": v}, nil, nil
	case "screenshot":
		p := filepath.Join(k.Root, "cache", "lab-shot.png")
		if err := k.grabScreen(p); err != nil {
			return nil, nil, err
		}
		defer os.Remove(p)
		b, err := os.ReadFile(p)
		if err != nil {
			return nil, nil, err
		}
		cap := map[string]any{"at": k.now().Format("2006-01-02 15:04:05"), "theme": k.Settings.String("theme"),
			"textScale": k.Settings.Float("textScale"), "sim": k.Sim, "build": k.build()}
		// what is open, if the shell answers quickly
		if raw, err := l.shell(map[string]any{"op": "where"}, 3*time.Second); err == nil {
			var w map[string]any
			if json.Unmarshal(raw, &w) == nil {
				cap["app"], cap["title"] = w["app"], w["title"]
			}
		}
		return cap, b, nil
	case "shell":
		t := time.Duration(argNum(a, "timeout", 0)) * time.Second
		if t <= 0 || t > 5*time.Minute {
			t = labShellWait
		}
		raw, err := l.shell(a, t)
		var v any
		if len(raw) > 0 {
			_ = json.Unmarshal(raw, &v)
		}
		return v, nil, err
	case "touch", "swipe":
		return l.touch(job.Cmd, a)
	case "lipc":
		// read or set one lipc property, to try a Kindle switch from the
		// computer (FW 5.17's own services; the lab is on only when the
		// owner turned it on)
		if k.Sim {
			return nil, nil, errors.New("the simulator has no lipc")
		}
		svc, prop := argStr(a, "service"), argStr(a, "prop")
		if ev := argStr(a, "event"); svc != "" && ev != "" {
			// or send one event as that service does (the cover's magnet)
			out, err := run("lipc-send-event", svc, ev)
			r := map[string]any{"cmd": "lipc-send-event " + svc + " " + ev, "out": out}
			if err != nil {
				r["error"] = err.Error()
			}
			return r, nil, nil
		}
		if svc != "" && prop == "" {
			// only the service: what it has to read and to set, by its own list
			out, err := run("lipc-probe", "-v", svc)
			r := map[string]any{"cmd": "lipc-probe -v " + svc, "out": out}
			if err != nil {
				r["error"] = err.Error()
			}
			return r, nil, nil
		}
		if svc == "" {
			return nil, nil, errors.New("service= is needed, with prop=, event= or alone")
		}
		args := []string{"lipc-get-prop", svc, prop}
		if argStr(a, "type") == "str" {
			args = []string{"lipc-get-prop", "-s", svc, prop}
		}
		if v, ok := a["value"]; ok {
			args = []string{"lipc-set-prop"}
			if argStr(a, "type") == "int" {
				args = append(args, "-i")
			} else {
				args = append(args, "-s")
			}
			args = append(args, svc, prop, fmt.Sprint(v))
		}
		out, err := run(args[0], args[1:]...)
		r := map[string]any{"cmd": strings.Join(args, " "), "out": out}
		if err != nil {
			r["error"] = err.Error()
		}
		return r, nil, nil
	case "fresh":
		// ask the page to begin anew, as when it takes too much memory
		// (memwatch.go); must=1: with no way out
		do := "ask"
		if argNum(a, "must", 0) > 0 {
			do = "must"
		}
		mb := pageMB()
		k.memAsk(wall(), mb, do)
		return map[string]any{"asked": do, "pageMB": mb}, nil, nil
	case "crash":
		// crash the browser running KindleOS (SIGSEGV), to prove kosd brings
		// it back (crashwatch.go)
		pid, err := crashShell()
		if err != nil {
			return nil, nil, fmt.Errorf("no browser running KindleOS found: %v", err)
		}
		return map[string]any{"crashed": pid}, nil, nil
	case "syslog":
		// the Kindle's system log: why its browser ended (the shell crashed
		// twice in long self-test runs, 2026-12-18), the OOM killer, powerd
		if k.Sim {
			return nil, nil, errors.New("the simulator has no Kindle system log")
		}
		s, err := tailFile(sysRoot+"/var/log/messages", 5000)
		if back := int(argNum(a, "back", 0)); back > 0 {
			// an archived log (the Kindle rotates them into /var/local/log)
			s, err = archivedLog(back)
		}
		if err != nil {
			return nil, nil, err
		}
		n, match := int(argNum(a, "lines", 200)), strings.ToLower(argStr(a, "match"))
		lines := strings.Split(strings.TrimRight(s, "\n"), "\n")
		var keep []string
		for _, ln := range lines {
			if match == "" || strings.Contains(strings.ToLower(ln), match) {
				keep = append(keep, ln)
			}
		}
		if len(keep) > n {
			keep = keep[len(keep)-n:]
		}
		return map[string]any{"text": strings.Join(keep, "\n") + "\n"}, nil, nil
	case "jobs":
		// every program and Upstart job, for the list in stock.go; with name=
		// also that job's own file (read only)
		if k.Sim {
			p := newStockPretend(0)
			jobs, _ := p.Jobs()
			return map[string]any{"procs": p.Procs(), "jobs": jobs}, nil, nil
		}
		jobs, err := kindleStock{}.Jobs()
		out := map[string]any{"procs": procTable(), "jobs": jobs}
		if n := argStr(a, "name"); n != "" && validID(n) {
			b, err := os.ReadFile("/etc/upstart/" + n + ".conf")
			if err != nil {
				return nil, nil, err
			}
			return map[string]any{"text": string(b)}, nil, nil
		}
		return out, nil, err
	case "stock":
		// stop or start one of Amazon's programs by hand (stock.go)
		op := argStr(a, "op")
		if op == "" {
			op = "state"
		}
		v, err := k.Stock.Trial(op, argStr(a, "id"))
		return v, nil, err
	case "dns":
		// which DNS answer fails: kosd's own lookup and each server asked
		// directly, a few times (the router answered "no such host" at times)
		name := argStr(a, "name")
		if name == "" {
			name = "api.github.com"
		}
		return dnsProbe(name, int(argNum(a, "n", 4))), nil, nil
	case "cpu":
		ms := argNum(a, "ms", 3000)
		if ms < 200 || ms > 30000 {
			return nil, nil, errors.New("ms is between 200 and 30000")
		}
		if k.Sim {
			return nil, nil, errors.New("the simulator’s computer isn’t a Kindle")
		}
		v, err := cpuUse(time.Duration(ms) * time.Millisecond)
		return v, nil, err
	case "proc":
		pid := int(argNum(a, "pid", 0))
		if pid < 1 || k.Sim {
			return nil, nil, errors.New("pid= of a program on the Kindle is needed")
		}
		v, err := procLook(pid)
		return v, nil, err
	case "touchrec":
		// what a real finger sends, to calibrate the injected touches
		ms := argNum(a, "ms", 5000)
		if ms < 100 || ms > 30000 {
			return nil, nil, errors.New("ms is between 100 and 30000")
		}
		v, err := recordTouch(time.Duration(ms) * time.Millisecond)
		return v, nil, err
	case "lock":
		// always with a wake-up (60 s unless asked), or the lab couldn't come
		// back to a sleeping Kindle
		if argNum(a, "stay", 0) > 0 {
			// locked, but awake and on the Wi-Fi: what piles up on the lock
			// screen can be measured (24 Dec 2026). Held awake again once it is
			// locked, because a held Kindle doesn't lock.
			l.mu.Lock()
			l.napUntil = wall().Add(6 * time.Second)
			l.mu.Unlock()
			l.hold(false)
			time.Sleep(300 * time.Millisecond)
			err := k.Dev.Lock()
			for end := time.Now().Add(5 * time.Second); err == nil && !k.Lock.isLocked() && time.Now().Before(end); {
				time.Sleep(100 * time.Millisecond)
			}
			l.hold(true)
			return map[string]any{"locked": k.Lock.isLocked(), "stays": true}, nil, err
		}
		w := int(argNum(a, "wake", 60))
		if w < 10 {
			w = 10
		}
		if err := k.Dev.WakeIn(w); err != nil {
			return nil, nil, err
		}
		// let the Kindle really sleep until the wake-up (and a little after,
		// to photograph it). The hold is let go now, not on the lab's next
		// round: while it's on, powerd ignores the power button (seen on the
		// Kindle: "lock" left Home on screen)
		l.mu.Lock()
		l.napUntil = wall().Add(time.Duration(w+45) * time.Second)
		l.mu.Unlock()
		l.hold(false)
		time.Sleep(300 * time.Millisecond)
		if argNum(a, "online", 0) > 0 {
			go l.onlineSoon(k.Dev, time.Duration(argNum(a, "after", 45))*time.Second, time.Duration(argNum(a, "every", 0))*time.Second)
		}
		return map[string]any{"locked": true, "wake": w}, nil, k.Dev.Lock()
	case "wake":
		w, ok := k.Dev.(interface{ Wake() error })
		if !ok {
			return nil, nil, errors.New("this Kindle can’t be woken from here")
		}
		return map[string]any{"woken": true}, nil, w.Wake()
	case "device":
		return l.deviceChecks(a), nil, nil
	case "install":
		d, err := l.install(job.ID)
		return d, nil, err
	case "restart":
		if k.Sim {
			return nil, nil, errors.New("the simulator doesn’t restart itself")
		}
		if err := l.swap(job.ID, nil, k.build()); err != nil {
			return nil, nil, err
		}
		return map[string]any{"restarting": true}, nil, nil
	}
	return nil, nil, fmt.Errorf("no such command %q", job.Cmd)
}

// onlineSoon has "Stay online while locked" try at the first wake-up of this
// lock, not in half an hour: after so long, and then at this pace (0: its own).
// Each try is logged with the battery's charge: what it costs is the difference
// to a lock with no try in it. When one finds no network the lab couldn't come
// back until somebody pressed the button (it took the owner's hands, 25 Dec
// 2026): so it unlocks the Kindle itself, as they would.
func (l *Lab) onlineSoon(dev Device, after, every time.Duration) {
	k := l.k
	for end := time.Now().Add(20 * time.Second); !k.Lock.isLocked() && time.Now().Before(end); {
		time.Sleep(onlineStep / 10)
	}
	time.Sleep(onlineStep)
	k.online.mu.Lock()
	k.online.every = every
	if every == 0 {
		every = onlineEvery
	}
	k.online.last = wall().Add(onlineEarly + after - every)
	set := k.online.last
	k.online.mu.Unlock()
	log.Printf("lab: locked, the battery holds %s", chargeNow())
	for ; k.Lock.isLocked() && l.active(); time.Sleep(onlineStep) {
		k.online.mu.Lock()
		last, tried, missed := k.online.last, k.online.since.IsZero(), k.online.missed
		k.online.mu.Unlock()
		if !tried || last.Equal(set) {
			continue
		}
		set = last
		log.Printf("lab: a try, the battery holds %s", chargeNow())
		if w, ok := dev.(interface{ Wake() error }); ok && missed > 0 {
			log.Printf("lab: no Wi-Fi while locked: unlocking, or nobody could come back (%v)", w.Wake())
			return
		}
	}
}

// chargeNow is what the battery holds by Linux's own counter.
func chargeNow() string {
	for _, m := range powerSupplyFacts() {
		if c := m["charge_now"]; c != "" {
			return c + " µAh of " + m["charge_full"]
		}
	}
	return "?"
}

func (l *Lab) facts() map[string]any {
	k := l.k
	st := k.Dev.Status()
	return map[string]any{"version": Version, "build": k.build(), "sim": k.Sim, "status": st,
		"theme": k.Settings.String("theme"), "textScale": k.Settings.Float("textScale"), "kids": k.kidsOn(),
		"awake": k.awakeBy(), "until": l.until(), "device": k.Settings.String("deviceName"),
		"screen": k.screenSize(), "time": k.now().Format(time.RFC3339), "memory": memFacts(), "powerSupply": powerSupplyFacts()}
}

// screenSize is the panel's size in pixels (FBInk's view, or the framebuffer).
func (k *Kernel) screenSize() []int {
	if k.Sim {
		return []int{1072, 1448} // what the simulator's screenshot draws
	}
	if d, ok := k.Dev.(*KindleDevice); ok && d.fbink != "" {
		if out, err := run(d.fbink, "-e"); err == nil {
			var w, h int
			for _, f := range strings.FieldsFunc(out, func(r rune) bool { return r == ';' || r == '\n' }) {
				kv := strings.SplitN(strings.TrimSpace(f), "=", 2)
				if len(kv) == 2 && kv[0] == "viewWidth" {
					fmt.Sscan(kv[1], &w)
				}
				if len(kv) == 2 && kv[0] == "viewHeight" {
					fmt.Sscan(kv[1], &h)
				}
			}
			if w > 0 && h > 0 {
				return []int{w, h}
			}
		}
	}
	if b, err := os.ReadFile("/sys/class/graphics/fb0/virtual_size"); err == nil {
		var w, h int
		if n, _ := fmt.Sscanf(strings.TrimSpace(string(b)), "%d,%d", &w, &h); n == 2 {
			return []int{w, h}
		}
	}
	return nil
}

// archivedLog is the back-th newest rotated system log, unzipped (at most 8 MB).
func archivedLog(back int) (string, error) {
	files, _ := filepath.Glob(sysRoot + "/var/local/log/messages_*.gz")
	sort.Slice(files, func(i, j int) bool {
		a, _ := os.Stat(files[i])
		b, _ := os.Stat(files[j])
		return a != nil && b != nil && a.ModTime().After(b.ModTime())
	})
	if back > len(files) {
		return "", fmt.Errorf("only %d archived logs", len(files))
	}
	f, err := os.Open(files[back-1])
	if err != nil {
		return "", err
	}
	defer f.Close()
	z, err := gzip.NewReader(f)
	if err != nil {
		return "", err
	}
	b, err := io.ReadAll(io.LimitReader(z, 8<<20))
	return filepath.Base(files[back-1]) + "\n" + string(b), err
}

// tailFile is the last n lines of a file (at most 1 MB of it).
func tailFile(p string, n int) (string, error) {
	if n <= 0 || n > 5000 {
		n = 200
	}
	f, err := os.Open(p)
	if err != nil {
		return "", errors.New("no log yet: " + filepath.Base(p))
	}
	defer f.Close()
	st, _ := f.Stat()
	off := st.Size() - 1<<20
	if off < 0 {
		off = 0
	}
	_, _ = f.Seek(off, io.SeekStart)
	b, _ := io.ReadAll(f)
	lines := strings.Split(strings.TrimRight(string(b), "\n"), "\n")
	if off > 0 && len(lines) > 0 {
		lines = lines[1:] // a cut line
	}
	if len(lines) > n {
		lines = lines[len(lines)-n:]
	}
	return strings.Join(lines, "\n") + "\n", nil
}

// ------------------------------------------------------------ the shell

// shell asks the shell to do something on screen (ui/js/lab.js) and waits
// for its answer.
func (l *Lab) shell(a map[string]any, wait time.Duration) (json.RawMessage, error) {
	l.mu.Lock()
	l.seq++
	rid := fmt.Sprintf("r%d", l.seq)
	ch := make(chan labReply, 1)
	l.replies[rid] = ch
	l.mu.Unlock()
	defer func() {
		l.mu.Lock()
		delete(l.replies, rid)
		l.mu.Unlock()
	}()
	ev := map[string]any{}
	for k, v := range a {
		ev[k] = v
	}
	ev["rid"] = rid
	l.k.Events.Publish("lab", ev)
	t := time.NewTimer(wait)
	defer t.Stop()
	select {
	case r := <-ch:
		if !r.OK {
			if r.Error == "" {
				r.Error = "the shell said no"
			}
			return r.Data, errors.New(r.Error)
		}
		return r.Data, nil
	case <-t.C:
		return nil, errors.New("the shell didn’t answer: is KindleOS open on the Kindle?")
	}
}

func (l *Lab) reply(rid string, r labReply) bool {
	l.mu.Lock()
	ch, ok := l.replies[rid]
	l.mu.Unlock()
	if ok {
		select {
		case ch <- r:
		default:
		}
	}
	return ok
}

// ------------------------------------------------------------ touch

// touch is a real touch on the touchscreen (touch_linux.go). The simulator
// has none: the shell plays it as mouse events instead.
func (l *Lab) touch(cmd string, a map[string]any) (any, []byte, error) {
	pts := [][2]float64{{argNum(a, "x", -1), argNum(a, "y", -1)}}
	if cmd == "swipe" {
		pts = [][2]float64{{argNum(a, "x1", -1), argNum(a, "y1", -1)}, {argNum(a, "x2", -1), argNum(a, "y2", -1)}}
	}
	for _, p := range pts {
		if p[0] < 0 || p[1] < 0 {
			return nil, nil, errors.New("where? give x and y (swipe: x1 y1 x2 y2) in screen pixels")
		}
	}
	ms := int(argNum(a, "ms", map[string]float64{"touch": 60, "swipe": 300}[cmd]))
	if ms < 10 || ms > 10000 {
		return nil, nil, errors.New("ms is between 10 and 10000")
	}
	size := l.k.screenSize()
	if l.k.Sim {
		// screen pixels → the page's CSS pixels happens in the shell
		ev := map[string]any{"op": "touch", "points": pts, "ms": ms, "screen": size}
		raw, err := l.shell(ev, time.Duration(ms)*time.Millisecond+10*time.Second)
		var v any
		_ = json.Unmarshal(raw, &v)
		return v, nil, err
	}
	if size == nil {
		return nil, nil, errors.New("the screen size couldn’t be read")
	}
	cal := map[string]bool{"swap": l.k.Settings.Bool("lab.touch.swap", false),
		"mirrorX": l.k.Settings.Bool("lab.touch.mirrorX", false), "mirrorY": l.k.Settings.Bool("lab.touch.mirrorY", false)}
	dev, err := injectTouch(pts, time.Duration(ms)*time.Millisecond, size, cal)
	if err != nil {
		return nil, nil, err
	}
	return map[string]any{"device": dev, "points": pts, "ms": ms}, nil, nil
}

// ------------------------------------------------------------ device checks

// deviceChecks runs the On this Kindle checks: the automatic ones, or the
// ones named (those that need a person or leave KindleOS only when named).
func (l *Lab) deviceChecks(a map[string]any) map[string]any {
	want := map[string]bool{}
	if ids, ok := a["ids"].([]any); ok {
		for _, id := range ids {
			if s, ok := id.(string); ok {
				want[s] = true
			}
		}
	}
	var out []checkResult
	for _, c := range deviceChecks() {
		if len(want) > 0 && !want[c.ID] || len(want) == 0 && c.Kind != "auto" && c.Kind != "ask" {
			continue
		}
		r := l.k.runDeviceCheck(c.ID, map[string]any{"step": "start"})
		r.Name = c.Name
		if c.Kind == "auto" || c.Kind == "ask" {
			l.k.saveDeviceResult(r)
		}
		out = append(out, r)
	}
	n := map[string]int{}
	for _, r := range out {
		n[r.State]++
	}
	return map[string]any{"results": out, "counts": n}
}

// ------------------------------------------------------------ install

// labRel: a path a build may write, relative to kindleos/.
func labRel(rel string) bool {
	if rel == "" || strings.Contains(rel, "\\") || path.Clean(rel) != rel || strings.HasPrefix(rel, "/") || strings.HasPrefix(rel, "..") {
		return false
	}
	top := strings.SplitN(rel, "/", 2)[0]
	return (top == "ui" || top == "bin" || top == "store") && path.Base(rel) != "token.js"
}

func fileSHA(p string) string {
	f, err := os.Open(p)
	if err != nil {
		return ""
	}
	defer f.Close()
	h := sha256.New()
	if _, err := io.Copy(h, f); err != nil {
		return ""
	}
	return hex.EncodeToString(h.Sum(nil))
}

// install fetches the files of the staged build that differ from ours,
// checks each by its hash, and hands them to the swap script, which restarts
// kosd and rolls back if the new one doesn't answer within 60 s.
func (l *Lab) install(id string) (map[string]any, error) {
	k := l.k
	var man struct {
		Build string `json:"build"`
		Files map[string]struct {
			SHA  string `json:"sha"`
			Size int    `json:"size"`
		} `json:"files"`
	}
	if _, err := l.request("GET", "/lab/build", nil, &man); err != nil {
		return nil, err
	}
	if man.Build == "" || len(man.Files) == 0 {
		return nil, errors.New("kosbridge sent an empty build")
	}
	if man.Build == k.build() {
		return map[string]any{"same": true, "build": man.Build}, nil
	}
	stage := filepath.Join(k.Root, "cache", "lab-stage")
	_ = os.RemoveAll(stage)
	names := make([]string, 0, len(man.Files))
	for n := range man.Files {
		if !labRel(n) {
			return nil, fmt.Errorf("the build has a file it may not write: %q", n)
		}
		names = append(names, n)
	}
	sort.Strings(names)
	var changed []string
	total := 0
	for _, n := range names {
		f := man.Files[n]
		if fileSHA(filepath.Join(k.Root, filepath.FromSlash(n))) == f.SHA {
			continue
		}
		var b []byte
		if _, err := l.request("GET", "/lab/build/file?path="+url.QueryEscape(n), nil, &b); err != nil {
			return nil, fmt.Errorf("%s: %v", n, err)
		}
		sum := sha256.Sum256(b)
		if len(b) != f.Size || hex.EncodeToString(sum[:]) != f.SHA {
			return nil, fmt.Errorf("%s arrived damaged (%d of %d bytes): nothing was changed", n, len(b), f.Size)
		}
		dst := filepath.Join(stage, filepath.FromSlash(n))
		if err := os.MkdirAll(filepath.Dir(dst), 0o755); err != nil {
			return nil, err
		}
		if err := os.WriteFile(dst, b, 0o644); err != nil {
			return nil, err
		}
		changed = append(changed, n)
		total += len(b)
	}
	out := map[string]any{"build": man.Build, "changed": len(changed), "bytes": total, "files": changed}
	if k.Sim {
		_ = os.RemoveAll(stage)
		out["sim"] = true
		return out, nil
	}
	if err := l.swap(id, changed, man.Build); err != nil {
		return nil, err
	}
	out["restarting"] = true
	return out, nil
}

// labInstall is what the swap left for the next kosd to report.
type labInstall struct {
	ID       string   `json:"id"`
	Build    string   `json:"build"`
	Files    []string `json:"files"`
	At       int64    `json:"at"`
	Reported bool     `json:"reported"`
}

func (l *Lab) installPath() string { return filepath.Join(l.k.Root, "cache", "lab-install.json") }
func (l *Lab) statePath() string   { return filepath.Join(l.k.Root, "cache", "lab-install.state") }

// swap writes the list and the script, then starts the script on its own
// (it outlives this kosd, which it stops).
func (l *Lab) swap(id string, files []string, build string) error {
	k := l.k
	cache := filepath.Join(k.Root, "cache")
	if err := os.MkdirAll(filepath.Join(cache, "lab-stage"), 0o755); err != nil {
		return err
	}
	list := strings.Join(files, "\n")
	if list != "" {
		list += "\n"
	}
	if err := os.WriteFile(filepath.Join(cache, "lab-files.txt"), []byte(list), 0o644); err != nil {
		return err
	}
	if err := os.WriteFile(filepath.Join(cache, "lab-stage", "BUILD"), []byte(build+"\n"), 0o644); err != nil {
		return err
	}
	_ = os.Remove(l.statePath())
	rec, _ := json.Marshal(labInstall{ID: id, Build: build, Files: files, At: time.Now().UnixMilli()})
	if err := writeFileAtomic(l.installPath(), rec, 0o644); err != nil {
		return err
	}
	script := filepath.Join(cache, "lab-swap.sh")
	if err := os.WriteFile(script, []byte(labSwapScript), 0o755); err != nil {
		return err
	}
	logf := filepath.Join(k.Root, "logs", "lab-install.log")
	sh := "sh"
	if _, err := os.Stat("/bin/sh"); err == nil {
		sh = "/bin/sh" // not through PATH: kosd may have been started without one
	}
	cmd := exec.Command(sh, "-c", `(setsid sh "$1" "$2" "$3" || sh "$1" "$2" "$3") >> "$4" 2>&1 < /dev/null &`, "sh", script, k.Root, build, logf)
	if err := cmd.Run(); err != nil {
		_ = os.Remove(l.installPath()) // nothing was swapped: nothing to report later
		return err
	}
	return nil
}

// reportInstall tells the bridge how the last install went, once the swap
// script has written its verdict (this may be the new kosd, or the old one
// put back).
func (l *Lab) reportInstall() {
	b, err := os.ReadFile(l.installPath())
	if err != nil {
		return
	}
	var in labInstall
	if json.Unmarshal(b, &in) != nil || in.Reported {
		return
	}
	st, err := os.ReadFile(l.statePath())
	if err != nil {
		return // the script is still at work
	}
	verdict := strings.TrimSpace(string(st))
	out := labOut{ID: in.ID + ".done", OK: verdict == "ok",
		Data: map[string]any{"build": l.k.build(), "wanted": in.Build, "files": len(in.Files), "verdict": verdict, "version": Version,
			"seconds": (time.Now().UnixMilli() - in.At) / 1000}}
	if !out.OK {
		out.Error = verdict
	}
	if _, err := l.request("POST", "/lab/result", out, nil); err != nil {
		return // try again on the next round
	}
	in.Reported = true
	rec, _ := json.Marshal(in)
	_ = writeFileAtomic(l.installPath(), rec, 0o644)
	log.Printf("lab: install of %s reported: %s", in.Build, verdict)
}

// labSwapScript: $1 the kindleos folder, $2 the build. It keeps the files it
// replaces, restarts kosd, and puts them back if the new kosd doesn't answer
// with the new build within 60 s. Its verdict goes to cache/lab-install.state.
const labSwapScript = `#!/bin/sh
export PATH="/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin${PATH:+:$PATH}"
ROOT="$1"; BUILD="$2"
STAGE="$ROOT/cache/lab-stage"; PREV="$ROOT/cache/lab-prev"; LIST="$ROOT/cache/lab-files.txt"
STATE="$ROOT/cache/lab-install.state"
echo "--- $(date) lab swap to ${BUILD:-the same build}"
sleep 3   # the result of the install command reaches the computer first
rm -rf "$PREV"; mkdir -p "$PREV"; : > "$PREV/.new"
cp -p "$ROOT/BUILD" "$PREV/BUILD" 2>/dev/null || echo BUILD >> "$PREV/.new"
while read -r f; do
  [ -z "$f" ] && continue
  if [ -e "$ROOT/$f" ]; then mkdir -p "$PREV/$(dirname "$f")"; cp -p "$ROOT/$f" "$PREV/$f"; else echo "$f" >> "$PREV/.new"; fi
done < "$LIST"
stop_kosd() {
  killall kosd 2>/dev/null
  i=0; while pidof kosd >/dev/null 2>&1 && [ $i -lt 20 ]; do sleep 1; i=$((i+1)); done
  killall -9 kosd 2>/dev/null
}
start_kosd() { cd "$ROOT" && nohup "$ROOT/bin/kosd" -root "$ROOT" >> "$ROOT/logs/kosd.log" 2>&1 & }
answers() {
  i=0
  while [ $i -lt "${LAB_WAIT:-60}" ]; do
    if wget -q -O - http://127.0.0.1:8017/api/ping 2>/dev/null | grep -q "\"build\":\"$BUILD\""; then return 0; fi
    sleep 1; i=$((i+1))
  done
  return 1
}
stop_kosd
UI=0
while read -r f; do
  [ -z "$f" ] && continue
  mkdir -p "$ROOT/$(dirname "$f")"
  mv -f "$STAGE/$f" "$ROOT/$f"
  case "$f" in ui/*) UI=1;; esac
done < "$LIST"
[ -f "$STAGE/BUILD" ] && mv -f "$STAGE/BUILD" "$ROOT/BUILD"
chmod +x "$ROOT/bin/kosd" "$ROOT"/bin/*.sh 2>/dev/null
start_kosd
if answers; then
  echo "new kosd answers"
  [ $UI = 1 ] && sh "$ROOT/bin/start.sh" --reinstall
  echo ok > "$STATE"
else
  echo "no answer within 60 s: rolling back"
  stop_kosd
  (cd "$PREV" && find . -type f ! -name .new) | while read -r f; do f="${f#./}"; mkdir -p "$ROOT/$(dirname "$f")"; cp -p "$PREV/$f" "$ROOT/$f"; done
  while read -r f; do [ -n "$f" ] && rm -f "$ROOT/$f"; done < "$PREV/.new"
  chmod +x "$ROOT/bin/kosd" 2>/dev/null
  echo "rolled back: the new kosd didn't answer within 60 s (see logs/kosd.log)" > "$STATE"
  start_kosd
  [ $UI = 1 ] && sh "$ROOT/bin/start.sh" --reinstall
fi
rm -rf "$STAGE"
`

// ------------------------------------------------------------ routes

func (k *Kernel) labRoutes(mux *routeMux) {
	l := k.Lab
	mux.HandleFunc("/api/lab", func(w http.ResponseWriter, r *http.Request) {
		if r.Method == http.MethodPost {
			var in struct{ On bool }
			if err := readJSON(r, &in); err != nil {
				writeErr(w, 400, err)
				return
			}
			if err := l.setOn(in.On); err != nil {
				writeErr(w, 409, err)
				return
			}
		}
		writeJSON(w, l.status())
	})
	mux.HandleFunc("/api/lab/reply", func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodPost {
			writeErr(w, 405, errors.New("POST only"))
			return
		}
		var in struct {
			Rid string `json:"rid"`
			labReply
		}
		if err := readJSON(r, &in); err != nil {
			writeErr(w, 400, err)
			return
		}
		writeJSON(w, map[string]any{"ok": l.reply(in.Rid, in.labReply)})
	})
}
