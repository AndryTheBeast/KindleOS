package main

// Free memory: Amazon's side stays closed while KindleOS is open.
//
// The Kindle 11th gen has 474 MB. Amazon's Home screen, its readers and its Java
// framework hold about 240 MB of it with their swap (242 MB freed on the owner's
// Kindle, 2026-12-28), for a screen nobody sees while KindleOS is the home screen.
// With "Free memory" on (setting freeMemory; on unless the owner turns it off,
// since 2026-12-28) kosd stops them, and they stay stopped for as long as
// KindleOS works: nothing in KindleOS needs them any more. (Until then a book
// of Amazon's library opened in Amazon's reader, which started all of them, over
// a minute on the Kindle and slow from then on: that way is gone, files.go.)
//
// The rules:
//   - A fixed list (stockParts), one program at a time. Each must be run by an
//     Upstart job named in the list: only a job can be started again. Anything
//     else is left alone and the reason is kept (GET /api/stock).
//   - Only `initctl list`, `stop <job>` and `start <job>`. No file of Amazon's
//     is touched, so restarting the Kindle always brings everything back.
//   - Nothing is stopped until KindleOS has been in front and answering for a
//     while, and the next program only after KindleOS answered since the last.
//   - What was stopped, and what stopped with it, is in cache/stock-stopped
//     (lines "part job"), written before the job is stopped: a restarted
//     kosd, bin/stop.sh and bin/start.sh can all start it again.
//   - They start again only when KindleOS is left or isn't working: the owner
//     goes back to the Kindle (Leave), KindleOS stops, another program has been
//     in front for a while, or KindleOS doesn't answer for a minute. Back in
//     KindleOS they are stopped again.
//
//	GET  /api/stock   the state (stockState)
//	POST /api/stock   {on}: the choice, on or off
//
// Events: "stock" with the same state, at every change.

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"log"
	"net/http"
	"os"
	"os/exec"
	"path/filepath"
	"regexp"
	"sort"
	"strconv"
	"strings"
	"sync"
	"time"
)

// stockProc is one program that runs on the Kindle now.
type stockProc struct {
	PID  int    `json:"pid"`
	PPID int    `json:"ppid"`
	Name string `json:"name"`
	MB   int    `json:"mb"`   // in memory
	Swap int    `json:"swap"` // and swapped out
}

// stockJob is one Upstart job.
type stockJob struct {
	Name    string `json:"name"`
	Running bool   `json:"running"`
	PID     int    `json:"pid,omitempty"`
}

// stockOS is what Free memory asks of the Kindle; the simulator and the
// tests have a pretend one (stockPretend).
type stockOS interface {
	Procs() []stockProc
	Jobs() ([]stockJob, error)
	Do(verb, job string) error // "stop" or "start"
	Mem() (avail, total int)   // MB
	FrameworkUp() bool         // the Java framework says it has started
}

// stockPart is one of Amazon's programs KindleOS can do without.
type stockPart struct {
	ID    string
	Name  string
	Procs []string      // its process names
	Jobs  []string      // the only jobs that may be stopped for it
	Ready time.Duration // after a start, until it can be used
}

// stockParts, in the order they are stopped: the small ones first, so a
// surprise comes while little is gone. They start again in reverse, and the
// rest only once the framework is up (startPart).
var stockParts = []stockPart{
	{ID: "stats", Name: "Usage statistics", Procs: []string{"fastmetrics"}, Jobs: []string{"fastmetrics"}},
	{ID: "web", Name: "Web reader", Procs: []string{"webreader"}, Jobs: []string{"webreader"}},
	{ID: "reader", Name: "Book reader", Procs: []string{"kfxreader", "kfxview"}, Jobs: []string{"kfxreader", "kfxview"}},
	{ID: "home", Name: "Home screen", Procs: []string{"KPPMainApp"}, Jobs: []string{"kppmainapp", "KPPMainApp"}, Ready: 6 * time.Second},
	{ID: "framework", Name: "Java framework", Procs: []string{"cvm"}, Jobs: []string{"framework"}, Ready: 2 * time.Second},
}

// stockKeep are never stopped, whatever a list says, and a part whose stop
// takes one of them with it is started again at once: the screen, touch,
// sleep, Wi-Fi, dialogs, the app manager and the interface's parent job.
var stockKeep = map[string]bool{
	"lab126_gui": true, "lab126": true, "x": true, "xorg": true, "awesome": true, "appmgrd": true, "powerd": true,
	"wifid": true, "wifi": true, "cmd": true, "dbus": true, "blanket": true, "pillow": true, "tmd": true, "kb": true,
	"lipcd": true, "volumd": true, "deviced": true, "hald": true, "udev": true, "syslog": true, "mesquite": true,
	"contentpackd": true, "system": true, "eink": true, "kindleos": true,
	// Bluetooth's (its job, as it ends, lets the Kindle go to sleep under whoever holds it awake: read in its own file, 31 Dec 2026)
	"btmanagerd": true, "acsbtfd": true, "btfd": true, "audiomgrd": true,
}

// stockIgnore stop and start for reasons of their own (Full screen pauses the bar).
var stockIgnore = map[string]bool{"statusbar": true}

