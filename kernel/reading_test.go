package main

import (
	"encoding/json"
	"fmt"
	"os"
	"path/filepath"
	"testing"
	"time"
)

func day(s string) time.Time {
	t, _ := time.Parse("2006-01-02", s)
	return t
}

func TestReadingGainsAndStreaks(t *testing.T) {
	lg := readingLog{
		"2026-12-01": {"a": 10},             // first sight: no gain
		"2026-12-02": {"a": 15},             // +5
		"2026-12-03": {"a": 20, "b": 50},    // +5, b first sight
		"2026-12-05": {"a": 20, "b": 55},    // +5 (gap on the 4th breaks the run)
		"2026-12-06": {"a": 22},             // +2
		"2026-12-07": {"a": 22.02, "b": 55}, // too small to count
	}
	g := lg.gains()
	want := map[string]float64{"2026-12-02": 5, "2026-12-03": 5, "2026-12-05": 5, "2026-12-06": 2}
	for d, v := range want {
		if g[d] != v {
			t.Fatalf("gain on %s = %v, want %v (all: %v)", d, g[d], v, g)
		}
	}
	if g["2026-12-01"] != 0 {
		t.Fatal("a book's first appearance must not count as reading")
	}
	// on the 7th nothing real was read yet: the streak still counts to the 6th
	cur, best, today := streaks(g, day("2026-12-07"))
	if cur != 2 || best != 2 || today {
		t.Fatalf("streak %d best %d today %v, want 2 2 false", cur, best, today)
	}
	// a day later with nothing read, the streak is over
	cur, _, _ = streaks(g, day("2026-12-08"))
	if cur != 0 {
		t.Fatalf("streak should have ended, got %d", cur)
	}
	// reading on the 7th extends it and counts today
	lg["2026-12-07"]["a"] = 30
	cur, best, today = streaks(lg.gains(), day("2026-12-07"))
	if cur != 3 || best != 3 || !today {
		t.Fatalf("streak %d best %d today %v, want 3 3 true", cur, best, today)
	}
}

func TestReadingRecordNeverGoesBackWithinADay(t *testing.T) {
	lg := readingLog{"2025-08-01": {"old": 5}}
	for i := 1; i < readingLogDays; i++ {
		lg[time.Date(2025, 11, 1, 12, 0, 0, 0, time.UTC).AddDate(0, 0, i).Format("2006-01-02")] = map[string]float64{"old": 6}
	}
	b := []ReadingBook{{Path: "a", Percent: 40}, {Path: "unread", Percent: 0}}
	if !lg.record("2026-12-07", b, "2026-09-01") {
		t.Fatal("first record should change the log")
	}
	if _, ok := lg["2025-08-01"]; ok || len(lg) != readingLogDays {
		t.Fatal("with more days than it keeps, those before the cutoff should be dropped")
	}
	if _, ok := lg["2026-12-07"]["unread"]; ok {
		t.Fatal("books at 0% aren't recorded")
	}
	b[0].Percent = 12 // flipped back to the table of contents
	if lg.record("2026-12-07", b, "2026-09-01") || lg["2026-12-07"]["a"] != 40 {
		t.Fatalf("a lower value the same day must not replace the high one: %v", lg)
	}
}

func TestReadingPace(t *testing.T) {
	lg := readingLog{}
	for i := 0; i <= 20; i++ {
		d := day("2026-12-01").AddDate(0, 0, i).Format("2006-01-02")
		lg[d] = map[string]float64{"a": 10 + float64(i)*2} // 2% a day
	}
	perDay, left := lg.pace("a", 50, day("2026-12-21"))
	if perDay != 2 || left != 25 {
		t.Fatalf("pace %v/day, %d days left; want 2 and 25", perDay, left)
	}
	// a book only seen today has no pace yet
	lg["2026-12-21"]["new"] = 3
	if p, l := lg.pace("new", 3, day("2026-12-21")); p != 0 || l != 0 {
		t.Fatalf("new book: %v %d", p, l)
	}
	// a book started 4 days ago uses those 4 days, not 14
	for i, pct := range []float64{1, 5, 9, 13, 17} {
		lg[day("2026-12-17").AddDate(0, 0, i).Format("2006-01-02")]["c"] = pct
	}
	if p, l := lg.pace("c", 17, day("2026-12-21")); p != 4 || l != 21 {
		t.Fatalf("recent book: %v/day %d days, want 4 and 21", p, l)
	}
}

