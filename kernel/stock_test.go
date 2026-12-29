package main

import (
	"encoding/json"
	"errors"
	"net/http"
	"net/http/httptest"
	"os"
	"os/exec"
	"path/filepath"
	"reflect"
	"regexp"
	"runtime"
	"strings"
	"testing"
	"time"
)

// fastStock shortens every wait of stock.go and gives the kernel a pretend
// Kindle without delays, and a view the test moves by hand.
func fastStock(t *testing.T) (*Kernel, *stockPretend, *stockView) {
	t.Helper()
	k := newTestKernel(t)
	old := []time.Duration{stockGone, stockUp, stockStep}
	stockGone, stockUp, stockStep = 60*time.Millisecond, 60*time.Millisecond, time.Millisecond
	t.Cleanup(func() { stockGone, stockUp, stockStep = old[0], old[1], old[2] })
	o := newStockPretend(0)
	k.Stock.os = o
	k.Stock.front, k.Stock.between, k.Stock.stay = stockFront, stockBetween, 10*time.Millisecond
	v := &stockView{Front: true, Up: time.Hour}
	k.Stock.view = func() stockView { v.On = k.Settings.Bool("freeMemory", true); return *v }
	return k, o, v
}

// drive ticks every 5 s of pretend time; the shell answers each time.
func drive(s *Stock, v *stockView, from time.Time, ticks int, answers bool) (time.Time, []string) {
	var did []string
	for i := 0; i < ticks; i++ {
		from = from.Add(5 * time.Second)
		if answers {
			v.Poll = from
		}
		if d := s.tick(from); d != "" {
			did = append(did, d)
			s.mu.Lock()
			if strings.HasPrefix(d, "stop") {
				s.stopAt = from // the pretend clock
			}
			s.mu.Unlock()
		}
	}
	return from, did
}

func runs(o *stockPretend, job string) bool {
	jobs, _ := o.Jobs()
	return runningJobs(jobs)[job]
}

func TestStockStopsOneAtATime(t *testing.T) {
	k, o, v := fastStock(t)
	s := k.Stock
	// (the choice is on from the start, since 28 Dec 2026: Amazon's side stays closed while
	// KindleOS works. Turned off, nothing is stopped.)
	if !k.Settings.Bool("freeMemory", false) {
		t.Fatal("a new Kindle leaves Amazon's programs running: the choice is off")
	}
	if err := k.Settings.Set("freeMemory", false); err != nil {
		t.Fatal(err)
	}
	now := time.Now()
	now, did := drive(s, v, now, 20, true)
	if len(did) != 0 || len(o.log) != 0 {
		t.Fatalf("off, and it did %v %v", did, o.log)
	}
	if err := s.SetOn(true); err != nil {
		t.Fatal(err)
	}
	now, did = drive(s, v, now, 1, true)
	if len(did) != 0 && did[0] != "stop stats" {
		t.Fatalf("first: %v", did)
	}
	_, more := drive(s, v, now, 40, true)
	did = append(did, more...)
	want := []string{"stop stats", "stop web", "stop reader", "stop home", "stop framework"}
	if !reflect.DeepEqual(did, want) {
		t.Fatalf("did %v, want %v", did, want)
	}
	if want := []string{"stop fastmetrics", "stop webreader", "stop kfxreader", "stop kfxview", "stop kppmainapp", "stop framework"}; !reflect.DeepEqual(o.log, want) {
		t.Fatalf("asked the Kindle for %v", o.log)
	}
	st := s.State()
	if st.Freed != 169 || !st.On || st.Busy != "" {
		t.Errorf("state %+v", st)
	}
	for _, need := range []string{"powerd", "blanket", "appmgrd", "lab126_gui", "statusbar"} {
		if !runs(o, need) {
			t.Errorf("%s was stopped", need)
		}
	}
	// leaving: they start again, the last stopped first, and only then the Home
	o.log = nil
	opened := make(chan []string, 1)
	starting, err := s.Leave("test", func() error {
		o.mu.Lock()
		defer o.mu.Unlock()
		opened <- append([]string{}, o.log...)
		return nil
	})
	if !starting || err != nil {
		t.Fatalf("Leave: %v %v", starting, err)
	}
	select {
	case log := <-opened:
		if want := []string{"start framework", "start kppmainapp", "start kfxreader", "start kfxview", "start webreader", "start fastmetrics"}; !reflect.DeepEqual(log, want) {
			t.Fatalf("before the Home opened: %v", log)
		}
	case <-time.After(10 * time.Second):
		t.Fatal("the Home never opened")
	}
	if _, err := os.Stat(s.path()); !os.IsNotExist(err) {
		t.Error("the note of what is stopped is still there")
	}
}

// Nothing stops too soon, over another app, asleep, or while KindleOS is quiet.
func TestStockWaits(t *testing.T) {
	for _, c := range []struct {
		name string
		set  func(v *stockView)
		ans  bool
	}{
		{"just started", func(v *stockView) { v.Up = time.Minute }, true},
		{"another app in front", func(v *stockView) { v.Front = false }, true},
		{"locked", func(v *stockView) { v.Locked = true }, true},
		{"KindleOS doesn't answer", func(v *stockView) {}, false},
	} {
		k, o, v := fastStock(t)
		_ = k.Stock.SetOn(true)
		c.set(v)
		if _, did := drive(k.Stock, v, time.Now(), 30, c.ans); len(did) != 0 || len(o.log) != 0 {
			t.Errorf("%s: %v %v", c.name, did, o.log)
		}
	}
	// and not in the first half minute in front
	k, _, v := fastStock(t)
	_ = k.Stock.SetOn(true)
	if _, did := drive(k.Stock, v, time.Now(), 6, true); len(did) != 0 {
		t.Errorf("after 25 s in front: %v", did)
	}
	if _, did := drive(k.Stock, v, time.Now().Add(30*time.Second), 2, true); len(did) != 1 {
		t.Errorf("after 35 s in front: %v", did)
	}
}