// The times, as variables for the tests.
var (
	stockTick    = 5 * time.Second
	stockBoot    = 3 * time.Minute           // leave a Kindle that just started alone
	stockFront   = 30 * time.Second          // KindleOS in front this long first
	stockBetween = 10 * time.Second          // between two programs
	stockSilent  = time.Minute               // KindleOS quiet this long right after a stop: start them again
	stockHung    = hangAfter + 2*time.Minute // ...and at any other time: first its own browser is started anew (hangwatch.go)
	stockGone    = 20 * time.Second          // a stopped program ends within
	stockStay    = 3 * time.Second           // ...and stays away this long
	stockUp      = time.Minute               // a started one runs within
	stockFwk     = 105 * time.Second         // ...and the framework says it's ready within (48 s on the Kindle, 2026-12-23; Amazon waits 105)
	stockLeft    = 10 * time.Second          // another app in front this long: they are needed
	stockComing  = 45 * time.Second          // ...but not while KindleOS's own page starts again (17 s on the Kindle, 2026-12-29)
	stockPause   = 10 * time.Minute          // after starting them for a fault, before trying again
	stockTrial   = 30 * time.Minute          // a stop asked for by the lab stands this long with the choice off
	stockAway    = 2 * time.Minute           // KindleOS still in front after leaving it: it wasn't left
	stockScript  = 4 * time.Minute           // bin/start.sh and stop.sh wait for Amazon's Home at most this long
	stockStep    = 250 * time.Millisecond
	stockMaxFail = 3
	stockLook    = time.Minute // how often the stopped ones are looked at: do they still not run?
	stockBacks   = 3           // one that came back so often within an hour is left running
)

// stockView is what KindleOS and the Kindle look like at one moment.
type stockView struct {
	On     bool          // the choice
	Front  bool          // KindleOS is the app in front
	Locked bool          // the lock screen shows, or it sleeps
	Poll   time.Time     // the shell's last sign of life
	Power  time.Time     // the last sleep or wake
	Up     time.Duration // since the Kindle started
}

type stockLine struct{ Part, Job string }

// Stock stops and starts Amazon's programs.
type Stock struct {
	k    *Kernel
	os   stockOS
	view func() stockView

	op sync.Mutex // one stop or start at a time

	mu      sync.Mutex
	off     []stockLine       // stopped now, in the order it happened
	freed   map[string]int    // MB each part held when it was stopped
	bad     map[string]string // parts that can't be stopped, and why
	busy    string            // "", "stopping" or "starting"
	step    string            // the part it is at
	fault   string            // why Free memory was turned off by itself
	fails   int
	stopAt  time.Time              // the last stop
	hold    time.Time              // nothing is stopped before this
	trial   time.Time              // until then a stop by the lab stands, though the choice is off
	away    time.Time              // the owner left KindleOS on purpose
	left    bool                   // ...and it was really gone from the front
	frontAt time.Time              // KindleOS in front since (zero: it isn't)
	goneAt  time.Time              // another app in front since (zero: KindleOS is)
	coming  time.Time              // KindleOS's own page starts again since (Coming)
	lookAt  time.Time              // the stopped ones were last looked at (stayStopped)
	again   map[string]bool        // stopped, and found running again: to be stopped once more
	backs   map[string][]time.Time // when that was, for each part

	quiet func() // takes a message of the framework's off the screen (popups.clear), once it is stopped

	// stockTick, stockFront, stockBetween and stockStay; short in the simulator
	every, front, between, stay time.Duration
}

func NewStock(k *Kernel) *Stock {
	s := &Stock{k: k, freed: map[string]int{}, bad: map[string]string{}, again: map[string]bool{}, backs: map[string][]time.Time{}}
	if k.Sim {
		s.os = newStockPretend(300 * time.Millisecond)
		s.every, s.front, s.between, s.stay = 500*time.Millisecond, time.Second, 0, 100*time.Millisecond
	} else {
		s.os = kindleStock{}
		s.quiet = k.clearPopups
		s.every, s.front, s.between, s.stay = stockTick, stockFront, stockBetween, stockStay
	}
	s.view = s.look
	s.load()
	return s
}

func (s *Stock) look() stockView {
	k := s.k
	k.hang.mu.Lock()
	poll := k.hang.poll
	k.hang.mu.Unlock()
	k.Lock.mu.Lock()
	locked, power := k.Lock.saver, k.Lock.powerAt
	k.Lock.mu.Unlock()
	v := stockView{On: k.Settings.Bool("freeMemory", true), Locked: locked, Poll: poll, Power: power, Up: time.Hour, Front: true}
	if !k.Sim {
		v.Up = upTime()
		if v.On || s.stopped() { // appmgrd is slow to ask: only when it matters
			v.Front = k.inFront()
		}
	}
	return v
}

func upTime() time.Duration {
	b, err := os.ReadFile(sysRoot + "/proc/uptime")
	if err != nil {
		return 0
	}
	f := strings.Fields(string(b))
	if len(f) == 0 {
		return 0
	}
	v, _ := strconv.ParseFloat(f[0], 64)
	return time.Duration(v * float64(time.Second))
}

// ---------------------------------------------------------------- the note

func (s *Stock) path() string { return filepath.Join(s.k.Root, "cache", "stock-stopped") }

// The memory each stopped part held stands in a file of its own (the shell
// scripts read the note): after an update every part said "Freed 0 MB"
// (seen on the Kindle, 2026-12-25).
func (s *Stock) freedPath() string { return filepath.Join(s.k.Root, "cache", "stock-freed.json") }

// scripted: bin/start.sh or stop.sh is starting Amazon's programs and waits
// for its Home (their note is there, and not a forgotten one): stop nothing.
func (s *Stock) scripted(now time.Time) bool {
	st, err := os.Stat(filepath.Join(s.k.Root, "cache", "stock-wait"))
	return err == nil && now.Sub(st.ModTime()).Abs() < stockScript
}

