package main

import (
	"bytes"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"
)

// petOn sets the pet's clock to a day and an hour ("2026-06-10 15:00").
func petOn(t *testing.T, k *Kernel, at string) {
	t.Helper()
	to, err := time.ParseInLocation("2006-01-02 15:04", at, time.Local)
	if err != nil {
		t.Fatal(err)
	}
	k.Pet.mu.Lock()
	k.Pet.skew = 0
	k.Pet.skew = to.Sub(k.Pet.now())
	k.Pet.mu.Unlock()
}

func petReadState(k *Kernel) *petReading {
	s := k.Pet.load()
	if s == nil || s.Read == nil {
		return &petReading{}
	}
	return s.Read
}

// A streak forgives one day off a week, when there was reading before it.
func TestPetStreakForgives(t *testing.T) {
	today := time.Date(2026, 12, 27, 15, 0, 0, 0, time.UTC)
	on := func(ago ...int) func(string) bool {
		m := map[string]bool{}
		for _, n := range ago {
			m[today.AddDate(0, 0, -n).Format(petDay)] = true
		}
		return func(d string) bool { return m[d] }
	}
	for _, c := range []struct {
		name           string
		read           []int
		days, forgiven int
		today          bool
	}{
		{"nothing", nil, 0, 0, false},
		{"today only", []int{0}, 1, 0, true},
		{"yesterday only: today is not over", []int{1}, 1, 0, false},
		{"the day before yesterday only: over", []int{2}, 0, 0, false},
		{"five in a row", []int{0, 1, 2, 3, 4}, 5, 0, true},
		{"one day off is forgiven", []int{0, 1, 3, 4, 5}, 5, 1, true},
		{"two days off in a row are not", []int{0, 1, 4, 5}, 2, 0, true},
		{"a second day off three days later is not", []int{0, 1, 3, 4, 6, 7}, 4, 1, true},
		{"a second day off a week later is", []int{0, 1, 3, 4, 5, 6, 7, 8, 10, 11}, 10, 2, true},
		{"a day off with nothing before it ends it", []int{0, 1, 2}, 3, 0, true},
		{"not read today, a day off the day before yesterday", []int{1, 3, 4}, 3, 1, false},
		{"the simulator's sample: off 6 and 9 days ago", []int{0, 1, 2, 3, 4, 5, 7, 8, 10, 11, 12}, 8, 1, true},
	} {
		d, f, td := petStreak(on(c.read...), today)
		if d != c.days || f != c.forgiven || td != c.today {
			t.Errorf("%s: %d days, %d forgiven, today %v; want %d, %d, %v", c.name, d, f, td, c.days, c.forgiven, c.today)
		}
	}
	// a year of reading every day ends where the days end, and not before
	all := func(string) bool { return true }
	if d, _, _ := petStreak(all, today); d != 3660 {
		t.Errorf("reading every day for ever: %d days", d)
	}
}

func TestPetReadLevels(t *testing.T) {
	for pages, want := range map[int]string{0: "New to books", 19: "New to books", 20: "Page-turner", 99: "Page-turner", 100: "Chapter-chaser",
		300: "Bookworm", 999: "Bookworm", 1000: "Shelf-climber", 3000: "Librarian", 10000: "Keeper of the library", 999999: "Keeper of the library", -5: "New to books"} {
		if got := petReadLevels[petReadLevel(pages)].Name; got != want {
			t.Errorf("%d pages: %s, want %s", pages, got, want)
		}
	}
	for i := 1; i < len(petReadLevels); i++ {
		if petReadLevels[i].Pages <= petReadLevels[i-1].Pages || petReadLevels[i].Name == "" {
			t.Errorf("level %d: %+v", i, petReadLevels[i])
		}
	}
}

