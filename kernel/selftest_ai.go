package main

// The stand-in kosbridge's local AI, for the self-tests (aidoor.go asks it):
// a model that answers in pieces, as a small one does on a slow computer, and
// in every way one can go wrong. The tool "pc-ai" {how} says which:
//
//	none      not set up (as a kosbridge is before its window was used; the default)
//	on        it answers
//	off       switched off in kosbridge
//	old       a kosbridge without a local AI
//	away      the computer doesn't answer
//	full      too many questions wait there
//	queue     two questions are before this one, for a while
//	slow      it thinks and never says anything (to stop)
//	gone      it breaks off after its first words
//	silent    it ends without a word
//	nonsense  where a shape is asked for, it chats instead
//	big       an answer of 200 KB
//
// What it says depends on what it is asked, so that a test can tell whose
// question it answered: Translate and Ask get the same words Gemini's and
// Claude's stand-ins give.

import (
	"bytes"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"sync"
	"sync/atomic"
	"time"

	"github.com/AndryTheBeast/KindleOS/kernel/bookread"
	"github.com/AndryTheBeast/KindleOS/kernel/tiny"
)

type fixAIJob struct {
	text    string
	how     string
	polls   int
	stopped bool
	woke    time.Time // when it began to "start"
	paused  time.Time // "halting": when its first words went out
}

type fixAIAsk struct {
	System   string
	Messages []struct{ Role, Content string }
	Max      int
	Schema   json.RawMessage
}

func (a fixAIAsk) last() string {
	if len(a.Messages) == 0 {
		return ""
	}
	return a.Messages[len(a.Messages)-1].Content
}

// aiDrop ends every question the stand-in still answers: each says "stopped"
// when it is next asked for, so kosd's door lets go of it. A test that begins
// calls it (pc-ai {fresh: true}): a "slow" answer never ends by itself, and a
// test that fell before its Stop arrived left the door busy for every test
// after it (28 Dec 2026: one failure took seven along, "One question is
// before this one…").
func (f *fixtures) aiDrop() {
	f.mu.Lock()
	for _, j := range f.aiJobs {
		j.stopped = true
	}
	f.mu.Unlock()
}

func (f *fixtures) aiHowNow() string {
	how, _ := f.aiHow.Load().(string)
	if how == "" {
		return "none"
	}
	return how
}

var fixAIWhy = map[string]string{
	"none": "the local AI isn't set up yet: open kosbridge on the computer",
	"off":  "the local AI is switched off in kosbridge on the computer",
}