// load reads what an earlier kosd stopped; what runs again meanwhile (a
// restarted Kindle) is forgotten.
func (s *Stock) load() {
	b, err := os.ReadFile(s.path())
	if err != nil {
		return
	}
	jobs, err := s.os.Jobs()
	if err != nil {
		jobs = nil
	}
	running := map[string]bool{}
	for _, j := range jobs {
		running[j.Name] = j.Running
	}
	for _, ln := range strings.Split(string(b), "\n") {
		if f := strings.Fields(ln); len(f) == 2 && !running[f[1]] {
			s.off = append(s.off, stockLine{f[0], f[1]})
		}
	}
	var held map[string]int
	if b, err := os.ReadFile(s.freedPath()); err == nil && json.Unmarshal(b, &held) == nil {
		for id, mb := range held {
			if s.partOff(id) && mb > 0 && mb < 4096 {
				s.freed[id] = mb
			}
		}
	}
	s.save()
}

// save writes the note; the caller holds mu (or has the Stock to itself).
func (s *Stock) save() {
	if len(s.off) == 0 {
		_ = os.Remove(s.path())
		_ = os.Remove(s.freedPath())
		return
	}
	if b, err := json.Marshal(s.freed); err == nil {
		if err := writeFileAtomic(s.freedPath(), b, 0o644); err != nil {
			log.Printf("stock: %v", err)
		}
	}
	var b strings.Builder
	for _, l := range s.off {
		fmt.Fprintf(&b, "%s %s\n", l.Part, l.Job)
	}
	if err := writeFileAtomic(s.path(), []byte(b.String()), 0o644); err != nil {
		log.Printf("stock: %v", err)
	}
}

func (s *Stock) stopped() bool {
	s.mu.Lock()
	defer s.mu.Unlock()
	return len(s.off) > 0 || s.busy == "stopping"
}

func (s *Stock) partOff(id string) bool {
	for _, l := range s.off {
		if l.Part == id {
			return true
		}
	}
	return false
}

// ---------------------------------------------------------------- stopping

func named(procs []stockProc, names []string) (out []stockProc) {
	for _, p := range procs {
		for _, n := range names {
			if p.Name == n {
				out = append(out, p)
			}
		}
	}
	return out
}

func runningJobs(jobs []stockJob) map[string]bool {
	m := map[string]bool{}
	for _, j := range jobs {
		if j.Running {
			m[j.Name] = true
		}
	}
	return m
}

// jobsFor finds the jobs that run a part: the job whose process it is, or
// whose process started it. A job of the list that runs without a process of
// its own counts too (its script started the program and ended).
func jobsFor(p stockPart, procs []stockProc, jobs []stockJob) ([]string, error) {
	parent, byPID := map[int]int{}, map[int]string{}
	for _, q := range procs {
		parent[q.PID] = q.PPID
	}
	for _, j := range jobs {
		if j.Running && j.PID > 1 {
			byPID[j.PID] = j.Name
		}
	}
	allowed := func(name string) bool {
		if stockKeep[strings.ToLower(name)] {
			return false
		}
		for _, a := range p.Jobs {
			if a == name {
				return true
			}
		}
		return false
	}
	var out []string
	add := func(n string) {
		for _, o := range out {
			if o == n {
				return
			}
		}
		out = append(out, n)
	}
	for _, q := range named(procs, p.Procs) {
		found := ""
		for pid, hops := q.PID, 0; pid > 1 && hops < 20; pid, hops = parent[pid], hops+1 {
			if byPID[pid] != "" {
				found = byPID[pid]
				break
			}
		}
		if found == "" {
			for _, j := range jobs {
				if j.Running && j.PID == 0 && allowed(j.Name) {
					found = j.Name
				}
			}
		}
		switch {
		case found == "":
			return nil, fmt.Errorf("%s runs without a job of its own, so it couldn’t be started again", q.Name)
		case !allowed(found):
			return nil, fmt.Errorf("%s belongs to the job %q, which isn’t on the list", q.Name, found)
		}
		add(found)
	}
	return out, nil
}

// wentWith are the jobs that ran before and don't now, without the ones that
// were stopped on purpose.
func wentWith(before, after map[string]bool, stopped []string) (out []string) {
	for n := range before {
		if after[n] || stockIgnore[n] {
			continue
		}
		mine := false
		for _, s := range stopped {
			mine = mine || s == n
		}
		if !mine {
			out = append(out, n)
		}
	}
	sort.Strings(out)
	return out
}

func waitUntil(total time.Duration, ok func() bool) bool {
	for end := time.Now().Add(total); ; {
		if ok() {
			return true
		}
		if time.Now().After(end) {
			return false
		}
		time.Sleep(stockStep)
	}
}

func (s *Stock) setBusy(what, step string) {
	s.mu.Lock()
	s.busy, s.step = what, step
	s.mu.Unlock()
	s.publish()
}