// KindleOS goes quiet right after a stop: everything starts again and the
// choice goes off, with a notice.
func TestStockSilentAfterStop(t *testing.T) {
	k, o, v := fastStock(t)
	s := k.Stock
	_ = s.SetOn(true)
	now, did := drive(s, v, time.Now(), 9, true)
	if len(did) == 0 {
		t.Fatal("nothing was stopped")
	}
	v.Poll = now.Add(-time.Hour)
	s.mu.Lock()
	s.stopAt = now
	s.mu.Unlock()
	now, did = drive(s, v, now, 12, false)
	if len(did) != 0 {
		t.Fatalf("within the minute: %v", did)
	}
	_, did = drive(s, v, now, 2, false)
	if len(did) != 1 || did[0] != "failed" {
		t.Fatalf("after a minute: %v", did)
	}
	if k.Settings.Bool("freeMemory", true) || !runs(o, "fastmetrics") || len(s.off) != 0 {
		t.Errorf("still on, or still stopped: %v", s.off)
	}
	if s.State().Fault == "" {
		t.Error("the page can't say why it went off")
	}
	items, _, _ := k.Notify.List()
	found := false
	for _, it := range items {
		found = found || it.Kind == "system" && it.App == "settings" && it.Params["section"] == "memory"
	}
	if !found {
		t.Errorf("no notice: %+v", items)
	}
}

// A book for Amazon's reader waits until the framework says it's up, not only
// until its program runs; without the framework among them it doesn't.
func TestStockWaitsForTheFramework(t *testing.T) {
	old := stockFwk
	stockFwk = 200 * time.Millisecond
	defer func() { stockFwk = old }()
	for _, c := range []struct {
		id   string
		up   int
		left int
	}{{"framework", 5, 0}, {"stats", 5, 5}, {"framework", 1 << 30, -1}} {
		k, o, _ := fastStock(t)
		k.Sim = true // Ready is short
		if _, err := k.Stock.Trial("stop", c.id); err != nil {
			t.Fatal(err)
		}
		o.up = c.up
		if err := k.Stock.Restore("test"); err != nil {
			t.Errorf("%s: %v", c.id, err)
		}
		if c.left >= 0 && o.up != c.left {
			t.Errorf("%s: %d looks left, want %d", c.id, o.up, c.left)
		}
	}
}

// Everything else starts only once the framework is up, also what stopped
// along with it: all at once the framework took so long that the Kindle called
// it a crash.
func TestStockFrameworkFirst(t *testing.T) {
	k, o, _ := fastStock(t)
	k.Sim = true
	o.with["framework"] = []string{"scanner"}
	o.jobs = append(o.jobs, stockJob{Name: "scanner", Running: true})
	for i := range stockParts {
		if _, err := k.Stock.Trial("stop", stockParts[i].ID); err != nil {
			t.Fatal(err)
		}
	}
	o.up, o.log = 6, nil
	early := make(chan string, 1)
	done := make(chan bool)
	go func() {
		defer close(early)
		for {
			o.mu.Lock()
			up, log := o.up, strings.Join(o.log, ",")
			o.mu.Unlock()
			if up > 0 && strings.Contains(log, ",") {
				early <- log
				return
			}
			select {
			case <-done:
				return
			default:
				time.Sleep(time.Millisecond)
			}
		}
	}()
	if err := k.Stock.Restore("test"); err != nil {
		t.Fatal(err)
	}
	close(done)
	if log := <-early; log != "" {
		t.Errorf("before the framework was up: %s", log)
	}
	if want := []string{"start framework", "start scanner", "start kppmainapp", "start kfxreader", "start kfxview", "start webreader", "start fastmetrics"}; !reflect.DeepEqual(o.log, want) {
		t.Errorf("started %v", o.log)
	}
}

// What KindleOS stopped stays stopped: a part that Amazon's side starts again is stopped once
// more, and its jobs are never forgotten meanwhile. One that keeps coming back is left alone.
func TestStockStaysStopped(t *testing.T) {
	k, o, v := fastStock(t)
	s := k.Stock
	old := stockLook
	stockLook = 20 * time.Second
	t.Cleanup(func() { stockLook = old })
	now, _ := drive(s, v, time.Now(), 40, true)
	if !k.Settings.Bool("freeMemory", false) || runs(o, "kppmainapp") || runs(o, "framework") || len(s.State().Parts) != 5 {
		t.Fatalf("all of them stop by themselves on a new Kindle: %v", o.log)
	}
	lines := len(s.off)
	// Amazon's Home starts again by itself
	for round := 1; round < stockBacks; round++ {
		o.mu.Lock()
		o.set("kppmainapp", true)
		o.log = nil
		o.mu.Unlock()
		var did []string
		now, did = drive(s, v, now, 16, true)
		if strings.Join(did, " ") != "stop home" || runs(o, "kppmainapp") || strings.Join(o.log, " ") != "stop kppmainapp" {
			t.Fatalf("round %d: it came back: %v %v", round, did, o.log)
		}
		if len(s.off) != lines || s.again["home"] {
			t.Fatalf("round %d: the note: %v", round, s.off)
		}
		for _, p := range s.State().Parts {
			if p.State != "stopped" {
				t.Fatalf("round %d: %+v", round, p)
			}
		}
	}
	// the third time within an hour: left running, and said
	o.mu.Lock()
	o.set("kppmainapp", true)
	o.log = nil
	o.mu.Unlock()
	now, did := drive(s, v, now, 30, true)
	if len(did) != 0 || len(o.log) != 0 || !runs(o, "kppmainapp") {
		t.Fatalf("it wrestles with the Kindle: %v %v", did, o.log)
	}
	for _, p := range s.State().Parts {
		if want := map[bool]string{true: "stays", false: "stopped"}[p.ID == "home"]; p.State != want || p.ID == "home" && !strings.Contains(p.Why, "by itself") {
			t.Fatalf("%+v", p)
		}
	}
	// nothing is looked at while the Kindle sleeps, another app is in front, or the owner has left
	o.mu.Lock()
	o.set("fastmetrics", true)
	o.mu.Unlock()
	v.Locked = true
	if now, did = drive(s, v, now, 12, true); len(did) != 0 || s.again["stats"] {
		t.Fatalf("asleep: %v", did)
	}
	v.Locked = false
	if now, did = drive(s, v, now, 16, true); strings.Join(did, " ") != "stop stats" || runs(o, "fastmetrics") {
		t.Fatalf("awake again: %v", did)
	}
	// starting all of them again forgets nothing: every job that was noted runs
	if err := s.Restore("the test"); err != nil {
		t.Fatal(err)
	}
	for _, j := range []string{"fastmetrics", "webreader", "kfxreader", "kfxview", "kppmainapp", "framework"} {
		if !runs(o, j) {
			t.Errorf("%s doesn't run after starting them again", j)
		}
	}
	if len(s.off) != 0 {
		t.Errorf("still noted: %v", s.off)
	}
	_ = now
}

