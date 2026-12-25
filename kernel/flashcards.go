package main

// Flashcards: decks of question-and-answer cards, reviewed with the same
// spaced repetition as Highlights (schedule() in highlights.go: Again brings a
// card back tomorrow, Good in 4 days, then 10, then times its ease; Easy half
// as long again).
//
// kv cards:
//   decks      [{ id, name, cards: [{ id, front, back }], created, updated }]
//   state      { "deckID/cardID": hlCard }   the owner's progress
//   kidsState  the same for the Kids profile, so a child's reviews never move
//              the owner's (and the decks can't be changed while it is on:
//              kidsBlocked)
//
// A deck comes from the app (typed, or pasted as text), or from a CSV or TSV
// file sent through Receive: a card per line, the question then the answer
// (comma, semicolon or tab between them; a first line "front,back" or
// "question,answer" is skipped). New cards join at cards.newPerDay a day
// (default 10) across all decks.

import (
	"bytes"
	"encoding/csv"
	"encoding/json"
	"errors"
	"fmt"
	"hash/fnv"
	"io"
	"net/http"
	"sort"
	"strconv"
	"strings"
	"sync"
	"time"
	"unicode/utf8"
)

const (
	cardsMaxDeck  = 2000 // cards in one deck
	cardsMaxText  = 2000 // characters on one side of a card
	cardsMaxDecks = 200
	cardsMaxFile  = 2 << 20 // a CSV sent through Receive
)

type card struct {
	ID    string `json:"id"`
	Front string `json:"front"`
	Back  string `json:"back"`
}

type deck struct {
	ID      string `json:"id"`
	Name    string `json:"name"`
	Cards   []card `json:"cards"`
	Created int64  `json:"created"`
	Updated int64  `json:"updated,omitempty"`
}

type cardView struct {
	card
	Deck string         `json:"deck"`
	Name string         `json:"name"` // the deck's
	Due  string         `json:"due,omitempty"`
	Next map[string]int `json:"next"`
}

type Flashcards struct {
	k  *Kernel
	mu sync.Mutex
}

// ---- reading a deck from text

// cardID is a hash of the two sides: the same card sent again keeps its
// progress.
func cardID(front, back string) string {
	h := fnv.New64a()
	h.Write([]byte(front + "\x00" + back))
	return strconv.FormatUint(h.Sum64(), 36)
}

func cleanSide(s string) string {
	s = strings.TrimSpace(strings.ReplaceAll(s, "\r", ""))
	s = strings.ReplaceAll(s, "\\n", "\n") // "line\nline" written out
	for strings.Contains(s, "\n\n\n") {
		s = strings.ReplaceAll(s, "\n\n\n", "\n\n")
	}
	if utf8.RuneCountInString(s) > cardsMaxText {
		s = string([]rune(s)[:cardsMaxText])
	}
	return s
}

// ParseCards reads cards from CSV, TSV or "question;answer" lines. The
// delimiter is the first of tab, semicolon and comma that most lines have.
func ParseCards(data []byte) []card {
	data = bytes.TrimPrefix(data, []byte("\xef\xbb\xbf"))
	if !utf8.Valid(data) {
		// Excel's "CSV" is often Windows-1252: keep what reads, drop the rest
		data = bytes.ToValidUTF8(data, []byte("?"))
	}
	text := strings.ReplaceAll(string(data), "\r\n", "\n")
	lines := strings.Split(text, "\n")
	delim, best := ',', 0
	for _, d := range []rune{'\t', ';', ','} {
		n := 0
		for _, l := range lines {
			if strings.ContainsRune(l, d) {
				n++
			}
		}
		if n > best {
			delim, best = d, n
		}
	}
	r := csv.NewReader(strings.NewReader(text))
	r.Comma = delim
	r.FieldsPerRecord = -1
	r.LazyQuotes = true
	r.TrimLeadingSpace = true
	var out []card
	seen := map[string]bool{}
	first := true
	for len(out) < cardsMaxDeck {
		rec, err := r.Read()
		if err == io.EOF {
			break
		}
		if err != nil {
			continue
		}
		if len(rec) < 2 {
			first = false
			continue
		}
		f, b := cleanSide(rec[0]), cleanSide(rec[1])
		if first {
			first = false
			lf, lb := strings.ToLower(f), strings.ToLower(b)
			if (lf == "front" || lf == "question" || lf == "term" || lf == "word") &&
				(lb == "back" || lb == "answer" || lb == "definition" || lb == "meaning" || lb == "translation") {
				continue
			}
		}
		if f == "" || b == "" {
			continue
		}
		id := cardID(f, b)
		if seen[id] {
			continue
		}
		seen[id] = true
		out = append(out, card{ID: id, Front: f, Back: b})
	}
	return out
}

