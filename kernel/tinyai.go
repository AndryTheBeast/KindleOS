package main

// The Kindle's own AI (item 77, package tiny): what runs with the computer
// off and the Wi-Fi off.
//
// Understanding a request is in the kernel itself: two small tables of
// numbers and the rules for dates, 150 KB, a few millionths of a second.
// What has weight, finding by meaning and speaking, is a program of its own:
// this same kosd started with -ai. It is started when it is asked, goes a
// minute after its last answer, and whatever happens to it (a model too
// large, a damaged file, no memory left) happens there: the kernel and the
// page go on.

import (
	"bufio"
	"bytes"
	"context"
	"encoding/binary"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"log"
	"math"
	"net/http"
	"os"
	"os/exec"
	"path/filepath"
	"runtime"
	"sort"
	"strconv"
	"strings"
	"sync"
	"sync/atomic"
	"time"

	"github.com/AndryTheBeast/KindleOS/kernel/tiny"
)

// tinyIdle: how long the helper stays after its last answer.
const tinyIdle = time.Minute

// tinyHelperMain is `kosd -ai [CACHE]`: the helper, asked on its standard
// input. `kosd -ai bench SHAPE DIR [PIECES]` measures once and ends.
func tinyHelperMain(args []string) {
	if os.Getenv("KOS_AI_NICE") != "0" { // (0: for measuring what the politeness costs)
		lowPriority() // the page and the kernel come first
	}
	// should the Kindle's memory ever run out, the system ends this program
	// before the kernel or the page (it holds nothing that would be lost)
	_ = os.WriteFile("/proc/self/oom_score_adj", []byte("800"), 0o644)
	if len(args) >= 1 && args[0] == "dot" {
		// the hand-written sum, tried by itself: should its instructions be
		// wrong for a processor, this small program falls, and nothing else
		fmt.Println(tiny.DotTrial())
		return
	}
	if len(args) == 2 && args[0] == "hog" {
		// (lab ai hog=MB: holds memory until its input ends, as a grown page does)
		tinyHog(args[1])
		return
	}
	if len(args) == 2 && args[0] == "sample" {
		// (tools/page-sweep.js: a Kindle with a made-up model on it, and a list to download from)
		if err := tinyWriteSamples(args[1]); err != nil {
			fmt.Fprintln(os.Stderr, err)
			os.Exit(1)
		}
		return
	}
	if len(args) >= 3 && args[0] == "bench" {
		q := tiny.Request{ID: 1, Op: "bench", Shape: args[1], Dir: args[2]}
		if len(args) > 3 {
			q.Pieces, _ = strconv.Atoi(args[3])
		}
		if len(args) > 4 {
			q.Rounds, _ = strconv.Atoi(args[4])
		}
		if _, err := os.Stat(args[1]); err == nil { // a model that is there
			q.Model, q.Shape = args[1], ""
		}
		b, _ := json.Marshal(q)
		in, w, err := os.Pipe()
		if err != nil {
			fmt.Fprintln(os.Stderr, "kosd -ai:", err)
			os.Exit(1)
		}
		w.Write(append(b, '\n'))
		w.Close()
		if err := tiny.Serve(in, os.Stdout, time.Hour, ""); err != nil {
			fmt.Fprintln(os.Stderr, "kosd -ai:", err)
			os.Exit(1)
		}
		return
	}
	cache := ""
	if len(args) > 0 {
		cache = args[0]
	}
	idle := tinyIdle
	if ms, _ := strconv.Atoi(os.Getenv("KOS_AI_IDLE_MS")); ms > 0 { // (the tests don't wait a minute)
		idle = time.Duration(ms) * time.Millisecond
	}
	if err := tiny.Serve(os.Stdin, os.Stdout, idle, cache); err != nil {
		fmt.Fprintln(os.Stderr, "kosd -ai:", err)
		os.Exit(1)
	}
}

// tinyHog holds so many MB of memory that can't be made smaller (a page's
// memory is mostly that), says "holding" and waits until its input ends, at
// most ten minutes. The system would end it before anything else.
func tinyHog(mbs string) {
	n, _ := strconv.Atoi(mbs)
	if n < 1 || n > 300 {
		fmt.Println("between 1 and 300 MB")
		return
	}
	_ = os.WriteFile("/proc/self/oom_score_adj", []byte("1000"), 0o644)
	b := make([]byte, n<<20)
	x := uint64(88172645463325252)
	for i := 0; i+8 <= len(b); i += 8 {
		x ^= x << 13
		x ^= x >> 7
		x ^= x << 17
		binary.LittleEndian.PutUint64(b[i:], x)
	}
	fmt.Println("holding")
	done := make(chan struct{})
	go func() { _, _ = io.Copy(io.Discard, os.Stdin); close(done) }()
	select {
	case <-done:
	case <-time.After(10 * time.Minute):
	}
	runtime.KeepAlive(b)
}

