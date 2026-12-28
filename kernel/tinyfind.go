package main

// Finding by meaning (item 77): "the note about my teeth" finds "Dentist,
// Thursday at nine", which shares no word with it. A small model of words
// (packs/ai/*.kte) gives every note, task, event and highlight a row of 256
// small numbers; the rows are kept, and a search compares the question's row
// with each. The model is asked through the helper (tinyai.go); the rows and
// the comparing are the kernel's. Nothing of it leaves the Kindle.

import (
	"context"
	"crypto/sha256"
	"encoding/base64"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"os"
	"path/filepath"
	"sort"
	"strings"

	"github.com/AndryTheBeast/KindleOS/kernel/tiny"
)

var errTinyNoWords = errors.New("This Kindle has no model of meanings yet: Settings › AI assistants › This Kindle says how to add one.")

const (
	tinyThingsMax  = 6000 // things looked through
	tinyBatch      = 128  // texts the helper is given at once
	tinyNearEnough = 0.28 // less alike than this is no find
)

// tinyThing is something of the owner's that can be found.
type tinyThing struct {
	Kind  string `json:"kind"` // note, task, event, highlight
	ID    string `json:"id"`
	Title string `json:"title"`
	Date  string `json:"date,omitempty"` // an event's day
	Text  string `json:"-"`
}

// tinyFound is a find: what it is, and how alike (0 to 1).
type tinyFound struct {
	tinyThing
	Line  string  `json:"line,omitempty"` // a little of its text
	Alike float32 `json:"alike"`
}

type tinyIndex struct {
	Model string            `json:"model"` // the model the rows were made with
	Rows  map[string]string `json:"rows"`  // kind:id:hash of its text → the row ("" means nothing)
}

func short(s string, n int) string {
	s = strings.Join(strings.Fields(s), " ")
	r := []rune(s)
	if len(r) > n {
		return strings.TrimSpace(string(r[:n-1])) + "…"
	}
	return s
}

// things gathers what can be found: notes, open tasks, events, highlights.
func (t *tinyAI) things() []tinyThing {
	k := t.k
	var out []tinyThing
	var notes []struct {
		ID, Title, Body string
	}
	_ = k.KV.GetInto("notes", "items", &notes)
	for _, n := range notes {
		title := n.Title
		if title == "" {
			title = short(n.Body, 60)
		}
		out = append(out, tinyThing{Kind: "note", ID: n.ID, Title: title, Text: n.Title + "\n" + short(n.Body, 700)})
	}
	var tasks []struct {
		ID, Text string
		Done     bool
	}
	_ = k.KV.GetInto("todo", "items", &tasks)
	for _, x := range tasks {
		if !x.Done {
			out = append(out, tinyThing{Kind: "task", ID: x.ID, Title: x.Text, Text: x.Text})
		}
	}
	var events []struct {
		ID, Title, Notes, Location, Date string
	}
	_ = k.KV.GetInto("calendar", "events", &events)
	for _, e := range events {
		out = append(out, tinyThing{Kind: "event", ID: e.ID, Title: e.Title, Date: e.Date, Text: e.Title + "\n" + e.Location + "\n" + short(e.Notes, 300)})
	}
	if k.Highlights != nil {
		for _, c := range k.Highlights.load() {
			out = append(out, tinyThing{Kind: "highlight", ID: c.ID, Title: c.Book, Text: short(c.Text, 600) + "\n" + c.Note})
		}
	}
	keep := out[:0]
	for _, x := range out {
		if x.ID != "" && strings.TrimSpace(x.Text) != "" {
			keep = append(keep, x)
		}
	}
	if len(keep) > tinyThingsMax {
		keep = keep[:tinyThingsMax]
	}
	return keep
}

func (t *tinyAI) indexFile() string { return filepath.Join(t.k.Root, "cache", "tiny", "meanings.json") }

func rowKey(x tinyThing) string {
	h := sha256.Sum256([]byte(x.Text))
	return x.Kind + ":" + x.ID + ":" + hex.EncodeToString(h[:6])
}

func rowOf(s string) []int8 {
	b, err := base64.StdEncoding.DecodeString(s)
	if err != nil || len(b) == 0 {
		return nil
	}
	out := make([]int8, len(b))
	for i, x := range b {
		out[i] = int8(x)
	}
	return out
}

