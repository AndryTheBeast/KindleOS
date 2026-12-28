package main

// "What I know about you": everything the pet holds about its owner, as one
// page of plain sentences, each with where it has it from, and each can be
// struck out.
//
// It knows three kinds of thing. What the Kindle's settings say (a name, the
// quiet hours it takes its bedtime from, the place whose sky stands over its
// garden); what it noticed by counting (when its owner reads and looks in,
// the book in hand, the words looked up, the game played most); and what its
// owner told it in so many words ("My sister is called Ana"). Nothing else
// about the owner is kept anywhere in the pet, nothing of it is ever part of
// a question to a computer or a cloud, and it stays on the Kindle.
//
// Struck out means: a thing told or a birthday is forgotten for good; a
// thing noticed is thrown away and not noticed again; a thing from Settings
// is no longer used (the pet says "you", goes to bed at its own hour, and
// its garden has the season's sky). "Let it know again" takes a stroke back.
//
//	GET  /api/pet/knows[?q=<words>]  → {name, facts: [{id, text, from}], struck: [{id, name}], told: [{id, text}], room}
//	                                    with q: {matches: [text]} of what it was told that shares a word with the question
//	POST /api/pet/knows {strike: <id>} | {back: <id>} | {tell: <a sentence>}
//
// The page is the owner's: a Kids profile gets 403.

import (
	"encoding/json"
	"errors"
	"net/http"
	"strconv"
	"strings"
	"time"
	"unicode"
	"unicode/utf8"
)

const (
	petToldMost   = 40  // sentences it can be told
	petToldLong   = 140 // letters of one
	petNoticeRead = 60  // minutes read together before it says when its owner reads
	petNoticeLook = 10  // looks before it says when its owner looks in
	petNoticeGame = 3   // rounds of one game before it calls it the favourite
)

// petKnowKinds: what can be struck out and known again, and what the page
// calls it once it is struck out.
var petKnowKinds = []struct{ ID, Name string }{
	{"name", "Your name"}, {"bedtime", "Your quiet hours"}, {"sky", "The weather where you are"}, {"book", "The book in hand"},
	{"words", "The words you look up"}, {"reads", "When you read"}, {"looks", "When you look in"}, {"game", "The game we play most"},
}

var petTipWords = map[string]string{"alarm": "an alarm for the morning", "overdue": "tasks that are overdue", "habit": "habits", "book": "a book to go on with", "journal": "the journal", "backup": "backups"}

type petTold struct {
	ID   int    `json:"id"`
	Text string `json:"text"`
	At   int64  `json:"at"`
}

type petKnown struct {
	Told []petTold `json:"told,omitempty"`
	Next int       `json:"next,omitempty"`
}

// struck says whether the owner struck that kind of thing out. (As the state
// last loaded has it: every path that asks has loaded it.)
func (p *petKeeper) struck(kind string) bool { return p.strk[kind] }

// petPart is the part of the day an hour belongs to: 0 morning, 1 afternoon,
// 2 evening, 3 night.
func petPart(t time.Time) int {
	switch h := t.Hour(); {
	case h >= 5 && h < 12:
		return 0
	case h >= 12 && h < 18:
		return 1
	case h >= 18 && h < 23:
		return 2
	}
	return 3
}

var petPartWords = [4]string{"in the morning", "in the afternoon", "in the evening", "at night"}

// noticed counts when its owner looks in and reads (called by save, beside
// the diary's note).
func (p *petKeeper) noticed(s *petState, was *petWas, t time.Time) {
	if s == nil || was == nil || s.Hatched == 0 {
		return
	}
	add := func(l *[]int, n int) {
		for len(*l) < 4 {
			*l = append(*l, 0)
		}
		if (*l)[petPart(t)] += n; (*l)[petPart(t)] > 1000000 {
			for i := range *l {
				(*l)[i] /= 2
			}
		}
	}
	if s.Seen != was.seen && s.Seen != 0 && !petHas(s.Struck, "looks") {
		add(&s.LooksAt, 1)
	}
	if r := s.Read; r != nil && r.Minutes > was.minutes && !petHas(s.Struck, "reads") {
		add(&s.ReadsAt, r.Minutes-was.minutes)
	}
}

// petMostly is the part of the day that has more than half of what was
// counted, once enough was: -1 when there is none.
func petMostly(l []int, least int) int {
	sum, top := 0, -1
	for i, v := range l {
		if i > 3 {
			break
		}
		sum += v
		if top < 0 || v > l[top] {
			top = i
		}
	}
	if top < 0 || sum < least || 2*l[top] <= sum {
		return -1
	}
	return top
}