// The lab stops one part by hand with Free memory off: it stays stopped, nothing
// else is, and it starts again by itself when its time is over, when KindleOS
// goes quiet, and when another app comes to the front.
func TestStockTrialStands(t *testing.T) {
	for _, end := range []string{"time", "quiet", "left"} {
		k, o, v := fastStock(t)
		s := k.Stock
		if err := k.Settings.Set("freeMemory", false); err != nil {
			t.Fatal(err)
		}
		if _, err := s.Trial("stop", "stats"); err != nil {
			t.Fatal(err)
		}
		now, did := drive(s, v, time.Now(), 60, true)
		if len(did) != 0 || runs(o, "fastmetrics") || !runs(o, "webreader") {
			t.Fatalf("%s: a trial of one part: %v", end, did)
		}
		want := "restore"
		switch end {
		case "time":
			now = now.Add(stockTrial)
			v.Poll = now
			_, did = drive(s, v, now, 1, true)
		case "quiet":
			want = "failed"
			_, did = drive(s, v, now, 14, false)
		case "left":
			v.Front = false
			_, did = drive(s, v, now, 4, true)
		}
		if len(did) != 1 || did[0] != want || !runs(o, "fastmetrics") {
			t.Errorf("%s: %v, running %v", end, did, runs(o, "fastmetrics"))
		}
	}
}

// Quiet later on (a hung browser): twice they only start again, the third
// time the choice goes off. Asleep, being quiet is right.
func TestStockSilentLater(t *testing.T) {
	k, o, v := fastStock(t)
	s := k.Stock
	_ = s.SetOn(true)
	now := time.Now()
	for round := 1; round <= stockMaxFail; round++ {
		var did []string
		now = now.Add(stockPause)
		v.Poll = now
		s.mu.Lock()
		s.frontAt = now
		s.mu.Unlock()
		now, did = drive(s, v, now, 60, true)
		if len(did) != 5 {
			t.Fatalf("round %d: %v", round, did)
		}
		v.Locked = true
		if now, did = drive(s, v, now, 60, false); len(did) != 0 {
			t.Fatalf("asleep: %v", did)
		}
		v.Locked, v.Power = false, now // it woke up
		// a page that is quiet for minutes is started anew first (hangwatch.go): Amazon's programs stay
		if now, did = drive(s, v, now, int(stockHung/(5*time.Second)), false); len(did) != 0 {
			t.Fatalf("just woken, and until its own browser was started anew: %v", did)
		}
		if now, did = drive(s, v, now, 2, false); len(did) != 1 || did[0] != "failed" {
			t.Fatalf("round %d, quiet: %v", round, did)
		}
		if !runs(o, "framework") || !runs(o, "kppmainapp") {
			t.Fatal("not started again")
		}
		if on := k.Settings.Bool("freeMemory", false); on != (round < stockMaxFail) {
			t.Fatalf("round %d: on is %v", round, on)
		}
	}
}

// Another app in front without being asked: they start again.
func TestStockLeftByItself(t *testing.T) {
	k, o, v := fastStock(t)
	s := k.Stock
	_ = s.SetOn(true)
	now, _ := drive(s, v, time.Now(), 40, true)
	if runs(o, "framework") {
		t.Fatal("not stopped")
	}
	v.Front = false
	now, did := drive(s, v, now, 1, true)
	if len(did) != 0 {
		t.Fatalf("at once: %v (the crash watch opens KindleOS again first)", did)
	}
	_, did = drive(s, v, now, 2, true)
	if len(did) != 1 || !runs(o, "framework") || !runs(o, "kppmainapp") {
		t.Fatalf("%v", did)
	}
}