// What the reader reports is counted: pages, minutes, the day, the book; a
// finished book gets its note once; nonsense is refused, and so is reading to
// an egg or to nobody.
func TestPetReadsAlong(t *testing.T) {
	k := newTestKernel(t)
	k.Pet.rep = func() (ReadingReport, readingLog) { return ReadingReport{}, readingLog{} }
	if _, err := k.Pet.readWith(petReadIn{Path: "documents/a.epub", Title: "A", Pages: 3, Minutes: 4}); err == nil || !strings.Contains(err.Error(), "nobody") {
		t.Fatalf("reading with no pet: %v", err)
	}
	if _, err := k.Pet.reading(0); err == nil {
		t.Fatalf("the reading page of no pet: no error")
	}
	if _, err := k.Pet.do(petAsk{What: "choose", Kind: "owl", Name: "Momo"}); err != nil {
		t.Fatal(err)
	}
	if _, err := k.Pet.readWith(petReadIn{Path: "documents/a.epub", Title: "A", Pages: 3, Minutes: 4}); err == nil {
		t.Fatalf("reading to an egg: no error")
	}
	k = newTestKernel(t)
	k.Pet.rep = func() (ReadingReport, readingLog) { return ReadingReport{}, readingLog{} }
	hatched(t, k, "fox", "Pip")
	petOn(t, k, "2027-06-10 15:00")
	out, err := k.Pet.readWith(petReadIn{Path: "documents/a.epub", Title: "  A  Long\nTitle ", Author: "Ann Author", Pages: 10, Minutes: 12.4, Percent: 31.5, Left: 240})
	if err != nil {
		t.Fatal(err)
	}
	r := petReadState(k)
	if r.Pages != 10 || r.Minutes != 12 || r.Days["2027-06-10"] != 12 || out["pages"] != 10 || out["finished"] != false {
		t.Fatalf("after ten pages: %+v, answer %v", r, out)
	}
	if r.Book == nil || r.Book.Title != "A Long Title" || r.Book.Author != "Ann Author" || r.Book.Percent != 31.5 || r.Book.Left != 240 {
		t.Fatalf("the book in hand: %+v", r.Book)
	}
	s := k.Pet.load()
	if s.Care["read"] != 1 {
		t.Errorf("twelve minutes read to it: care %v", s.Care)
	}
	// a short stretch counts its pages and minutes, and is no "read to"
	if _, err := k.Pet.readWith(petReadIn{Path: "documents/a.epub", Title: "A Long Title", Pages: 2, Minutes: 2, Percent: 33}); err != nil {
		t.Fatal(err)
	}
	if s = k.Pet.load(); s.Care["read"] != 1 || s.Read.Pages != 12 || s.Read.Minutes != 14 || s.Read.Days["2027-06-10"] != 14 {
		t.Errorf("two more pages: care %v, %+v", s.Care, s.Read)
	}
	// more than a report can have is cut, and nonsense refused
	if _, err := k.Pet.readWith(petReadIn{Path: "documents/a.epub", Title: "A Long Title", Pages: 5000, Minutes: 9000, Percent: 40}); err != nil {
		t.Fatal(err)
	}
	if r = petReadState(k); r.Pages != 12+petReadPost || r.Minutes != 14+petReadPostMin {
		t.Errorf("a report of 5000 pages: %d pages, %d minutes", r.Pages, r.Minutes)
	}
	for _, bad := range []petReadIn{{Pages: -1}, {Minutes: -3}, {Percent: 140}, {Percent: -1}} {
		if _, err := k.Pet.readWith(bad); err == nil {
			t.Errorf("%+v was taken", bad)
		}
	}
	// no book named: the pages count, the book in hand stays
	if _, err := k.Pet.readWith(petReadIn{Pages: 1, Minutes: 1}); err != nil {
		t.Fatal(err)
	}
	if r = petReadState(k); r.Book == nil || r.Book.Title != "A Long Title" {
		t.Errorf("a report without a book took the book away: %+v", r.Book)
	}
	// the next day: its own day in the list
	petOn(t, k, "2027-06-11 09:00")
	if _, err := k.Pet.readWith(petReadIn{Path: "documents/a.epub", Title: "A Long Title", Author: "Ann Author", Pages: 4, Minutes: 6, Percent: 99.7}); err != nil {
		t.Fatal(err)
	}
	r = petReadState(k)
	if r.Days["2027-06-11"] != 6 || len(r.Days) != 2 {
		t.Errorf("the days: %v", r.Days)
	}
	if len(r.Books) != 1 || r.Books[0].Title != "A Long Title" || r.Books[0].Path != "documents/a.epub" {
		t.Fatalf("finished: %+v", r.Books)
	}
	note := r.Books[0].Note
	if !strings.HasPrefix(note, "We finished “A Long Title” by Ann Author.") || strings.Count(note, ".") < 2 {
		t.Errorf("its note: %q", note)
	}
	// the last page once more: no second note, and the first stands as written
	if out, _ = k.Pet.readWith(petReadIn{Path: "documents/a.epub", Title: "A Long Title", Pages: 1, Minutes: 1, Percent: 100}); out["finished"] != false {
		t.Errorf("finished twice: %v", out)
	}
	if r = petReadState(k); len(r.Books) != 1 || r.Books[0].Note != note {
		t.Errorf("after the last page again: %+v", r.Books)
	}
	// old days go, the count stays
	petOn(t, k, "2027-12-27 09:00")
	if _, err := k.Pet.readWith(petReadIn{Pages: 1, Minutes: 1}); err != nil {
		t.Fatal(err)
	}
	if r = petReadState(k); len(r.Days) != 1 || r.Days["2027-12-27"] != 1 || r.Pages < 12+petReadPost+6 {
		t.Errorf("half a year later: days %v, pages %d", r.Days, r.Pages)
	}
}

