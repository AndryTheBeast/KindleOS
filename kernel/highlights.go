package main

// Highlights review: the highlights and notes you made in the Kindle reader,
// read from documents/My Clippings.txt, brought back a few at a time with
// spaced repetition, and one a day on the lockscreen.
//
// My Clippings.txt is append-only: every highlight, note and bookmark is an
// entry ending in a line of ten "=". Extending or changing a highlight adds a
// new entry and leaves the old one, so entries of the same book whose
// locations overlap are merged and the newest wins. A note is attached to the
// highlight it was made on (same book, its location inside the highlight's).
// Bookmarks are skipped.
//
// Beside them stand the highlights made in KindleOS's own reader (kv
// library/highs, ui/js/apps/reader.js), which also know their place in the
// book: the app opens it there.
//
// Review state lives in kv highlights/cards ({ id: card }); the id is a hash
// of the book and the text, so it survives the file growing. Grades are
// Again (tomorrow), Good (4 days, 10 days, then times the ease) and Easy
// (half as long again). New highlights join at highlights.newPerDay a day.
//
// The simulator reads the same file under devroot/us when there is one, and
// otherwise built-in sample clippings in the real format (all public domain).

import (
	"encoding/json"
	"errors"
	"fmt"
	"hash/fnv"
	"math"
	"net/http"
	"os"
	"path/filepath"
	"regexp"
	"sort"
	"strconv"
	"strings"
	"sync"
	"time"
	"unicode/utf8"
)

const (
	clippingsFile  = "My Clippings.txt"
	hlMaxReviews   = 50  // due cards shown in one day at most
	hlMaxInterval  = 365 // days
	hlDailyMaxRune = 150 // the lockscreen's pick prefers highlights this short
)

// Clip is one highlight (or a note made on its own).
type Clip struct {
	ID     string `json:"id"`
	Book   string `json:"book"`
	Author string `json:"author,omitempty"`
	Text   string `json:"text"`
	Note   string `json:"note,omitempty"` // your note on this highlight
	Kind   string `json:"kind"`           // highlight | note
	Loc    string `json:"loc,omitempty"`  // "Location 180" or "Page 12"
	Added  int64  `json:"added,omitempty"`
	// made in KindleOS's reader: the book's file, and where in it
	Path string  `json:"path,omitempty"`
	At   *hlSpot `json:"at,omitempty"`

	start int // location range, 0 when the entry only has a page
	end   int
}

// hlSpot is a passage's place in a book: part p, n letters from letter u on.
type hlSpot struct {
	P    int    `json:"p"`
	U    int    `json:"u"`
	N    int    `json:"n"`
	Text string `json:"text"`
}

type hlCard struct {
	Due    string  `json:"due,omitempty"` // YYYY-MM-DD; empty: never reviewed
	Ivl    int     `json:"ivl,omitempty"` // days
	Ease   float64 `json:"ease,omitempty"`
	Reps   int     `json:"reps,omitempty"` // Good/Easy in a row
	Lapses int     `json:"lapses,omitempty"`
	First  string  `json:"first,omitempty"` // first reviewed
	Last   string  `json:"last,omitempty"`  // last reviewed
	Hidden bool    `json:"hidden,omitempty"`
}

// clipView is a clip with its review state, as the shell sees it.
type clipView struct {
	Clip
	Due    string `json:"due,omitempty"`
	Reps   int    `json:"reps,omitempty"`
	Hidden bool   `json:"hidden,omitempty"`
	// in the review queue: the days each grade would give (again, good, easy)
	Next map[string]int `json:"next,omitempty"`
}

type hlBook struct {
	Book   string `json:"book"`
	Author string `json:"author,omitempty"`
	Count  int    `json:"count"`
	Last   int64  `json:"last,omitempty"` // newest highlight
}

type hlSummary struct {
	Total    int       `json:"total"`
	Hidden   int       `json:"hidden"`
	Books    []hlBook  `json:"books"` // most recently highlighted first
	Due      int       `json:"due"`   // to review today
	Fresh    int       `json:"fresh"` // new ones that join today
	Reviewed int       `json:"reviewed"`
	Daily    *clipView `json:"daily,omitempty"`
	Found    bool      `json:"found"`  // the file exists
	Sample   bool      `json:"sample"` // simulator sample clippings
	Updated  int64     `json:"updated,omitempty"`
}

type Highlights struct {
	k      *Kernel
	mu     sync.Mutex
	mod    time.Time
	size   int64
	clips  []Clip
	found  bool
	sample bool
}