func (p *petKeeper) known() *petKnown {
	kn := &petKnown{}
	_ = p.k.KV.GetInto("pet", "knows", kn)
	told := kn.Told[:0]
	for _, t := range kn.Told { // (a restored backup or another hand: a sentence is one line, and not endless)
		t.Text = petSentence(t.Text)
		if t.Text == "" || t.ID <= 0 {
			continue
		}
		if t.ID >= kn.Next {
			kn.Next = t.ID + 1
		}
		told = append(told, t)
	}
	if len(told) > petToldMost {
		told = told[len(told)-petToldMost:]
	}
	kn.Told = told
	if kn.Next < 1 {
		kn.Next = 1
	}
	return kn
}

// petSentence is something told, as it is kept: one line, no longer than
// petToldLong.
func petSentence(s string) string {
	s = strings.Join(strings.FieldsFunc(s, func(r rune) bool { return unicode.IsSpace(r) || unicode.IsControl(r) }), " ")
	if utf8.RuneCountInString(s) > petToldLong {
		s = strings.TrimSpace(string([]rune(s)[:petToldLong]))
	}
	return s
}

type petFact struct {
	ID   string `json:"id"`
	Text string `json:"text"`
	From string `json:"from"`
}

// factsOf is the page's list: what it knows now, in an order that stays.
func (p *petKeeper) factsOf(s *petState, t time.Time) []petFact {
	out := []petFact{}
	add := func(id, text, from string) {
		if !petHas(s.Struck, id) {
			out = append(out, petFact{id, text, from})
		}
	}
	if o := p.owner(); o != "" {
		add("name", "Your name is "+o+".", "From Settings")
	}
	if m, d, ok := petYours(s.Yours); ok {
		out = append(out, petFact{"birthday", "Your birthday is on " + strconv.Itoa(d) + " " + time.Month(m).String() + ".", "You told me"})
	}
	if from, _, ok := p.k.Notify.quietSpan(); ok {
		add("bedtime", "Your Kindle goes quiet at "+p.clockWord(from)+". That is my bedtime too.", "From your quiet hours")
	}
	if p.k.Weather != nil && !p.k.Sim || p.pinned != nil {
		place := ""
		if p.k.Weather != nil {
			if f := p.k.Weather.Cached(); f != nil {
				place = strings.TrimSpace(f.Place)
			}
		}
		switch {
		case place != "":
			add("sky", "The sky over my garden is the one over "+place+".", "From Weather")
		case p.pinned != nil:
			add("sky", "The sky over my garden is the one where you are.", "From Weather")
		}
	}
	if r := s.Read; r != nil {
		if r.Book != nil && r.Book.Title != "" {
			add("book", "We are reading "+petQuoted(petShort(r.Book.Title, petDiaryTitle))+" together, "+strconv.Itoa(int(r.Book.Percent+0.5))+"% of the way.", "From your reader")
		}
		if n := len(r.Words); n > 0 {
			known := 0
			for _, w := range r.Words {
				if w.Right >= petWordKnown {
					known++
				}
			}
			text := "I keep " + petCount(n, "word", "words") + " you looked up."
			if known > 0 {
				text = "I keep " + petCount(n, "word", "words") + " you looked up; " + strconv.Itoa(known) + " of them you know for good."
			}
			add("words", text, "From your books")
		}
	}
	if i := petMostly(s.ReadsAt, petNoticeRead); i >= 0 {
		add("reads", "You read mostly "+petPartWords[i]+".", "I noticed")
	}
	if i := petMostly(s.LooksAt, petNoticeLook); i >= 0 {
		add("looks", "Most often you look in on me "+petPartWords[i]+".", "I noticed")
	}
	top, most := "", 0
	for _, m := range petMatches {
		if g := s.Games[m.ID]; g != nil && g.Played > most {
			top, most = m.ID, g.Played
		}
	}
	if most >= petNoticeGame {
		add("game", "We play "+petDiaryGame(top)+" more than anything else.", "I noticed")
	}
	if p.k.Settings != nil {
		for _, kind := range petTipKinds {
			if !p.k.Settings.Bool("pet.suggestKinds."+kind, true) {
				out = append(out, petFact{"tip:" + kind, "You do not want me to bring up " + petTipWords[kind] + ".", "You told me"})
			}
		}
	}
	return out
}

// clockWord is a minute of the day as the owner's clock says it.
func (p *petKeeper) clockWord(minute int) string {
	c := time.Date(2000, 1, 1, minute/60%24, minute%60, 0, 0, time.UTC)
	if p.k != nil && p.k.Settings != nil && !p.k.Settings.Bool("clock24h", true) {
		return strings.ToLower(c.Format("3:04 PM"))
	}
	return c.Format("15:04")
}