// The note of a finished book says who read it, how long it took by the
// reading log, and something of its own; and it is the same when asked again.
func TestPetBookNote(t *testing.T) {
	a := petBookNote("", petReadBook{Title: "Walden", Author: "H. D. Thoreau", Days: 12})
	if !strings.HasPrefix(a, "We finished “Walden” by H. D. Thoreau. 12 days from the first page to the last. ") {
		t.Errorf("%q", a)
	}
	if b := petBookNote("", petReadBook{Title: "Walden", Author: "H. D. Thoreau", Days: 12}); a != b {
		t.Errorf("another note for the same book: %q and %q", a, b)
	}
	if n := petBookNote("Ada", petReadBook{Title: "Walden"}); !strings.HasPrefix(n, "Ada and I finished “Walden”. ") || strings.Contains(n, " by ") || strings.Contains(n, "days") {
		t.Errorf("with a name, no author, no days: %q", n)
	}
	if n := petBookNote("", petReadBook{Title: "X", Days: 1}); !strings.Contains(n, "In a single day.") {
		t.Errorf("one day: %q", n)
	}
	if n := petBookNote("", petReadBook{Title: "X", Days: 90}); !strings.Contains(n, "90 days") || !(strings.Contains(n, "long one") || strings.Contains(n, "season")) {
		t.Errorf("ninety days: %q", n)
	}
	seen := map[string]bool{}
	for i := 0; i < 40; i++ {
		n := petBookNote("", petReadBook{Title: fmt.Sprintf("Book %d", i*37)})
		seen[n[strings.Index(n, "”.")+4:]] = true
		if strings.Contains(n, "  ") || !strings.HasSuffix(n, ".") {
			t.Errorf("%q", n)
		}
	}
	if len(seen) < 4 {
		t.Errorf("forty books, %d endings", len(seen))
	}
	// by the log: begun five days ago
	k := newTestKernel(t)
	hatched(t, k, "fox", "Pip")
	petOn(t, k, "2027-06-10 15:00")
	lg := readingLog{"2027-06-06": {"documents/b.epub": 10}, "2027-06-08": {"documents/b.epub": 60}, "2027-06-01": {"documents/other.epub": 5}}
	k.Pet.rep = func() (ReadingReport, readingLog) { return ReadingReport{}, lg }
	if _, err := k.Pet.readWith(petReadIn{Path: "documents/b.epub", Title: "B", Pages: 1, Minutes: 1, Percent: 100}); err != nil {
		t.Fatal(err)
	}
	if b := petReadState(k).Books; len(b) != 1 || b[0].Days != 5 || !strings.Contains(b[0].Note, "5 days from the first page") {
		t.Errorf("begun on the 6th, finished on the 10th: %+v", b)
	}
}