// tinyWhere says where the models lie and what the Kindle's storage is laid
// over (lab ai where=1): /mnt/us is a layer over /mnt/base-us.
func (k *Kernel) tinyWhere() map[string]any {
	out := map[string]any{"dir": k.tinyDir()}
	var lines []string
	if b, err := os.ReadFile("/proc/mounts"); err == nil {
		for _, ln := range strings.Split(string(b), "\n") {
			if strings.Contains(ln, "/mnt/") {
				lines = append(lines, ln)
			}
		}
	}
	out["mounts"] = lines
	if b, err := os.ReadFile("/proc/swaps"); err == nil {
		out["swaps"] = strings.TrimSpace(string(b))
	}
	for _, f := range []string{"/sys/block/zram0/disksize", "/sys/block/zram0/mem_used_total", "/proc/sys/vm/swappiness", "/proc/sys/vm/min_free_kbytes"} {
		if b, err := os.ReadFile(f); err == nil {
			out[filepath.Base(f)] = strings.TrimSpace(string(b))
		}
	}
	return out
}

// tinyDir is where the Kindle's models lie: kindleos/packs/ai.
func (k *Kernel) tinyDir() string { return filepath.Join(k.Root, "packs", "ai") }

// tinyMeasure runs the helper once, to measure (lab ai …): a speaking model
// that lies in packs/ai (model=its file), or one of chance in a known shape
// (shape=, written there and taken away again). With the Kindle's memory
// before and after, and the helper's own at its highest.
func (k *Kernel) tinyMeasure(a map[string]any) (map[string]any, error) {
	dir := k.tinyDir()
	if argStr(a, "where") != "" || argNum(a, "where", 0) != 0 {
		return k.tinyWhere(), nil
	}
	if argStr(a, "dot") != "" || argNum(a, "dot", 0) != 0 {
		// the hand-written sum alone, in a program of its own
		exe, err := os.Executable()
		if err != nil {
			return nil, err
		}
		ctx, end := context.WithTimeout(context.Background(), time.Minute)
		defer end()
		cmd := exec.CommandContext(ctx, exe, "-ai", "dot")
		dieWithParent(cmd)
		out, err := cmd.CombinedOutput()
		var v map[string]any
		if json.Unmarshal(bytes.TrimSpace(out), &v) != nil {
			return nil, fmt.Errorf("the trial ended badly (%v): %s", err, strings.TrimSpace(lastBytes(out, 300)))
		}
		return v, nil
	}
	what := argStr(a, "shape")
	if m := argStr(a, "model"); m != "" {
		if m != filepath.Base(m) || strings.HasPrefix(m, ".") {
			return nil, errors.New("model= is the name of a file in packs/ai")
		}
		what = filepath.Join(dir, m)
		if _, err := os.Stat(what); err != nil {
			return nil, fmt.Errorf("packs/ai has no %s", m)
		}
	} else {
		if what == "" {
			what = "smollm2-135m"
		}
		c, ok := tiny.Shapes[what]
		if !ok {
			var names []string
			for n := range tiny.Shapes {
				names = append(names, n)
			}
			sort.Strings(names)
			return nil, fmt.Errorf("shape= is one of %s", strings.Join(names, ", "))
		}
		need := c.Size()>>20 + 40
		if free, total := diskSpace(k.Root); total > 0 && free < need {
			return nil, fmt.Errorf("a model of that shape needs %d MB free for a moment, and %d are", need, free)
		}
	}
	pieces := int(argNum(a, "pieces", 8))
	exe, err := os.Executable()
	if err != nil {
		return nil, err
	}
	rounds := int(argNum(a, "rounds", 0)) // (so many answers more: what a hundred cost the battery)
	if rounds < 0 || rounds > 200 {
		rounds = 0
	}
	limit := 10*time.Minute + time.Duration(rounds)*10*time.Second
	if argNum(a, "hog", 0) > 0 {
		limit = 100 * time.Second // (with memory held, a trial that goes wrong is over soon)
	}
	ctx, end := context.WithTimeout(context.Background(), limit)
	defer end()
	before := memFacts()
	cmd := exec.CommandContext(ctx, exe, "-ai", "bench", what, dir, strconv.Itoa(pieces), strconv.Itoa(rounds))
	dieWithParent(cmd)
	cmd.Env = os.Environ()
	if argStr(a, "plain") != "" || argNum(a, "plain", 0) != 0 { // (without the hand-written sum, to compare)
		cmd.Env = append(cmd.Env, "KOS_AI_PLAIN=1")
	}
	if argStr(a, "nice") == "0" || a["nice"] == float64(0) { // (at the page's own priority, to compare)
		cmd.Env = append(cmd.Env, "KOS_AI_NICE=0")
	}
	if n := int(argNum(a, "cpus", 0)); n > 0 { // (on fewer processors, to compare)
		cmd.Env = append(cmd.Env, "KOS_AI_CPUS="+strconv.Itoa(n))
	}
	// hog=MB: that much of the Kindle's memory is held meanwhile, as a page
	// that has grown over a day holds it (the "after a day" case). In a
	// program of its own, which the system would end first of all, and which
	// ends with the trial. (Held by the kernel itself the first time, 26 Dec
	// 2026: the Kindle stood still for ten minutes.)
	if n := int(argNum(a, "hog", 0)); n > 0 && n <= 300 {
		hog := exec.CommandContext(ctx, exe, "-ai", "hog", strconv.Itoa(n))
		dieWithParent(hog)
		in, err := hog.StdinPipe()
		if err != nil {
			return nil, err
		}
		out, err := hog.StdoutPipe()
		if err != nil {
			return nil, err
		}
		if err := hog.Start(); err != nil {
			return nil, err
		}
		defer func() { in.Close(); _ = hog.Process.Kill(); _ = hog.Wait() }()
		if line, _ := bufio.NewReader(out).ReadString('\n'); strings.TrimSpace(line) != "holding" {
			return nil, errors.New("the memory could not be held: " + strings.TrimSpace(line))
		}
		before = memFacts()
		if free, _ := before["MemAvailable"].(int); free < int(argNum(a, "least", 0)) {
			return map[string]any{"memBefore": before}, fmt.Errorf("with %d MB held only %d MB are free: the trial was not begun", n, free)
		}
	}
	var said bytes.Buffer
	cmd.Stderr = &said
	// the battery's current before, and twice a second while it works
	idle := batteryMA()
	var busy []float64
	stop, sampled := make(chan struct{}), make(chan struct{})
	go func() {
		defer close(sampled)
		for {
			select {
			case <-stop:
				return
			case <-time.After(500 * time.Millisecond):
				if ma := batteryMA(); ma != 0 {
					busy = append(busy, ma)
				}
			}
		}
	}()
	t0 := time.Now()
	out, err := cmd.Output()
	took := time.Since(t0)
	close(stop)
	<-sampled
	// (whatever went wrong, nothing of chance stays behind)
	_ = os.Remove(filepath.Join(dir, "made-up.ktm"))
	res := map[string]any{"tookMs": took.Milliseconds(), "memBefore": before, "memAfter": memFacts()}
	if len(busy) > 0 {
		var sum, top float64
		for _, ma := range busy {
			sum += ma
			top = math.Max(top, ma)
		}
		mean := sum / float64(len(busy))
		res["battery"] = map[string]any{"idleMA": idle, "busyMA": math.Round(mean*10) / 10, "topMA": top, "samples": len(busy),
			// (all of the trial, the making and loading of the model too)
			"usedMAh": math.Round(mean*took.Hours()*100) / 100, "fullMAh": batteryFullMAh()}
	}
	lines := bytes.Split(bytes.TrimSpace(out), []byte("\n"))
	var ans tiny.Answer
	if len(lines) > 0 {
		_ = json.Unmarshal(lines[len(lines)-1], &ans)
	}
	switch {
	case ans.Bench != nil:
		res["bench"] = ans.Bench
	case ans.Error != "":
		return res, errors.New(ans.Error)
	case err != nil:
		// killed by the system for want of memory, or it fell over: said, and the kernel goes on
		return res, fmt.Errorf("the helper ended badly (%v): %s", err, strings.TrimSpace(lastBytes(said.Bytes(), 400)))
	default:
		return res, errors.New("the helper said nothing")
	}
	return res, nil
}

