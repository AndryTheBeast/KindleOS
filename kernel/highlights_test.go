package main

import (
	"encoding/json"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"
)

func TestParseClippingsSample(t *testing.T) {
	clips := parseClippings([]byte(sampleClippings), time.UTC)
	if len(clips) != 7 {
		for _, c := range clips {
			t.Logf("%s | %s | %q", c.Book, c.Loc, c.Text)
		}
		t.Fatalf("want 7 clips (duplicate merged, note attached, bookmark skipped), got %d", len(clips))
	}
	first := clips[0]
	if first.Book != "Meditations" || first.Author != "Marcus Aurelius" {
		t.Errorf("title/author: %q / %q", first.Book, first.Author)
	}
	if !strings.HasSuffix(first.Text, "your way of thinking.") {
		t.Errorf("the extended highlight should replace the short one, got %q", first.Text)
	}
	if first.Note != "Remember this on busy days." {
		t.Errorf("note not attached: %q", first.Note)
	}
	if first.Loc != "Location 610" {
		t.Errorf("loc: %q", first.Loc)
	}
	want := time.Date(2026, 11, 23, 21, 14, 40, 0, time.UTC).UnixMilli()
	if first.Added != want {
		t.Errorf("added: %d, want %d", first.Added, want)
	}
	walden := clips[2]
	if walden.Author != "Henry David Thoreau" {
		t.Errorf("'Thoreau, Henry David' should read 'Henry David Thoreau', got %q", walden.Author)
	}
	us := time.Date(2026, 11, 14, 16, 31, 2, 0, time.UTC).UnixMilli()
	if walden.Added != us {
		t.Errorf("US date: %d, want %d", walden.Added, us)
	}
	if clips[0].ID == "" || clips[0].ID == clips[1].ID {
		t.Error("ids must be set and distinct")
	}
	for _, c := range clips {
		if strings.Contains(c.Text, "\ufeff") || strings.HasPrefix(c.Book, "\ufeff") {
			t.Errorf("BOM left in %q", c.Book)
		}
	}
}

func TestParseClippingsEdgeCases(t *testing.T) {
	file := strings.ReplaceAll(
		"Old Book (Writer)\n- Highlight Loc. 1180-82 | Added on Friday, 4 March 2016 10:00:00\n\nfirst version\n==========\n"+
			"Old Book (Writer)\n- Highlight Loc. 1181-85 | Added on Friday, 4 March 2016 10:01:00\n\nsecond, longer version\n==========\n"+
			"A PDF (Some One)\n- Your Highlight on page 3 | Added on Friday, 4 March 2016 10:02:00\n\nthe whole sentence here\n==========\n"+
			"A PDF (Some One)\n- Your Highlight on page 3 | Added on Friday, 4 March 2016 10:03:00\n\nwhole sentence\n==========\n"+
			"A PDF (Some One)\n- Your Note on page 9 | Added on Friday, 4 March 2016 10:04:00\n\na note on its own\n==========\n"+
			"Mein Buch (Autorin)\n- Ihr Lesezeichen auf Seite 4 | Position 50 | Hinzugefügt am Freitag\n\n\n==========\n"+
			"Mein Buch (Autorin)\n- Ihre Markierung auf Seite 4 | Position 51-52 | Hinzugefügt am Freitag\n\nEin Satz.\n==========\n"+
			"No Author Here\n- Your Highlight Location 5 | Added on nonsense\n\nstill parsed\n==========\n"+
			"Broken entry without text\n==========\n",
		"\n", "\r\n") // Windows line endings, as the Kindle writes them
	clips := parseClippings([]byte(file), time.UTC)
	got := map[string]Clip{}
	for _, c := range clips {
		got[c.Text] = c
	}
	if len(clips) != 5 {
		for _, c := range clips {
			t.Logf("%s | %s | %s | %q", c.Book, c.Kind, c.Loc, c.Text)
		}
		t.Fatalf("want 5 clips, got %d", len(clips))
	}
	if _, ok := got["second, longer version"]; !ok {
		t.Error("Loc. 1180-82 and 1181-85 overlap: the newer one should win")
	}
	if c, ok := got["the whole sentence here"]; !ok || c.Loc != "Page 3" {
		t.Errorf("page-only duplicates keep the longer text and its page: %+v", c)
	}
	if c, ok := got["a note on its own"]; !ok || c.Kind != "note" {
		t.Errorf("a note with nothing to attach to stays as a note: %+v", c)
	}
	if c, ok := got["Ein Satz."]; !ok || c.Loc != "Location 51" || c.Book != "Mein Buch" {
		t.Errorf("German entry: %+v", c)
	}
	if c, ok := got["still parsed"]; !ok || c.Author != "" || c.Added != 0 || c.Book != "No Author Here" {
		t.Errorf("no author and an unknown date: %+v", c)
	}
	if a, b := clipRange("Location 1180-82"); a != 1180 || b != 1182 {
		t.Errorf("clipRange: %d-%d", a, b)
	}
}

