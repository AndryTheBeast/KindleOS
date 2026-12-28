package main

import (
	"context"
	"encoding/json"
	"fmt"
	"net/http/httptest"
	"strings"
	"testing"
	"time"
)

// A question that can wait is kept while the computer is off, asleep or
// switched off, and answered when it is back; the answer is kept until read.
func TestLaterWaitsForTheComputer(t *testing.T) {
	k, pc := newPC(t)
	d, ctx := k.Door, context.Background()
	pc.set("away")
	if err := d.later("pet.diary", aiAsk{Kind: "sentence", For: "pet", Text: "Say hello", Brain: "gemini", Cloud: true, Tools: true}); err != nil {
		t.Fatal(err)
	}
	if n, err := d.laterRun(ctx); n != 0 || err == nil || len(pc.asked) != 0 {
		t.Fatalf("with the computer away: %d done, %v, %d questions sent", n, err, len(pc.asked))
	}
	if waiting, a := d.laterState("pet.diary"); !waiting || a.At != 0 {
		t.Fatalf("it should wait: %v %+v", waiting, a)
	}
	// kept on the Kindle, not in the program: another door finds it
	if again := newAIDoor(k, k.AI); again.laterCount() != 1 {
		t.Error("a restart lost what waited")
	}
	// switched off on the computer: waits too, and no try is counted
	pc.set("off")
	d.stale()
	if n, err := d.laterRun(ctx); n != 0 || err == nil || d.laterList()[0].Tries != 0 {
		t.Errorf("switched off: %d %v %+v", n, err, d.laterList())
	}
	// the computer is back
	pc.set("")
	d.stale()
	if n, err := d.laterRun(ctx); n != 1 || err != nil {
		t.Fatalf("back: %d %v", n, err)
	}
	waiting, a := d.laterState("pet.diary")
	if waiting || a.Text != "A lamp is a light that is carried by hand." || a.Model != "Stand-in Small" || a.Error != "" || a.At == 0 {
		t.Errorf("its answer: %v %+v", waiting, a)
	}
	// never a cloud, whatever the asker said, and after what somebody waits for
	if j := pc.asked[len(pc.asked)-1]; !strings.Contains(j.last(), "Say hello") {
		t.Errorf("asked: %+v", j)
	}
	if got := d.week().Asked; got["gemini"][0] != 0 || got["computer"][0] != 1 {
		t.Errorf("who was asked: %v", got)
	}
	// the same key again: in its place, and the old answer goes
	_ = d.later("pet.diary", aiAsk{Kind: "sentence", Text: "Say hello again"})
	if waiting, a := d.laterState("pet.diary"); !waiting || a.At != 0 || d.laterCount() != 1 {
		t.Errorf("asked anew: %v %+v", waiting, a)
	}
	d.laterDrop("pet.diary")
	if waiting, a := d.laterState("pet.diary"); waiting || a.At != 0 || d.laterCount() != 0 {
		t.Errorf("dropped: %v %+v", waiting, a)
	}
	// what it refuses to keep
	for _, c := range []struct {
		key string
		in  aiAsk
		why string
	}{
		{"", aiAsk{Text: "x"}, "needs a name"},
		{"Pet Diary", aiAsk{Text: "x"}, "needs a name"},
		{"../x", aiAsk{Text: "x"}, "needs a name"},
		{"a", aiAsk{}, "Nothing was asked"},
		{"a", aiAsk{Text: strings.Repeat("a", laterText+1)}, "too much"},
		{"a", aiAsk{Kind: "poem", Text: "x"}, "unknown kind"},
	} {
		if err := d.later(c.key, c.in); err == nil || !strings.Contains(err.Error(), c.why) {
			t.Errorf("%q: %v", c.key, err)
		}
	}
	for i := 0; i < laterMost; i++ {
		if err := d.later(fmt.Sprintf("q%d", i), aiAsk{Kind: "sentence", Text: "Say hello"}); err != nil {
			t.Fatal(i, err)
		}
	}
	if err := d.later("one-more", aiAsk{Text: "x"}); err == nil || !strings.Contains(err.Error(), "Too many") {
		t.Errorf("the 25th: %v", err)
	}
	if err := d.later("q3", aiAsk{Kind: "sentence", Text: "Say hello"}); err != nil {
		t.Errorf("one that waits already, asked anew: %v", err)
	}
	if n, err := d.laterRun(ctx); n != laterMost || err != nil || d.laterCount() != 0 {
		t.Errorf("all of them: %d %v, %d left", n, err, d.laterCount())
	}
}