// batteryMA is what the battery gives at this moment, in mA (0: not known,
// or it is being charged).
func batteryMA() float64 {
	files, _ := filepath.Glob(sysRoot + "/sys/class/power_supply/*/current_now")
	for _, f := range files {
		b, err := os.ReadFile(f)
		if err != nil {
			continue
		}
		if ua, err := strconv.ParseFloat(strings.TrimSpace(string(b)), 64); err == nil && ua < 0 {
			return math.Round(-ua/100) / 10
		}
	}
	return 0
}

// batteryFullMAh is what the battery holds when full (0: not known).
func batteryFullMAh() float64 {
	files, _ := filepath.Glob(sysRoot + "/sys/class/power_supply/*/charge_full")
	for _, f := range files {
		if b, err := os.ReadFile(f); err == nil {
			if uah, err := strconv.ParseFloat(strings.TrimSpace(string(b)), 64); err == nil && uah > 0 {
				return math.Round(uah / 1000)
			}
		}
	}
	return 0
}

func lastBytes(b []byte, n int) string {
	if len(b) > n {
		b = b[len(b)-n:]
	}
	return string(b)
}

// ------------------------------------------------------------ the helper, kept by the kernel

const aiKindle = "kindle"

// How much memory must be free before the helper is started (MB of
// MemAvailable): for a speaking model its own size and tinyTalkSpare beside
// it, for a meaning model tinyWordsRoom. Less, and the answer is a sentence
// that says so: the page and the kernel come first.
//
// Measured on the Kindle with the real model of 131 MB (26 Dec 2026), while
// another program held memory as a page does that has grown over a day: with
// 223 MB free it answered as always; with 212 its first answer came at a
// quarter of the speed (the model was fetched from the flash a second time)
// and one of the page's timers was 2 s late, then all was as always; with
// 193, the model in memory already, as always. Less was not tried: the spare
// is what was seen to work. (Read through /mnt/us, where the system keeps a
// file in memory twice, 190 MB were not enough and the Kindle stood still
// for ten minutes: tiny/map_unix.go.)
const (
	tinyTalkSpare = 60
	tinyTalkUsual = 136 // (the size reckoned with while no speaking model is there)
	tinyWordsRoom = 40
	// tinyTemp: how freely it picks its words. Its makers say 0.2 for a model
	// this small; at 0.7 the real one wandered off on the Kindle ("Say hello"
	// was answered with a welcome to a cooking class, 26 Dec 2026).
	tinyTemp = 0.3
	// tinyStall: a helper that is asked something and says nothing for so
	// long is ended (it tells every two seconds that it is at it, and ends
	// itself when it gets next to nothing done in 20 s: this is for when it
	// can't even that)
	tinyStall = 45 * time.Second
)