func (p *petKeeper) knowsView() (map[string]any, error) {
	p.mu.Lock()
	defer p.mu.Unlock()
	return p.knowsOf()
}

func (p *petKeeper) knowsOf() (map[string]any, error) {
	s, t := p.load(), p.now()
	if s == nil || s.Hatched == 0 {
		return nil, petErr(409, "There is no companion yet.")
	}
	kn := p.known()
	type gone struct {
		ID   string `json:"id"`
		Name string `json:"name"`
	}
	struck := []gone{}
	for _, k := range petKnowKinds {
		if petHas(s.Struck, k.ID) {
			struck = append(struck, gone{k.ID, k.Name})
		}
	}
	told := kn.Told
	if told == nil {
		told = []petTold{}
	}
	return map[string]any{"name": s.Name, "facts": p.factsOf(s, t), "struck": struck, "told": told, "room": petToldMost - len(told), "long": petToldLong}, nil
}

type petKnowsIn struct {
	Strike string `json:"strike"`
	Back   string `json:"back"`
	Tell   string `json:"tell"`
}

func (p *petKeeper) knowsDo(in petKnowsIn) (map[string]any, error) {
	p.mu.Lock()
	defer p.mu.Unlock()
	s := p.load()
	if s == nil || s.Hatched == 0 {
		return nil, petErr(409, "There is no companion yet.")
	}
	kind := func(id string) bool {
		for _, k := range petKnowKinds {
			if k.ID == id {
				return true
			}
		}
		return false
	}
	switch {
	case in.Tell != "":
		text := petSentence(in.Tell)
		if text == "" {
			return nil, petErr(400, "Tell it something first.")
		}
		kn := p.known()
		for _, t := range kn.Told {
			if strings.EqualFold(t.Text, text) {
				return nil, petErr(409, s.Name+" knows that already.")
			}
		}
		if len(kn.Told) >= petToldMost {
			return nil, petErr(409, s.Name+" can keep "+strconv.Itoa(petToldMost)+" things you tell it. Strike one out first.")
		}
		kn.Told = append(kn.Told, petTold{ID: kn.Next, Text: text, At: p.now().UnixMilli()})
		kn.Next++
		b, _ := json.Marshal(kn)
		if err := p.k.KV.Put("pet", "knows", b); err != nil {
			return nil, err
		}
	case strings.HasPrefix(in.Strike, "told:"):
		id, _ := strconv.Atoi(strings.TrimPrefix(in.Strike, "told:"))
		kn, at := p.known(), -1
		for i, t := range kn.Told {
			if t.ID == id {
				at = i
			}
		}
		if at < 0 {
			return nil, petErr(404, "It knows no such thing.")
		}
		kn.Told = append(kn.Told[:at], kn.Told[at+1:]...)
		b, _ := json.Marshal(kn)
		if err := p.k.KV.Put("pet", "knows", b); err != nil {
			return nil, err
		}
	case strings.HasPrefix(in.Strike, "tip:"):
		k := strings.TrimPrefix(in.Strike, "tip:")
		if !petHas(petTipKinds, k) {
			return nil, petErr(404, "It knows no such thing.")
		}
		if err := p.k.Settings.Merge(map[string]any{"pet": map[string]any{"suggestKinds": map[string]any{k: true}}}); err != nil {
			return nil, err
		}
		p.k.Events.Publish("settings", p.k.Settings.All())
	case in.Strike == "birthday":
		if s.Yours == "" {
			return nil, petErr(404, "It knows no such thing.")
		}
		s.Yours = ""
		if err := p.save(s); err != nil {
			return nil, err
		}
	case kind(in.Strike):
		if !petHas(s.Struck, in.Strike) {
			s.Struck = append(s.Struck, in.Strike)
		}
		switch in.Strike { // what it noticed is thrown away
		case "reads":
			s.ReadsAt = nil
		case "looks":
			s.LooksAt = nil
		case "book":
			if s.Read != nil {
				s.Read.Book = nil
			}
		case "words":
			if s.Read != nil {
				s.Read.Words = nil
			}
		}
		if err := p.save(s); err != nil {
			return nil, err
		}
	case kind(in.Back):
		l := s.Struck[:0]
		for _, k := range s.Struck {
			if k != in.Back {
				l = append(l, k)
			}
		}
		s.Struck = l
		if err := p.save(s); err != nil {
			return nil, err
		}
	default:
		return nil, petErr(400, "It knows no such thing.")
	}
	out, err := p.knowsOf()
	if err == nil {
		p.k.Events.Publish("pet", map[string]any{"knows": true})
	}
	return out, err
}