func NewHighlights(k *Kernel) *Highlights { return &Highlights{k: k} }

// ---- parsing

var (
	clipLocRe  = regexp.MustCompile(`(?i)(?:location|loc\.|position|posición|posizione|emplacement|positie)\s*(\d+)(?:\s*-\s*(\d+))?`)
	clipPageRe = regexp.MustCompile(`(?i)(?:page|seite|página|pagina)\s*(\d+)`)
	clipAddRe  = regexp.MustCompile(`(?i)added on\s+(.+)$`)
)

var clipDateLayouts = []string{
	"Monday, 2 January 2006 15:04:05",
	"Monday, January 2, 2006 3:04:05 PM",
	"Monday, January 2, 2006, 3:04:05 PM",
	"Monday, January 2, 2006 15:04:05",
	"Monday, 2 January 06 15:04:05",
}

// clipKind tells a highlight, a note and a bookmark apart, in the languages
// the Kindle writes the file in.
func clipKind(meta string) string {
	m := strings.ToLower(meta)
	for _, w := range []string{"bookmark", "lesezeichen", "marcador", "signet", "segnalibro", "bladwijzer"} {
		if strings.Contains(m, w) {
			return "bookmark"
		}
	}
	for _, w := range []string{"note", "notiz", "nota", "notitie"} {
		if strings.Contains(m, w) {
			return "note"
		}
	}
	return "highlight"
}

// splitTitle turns "Meditations (Marcus Aurelius)" into its title and
// author, and "Austen, Jane" into "Jane Austen".
func splitTitle(line string) (string, string) {
	line = strings.TrimSpace(strings.TrimPrefix(line, "\ufeff"))
	if !strings.HasSuffix(line, ")") {
		return line, ""
	}
	depth := 0
	for i := len(line) - 1; i >= 0; i-- {
		switch line[i] {
		case ')':
			depth++
		case '(':
			depth--
			if depth == 0 {
				title := strings.TrimSpace(line[:i])
				author := strings.TrimSpace(line[i+1 : len(line)-1])
				if title == "" {
					return line, ""
				}
				if p := strings.Split(author, ","); len(p) == 2 && !strings.Contains(author, ";") {
					author = strings.TrimSpace(p[1]) + " " + strings.TrimSpace(p[0])
				}
				return title, author
			}
		}
	}
	return line, ""
}

// clipRange reads "Location 180-182" (or the old "Loc. 1180-82").
func clipRange(meta string) (int, int) {
	m := clipLocRe.FindStringSubmatch(meta)
	if m == nil {
		return 0, 0
	}
	a, _ := strconv.Atoi(m[1])
	b := a
	if m[2] != "" {
		b, _ = strconv.Atoi(m[2])
		if b < a && len(m[2]) < len(m[1]) { // "1180-82" means 1180-1182
			b, _ = strconv.Atoi(m[1][:len(m[1])-len(m[2])] + m[2])
		}
		if b < a {
			b = a
		}
	}
	return a, b
}

func clipAdded(meta string, loc *time.Location) int64 {
	m := clipAddRe.FindStringSubmatch(strings.TrimSpace(meta))
	if m == nil {
		return 0
	}
	s := strings.TrimSpace(m[1])
	for _, l := range clipDateLayouts {
		if t, err := time.ParseInLocation(l, s, loc); err == nil {
			return t.UnixMilli()
		}
	}
	return 0
}

func clipID(book, text string) string {
	h := fnv.New64a()
	h.Write([]byte(book))
	h.Write([]byte{0})
	h.Write([]byte(strings.Join(strings.Fields(text), " ")))
	return fmt.Sprintf("%016x", h.Sum64())
}