func TestScheduleIntervals(t *testing.T) {
	today := "2026-12-15"
	var c hlCard
	steps := []struct {
		grade string
		ivl   int
		due   string
	}{
		{"good", 4, "2026-12-19"},
		{"good", 10, "2026-12-25"},
		{"good", 25, "2027-01-09"}, // 10 × 2.5
		{"again", 1, "2026-12-16"},
		{"good", 4, "2026-12-19"},  // back to the start after a lapse
		{"easy", 15, "2026-12-30"}, // 10 × 1.5
	}
	for i, s := range steps {
		var err error
		c, err = schedule(c, s.grade, today)
		if err != nil {
			t.Fatal(err)
		}
		if c.Ivl != s.ivl || c.Due != s.due {
			t.Errorf("step %d (%s): ivl %d due %s, want %d %s", i, s.grade, c.Ivl, c.Due, s.ivl, s.due)
		}
	}
	if c.Lapses != 1 || c.Ease != 2.45 || c.First != today || c.Last != today {
		t.Errorf("state: %+v", c)
	}
	if _, err := schedule(c, "maybe", today); err == nil {
		t.Error("an unknown grade must fail")
	}
	big := hlCard{Ivl: 300, Reps: 5, Ease: 3}
	big, _ = schedule(big, "easy", today)
	if big.Ivl != hlMaxInterval {
		t.Errorf("interval cap: %d", big.Ivl)
	}
	low := hlCard{Ease: 1.35}
	for i := 0; i < 3; i++ {
		low, _ = schedule(low, "again", today)
	}
	if low.Ease != 1.3 {
		t.Errorf("ease floor: %v", low.Ease)
	}
}

func TestQueueAndDaily(t *testing.T) {
	clips := parseClippings([]byte(sampleClippings), time.UTC)
	today := "2026-12-15"
	cards := map[string]hlCard{}

	due, fresh, reviewed := queue(clips, cards, today, 5)
	if len(due) != 0 || len(fresh) != 5 || reviewed != 0 {
		t.Fatalf("first day: due %d fresh %d reviewed %d", len(due), len(fresh), reviewed)
	}
	// review three new ones today: two more may join today, not five
	for _, c := range fresh[:3] {
		cards[c.ID], _ = schedule(cards[c.ID], "good", today)
	}
	_, fresh2, reviewed := queue(clips, cards, today, 5)
	if len(fresh2) != 2 || reviewed != 3 {
		t.Errorf("after 3 reviews: fresh %d reviewed %d", len(fresh2), reviewed)
	}
	// hidden ones never come back, due ones do
	cards[clips[0].ID] = hlCard{Hidden: true}
	cards[clips[1].ID] = hlCard{Due: "2026-12-10", Ivl: 4, Reps: 1, First: "2026-12-06", Last: "2026-12-06"}
	cards[clips[2].ID] = hlCard{Due: "2026-12-14", Ivl: 4, Reps: 1, First: "2026-12-10", Last: "2026-12-10"}
	due, fresh, _ = queue(clips, cards, today, 5)
	if len(due) != 2 || due[0].ID != clips[1].ID {
		t.Errorf("due cards, oldest first: %+v", due)
	}
	for _, c := range append(due, fresh...) {
		if c.ID == clips[0].ID {
			t.Error("a hidden highlight came back")
		}
	}

	d1 := daily(clips, cards, today)
	d2 := daily(clips, cards, today)
	if d1 == nil || d1.ID != d2.ID {
		t.Fatal("the daily highlight must be the same all day")
	}
	if d1.ID == clips[0].ID {
		t.Error("the daily highlight must skip hidden ones")
	}
	if n := len([]rune(d1.Text)); n > hlDailyMaxRune {
		t.Errorf("the daily pick should be short enough for the lockscreen: %d", n)
	}
	seen := map[string]bool{}
	for i := 0; i < 30; i++ {
		seen[daily(clips, cards, addDays(today, i)).ID] = true
	}
	if len(seen) < 3 {
		t.Errorf("the daily highlight should change from day to day, saw %d", len(seen))
	}
	// hiding a different highlight keeps the day's pick
	for _, c := range clips {
		if c.ID != d1.ID {
			more := map[string]hlCard{c.ID: {Hidden: true}}
			for k, v := range cards {
				more[k] = v
			}
			if d := daily(clips, more, today); d.ID != d1.ID {
				t.Errorf("hiding %q changed the highlight of the day", c.Text)
			}
		}
	}
	if daily(nil, cards, today) != nil {
		t.Error("no clips, no daily highlight")
	}
}