// deckName makes a deck's name from a file name: "spanish_verbs-2.csv" →
// "Spanish verbs 2".
func deckName(file string) string {
	if i := strings.LastIndex(file, "."); i >= 0 {
		file = file[:i]
	}
	file = strings.Join(strings.FieldsFunc(file, func(r rune) bool { return r == '_' || r == '-' || r == ' ' }), " ")
	if file == "" {
		return "Cards"
	}
	r, n := utf8.DecodeRuneInString(file)
	return strings.ToUpper(string(r)) + file[n:]
}

// ---- storage

func (f *Flashcards) decks() []deck {
	var d []deck
	_ = f.k.KV.GetInto("cards", "decks", &d)
	return d
}

func (f *Flashcards) stateKey() string {
	if f.k.kidsOn() {
		return "kidsState"
	}
	return "state"
}

func (f *Flashcards) state() map[string]hlCard {
	m := map[string]hlCard{}
	_ = f.k.KV.GetInto("cards", f.stateKey(), &m)
	if m == nil {
		m = map[string]hlCard{}
	}
	return m
}

func (f *Flashcards) put(key string, v any) error {
	raw, err := json.Marshal(v)
	if err != nil {
		return err
	}
	if err := f.k.KV.Put("cards", key, raw); err != nil {
		return err
	}
	f.k.Events.Publish("kv", map[string]any{"app": "cards", "key": key, "by": "kernel"})
	return nil
}

// AddDeck saves a new deck (first in the list) and returns it.
func (f *Flashcards) AddDeck(name string, cards []card) (deck, error) {
	if len(cards) == 0 {
		return deck{}, errors.New("No cards found. Put a question and its answer on each line, with a comma, a semicolon or a tab between them.")
	}
	f.mu.Lock()
	defer f.mu.Unlock()
	list := f.decks()
	if len(list) >= cardsMaxDecks {
		return deck{}, fmt.Errorf("%d decks at most", cardsMaxDecks)
	}
	name = strings.TrimSpace(name)
	if name == "" {
		name = "Cards"
	}
	now := time.Now()
	d := deck{ID: strconv.FormatInt(now.UnixNano(), 36), Name: name, Cards: cards, Created: now.UnixMilli()}
	list = append([]deck{d}, list...)
	return d, f.put("decks", list)
}

// AddCards appends cards to a deck, leaving out ones it already has; it
// returns how many were added.
func (f *Flashcards) AddCards(deckID string, cards []card) (int, error) {
	if len(cards) == 0 {
		return 0, errors.New("No cards found. Put a question and its answer on each line, with a comma, a semicolon or a tab between them.")
	}
	f.mu.Lock()
	defer f.mu.Unlock()
	list := f.decks()
	for i := range list {
		if list[i].ID != deckID {
			continue
		}
		have := map[string]bool{}
		for _, c := range list[i].Cards {
			have[strings.ToLower(c.Front+"\x00"+c.Back)] = true
		}
		n := 0
		for _, c := range cards {
			key := strings.ToLower(c.Front + "\x00" + c.Back)
			if have[key] || len(list[i].Cards) >= cardsMaxDeck {
				continue
			}
			have[key] = true
			list[i].Cards = append(list[i].Cards, c)
			n++
		}
		if n == 0 {
			return 0, errors.New("The deck already has these cards.")
		}
		list[i].Updated = time.Now().UnixMilli()
		return n, f.put("decks", list)
	}
	return 0, errors.New("no such deck")
}

// ---- review

func stateID(deckID, cardID string) string { return deckID + "/" + cardID }