// talkRoom is the memory that must be free for the speaking model in this
// file ("": for the usual one).
func (t *tinyAI) talkRoom(file string) int {
	mbs := tinyTalkUsual
	if file != "" {
		if st, err := os.Stat(file); err == nil {
			mbs = int((st.Size() + 1<<20 - 1) >> 20)
		}
	}
	return mbs + tinyTalkSpare
}

var (
	errTinySlow = errors.New("This Kindle’s own AI was too slow to be of use and was stopped: the memory is too full for its model right now. Nothing else was harmed: try again after closing an app.")
	errTinyGone = errors.New("This Kindle’s own AI stopped while it worked (too little free memory is the usual reason). Nothing else was harmed: try again after closing an app.")
	errTinyNone = errors.New("This Kindle has no speaking model yet: Settings › AI assistants › This Kindle says how to add one.")
)

type tinyAI struct {
	k      *Kernel
	mu     sync.Mutex // one question at a time
	p      *tinyProc
	next   int
	starts int
	exe    string                 // (the tests' stand-in; else this program itself)
	idle   time.Duration          // (the tests don't wait a minute)
	lent   atomic.Pointer[string] // the self-test's sandbox reads the real kernel's models for one tool (selftest_pet.go)

	idxMu sync.Mutex // the index of meanings (tinyfind.go)

	// the models to download (tinystore.go)
	catMu   sync.Mutex
	cat     *tinyCatalog
	catAt   time.Time
	catFrom string
	jobMu   sync.Mutex
	jobs    []*tinyJob
}

type tinyProc struct {
	cmd   *exec.Cmd
	in    io.WriteCloser
	lines chan tiny.Answer
	gone  chan struct{} // closed when it has ended
	since time.Time
	said  bytes.Buffer // its last words, when it fell over
}

func newTinyAI(k *Kernel) *tinyAI { return &tinyAI{k: k} }

// running says whether the helper is there now.
func (t *tinyAI) running() bool {
	t.mu.Lock()
	defer t.mu.Unlock()
	return t.alive() != nil
}

// alive gives the helper if it still runs (t.mu held).
func (t *tinyAI) alive() *tinyProc {
	if t.p == nil {
		return nil
	}
	select {
	case <-t.p.gone:
		t.p = nil
		return nil
	default:
		return t.p
	}
}