// parseClippings reads My Clippings.txt: duplicates merged, notes attached.
func parseClippings(data []byte, loc *time.Location) []Clip {
	s := strings.ReplaceAll(string(data), "\r\n", "\n")
	s = strings.TrimPrefix(s, "\ufeff")
	var out []Clip
	index := map[string]int{} // id → position in out
	for _, entry := range strings.Split(s, "==========") {
		lines := strings.Split(strings.Trim(entry, "\n"), "\n")
		if len(lines) < 2 {
			continue
		}
		book, author := splitTitle(lines[0])
		meta := strings.TrimSpace(lines[1])
		text := strings.TrimSpace(strings.Join(lines[2:], "\n"))
		kind := clipKind(meta)
		if kind == "bookmark" || text == "" || book == "" {
			continue
		}
		c := Clip{Book: book, Author: author, Text: text, Kind: kind, Added: clipAdded(meta, loc)}
		c.start, c.end = clipRange(meta)
		if c.start > 0 {
			c.Loc = "Location " + strconv.Itoa(c.start)
		} else if m := clipPageRe.FindStringSubmatch(meta); m != nil {
			c.Loc = "Page " + m[1]
		}

		if kind == "note" {
			// on the newest highlight of the book that contains its location
			attached := false
			if c.start > 0 {
				for i := len(out) - 1; i >= 0; i-- {
					h := &out[i]
					if h.Kind == "highlight" && h.Book == book && h.start > 0 && c.start >= h.start && c.start <= h.end {
						h.Note = text
						attached = true
						break
					}
				}
			}
			if attached {
				continue
			}
		}

		// an edited highlight replaces the one it overlaps
		replaced := false
		if kind == "highlight" {
			for i := len(out) - 1; i >= 0; i-- {
				h := &out[i]
				if h.Kind != "highlight" || h.Book != book {
					continue
				}
				overlap := c.start > 0 && h.start > 0 && c.start <= h.end && h.start <= c.end
				contains := (c.start == 0 || h.start == 0) && (strings.Contains(c.Text, h.Text) || strings.Contains(h.Text, c.Text))
				if overlap || contains {
					if c.start == 0 && h.start == 0 && len(h.Text) > len(c.Text) {
						replaced = true // keep the longer one
						break
					}
					delete(index, h.ID)
					c.Note = h.Note
					c.ID = clipID(book, c.Text)
					*h = c
					index[c.ID] = i
					replaced = true
					break
				}
			}
		}
		if replaced {
			continue
		}
		c.ID = clipID(book, c.Text)
		if _, dup := index[c.ID]; dup {
			continue
		}
		index[c.ID] = len(out)
		out = append(out, c)
	}
	return out
}

// ---- scheduling

func addDays(today string, n int) string {
	t, err := time.Parse("2006-01-02", today)
	if err != nil {
		return today
	}
	return t.AddDate(0, 0, n).Format("2006-01-02")
}

// schedule applies a grade (again | good | easy) given on day today.
func schedule(c hlCard, grade, today string) (hlCard, error) {
	if c.Ease == 0 {
		c.Ease = 2.5
	}
	good := func() int {
		switch c.Reps {
		case 0:
			return 4
		case 1:
			return 10
		}
		return int(math.Round(float64(c.Ivl) * c.Ease))
	}
	switch grade {
	case "again":
		c.Reps = 0
		c.Lapses++
		c.Ease = math.Max(1.3, c.Ease-0.2)
		c.Ivl = 1
	case "good":
		c.Ivl = good()
		c.Reps++
	case "easy":
		g := good()
		c.Ivl = int(math.Ceil(float64(g) * 1.5))
		if c.Ivl <= g {
			c.Ivl = g + 1
		}
		c.Ease = math.Min(3.5, c.Ease+0.15)
		c.Reps++
	default:
		return c, errors.New("grade must be again, good or easy")
	}
	if c.Ivl > hlMaxInterval {
		c.Ivl = hlMaxInterval
	}
	c.Ease = math.Round(c.Ease*100) / 100
	c.Due = addDays(today, c.Ivl)
	c.Last = today
	if c.First == "" {
		c.First = today
	}
	return c, nil
}

// order mixes books: new highlights come in a stable shuffled order.
func order(id string) uint64 {
	h := fnv.New64a()
	h.Write([]byte("kos:" + id))
	return h.Sum64()
}

// queue is today's review: due cards first (oldest first), then new ones,
// newPerDay a day at most counting those already started today.
func queue(clips []Clip, cards map[string]hlCard, today string, newPerDay int) (due, fresh []Clip, reviewed int) {
	started := 0
	for _, c := range cards {
		if c.First == today {
			started++
		}
		if c.Last == today {
			reviewed++
		}
	}
	var unseen []Clip
	for _, cl := range clips {
		c, ok := cards[cl.ID]
		switch {
		case ok && c.Hidden:
		case ok && c.Due != "":
			if c.Due <= today {
				due = append(due, cl)
			}
		default:
			unseen = append(unseen, cl)
		}
	}
	sort.SliceStable(due, func(i, j int) bool { return cards[due[i].ID].Due < cards[due[j].ID].Due })
	if len(due) > hlMaxReviews {
		due = due[:hlMaxReviews]
	}
	sort.SliceStable(unseen, func(i, j int) bool { return order(unseen[i].ID) < order(unseen[j].ID) })
	n := newPerDay - started
	if n < 0 {
		n = 0
	}
	if n > len(unseen) {
		n = len(unseen)
	}
	return due, unseen[:n], reviewed
}

