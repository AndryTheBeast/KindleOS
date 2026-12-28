package tiny

import (
	"bufio"
	"bytes"
	"encoding/base64"
	"encoding/json"
	"io"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"testing"
	"time"
)

// helper runs Serve as the kernel does: lines in, lines out.
type helper struct {
	t    *testing.T
	in   *io.PipeWriter
	out  *bufio.Reader
	done chan error
}

func startHelper(t *testing.T, idle time.Duration, cache string) *helper {
	t.Helper()
	inR, inW := io.Pipe()
	outR, outW := io.Pipe()
	h := &helper{t: t, in: inW, out: bufio.NewReader(outR), done: make(chan error, 1)}
	go func() { h.done <- Serve(inR, outW, idle, cache); outW.Close() }()
	t.Cleanup(func() { inW.Close() })
	return h
}

func (h *helper) send(line string) {
	h.t.Helper()
	if _, err := io.WriteString(h.in, line+"\n"); err != nil {
		h.t.Fatal(err)
	}
}

// ask sends a request and gives its lines, the last one being "done".
func (h *helper) ask(q Request) []Answer {
	h.t.Helper()
	b, _ := json.Marshal(q)
	h.send(string(b))
	return h.lines()
}

func (h *helper) lines() []Answer {
	h.t.Helper()
	var all []Answer
	for {
		line, err := h.out.ReadBytes('\n')
		if err != nil {
			h.t.Fatalf("the helper went silent: %v", err)
		}
		var a Answer
		if err := json.Unmarshal(line, &a); err != nil {
			h.t.Fatalf("no answer: %s", line)
		}
		all = append(all, a)
		if a.Done {
			return all
		}
	}
}