func TestKOReaderSidecars(t *testing.T) {
	root := t.TempDir()
	sdr := filepath.Join(root, "documents", "Sci-Fi", "Dune_-_Frank Herbert.sdr")
	if err := os.MkdirAll(sdr, 0o755); err != nil {
		t.Fatal(err)
	}
	lua := `-- we can read Lua syntax here!
return {
    ["doc_props"] = {
        ["authors"] = "Frank Herbert",
        ["title"] = "Dune \"Messiah\" edition",
    },
    ["percent_finished"] = 0.4237,
    ["summary"] = { ["status"] = "reading" },
}`
	if err := os.WriteFile(filepath.Join(sdr, "metadata.epub.lua"), []byte(lua), 0o644); err != nil {
		t.Fatal(err)
	}
	// a sidecar without progress is ignored
	_ = os.MkdirAll(filepath.Join(root, "documents", "x.sdr"), 0o755)
	_ = os.WriteFile(filepath.Join(root, "documents", "x.sdr", "metadata.pdf.lua"), []byte(`return {}`), 0o644)

	got := koreaderBooks(root, "documents")
	if len(got) != 1 {
		t.Fatalf("found %d books, want 1: %+v", len(got), got)
	}
	b := got[0]
	if b.Path != "documents/Sci-Fi/Dune_-_Frank Herbert.epub" || b.Percent != 42.4 || b.Title != `Dune "Messiah" edition` || b.Author != "Frank Herbert" || b.Source != "koreader" {
		t.Fatalf("got %+v", b)
	}
}

func TestMergeBooksKeepsLatestAndNamesUntitled(t *testing.T) {
	m := mergeBooks(
		[]ReadingBook{{Path: "documents/The_Hobbit - J. R. R. Tolkien.epub", Percent: 10, LastRead: 100, Source: "kindle"}},
		[]ReadingBook{{Path: "documents/The_Hobbit - J. R. R. Tolkien.epub", Percent: 30, LastRead: 200, Source: "koreader"}},
	)
	if len(m) != 1 || m[0].Percent != 30 || m[0].Title != "The Hobbit" {
		t.Fatalf("got %+v", m)
	}
}

// Amazon ends its files' names with a code of its own.
func TestTitleFromName(t *testing.T) {
	for name, want := range map[string]string{
		"documents/The_Hobbit - J. R. R. Tolkien.epub":                              "The Hobbit",
		"documents/The Lamp Code-cdeKey_0123456789ABCDEF0123456789ABCDEF.pdf":       "The Lamp Code",
		"documents/Diary #2-cdeKey_00112233445566778899AABBCCDDEEFF.pdf":            "Diary #2",
		"documents/A Winter Story - Ada Finch_FEDCBA9876543210FEDCBA9876543210.kfx": "A Winter Story",
		"documents/The Hobbit_B000000000.azw":                                       "The Hobbit",
		"documents/LAMP - A Songbook_0123.pdf":                                      "LAMP",
		"documents/B000000000.azw":                                                  "B000000000", // nothing else to call it by
		"documents/Robo\u0301tica-cdeKey_0F1E2D3C4B5A69788796A5B4C3D2E1F0.pdf":      "Robótica",   // written with an accent of its own
		"documents/Report_2026.txt":                                                 "Report 2026",
		"documents/Matemática-cdeKey_0F1E2D3C4B5A69788796A5B4C3D2E1F1.pdf":          "Matemática",
	} {
		if got := titleFromName(name); got != want {
			t.Errorf("%s: %q, not %q", name, got, want)
		}
	}
}

func TestSimReadingReport(t *testing.T) {
	k := newTestKernel(t)
	rep := k.Reading.Report()
	if !rep.Sim || len(rep.Books) != 3 || len(rep.Finished) != 1 || len(rep.Days) != 28 {
		t.Fatalf("sim report: %d in progress, %d finished, %d days", len(rep.Books), len(rep.Finished), len(rep.Days))
	}
	if rep.Streak != 6 || !rep.ReadToday {
		t.Fatalf("sim streak %d (today %v), want 6 and true", rep.Streak, rep.ReadToday)
	}
	if rep.Books[0].Title != "The Left Hand of Darkness" || rep.Books[0].DaysLeft == 0 {
		t.Fatalf("latest book %+v", rep.Books[0])
	}
	// the simulator never writes its samples into the user's data
	if raw, err := k.KV.Get("reading", "log"); err == nil && len(raw) > 0 && string(raw) != "null" {
		t.Fatalf("sim wrote a reading log: %s", raw)
	}
}