// stopPart stops one part. The caller holds op.
func (s *Stock) stopPart(p stockPart) error {
	list, err := s.os.Jobs()
	if err != nil {
		return err
	}
	procs := s.os.Procs()
	mine := named(procs, p.Procs)
	if len(mine) == 0 {
		s.mu.Lock()
		was := s.again[p.ID]
		delete(s.again, p.ID)
		s.mu.Unlock()
		if was {
			return nil // it came back and went again by itself: stopped, as it was
		}
		return errStockAbsent
	}
	jobs, err := jobsFor(p, procs, list)
	if err != nil {
		return err
	}
	mb := 0
	for _, q := range mine {
		mb += q.MB + q.Swap
	}
	before := runningJobs(list)
	s.mu.Lock()
	for _, j := range jobs {
		s.addOff(p.ID, j)
	}
	if !s.again[p.ID] || mb > s.freed[p.ID] { // (one that came back hasn't grown to its size yet)
		s.freed[p.ID] = mb
	}
	delete(s.again, p.ID)
	s.save()
	s.mu.Unlock()
	for _, j := range jobs {
		log.Printf("stock: stopping %s (%s, %d MB)", p.Name, j, mb)
		if err := s.os.Do("stop", j); err != nil {
			s.startPart(p)
			return fmt.Errorf("stop %s: %v", j, err)
		}
	}
	// the ones that ran have ended (a new one with the same name may already run)
	gone := func() bool {
		for _, q := range named(s.os.Procs(), p.Procs) {
			for _, m := range mine {
				if q.PID == m.PID {
					return false
				}
			}
		}
		return true
	}
	if !waitUntil(stockGone, gone) {
		s.startPart(p)
		return errors.New("it was asked to stop and still runs")
	}
	// someone else may start it again (the Kindle watches its programs)
	if waitUntil(s.stay, func() bool { return len(named(s.os.Procs(), p.Procs)) > 0 }) {
		s.startPart(p)
		return errors.New("the Kindle starts it again by itself")
	}
	list, err = s.os.Jobs()
	if err != nil {
		s.startPart(p)
		return err
	}
	if p.ID == "framework" && s.quiet != nil {
		s.quiet()
	}
	with := wentWith(before, runningJobs(list), jobs)
	s.mu.Lock()
	for _, j := range with {
		s.addOff(p.ID, j)
	}
	s.save()
	s.stopAt = time.Now()
	s.mu.Unlock()
	if len(with) > 0 {
		log.Printf("stock: stopped with it: %s", strings.Join(with, ", "))
	}
	for _, j := range with {
		if stockKeep[strings.ToLower(j)] {
			s.startPart(p)
			return fmt.Errorf("%s stops with it, and KindleOS needs that", j)
		}
	}
	return nil
}

var errStockAbsent = errors.New("it isn’t running")

// startPart starts a part's jobs again and waits until its program runs.
// The caller holds op.
func (s *Stock) startPart(p stockPart) error {
	s.mu.Lock()
	var jobs []string
	for _, l := range s.off {
		if l.Part == p.ID {
			jobs = append(jobs, l.Job)
		}
	}
	s.mu.Unlock()
	var first error
	for _, j := range jobs {
		err := s.startJob(p, j)
		if err == nil {
			if j == "framework" {
				s.frameworkUp()
			}
			continue
		}
		own := false
		for _, n := range p.Jobs {
			own = own || n == j
		}
		if own || stockKeep[strings.ToLower(j)] {
			if first == nil {
				first = fmt.Errorf("start %s: %v", j, err)
			}
			continue
		}
		// one of the others that stopped with it, a passing task perhaps: it
		// doesn't hold the rest up for ever
		log.Printf("stock: %s stopped with %s and doesn't start: %v", j, p.Name, err)
	}
	if first == nil && len(jobs) > 0 && !waitUntil(stockUp, func() bool { return len(named(s.os.Procs(), p.Procs)) > 0 }) {
		first = fmt.Errorf("%s was started and doesn’t run", p.Name)
	}
	if first != nil {
		log.Printf("stock: %v", first)
		return first // still in the note: the next try, stop.sh or a restart brings it back
	}
	s.mu.Lock()
	keep := s.off[:0]
	for _, l := range s.off {
		if l.Part != p.ID {
			keep = append(keep, l)
		}
	}
	s.off = keep
	delete(s.freed, p.ID)
	s.save()
	s.mu.Unlock()
	return nil
}

// frameworkUp waits until the Java framework says it's ready; Amazon's reader
// and dialogs need that, not only its program. Nothing else starts meanwhile,
// as when the Kindle itself starts (its other programs wait for the event
// framework_ready): all of them at once took it 88 to 101 s, and at 105 the
// Kindle calls it a crash, writes a report among the books and starts the
// framework once more (2026-12-23).
func (s *Stock) frameworkUp() bool {
	began, look := time.Now(), time.Now()
	up := waitUntil(stockFwk, func() bool {
		if !s.k.Sim && !time.Now().Before(look) {
			freeLipcd() // or it waits 10 s for each answer it doesn't get
			look = time.Now().Add(stockTick)
		}
		return s.os.FrameworkUp()
	})
	if up {
		log.Printf("stock: the framework is ready after %d s", int(time.Since(began).Seconds()))
	} else {
		log.Printf("stock: the framework runs, but didn't say it's ready in %s", stockFwk)
	}
	return up
}

// startJob starts a job that isn't running. One that came along with another
// one in the meantime ("already running") is fine too.
func (s *Stock) startJob(p stockPart, j string) error {
	is := func() bool {
		list, err := s.os.Jobs()
		return err == nil && runningJobs(list)[j]
	}
	if is() {
		return nil
	}
	log.Printf("stock: starting %s (%s)", p.Name, j)
	err := s.os.Do("start", j)
	if err != nil && waitUntil(s.stay, is) {
		return nil
	}
	return err
}

// stockAllowed: a protected job is never stopped. It may be started: that is
// how one that stopped along with something else comes back.
func stockAllowed(verb, job string) error {
	if verb == "start" || verb == "stop" && !stockKeep[strings.ToLower(job)] {
		return nil
	}
	return fmt.Errorf("%s %s isn’t allowed", verb, job)
}