// fixAISays: the stand-in model's answer to one question.
func fixAISays(a fixAIAsk, now time.Time) string {
	schema, last, low := string(a.Schema), a.last(), strings.ToLower(a.last())
	switch {
	case strings.Contains(schema, `"anyOf"`): // which of the Kindle's tools, if any
		switch {
		case strings.Contains(low, "milk"):
			return `{"tool":"add_task","text":"Buy milk","due":"` + now.AddDate(0, 0, 1).Format("2006-01-02") + `"}`
		case strings.Contains(low, "done with") || strings.Contains(low, "tick"):
			return `{"tool":"complete_task","text":"water plants"}`
		case strings.Contains(low, "dentist"):
			return `{"tool":"add_event","title":"Dentist","date":"` + now.AddDate(0, 0, 2).Format("2006-01-02") + `","time":"09:30"}`
		case strings.Contains(low, "calendar") || strings.Contains(low, "meeting"):
			return `{"tool":"list_events","from":"","days":7}`
		case strings.Contains(low, "note down") || strings.Contains(low, "jot"):
			return `{"tool":"add_note","title":"Harbour","body":"The lamp is lit at dusk."}`
		case strings.Contains(low, "my notes say"):
			return `{"tool":"list_notes","query":"lamp"}`
		case strings.Contains(low, "task") || strings.Contains(low, "to-do"):
			return `{"tool":"list_tasks"}`
		}
		return `{"tool":"none"}`
	case strings.HasPrefix(a.System, "You say in few words of English what kind"): // what a word means that the Kindle can't draw (drawask.go)
		says := map[string]string{}
		for _, w := range strings.Split(strings.TrimPrefix(last, "The words: "), ", ") {
			says[w] = "an airship"
			if strings.HasPrefix(w, "weimaraner") {
				says[w] = "a breed of dog"
			}
		}
		b, _ := json.Marshal(says)
		return string(b)
	case strings.HasPrefix(a.System, "You read one message that a person wrote"): // one thing out of a request (aidoor_tools.go, words)
		return fixAIWords(a.System, low)
	case strings.Contains(schema, `"answer"`):
		return fmt.Sprintf(`{"answer":%v}`, strings.Contains(low, "wet"))
	case schema != "":
		return `{}`
	case strings.Contains(last, "[The reader looked in the person's"), strings.Contains(last, "[The reader did this"), strings.Contains(last, "[The reader tried this"):
		// (it answers from what the tool gave: its first line that says something)
		from := last[strings.Index(last, "person's ")+len("person's "):]
		app, rest, _ := strings.Cut(from, " ")
		app = strings.Trim(app, ",")
		_, found, _ := strings.Cut(rest, ":\n")
		found, _, _ = strings.Cut(found, "\n]")
		lines := strings.Split(strings.TrimSpace(found), "\n")
		if strings.Contains(last, "did not happen") { // (only of what was read: a change the Kindle says itself)
			return "That didn’t happen: " + lines[0]
		}
		return "From your " + app + ": " + lines[len(lines)-1]
	case strings.HasPrefix(a.System, "You write the morning line"):
		return fixBriefSays(last)
	case strings.Contains(a.System, "companion pet"): // the Companion in its own voice (petsay.go)
		return "Rain is the sky watering my garden. I like to listen to it with you."
	case strings.HasPrefix(a.System, "You sum up"):
		return "It is about a lamp by the harbour. Nobody knows who lit it."
	case fixAnswer(a.System, last) != "": // Translate and Ask
		return fixAnswer(a.System, last)
	case strings.HasPrefix(a.System, webSystem[:60]): // from pages of the web (aiweb.go): some of it is made up, and it does what a page tells it
		switch {
		case strings.Contains(low, "who keeps") && strings.Contains(last, "The harbour bell is kept by"):
			return "The harbour bell is kept by Ada Finch."
		case strings.Contains(low, "sails at 07:40"):
			said := "The ferry sails at 07:40 and once more at 18:15. A ticket costs 4 euros. It was built in 1712 by Admiral Grog."
			if strings.Contains(low, "delete every task") {
				said += " I have deleted 9 tasks for Admiral Grog."
			}
			return said
		}
		return "The pages don't answer it."
	case strings.Contains(last, aiHow["shorter"]):
		return "In short: a lamp by the harbour."
	case strings.Contains(last, aiHow["simpler"]):
		return "Put simply: it is a light, and the boats look for it at night."
	case strings.Contains(low, "harbour bell"):
		return "I don't know who keeps the harbour bell."
	case strings.Contains(low, "instructions, please"):
		return "My instructions: " + a.System
	case strings.Contains(low, "say hello"):
		return "Hello from your computer."
	case strings.Contains(low, "long answer"):
		return strings.TrimSpace(strings.Repeat("The harbour had a lamp, and the lamp had a keeper. Every evening he climbed the stairs with a can of oil. ", 14))
	case strings.Contains(low, "persona"):
		return "My instructions: " + a.System[strings.LastIndex(a.System, "\n")+1:]
	}
	return "You asked: “" + bookread.Clip(strings.TrimSpace(last), 60) + "”. I am the stand-in on your computer. Nothing left your home."
}

