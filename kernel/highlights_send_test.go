package main

import (
	"net/http/httptest"
	"strings"
	"testing"
	"time"
)

func TestSendHighlight(t *testing.T) {
	k := newTestKernel(t)
	h := k.Routes()
	var hl, note clipView // a highlight with your note, and another of the same book
	all := k.Highlights.List("")
	for _, c := range all {
		if c.Kind == "highlight" && c.Note != "" && hl.ID == "" {
			hl = c
		}
	}
	for _, c := range all {
		if c.Book == hl.Book && c.ID != hl.ID && note.ID == "" {
			note = c
		}
	}
	if hl.ID == "" || note.ID == "" {
		t.Fatal("the sample clippings have no highlight with a note, or no second one")
	}
	c := k.Highlights.Find(hl.ID)
	if c == nil || c.Text != hl.Text {
		t.Fatalf("find: %+v", c)
	}
	if k.Highlights.Find("nope") != nil {
		t.Fatal("found nothing as something")
	}

	// as a note (Beam) and as Markdown
	if got := clipNoteText(Clip{Book: "Dune", Author: "Frank Herbert", Text: "Fear is the mind-killer.", Kind: "highlight", Loc: "Location 180", Note: "Say it often."}); got != "“Fear is the mind-killer.”\n\n— Dune, Frank Herbert, location 180\n\nSay it often." {
		t.Fatalf("note text: %q", got)
	}
	at := time.Date(2026, 12, 16, 9, 0, 0, 0, time.Local)
	block, head := clipMarkdown(Clip{Book: "Dune", Author: "Frank Herbert", Text: "Fear is the mind-killer.\nFear is the little-death.", Kind: "highlight", Loc: "Location 180", Note: "Say it often."}, at)
	if block != "> Fear is the mind-killer.\n> Fear is the little-death.\n\n— location 180 · 16 December 2026\n\nSay it often." || head != "# Dune\n\nby Frank Herbert" {
		t.Fatalf("markdown: %q / %q", block, head)
	}
	if block, _ := clipMarkdown(Clip{Book: "Dune", Text: "My own thought.", Kind: "note", Added: at.AddDate(0, 0, -2).UnixMilli()}, at); block != "My own thought.\n\n— 14 December 2026" {
		t.Fatalf("a note: %q", block)
	}
	for in, want := range map[string]string{"Dune": "Highlights/Dune.md", "What? A/B: C*": "Highlights/What- A-B- C-.md", "...": "Highlights/Highlights.md", strings.Repeat("x", 100): "Highlights/" + strings.Repeat("x", 80) + ".md"} {
		if got := highlightFile(in); got != want {
			t.Errorf("file for %q: %q, want %q", in, got, want)
		}
	}

	// no kosbridge, then the stand-in's folder
	if c, out := kidsCall(t, h, k.Token, "POST", "/api/highlights/send", `{"id":"`+hl.ID+`"}`); c != 502 || !strings.Contains(mustJSON(out), "Settings › Your computer") {
		t.Fatalf("not paired: %d %v", c, out)
	}
	v := &fakeVault{files: map[string]string{}}
	br := httptest.NewServer(v.handler())
	defer br.Close()
	_ = k.Settings.Merge(map[string]any{"claude": map[string]any{"bridge": br.URL}})
	_ = k.Secrets.Set(bridgeSecret, "btok")
	c1, out := kidsCall(t, h, k.Token, "POST", "/api/highlights/send", `{"id":"`+hl.ID+`"}`)
	path := highlightFile(hl.Book)
	if c1 != 200 || out["path"] != path || out["made"] != true {
		t.Fatalf("send: %d %v", c1, out)
	}
	if _, out := kidsCall(t, h, k.Token, "POST", "/api/highlights/send", `{"id":"`+note.ID+`"}`); out["made"] != false {
		t.Fatalf("second: %v", out)
	}
	v.mu.Lock()
	got := v.files[path]
	v.mu.Unlock()
	if !strings.HasPrefix(got, "# "+hl.Book+"\n\n") || !strings.Contains(got, "> "+strings.Split(hl.Text, "\n")[0]) || !strings.Contains(got, hl.Note) || !strings.Contains(got, strings.Split(note.Text, "\n")[0]) {
		t.Fatalf("the file: %q", got)
	}
	if c, _ := kidsCall(t, h, k.Token, "POST", "/api/highlights/send", `{"id":"nope"}`); c != 502 {
		t.Fatalf("a missing one: %d", c)
	}
	if c, _ := kidsCall(t, h, k.Token, "POST", "/api/highlights/send", `{}`); c != 400 {
		t.Fatalf("no id: %d", c)
	}
	// Beam: a missing highlight is refused before any PIN is tried
	if _, err := k.Beam("192.168.1.20", "123456", "highlight", "nope"); err == nil || !strings.Contains(err.Error(), "isn’t there") {
		t.Fatalf("beam a missing one: %v", err)
	}
	// the Kids profile sends nothing
	k.Settings.Merge(map[string]any{"kids": map[string]any{"on": true}})
	if c, _ := kidsCall(t, h, k.Token, "POST", "/api/highlights/send", `{"id":"`+hl.ID+`"}`); c != 403 {
		t.Fatalf("kids: %d", c)
	}
}