// Restore starts everything that was stopped, last stopped first, and
// returns once it can be used.
func (s *Stock) Restore(why string) error {
	s.op.Lock()
	defer s.op.Unlock()
	s.mu.Lock()
	n := len(s.off)
	s.trial = time.Time{}
	s.mu.Unlock()
	if n == 0 {
		return nil
	}
	log.Printf("stock: starting Amazon's programs again (%s)", why)
	defer s.setBusy("", "")
	if !s.k.Sim && s.k.inFront() {
		go s.keepFront()
	}
	var first error
	ready := time.Now()
	for i := len(stockParts) - 1; i >= 0; i-- {
		p := stockParts[i]
		s.mu.Lock()
		is := s.partOff(p.ID)
		s.mu.Unlock()
		if !is {
			continue
		}
		s.setBusy("starting", p.Name)
		if err := s.startPart(p); err != nil {
			if first == nil {
				first = err
			}
			continue
		}
		if t := time.Now().Add(s.ready(p)); t.After(ready) {
			ready = t
		}
	}
	time.Sleep(time.Until(ready))
	return first
}

// How long keepFront watches, and how often it looks (variables for the tests).
var (
	stockFrontFor  = 5 * time.Minute
	stockFrontStep = 2 * time.Second
)

// keepFront: Amazon's Home opens itself on top once it has started, half a
// minute after its framework is up. With Free memory just turned off that left
// the owner in Amazon's Home (2026-12-23). KindleOS comes back over it, unless
// the owner has left for it meanwhile.
func (s *Stock) keepFront() {
	for end := time.Now().Add(stockFrontFor); time.Now().Before(end); time.Sleep(stockFrontStep) {
		s.mu.Lock()
		away := !s.away.IsZero()
		s.mu.Unlock()
		if away || s.k.stickyPaused.Load() || s.k.KO.Open() {
			return
		}
		if front := activeApp(); stockHome(front) {
			log.Printf("stock: %s opened itself over KindleOS, which comes back", front)
			openKindleOS()
		}
	}
}

// stockHome: Amazon's Home is what is in front.
func stockHome(app string) bool {
	return strings.Contains(app, "KPPMainApp") || strings.Contains(app, "com.lab126.booklet.home")
}

func (s *Stock) ready(p stockPart) time.Duration {
	if s.k.Sim {
		return p.Ready / 20
	}
	return p.Ready
}

// ---------------------------------------------------------------- when

// tick looks once and does at most one thing. It returns what it did, for
// the log and the tests.
func (s *Stock) tick(now time.Time) string {
	v := s.view()
	if s.scripted(now) {
		s.mu.Lock()
		s.frontAt = time.Time{} // KindleOS in front counts from when it is done
		s.mu.Unlock()
		return ""
	}
	s.stayStopped(now, v)
	s.mu.Lock()
	if len(s.off) > 0 && s.busy == "" {
		if _, err := os.Stat(s.path()); os.IsNotExist(err) {
			s.off, s.freed, s.again = nil, map[string]int{}, map[string]bool{} // bin/stock.sh started them (an update, KUAL)
		}
	}
	if v.Front {
		if s.frontAt.IsZero() {
			s.frontAt = now
		}
		s.goneAt = time.Time{}
	} else {
		if s.goneAt.IsZero() {
			s.goneAt = now
		}
		s.frontAt = time.Time{}
	}
	if !s.away.IsZero() {
		s.left = s.left || !v.Front
		if v.Front && (s.left || now.Sub(s.away) > stockAway) {
			s.away, s.left = time.Time{}, false // back in KindleOS
			s.frontAt = now
		}
	}
	busy, off, away := s.busy != "", len(s.off) > 0, !s.away.IsZero()
	stopAt, goneAt, frontAt, hold, coming := s.stopAt, s.goneAt, s.frontAt, s.hold, s.coming
	trial := now.Before(s.trial)
	s.mu.Unlock()

	switch {
	case busy:
		return ""
	case off && !v.On && !trial:
		_ = s.Restore("Free memory is off")
		return "restore"
	case !v.On && !trial || away:
		return ""
	case v.Locked:
		return "" // a sleeping KindleOS doesn't answer, and needn't
	case off && !v.Front && now.Sub(goneAt) >= stockLeft && now.Sub(coming) >= stockComing:
		_ = s.Restore("another app is open")
		s.mu.Lock()
		s.hold = now.Add(s.front)
		s.mu.Unlock()
		return "restore"
	case off && v.Front && now.Sub(latest(v.Poll, v.Power, stopAt, frontAt)) > s.patience(v.Poll.Before(stopAt) || trial):
		s.failed(now, v.Poll.Before(stopAt))
		return "failed"
	}
	if !v.On || !v.Front || v.Up < stockBoot || now.Before(hold) || now.Sub(frontAt) < s.front ||
		now.Sub(stopAt) < s.between || !v.Poll.After(stopAt) || now.Sub(v.Poll) > stockSilent {
		return ""
	}
	p := s.next()
	if p == nil {
		return ""
	}
	s.op.Lock()
	s.mu.Lock()
	still := s.away.IsZero() // the owner may have left while we waited
	s.mu.Unlock()
	if !still || !s.k.Settings.Bool("freeMemory", true) {
		s.op.Unlock()
		return ""
	}
	s.setBusy("stopping", p.Name)
	err := s.stopPart(*p)
	s.op.Unlock()
	if err != nil {
		s.mu.Lock()
		s.bad[p.ID] = err.Error()
		s.mu.Unlock()
		if err != errStockAbsent {
			log.Printf("stock: %s stays: %v", p.Name, err)
		}
	}
	s.setBusy("", "")
	return "stop " + p.ID
}

func latest(ts ...time.Time) (t time.Time) {
	for _, x := range ts {
		if x.After(t) {
			t = x
		}
	}
	return t
}

// next is the first part still to stop: one that runs, or runs again.
func (s *Stock) next() *stockPart {
	s.mu.Lock()
	defer s.mu.Unlock()
	for i := range stockParts {
		p := &stockParts[i]
		if (!s.partOff(p.ID) || s.again[p.ID]) && s.bad[p.ID] == "" {
			return p
		}
	}
	return nil
}