// daily is the highlight of the day: the same all day, everywhere. Short
// ones are preferred so it fits the lockscreen card. Each candidate is
// scored by a hash of the day and its id and the lowest wins (rendezvous
// hashing), so hiding or adding another highlight never changes the pick.
func daily(clips []Clip, cards map[string]hlCard, today string) *Clip {
	var short, all []Clip
	for _, c := range clips {
		if cards[c.ID].Hidden {
			continue
		}
		all = append(all, c)
		if n := utf8.RuneCountInString(c.Text); n >= 20 && n <= hlDailyMaxRune {
			short = append(short, c)
		}
	}
	pick := short
	if len(pick) == 0 {
		pick = all
	}
	if len(pick) == 0 {
		return nil
	}
	best, bestScore := 0, uint64(math.MaxUint64)
	for i, c := range pick {
		h := fnv.New64a()
		h.Write([]byte(today + "\x00" + c.ID))
		if s := h.Sum64(); s < bestScore {
			best, bestScore = i, s
		}
	}
	c := pick[best]
	return &c
}

// ---- state

func (h *Highlights) path() string {
	return filepath.Join(h.k.userRoot(), "documents", clippingsFile)
}

// own: the highlights made in KindleOS's own reader.
func (h *Highlights) own() []Clip {
	books := map[string]struct {
		Title  string `json:"title"`
		Author string `json:"author"`
		L      []struct {
			hlSpot
			Name string  `json:"name"`
			Note string  `json:"note"`
			Pct  float64 `json:"pct"`
			At   int64   `json:"at"`
		} `json:"l"`
	}{}
	_ = h.k.KV.GetInto("library", "highs", &books)
	var out []Clip
	for path, b := range books {
		title := strings.TrimSpace(b.Title)
		if title == "" {
			title = titleFromName(path)
		}
		for _, x := range b.L {
			text := strings.TrimSpace(x.Text)
			if text == "" {
				continue
			}
			loc := fmt.Sprintf("%d%%", int(x.Pct))
			if x.Name != "" {
				loc = x.Name + ", " + loc
			}
			spot := x.hlSpot
			out = append(out, Clip{ID: clipID(title, text), Book: title, Author: b.Author, Text: text, Note: strings.TrimSpace(x.Note),
				Kind: "highlight", Loc: loc, Added: x.At, Path: path, At: &spot})
		}
	}
	sort.SliceStable(out, func(i, j int) bool {
		if out[i].Book != out[j].Book {
			return out[i].Book < out[j].Book
		}
		if out[i].At.P != out[j].At.P {
			return out[i].At.P < out[j].At.P
		}
		return out[i].At.U < out[j].At.U
	})
	return out
}

// load is every highlight: the Kindle's reader's and our own.
func (h *Highlights) load() []Clip {
	theirs, ours := h.clippings(), h.own()
	if len(ours) == 0 {
		return theirs
	}
	have := map[string]bool{}
	out := make([]Clip, 0, len(theirs)+len(ours))
	for _, c := range append(ours, theirs...) {
		if !have[c.ID] { // the same passage of the same book, kept in both
			have[c.ID] = true
			out = append(out, c)
		}
	}
	return out
}

// clippings re-reads the file when it changed.
func (h *Highlights) clippings() []Clip {
	st, err := os.Stat(h.path())
	if err != nil {
		h.found = false
		if h.k.Sim {
			if !h.sample {
				h.clips = parseClippings([]byte(sampleClippings), time.Local)
				h.sample = true
			}
			return h.clips
		}
		h.clips, h.sample = nil, false
		return nil
	}
	if h.found && !h.sample && st.ModTime().Equal(h.mod) && st.Size() == h.size {
		return h.clips
	}
	data, err := os.ReadFile(h.path())
	if err != nil {
		return h.clips
	}
	h.clips = parseClippings(data, time.Local)
	h.found, h.sample, h.mod, h.size = true, false, st.ModTime(), st.Size()
	return h.clips
}

func (h *Highlights) cards() map[string]hlCard {
	cards := map[string]hlCard{}
	_ = h.k.KV.GetInto("highlights", "cards", &cards)
	if cards == nil {
		cards = map[string]hlCard{}
	}
	return cards
}

