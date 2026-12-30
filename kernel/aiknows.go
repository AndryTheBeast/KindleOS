package main

// "What Local AI knows about you": what somebody told Local AI about
// themselves and how it is to answer, one page of their own sentences, each
// of which can be struck out. The model itself learns nothing: it is a file.
// KindleOS remembers in its place, and hands a few lines on with a question.
//
//   - A sentence comes in only by the person's own hand: the chat notices one
//     (told.go) and asks once "Shall I remember that?"; "remember that…" said
//     in so many words is that yes already; and the page has a field.
//   - What was answered with No is not asked about again. Of it stays a mark
//     from which the words can't be read.
//   - It lies on the Kindle, and goes nowhere but to the owner's own computer,
//     with a question: never to Gemini or Claude, never into a search on the
//     web (aiweb.go), and the Companion's own list is another one.
//   - At most ten lines go along: how to answer, the name, and what touches
//     the question.
//   - Nothing of it in the Kids profile, neither read nor written.
//
//	GET  /api/ai/knows  → {on, told: [{id, text, at, from}], room, long}
//	POST /api/ai/knows {tell, from} | {no: <the sentence>} | {strike: id} | {all: true}

import (
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"net/http"
	"regexp"
	"strconv"
	"strings"
	"sync"
	"unicode"
)

const (
	aiToldMost  = 60  // sentences
	aiToldLong  = 140 // letters of one
	aiToldAlong = 10  // go along with a question
)

var aiKnowsMu sync.Mutex // one change of the list at a time

func (d *aiDoor) toldList() toldList {
	return toldList{d.k.KV, "ai", "knows", aiToldMost, aiToldLong}
}

// remembers: the owner has it switched on, and it is the owner who is here.
func (d *aiDoor) remembers() bool {
	return d.k.Settings.Bool("ai.remember", true) && !d.k.kidsOn()
}

// toldMark is a sentence that was answered with No, so that the same one is
// known again and the words are not kept.
func toldMark(s string) string {
	var b strings.Builder
	for _, r := range strings.ToLower(s) {
		if unicode.IsLetter(r) || unicode.IsDigit(r) {
			b.WriteRune(r)
		}
	}
	h := sha256.Sum256([]byte("KindleOS told " + b.String()))
	return hex.EncodeToString(h[:8])
}

type aiKeep struct {
	Text    string `json:"text"`
	Instead string `json:"instead,omitempty"` // what it would take the place of
}

// notices: the message says something of its writer that isn't known yet and
// wasn't refused: the chat asks whether to keep it.
func (d *aiDoor) notices(text string) *aiKeep {
	if !d.remembers() {
		return nil
	}
	n := toldIn(text)
	if n == nil || n.Asked { // (said to be remembered: done at once, see ownWords)
		return nil
	}
	kn := d.toldList().load()
	if kn.has(n.Text) || petHas(kn.No, toldMark(n.Text)) {
		return nil
	}
	k := &aiKeep{Text: n.Text}
	if n.Frame != "" {
		for _, t := range kn.Told {
			if t.Frame == n.Frame {
				k.Instead = t.Text
			}
		}
	}
	return k
}

var errToldFull = errors.New("It keeps " + strconv.Itoa(aiToldMost) + " things about you at most. Strike one out first.")

// tell keeps a sentence; one of the same frame ("I live in…") goes.
func (d *aiDoor) tell(text, from string) (toldThing, error) {
	text = toldSentence(text, aiToldLong)
	if text == "" {
		return toldThing{}, errors.New("Tell it something first.")
	}
	// (typed without a full stop on its page, it stands beside the others as a sentence)
	if r := []rune(text); unicode.IsLetter(r[len(r)-1]) || unicode.IsDigit(r[len(r)-1]) {
		text = string(unicode.ToUpper(r[0])) + string(r[1:]) + "."
	}
	aiKnowsMu.Lock()
	defer aiKnowsMu.Unlock()
	l := d.toldList()
	kn := l.load()
	if kn.has(text) {
		return toldThing{}, errors.New("It knows that already.")
	}
	t := toldThing{ID: kn.Next, Text: text, At: d.k.now().UnixMilli(), From: toldSentence(from, 40)}
	if n := toldIn(text); n != nil {
		t.Frame = n.Frame
	}
	if t.Frame != "" {
		rest := kn.Told[:0]
		for _, o := range kn.Told {
			if o.Frame != t.Frame {
				rest = append(rest, o)
			}
		}
		kn.Told = rest
	}
	if len(kn.Told) >= aiToldMost {
		return toldThing{}, errToldFull
	}
	kn.Told, kn.Next = append(kn.Told, t), kn.Next+1
	return t, l.save(kn)
}

func (d *aiDoor) knowsView() map[string]any {
	kn := d.toldList().load()
	told := make([]toldThing, 0, len(kn.Told))
	for i := len(kn.Told) - 1; i >= 0; i-- { // the newest first
		told = append(told, kn.Told[i])
	}
	return map[string]any{"on": d.k.Settings.Bool("ai.remember", true), "told": told, "room": aiToldMost - len(told), "long": aiToldLong}
}

func aiManner(t toldThing) bool {
	switch t.Frame {
	case "length", "words", "lists", "emojis", "tongue":
		return true
	}
	return false
}

