package tiny

import (
	"bufio"
	"bytes"
	"crypto/sha256"
	"encoding/base64"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"os"
	"path/filepath"
	"runtime"
	"strconv"
	"strings"
	"sync"
	"sync/atomic"
	"time"
)

// The Kindle's own AI is a program of its own (kosd -ai): started when it is
// asked something, gone a minute after its last answer. Whatever happens to
// it, a model too large, a file damaged, the Kindle out of memory, happens
// there: the kernel and the page go on, and the question gets "it didn't
// work" for an answer. It is asked and answers in lines of JSON, on its
// standard input and output.
//
//	→ {"id":1,"op":"embed","model":"…/words.kte","texts":["…"]}
//	← {"id":1,"dim":256,"vecs":["base64 of int8", …],"done":true}
//	→ {"id":2,"op":"say","model":"…/talk.ktm","system":"…","user":"…","max":48,"temp":0.7,"seed":3}
//	← {"id":2,"text":"It grows"} … {"id":2,"reply":{…},"done":true}
//	→ {"id":2,"op":"stop"}          (ends answer 2, also before it began; no line of its own)
//	→ {"id":4,"op":"bench","shape":"smollm2-135m","dir":"…/packs/ai"}
//	→ {"id":5,"op":"mem"}
type Request struct {
	ID     int      `json:"id"`
	Op     string   `json:"op"`
	Model  string   `json:"model,omitempty"`
	Texts  []string `json:"texts,omitempty"`
	System string   `json:"system,omitempty"`
	User   string   `json:"user,omitempty"`
	Max    int      `json:"max,omitempty"`
	Temp   float32  `json:"temp,omitempty"`
	Seed   int64    `json:"seed,omitempty"`
	Begin  string   `json:"begin,omitempty"`  // say: how its answer begins; it goes on from there (Reply.Text is what it wrote after it)
	Shape  string   `json:"shape,omitempty"`  // bench: a model of chance in this shape, when no model is named
	Dir    string   `json:"dir,omitempty"`    // bench: where it may write it
	Pieces int      `json:"pieces,omitempty"` // bench: how many to read and to write (8)
	Rounds int      `json:"rounds,omitempty"` // bench: so many answers more, one after the other (for the battery)
}

// Answer is one line from the helper.
type Answer struct {
	ID    int      `json:"id"`
	Error string   `json:"error,omitempty"`
	Dim   int      `json:"dim,omitempty"`
	Vecs  []string `json:"vecs,omitempty"`
	Words []int    `json:"words,omitempty"` // embed: how many pieces of each text it knew
	Text  string   `json:"text,omitempty"`
	Reply *Reply   `json:"reply,omitempty"`
	Bench *Bench   `json:"bench,omitempty"`
	Mem   *Mem     `json:"mem,omitempty"`
	Beat  int64    `json:"beat,omitempty"` // still at it: how far the engine has come
	Done  bool     `json:"done,omitempty"`
}

// StallAfter and StallLeast: a helper that, while it is asked something, gets
// fewer than StallLeast steps done in StallAfter says so and ends itself (a
// step is a piece read or written, or 4 MB of a model brought in: some 130 in
// that time when all is well). On the Kindle that is a memory too full for
// its model: every piece then waits for the flash, the page and the kernel
// wait with it, and the Kindle stood still for ten minutes once (26 Dec
// 2026). Ended, it gives the memory back at once.
var (
	StallAfter = 20 * time.Second
	StallLeast = int64(8)
)

// OnStall ends the program (the tests put something else here).
var OnStall = func() { os.Exit(3) }

// ErrStall is what it says then.
const ErrStall = "it was too slow to be of use and stopped itself: this Kindle's memory is too full for its model right now"

// Mem is the helper's own memory, in KB (zero where the system does not say).
type Mem struct {
	Now  int `json:"now"`  // held now
	Peak int `json:"peak"` // the most it ever held
	Own  int `json:"own"`  // of it, its own (the rest is the model's file, which the system may drop)
	File int `json:"file"`
}