// Its page about reading: the streak from every reader's days and its own,
// the level and how far the next is, the book in hand, the finished ones
// (also those read elsewhere since it hatched), and an idea for the next.
func TestPetReadingPage(t *testing.T) {
	k := newTestKernel(t)
	hatched(t, k, "fox", "Pip")
	petOn(t, k, "2027-06-10 15:00")
	hatch := k.Pet.load().Hatched
	day := func(n int) string {
		return time.Date(2027, 6, 10, 0, 0, 0, 0, time.Local).AddDate(0, 0, -n).Format(petDay)
	}
	rep := ReadingReport{}
	lg := readingLog{}
	k.Pet.rep = func() (ReadingReport, readingLog) { return rep, lg }
	page := func(skip int) map[string]any {
		t.Helper()
		out, err := k.Pet.reading(skip)
		if err != nil {
			t.Fatal(err)
		}
		b, _ := json.Marshal(out)
		var m map[string]any
		_ = json.Unmarshal(b, &m)
		return m
	}
	// nothing read at all
	m := page(0)
	st := m["streak"].(map[string]any)
	lv := m["level"].(map[string]any)
	if st["days"] != 0.0 || st["forgiven"] != 0.0 || st["today"] != false || lv["name"] != "New to books" || lv["next"] != "Page-turner" || lv["to"] != 20.0 {
		t.Fatalf("nothing read: %v", m)
	}
	if m["now"] != nil || len(m["finished"].([]any)) != 0 || m["pages"] != 0.0 || m["words"] != 0.0 {
		t.Fatalf("nothing read: %v", m)
	}
	if m["next"] != nil {
		t.Errorf("an idea for the next book with no book on the Kindle: %v", m["next"])
	}
	if w := m["week"].([]any); len(w) != 7 || w[6] != 0.0 {
		t.Errorf("the week: %v", w)
	}
	// read in the Kindle's own reader on four days, one off between: the log says so
	lg = readingLog{day(5): {"documents/k.azw3": 1}, day(4): {"documents/k.azw3": 10}, day(3): {"documents/k.azw3": 20}, day(1): {"documents/k.azw3": 30}}
	rep.Books = []ReadingBook{{Path: "documents/k.azw3", Title: "Kindle Book", Author: "K. Author", Percent: 30, DaysLeft: 9, Source: "kindle"}}
	m = page(0)
	st = m["streak"].(map[string]any)
	if st["days"] != 3.0 || st["forgiven"] != 1.0 || st["today"] != false {
		t.Errorf("days 4, 3 and 1 ago moved forward (5 ago was the first look): %v", st)
	}
	now := m["now"].(map[string]any)
	if now["title"] != "Kindle Book" || now["percent"] != 30.0 || now["daysLeft"] != 9.0 || now["source"] != "kindle" || now["left"] != nil {
		t.Errorf("the book in hand: %v", now)
	}
	if m["next"] != nil {
		t.Errorf("an idea for the next while one is in hand: %v", m["next"])
	}
	// ... and today with the pet, in KindleOS's reader
	putBooks(t, k, map[string]string{"documents/own.epub": "its own book"})
	if _, err := k.Pet.readWith(petReadIn{Path: "documents/own.epub", Title: "Own Book", Pages: 25, Minutes: 30, Percent: 12, Left: 300}); err != nil {
		t.Fatal(err)
	}
	m = page(0)
	st, lv = m["streak"].(map[string]any), m["level"].(map[string]any)
	if st["days"] != 4.0 || st["forgiven"] != 1.0 || st["today"] != true {
		t.Errorf("with today's own reading: %v", st)
	}
	if lv["name"] != "Page-turner" || lv["next"] != "Chapter-chaser" || lv["to"] != 75.0 || m["pages"] != 25.0 || m["minutes"] != 30.0 {
		t.Errorf("after 25 pages: %v, %v pages, %v minutes", lv, m["pages"], m["minutes"])
	}
	if w := m["week"].([]any); w[6] != 30.0 || w[5] != 0.0 {
		t.Errorf("the week: %v", w)
	}
	// the report's first book is the one in hand; with the same book, the reader's minutes left
	rep.Books = []ReadingBook{{Path: "documents/own.epub", Title: "Own Book", Percent: 12, Source: "kindleos"}, rep.Books[0]}
	if now = page(0)["now"].(map[string]any); now["title"] != "Own Book" || now["left"] != 300.0 {
		t.Errorf("the book read last: %v", now)
	}
	// a book finished elsewhere after it hatched gets its note; one from before, and a sample, none
	rep.Finished = []ReadingBook{
		{Path: "documents/k.azw3", Title: "Kindle Book", Author: "K. Author", Percent: 100, LastRead: hatch + 3600000, Source: "kindle"},
		{Path: "documents/old.epub", Title: "Read Long Ago", Percent: 100, LastRead: hatch - 86400000, Source: "koreader"},
		{Path: "documents/s.epub", Title: "A Sample", Percent: 100, LastRead: hatch + 7200000, Source: "sample"},
	}
	rep.Books = nil
	m = page(0)
	fin := m["finished"].([]any)
	if len(fin) != 1 || fin[0].(map[string]any)["title"] != "Kindle Book" || !strings.Contains(fin[0].(map[string]any)["note"].(string), "by K. Author") {
		t.Fatalf("finished: %v", fin)
	}
	if got := petReadState(k).Books; len(got) != 1 || got[0].At != hatch+3600000 {
		t.Errorf("kept, at the time it was read last: %+v", got)
	}
	if again := page(0)["finished"].([]any); len(again) != 1 {
		t.Errorf("asked again: %v", again)
	}
	// nothing from the report: the book of its own record is the one in hand
	if now = m["now"].(map[string]any); now["title"] != "Own Book" || now["left"] != 300.0 {
		t.Errorf("the book of its own record: %v", m["now"])
	}
	// ... while it is there: a book that was taken away is none in hand
	if err := os.Remove(filepath.Join(k.userRoot(), "documents", "own.epub")); err != nil {
		t.Fatal(err)
	}
	if m = page(0); m["now"] != nil {
		t.Errorf("a book that is gone: %v", m["now"])
	}
}

func TestPetSuggestsTheNext(t *testing.T) {
	shelf := []FileEntry{
		{Name: "new.epub", Path: "documents/new.epub", Title: "The Newest", Author: "N. Ew"},
		{Name: "begun.epub", Path: "documents/begun.epub", Title: "Begun", Author: "Ann Author"},
		{Name: "more.epub", Path: "documents/more.epub", Title: "More of Her", Author: "ann author "},
		{Name: "locked.azw", Path: "documents/locked.azw", Title: "Locked", Locked: true},
		{Name: "plain.txt", Path: "documents/A plain one - Somebody.txt"},
		{Name: "dir", Path: "documents/dir", Dir: true},
	}
	begun := map[string]bool{"documents/begun.epub": true}
	if n := petSuggest(shelf, begun, "", 0); n == nil || n.Title != "The Newest" || n.Why != "The newest on your shelf" {
		t.Errorf("no author to go by: %+v", n)
	}
	if n := petSuggest(shelf, begun, "Ann Author", 0); n == nil || n.Title != "More of Her" || n.Why != "More by Ann Author" {
		t.Errorf("after a book by Ann Author: %+v", n)
	}
	if n := petSuggest(shelf, begun, "Ann Author", 1); n == nil || n.Title != "The Newest" || n.Why != "The newest on your shelf" {
		t.Errorf("another: %+v", n)
	}
	if n := petSuggest(shelf, begun, "Ann Author", 2); n == nil || n.Path != "documents/A plain one - Somebody.txt" || n.Title == "" || n.Why != "Waiting on your shelf" {
		t.Errorf("another again: %+v", n)
	}
	if n := petSuggest(shelf, begun, "Ann Author", 3); n == nil || n.Title != "More of Her" {
		t.Errorf("round again: %+v", n)
	}
	all := map[string]bool{}
	for _, e := range shelf {
		all[e.Path] = true
	}
	if n := petSuggest(shelf, all, "", 0); n != nil {
		t.Errorf("everything begun: %+v", n)
	}
	if n := petSuggest(nil, nil, "X", -4); n != nil {
		t.Errorf("no books: %+v", n)
	}
}