// stayStopped: what KindleOS stopped stays stopped for as long as KindleOS works (the owner's
// wish, 28 Dec 2026). Once a minute the stopped parts are looked at. One whose program runs
// again, though nothing here started it (Amazon's side did), is stopped once more by the next
// rounds, one at a time and with every care of the first time. Its jobs stay in the note
// meanwhile, so that nothing of Amazon's is forgotten when all of it starts again. One that
// came back three times within an hour is left running, and Settings › Memory says why:
// KindleOS doesn't wrestle with the Kindle.
func (s *Stock) stayStopped(now time.Time, v stockView) {
	s.mu.Lock()
	if !v.On || !v.Front || v.Locked || s.busy != "" || len(s.off) == 0 || !s.away.IsZero() || now.Sub(s.lookAt).Abs() < stockLook {
		s.mu.Unlock()
		return
	}
	s.lookAt = now
	s.mu.Unlock()
	procs := s.os.Procs()
	s.mu.Lock()
	defer s.mu.Unlock()
	if s.busy != "" {
		return
	}
	for _, p := range stockParts {
		if !s.partOff(p.ID) || s.again[p.ID] || s.bad[p.ID] != "" || len(named(procs, p.Procs)) == 0 {
			continue
		}
		var recent []time.Time
		for _, t := range s.backs[p.ID] {
			if now.Sub(t).Abs() < time.Hour {
				recent = append(recent, t)
			}
		}
		recent = append(recent, now)
		s.backs[p.ID] = recent
		if len(recent) >= stockBacks {
			log.Printf("stock: %s started again by itself, %d times in an hour: it is left running", p.Name, len(recent))
			s.bad[p.ID] = "it keeps starting again by itself"
			continue
		}
		log.Printf("stock: %s runs again, and nothing here started it: it is stopped once more", p.Name)
		s.again[p.ID] = true
	}
}

// addOff notes a stopped job once; the caller holds mu.
func (s *Stock) addOff(part, job string) {
	for _, l := range s.off {
		if l.Part == part && l.Job == job {
			return
		}
	}
	s.off = append(s.off, stockLine{part, job})
}

// patience: how long KindleOS may be quiet with Amazon's programs stopped. Quiet since a stop, it
// may be the stop that did it: a minute. Quiet later on, its page hangs or is hard at work, which
// Amazon's programs can't mend: until 29 Dec 2026 they were started after a minute all the same,
// beside a page of 247 MB. The Kindle had no memory left, ended KindleOS's browser, and Amazon's
// framework, too slow to start, wrote a crash report with a message about it over the page.
func (s *Stock) patience(sinceStop bool) time.Duration {
	if sinceStop {
		return stockSilent
	}
	return stockHung
}

// failed: KindleOS went quiet with Amazon's programs stopped. They start
// again. Right after a stop, or for the third time, the choice goes off.
func (s *Stock) failed(now time.Time, afterStop bool) {
	s.mu.Lock()
	s.fails++
	give := afterStop || s.fails >= stockMaxFail
	s.hold = now.Add(stockPause)
	s.mu.Unlock()
	log.Printf("stock: KindleOS hasn't answered for %s", s.patience(afterStop))
	if give {
		_ = s.k.Settings.Set("freeMemory", false)
		s.mu.Lock()
		s.fault = "KindleOS stopped answering with Amazon’s programs stopped, so they were started again."
		s.mu.Unlock()
		s.k.Events.Publish("settings", map[string]any{"freeMemory": false})
		s.k.Notify.Post("system", "Free memory was turned off", "KindleOS stopped answering, so Amazon’s programs were started again.")
	}
	_ = s.Restore("KindleOS didn't answer")
}

// Leave: the owner goes to Amazon's side. When its programs are stopped they
// start first and then runs once they do; Leave returns at once with true.
// Otherwise then has run when it returns.
func (s *Stock) Leave(why string, then func() error) (starting bool, err error) {
	s.mu.Lock()
	s.away, s.left = time.Now(), false
	need := len(s.off) > 0 || s.busy == "stopping"
	s.mu.Unlock()
	if !need {
		return false, then()
	}
	s.setBusy("starting", "")
	go func() {
		err := s.Restore(why)
		if err2 := then(); err == nil {
			err = err2
		}
		s.setBusy("", "")
		out := map[string]any{"why": why}
		if err != nil {
			log.Printf("stock: %s: %v", why, err)
			out["error"] = err.Error()
		}
		s.k.Events.Publish("stockReady", out)
	}()
	return true, nil
}

// Back: KindleOS says hello, so nobody is away.
func (s *Stock) Back() {
	s.mu.Lock()
	s.away, s.left, s.frontAt, s.coming = time.Time{}, false, time.Time{}, time.Time{}
	s.mu.Unlock()
}

// Coming: KindleOS's page ended (it took too much memory, or the browser
// crashed) and KindleOS starts it again itself. Nobody opened another app, so
// Amazon's programs stay stopped: until 29 Dec 2026 each such start brought
// them all back, half a gigabyte and three minutes of work for nothing. If the
// page doesn't come within stockComing they start as ever.
func (s *Stock) Coming(now time.Time) {
	s.mu.Lock()
	s.coming = now
	s.mu.Unlock()
}

func (s *Stock) Run() { s.RunCtx(context.Background()) }

func (s *Stock) RunCtx(ctx context.Context) {
	for {
		select {
		case <-ctx.Done():
			return
		case <-time.After(s.every):
			if s.k.KO.Open() { // KOReader has the screen: nothing is stopped or started under it
				s.mu.Lock()
				s.frontAt = time.Time{} // and KindleOS in front counts from when it closes
				s.mu.Unlock()
				continue
			}
			s.tick(time.Now())
		}
	}
}