func (f *Flashcards) newPerDay() int {
	n := int(f.k.Settings.Float("cards.newPerDay"))
	if n <= 0 {
		n = 10
	}
	if n > 100 {
		n = 100
	}
	return n
}

// Queue is what to review today: cards that are due (oldest first), then new
// ones in the decks' own order. deckID "" means every deck.
func (f *Flashcards) Queue(deckID string) map[string]any {
	f.mu.Lock()
	defer f.mu.Unlock()
	today := f.k.now().Format("2006-01-02")
	st := f.state()
	started, reviewed := 0, 0
	for _, c := range st {
		if c.First == today {
			started++
		}
		if c.Last == today {
			reviewed++
		}
	}
	var due, fresh []cardView
	for _, d := range f.decks() {
		if deckID != "" && d.ID != deckID {
			continue
		}
		for _, c := range d.Cards {
			s, ok := st[stateID(d.ID, c.ID)]
			v := cardView{card: c, Deck: d.ID, Name: d.Name, Due: s.Due}
			switch {
			case ok && s.Hidden:
			case ok && s.Due != "":
				if s.Due <= today {
					due = append(due, v)
				}
			default:
				fresh = append(fresh, v)
			}
		}
	}
	sort.SliceStable(due, func(i, j int) bool { return due[i].Due < due[j].Due })
	if len(due) > hlMaxReviews {
		due = due[:hlMaxReviews]
	}
	n := f.newPerDay() - started
	if n < 0 {
		n = 0
	}
	if n > len(fresh) {
		n = len(fresh)
	}
	fresh = fresh[:n]
	list := []cardView{}
	for _, v := range append(due, fresh...) {
		v.Next = map[string]int{}
		for _, g := range []string{"again", "good", "easy"} {
			if nx, err := schedule(st[stateID(v.Deck, v.ID)], g, today); err == nil {
				v.Next[g] = nx.Ivl
			}
		}
		list = append(list, v)
	}
	return map[string]any{"cards": list, "due": len(due), "fresh": len(fresh), "reviewed": reviewed}
}

// Summary counts, per deck: due today, new waiting, learned (seen at least
// once), all. New cards are counted as they would join today.
func (f *Flashcards) Summary() map[string]any {
	f.mu.Lock()
	defer f.mu.Unlock()
	today := f.k.now().Format("2006-01-02")
	st := f.state()
	started := 0
	for _, c := range st {
		if c.First == today {
			started++
		}
	}
	left := f.newPerDay() - started
	if left < 0 {
		left = 0
	}
	type sum struct {
		Due     int `json:"due"`
		Fresh   int `json:"fresh"`
		Learned int `json:"learned"`
		Total   int `json:"total"`
	}
	per := map[string]sum{}
	all := sum{}
	for _, d := range f.decks() {
		s := sum{Total: len(d.Cards)}
		for _, c := range d.Cards {
			cs, ok := st[stateID(d.ID, c.ID)]
			switch {
			case ok && cs.Hidden:
			case ok && cs.Due != "":
				s.Learned++
				if cs.Due <= today {
					s.Due++
				}
			default:
				s.Fresh++
			}
		}
		// each deck shows the new cards it could add today; the total
		// can't be more than today's allowance
		if s.Fresh > left {
			s.Fresh = left
		}
		all.Due += s.Due
		all.Fresh += s.Fresh
		all.Learned += s.Learned
		all.Total += s.Total
		per[d.ID] = s
	}
	if all.Fresh > left {
		all.Fresh = left
	}
	return map[string]any{"decks": per, "due": all.Due, "fresh": all.Fresh, "learned": all.Learned, "total": all.Total, "newPerDay": f.newPerDay()}
}

func (f *Flashcards) known(deckID, cardID string) bool {
	for _, d := range f.decks() {
		if d.ID == deckID {
			for _, c := range d.Cards {
				if c.ID == cardID {
					return true
				}
			}
		}
	}
	return false
}