// KindleOS's own page starts again (too much memory, or a crash of the browser):
// that is no other app, and Amazon's programs stay stopped. Unless it never comes.
func TestStockStaysWhileThePageStartsAgain(t *testing.T) {
	k, o, v := fastStock(t)
	s := k.Stock
	_ = s.SetOn(true)
	now, _ := drive(s, v, time.Now(), 40, true)
	step := 5 * time.Second
	for _, comes := range []bool{true, false} {
		if runs(o, "framework") {
			t.Fatal("not stopped")
		}
		v.Front = false
		s.Coming(now)
		began := now
		for now.Sub(began) < stockComing {
			if did := s.tick(now); did != "" {
				t.Fatalf("%v after the page's end: %q", now.Sub(began), did)
			}
			if comes && now.Sub(began) >= 20*time.Second {
				break
			}
			now = now.Add(step)
		}
		if comes {
			s.Back() // the page says hello
			v.Front, v.Poll = true, now
			if did := s.tick(now); did != "" || runs(o, "framework") {
				t.Fatalf("back again: %q", did)
			}
			continue
		}
		if did := s.tick(now); did != "restore" || !runs(o, "framework") {
			t.Fatalf("it never came: %q", did)
		}
	}
	// and the next time somebody really opens another app, they start as ever
	v.Front = true
	now, _ = drive(s, v, now.Add(stockPause), 60, true)
	if runs(o, "framework") {
		t.Fatal("in front again for five minutes, and nothing was stopped")
	}
	s.Back()
	v.Front = false
	if _, did := drive(s, v, now, 4, true); len(did) != 1 || !runs(o, "framework") {
		t.Fatalf("another app: %v", did)
	}
}

// After leaving, nothing stops until KindleOS is back.
func TestStockAwayUntilBack(t *testing.T) {
	k, o, v := fastStock(t)
	s := k.Stock
	_ = s.SetOn(true)
	now := time.Now()
	if starting, _ := s.Leave("home", func() error { return nil }); starting {
		t.Error("nothing was stopped, and it says it starts them")
	}
	now, did := drive(s, v, now, 10, true)
	if len(did) != 0 {
		t.Fatalf("still in front just after leaving: %v", did)
	}
	v.Front = false
	now, did = drive(s, v, now, 60, true)
	if len(did) != 0 || len(o.log) != 0 {
		t.Fatalf("away: %v", did)
	}
	v.Front = true
	if _, did = drive(s, v, now, 60, true); len(did) != 5 {
		t.Fatalf("back: %v", did)
	}
}

// What can't be stopped safely stays, with a reason, and the rest goes on.
func TestStockRefuses(t *testing.T) {
	k, o, v := fastStock(t)
	s := k.Stock
	o.back["webreader"] = true                              // comes back by itself
	o.with["kppmainapp"] = []string{"blanket"}              // takes sleep's dialogs with it
	o.fail["stop kfxreader"] = errors.New("unknown job")    // no such job
	o.with["framework"] = []string{"statusbar", "whatever"} // fine: noted and started again
	o.jobs = append(o.jobs, stockJob{Name: "whatever", Running: true})
	o.procs["fastmetrics"] = stockProc{PID: 9999, PPID: 1, Name: "fastmetrics", MB: 4} // no job runs it
	_ = s.SetOn(true)
	drive(s, v, time.Now(), 60, true)
	st := map[string]stockPartState{}
	for _, p := range s.State().Parts {
		st[p.ID] = p
	}
	for id, want := range map[string]string{"stats": "without a job", "web": "by itself", "reader": "unknown job", "home": "blanket"} {
		if st[id].State != "stays" || !strings.Contains(st[id].Why, want) {
			t.Errorf("%s: %+v, want %q", id, st[id], want)
		}
	}
	if st["framework"].State != "stopped" || st["framework"].WithJob != "framework whatever" {
		t.Errorf("framework: %+v", st["framework"])
	}
	if !runs(o, "blanket") || !runs(o, "kppmainapp") {
		t.Error("blanket wasn't started again")
	}
	o.set("statusbar", true)
	if err := s.Restore("test"); err != nil {
		t.Fatal(err)
	}
	if !runs(o, "whatever") || !runs(o, "framework") {
		t.Error("what stopped with the framework didn't start again")
	}
}

// Stopping never touches a protected job; starting one again always may, on
// the Kindle too (kindleStock.Do and the pretend one ask the same function).
func TestStockAllowed(t *testing.T) {
	for j := range stockKeep {
		if stockAllowed("stop", j) == nil || stockAllowed("start", j) != nil {
			t.Errorf("%s: may be stopped, or not started again", j)
		}
	}
	if stockAllowed("stop", "Pillow") == nil || stockAllowed("restart", "framework") == nil || stockAllowed("stop", "framework") != nil {
		t.Error("wrong rules")
	}
	for _, p := range stockParts {
		for _, j := range p.Jobs {
			if stockAllowed("stop", j) != nil {
				t.Errorf("%s: %s can never be stopped", p.ID, j)
			}
		}
	}
	if err := (kindleStock{}).Do("stop", "blanket"); err == nil || !strings.Contains(err.Error(), "allowed") {
		t.Errorf("the Kindle's own would stop blanket: %v", err)
	}
	if err := (kindleStock{}).Do("start", "no-such-job-as-this"); err != nil && strings.Contains(err.Error(), "allowed") {
		t.Errorf("the Kindle's own refuses to start: %v", err)
	}
}

// A companion that can't be started (a task that was passing by) is let go;
// a protected one that can't stays in the note, to be tried again.
func TestStockCompanions(t *testing.T) {
	k, o, v := fastStock(t)
	s := k.Stock
	o.with["framework"] = []string{"passing"}
	o.jobs = append(o.jobs, stockJob{Name: "passing", Running: true})
	o.fail["start passing"] = errors.New("unknown parameter")
	_ = s.SetOn(true)
	drive(s, v, time.Now(), 60, true)
	if !s.partOff("framework") {
		t.Fatal("the framework wasn't stopped")
	}
	if err := s.Restore("test"); err != nil || s.stopped() {
		t.Errorf("the rest is held up: %v, %v", err, s.off)
	}
	o.set("passing", true)
	o.with["framework"] = []string{"powerd"}
	o.fail["start powerd"] = errors.New("busy")
	if err := s.stopPart(stockParts[4]); err == nil || !strings.Contains(err.Error(), "powerd") {
		t.Errorf("powerd went with it: %v", err)
	}
	if !s.stopped() || !runs(o, "framework") {
		t.Error("powerd is forgotten, or the framework is down")
	}
	delete(o.fail, "start powerd")
	if err := s.Restore("again"); err != nil || !runs(o, "powerd") || s.stopped() {
		t.Errorf("powerd isn't back: %v %v", err, s.off)
	}
}