// Bench is what a model costs on this machine.
type Bench struct {
	Model    string  `json:"model"`
	MadeUp   bool    `json:"madeUp"`
	FileMB   float64 `json:"fileMB"`
	WriteMs  int64   `json:"writeMs,omitempty"` // making the model of chance
	LoadMs   int64   `json:"loadMs"`            // opening it the first time (from the flash, when cold)
	Cold     bool    `json:"cold,omitempty"`    // the system had forgotten the file first: a true first start
	AgainMs  int64   `json:"againMs,omitempty"` // opening it again, from the system's memory
	Read     int     `json:"read"`
	ReadMs   int64   `json:"readMs"`
	Wrote    int     `json:"wrote"`
	WroteMs  int64   `json:"wroteMs"`
	ReadSec  float64 `json:"readPerSec"`
	WriteSec float64 `json:"writePerSec"`
	// the second answer, after a beginning that was kept
	KeptMs int64 `json:"keptMs"`
	// a third, when all of the model is in memory: what a talk feels like
	// after its first answer
	WarmReadSec  float64          `json:"warmReadPerSec"`
	WarmWriteSec float64          `json:"warmWritePerSec"`
	WarmParts    map[string]int64 `json:"warmParts,omitempty"`
	CPUs         int              `json:"cpus"`
	Fast         bool             `json:"fast"`             // the hand-written sum is in use (dot_arm.s)
	MHz          int              `json:"mhz,omitempty"`    // the processor's speed while it answered
	BusyMs       int64            `json:"busyMs,omitempty"` // processor time the reading and writing took, over all cores
	// where the time of reading and writing went, in ms: the tables of
	// weights, looking back at what was said, the scores of every piece,
	// and all the rest
	Parts map[string]int64 `json:"parts,omitempty"`
	// so many answers more, one after the other
	Rounds       int   `json:"rounds,omitempty"`
	RoundsPieces int   `json:"roundsPieces,omitempty"` // pieces written in them
	RoundsMs     int64 `json:"roundsMs,omitempty"`
	Before       Mem   `json:"before"`
	After        Mem   `json:"after"`
}

// busyMs is the processor time this program has used (Linux; 0 elsewhere).
func busyMs() int64 {
	u, sy, _, _ := selfStat()
	return (u + sy) * 10 // (ticks of a hundredth of a second)
}

// selfStat reads this program's own line of figures: processor time in
// ticks (its own, the system's for it), and how often a page of its memory
// had to be fetched: from memory (small) and from the disk (large).
func selfStat() (user, system, small, large int64) {
	b, err := os.ReadFile("/proc/self/stat")
	if err != nil {
		return
	}
	// (counted after the name in brackets: minflt 8th, majflt 10th, utime 12th, stime 13th)
	f := strings.Fields(string(b[bytes.LastIndexByte(b, ')')+1:]))
	if len(f) < 13 {
		return
	}
	n := func(i int) int64 { v, _ := strconv.ParseInt(f[i], 10, 64); return v }
	return n(11), n(12), n(7), n(9)
}

// mhzNow is the speed the first processor runs at right now (Linux).
func mhzNow() int {
	b, err := os.ReadFile("/sys/devices/system/cpu/cpu0/cpufreq/scaling_cur_freq")
	if err != nil {
		return 0
	}
	khz, _ := strconv.Atoi(strings.TrimSpace(string(b)))
	return khz / 1000
}

// memNow reads the program's memory from the system (Linux).
func memNow() Mem {
	var m Mem
	b, err := os.ReadFile("/proc/self/status")
	if err != nil {
		return m
	}
	for _, line := range strings.Split(string(b), "\n") {
		k, v, ok := strings.Cut(line, ":")
		if !ok {
			continue
		}
		n, _ := strconv.Atoi(strings.Fields(v + " 0")[0])
		switch k {
		case "VmRSS":
			m.Now = n
		case "VmHWM":
			m.Peak = n
		case "RssAnon":
			m.Own = n
		case "RssFile":
			m.File = n
		}
	}
	return m
}

type server struct {
	out   *json.Encoder
	mu    sync.Mutex   // one line at a time
	stop  atomic.Int64 // the request that is to end
	lm    *LM
	lmAt  string
	em    *Embedder
	emAt  string
	cache string       // where beginnings are kept ("" nowhere)
	cur   atomic.Int64 // the request it is at (0: none)
}