// petWordsOf are the words of a sentence that say something: lower case,
// three letters or more, none of the small ones.
func petWordsOf(s string) []string {
	var out []string
	for _, w := range strings.FieldsFunc(strings.ToLower(s), func(r rune) bool { return !unicode.IsLetter(r) && !unicode.IsDigit(r) }) {
		if utf8.RuneCountInString(w) >= 3 && !petSmallWords[w] {
			out = append(out, w)
		}
	}
	return out
}

var petSmallWords = map[string]bool{"the": true, "and": true, "you": true, "your": true, "what": true, "who": true, "when": true, "where": true, "how": true, "does": true,
	"did": true, "was": true, "were": true, "are": true, "about": true, "know": true, "tell": true, "that": true, "this": true, "with": true, "for": true, "from": true,
	"has": true, "have": true, "had": true, "called": true, "name": true, "named": true, "mine": true, "its": true, "can": true, "say": true, "said": true, "told": true,
	"more": true, "than": true, "not": true, "but": true, "there": true, "they": true, "them": true, "then": true, "will": true, "would": true, "could": true, "should": true,
	"why": true, "which": true, "his": true, "her": true, "him": true, "she": true, "our": true, "very": true, "just": true, "also": true, "only": true, "too": true,
	"any": true, "all": true, "some": true, "much": true, "many": true, "every": true, "thing": true, "things": true, "something": true, "anything": true}

// petOwnVerbs say something in a question about its owner ("what do I
// like") and nothing in any other ("what is the weather like").
var petOwnVerbs = map[string]bool{"like": true, "likes": true, "love": true, "loves": true, "hate": true, "hates": true, "prefer": true, "live": true, "lives": true,
	"work": true, "works": true, "want": true, "wants": true, "need": true, "needs": true}

// petAboutMe: the question speaks of its asker.
func petAboutMe(q string) bool {
	for _, w := range strings.FieldsFunc(strings.ToLower(q), func(r rune) bool { return !unicode.IsLetter(r) }) {
		if w == "i" || w == "me" || w == "my" || w == "mine" || w == "myself" {
			return true
		}
	}
	return false
}

// knowsAbout answers a question from what it was told: the sentences that
// share a word that says something with it.
func (p *petKeeper) knowsAbout(q string) []string {
	p.mu.Lock()
	defer p.mu.Unlock()
	out := []string{}
	if s := p.load(); s == nil || s.Hatched == 0 {
		return out
	}
	want := petWordsOf(q)
	if !petAboutMe(q) {
		kept := want[:0]
		for _, w := range want {
			if !petOwnVerbs[w] {
				kept = append(kept, w)
			}
		}
		want = kept
	}
	if len(want) == 0 {
		return out
	}
	for _, t := range p.known().Told {
		have := petWordsOf(t.Text)
		for _, w := range want {
			if petHas(have, w) {
				out = append(out, t.Text)
				break
			}
		}
	}
	return out
}

func (p *petKeeper) toldN() int {
	p.mu.Lock()
	defer p.mu.Unlock()
	return len(p.known().Told)
}

func petFail(w http.ResponseWriter, err error) {
	var pe *petError
	if errors.As(err, &pe) {
		writeErr(w, pe.code, err)
		return
	}
	writeErr(w, 500, err)
}

func (p *petKeeper) knowsRoutes(mux *routeMux) {
	mux.HandleFunc("/api/pet/knows", func(w http.ResponseWriter, r *http.Request) {
		if p.k.Settings != nil && p.k.kidsOn() {
			petFail(w, petErr(403, petOwnersOnly))
			return
		}
		switch r.Method {
		case http.MethodGet:
			if q := r.URL.Query().Get("q"); q != "" {
				// (told: how many sentences it keeps at all, so that a page with none needn't ask again)
				writeJSON(w, map[string]any{"matches": p.knowsAbout(q), "told": p.toldN()})
				return
			}
			out, err := p.knowsView()
			if err != nil {
				petFail(w, err)
				return
			}
			writeJSON(w, out)
		case http.MethodPost:
			var in petKnowsIn
			if err := readJSON(r, &in); err != nil {
				writeErr(w, 400, err)
				return
			}
			out, err := p.knowsDo(in)
			if err != nil {
				petFail(w, err)
				return
			}
			writeJSON(w, out)
		default:
			writeErr(w, 405, errors.New("GET or POST"))
		}
	})
}