func TestStockJobsFor(t *testing.T) {
	p := stockParts[4]
	procs := []stockProc{{PID: 4025, PPID: 4000, Name: "cvm"}, {PID: 4000, PPID: 1, Name: "sh"}}
	if j, err := jobsFor(p, procs, []stockJob{{Name: "framework", Running: true, PID: 4000}}); err != nil || len(j) != 1 {
		t.Errorf("a program its job's script started: %v %v", j, err)
	}
	if j, err := jobsFor(p, procs, []stockJob{{Name: "framework", Running: true}}); err != nil || len(j) != 1 {
		t.Errorf("a job without a process: %v %v", j, err)
	}
	if _, err := jobsFor(p, procs, []stockJob{{Name: "lab126_gui", Running: true, PID: 4000}, {Name: "framework", Running: false}}); err == nil {
		t.Error("the interface's parent job would be stopped")
	}
	if (kindleStock{}).Do("stop", "lab126_gui") == nil || (kindleStock{}).Do("restart", "framework") == nil {
		t.Error("the Kindle's side takes anything")
	}
}

func TestParseJobs(t *testing.T) {
	got := parseJobs("framework start/running, process 4025\nstatusbar stop/waiting\r\ntty (1) start/running, process 77\n\tpre-start process 9\npowerd (start) running, process 1788\nlab126_gui start/running\nx start/pre-start, process 12\n")
	want := []stockJob{{"framework", true, 4025}, {"statusbar", false, 0}, {"tty", true, 77}, {"powerd", true, 1788}, {"lab126_gui", true, 0}, {"x", false, 12}}
	if !reflect.DeepEqual(got, want) {
		t.Errorf("%+v", got)
	}
}

// A new kosd knows what the last one stopped; a restarted Kindle runs it all
// again, and the note goes.
func TestStockNote(t *testing.T) {
	k, o, v := fastStock(t)
	_ = k.Stock.SetOn(true)
	drive(k.Stock, v, time.Now(), 40, true)
	b, err := os.ReadFile(k.Stock.path())
	if err != nil || !strings.Contains(string(b), "home kppmainapp\n") {
		t.Fatalf("note %q %v", b, err)
	}
	next := &Stock{k: k, os: o, freed: map[string]int{}, bad: map[string]string{}}
	next.load()
	if len(next.off) != 6 {
		t.Fatalf("the next kosd knows %v", next.off)
	}
	// and how much memory each of them held (after an update it said 0 MB)
	if len(next.freed) == 0 || !reflect.DeepEqual(next.freed, k.Stock.freed) {
		t.Fatalf("freed %v, the next kosd says %v", k.Stock.freed, next.freed)
	}
	if err := next.Restore("test"); err != nil || !runs(o, "framework") {
		t.Fatalf("and starts them: %v", err)
	}
	_ = os.WriteFile(k.Stock.path(), b, 0o644)
	_ = os.WriteFile(k.Stock.freedPath(), []byte(`{"home":73,"web":-5,"reader":999999}`), 0o644)
	after := &Stock{k: k, os: o, freed: map[string]int{}, bad: map[string]string{}}
	after.load()
	if len(after.freed) != 0 {
		t.Errorf("nothing is stopped, and yet freed: %v", after.freed)
	}
	if _, err := os.Stat(k.Stock.path()); len(after.off) != 0 || !os.IsNotExist(err) {
		t.Errorf("after a restart of the Kindle: %v", after.off)
	}
	// stock.sh started them behind kosd's back: it notices
	_ = os.Remove(k.Stock.path())
	drive(k.Stock, v, time.Now().Add(time.Hour), 1, true)
	if len(k.Stock.off) > 1 { // it may already have stopped the first again
		t.Errorf("still thinks they are stopped: %v", k.Stock.off)
	}
}

func TestStockAndBootRoutes(t *testing.T) {
	k, _, _ := fastStock(t)
	h := k.Routes()
	ask := func(m, p, body string) (int, map[string]any) {
		w := httptest.NewRecorder()
		h.ServeHTTP(w, httptest.NewRequest(m, p, strings.NewReader(body)))
		var d map[string]any
		_ = json.Unmarshal(w.Body.Bytes(), &d)
		return w.Code, d
	}
	if c, _ := ask("POST", "/api/stock", `{}`); c != 400 {
		t.Errorf("no choice: %d", c)
	}
	if c, d := ask("POST", "/api/stock", `{"on":true}`); c != 200 || d["on"] != true || len(d["parts"].([]any)) != 5 {
		t.Errorf("on: %d %v", c, d)
	}
	if c, d := ask("GET", "/api/boot", ""); c != 200 || d["on"] != false {
		t.Errorf("boot: %d %v", c, d)
	}
	_ = os.WriteFile(k.bootTriesPath(), []byte("3\n"), 0o644)
	if _, d := ask("GET", "/api/boot", ""); d["held"] != "tries" {
		t.Errorf("after three bad starts: %v", d)
	}
	if c, d := ask("POST", "/api/boot", `{"on":true}`); c != 200 || d["on"] != true || d["held"] != "" {
		t.Errorf("boot on: %d %v", c, d)
	}
	_ = os.WriteFile(filepath.Join(k.Root, "NOBOOT"), nil, 0o644)
	if _, d := ask("GET", "/api/boot", ""); d["held"] != "file" {
		t.Errorf("with NOBOOT: %v", d)
	}
	if c, d := ask("POST", "/api/boot", `{"on":false}`); c != 200 || d["on"] != false {
		t.Errorf("boot off: %d %v", c, d)
	}
	for _, p := range []string{"/api/stock", "/api/boot"} {
		if !kidsBlocked(httptest.NewRequest(http.MethodPost, p, nil)) {
			t.Errorf("%s works in the Kids profile", p)
		}
	}
}