func TestHighlightsGradeAndHideRoundTrip(t *testing.T) {
	k := newTestKernel(t)
	k.Sim = true
	h := k.Highlights
	s := h.Summary()
	if !s.Sample || s.Found || s.Total != 7 || s.Fresh != 5 || s.Daily == nil {
		t.Fatalf("sample summary: %+v", s)
	}
	if s.Books[0].Book != "Frankenstein" {
		t.Errorf("books newest first: %+v", s.Books[0])
	}
	q := h.Queue()["cards"].([]clipView)
	if n := q[0].Next; n["again"] != 1 || n["good"] != 4 || n["easy"] != 6 {
		t.Errorf("a new card's grades should preview 1, 4 and 6 days: %v", n)
	}
	if _, err := h.Grade(q[0].ID, "good"); err != nil {
		t.Fatal(err)
	}
	if _, err := h.Grade("nope", "good"); err == nil {
		t.Error("grading an unknown id must fail")
	}
	if err := h.Hide(q[1].ID, true); err != nil {
		t.Fatal(err)
	}
	s = h.Summary()
	if s.Reviewed != 1 || s.Hidden != 1 || s.Fresh != 4 {
		t.Errorf("after one review and one hide: %+v", s)
	}
	for _, c := range h.List("") {
		if c.ID == q[0].ID && c.Due == "" {
			t.Error("the graded card has no due date")
		}
		if c.ID == q[1].ID && !c.Hidden {
			t.Error("the hidden card isn't marked")
		}
	}
	if n := len(h.List("Walden")); n != 2 {
		t.Errorf("Walden has 2 highlights, got %d", n)
	}
}

// Highlights made in KindleOS's own reader stand beside the clippings: in the
// list, by book, in the review, and a passage kept in both is there once.
func TestHighlightsOfOurOwnReader(t *testing.T) {
	k := newTestKernel(t)
	h := NewHighlights(k)
	docs := filepath.Join(k.userRoot(), "documents")
	if err := os.MkdirAll(docs, 0o755); err != nil {
		t.Fatal(err)
	}
	clip := "Walden (Henry David Thoreau)\n- Your Highlight on page 1 | Location 10-11 | Added on Monday, 23 November 2026 21:14:05\n\nSimplify, simplify.\n==========\n"
	if err := os.WriteFile(filepath.Join(docs, clippingsFile), []byte(clip), 0o644); err != nil {
		t.Fatal(err)
	}
	if got := len(h.List("")); got != 1 {
		t.Fatalf("%d clips before", got)
	}
	raw := `{"documents/walden.epub":{"title":"Walden","author":"Henry David Thoreau","l":[
		{"id":"b","p":2,"u":40,"n":9,"text":"the  pond ","note":" look ","name":"The Ponds","pct":41.7,"at":1800000000000},
		{"id":"a","p":0,"u":5,"n":19,"text":"Simplify, simplify.","pct":1.2,"at":1700000000000},
		{"id":"c","p":3,"u":1,"n":1,"text":"  ","pct":50,"at":1}]},
		"documents/No_title.epub":{"l":[{"id":"x","p":1,"u":0,"n":4,"text":"Four","pct":3,"at":5}]}}`
	if err := k.KV.Put("library", "highs", json.RawMessage(raw)); err != nil {
		t.Fatal(err)
	}
	l := h.List("Walden")
	if len(l) != 2 {
		t.Fatalf("%d of Walden: %+v", len(l), l)
	}
	pond := l[1]
	if l[0].Text != "Simplify, simplify." || l[0].Path == "" || pond.Note != "look" || pond.Loc != "The Ponds, 41%" || pond.At == nil || pond.At.P != 2 || pond.At.U != 40 || pond.At.N != 9 {
		t.Fatalf("list: %+v", l)
	}
	s := h.Summary()
	if s.Total != 3 || len(s.Books) != 2 || s.Books[0].Book != "Walden" || s.Books[0].Last != 1800000000000 {
		t.Fatalf("summary: %+v", s)
	}
	if s.Books[1].Book == "" {
		t.Fatal("a book without a title has no name")
	}
	if _, err := h.Grade(pond.ID, "good"); err != nil {
		t.Fatal(err)
	}
	if h.Find(pond.ID) == nil {
		t.Fatal("Find doesn't know it")
	}
}