func (h *Highlights) saveCards(cards map[string]hlCard) error {
	raw, err := json.Marshal(cards)
	if err != nil {
		return err
	}
	return h.k.KV.Put("highlights", "cards", raw)
}

func (h *Highlights) today() string { return h.k.now().Format("2006-01-02") }

func (h *Highlights) newPerDay() int {
	n := int(h.k.Settings.Float("highlights.newPerDay"))
	if n <= 0 {
		return 5
	}
	return n
}

func view(c Clip, cards map[string]hlCard) clipView {
	cd := cards[c.ID]
	return clipView{Clip: c, Due: cd.Due, Reps: cd.Reps, Hidden: cd.Hidden}
}

// Daily is the highlight of the day for the lockscreen, or nil.
func (h *Highlights) Daily() *Clip {
	h.mu.Lock()
	defer h.mu.Unlock()
	return daily(h.load(), h.cards(), h.today())
}

func (h *Highlights) Summary() hlSummary {
	h.mu.Lock()
	defer h.mu.Unlock()
	clips, cards, today := h.load(), h.cards(), h.today()
	s := hlSummary{Books: []hlBook{}, Found: h.found, Sample: h.sample}
	if h.found {
		s.Updated = h.mod.UnixMilli()
	}
	byBook := map[string]int{}
	for _, c := range clips {
		if cards[c.ID].Hidden {
			s.Hidden++
		}
		s.Total++
		i, ok := byBook[c.Book]
		if !ok {
			i = len(s.Books)
			byBook[c.Book] = i
			s.Books = append(s.Books, hlBook{Book: c.Book, Author: c.Author})
		}
		s.Books[i].Count++
		if c.Added > s.Books[i].Last {
			s.Books[i].Last = c.Added
		}
	}
	sort.SliceStable(s.Books, func(i, j int) bool { return s.Books[i].Last > s.Books[j].Last })
	due, fresh, reviewed := queue(clips, cards, today, h.newPerDay())
	s.Due, s.Fresh, s.Reviewed = len(due), len(fresh), reviewed
	if d := daily(clips, cards, today); d != nil {
		v := view(*d, cards)
		s.Daily = &v
	}
	return s
}

func (h *Highlights) List(book string) []clipView {
	h.mu.Lock()
	defer h.mu.Unlock()
	clips, cards := h.load(), h.cards()
	out := []clipView{}
	for _, c := range clips {
		if book == "" || c.Book == book {
			out = append(out, view(c, cards))
		}
	}
	return out
}

func (h *Highlights) Queue() map[string]any {
	h.mu.Lock()
	defer h.mu.Unlock()
	clips, cards := h.load(), h.cards()
	today := h.today()
	due, fresh, reviewed := queue(clips, cards, today, h.newPerDay())
	list := []clipView{}
	for _, c := range append(due, fresh...) {
		v := view(c, cards)
		v.Next = map[string]int{}
		for _, g := range []string{"again", "good", "easy"} {
			if n, err := schedule(cards[c.ID], g, today); err == nil {
				v.Next[g] = n.Ivl
			}
		}
		list = append(list, v)
	}
	return map[string]any{"cards": list, "due": len(due), "fresh": len(fresh), "reviewed": reviewed}
}

func (h *Highlights) known(id string) bool {
	for _, c := range h.load() {
		if c.ID == id {
			return true
		}
	}
	return false
}

func (h *Highlights) Grade(id, grade string) (hlCard, error) {
	h.mu.Lock()
	defer h.mu.Unlock()
	if !h.known(id) {
		return hlCard{}, errors.New("no such highlight")
	}
	cards := h.cards()
	c, err := schedule(cards[id], grade, h.today())
	if err != nil {
		return c, err
	}
	cards[id] = c
	return c, h.saveCards(cards)
}

func (h *Highlights) Hide(id string, hidden bool) error {
	h.mu.Lock()
	defer h.mu.Unlock()
	if !h.known(id) {
		return errors.New("no such highlight")
	}
	cards := h.cards()
	c := cards[id]
	c.Hidden = hidden
	cards[id] = c
	return h.saveCards(cards)
}