func (t *tinyAI) start() (*tinyProc, error) {
	exe := t.exe
	if exe == "" {
		var err error
		if exe, err = os.Executable(); err != nil {
			return nil, err
		}
	}
	cache := filepath.Join(t.k.Root, "cache", "tiny")
	_ = os.MkdirAll(cache, 0o755)
	cmd := exec.Command(exe, "-ai", cache)
	if t.idle > 0 {
		cmd.Env = append(os.Environ(), "KOS_AI_IDLE_MS="+strconv.Itoa(int(t.idle/time.Millisecond)))
	}
	dieWithParent(cmd)
	in, err := cmd.StdinPipe()
	if err != nil {
		return nil, err
	}
	out, err := cmd.StdoutPipe()
	if err != nil {
		return nil, err
	}
	p := &tinyProc{cmd: cmd, in: in, lines: make(chan tiny.Answer, 16), gone: make(chan struct{}), since: time.Now()}
	cmd.Stderr = &p.said
	if err := cmd.Start(); err != nil {
		return nil, fmt.Errorf("This Kindle’s own AI couldn’t be started: %v", err)
	}
	t.starts++
	go func() {
		r := bufio.NewReaderSize(out, 1<<16)
		for {
			line, err := r.ReadBytes('\n')
			if len(line) > 1 {
				var a tiny.Answer
				if json.Unmarshal(line, &a) == nil {
					p.lines <- a
				}
			}
			if err != nil {
				break
			}
		}
		_ = cmd.Wait()
		close(p.lines)
		close(p.gone)
	}()
	return p, nil
}

// kill ends the helper at once (t.mu held): an answer nobody waits for any
// more, a model that is to be removed, the kernel going down.
func (t *tinyAI) kill() {
	p := t.p
	if p == nil {
		return
	}
	t.p = nil
	_ = p.in.Close()
	if p.cmd.Process != nil {
		_ = p.cmd.Process.Kill()
	}
	go func() { // (whatever it still says is read, so that its reader ends)
		for range p.lines {
		}
	}()
}

// Stop ends the helper (the kernel goes down, or a model is removed).
func (t *tinyAI) Stop() {
	t.mu.Lock()
	defer t.mu.Unlock()
	t.kill()
}

// room says whether enough memory is free to start (the Kindle only).
func (t *tinyAI) room(needMB int) error {
	free, ok := memFacts()["MemAvailable"].(int)
	if !ok || free >= needMB {
		return nil
	}
	return fmt.Errorf("Too little memory is free right now (%d MB, and %d are needed). Close an app or two, or switch Free memory on in Settings, and try again.", free, needMB)
}

// ask sends the helper one request and follows its answer; each gets the
// lines on the way. The helper is started if it isn't there; when ctx ends,
// it is told to stop, and ended if it doesn't.
func (t *tinyAI) ask(ctx context.Context, q tiny.Request, needMB int, each func(tiny.Answer)) (tiny.Answer, error) {
	t.mu.Lock()
	defer t.mu.Unlock()
	for try := 0; ; try++ {
		p := t.alive()
		if p == nil {
			if err := t.room(needMB); err != nil {
				return tiny.Answer{}, err
			}
			var err error
			if p, err = t.start(); err != nil {
				return tiny.Answer{}, err
			}
			t.p = p
		}
		t.next++
		q.ID = t.next
		b, _ := json.Marshal(q)
		heard := false
		if _, err := p.in.Write(append(b, '\n')); err == nil {
			a, err := t.follow(ctx, p, q.ID, &heard, each)
			if err != errTinyGone || heard || try > 0 || ctx.Err() != nil {
				return a, err
			}
		}
		// it went in the very moment it was asked (its minute was over): once more
		t.kill()
		if try > 0 {
			return tiny.Answer{}, errTinyGone
		}
	}
}

func (t *tinyAI) follow(ctx context.Context, p *tinyProc, id int, heard *bool, each func(tiny.Answer)) (tiny.Answer, error) {
	done := ctx.Done()
	var stopped <-chan time.Time
	quiet := time.NewTimer(tinyStall)
	defer quiet.Stop()
	for {
		select {
		case <-quiet.C:
			log.Printf("tiny: the helper said nothing for %s: ended", tinyStall)
			t.kill()
			return tiny.Answer{}, errTinySlow
		case a, ok := <-p.lines:
			if !quiet.Stop() {
				select {
				case <-quiet.C:
				default:
				}
			}
			quiet.Reset(tinyStall)
			if !ok {
				if words := strings.TrimSpace(lastBytes(p.said.Bytes(), 300)); words != "" {
					log.Printf("tiny: the helper ended: %s", words)
				}
				t.p = nil
				if ctx.Err() != nil {
					return tiny.Answer{}, ctx.Err()
				}
				return tiny.Answer{}, errTinyGone
			}
			if a.ID != id {
				continue
			}
			*heard = true
			if !a.Done {
				if each != nil {
					each(a)
				}
				continue
			}
			if ctx.Err() != nil && a.Error == "" && (a.Reply == nil || a.Reply.Ended == "stopped") {
				return a, ctx.Err()
			}
			if a.Error == tiny.ErrStall {
				return a, errTinySlow
			}
			if a.Error != "" {
				return a, errors.New(sentenceCase(a.Error) + ".")
			}
			return a, nil
		case <-done:
			// stop: it ends the answer by itself within a piece or two; if not, it is ended
			done = nil
			fmt.Fprintf(p.in, "{\"id\":%d,\"op\":\"stop\"}\n", id)
			stopped = time.After(8 * time.Second)
		case <-stopped:
			t.kill()
			return tiny.Answer{}, ctx.Err()
		}
	}
}