// along: the lines that go with a question to the owner's own computer. All
// of them while they are few; of many, how to answer, the name, what shares a
// word with the question, and the newest.
func (d *aiDoor) along(text string) string {
	if !d.remembers() {
		return ""
	}
	kn := d.toldList().load()
	if len(kn.Told) == 0 {
		return ""
	}
	var how, who []string
	took := map[int]bool{}
	take := func(t toldThing) {
		if took[t.ID] || len(took) >= aiToldAlong {
			return
		}
		took[t.ID] = true
		if aiManner(t) {
			how = append(how, t.Text)
		} else {
			who = append(who, "- "+t.Text)
		}
	}
	for _, t := range kn.Told {
		if aiManner(t) || t.Frame == "name" {
			take(t)
		}
	}
	for _, t := range kn.about(text) {
		take(t)
	}
	for i := len(kn.Told) - 1; i >= 0; i-- {
		take(kn.Told[i])
	}
	out := ""
	if len(who) > 0 {
		out += "\nThe person told you this about themselves, in their own words. Use it only where the question needs it, and don't bring it up otherwise:\n" + strings.Join(who, "\n")
	}
	if len(how) > 0 {
		out += "\nHow the person wants every answer: " + strings.Join(how, " ")
	}
	return out
}

// ------------------------------------------------------------ said to it

var (
	knowsAsk    = regexp.MustCompile(`(?i)^(?:what do you (?:know|remember)(?: about me)?|what have i told you|what did i tell you|what you know about me|do you (?:know|remember) (?:anything|something) about me|o que (?:é que )?(?:tu )?sabes (?:sobre|de) mim|o que te (?:disse|contei))\W*$`)
	knowsForget = regexp.MustCompile(`(?i)^(?:please )?(?:forget|stop remembering|esquece)(?: that\b| que\b| about\b)?\s+(.{2,140}?)\W*$`)
	knowsAll    = regexp.MustCompile(`(?i)^(?:everything|all(?: of it)?|it all|all you know|what you know(?: about me)?|me|tudo)$`)
)

// ownWords is what the Kindle answers itself of its memory: "remember that…",
// "what do you know about me?", "forget that…". "" for any other message.
func (d *aiDoor) ownWords(text string) string {
	if d.k.kidsOn() {
		return ""
	}
	text = strings.TrimSpace(text)
	switch n := toldIn(text); {
	case n != nil && n.Asked:
		if !d.k.Settings.Bool("ai.remember", true) {
			return "Remembering is switched off in Local AI’s settings, so nothing was kept."
		}
		t, err := d.tell(n.Text, "You said it")
		if err != nil {
			return err.Error()
		}
		return "I’ll remember it: “" + t.Text + "” It is on the page “What it knows about you”, in Local AI’s settings, and can be struck out there."
	case knowsAsk.MatchString(text):
		kn := d.toldList().load()
		if len(kn.Told) == 0 {
			return "Nothing yet. Tell me with “Remember that…”, and I keep it on this Kindle."
		}
		out := "What you told me, and nothing else:"
		for i := len(kn.Told) - 1; i >= 0; i-- {
			out += "\n“" + kn.Told[i].Text + "”"
		}
		return out + "\nEach can be struck out in Local AI’s settings."
	}
	if m := knowsForget.FindStringSubmatch(text); m != nil {
		what := strings.TrimSpace(m[1])
		if knowsAll.MatchString(what) {
			return "To strike out everything at once: Local AI’s settings, “What it knows about you”, “Forget everything”."
		}
		aiKnowsMu.Lock()
		defer aiKnowsMu.Unlock()
		l := d.toldList()
		kn := l.load()
		hit := []toldThing{}
		want := petWordsOf(what)
		for _, t := range kn.Told {
			have, all := petWordsOf(t.Text), len(want) > 0
			for _, w := range want {
				all = all && petHas(have, w)
			}
			if all {
				hit = append(hit, t)
			}
		}
		switch len(hit) {
		case 0: // (nothing of the sort is known: then it may be talk, "forget about the cake")
			return ""
		case 1:
			kn.strike(hit[0].ID)
			if err := l.save(kn); err != nil {
				return "That couldn’t be struck out: " + err.Error()
			}
			return "Struck out: “" + hit[0].Text + "” I don’t know that any more."
		}
		out := "Several things are like that:"
		for _, t := range hit {
			out += "\n“" + t.Text + "”"
		}
		return out + "\nStrike out the one you mean in Local AI’s settings, “What it knows about you”."
	}
	return ""
}

func (d *aiDoor) knowsRoutes(mux *routeMux) {
	mux.HandleFunc("/api/ai/knows", func(w http.ResponseWriter, r *http.Request) {
		if d.k.kidsOn() {
			writeErr(w, 403, errors.New("That page is for the Kindle’s owner."))
			return
		}
		if r.Method == http.MethodGet {
			writeJSON(w, d.knowsView())
			return
		}
		if r.Method != http.MethodPost {
			writeErr(w, 405, errors.New("GET or POST"))
			return
		}
		var in struct {
			Tell, From, No string
			Strike         int
			All            bool
		}
		if err := readJSON(r, &in); err != nil {
			writeErr(w, 400, err)
			return
		}
		if in.Tell != "" {
			if _, err := d.tell(in.Tell, in.From); err != nil {
				writeErr(w, 409, err)
				return
			}
			writeJSON(w, d.knowsView())
			return
		}
		aiKnowsMu.Lock()
		l := d.toldList()
		kn := l.load()
		code, err := 0, error(nil)
		switch {
		case in.No != "":
			if m := toldMark(in.No); !petHas(kn.No, m) {
				kn.No = append(kn.No, m)
				kn.No = kn.No[max(0, len(kn.No)-100):]
			}
		case in.Strike > 0:
			if !kn.strike(in.Strike) {
				code, err = 404, errors.New("It knows no such thing.")
			}
		case in.All:
			kn = &toldKept{Next: kn.Next}
		default:
			code, err = 400, errors.New("It knows no such thing.")
		}
		if err == nil {
			if err = l.save(kn); err != nil {
				code = 500
			}
		}
		aiKnowsMu.Unlock()
		if err != nil {
			writeErr(w, code, err)
			return
		}
		writeJSON(w, d.knowsView())
	})
}