func (k *Kernel) highlightRoutes(mux *routeMux) {
	get := func(path string, fn func(r *http.Request) any) {
		mux.HandleFunc(path, func(w http.ResponseWriter, r *http.Request) {
			if r.Method != http.MethodGet {
				writeErr(w, 405, errors.New("GET only"))
				return
			}
			writeJSON(w, fn(r))
		})
	}
	get("/api/highlights", func(*http.Request) any { return k.Highlights.Summary() })
	get("/api/highlights/list", func(r *http.Request) any { return k.Highlights.List(r.URL.Query().Get("book")) })
	mux.HandleFunc("/api/highlights/review", func(w http.ResponseWriter, r *http.Request) {
		switch r.Method {
		case http.MethodGet:
			writeJSON(w, k.Highlights.Queue())
		case http.MethodPost:
			var in struct{ ID, Grade string }
			if err := readJSON(r, &in); err != nil {
				writeErr(w, 400, err)
				return
			}
			c, err := k.Highlights.Grade(in.ID, in.Grade)
			if err != nil {
				writeErr(w, 400, err)
				return
			}
			writeJSON(w, c)
		default:
			writeErr(w, 405, errors.New("GET or POST"))
		}
	})
	mux.HandleFunc("/api/highlights/hide", func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodPost {
			writeErr(w, 405, errors.New("POST only"))
			return
		}
		var in struct {
			ID     string
			Hidden bool
		}
		if err := readJSON(r, &in); err != nil {
			writeErr(w, 400, err)
			return
		}
		if err := k.Highlights.Hide(in.ID, in.Hidden); err != nil {
			writeErr(w, 400, err)
			return
		}
		writeJSON(w, map[string]any{"ok": true})
	})
}

// sampleClippings is what the simulator shows when devroot/us has no My
// Clippings.txt: the real format, with a duplicate made by extending a
// highlight, a note, a bookmark and both date styles. Public-domain texts.
const sampleClippings = "\ufeffMeditations (Marcus Aurelius)\n" +
	"- Your Highlight on page 41 | Location 610-611 | Added on Monday, 23 November 2026 21:14:05\n\n" +
	"Very little is needed to make a happy life.\n" +
	"==========\n" +
	"Meditations (Marcus Aurelius)\n" +
	"- Your Highlight on page 41 | Location 610-612 | Added on Monday, 23 November 2026 21:14:40\n\n" +
	"Very little is needed to make a happy life; it is all within yourself, in your way of thinking.\n" +
	"==========\n" +
	"Meditations (Marcus Aurelius)\n" +
	"- Your Note on page 41 | Location 612 | Added on Monday, 23 November 2026 21:15:12\n\n" +
	"Remember this on busy days.\n" +
	"==========\n" +
	"Meditations (Marcus Aurelius)\n" +
	"- Your Bookmark on page 88 | Location 1302 | Added on Tuesday, 24 November 2026 07:02:11\n\n\n" +
	"==========\n" +
	"Meditations (Marcus Aurelius)\n" +
	"- Your Highlight on page 120 | Location 1840-1841 | Added on Thursday, 3 December 2026 22:40:19\n\n" +
	"No longer talk at all about the kind of man that a good man ought to be, but be such.\n" +
	"==========\n" +
	"Walden (Thoreau, Henry David)\n" +
	"- Your Highlight on page 72 | Location 1203-1206 | Added on Saturday, November 14, 2026 4:31:02 PM\n\n" +
	"I went to the woods because I wished to live deliberately, to front only the essential facts of life, and see if I could not learn what it had to teach, and not, when I came to die, discover that I had not lived.\n" +
	"==========\n" +
	"Walden (Thoreau, Henry David)\n" +
	"- Your Highlight on page 73 | Location 1219-1219 | Added on Saturday, November 14, 2026 4:35:47 PM\n\n" +
	"Our life is frittered away by detail. Simplify, simplify.\n" +
	"==========\n" +
	"Pride and Prejudice (Jane Austen)\n" +
	"- Your Highlight on page 1 | Location 9-10 | Added on Sunday, 1 November 2026 10:12:30\n\n" +
	"It is a truth universally acknowledged, that a single man in possession of a good fortune, must be in want of a wife.\n" +
	"==========\n" +
	"Jane Eyre (Charlotte Brontë)\n" +
	"- Your Highlight on page 254 | Location 3870-3871 | Added on Friday, 11 December 2026 23:05:54\n\n" +
	"I am no bird; and no net ensnares me: I am a free human being with an independent will.\n" +
	"==========\n" +
	"Frankenstein (Mary Shelley)\n" +
	"- Your Highlight on page 190 | Location 2901-2901 | Added on Sunday, 13 December 2026 20:48:03\n\n" +
	"Beware; for I am fearless, and therefore powerful.\n" +
	"==========\n"