// A question the model itself can't answer doesn't hold up the others, and
// is given up after three rounds with what went wrong.
func TestLaterGivesUpOnAQuestionNotOnTheComputer(t *testing.T) {
	k, pc := newPC(t)
	d, ctx := k.Door, context.Background()
	pc.set("nonsense") // (it answers no shape)
	_ = d.later("shape", aiAsk{Kind: "json", Text: "Is it wet?", Shape: json.RawMessage(`{"type":"object","properties":{"n":{"type":"integer"}},"required":["n"]}`)})
	_ = d.later("plain", aiAsk{Kind: "sentence", Text: "Say hello"})
	if n, err := d.laterRun(ctx); n != 1 || err != nil {
		t.Fatalf("first round: %d %v", n, err)
	}
	if w, a := d.laterState("plain"); w || a.Text == "" {
		t.Errorf("the one behind it: %v %+v", w, a)
	}
	if w, a := d.laterState("shape"); !w || a.At != 0 || d.laterList()[0].Tries != 1 {
		t.Errorf("after one round: %v %+v %+v", w, a, d.laterList())
	}
	_, _ = d.laterRun(ctx)
	if n, err := d.laterRun(ctx); n != 1 || err != nil {
		t.Fatalf("third round: %d %v", n, err)
	}
	if w, a := d.laterState("shape"); w || a.Text != "" || !strings.Contains(a.Error, "shape that was asked for") {
		t.Errorf("given up: %v %+v", w, a)
	}
	// it goes away in the middle of an answer: nothing is counted against the question
	pc.set("gone")
	_ = d.later("mid", aiAsk{Kind: "chat", Text: "long answer"})
	pc.set("away")
	d.stale()
	if n, err := d.laterRun(ctx); n != 0 || err == nil || d.laterList()[0].Tries != 0 {
		t.Errorf("away in the middle: %d %v %+v", n, err, d.laterList())
	}
	if !d.missed.Load() {
		t.Error("it should know that it missed the computer")
	}
	// reached again: the loop is nudged, once
	d.reached()
	select {
	case <-d.kick:
	default:
		t.Error("no nudge when the computer was reached again")
	}
	d.reached()
	select {
	case <-d.kick:
		t.Error("nudged twice")
	default:
	}
}

func TestLaterRoutes(t *testing.T) {
	k, _ := newPC(t)
	mux := newRouteMux()
	k.Door.routes(mux)
	call := func(method, path, body string) (int, map[string]any) {
		w := httptest.NewRecorder()
		mux.ServeHTTP(w, httptest.NewRequest(method, path, strings.NewReader(body)))
		var out map[string]any
		_ = json.Unmarshal(w.Body.Bytes(), &out)
		return w.Code, out
	}
	if code, d := call("POST", "/api/ai/later", `{"key":"book.notes","kind":"sentence","for":"library","text":"Say hello"}`); code != 200 || d["n"] != 1.0 {
		t.Fatalf("%d %v", code, d)
	}
	if code, d := call("POST", "/api/ai/later", `{"key":"Bad Key","text":"x"}`); code != 400 || !strings.Contains(d["error"].(string), "needs a name") {
		t.Errorf("%d %v", code, d)
	}
	if _, d := call("GET", "/api/ai/later", ""); d["n"] != 1.0 || d["waiting"].([]any)[0].(map[string]any)["key"] != "book.notes" || d["waiting"].([]any)[0].(map[string]any)["for"] != "library" {
		t.Errorf("the list: %v", d)
	}
	if _, d := call("GET", "/api/ai", ""); d["waiting"] != 1.0 {
		t.Errorf("/api/ai: %v", d["waiting"])
	}
	if _, d := call("GET", "/api/ai/later?key=book.notes", ""); d["waiting"] != true || d["text"] != "" {
		t.Errorf("while it waits: %v", d)
	}
	if n, err := k.Door.laterRun(context.Background()); n != 1 || err != nil {
		t.Fatal(n, err)
	}
	if _, d := call("GET", "/api/ai/later?key=book.notes", ""); d["waiting"] != false || d["text"] != "A lamp is a light that is carried by hand." || d["model"] != "Stand-in Small" {
		t.Errorf("answered: %v", d)
	}
	if code, d := call("DELETE", "/api/ai/later?key=book.notes", ""); code != 200 || d["n"] != 0.0 {
		t.Errorf("%d %v", code, d)
	}
	if _, d := call("GET", "/api/ai/later?key=book.notes", ""); d["waiting"] != false || d["text"] != "" || d["at"] != 0.0 {
		t.Errorf("after it was forgotten: %v", d)
	}
	// not from the Kids profile
	if err := k.setKidsPin("1234"); err != nil {
		t.Fatal(err)
	}
	k.Settings.Merge(map[string]any{"kids": map[string]any{"on": true, "apps": []any{"notes"}}})
	if code, _ := call("POST", "/api/ai/later", `{"key":"x","text":"x"}`); code != 403 {
		t.Errorf("in the Kids profile: %d", code)
	}
}

// The loop itself: a question kept while the computer is away is answered
// once the computer is reached again, without anybody asking for it.
func TestLaterLoopAnswersWhenTheComputerIsBack(t *testing.T) {
	k, pc := newPC(t)
	d := k.Door
	go d.waitLoop()
	pc.set("away")
	d.stale()
	if err := d.later("loop", aiAsk{Kind: "sentence", Text: "Say hello"}); err != nil {
		t.Fatal(err)
	}
	until := func(what string, ok func() bool) {
		t.Helper()
		for end := time.Now().Add(8 * time.Second); !ok(); time.Sleep(50 * time.Millisecond) {
			if time.Now().After(end) {
				t.Fatalf("%s: never (locked %v, paired %v, waiting %d, missed %v)", what, k.Lock.isLocked(), d.paired(), d.laterCount(), d.missed.Load())
			}
		}
	}
	until("it finds the computer away", func() bool { return d.missed.Load() })
	if w, _ := d.laterState("loop"); !w {
		t.Fatal("it should wait")
	}
	pc.set("")
	d.computer(context.Background(), true) // a page looks at the computer: it is there
	until("answered", func() bool { w, a := d.laterState("loop"); return !w && a.Text != "" })
}