// ---------------------------------------------------------------- the state

type stockPartState struct {
	ID      string `json:"id"`
	Name    string `json:"name"`
	State   string `json:"state"` // running | stopped | absent | stays
	MB      int    `json:"mb"`    // held now, or when it was stopped
	Why     string `json:"why,omitempty"`
	WithJob string `json:"with,omitempty"` // what stopped with it
}

type stockState struct {
	On    bool             `json:"on"`
	Busy  string           `json:"busy"` // "", stopping, starting
	Step  string           `json:"step"`
	Parts []stockPartState `json:"parts"`
	Freed int              `json:"freedMB"`
	Avail int              `json:"availMB"`
	Total int              `json:"totalMB"`
	Fault string           `json:"fault,omitempty"`
}

func (s *Stock) State() stockState {
	procs := s.os.Procs()
	st := stockState{On: s.k.Settings.Bool("freeMemory", true)}
	st.Avail, st.Total = s.os.Mem()
	s.mu.Lock()
	defer s.mu.Unlock()
	st.Busy, st.Step, st.Fault = s.busy, s.step, s.fault
	for _, p := range stockParts {
		ps := stockPartState{ID: p.ID, Name: p.Name, State: "running"}
		mine := named(procs, p.Procs)
		for _, q := range mine {
			ps.MB += q.MB + q.Swap
		}
		switch {
		case s.partOff(p.ID) && len(mine) > 0 && s.bad[p.ID] != "":
			ps.State, ps.Why = "stays", s.bad[p.ID] // it came back by itself, again and again
		case s.partOff(p.ID):
			ps.State, ps.MB = "stopped", s.freed[p.ID]
			st.Freed += ps.MB
			var with []string
			for _, l := range s.off {
				if l.Part == p.ID {
					with = append(with, l.Job)
				}
			}
			ps.WithJob = strings.Join(with, " ")
		case len(mine) == 0:
			ps.State = "absent"
		case s.bad[p.ID] != "":
			ps.State, ps.Why = "stays", s.bad[p.ID]
		}
		st.Parts = append(st.Parts, ps)
	}
	return st
}

func (s *Stock) publish() { s.k.Events.Publish("stock", s.State()) }

func (s *Stock) SetOn(on bool) error {
	if err := s.k.Settings.Set("freeMemory", on); err != nil {
		return err
	}
	s.mu.Lock()
	s.fault, s.fails, s.hold = "", 0, time.Time{}
	if on {
		s.bad, s.again, s.backs = map[string]string{}, map[string]bool{}, map[string][]time.Time{} // try every part again
		s.away, s.left = time.Time{}, false
	}
	s.mu.Unlock()
	s.k.Events.Publish("settings", map[string]any{"freeMemory": on})
	if !on {
		go func() { _ = s.Restore("Free memory is off"); s.publish() }()
	}
	return nil
}

func (k *Kernel) stockRoutes(mux *routeMux) {
	mux.HandleFunc("/api/stock", func(w http.ResponseWriter, r *http.Request) {
		if r.Method == http.MethodPost {
			var in struct{ On *bool }
			if err := readJSON(r, &in); err != nil || in.On == nil {
				writeErr(w, 400, errors.New("on is true or false"))
				return
			}
			if err := k.Stock.SetOn(*in.On); err != nil {
				writeErr(w, 500, err)
				return
			}
		}
		writeJSON(w, k.Stock.State())
	})
}

// Trial is the lab's way to stop and start one part by hand, to try the list
// on a real Kindle: op "stop" or "start" with a part's id, "restore" for all.
// With Free memory off a stop stands for stockTrial; what starts everything
// again otherwise (KindleOS quiet, another app in front) still does.
func (s *Stock) Trial(op, id string) (any, error) {
	var p *stockPart
	for i := range stockParts {
		if stockParts[i].ID == id {
			p = &stockParts[i]
		}
	}
	if op != "restore" && op != "state" && p == nil {
		return nil, errors.New("id= is one of stats, web, reader, home, framework")
	}
	var err error
	began := time.Now()
	switch op {
	case "state":
	case "restore":
		err = s.Restore("asked by the lab")
	case "stop", "start":
		s.op.Lock()
		if op == "stop" {
			s.mu.Lock()
			s.trial = time.Now().Add(stockTrial)
			s.mu.Unlock()
			err = s.stopPart(*p)
		} else {
			err = s.startPart(*p)
		}
		s.op.Unlock()
	default:
		return nil, errors.New("op= is state, stop, start or restore")
	}
	s.publish()
	return map[string]any{"state": s.State(), "seconds": int(time.Since(began).Seconds())}, err
}

// ---------------------------------------------------------------- the Kindle

type kindleStock struct{}

// stockJobLine: "framework start/running, process 4025", also with an
// instance "(tty1)", and the older "framework (start) running, process 4025".
var stockJobLine = regexp.MustCompile(`^([^\s(]+)(?: \([^)]*\))? \(?(start|stop|respawn)\)?[/ ]([a-z-]+)(?:, process (\d+))?`)

func parseJobs(out string) []stockJob {
	var jobs []stockJob
	for _, ln := range strings.Split(out, "\n") {
		m := stockJobLine.FindStringSubmatch(strings.TrimRight(ln, "\r "))
		if m == nil {
			continue
		}
		pid, _ := strconv.Atoi(m[4])
		jobs = append(jobs, stockJob{Name: m[1], Running: m[2] == "start" && m[3] == "running", PID: pid})
	}
	return jobs
}