// The words looked up while reading: kept once each, the newest last; looked
// up again a word is not known yet; asked in rounds of the least known, with
// the meanings of other words to choose from; forgotten one by one or all.
func TestPetKeepsWords(t *testing.T) {
	k := newTestKernel(t)
	if _, err := k.Pet.wordsDo(petWordsIn{Add: &petKeptWord{W: "ephemeral", G: "lasting a very short time"}}); err == nil {
		t.Fatalf("a word for no pet: no error")
	}
	hatched(t, k, "fox", "Pip")
	add := func(w, g, from string) map[string]any {
		t.Helper()
		out, err := k.Pet.wordsDo(petWordsIn{Add: &petKeptWord{W: w, G: g, From: from}})
		if err != nil {
			t.Fatal(err)
		}
		return out
	}
	list := func(ask bool, seed uint32) map[string]any {
		t.Helper()
		out, err := k.Pet.wordList(ask, seed)
		if err != nil {
			t.Fatal(err)
		}
		return out
	}
	if l := list(true, 1); len(l["words"].([]petKeptWord)) != 0 || len(l["asks"].([]petWordAsk)) != 0 {
		t.Fatalf("no words: %v", l)
	}
	add("ephemeral", "lasting a very short time", "Walden")
	add("  gregarious ", "fond of company", "Walden")
	if l := list(true, 1); len(l["asks"].([]petWordAsk)) != 0 {
		t.Errorf("two words are too few to ask: %v", l["asks"])
	}
	add("lucid", "clear and easy to understand", "")
	add("austere", "severe or strict in manner", "A Winter Story")
	if out := add("Ephemeral", "lasting for a markedly brief time", ""); out["again"] != true || out["n"] != 4 {
		t.Errorf("looked up again: %v", out)
	}
	ws := list(false, 0)["words"].([]petKeptWord)
	if len(ws) != 4 || ws[0].W != "ephemeral" || ws[0].G != "lasting for a markedly brief time" || ws[0].From != "Walden" || ws[3].W != "gregarious" {
		t.Fatalf("the newest first, each once, its book kept: %+v", ws)
	}
	for _, bad := range []petKeptWord{{W: "", G: "x"}, {W: "x", G: " "}, {W: strings.Repeat("a", 60), G: "x"}} {
		if _, err := k.Pet.wordsDo(petWordsIn{Add: &bad}); err == nil {
			t.Errorf("%+v was kept", bad)
		}
	}
	long := add("verbose", strings.Repeat("using more words than needed ", 20), "")
	if g := k.Pet.load().Read.Words[4].G; len([]rune(g)) > petMeaningLen || !strings.HasSuffix(g, "…") || long["n"] != 5 {
		t.Errorf("a long meaning: %d letters, %q", len([]rune(g)), g)
	}
	// a round: five words at most, three meanings each, the right one among them, none twice
	asks := list(true, 3)["asks"].([]petWordAsk)
	if len(asks) != 5 {
		t.Fatalf("five words: a round of %d", len(asks))
	}
	byW := map[string]string{}
	for _, w := range k.Pet.load().Read.Words {
		byW[w.W] = clipRunes(w.G, 110)
	}
	for _, a := range asks {
		if len(a.Choices) != 3 || a.Right < 0 || a.Right > 2 || a.Choices[a.Right] != byW[a.W] {
			t.Errorf("%s: %q, right %d (it means %q)", a.W, a.Choices, a.Right, byW[a.W])
		}
		if a.Choices[0] == a.Choices[1] || a.Choices[1] == a.Choices[2] || a.Choices[0] == a.Choices[2] {
			t.Errorf("%s: a meaning twice: %q", a.W, a.Choices)
		}
	}
	if again := list(true, 3)["asks"].([]petWordAsk); again[0].W != asks[0].W || again[0].Right != asks[0].Right {
		t.Errorf("the same seed asked something else")
	}
	// what was answered: counted; right three times, a word is known and asked last
	funBefore := k.Pet.load().Fun
	out, err := k.Pet.wordsDo(petWordsIn{Asked: []struct {
		W     string `json:"w"`
		Right bool   `json:"right"`
	}{{"lucid", true}, {"austere", false}, {"nosuchword", true}}})
	if err != nil {
		t.Fatal(err)
	}
	if say, _ := out["say"].(string); say != "1 of 2. Pip nods: well read." {
		t.Errorf("its word about the round: %q", out["say"])
	}
	s := k.Pet.load()
	if s.Fun < funBefore {
		t.Errorf("a round of words: fun %.1f, was %.1f", s.Fun, funBefore)
	}
	for _, w := range s.Read.Words {
		switch w.W {
		case "lucid":
			if w.Asked != 1 || w.Right != 1 {
				t.Errorf("lucid: %+v", w)
			}
		case "austere":
			if w.Asked != 1 || w.Right != 0 {
				t.Errorf("austere: %+v", w)
			}
		}
	}
	for i := 0; i < 2; i++ {
		_, _ = k.Pet.wordsDo(petWordsIn{Asked: []struct {
			W     string `json:"w"`
			Right bool   `json:"right"`
		}{{"lucid", true}}})
	}
	asks = list(true, 5)["asks"].([]petWordAsk)
	if asks[len(asks)-1].W != "lucid" {
		t.Errorf("a known word is asked last: %v", asks)
	}
	if m, _ := k.Pet.reading(0); m["known"] != 1 || m["words"] != 5 {
		t.Errorf("its page: %v known of %v", m["known"], m["words"])
	}
	// looked up again, a known word is not known any more
	add("lucid", "clear", "")
	for _, w := range k.Pet.load().Read.Words {
		if w.W == "lucid" && w.Right >= petWordKnown {
			t.Errorf("looked up again and still known: %+v", w)
		}
	}
	// flashcards made of them, and the deck they went to
	if _, err := k.Pet.wordsDo(petWordsIn{Cards: []string{"lucid", "austere", "nosuchword"}, Deck: "d1"}); err != nil {
		t.Fatal(err)
	}
	cards := 0
	for _, w := range k.Pet.load().Read.Words {
		if w.Card {
			cards++
		}
	}
	if cards != 2 || k.Pet.load().Read.Deck != "d1" || list(false, 0)["deck"] != "d1" {
		t.Errorf("%d cards, deck %q", cards, k.Pet.load().Read.Deck)
	}
	// forgotten: one, one that is not there, all
	if out, err := k.Pet.wordsDo(petWordsIn{Forget: "AUSTERE"}); err != nil || out["n"] != 4 {
		t.Errorf("forget one: %v, %v", out, err)
	}
	if _, err := k.Pet.wordsDo(petWordsIn{Forget: "austere"}); err == nil {
		t.Errorf("forgotten twice")
	}
	if out, err := k.Pet.wordsDo(petWordsIn{Forget: "*"}); err != nil || out["n"] != 0 {
		t.Errorf("forget all: %v, %v", out, err)
	}
	// more than it keeps: the oldest go
	for i := 0; i < petWordsMost+20; i++ {
		add(fmt.Sprintf("word%d", i), fmt.Sprintf("meaning %d", i), "")
	}
	if ws := k.Pet.load().Read.Words; len(ws) != petWordsMost || ws[0].W != "word20" || ws[len(ws)-1].W != fmt.Sprintf("word%d", petWordsMost+19) {
		t.Errorf("%d words kept, from %s to %s", len(ws), ws[0].W, ws[len(ws)-1].W)
	}
}