// models lists what lies in packs/ai: the speaking models (.ktm) and the
// meaning models (.kte), by name.
func (t *tinyAI) models(ext string) []string {
	list, _ := os.ReadDir(t.reads())
	var out []string
	for _, e := range list {
		if !e.IsDir() && strings.HasSuffix(e.Name(), ext) && !strings.HasPrefix(e.Name(), ".") && e.Name() != "made-up.ktm" {
			out = append(out, e.Name())
		}
	}
	sort.Strings(out)
	return out
}

func (t *tinyAI) model(ext string) string {
	if l := t.models(ext); len(l) > 0 {
		return filepath.Join(t.reads(), l[0])
	}
	return ""
}

// say has the Kindle's own speaking model answer. Only the last thing that
// was said to it is read: it is small, and every piece it reads takes time.
func (t *tinyAI) say(ctx context.Context, system string, msgs []ChatMessage, max int, j *Job, said func(string)) (string, error) {
	model := t.model(".ktm")
	if model == "" {
		return "", errTinyNone
	}
	user := ""
	for i := len(msgs) - 1; i >= 0 && user == ""; i-- {
		if msgs[i].Role != "assistant" {
			user = strings.TrimSpace(msgs[i].Text)
		}
	}
	if user == "" {
		return "", errors.New("There is nothing to ask.")
	}
	if max <= 0 || max > 160 {
		max = 160
	}
	j.stage("thinking", 0)
	sent := 0
	a, err := t.ask(ctx, tiny.Request{Op: "say", Model: model, System: system, User: user, Max: max, Temp: tinyTemp, Seed: time.Now().UnixNano()}, t.talkRoom(model), func(a tiny.Answer) {
		if len(a.Text) > sent && said != nil {
			said(a.Text[sent:])
			sent = len(a.Text)
		}
	})
	if err != nil {
		return "", err
	}
	if a.Reply == nil {
		return "", errTinyGone
	}
	text := a.Reply.Text
	if len(text) > sent && said != nil && strings.HasPrefix(text, text[:sent]) {
		said(text[sent:])
	}
	if j != nil {
		j.mu.Lock()
		j.InTok, j.OutTok = j.InTok+int64(a.Reply.In), j.OutTok+int64(a.Reply.Out)
		j.Model = strings.TrimSuffix(filepath.Base(model), ".ktm")
		j.mu.Unlock()
	}
	return text, nil
}

// ------------------------------------------------------------ understanding (in the kernel itself)

// tinyUnderstood is a request as the Kindle understood it, with what the
// rules made of its words for a time.
type tinyUnderstood struct {
	tiny.Understood
	Ask  bool       `json:"ask"`            // not sure enough: "did you mean…" is the honest answer
	At   *tiny.When `json:"at,omitempty"`   // the day and the time that were meant
	Day  string     `json:"day,omitempty"`  // "Sun 27 Dec, 08:00"
	Secs int        `json:"secs,omitempty"` // a length of time, in seconds
	Arg  string     `json:"arg,omitempty"`  // theme, wifi, light: what it is to be set to (tiny.Arg)
}

// tinySure: below this the model's first guess is not acted on (measured on
// requests written by hand: of 174 held out, 4 right ones are asked about and
// 1 wrong one is not).
const tinySure = 0.6

func (k *Kernel) tinyUnderstand(text string) (tinyUnderstood, error) {
	text = strings.TrimSpace(text)
	if text == "" || len(text) > 400 {
		return tinyUnderstood{}, errors.New("A request is a few words, not none and not a page.")
	}
	u, _, err := tiny.Own()
	if err != nil {
		return tinyUnderstood{}, err
	}
	out := tinyUnderstood{Understood: u.Understand(text)}
	out.Ask = out.Sure < tinySure
	if out.When != "" {
		if w, ok := k.tinyWhen(out.When, out.Intent == "alarm"); ok {
			out.At, out.Day = &w, w.Words()
		}
	}
	if out.Dur != "" {
		if s, ok := tiny.ParseDur(out.Dur); ok {
			out.Secs = s
		}
	}
	out.Arg = tiny.Arg(out.Intent, text)
	return out, nil
}

// tinyWhen reads a day and a time out of words, with the owner's first day of
// the week. early: a bare hour is the next one to come (an alarm's).
func (k *Kernel) tinyWhen(words string, early bool) (tiny.When, bool) {
	first := 1
	if n, ok := k.Settings.Get("weekStart").(float64); ok {
		first = int(n) % 7
	}
	return tiny.ParseWhen(words, k.now(), tiny.WhenOpt{Early: early, WeekStart: first})
}

// ------------------------------------------------------------ what there is