func TestHelper(t *testing.T) {
	_, lm := madeLM(t, 256)
	_, raw := madeEmbedder(t, EmbedLower|EmbedNoMarks)
	em := filepath.Join(t.TempDir(), "words.kte")
	os.WriteFile(em, raw, 0o644)
	cache := t.TempDir()
	h := startHelper(t, time.Minute, cache)
	last := func(a []Answer) Answer { return a[len(a)-1] }

	// by meaning: one small row of numbers for each text
	a := last(h.ask(Request{ID: 1, Op: "embed", Model: em, Texts: []string{"the cat sleeps", "qqq zzz", ""}}))
	if a.ID != 1 || a.Error != "" || a.Dim != 8 || len(a.Vecs) != 3 || len(a.Words) != 3 || a.Words[0] == 0 || a.Words[1] != 0 {
		t.Fatalf("embed: %+v", a)
	}
	if v, err := base64.StdEncoding.DecodeString(a.Vecs[0]); err != nil || len(v) != 8 {
		t.Errorf("a meaning of %d bytes: %v", len(v), err)
	}
	if a.Vecs[1] != "" || a.Vecs[2] != "" {
		t.Errorf("words it does not know, and no words, mean something: %q %q", a.Vecs[1], a.Vecs[2])
	}
	for name, q := range map[string]Request{
		"no texts":                  {ID: 2, Op: "embed", Model: em},
		"no such model":             {ID: 2, Op: "embed", Model: filepath.Join(cache, "none.kte"), Texts: []string{"x"}},
		"a model that is none":      {ID: 2, Op: "embed", Model: lm, Texts: []string{"x"}},
		"no such request":           {ID: 2, Op: "dance"},
		"nothing asked":             {ID: 2, Op: "say", Model: lm, User: "  "},
		"a talk model that is none": {ID: 2, Op: "say", Model: em, User: "hello"},
		"too long a question":       {ID: 2, Op: "say", Model: lm, User: strings.Repeat("the thing ", 300)},
		"a bench of nothing":        {ID: 2, Op: "bench"},
		"a shape nobody knows":      {ID: 2, Op: "bench", Shape: "huge", Dir: cache},
	} {
		if a := last(h.ask(q)); a.Error == "" || a.ID != 2 || strings.HasPrefix(a.Error, "tiny:") {
			t.Errorf("%s: %+v", name, a)
		}
	}
	h.send("this is no request")
	if a := last(h.lines()); a.Error == "" {
		t.Errorf("a line that is no request: %+v", a)
	}

	// it speaks: the text grows, and the last line says how it came about
	said := h.ask(Request{ID: 3, Op: "say", Model: lm, System: "You are a small pet.", User: "hello the thing", Max: 12})
	r := last(said).Reply
	if r == nil || r.Out == 0 || r.Kept != 0 || last(said).ID != 3 {
		t.Fatalf("say: %+v", last(said))
	}
	for _, line := range said[:len(said)-1] {
		if line.ID != 3 || !strings.HasPrefix(r.Text, line.Text) {
			t.Errorf("a line on the way: %+v, the answer %q", line, r.Text)
		}
	}
	// the beginning is kept: in the program, and in a file for the next one
	again := last(h.ask(Request{ID: 4, Op: "say", Model: lm, System: "You are a small pet.", User: "all in a hall", Max: 12})).Reply
	if again == nil || again.Kept < 10 {
		t.Errorf("the second question kept %+v", again)
	}
	files, _ := filepath.Glob(filepath.Join(cache, "begin-*.kts"))
	if len(files) != 1 {
		t.Fatalf("beginnings kept on disk: %v", files)
	}
	if left, _ := filepath.Glob(filepath.Join(cache, "*.part")); len(left) != 0 {
		t.Errorf("half-written files left: %v", left)
	}
	// stopped, also when the word comes before the answer has begun
	h.send(`{"id":5,"op":"stop"}`)
	stopped := last(h.ask(Request{ID: 5, Op: "say", Model: lm, User: "hello", Max: 200})).Reply
	if stopped == nil || stopped.Ended != "stopped" || stopped.Out != 0 {
		t.Errorf("stopped before it began: %+v", stopped)
	}
	// (and the next one is not stopped by it)
	if r := last(h.ask(Request{ID: 6, Op: "say", Model: lm, User: "hello", Max: 5})).Reply; r == nil || r.Ended == "stopped" {
		t.Errorf("the answer after a stopped one: %+v", r)
	}
	// its memory, and what a model costs here
	if a := last(h.ask(Request{ID: 7, Op: "mem"})); a.Mem == nil {
		t.Errorf("mem: %+v", a)
	}
	dir := filepath.Join(t.TempDir(), "packs", "ai")
	b := last(h.ask(Request{ID: 8, Op: "bench", Shape: "small", Dir: dir, Pieces: 6})).Bench
	if b == nil || !b.MadeUp || b.Read != 12 || b.Wrote == 0 || b.Wrote > 6 || b.FileMB < 0.5 || b.CPUs < 1 {
		t.Errorf("bench: %+v", b)
	}
	if left, _ := os.ReadDir(dir); len(left) != 0 {
		t.Errorf("the bench left %d files", len(left))
	}
	if b := last(h.ask(Request{ID: 9, Op: "bench", Model: lm, Pieces: 4})).Bench; b == nil || b.MadeUp || b.Read != 8 {
		t.Errorf("bench of a model that is there: %+v", b)
	}
	if _, err := os.Stat(lm); err != nil {
		t.Error("the bench took a real model away")
	}
	// the models are let go, so that their files can be removed
	if a := last(h.ask(Request{ID: 10, Op: "close"})); a.Error != "" {
		t.Errorf("close: %+v", a)
	}
	if err := os.Remove(lm + ".x"); err == nil {
		t.Error("?")
	}

	// its input ends: it ends
	h.in.Close()
	select {
	case err := <-h.done:
		if err != nil {
			t.Errorf("it ended with %v", err)
		}
	case <-time.After(5 * time.Second):
		t.Fatal("its input ended and it stays")
	}

	// another one takes up the beginning from the file
	h2 := startHelper(t, time.Minute, cache)
	next := last(h2.ask(Request{ID: 1, Op: "say", Model: lm, System: "You are a small pet.", User: "all in a hall", Max: 12})).Reply
	if next == nil || next.Kept < 10 || next.Text != again.Text {
		t.Errorf("a new helper, the kept beginning: %+v, and before: %+v", next, again)
	}
	// a kept beginning that is damaged is thrown away, and the answer is the same
	os.WriteFile(files[0], []byte("KTS1 nothing of use"), 0o644)
	h3 := startHelper(t, time.Minute, cache)
	if r := last(h3.ask(Request{ID: 1, Op: "say", Model: lm, System: "You are a small pet.", User: "all in a hall", Max: 12})).Reply; r == nil || r.Kept != 0 || r.Text != again.Text {
		t.Errorf("after a damaged beginning: %+v", r)
	}
	if st, err := os.Stat(files[0]); err != nil || st.Size() < 100 {
		t.Errorf("the damaged beginning was not written anew: %v", err)
	}
}