func (kindleStock) Jobs() ([]stockJob, error) {
	out, err := run("initctl", "list")
	jobs := parseJobs(out)
	if len(jobs) == 0 {
		if err == nil {
			err = errors.New("no jobs listed")
		}
		return nil, fmt.Errorf("initctl list: %v", err)
	}
	return jobs, nil
}

// stockLoud: programs that crash while they are being stopped, by job. Told
// to end, Amazon's Home aborts, and the Kindle writes a crash report about it
// (3.5 MB in documents/, where it shows up as a book) and may say "Collecting
// Debug Info" (2026-12-23). Held still first it doesn't hear that it should
// end, and its job ends it for good when the time it gives is over.
var stockLoud = map[string]string{"kppmainapp": "KPPMainApp", "KPPMainApp": "KPPMainApp"}

func (kindleStock) Do(verb, job string) error {
	if err := stockAllowed(verb, job); err != nil {
		return err
	}
	if name := stockLoud[job]; verb == "stop" && name != "" {
		for _, p := range named(procTable(), []string{name}) {
			if pid := p.PID; freeze(pid, true) == nil {
				defer func() { _ = freeze(pid, false) }() // one that is still there goes on
			}
		}
	}
	ctx, cancel := context.WithTimeout(context.Background(), 90*time.Second)
	defer cancel()
	out, err := exec.CommandContext(ctx, verb, job).CombinedOutput()
	if err != nil {
		return fmt.Errorf("%v: %s", err, strings.TrimSpace(string(out)))
	}
	return nil
}

func (kindleStock) Procs() []stockProc { return procTable() }

func (kindleStock) FrameworkUp() bool { return lipcGetInt("com.lab126.kaf", "frameworkStarted") == 1 }

func (kindleStock) Mem() (avail, total int) {
	b, _ := os.ReadFile("/proc/meminfo")
	for _, ln := range strings.Split(string(b), "\n") {
		f := strings.Fields(ln)
		if len(f) < 2 {
			continue
		}
		kb, _ := strconv.Atoi(f[1])
		switch f[0] {
		case "MemAvailable:":
			avail = kb / 1024
		case "MemTotal:":
			total = kb / 1024
		}
	}
	return
}

// ---------------------------------------------------------------- pretending

// stockPretend is a Kindle's process table for the simulator and the tests.
type stockPretend struct {
	mu    sync.Mutex
	delay time.Duration
	procs map[string]stockProc // by job
	jobs  []stockJob
	with  map[string][]string // stopping a job stops these too
	back  map[string]bool     // comes back by itself
	fail  map[string]error    // "stop framework" → error
	up    int                 // so many looks until the framework says it's up
	log   []string
	pid   int
}

func newStockPretend(delay time.Duration) *stockPretend {
	o := &stockPretend{delay: delay, procs: map[string]stockProc{}, with: map[string][]string{}, back: map[string]bool{}, fail: map[string]error{}, pid: 4000}
	for _, p := range []struct {
		job, name string
		mb, swap  int
	}{
		{"lab126_gui", "", 0, 0}, {"statusbar", "JunoStatusBarDr", 3, 0}, {"powerd", "powerd", 1, 1}, {"blanket", "blanket", 0, 2},
		{"appmgrd", "appmgrd", 3, 0}, {"framework", "cvm", 47, 59}, {"kppmainapp", "KPPMainApp", 24, 25},
		{"fastmetrics", "fastmetrics", 4, 0}, {"webreader", "webreader", 0, 4}, {"kfxreader", "kfxreader", 1, 3}, {"kfxview", "kfxview", 0, 2},
	} {
		o.pid += 7
		j := stockJob{Name: p.job, Running: true}
		if p.name != "" {
			j.PID = o.pid
			o.procs[p.job] = stockProc{PID: o.pid, PPID: 1, Name: p.name, MB: p.mb, Swap: p.swap}
		}
		o.jobs = append(o.jobs, j)
	}
	return o
}

func (o *stockPretend) Procs() []stockProc {
	o.mu.Lock()
	defer o.mu.Unlock()
	var out []stockProc
	for _, j := range o.jobs {
		if p, ok := o.procs[j.Name]; ok && j.Running {
			out = append(out, p)
		}
	}
	return out
}

func (o *stockPretend) Jobs() ([]stockJob, error) {
	o.mu.Lock()
	defer o.mu.Unlock()
	return append([]stockJob{}, o.jobs...), nil
}

func (o *stockPretend) set(name string, run bool) {
	for i := range o.jobs {
		if o.jobs[i].Name == name {
			o.jobs[i].Running = run
		}
	}
}

func (o *stockPretend) Do(verb, job string) error {
	time.Sleep(o.delay)
	o.mu.Lock()
	defer o.mu.Unlock()
	o.log = append(o.log, verb+" "+job)
	if err := stockAllowed(verb, job); err != nil { // as on the Kindle
		return err
	}
	if err := o.fail[verb+" "+job]; err != nil {
		return err
	}
	o.set(job, verb == "start")
	if verb == "stop" {
		for _, w := range o.with[job] {
			o.set(w, false)
		}
		if o.back[job] {
			o.pid++
			p := o.procs[job]
			p.PID = o.pid
			o.procs[job] = p
			o.set(job, true)
		}
	}
	return nil
}

// FrameworkUp: up looks later than its program runs.
func (o *stockPretend) FrameworkUp() bool {
	o.mu.Lock()
	defer o.mu.Unlock()
	if o.up > 0 {
		o.up--
		return false
	}
	return true
}

func (o *stockPretend) Mem() (avail, total int) {
	avail, total = 387, 474
	for _, p := range o.Procs() {
		avail -= p.MB + p.Swap
	}
	return
}