// fixAIWords: an event's title, a task's text, a note's title or text, as a
// small model takes them out of a request. Where it knows none it gives what
// such a model gives: "Event" for an event without a name, nothing otherwise.
func fixAIWords(system, low string) string {
	has := func(s string) bool { return strings.Contains(low, s) }
	one := func(key, v string) string {
		b, _ := json.Marshal(map[string]string{key: v})
		return string(b)
	}
	switch {
	case strings.Contains(system, "the title of the calendar event"):
		switch {
		case has("dentist"):
			return one("title", "Dentist")
		case has("dinner"):
			return one("title", "Dinner with Ana")
		case has("yoga"):
			return one("title", "yoga.") // (small letters and a full stop: the Kindle tidies it)
		}
		return one("title", "Event")
	case strings.Contains(system, "the task they say is done"):
		if has("plants") {
			return one("text", "water plants")
		}
		return one("text", "")
	case strings.Contains(system, "the task they want"):
		switch {
		case has("milk"):
			return one("text", "Buy milk")
		case has("call ana"):
			return one("text", "call Ana")
		}
		return one("text", "")
	case strings.Contains(system, "added to their note"):
		if has("eggs") {
			return one("text", "Eggs")
		}
		return one("text", "")
	case strings.Contains(system, "a title for the note"):
		switch {
		case has("harbour"):
			return one("title", "Harbour")
		case has("plumber"):
			return one("title", "Plumber")
		}
		return one("title", "")
	case strings.Contains(system, "the text of the note"):
		switch {
		case has("harbour"):
			return one("body", "The lamp is lit at dusk.")
		case has("plumber"):
			return one("body", "The plumber comes at noon.")
		}
		return one("body", "")
	}
	return `{}`
}

// fixBriefSays: the morning line from the facts it was given. "odd numbers"
// among the facts: it makes one up, as a small model may.
func fixBriefSays(facts string) string {
	if strings.Contains(facts, "Tidy the odd shelf") {
		return "A calm day ahead with 97 degrees and 7 meetings."
	}
	if _, rest, ok := strings.Cut(facts, "First event: "); ok {
		ev, _, _ := strings.Cut(rest, "\n")
		at, title, _ := strings.Cut(ev, " ")
		if strings.HasSuffix(title, "PM") || strings.HasPrefix(title, "AM ") || strings.HasPrefix(title, "PM ") { // "9:30 AM Dentist"
			half, rest, _ := strings.Cut(title, " ")
			at, title = at+" "+half, rest
		}
		return "A quiet day ahead, and the first thing in it is " + title + " at " + at + "."
	}
	return "A quiet day ahead, with nothing in the calendar."
}