// watch tells whoever listens that it is still at it, every two seconds, and
// ends the program when it is not.
func (s *server) watch(ended <-chan struct{}) {
	every := StallAfter / 20
	if every <= 0 || every > time.Second {
		every = time.Second
	}
	tick := time.NewTicker(every)
	defer tick.Stop()
	type mark struct {
		at time.Time
		n  int64
	}
	var seen []mark // what it had done, and when, since it was asked
	told := time.Now()
	for {
		select {
		case <-ended:
			return
		case <-tick.C:
		}
		id := s.cur.Load()
		if id == 0 {
			seen = seen[:0]
			continue
		}
		now := mark{time.Now(), Progress.Load()}
		if len(seen) > 0 && now.n != seen[len(seen)-1].n && time.Since(told) >= 2*time.Second {
			told = time.Now()
			s.say(Answer{ID: int(id), Beat: now.n})
		}
		seen = append(seen, now)
		for len(seen) > 1 && now.at.Sub(seen[1].at) >= StallAfter {
			seen = seen[1:]
		}
		if StallAfter > 0 && now.at.Sub(seen[0].at) >= StallAfter && now.n-seen[0].n < StallLeast {
			s.say(Answer{ID: int(id), Error: ErrStall, Done: true})
			OnStall()
			seen = seen[:0]
		}
	}
}

func (s *server) say(a Answer) {
	s.mu.Lock()
	defer s.mu.Unlock()
	_ = s.out.Encode(a)
}

// Serve answers requests until its input ends, or until nothing was asked
// for as long as idle. cache is a folder for beginnings worked out once.
func Serve(in io.Reader, out io.Writer, idle time.Duration, cache string) error {
	TryFastDot()
	s := &server{out: json.NewEncoder(out), cache: cache}
	defer func() {
		if s.lm != nil {
			s.lm.Close()
		}
		if s.em != nil {
			s.em.Close()
		}
	}()
	reqs := make(chan Request)
	ended := make(chan error, 1)
	go func() {
		r := bufio.NewReaderSize(in, 1<<16)
		for {
			line, err := r.ReadBytes('\n')
			if len(line) > 1 {
				var q Request
				if e := json.Unmarshal(line, &q); e != nil {
					s.say(Answer{Error: "that line is no request", Done: true})
				} else if q.Op == "stop" {
					s.stop.Store(int64(q.ID)) // (heard while the answer is being written)
				} else {
					reqs <- q
				}
			}
			if err != nil {
				if err == io.EOF {
					err = nil
				}
				ended <- err
				return
			}
		}
	}()
	timer := time.NewTimer(idle)
	defer timer.Stop()
	over := make(chan struct{})
	defer close(over)
	go s.watch(over)
	for {
		select {
		case q := <-reqs:
			s.cur.Store(int64(q.ID))
			s.do(q)
			s.cur.Store(0)
			if !timer.Stop() {
				select {
				case <-timer.C:
				default:
				}
			}
			timer.Reset(idle)
		case err := <-ended:
			return err
		case <-timer.C:
			return nil
		}
	}
}

func (s *server) do(q Request) {
	defer func() {
		// a model that makes the program stumble ends the answer, not the program
		if r := recover(); r != nil {
			s.say(Answer{ID: q.ID, Error: fmt.Sprint("the model broke: ", r), Done: true})
		}
	}()
	var err error
	switch q.Op {
	case "embed":
		err = s.embed(q)
	case "say":
		err = s.speak(q)
	case "bench":
		err = s.bench(q)
	case "mem":
		m := memNow()
		s.say(Answer{ID: q.ID, Mem: &m, Done: true})
	case "close": // let the models go (before one is removed)
		s.open("", "")
		s.say(Answer{ID: q.ID, Done: true})
	default:
		err = fmt.Errorf("no such request: %q", q.Op)
	}
	if err != nil {
		s.say(Answer{ID: q.ID, Error: strings.TrimPrefix(err.Error(), "tiny: "), Done: true})
	}
}

// open has the named models open and no others: the Kindle has room for one.
func (s *server) open(lm, em string) error {
	if s.lm != nil && s.lmAt != lm {
		s.lm.Close()
		s.lm, s.lmAt = nil, ""
	}
	if s.em != nil && s.emAt != em {
		s.em.Close()
		s.em, s.emAt = nil, ""
	}
	if lm != "" && s.lm == nil {
		m, err := OpenLM(lm)
		if err != nil {
			return err
		}
		s.lm, s.lmAt = m, lm
	}
	if em != "" && s.em == nil {
		e, err := OpenEmbedder(em)
		if err != nil {
			return err
		}
		s.em, s.emAt = e, em
	}
	return nil
}