// Three minutes of KindleOS answering clear the count of tries.
func TestBootWell(t *testing.T) {
	k := newTestKernel(t)
	_ = os.WriteFile(k.bootTriesPath(), []byte("1\n"), 0o644)
	if k.bootOK(time.Now()) {
		t.Fatal("before KindleOS opened")
	}
	k.boot.hello()
	k.shellPolled()
	if k.bootOK(time.Now()) {
		t.Fatal("at once")
	}
	later := time.Now().Add(bootWell + time.Second)
	if k.bootOK(later.Add(time.Minute)) {
		t.Fatal("KindleOS is quiet: not well")
	}
	k.hang.poll = later
	if !k.bootOK(later) {
		t.Fatal("three minutes of answering")
	}
	if _, err := os.Stat(k.bootTriesPath()); !os.IsNotExist(err) {
		t.Fatal("the count is still there")
	}
}

// ---- the scripts, under this computer's sh with stand-ins

func scriptEnv(t *testing.T, stubs map[string]string) (sh, root string, run func(script string, env []string, args ...string) (string, error)) {
	t.Helper()
	sh, err := exec.LookPath("sh")
	if err != nil {
		t.Skip("no sh on this computer")
	}
	root = t.TempDir()
	dir := t.TempDir()
	for n, body := range stubs {
		if err := os.WriteFile(filepath.Join(dir, n), []byte("#!/bin/sh\n"+body+"\n"), 0o755); err != nil {
			t.Fatal(err)
		}
	}
	for _, d := range []string{"bin", "config", "cache", "logs"} {
		_ = os.MkdirAll(filepath.Join(root, d), 0o755)
	}
	sep := ":"
	if runtime.GOOS == "windows" {
		sep = ";"
	}
	return sh, root, func(script string, env []string, args ...string) (string, error) {
		// the scripts put the Kindle's folders first; here the stand-ins must win
		b, err := os.ReadFile(filepath.Join("..", "device", "kindleos", "bin", script))
		if err != nil {
			t.Fatal(err)
		}
		var keep []string
		for _, ln := range strings.Split(string(b), "\n") {
			if !strings.HasPrefix(ln, "export PATH=") {
				keep = append(keep, ln)
			}
		}
		f := filepath.Join(dir, "run-"+script)
		if err := os.WriteFile(f, []byte(strings.Join(keep, "\n")), 0o755); err != nil {
			t.Fatal(err)
		}
		cmd := exec.Command(sh, append([]string{filepath.ToSlash(f)}, args...)...)
		cmd.Env = append(append(os.Environ(), "PATH="+dir+sep+os.Getenv("PATH"), "KOS_ROOT="+filepath.ToSlash(root), "KOS_LOCK="+filepath.ToSlash(root)+"/start-lock"), env...)
		out, err := cmd.CombinedOutput()
		return string(out), err
	}
}

func TestAutostartScript(t *testing.T) {
	_, root, run := scriptEnv(t, map[string]string{"mntroot": "echo $1 >> \"$KOS_ROOT/mnt\""})
	conf := filepath.Join(root, "kindleos.conf")
	env := []string{"KOS_BOOT_CONF=" + filepath.ToSlash(conf)}
	if out, err := run("autostart.sh", env, "status"); err != nil || strings.TrimSpace(out) != "off" {
		t.Fatalf("status: %q %v", out, err)
	}
	if out, err := run("autostart.sh", env, "on"); err != nil {
		t.Fatalf("on: %s %v", out, err)
	}
	job := read(t, conf)
	for _, want := range []string{"start on started framework", "task", "exec /bin/sh /mnt/us/kindleos/bin/boot.sh"} {
		if !strings.Contains(job, want) {
			t.Errorf("the job lacks %q:\n%s", want, job)
		}
	}
	for _, bad := range []string{"\nstop on", "\nrespawn", "bin/kosd"} {
		if strings.Contains(job, bad) {
			t.Errorf("the job has %q: kosd would stop with the framework", bad)
		}
	}
	if m := read(t, filepath.Join(root, "mnt")); m != "rw\nro" {
		t.Errorf("the system partition: %q", m)
	}
	if out, err := run("autostart.sh", env, "off"); err != nil {
		t.Fatalf("off: %s %v", out, err)
	}
	if _, err := os.Stat(conf); !os.IsNotExist(err) {
		t.Error("the job is still there")
	}
	if m := read(t, filepath.Join(root, "mnt")); m != "rw\nro\nrw\nro" {
		t.Errorf("the system partition was left writable: %q", m)
	}
	// a partition that stays read-only is an error, not a "yes"
	if _, err := run("autostart.sh", []string{"KOS_BOOT_CONF=" + filepath.ToSlash(filepath.Join(root, "no", "such", "x.conf"))}, "on"); err == nil {
		t.Error("said it worked")
	}
}