// Nobody asks: it goes by itself. Somebody asks: the minute begins again.
func TestHelperGoesWhenIdle(t *testing.T) {
	h := startHelper(t, 300*time.Millisecond, "")
	time.Sleep(200 * time.Millisecond)
	if a := h.ask(Request{ID: 1, Op: "mem"}); a[0].Mem == nil {
		t.Fatalf("mem: %+v", a)
	}
	time.Sleep(200 * time.Millisecond) // (400 ms after its start, 200 after the question)
	select {
	case <-h.done:
		t.Fatal("it went although it was asked 200 ms ago")
	default:
	}
	select {
	case err := <-h.done:
		if err != nil {
			t.Errorf("it ended with %v", err)
		}
	case <-time.After(2 * time.Second):
		t.Fatal("nobody asks, and it stays")
	}
}

// A helper that is asked something and gets nothing done says so and ends
// itself; one that moves, or is asked nothing, is left alone.
func TestHelperEndsItselfWhenItStandsStill(t *testing.T) {
	oldAfter, oldLeast, oldStall := StallAfter, StallLeast, OnStall
	defer func() { StallAfter, StallLeast, OnStall = oldAfter, oldLeast, oldStall }()
	StallAfter, StallLeast = 1500*time.Millisecond, 3
	ended := make(chan struct{}, 4)
	OnStall = func() { ended <- struct{}{} }
	var out lockedBuffer
	s := &server{out: json.NewEncoder(&out)}
	over := make(chan struct{})
	defer close(over)
	go s.watch(over)
	// asked nothing: however long, it stays
	select {
	case <-ended:
		t.Fatal("it ended itself while nothing was asked of it")
	case <-time.After(3 * time.Second):
	}
	// at something, and moving: it says that it is at it, and stays
	s.cur.Store(7)
	stop := make(chan struct{})
	go func() {
		for {
			select {
			case <-stop:
				return
			case <-time.After(200 * time.Millisecond):
				Progress.Add(1)
			}
		}
	}()
	select {
	case <-ended:
		t.Fatal("it ended itself while it was getting on")
	case <-time.After(4 * time.Second):
	}
	if !strings.Contains(out.String(), `"beat":`) {
		t.Fatalf("it never said that it was still at it: %s", out.String())
	}
	// crawling (a step now and then, fewer than it takes): said, and ended
	close(stop)
	crawl := make(chan struct{})
	go func() {
		for {
			select {
			case <-crawl:
				return
			case <-time.After(1200 * time.Millisecond):
				Progress.Add(1)
			}
		}
	}()
	defer close(crawl)
	select {
	case <-ended:
	case <-time.After(6 * time.Second):
		t.Fatal("it stood still and did not end itself")
	}
	if !strings.Contains(out.String(), `"id":7`) || !strings.Contains(out.String(), "too slow to be of use") {
		t.Fatalf("it did not say why it ended: %s", out.String())
	}
}

type lockedBuffer struct {
	mu sync.Mutex
	b  bytes.Buffer
}

func (l *lockedBuffer) Write(p []byte) (int, error) {
	l.mu.Lock()
	defer l.mu.Unlock()
	return l.b.Write(p)
}

func (l *lockedBuffer) String() string {
	l.mu.Lock()
	defer l.mu.Unlock()
	return l.b.String()
}