func (s *server) embed(q Request) error {
	if len(q.Texts) == 0 || len(q.Texts) > 512 {
		return errors.New("between 1 and 512 texts are taken at once")
	}
	if err := s.open(s.lmAt, q.Model); err != nil {
		return err
	}
	// (a text with no word the model knows means nothing: an empty row)
	a := Answer{ID: q.ID, Dim: s.em.Dim, Done: true}
	for _, t := range q.Texts {
		v, n, err := s.em.Embed(t)
		if err != nil {
			return err
		}
		q := Quant(v)
		b := make([]byte, len(q))
		for i, x := range q {
			b[i] = byte(x)
		}
		a.Vecs = append(a.Vecs, base64.StdEncoding.EncodeToString(b))
		a.Words = append(a.Words, n)
	}
	s.say(a)
	return nil
}

// kept is the file a beginning is kept in: by the model and by its words.
func (s *server) kept(system string) string {
	if s.cache == "" || system == "" {
		return ""
	}
	h := sha256.Sum256([]byte(fmt.Sprintf("%x\n%s", s.lm.mark(), system)))
	return filepath.Join(s.cache, "begin-"+hex.EncodeToString(h[:8])+".kts")
}

func (s *server) speak(q Request) error {
	if strings.TrimSpace(q.User) == "" {
		return errors.New("nothing was asked")
	}
	if err := s.open(q.Model, s.emAt); err != nil {
		return err
	}
	m := s.lm
	prompt, first := m.Chat(q.System, q.User)
	if q.Begin != "" {
		prompt = append(prompt, m.Tok.Encode(q.Begin)...)
	}
	if len(prompt)+8 > m.Cfg.Ctx {
		return ErrFull
	}
	// a beginning worked out another time, by a helper that has gone since
	file := s.kept(q.System)
	if file != "" && m.Pos() == 0 {
		if b, err := os.ReadFile(file); err == nil {
			if m.Restore(b) != nil {
				os.Remove(file) // (of an older model: no use)
			}
		}
	}
	last := time.Now()
	r, err := m.Say(prompt, Sampling{Temp: q.Temp, Seed: q.Seed, Max: q.Max, Stop: func() bool { return s.stop.Load() == int64(q.ID) }}, func(text string) {
		// (the page draws at most a few times a second)
		if time.Since(last) > 250*time.Millisecond {
			last = time.Now()
			s.say(Answer{ID: q.ID, Text: text})
		}
	})
	if err != nil {
		return err
	}
	if file != "" && first > 0 && r.Kept < first {
		if f, err := os.CreateTemp(s.cache, "begin-*.part"); err == nil {
			err = m.Snapshot(f, first)
			f.Close()
			if err == nil {
				err = os.Rename(f.Name(), file)
			}
			if err != nil {
				os.Remove(f.Name())
			}
		}
	}
	s.say(Answer{ID: q.ID, Reply: &r, Done: true})
	return nil
}

// bench measures a speaking model here: the one named, or one of chance in
// a known shape, written into dir and taken away again.
func (s *server) bench(q Request) error {
	b, err := s.measure(q)
	if err != nil {
		return err
	}
	s.say(Answer{ID: q.ID, Bench: b, Done: true}) // (said when the model of chance is gone again)
	return nil
}