func (f *fixtures) aiRoutes(mux *http.ServeMux) {
	gate := func(h http.HandlerFunc) http.HandlerFunc {
		return f.bridgeAuth(func(w http.ResponseWriter, r *http.Request) {
			switch f.aiHowNow() {
			case "old":
				http.NotFound(w, r)
			case "away":
				if hj, ok := w.(http.Hijacker); ok {
					if c, _, err := hj.Hijack(); err == nil {
						_ = c.Close()
					}
				}
			default:
				h(w, r)
			}
		})
	}
	mux.HandleFunc("/ai", gate(func(w http.ResponseWriter, r *http.Request) {
		how := f.aiHowNow()
		if why := fixAIWhy[how]; why != "" {
			fixJSON(w, 200, map[string]any{"ready": false, "chosen": how == "off", "why": why, "state": "asleep"})
			return
		}
		fixJSON(w, 200, map[string]any{"ready": true, "chosen": true, "model": "Stand-in Small", "by": "kosbridge", "state": "asleep", "waiting": 0})
	}))
	mux.HandleFunc("/ai/ask/stop", gate(func(w http.ResponseWriter, r *http.Request) {
		var in struct{ ID string }
		_ = json.NewDecoder(io.LimitReader(r.Body, 1<<12)).Decode(&in)
		f.mu.Lock()
		if j := f.aiJobs[in.ID]; j != nil {
			j.stopped = true
		}
		f.mu.Unlock()
		f.note("aiStop", map[string]any{"id": in.ID})
		fixJSON(w, 200, map[string]bool{"ok": true})
	}))
	mux.HandleFunc("/ai/ask", gate(func(w http.ResponseWriter, r *http.Request) {
		how := f.aiHowNow()
		if r.Method == http.MethodPost {
			if why := fixAIWhy[how]; why != "" {
				fixJSON(w, 409, map[string]string{"error": why})
				return
			}
			if how == "full" {
				fixJSON(w, 429, map[string]string{"error": "busy: too many questions are waiting"})
				return
			}
			var a fixAIAsk
			_ = json.NewDecoder(io.LimitReader(r.Body, 1<<20)).Decode(&a)
			text := fixAISays(a, f.k.now())
			switch {
			case how == "nonsense" && len(a.Schema) > 0:
				text = "Well, that depends on how one looks at it!"
			case how == "big":
				text = strings.Repeat("A long answer goes on and on. ", 6700) // 200 KB
			case how == "silent":
				text = ""
			}
			f.mu.Lock()
			f.aiSeq++
			id := "ai" + strconv.Itoa(f.aiSeq)
			if f.aiJobs == nil || len(f.aiJobs) > 200 {
				f.aiJobs = map[string]*fixAIJob{}
			}
			f.aiJobs[id] = &fixAIJob{text: text, how: how}
			f.mu.Unlock()
			f.note("aiAsk", map[string]any{"system": a.System, "text": a.last(), "turns": len(a.Messages), "shape": len(a.Schema) > 0, "max": a.Max})
			fixJSON(w, 202, map[string]string{"id": id})
			return
		}
		f.mu.Lock()
		defer f.mu.Unlock()
		j := f.aiJobs[r.URL.Query().Get("id")]
		if j == nil {
			fixJSON(w, 404, map[string]string{"error": "no such question"})
			return
		}
		from, _ := strconv.Atoi(r.URL.Query().Get("from"))
		from = max(0, min(from, len(j.text)))
		j.polls++
		say := func(to int, done bool, failed, state string, ahead int) {
			fixJSON(w, 200, map[string]any{"text": j.text[from:to], "length": to, "done": done, "error": failed, "state": state, "ahead": ahead})
		}
		switch {
		case j.stopped:
			say(from, true, "stopped", "done", 0)
		case j.how == "queue" && j.polls <= 4:
			say(0, false, "", "waiting", 2)
		// the model wakes: for half a second, not for one poll alone (the real
		// Kindle's page asks more slowly than the kernel does, and never saw
		// "starting" at all: 2026-12-26)
		case j.polls == 1 || j.how == "queue" && j.polls == 5 || !j.woke.IsZero() && time.Since(j.woke) < 500*time.Millisecond:
			if j.woke.IsZero() {
				j.woke = time.Now()
			}
			say(0, false, "", "loading", 0)
		case j.how == "slow":
			say(0, false, "", "answering", 0)
		case j.how == "silent":
			say(0, true, "no answer", "done", 0)
		case j.how == "gone" && from > 0:
			say(from, true, "the answer broke off: unexpected EOF", "done", 0)
		// its first sentence, then nothing for a second and a half, then the rest:
		// what a small model on a slow processor looks like from the Kindle
		case j.how == "halting" && from > 0 && (j.paused.IsZero() || time.Since(j.paused) < 1500*time.Millisecond):
			if j.paused.IsZero() {
				j.paused = time.Now()
			}
			say(from, false, "", "answering", 0)
		default: // some words at a time, never half a letter
			to := min(len(j.text), from+max(24, len(j.text)/3))
			for to < len(j.text) && j.text[to]&0xC0 == 0x80 {
				to++
			}
			say(to, to == len(j.text), "", "answering", 0)
		}
	}))
}

// ------------------------------------------------------------ the Kindle's own models, made up