type tinyFile struct {
	File string  `json:"file"`
	MB   float64 `json:"mb"`
}

func (t *tinyAI) files(ext string) []tinyFile {
	out := []tinyFile{}
	for _, n := range t.models(ext) {
		if st, err := os.Stat(filepath.Join(t.reads(), n)); err == nil {
			out = append(out, tinyFile{n, float64(st.Size()>>10) / 1024})
		}
	}
	return out
}

func (t *tinyAI) status() map[string]any {
	_, mark, err := tiny.Own()
	t.mu.Lock()
	run, starts := t.alive() != nil, t.starts
	var since int64
	if run {
		since = t.p.since.UnixMilli()
	}
	t.mu.Unlock()
	free, _ := memFacts()["MemAvailable"].(int)
	disk, _ := diskSpace(t.k.Root)
	return map[string]any{
		"understand": map[string]any{"ready": err == nil, "mark": fmt.Sprintf("%016x", mark), "kinds": len(tiny.Intents), "sure": tinySure},
		"talk":       t.files(".ktm"), "words": t.files(".kte"),
		"partial": t.files(".part"), // fetches that never ended (lab pack)
		"jobs":    t.jobList(),      // a model that is coming (tinystore.go)
		"helper":  map[string]any{"running": run, "since": since, "starts": starts},
		"free":    map[string]any{"memMB": free, "diskMB": disk},
		"room":    map[string]int{"talk": t.talkRoom(t.model(".ktm")), "words": tinyWordsRoom},
		"spare":   tinyTalkSpare,
	}
}

// remove takes a model away (its file in packs/ai, and what was kept of it).
func (t *tinyAI) remove(name string) error {
	// (a fetch that never ended is removed under its own name, "x.ktm.part")
	whole := strings.TrimSuffix(name, ".part")
	if name != filepath.Base(name) || !strings.HasSuffix(whole, ".ktm") && !strings.HasSuffix(whole, ".kte") {
		return errors.New("That is no model of this Kindle.")
	}
	path := filepath.Join(t.k.tinyDir(), name)
	if _, err := os.Stat(path); err != nil {
		return errors.New("That model isn’t there any more.")
	}
	if name != whole {
		return os.Remove(path)
	}
	t.Stop() // (it holds the file open)
	if err := letGo(func() error { return os.Remove(path) }); err != nil {
		return err
	}
	_ = os.Remove(path + ".part")
	// what was worked out with it is of no use to another
	_ = os.RemoveAll(filepath.Join(t.k.Root, "cache", "tiny"))
	return nil
}

// letGo tries fn for up to two seconds: a helper that was just ended may
// hold its model a moment longer (on Windows a file that is open cannot be
// removed or replaced; on the Kindle the first try does it).
func letGo(fn func() error) (err error) {
	for try := 0; try < 40; try++ {
		if err = fn(); err == nil || errors.Is(err, os.ErrNotExist) {
			return err
		}
		time.Sleep(50 * time.Millisecond)
	}
	return err
}

func (t *tinyAI) routes(mux *routeMux) {
	t.findRoutes(mux)
	t.storeRoutes(mux)
	mux.HandleFunc("/api/tiny", func(w http.ResponseWriter, r *http.Request) { writeJSON(w, t.status()) })
	mux.HandleFunc("/api/tiny/understand", func(w http.ResponseWriter, r *http.Request) {
		var in struct {
			Text string `json:"text"`
		}
		if err := readJSON(r, &in); err != nil {
			writeErr(w, 400, err)
			return
		}
		out, err := t.k.tinyUnderstand(in.Text)
		if err != nil {
			writeErr(w, 400, err)
			return
		}
		writeJSON(w, out)
	})
	mux.HandleFunc("/api/tiny/remove", func(w http.ResponseWriter, r *http.Request) {
		var in struct {
			File string `json:"file"`
		}
		if r.Method != http.MethodPost {
			writeErr(w, 405, errors.New("POST only"))
			return
		}
		if err := readJSON(r, &in); err != nil {
			writeErr(w, 400, err)
			return
		}
		if err := t.remove(in.File); err != nil {
			writeErr(w, 400, err)
			return
		}
		writeJSON(w, t.status())
	})
}

// ------------------------------------------------------------ a model from the computer

const (
	packPiece = 2 << 20   // fetched at a time
	packMax   = 700 << 20 // no model for a Kindle is larger
)

// packName: a model's name: letters, figures, dots and dashes, ending in
// .ktm or .kte. Nothing else is ever written by pack, and nowhere but packs/ai.
func packName(n string) bool {
	if len(n) < 5 || len(n) > 64 || n[0] == '.' || n == "made-up.ktm" || !strings.HasSuffix(n, ".ktm") && !strings.HasSuffix(n, ".kte") {
		return false
	}
	for _, c := range n {
		if !(c >= 'a' && c <= 'z' || c >= 'A' && c <= 'Z' || c >= '0' && c <= '9' || c == '.' || c == '-' || c == '_') {
			return false
		}
	}
	return true
}