func (s *server) measure(q Request) (*Bench, error) {
	b := Bench{Model: q.Model, CPUs: runtime.NumCPU(), Fast: TryFastDot(), Before: memNow()}
	n := q.Pieces
	if n < 1 || n > 64 {
		n = 8
	}
	path := q.Model
	if path == "" {
		c, ok := Shapes[q.Shape]
		if !ok || q.Dir == "" {
			return nil, errors.New("a model, or a shape and a folder to write one of chance into, is needed")
		}
		if err := os.MkdirAll(q.Dir, 0o755); err != nil {
			return nil, err
		}
		path = filepath.Join(q.Dir, "made-up.ktm")
		t0 := time.Now()
		if err := WriteMadeUpLM(path, c, 20261226); err != nil {
			return nil, err
		}
		defer os.Remove(path)
		b.Model, b.MadeUp, b.WriteMs = c.Name, true, time.Since(t0).Milliseconds()
		// (just written, it lies in memory still: forgotten there, the first
		// opening below reads it from the flash, as after a night)
		b.Cold = dropFromMemory(path)
	}
	st, err := os.Stat(path)
	if err != nil {
		return nil, err
	}
	b.FileMB = float64(st.Size()) / 1e6
	s.open("", s.emAt)
	t0 := time.Now()
	if err := s.open(path, s.emAt); err != nil {
		return nil, err
	}
	defer s.open("", s.emAt) // (the file goes: nothing of it stays open)
	b.LoadMs = time.Since(t0).Milliseconds()
	// and once more, now that the system has it in memory: a second question within the hour
	s.open("", s.emAt)
	t0 = time.Now()
	if err := s.open(path, s.emAt); err != nil {
		return nil, err
	}
	b.AgainMs = time.Since(t0).Milliseconds()
	m := s.lm
	// a beginning of n pieces, a question of n, an answer of n
	piece := func(i int) int {
		id := (i*37 + 11) % m.Cfg.Vocab
		for id == m.Cfg.Start || id == m.Cfg.End || id == m.Cfg.EOT {
			id = (id + 1) % m.Cfg.Vocab
		}
		return id
	}
	begin := make([]int, 0, 2*n)
	for i := 0; i < 2*n; i++ {
		begin = append(begin, piece(i))
	}
	busy := busyMs()
	u0, s0, small0, large0 := selfStat()
	m.Timed = true
	r, err := m.Say(begin, Sampling{Temp: 0.8, Seed: 1, Max: n, Stop: func() bool { return s.stop.Load() == int64(q.ID) }}, nil)
	if err != nil {
		return nil, err
	}
	b.BusyMs, b.MHz = busyMs()-busy, mhzNow()
	m.Timed = false
	b.Parts = map[string]int64{"tables": m.Parts.Tables / 1e6, "looking": m.Parts.Looking / 1e6, "scores": m.Parts.Scores / 1e6}
	b.Parts["rest"] = r.ReadMs + r.WriteMs - b.Parts["tables"] - b.Parts["looking"] - b.Parts["scores"]
	u1, s1, small1, large1 := selfStat()
	b.Parts["ownMs"], b.Parts["systemMs"] = (u1-u0)*10, (s1-s0)*10
	b.Parts["pagesFromMemory"], b.Parts["pagesFromDisk"] = small1-small0, large1-large0
	b.Read, b.ReadMs = r.In, r.ReadMs
	b.Wrote, b.WroteMs = r.Out, r.WriteMs
	if r.ReadMs > 0 {
		b.ReadSec = float64(r.In) * 1000 / float64(r.ReadMs)
	}
	b.WriteSec = r.PerSec
	// the same beginning, another question: only the question is read
	again := append(append([]int{}, begin[:n]...), piece(1000), piece(1001), piece(1002), piece(1003))
	t2 := time.Now()
	if _, err := m.Say(again, Sampling{Max: 1}, nil); err != nil {
		return nil, err
	}
	b.KeptMs = time.Since(t2).Milliseconds()
	warm := append([]int{}, begin[:n]...)
	for i := 0; i < n; i++ {
		warm = append(warm, piece(2000+i))
	}
	m.Parts = struct{ Tables, Looking, Between, Scores int64 }{}
	m.Timed = true
	u0, s0, small0, large0 = selfStat()
	if r, err := m.Say(warm, Sampling{Temp: 0.8, Seed: 2, Max: n}, nil); err == nil && r.ReadMs > 0 {
		b.WarmReadSec, b.WarmWriteSec = float64(r.In)*1000/float64(r.ReadMs), r.PerSec
		u1, s1, small1, large1 = selfStat()
		b.WarmParts = map[string]int64{"readMs": r.ReadMs, "writeMs": r.WriteMs, "tables": m.Parts.Tables / 1e6, "looking": m.Parts.Looking / 1e6, "scores": m.Parts.Scores / 1e6,
			"ownMs": (u1 - u0) * 10, "systemMs": (s1 - s0) * 10, "pagesFromMemory": small1 - small0, "pagesFromDisk": large1 - large0}
	}
	m.Timed = false
	// so many answers more, each to a question of its own after the kept
	// beginning: what a hundred answers cost
	if q.Rounds > 0 {
		t3 := time.Now()
		for k := 0; k < q.Rounds && s.stop.Load() != int64(q.ID); k++ {
			ask := append([]int{}, begin[:n]...)
			for i := 0; i < n; i++ {
				ask = append(ask, piece(3000+k*n+i))
			}
			r, err := m.Say(ask, Sampling{Temp: 0.8, Seed: int64(3 + k), Max: n}, nil)
			if err != nil {
				return nil, err
			}
			b.Rounds++
			b.RoundsPieces += r.Out
		}
		b.RoundsMs = time.Since(t3).Milliseconds()
	}
	b.After = memNow()
	return &b, nil
}