// A round of questions about a chapter: counted, fun, three leaves once a
// day, and a word from the pet that blames nobody.
func TestPetChapterQuiz(t *testing.T) {
	k := newTestKernel(t)
	if _, err := k.Pet.quizDone(3, 5); err == nil {
		t.Fatalf("a quiz for no pet: no error")
	}
	hatched(t, k, "fox", "Pip")
	petOn(t, k, "2027-06-10 15:00")
	before := k.Pet.load().Leaves
	out, err := k.Pet.quizDone(4, 5)
	if err != nil {
		t.Fatal(err)
	}
	if out["leaves"] != 3 || out["say"] != "4 of 5. Pip nods: well read." || out["quizzes"] != 1 {
		t.Errorf("the first round: %v", out)
	}
	if out, _ = k.Pet.quizDone(5, 5); out["leaves"] != 0 || out["say"] != "5 of 5. Pip knew you were listening." {
		t.Errorf("the second round of the day: %v", out)
	}
	s := k.Pet.load()
	if s.Leaves != before+3 || s.Read.Quizzes != 2 || s.Read.Right != 9 || s.Read.Asked != 10 {
		t.Errorf("after two rounds: %d leaves (were %d), %+v", s.Leaves, before, s.Read)
	}
	if out, _ = k.Pet.quizDone(1, 4); out["say"] != "1 of 4. Pip says it was a tricky chapter." {
		t.Errorf("one right: %v", out["say"])
	}
	if out, _ = k.Pet.quizDone(0, 3); out["say"] != "None this time. Pip blames the book." {
		t.Errorf("none right: %v", out["say"])
	}
	for _, bad := range [][2]int{{6, 5}, {-1, 5}, {0, 0}, {2, quizMost + 1}} {
		if _, err := k.Pet.quizDone(bad[0], bad[1]); err == nil {
			t.Errorf("%v was taken", bad)
		}
	}
	petOn(t, k, "2027-06-11 15:00")
	if out, _ = k.Pet.quizDone(2, 2); out["leaves"] != 3 {
		t.Errorf("the next day: %v", out)
	}
	// its look into the room pays nothing more for it, and names it once
	v := petSee(k)
	if v.Found != nil {
		for _, f := range v.Found.For {
			if f == "a quiz" {
				t.Errorf("the quiz was paid again by a look: %+v", v.Found)
			}
		}
	}
	for _, say := range []string{petQuizSay("Pip", 3, 3, "word"), petQuizSay("Pip", 1, 3, "word"), petQuizSay("Pip", 0, 3, "word"), petQuizSay("Pip", 2, 3, "word")} {
		if !strings.Contains(say, "Pip") || strings.Contains(say, "you failed") || strings.Contains(say, "wrong") {
			t.Errorf("%q", say)
		}
	}
	if petQuizSay("Pip", 0, 0, "word") != "" {
		t.Errorf("nothing asked, something said")
	}
}