// pack fetches the model staged on the computer (kosbridge lab pack FILE)
// into packs/ai: in pieces, into a .part file that a second try goes on
// with, and under its name only when its checksum is the one that was said.
func (l *Lab) pack(a map[string]any) (map[string]any, error) {
	k := l.k
	name, sha, size := argStr(a, "name"), strings.ToLower(argStr(a, "sha")), int64(argNum(a, "size", 0))
	if !packName(name) {
		return nil, errors.New("a model is a .ktm or .kte file with a plain name")
	}
	if len(sha) != 64 || size < 16 || size > packMax {
		return nil, errors.New("a model comes with its size (at most 700 MB) and its sha256")
	}
	dir := k.tinyDir()
	if err := os.MkdirAll(dir, 0o755); err != nil {
		return nil, err
	}
	dst, part := filepath.Join(dir, name), filepath.Join(dir, name+".part")
	if fileSHA(dst) == sha {
		return map[string]any{"same": true, "name": name}, nil
	}
	var have int64
	if st, err := os.Stat(part); err == nil {
		if have = st.Size(); have > size {
			have = 0
			_ = os.Remove(part)
		}
	}
	if free, total := diskSpace(k.Root); total > 0 && free < (size-have)>>20+60 {
		return nil, fmt.Errorf("the Kindle has %d MB free, and the model needs %d more", free, (size-have)>>20+60)
	}
	f, err := os.OpenFile(part, os.O_CREATE|os.O_WRONLY|os.O_APPEND, 0o644)
	if err != nil {
		return nil, err
	}
	started, fetched := time.Now(), int64(0)
	for have < size {
		end := min(have+packPiece, size) - 1
		b, err := l.packPiece(have, end)
		if err != nil {
			f.Close()
			if have == 0 {
				_ = os.Remove(part) // (nothing came: nothing is left behind)
				return nil, err
			}
			return map[string]any{"have": have, "of": size}, fmt.Errorf("%v (%d of %d MB are here: the next try goes on from there)", err, have>>20, size>>20)
		}
		if _, err := f.Write(b); err != nil {
			f.Close()
			return nil, err
		}
		have += int64(len(b))
		fetched += int64(len(b))
	}
	if err := f.Close(); err != nil {
		return nil, err
	}
	if got := fileSHA(part); got != sha {
		_ = os.Remove(part)
		return nil, errors.New("the model arrived damaged (its checksum is another): nothing was kept")
	}
	k.Tiny.Stop() // (an older one of that name may be open)
	if err := letGo(func() error { return os.Rename(part, dst) }); err != nil {
		return nil, err
	}
	// what was worked out with another model of that name is of no use now
	_ = os.RemoveAll(filepath.Join(k.Root, "cache", "tiny"))
	return map[string]any{"name": name, "mb": float64(size>>10) / 1024, "fetchedMB": float64(fetched>>10) / 1024, "seconds": int(time.Since(started).Seconds())}, nil
}

// packPiece fetches the bytes from..to of the staged model, three tries.
func (l *Lab) packPiece(from, to int64) ([]byte, error) {
	var last error
	for try := 0; try < 3; try++ {
		if try > 0 {
			time.Sleep(labRetry)
		}
		req, err := http.NewRequest("GET", l.k.bridgeURL()+"/lab/pack/file", nil)
		if err != nil {
			return nil, err
		}
		tok, _ := l.k.Secrets.Get(bridgeSecret).(string)
		req.Header.Set("X-Bridge-Token", tok)
		req.Header.Set("Range", fmt.Sprintf("bytes=%d-%d", from, to))
		resp, err := l.client.Do(req)
		if err != nil {
			last = errPCAway
			continue
		}
		b, err := io.ReadAll(io.LimitReader(resp.Body, packPiece+1))
		resp.Body.Close()
		switch {
		case resp.StatusCode == http.StatusNotFound || resp.StatusCode == http.StatusConflict:
			var e struct{ Error string }
			_ = json.Unmarshal(b, &e)
			if e.Error == "" {
				e.Error = bridgeSaid(resp.StatusCode)
			}
			return nil, errors.New(e.Error)
		case resp.StatusCode != http.StatusPartialContent && !(resp.StatusCode == http.StatusOK && from == 0 && int64(len(b)) == to+1):
			last = errors.New(bridgeSaid(resp.StatusCode))
		case err != nil || int64(len(b)) != to-from+1:
			last = errors.New("a piece of the model arrived cut short")
		default:
			return b, nil
		}
	}
	return nil, last
}