func TestBootScript(t *testing.T) {
	_, root, run := scriptEnv(t, map[string]string{
		"pidof":         "[ -f \"$KOS_ROOT/kosd-runs\" ]",
		"lipc-get-prop": "echo com.lab126.booklet.home",
	})
	put := func(rel, s string) {
		if err := os.WriteFile(filepath.Join(root, rel), []byte(s), 0o755); err != nil {
			t.Fatal(err)
		}
	}
	put("bin/start.sh", "#!/bin/sh\necho x >> \"$KOS_ROOT/opened\"\n")
	opened := func() int { return strings.Count(read(t, filepath.Join(root, "opened")), "x") }
	env := []string{"KOS_BOOT_ID=" + filepath.ToSlash(filepath.Join(root, "bootid")), "KOS_BOOT_SETTLE=0", "KOS_BOOT_WAIT=2"}
	boot := func(id string) {
		put("bootid", id+"\n")
		if out, err := run("boot.sh", env); err != nil {
			t.Fatalf("boot.sh: %s %v", out, err)
		}
	}
	boot("one")
	if opened() != 1 || read(t, filepath.Join(root, "config", "boot-tries")) != "1" {
		t.Fatalf("the first start: opened %d times", opened())
	}
	boot("one") // the framework started again: Free memory, not the Kindle
	if opened() != 1 {
		t.Fatal("opened again without a restart")
	}
	put("kosd-runs", "")
	boot("two")
	if opened() != 1 {
		t.Fatal("opened over a KindleOS that runs")
	}
	_ = os.Remove(filepath.Join(root, "kosd-runs"))
	boot("three")
	boot("four")
	if opened() != 3 {
		t.Fatalf("opened %d times", opened())
	}
	boot("five") // three starts that never went well
	if opened() != 3 || !strings.Contains(read(t, filepath.Join(root, "logs", "start.log")), "3 starts didn't go well") {
		t.Fatal("it keeps trying")
	}
	put("config/boot-tries", "0\n")
	put("NOBOOT", "")
	boot("six")
	if opened() != 3 {
		t.Fatal("NOBOOT is ignored")
	}
}

func TestStockScript(t *testing.T) {
	_, root, run := scriptEnv(t, map[string]string{
		// needy starts at the second try
		"start": "echo $1 >> \"$KOS_ROOT/started\"; [ $1 != needy ] || [ $(grep -c needy \"$KOS_ROOT/started\") -gt 1 ]", "sleep": "",
		// the framework is up at the third look, and nothing else starts before
		"lipc-get-prop": "echo x >> \"$KOS_ROOT/looks\"; [ $(grep -c x \"$KOS_ROOT/looks\") -lt 3 ] || { echo up >> \"$KOS_ROOT/started\"; echo 1; }"})
	list := filepath.Join(root, "cache", "stock-stopped")
	_ = os.WriteFile(list, []byte("stats fastmetrics\nhome kppmainapp\nframework framework\nframework needy\nframework pillow\nframework x;reboot\n"), 0o644)
	if out, err := run("stock.sh", nil); err != nil {
		t.Fatalf("%s %v", out, err)
	}
	if got := read(t, filepath.Join(root, "started")); got != "framework\nup\nneedy\npillow\nkppmainapp\nfastmetrics\nneedy" {
		t.Errorf("started %q", got)
	}
	if _, err := os.Stat(list); !os.IsNotExist(err) {
		t.Error("the note is still there")
	}
	if out, err := run("stock.sh", nil); err != nil || out != "" {
		t.Errorf("with nothing stopped: %q %v", out, err)
	}
}

// An update with Amazon's programs stopped: the script starts them, waits until
// their Home can be opened, opens it, and only then ends the browser. Ended
// with KindleOS still in front, the Kindle put up "Application Error".
func TestUpdateWaitsForHome(t *testing.T) {
	const app = "com.andrythebeast.kindleos"
	_, root, run := scriptEnv(t, map[string]string{
		"start": `echo "start $1" >> "$KOS_ROOT/said"`, "usleep": "", "sqlite3": "cat > /dev/null", "nohup": `"$@"`,
		// once KindleOS was opened, Amazon's fresh Home comes out on top of it
		"sleep": `[ "$1" = 5 ] && [ ! -f "$KOS_ROOT/stolen" ] || exit 0
echo x > "$KOS_ROOT/stolen"
n=0; while [ $n -lt 3000 ] && ! grep -q "app://com.andry" "$KOS_ROOT/said"; do n=$((n+1)); done
echo com.lab126.booklet.home > "$KOS_ROOT/front"`,
		"pidof":   `case "$1" in kosd|mesquite|KPPMainApp) exit 0;; esac; exit 1`,
		"killall": `echo "killall $1, in front: $(cat "$KOS_ROOT/front")" >> "$KOS_ROOT/said"`,
		// the framework is up at the fifth look; before that its Home can't open
		"lipc-get-prop": `case "$2" in
frameworkStarted) echo x >> "$KOS_ROOT/looks"; [ $(grep -c x "$KOS_ROOT/looks") -lt 5 ] || echo 1 ;;
activeApp) cat "$KOS_ROOT/front" ;; esac`,
		"lipc-set-prop": `echo "$*" >> "$KOS_ROOT/said"
case "$3" in
*booklet.home) [ $(grep -c x "$KOS_ROOT/looks") -lt 5 ] || echo home > "$KOS_ROOT/front" ;;
app://*) echo ` + app + ` > "$KOS_ROOT/front" ;; esac`,
	})
	put := func(rel, s string) {
		p := filepath.Join(root, filepath.FromSlash(rel))
		_ = os.MkdirAll(filepath.Dir(p), 0o755)
		if err := os.WriteFile(p, []byte(s), 0o755); err != nil {
			t.Fatal(err)
		}
	}
	b, err := os.ReadFile(filepath.Join("..", "device", "kindleos", "bin", "stock.sh"))
	if err != nil {
		t.Fatal(err)
	}
	put("bin/stock.sh", strings.ReplaceAll(string(b), "export PATH=", "NOPATH="))
	put("ui/VERSION", "2\n")
	put("front", app+"\n")
	put("looks", "")
	put("cache/stock-stopped", "home kppmainapp\nframework framework\n")
	env := []string{"KOS_WAF=" + filepath.ToSlash(filepath.Join(root, "waf"))}
	if out, err := run("start.sh", env, "--reinstall"); err != nil {
		t.Fatalf("%s %v", out, err)
	}
	want := "start framework\nstart kppmainapp\ncom.lab126.appmgrd start app://com.lab126.booklet.home\n" +
		"killall mesquite, in front: home\ncom.lab126.appmgrd start app://" + app + "\ncom.lab126.appmgrd start app://" + app
	for i := 0; i < 50 && read(t, filepath.Join(root, "said")) != want; i++ {
		time.Sleep(50 * time.Millisecond) // the last two run in the background
	}
	if got := read(t, filepath.Join(root, "said")); got != want {
		t.Errorf("it did:\n%s\nnot:\n%s", got, want)
	}
	if _, err := os.Stat(filepath.Join(root, "cache", "stock-wait")); !os.IsNotExist(err) {
		t.Error("the note for kosd is still there")
	}
}