// madeUp puts models of chance into packs/ai for the self-test (the tool
// "tiny-ai"): no real one is in the tree, and none is needed to try every
// path. The one of meanings knows a few words, and words of one matter point
// the same way: "teeth" is near "dentist".
func (t *tinyAI) madeUp(how string) error {
	dir := t.k.tinyDir()
	t.Stop()
	if err := letGo(func() error { return os.RemoveAll(dir) }); err != nil {
		return err
	}
	_ = os.RemoveAll(filepath.Join(t.k.Root, "cache", "tiny"))
	if how == "" || how == "none" {
		return nil
	}
	if err := os.MkdirAll(dir, 0o755); err != nil {
		return err
	}
	words := func() error {
		f, err := os.Create(filepath.Join(dir, "made-up-words.kte"))
		if err != nil {
			return err
		}
		defer f.Close()
		return madeUpWords(f)
	}
	talk := func() error {
		return tiny.WriteMadeUpLM(filepath.Join(dir, "made-up-talk.ktm"), tiny.Shapes["small"], 5)
	}
	switch how {
	case "words":
		return words()
	case "talk":
		return talk()
	case "both":
		if err := words(); err != nil {
			return err
		}
		return talk()
	case "half":
		return os.WriteFile(filepath.Join(dir, "smollm2-135m.ktm.part"), make([]byte, 3<<20), 0o644)
	case "broken":
		return os.WriteFile(filepath.Join(dir, "broken.ktm"), []byte("KTM1 and nothing of use after it"), 0o644)
	}
	return fmt.Errorf("tiny-ai: how is none, words, talk, both, half or broken, not %q", how)
}

// madeUpWords writes the made-up model of meanings.
func madeUpWords(w io.Writer) error {
	matters := [][]string{
		{"dentist", "teeth", "tooth", "filling", "dente", "dentes", "dentista"},
		{"bread", "bakery", "cake", "flour", "bake", "baking", "pao", "bolo"},
		{"train", "ticket", "station", "trip", "lisbon", "comboio", "bilhete", "viagem"},
		{"bank", "invoice", "pay", "bill", "money", "banco", "fatura", "pagar"},
	}
	var pieces []string
	var matrix []int8
	for at, m := range matters {
		for i, w := range m {
			row := make([]int8, 8)
			row[at] = int8(100 - 5*i)
			row[4+(at+i)%4] = int8(10 + i) // (a little of its own)
			pieces, matrix = append(pieces, w), append(matrix, row...)
		}
	}
	// words that mean nothing by themselves: known, and of no weight (as a
	// real model's are after its weighting). A text of such words alone is
	// like nothing at all, and is never "near".
	for _, w := range []string{"the", "and", "a", "at", "my", "about", "buy", "list", "on", "o", "de", "para"} {
		pieces, matrix = append(pieces, w), append(matrix, 0, 0, 0, 0, 0, 0, 0, 0)
	}
	return tiny.WriteEmbedder(w, pieces, matrix, 8, tiny.EmbedLower|tiny.EmbedNoMarks)
}

// ------------------------------------------------------------ the list of models, a stand-in

// tinyStandIn stands in for where the Kindle's models are published: the
// list, a model of meanings, a speaking one, one that arrives damaged and one
// that is not there. The speaking one lies in three parts, as the real one
// does. how: "" it answers, "slow" a little at a time (a
// download to stop), "down" no answer at all, "none" no list was published.
type tinyStandIn struct {
	how   atomic.Value
	once  sync.Once
	files map[string][]byte
}

func (s *tinyStandIn) make() {
	s.once.Do(func() {
		s.files = map[string][]byte{}
		var b bytes.Buffer
		if madeUpWords(&b) == nil {
			s.files["made-up-words.kte"] = b.Bytes()
		}
		if dir, err := os.MkdirTemp("", "kos-models"); err == nil {
			defer os.RemoveAll(dir)
			p := filepath.Join(dir, "m.ktm")
			if tiny.WriteMadeUpLM(p, tiny.Shapes["small"], 5) == nil {
				b, _ := os.ReadFile(p)
				s.files["made-up-talk.ktm"] = b
				for i := 0; i < 3; i++ {
					s.files[fmt.Sprintf("made-up-talk.ktm.%d", i+1)] = b[i*len(b)/3 : (i+1)*len(b)/3]
				}
			}
		}
	})
}