func (f *Flashcards) Grade(deckID, cardID, grade string) (hlCard, error) {
	f.mu.Lock()
	defer f.mu.Unlock()
	if !f.known(deckID, cardID) {
		return hlCard{}, errors.New("no such card")
	}
	st := f.state()
	id := stateID(deckID, cardID)
	c, err := schedule(st[id], grade, f.k.now().Format("2006-01-02"))
	if err != nil {
		return c, err
	}
	st[id] = c
	return c, f.put(f.stateKey(), st)
}

// Forget drops the progress of cards that are gone (a card deleted, a deck
// deleted for good). A card that is edited keeps its id and its progress.
func (f *Flashcards) Forget() error {
	f.mu.Lock()
	defer f.mu.Unlock()
	live := map[string]bool{}
	for _, d := range f.decks() {
		for _, c := range d.Cards {
			live[stateID(d.ID, c.ID)] = true
		}
	}
	// a deck in Recently deleted keeps its progress, to come back with it
	var bin []struct {
		App  string          `json:"app"`
		Item json.RawMessage `json:"item"`
	}
	_ = f.k.KV.GetInto("bin", "items", &bin)
	for _, b := range bin {
		if b.App != "cards" {
			continue
		}
		var d deck
		if json.Unmarshal(b.Item, &d) == nil {
			for _, c := range d.Cards {
				live[stateID(d.ID, c.ID)] = true
			}
		}
	}
	for _, key := range []string{"state", "kidsState"} {
		m := map[string]hlCard{}
		_ = f.k.KV.GetInto("cards", key, &m)
		gone := 0
		for id := range m {
			if !live[id] {
				delete(m, id)
				gone++
			}
		}
		if gone > 0 {
			if err := f.put(key, m); err != nil {
				return err
			}
		}
	}
	return nil
}

func (k *Kernel) cardRoutes(mux *routeMux) {
	mux.HandleFunc("/api/cards", func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodGet {
			writeErr(w, 405, errors.New("GET only"))
			return
		}
		writeJSON(w, k.Cards.Summary())
	})
	mux.HandleFunc("/api/cards/review", func(w http.ResponseWriter, r *http.Request) {
		switch r.Method {
		case http.MethodGet:
			writeJSON(w, k.Cards.Queue(r.URL.Query().Get("deck")))
		case http.MethodPost:
			var in struct{ Deck, ID, Grade string }
			if err := readJSON(r, &in); err != nil {
				writeErr(w, 400, err)
				return
			}
			c, err := k.Cards.Grade(in.Deck, in.ID, in.Grade)
			if err != nil {
				writeErr(w, 400, err)
				return
			}
			if !k.kidsOn() {
				k.HabitsAuto() // a Flashcards habit ticks itself
			}
			writeJSON(w, c)
		default:
			writeErr(w, 405, errors.New("GET or POST"))
		}
	})
	// a deck from pasted text: {name, text}; or {deck, text} adds the cards
	// to a deck
	mux.HandleFunc("/api/cards/import", func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodPost {
			writeErr(w, 405, errors.New("POST only"))
			return
		}
		var in struct{ Name, Text, Deck string }
		if err := readJSON(r, &in); err != nil {
			writeErr(w, 400, err)
			return
		}
		if in.Deck != "" {
			n, err := k.Cards.AddCards(in.Deck, ParseCards([]byte(in.Text)))
			if err != nil {
				writeErr(w, 400, err)
				return
			}
			writeJSON(w, map[string]any{"id": in.Deck, "added": n})
			return
		}
		d, err := k.Cards.AddDeck(in.Name, ParseCards([]byte(in.Text)))
		if err != nil {
			writeErr(w, 400, err)
			return
		}
		writeJSON(w, map[string]any{"id": d.ID, "name": d.Name, "cards": len(d.Cards)})
	})
	// the progress of cards that are gone is let go (after an edit or a delete)
	mux.HandleFunc("/api/cards/tidy", func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodPost {
			writeErr(w, 405, errors.New("POST only"))
			return
		}
		if err := k.Cards.Forget(); err != nil {
			writeErr(w, 500, err)
			return
		}
		writeJSON(w, map[string]bool{"ok": true})
	})
}

func cardsWord(n int) string {
	if n == 1 {
		return "1 card"
	}
	return strconv.Itoa(n) + " cards"
}