// An update with KindleOS open: the shell loads itself again, and neither
// Amazon's Home nor the browser's end is needed.
func TestUpdateInPlace(t *testing.T) {
	const app = "com.andrythebeast.kindleos"
	_, root, run := scriptEnv(t, map[string]string{
		"start": `echo "start $1" >> "$KOS_ROOT/said"`, "sleep": "", "usleep": "", "sqlite3": "cat > /dev/null", "nohup": `"$@"`,
		"pidof": "exit 0", "killall": `echo "killall $1" >> "$KOS_ROOT/said"`,
		"lipc-get-prop": "echo " + app, "lipc-set-prop": `echo "$*" >> "$KOS_ROOT/said"`,
	})
	put := func(rel, s string) {
		p := filepath.Join(root, filepath.FromSlash(rel))
		_ = os.MkdirAll(filepath.Dir(p), 0o755)
		if err := os.WriteFile(p, []byte(s), 0o755); err != nil {
			t.Fatal(err)
		}
	}
	index, err := os.ReadFile(filepath.Join("..", "ui", "index.html"))
	if err != nil {
		t.Fatal(err)
	}
	put("ui/index.html", string(index))
	put("ui/VERSION", "2\n")
	put("config/token", "abc")
	put("bin/kosd", "#!/bin/sh\necho \"kosd $3 $4 $5 $6\" >> \"$KOS_ROOT/said\"\n")
	waf := filepath.Join(root, "waf")
	if out, err := run("start.sh", []string{"KOS_WAF=" + filepath.ToSlash(waf)}, "--reinstall"); err != nil {
		t.Fatalf("%s %v", out, err)
	}
	m := regexp.MustCompile(`^kosd -ask reload -stamp (\d{9,})$`).FindStringSubmatch(read(t, filepath.Join(root, "said")))
	if m == nil {
		t.Fatalf("it did:\n%s", read(t, filepath.Join(root, "said")))
	}
	// every script and style of the page has the stamp, and only those changed
	page := read(t, filepath.Join(waf, "index.html"))
	files := regexp.MustCompile(`(?:src|href)="[^"]+\.(?:js|css)[^"]*"`).FindAllString(page, -1)
	for _, f := range files {
		if !strings.HasSuffix(f, "?b="+m[1]+`"`) {
			t.Errorf("%s has no stamp", f)
		}
	}
	if len(files) < 20 || strings.ReplaceAll(page, "?b="+m[1], "") != strings.TrimSpace(string(index)) {
		t.Errorf("%d files stamped, or the page changed otherwise", len(files))
	}
}

// KUAL's Stop gives the Kindle its own lock picture back, if it was away.
func TestStopGivesTheLockPictureBack(t *testing.T) {
	for parts, want := range map[string]bool{"langpicker blankwindow usb": true, "screensaver langpicker blankwindow usb": false} {
		_, root, run := scriptEnv(t, map[string]string{"start": "", "stop": "", "sleep": "", "usleep": "", "killall": "", "pidof": "exit 1", "nohup": `"$@"`, "iptables": "exit 1",
			"lipc-get-prop": `case "$*" in *blanket*) echo "` + parts + `";; esac`, "lipc-set-prop": `echo "$*" >> "$KOS_ROOT/said"`})
		if out, err := run("stop.sh", nil); err != nil {
			t.Fatalf("%s %v", out, err)
		}
		if got := strings.Contains(read(t, filepath.Join(root, "said")), "com.lab126.blanket load screensaver"); got != want {
			t.Errorf("with %q: taken back %v", parts, got)
		}
	}
}

// While a script waits for Amazon's Home, nothing is stopped again; a note
// left by one that died is not believed for ever.
func TestStockHoldsForTheScripts(t *testing.T) {
	s := &Stock{k: &Kernel{Root: t.TempDir()}}
	note := filepath.Join(s.k.Root, "cache", "stock-wait")
	if s.scripted(time.Now()) {
		t.Error("held without a note")
	}
	_ = os.MkdirAll(filepath.Dir(note), 0o755)
	_ = os.WriteFile(note, []byte("1\n"), 0o644)
	if !s.scripted(time.Now()) {
		t.Error("not held")
	}
	if s.scripted(time.Now().Add(stockScript + time.Second)) {
		t.Error("held by a forgotten note")
	}
}