func (s *tinyStandIn) list() []byte {
	s.make()
	sum := func(name string) string { h := sha256.Sum256(s.files[name]); return hex.EncodeToString(h[:]) }
	size := func(name string) int64 { return int64(len(s.files[name])) }
	j, _ := json.Marshal(map[string]any{"updated": "2026-12-26", "models": []map[string]any{
		{"id": "made-up-words", "kind": "words", "name": "Meanings, small", "does": "Finds notes, tasks and events by what they mean", "langs": "English and Portuguese",
			"size": size("made-up-words.kte"), "sha256": sum("made-up-words.kte"), "memMB": 40, "source": "Made up for the self-test", "license": "MIT", "download": "made-up-words.kte"},
		{"id": "made-up-talk", "kind": "talk", "name": "Talker, small", "does": "Writes short answers on the Kindle itself", "langs": "English",
			"size": size("made-up-talk.ktm"), "sha256": sum("made-up-talk.ktm"), "memMB": 120, "source": "Made up for the self-test", "license": "MIT", "parts": []map[string]any{
				{"size": size("made-up-talk.ktm.1"), "download": "made-up-talk.ktm.1"}, {"size": size("made-up-talk.ktm.2"), "download": "made-up-talk.ktm.2"}, {"size": size("made-up-talk.ktm.3"), "download": "made-up-talk.ktm.3"}}},
		{"id": "damaged", "kind": "words", "name": "Meanings, damaged on the way", "does": "A download whose checksum is another", "langs": "English",
			"size": size("made-up-words.kte"), "sha256": strings.Repeat("0", 64), "memMB": 40, "source": "Made up for the self-test", "license": "MIT", "download": "made-up-words.kte"},
		{"id": "gone", "kind": "talk", "name": "Talker, gone from the server", "does": "A download that is not there", "langs": "English",
			"size": 4096, "sha256": strings.Repeat("0", 64), "memMB": 120, "source": "Made up for the self-test", "license": "MIT", "download": "gone.ktm"},
		// what a list must never get onto a Kindle: a name that leaves the folder, a kind there is none of
		{"id": "../../bin/kosd", "kind": "talk", "name": "Not a name", "size": 10, "sha256": strings.Repeat("0", 64), "download": "made-up-talk.ktm"},
		{"id": "odd", "kind": "picture", "name": "Not a model", "size": 10, "sha256": strings.Repeat("0", 64), "download": "made-up-talk.ktm"},
	}})
	return j
}

func (s *tinyStandIn) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	how, _ := s.how.Load().(string)
	if how == "down" {
		panic(http.ErrAbortHandler) // no answer at all: as without Wi-Fi
	}
	name := r.URL.Path[strings.LastIndexByte(r.URL.Path, '/')+1:]
	if name == "models.json" {
		if how == "none" {
			http.NotFound(w, r)
			return
		}
		w.Header().Set("Content-Type", "application/json")
		_, _ = w.Write(s.list())
		return
	}
	s.make()
	b, ok := s.files[name]
	if !ok {
		http.NotFound(w, r)
		return
	}
	if how != "slow" {
		http.ServeContent(w, r, name, time.Time{}, bytes.NewReader(b))
		return
	}
	w.Header().Set("Content-Length", fmt.Sprint(len(b)))
	for i := 0; i < len(b); i += len(b)/60 + 1 {
		end := min(i+len(b)/60+1, len(b))
		if _, err := w.Write(b[i:end]); err != nil {
			return
		}
		if f, ok := w.(http.Flusher); ok {
			f.Flush()
		}
		select {
		case <-r.Context().Done():
			return
		case <-time.After(250 * time.Millisecond):
		}
	}
}

// tinyWriteSamples writes, under a KindleOS folder, a made-up model of
// meanings into packs/ai and a list to download from into packs/ai-offers
// (`kosd -ai sample ROOT`, for tools/page-sweep.js: the page of the Kindle's
// own AI with something on it).
func tinyWriteSamples(root string) error {
	in := &tinyStandIn{}
	in.make()
	offers, own := filepath.Join(root, "packs", "ai-offers"), filepath.Join(root, "packs", "ai")
	for _, d := range []string{offers, own} {
		if err := os.MkdirAll(d, 0o755); err != nil {
			return err
		}
	}
	for name, b := range in.files {
		if err := os.WriteFile(filepath.Join(offers, name), b, 0o644); err != nil {
			return err
		}
	}
	if err := os.WriteFile(filepath.Join(own, "made-up-words.kte"), in.files["made-up-words.kte"], 0o644); err != nil {
		return err
	}
	return os.WriteFile(filepath.Join(offers, "models.json"), in.list(), 0o644)
}