// Read a great deal together, it grows up a reader; a new level is said once,
// at the next look into its room.
func TestPetGrowsUpAReader(t *testing.T) {
	if got := petShapeOf(map[string]int{"fed": 10, "washed": 1, "played": 2, "cuddled": 6, "read": 12}); got != "bookish" {
		t.Errorf("read to twelve times: %s", got)
	}
	if got := petShapeOf(map[string]int{"fed": 30, "washed": 2, "played": 4, "cuddled": 10, "read": 2}); got != "round" {
		t.Errorf("read to twice, fed thirty times: %s", got)
	}
	a := petPortrait(300, petLook{Kind: "fox", Mood: "calm", Age: "grown", Shape: "bookish"}, "x")
	b := petPortrait(300, petLook{Kind: "fox", Mood: "calm", Age: "grown"}, "x")
	c := petPortrait(300, petLook{Kind: "fox", Mood: "calm", Age: "grown", Shape: "bright"}, "x")
	if a == b || a == c {
		t.Errorf("a reader wears nothing of its own")
	}
	k := newTestKernel(t)
	k.Pet.rep = func() (ReadingReport, readingLog) { return ReadingReport{}, readingLog{} }
	hatched(t, k, "fox", "Pip")
	petSee(k)
	petSet(t, k, func(s *petState) { s.Say, s.SayUntil = "", 0 })
	out, err := k.Pet.readWith(petReadIn{Path: "documents/a.epub", Title: "A", Pages: 22, Minutes: 30, Percent: 10})
	if err != nil || out["levelUp"] != true || out["level"] != "Page-turner" {
		t.Fatalf("22 pages: %v, %v", out, err)
	}
	v := petSee(k)
	if v.Pet.Line != "Pip is a Page-turner now: 20 pages together." {
		t.Errorf("at the next look: %q", v.Pet.Line)
	}
	petSet(t, k, func(s *petState) { s.Say, s.SayUntil = "", 0 })
	if v = petSee(k); strings.Contains(v.Pet.Line, "Page-turner") {
		t.Errorf("said twice: %q", v.Pet.Line)
	}
	if out, _ = k.Pet.readWith(petReadIn{Pages: 3, Minutes: 2}); out["levelUp"] != nil {
		t.Errorf("three more pages, a new level: %v", out)
	}
}