// find gives the owner's things nearest in meaning to text, the nearest
// first. made says how many rows had to be worked out for it (new or changed
// things: the first search after a long while takes longer).
func (t *tinyAI) find(ctx context.Context, text string, top int, kinds map[string]bool) (found []tinyFound, made int, err error) {
	text = strings.TrimSpace(text)
	if text == "" || len(text) > 400 {
		return nil, 0, errors.New("What to look for is a few words, not none and not a page.")
	}
	model := t.model(".kte")
	if model == "" {
		return nil, 0, errTinyNoWords
	}
	if top < 1 || top > 50 {
		top = 8
	}
	t.idxMu.Lock()
	defer t.idxMu.Unlock()
	st, err := os.Stat(model)
	if err != nil {
		return nil, 0, err
	}
	mark := fmt.Sprintf("%s:%d", filepath.Base(model), st.Size())
	var idx tinyIndex
	if b, err := os.ReadFile(t.indexFile()); err == nil {
		_ = json.Unmarshal(b, &idx)
	}
	if idx.Model != mark || idx.Rows == nil {
		idx = tinyIndex{Model: mark, Rows: map[string]string{}}
	}
	things := t.things()
	// rows that are missing (new things, changed things), and the question's
	var need []tinyThing
	have := map[string]bool{}
	for _, x := range things {
		k := rowKey(x)
		have[k] = true
		if _, ok := idx.Rows[k]; !ok {
			need = append(need, x)
		}
	}
	changed := false
	for k := range idx.Rows {
		if !have[k] {
			delete(idx.Rows, k)
			changed = true
		}
	}
	ask := func(texts []string) ([]string, error) {
		a, err := t.ask(ctx, tiny.Request{Op: "embed", Model: model, Texts: texts}, tinyWordsRoom, nil)
		if err != nil {
			return nil, err
		}
		if len(a.Vecs) != len(texts) {
			return nil, errTinyGone
		}
		return a.Vecs, nil
	}
	for len(need) > 0 {
		n := min(len(need), tinyBatch)
		texts := make([]string, n)
		for i, x := range need[:n] {
			texts[i] = x.Text
		}
		vecs, err := ask(texts)
		if err != nil {
			return nil, made, err
		}
		for i, x := range need[:n] {
			idx.Rows[rowKey(x)] = vecs[i]
		}
		made += n
		changed = true
		need = need[n:]
	}
	if changed {
		if b, err := json.Marshal(idx); err == nil {
			_ = os.MkdirAll(filepath.Dir(t.indexFile()), 0o755)
			tmp := t.indexFile() + ".part"
			if os.WriteFile(tmp, b, 0o644) == nil {
				_ = os.Rename(tmp, t.indexFile())
			}
		}
	}
	q, err := ask([]string{text})
	if err != nil {
		return nil, made, err
	}
	asked := rowOf(q[0])
	if asked == nil {
		return []tinyFound{}, made, nil // (no word of it is known to the model: nothing is like it)
	}
	found = []tinyFound{}
	for _, x := range things {
		if len(kinds) > 0 && !kinds[x.Kind] {
			continue
		}
		row := rowOf(idx.Rows[rowKey(x)])
		if row == nil {
			continue
		}
		if alike := tiny.Near(asked, row); alike >= tinyNearEnough {
			// (the line under its title: its words without the title again)
			line := strings.TrimSpace(strings.TrimPrefix(strings.TrimSpace(x.Text), x.Title))
			found = append(found, tinyFound{tinyThing: x, Line: short(line, 110), Alike: alike})
		}
	}
	sort.SliceStable(found, func(i, j int) bool { return found[i].Alike > found[j].Alike })
	if len(found) > top {
		found = found[:top]
	}
	return found, made, nil
}

func (t *tinyAI) findRoutes(mux *routeMux) {
	mux.HandleFunc("/api/tiny/find", func(w http.ResponseWriter, r *http.Request) {
		var in struct {
			Text  string   `json:"text"`
			Top   int      `json:"top"`
			Kinds []string `json:"kinds"`
		}
		if r.Method != http.MethodPost {
			writeErr(w, 405, errors.New("POST only"))
			return
		}
		if err := readJSON(r, &in); err != nil {
			writeErr(w, 400, err)
			return
		}
		kinds := map[string]bool{}
		for _, k := range in.Kinds {
			kinds[k] = true
		}
		found, made, err := t.find(r.Context(), in.Text, in.Top, kinds)
		if err != nil {
			code := 400
			if err == errTinyNoWords {
				code = 404
			}
			writeErr(w, code, err)
			return
		}
		writeJSON(w, map[string]any{"found": found, "made": made})
	})
}