// A stored null (found on the Kindle) must not leave the log nil: recording
// into it panicked and took kosd down 3 minutes after every start.
func TestReadingLogStoredNull(t *testing.T) {
	k := newTestKernel(t)
	_ = k.KV.Put("reading", "log", json.RawMessage(`null`))
	lg := k.Reading.log()
	if lg == nil {
		t.Fatal("the log is nil")
	}
	if !lg.record("2026-12-17", []ReadingBook{{Path: "a", Percent: 12}}, "2026-11-01") {
		t.Fatal("nothing recorded")
	}
}

// keep logs a panicking worker and starts it again; a worker that returns is done.
func TestKeepRestartsAPanickingWorker(t *testing.T) {
	old := keepPause
	keepPause = time.Millisecond
	defer func() { keepPause = old }()
	runs := 0
	keep("test", func() {
		runs++
		if runs < 3 {
			var m map[string]int
			m["x"] = 1 // the same panic as on the device
		}
	})
	if runs != 3 {
		t.Fatalf("ran %d times", runs)
	}
}

// A book in two folders is one book in the report too, as far as the copy read last, under the
// path that the Library shows; its pace comes from the days of the copy that was read.
func TestReadingOneOfTwoCopies(t *testing.T) {
	k := newTestKernel(t)
	was := sysRoot
	sysRoot, k.Sim = t.TempDir(), false
	defer func() { sysRoot, k.Sim = was, true }()
	same, other := fmt.Sprintf(fb2Of, "The lamp"), fmt.Sprintf(fb2Of, "Another one")
	side := func(f float64) string { return fmt.Sprintf(`return { ["percent_finished"] = %v, }`, f) }
	putBooks(t, k, map[string]string{
		"documents/lamp.fb2": same, "eBooks/lamp.fb2": same, "eBooks/other.fb2": other,
		"documents/lamp.sdr/metadata.fb2.lua": side(0.4), "eBooks/lamp.sdr/metadata.fb2.lua": side(0.1), "eBooks/other.sdr/metadata.fb2.lua": side(0.2),
	})
	now := time.Now()
	for i, p := range []string{"eBooks/lamp", "eBooks/other", "documents/lamp"} { // documents' was read last
		at := now.Add(time.Duration(i-3) * time.Minute)
		if err := os.Chtimes(filepath.Join(k.userRoot(), filepath.FromSlash(p)+".sdr", "metadata.fb2.lua"), at, at); err != nil {
			t.Fatal(err)
		}
	}
	lg := readingLog{}
	for i := 5; i > 0; i-- {
		lg[now.AddDate(0, 0, -i).Format("2006-01-02")] = map[string]float64{"documents/lamp.fb2": 40 - 4*float64(i)}
	}
	raw, _ := json.Marshal(lg)
	_ = k.KV.Put("reading", "log", raw)
	rep := k.Reading.Report()
	if len(rep.Books) != 2 || rep.Books[0].Path != "eBooks/lamp.fb2" || rep.Books[0].Percent != 40 || rep.Books[0].logged != "documents/lamp.fb2" || rep.Books[1].Path != "eBooks/other.fb2" {
		t.Fatalf("%+v", rep.Books)
	}
	if rep.Books[0].PerDay == 0 {
		t.Error("the days it was read are forgotten")
	}
	// read to its end, it is finished, and no other copy keeps it in progress
	putBooks(t, k, map[string]string{"documents/lamp.sdr/metadata.fb2.lua": side(1)})
	k.Reading.lastScan = time.Time{}
	if rep = k.Reading.Report(); len(rep.Finished) != 1 || rep.Finished[0].Path != "eBooks/lamp.fb2" || len(rep.Books) != 1 {
		t.Fatalf("finished %+v, in progress %+v", rep.Finished, rep.Books)
	}
}