// The routes: what the reader posts, the page, the words, who is who in a
// book of the Kindle up to the place, the quiz and its result.
func TestPetReadRoutes(t *testing.T) {
	k := newTestKernel(t)
	hatched(t, k, "fox", "Pip")
	if err := os.MkdirAll(filepath.Join(k.userRoot(), "documents"), 0o755); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(k.userRoot(), "documents", "Story.epub"), storyBook(), 0o644); err != nil {
		t.Fatal(err)
	}
	srv := httptest.NewServer(k.Routes())
	defer srv.Close()
	call := func(method, path string, body any) (int, map[string]any) {
		t.Helper()
		var rd io.Reader
		if body != nil {
			b, _ := json.Marshal(body)
			rd = bytes.NewReader(b)
		}
		req, _ := http.NewRequest(method, srv.URL+path, rd)
		res, err := http.DefaultClient.Do(req)
		if err != nil {
			t.Fatal(err)
		}
		defer res.Body.Close()
		var m map[string]any
		_ = json.NewDecoder(res.Body).Decode(&m)
		return res.StatusCode, m
	}
	if code, m := call("POST", "/api/pet/read", map[string]any{"path": "documents/Story.epub", "title": "A Story", "pages": 4, "minutes": 6, "percent": 40}); code != 200 || m["pages"] != 4.0 {
		t.Fatalf("read: %d %v", code, m)
	}
	if code, m := call("GET", "/api/pet/read", nil); code != 200 || m["pages"] != 4.0 || m["name"] != "Pip" {
		t.Fatalf("the page: %d %v", code, m)
	}
	if code, _ := call("POST", "/api/pet/read", map[string]any{"pages": -2}); code != 400 {
		t.Errorf("nonsense: %d", code)
	}
	if code, m := call("POST", "/api/pet/words", map[string]any{"add": map[string]any{"w": "lantern", "g": "a lamp with a case", "from": "A Story"}}); code != 200 || m["n"] != 1.0 {
		t.Fatalf("a word: %d %v", code, m)
	}
	if code, m := call("GET", "/api/pet/words?ask=1&seed=2", nil); code != 200 || len(m["words"].([]any)) != 1 || len(m["asks"].([]any)) != 0 {
		t.Fatalf("the words: %d %v", code, m)
	}
	if code, _ := call("POST", "/api/pet/words", map[string]any{"forget": "nosuch"}); code != 404 {
		t.Errorf("forget a word it has not: %d", code)
	}
	// who is who: after chapter one (the book's parts: its three chapters)
	q := "/api/pet/who?path=" + "documents%2FStory.epub"
	var m map[string]any
	code := 0
	for try := 0; try < 20; try++ {
		if code, m = call("GET", q+"&part=0&u=-1", nil); code != 200 || m["done"] == true {
			break
		}
	}
	if code != 200 || m["done"] != true {
		t.Fatalf("who: %d %v", code, m)
	}
	names := func(m map[string]any) string {
		var out []string
		for _, p := range m["people"].([]any) {
			out = append(out, p.(map[string]any)["name"].(string))
		}
		return strings.Join(out, ", ")
	}
	if got := names(m); !strings.Contains(got, "Elizabeth Bennet") || !strings.Contains(got, "Jane") || strings.Contains(got, "Wickham") || strings.Contains(got, "Mrs") {
		t.Errorf("after chapter one: %s", got)
	}
	first := m["people"].([]any)[0].(map[string]any)["first"].(map[string]any)
	if first["part"] != 0.0 || first["len"].(float64) <= 0 || first["text"] == "" {
		t.Errorf("where she was first met: %v", first)
	}
	if code, m = call("GET", q+"&part=2&u=-1", nil); code != 200 || !strings.Contains(names(m), "Wickham") {
		t.Errorf("at the end: %d %v", code, m)
	}
	// back at chapter two (an earlier place): nobody from chapter three
	if code, m = call("GET", q+"&part=1&u=-1", nil); code != 200 || strings.Contains(names(m), "Wickham") || !strings.Contains(names(m), "Mrs Bennet") {
		t.Errorf("back in chapter two: %d %s", code, names(m))
	}
	// a place that is none, a book that is none
	if code, _ = call("GET", q+"&part=99", nil); code != 404 {
		t.Errorf("part 99: %d", code)
	}
	if code, _ = call("GET", "/api/pet/who?path=documents%2FNone.epub&part=0", nil); code != 400 {
		t.Errorf("no such book: %d", code)
	}
	// the quiz about chapters one and two, and how it went
	if code, m = call("GET", q+"&part=1&u=-1&quiz=1&from=0&seed=4", nil); code != 200 || m["done"] != true {
		t.Fatalf("quiz: %d %v", code, m)
	}
	asks := m["quiz"].(map[string]any)["asks"].([]any)
	if len(asks) < 3 || m["people"] != nil {
		t.Fatalf("the questions: %v", m)
	}
	for _, a := range asks {
		x := a.(map[string]any)
		if x["where"].(map[string]any)["part"].(float64) > 1 {
			t.Errorf("a question from chapter three: %v", x)
		}
		if strings.Contains(fmt.Sprint(x["choices"]), "Wickham") || strings.Contains(fmt.Sprint(x["text"]), "Wickham") {
			t.Errorf("Wickham in a question about the first two chapters: %v", x)
		}
	}
	if code, m = call("POST", "/api/pet/who", map[string]any{"right": 3, "of": len(asks)}); code != 200 || m["leaves"] != 3.0 || m["say"] == "" {
		t.Errorf("the result: %d %v", code, m)
	}
	if code, _ = call("POST", "/api/pet/who", map[string]any{"right": 9, "of": 2}); code != 400 {
		t.Errorf("nine of two: %d", code)
	}
	// it is all in the backup, and gone with the pet
	if s := k.Pet.load(); s.Read == nil || s.Read.Pages != 4 || len(s.Read.Words) != 1 || s.Read.Quizzes != 1 {
		t.Errorf("kept: %+v", s.Read)
	}
	if _, err := k.Pet.do(petAsk{What: "goodbye", Sure: true}); err != nil {
		t.Fatal(err)
	}
	if code, _ = call("GET", "/api/pet/read", nil); code != 409 {
		t.Errorf("the page of a pet that moved away: %d", code)
	}
}
