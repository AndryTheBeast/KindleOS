package main

// Reading hub: what you're reading, how far you are, your reading streak and
// when you'll finish, at your pace.
//
// Progress comes from two places on the Kindle:
//   - the stock reader's library database, /var/local/cc.db (Entries:
//     p_location, p_titles_0_nominal, p_percentFinished, p_lastAccess), read
//     with the firmware's sqlite3 tool so kosd needs no SQLite library;
//   - KindleOS's own reader (kv library/places, written by ui/js/apps/reader.js);
//   - KOReader's sidecars, <book>.sdr/metadata.<ext>.lua (percent_finished,
//     doc_props title and authors), for books read in KOReader.
//
// Every half hour the kernel notes each book's percentage for the day in kv
// reading/log ({ "2026-12-15": { "documents/x.epub": 42.5 } }, 120 days).
// A day "counts" for the streak when any book moved forward. Time to finish
// is the remaining percentage over the book's pace in the last 14 days.
//
// The simulator has no books: it shows sample books with a made-up history,
// generated on the fly and never stored.

import (
	"encoding/json"
	"errors"
	"math"
	"net/http"
	"os"
	"os/exec"
	"path/filepath"
	"regexp"
	"sort"
	"strconv"
	"strings"
	"sync"
	"time"

	"golang.org/x/text/unicode/norm"
)

const (
	readingLogDays = 120
	readingPace    = 14 // days of history used for "time to finish"
	ccDBPath       = "/var/local/cc.db"
)

type ReadingBook struct {
	Path     string  `json:"path"` // relative to the user storage, like documents/x.epub
	Title    string  `json:"title"`
	Author   string  `json:"author,omitempty"`
	Percent  float64 `json:"percent"`            // 0..100
	LastRead int64   `json:"lastRead,omitempty"` // unix ms
	Source   string  `json:"source"`             // kindleos | kindle | koreader | sample
	DaysLeft int     `json:"daysLeft,omitempty"` // 0: unknown (no pace yet)
	PerDay   float64 `json:"perDay,omitempty"`   // percent per day, last 14 days
	logged   string  // its path in the reading log, where that is another copy's
}

type readingDay struct {
	Date string  `json:"date"`
	Gain float64 `json:"gain"` // percentage points read that day, all books
}

type ReadingReport struct {
	Books     []ReadingBook `json:"books"`    // in progress, latest first
	Finished  []ReadingBook `json:"finished"` // 100%, latest first
	Days      []readingDay  `json:"days"`     // the last 28 days, oldest first
	Streak    int           `json:"streak"`
	Best      int           `json:"best"`
	ReadToday bool          `json:"readToday"`
	Sim       bool          `json:"sim,omitempty"`
	Sources   []string      `json:"sources"`        // where progress came from
	Gone      string        `json:"gone,omitempty"` // the book to go on with, that isn't there any more: just forgotten
}

type readingLog map[string]map[string]float64 // date → path → percent

type Reading struct {
	k        *Kernel
	mu       sync.Mutex
	lastScan time.Time
	books    []ReadingBook
	sources  []string
}

func NewReading(k *Kernel) *Reading { return &Reading{k: k} }

func (r *Reading) now() time.Time { return r.k.now() }

// ---- sources

var (
	koPercent = regexp.MustCompile(`\["percent_finished"\]\s*=\s*([0-9.eE+-]+)`)
	koTitle   = regexp.MustCompile(`\["title"\]\s*=\s*"((?:[^"\\]|\\.)*)"`)
	koAuthors = regexp.MustCompile(`\["authors"\]\s*=\s*"((?:[^"\\]|\\.)*)"`)
	koMeta    = regexp.MustCompile(`^metadata\.([A-Za-z0-9]+)\.lua$`)
)

// koreaderBooks reads KOReader's sidecars beside the books, in the folders given.
func koreaderBooks(userRoot string, folders ...string) []ReadingBook {
	var out []ReadingBook
	look := func(p string, d os.DirEntry, err error) error {
		if err != nil || !d.IsDir() || !strings.HasSuffix(d.Name(), ".sdr") {
			return nil
		}
		entries, _ := os.ReadDir(p)
		for _, e := range entries {
			m := koMeta.FindStringSubmatch(e.Name())
			if m == nil {
				continue
			}
			raw, err := os.ReadFile(filepath.Join(p, e.Name()))
			if err != nil {
				continue
			}
			pm := koPercent.FindSubmatch(raw)
			if pm == nil {
				continue
			}
			frac, err := strconv.ParseFloat(string(pm[1]), 64)
			if err != nil {
				continue
			}
			bookFile := strings.TrimSuffix(d.Name(), ".sdr") + "." + m[1]
			rel, _ := filepath.Rel(userRoot, filepath.Join(filepath.Dir(p), bookFile))
			b := ReadingBook{Path: filepath.ToSlash(rel), Percent: clampPct(frac * 100), Source: "koreader"}
			if t := koTitle.FindSubmatch(raw); t != nil {
				b.Title = luaUnquote(string(t[1]))
			}
			if a := koAuthors.FindSubmatch(raw); a != nil {
				b.Author = strings.ReplaceAll(luaUnquote(string(a[1])), "\n", ", ")
			}
			if info, err := e.Info(); err == nil {
				b.LastRead = info.ModTime().UnixMilli()
			}
			out = append(out, b)
		}
		return filepath.SkipDir
	}
	for _, f := range folders {
		_ = filepath.WalkDir(filepath.Join(userRoot, filepath.FromSlash(f)), look)
	}
	return out
}

func luaUnquote(s string) string {
	r := strings.NewReplacer(`\"`, `"`, `\\`, `\`, `\n`, "\n")
	return r.Replace(s)
}

// ccDB is the Kindle's own database of books.
func ccDB() string { return sysRoot + ccDBPath }

// kindleBooks reads the stock reader's progress from cc.db with sqlite3.
// Paths in cc.db are absolute (/mnt/us/documents/…); they are made relative
// to the user storage like everything else.
func kindleBooks(userRoot string) ([]ReadingBook, error) {
	sq, err := exec.LookPath("sqlite3")
	if err != nil {
		return nil, errors.New("sqlite3 not found")
	}
	if _, err := os.Stat(ccDB()); err != nil {
		return nil, err
	}
	const sep = "\x1f"
	query := "SELECT p_location, p_titles_0_nominal, p_percentFinished, p_lastAccess FROM Entries " +
		"WHERE p_type = 'Entry:Item' AND p_location IS NOT NULL AND p_lastAccess > 0 " +
		"ORDER BY p_lastAccess DESC LIMIT 60;"
	out, err := run(sq, "-readonly", "-batch", "-noheader", "-separator", sep, ccDB(), query)
	if err != nil {
		return nil, err
	}
	var books []ReadingBook
	for _, line := range strings.Split(out, "\n") {
		f := strings.Split(line, sep)
		if len(f) != 4 || f[0] == "" || crashNote.MatchString(f[0]) {
			continue
		}
		pct, _ := strconv.ParseFloat(f[2], 64)
		last, _ := strconv.ParseInt(f[3], 10, 64)
		rel, err := filepath.Rel(userRoot, f[0])
		if err != nil || strings.HasPrefix(rel, "..") {
			rel = strings.TrimPrefix(f[0], "/mnt/us/")
		}
		books = append(books, ReadingBook{
			Path: filepath.ToSlash(rel), Title: f[1], Percent: clampPct(pct),
			LastRead: last * 1000, Source: "kindle",
		})
	}
	return books, nil
}

func clampPct(v float64) float64 {
	if math.IsNaN(v) {
		return 0
	}
	return math.Round(math.Max(0, math.Min(100, v))*10) / 10
}

// mergeBooks keeps one entry per path, the most recently read one.
// ownBooks: the books read in KindleOS's own reader, as far as they were read.
func (r *Reading) ownBooks() []ReadingBook {
	places := map[string]struct {
		Pct    float64 `json:"pct"`
		At     int64   `json:"at"`
		Title  string  `json:"title"`
		Author string  `json:"author"`
	}{}
	_ = r.k.KV.GetInto("library", "places", &places)
	var out []ReadingBook
	for p, b := range places {
		if b.At <= 0 || p == "" {
			continue
		}
		// opened is begun, also on a book's first page
		out = append(out, ReadingBook{Path: p, Title: b.Title, Author: b.Author, Percent: max(0.1, clampPct(b.Pct)), LastRead: b.At, Source: "kindleos"})
	}
	return out
}

func mergeBooks(lists ...[]ReadingBook) []ReadingBook {
	by := map[string]ReadingBook{}
	for _, l := range lists {
		for _, b := range l {
			if cur, ok := by[b.Path]; !ok || b.LastRead > cur.LastRead {
				if b.Title == "" {
					b.Title = titleFromName(b.Path)
				}
				by[b.Path] = b
			}
		}
	}
	out := make([]ReadingBook, 0, len(by))
	for _, b := range by {
		out = append(out, b)
	}
	sort.Slice(out, func(i, j int) bool { return out[i].LastRead > out[j].LastRead })
	return out
}

// amazonCode is what Amazon ends its files' names with: "The Keeper
// of the Light-cdeKey_0123….pdf", "A Winter Story_FEDC….kfx" (32 signs), "The
// Hobbit_B000000000.azw". The Library's own reader of names (library.js,
// cleanTitle) leaves it out too.
var amazonCode = regexp.MustCompile(`([-_ ]+cdeKey)?[_ ]([0-9A-F]{32}|B0[0-9A-Z]{8})$`)

// nameWithoutCode is a book's file name as one reads it.
func nameWithoutCode(p string) string {
	base := amazonCode.ReplaceAllString(norm.NFC.String(strings.TrimSuffix(filepath.Base(p), filepath.Ext(p))), "") // (an accent as a sign of its own: one letter)
	return strings.Join(strings.Fields(strings.ReplaceAll(base, "_", " ")), " ")
}

// titleFromName turns "The_Hobbit - J. R. R. Tolkien.epub" into "The Hobbit".
func titleFromName(p string) string {
	base := nameWithoutCode(p)
	if i := strings.Index(base, " - "); i > 0 {
		base = base[:i]
	}
	return base
}

// ---- the log, streaks and pace (pure functions, tested)

// record notes today's percentage for each book; it reports whether the log
// changed. A percentage only goes up within a day (a quick look at an early
// page doesn't undo the day's reading). Days before the cutoff are dropped once
// there are more than that many of them: by the calendar alone, a clock that ran a
// year ahead for an hour took the whole log with it.
func (lg readingLog) record(today string, books []ReadingBook, cutoff string) bool {
	changed := false
	for _, b := range books {
		if b.Percent <= 0 {
			continue
		}
		day := lg[today]
		if day == nil {
			day = map[string]float64{}
			lg[today] = day
		}
		if cur, ok := day[b.Path]; !ok || b.Percent > cur {
			day[b.Path] = b.Percent
			changed = true
		}
	}
	if over := len(lg) - readingLogDays; over > 0 {
		dates := make([]string, 0, len(lg))
		for d := range lg {
			dates = append(dates, d)
		}
		sort.Strings(dates)
		for _, d := range dates[:over] {
			if d < cutoff {
				delete(lg, d)
				changed = true
			}
		}
	}
	return changed
}

// gains returns the percentage points read per day: for each book, the rise
// over its last value on an earlier day. A book's first appearance counts as
// no gain (we don't know when the earlier pages were read).
func (lg readingLog) gains() map[string]float64 {
	dates := make([]string, 0, len(lg))
	for d := range lg {
		dates = append(dates, d)
	}
	sort.Strings(dates)
	last := map[string]float64{}
	out := map[string]float64{}
	for _, d := range dates {
		for path, pct := range lg[d] {
			if prev, ok := last[path]; ok && pct > prev {
				out[d] += pct - prev
			}
			last[path] = pct
		}
	}
	return out
}

// streaks counts consecutive reading days. The current streak survives until
// today ends: if you haven't read yet today, it counts up to yesterday.
func streaks(gains map[string]float64, today time.Time) (current, best int, readToday bool) {
	read := func(t time.Time) bool { return gains[t.Format("2006-01-02")] > 0.05 }
	readToday = read(today)
	d := today
	if !readToday {
		d = d.AddDate(0, 0, -1)
	}
	for read(d) {
		current++
		d = d.AddDate(0, 0, -1)
	}
	dates := make([]string, 0, len(gains))
	for k, g := range gains {
		if g > 0.05 {
			dates = append(dates, k)
		}
	}
	sort.Strings(dates)
	run := 0
	var prev time.Time
	for _, s := range dates {
		t, err := time.Parse("2006-01-02", s)
		if err != nil {
			continue
		}
		if run > 0 && t.Sub(prev) <= 25*time.Hour { // the next calendar day (DST-safe)
			run++
		} else {
			run = 1
		}
		prev = t
		best = max(best, run)
	}
	best = max(best, current)
	return
}

// pace is a book's percentage per day over the last readingPace days, and
// the days left at that pace (0 when there's no pace yet).
func (lg readingLog) pace(path string, pct float64, today time.Time) (perDay float64, daysLeft int) {
	from := today.AddDate(0, 0, -readingPace).Format("2006-01-02")
	// the book's value just before the window (or its first value in it)
	dates := make([]string, 0, len(lg))
	for d := range lg {
		if _, ok := lg[d][path]; ok {
			dates = append(dates, d)
		}
	}
	sort.Strings(dates)
	start, startDate := -1.0, ""
	for _, d := range dates {
		if d <= from || start < 0 {
			start, startDate = lg[d][path], d
		}
		if d > from {
			break
		}
	}
	if start < 0 {
		return 0, 0
	}
	t0, err := time.Parse("2006-01-02", startDate)
	if err != nil {
		return 0, 0
	}
	if startDate < from {
		t0, _ = time.Parse("2006-01-02", from)
	}
	days := math.Max(1, math.Round(today.Sub(t0).Hours()/24))
	perDay = (pct - start) / days
	if perDay <= 0.05 || pct >= 100 {
		return 0, 0
	}
	return math.Round(perDay*10) / 10, int(math.Ceil((100 - pct) / perDay))
}

// ---- the report

func (r *Reading) log() readingLog {
	lg := readingLog{}
	_ = r.k.KV.GetInto("reading", "log", &lg)
	if lg == nil { // a stored null decodes to a nil map (a panic on the device, 2026-12-17)
		lg = readingLog{}
	}
	return lg
}

// scan reads the sources (at most once a minute) and updates the log.
func (r *Reading) scan(force bool) ([]ReadingBook, []string, readingLog) {
	r.mu.Lock()
	defer r.mu.Unlock()
	now := r.now()
	if r.k.Sim {
		books, lg := simReading(now)
		if own := r.ownBooks(); len(own) > 0 {
			return mergeBooks(books, own), []string{"sample", "kindleos"}, lg
		}
		return books, []string{"sample"}, lg
	}
	if force || time.Since(r.lastScan) > time.Minute || r.books == nil {
		var lists [][]ReadingBook
		r.sources = nil
		if kb, err := kindleBooks(r.k.userRoot()); err == nil {
			lists = append(lists, kb)
			r.sources = append(r.sources, "kindle")
		}
		if ko := koreaderBooks(r.k.userRoot(), r.k.bookRoots()...); len(ko) > 0 {
			lists = append(lists, ko)
			r.sources = append(r.sources, "koreader")
		}
		if own := r.ownBooks(); len(own) > 0 {
			lists = append(lists, own)
			r.sources = append(r.sources, "kindleos")
		}
		r.books = mergeBooks(lists...)
		r.lastScan = time.Now()
	}
	lg := r.log()
	cutoff := now.AddDate(0, 0, -readingLogDays).Format("2006-01-02")
	if lg.record(now.Format("2006-01-02"), r.books, cutoff) {
		if raw, err := json.Marshal(lg); err == nil {
			_ = r.k.KV.Put("reading", "log", raw)
		}
	}
	return r.books, r.sources, lg
}

func (r *Reading) Report() ReadingReport {
	rep, _ := r.reportLog()
	return rep
}

// reportLog is the report and the days it was reckoned from (the Companion's
// streak forgives a day off: petread.go).
func (r *Reading) reportLog() (ReadingReport, readingLog) {
	books, sources, lg := r.scan(false)
	now := r.now()
	rep := ReadingReport{Books: []ReadingBook{}, Finished: []ReadingBook{}, Sim: r.k.Sim, Sources: sources}
	if rep.Sources == nil {
		rep.Sources = []string{}
	}
	one, had := r.k.shelfNames(), map[string]bool{}
	for _, b := range books {
		// (what KindleOS doesn't read itself, a book of Amazon's library, is not offered to go on
		// with: nothing here opens it any more. Its reading days still count: the log has them.)
		if !r.k.readsBook(b.Path) {
			continue
		}
		// A book that lies in two folders is one book here too, as in the Library: the copy read last says
		// how far it is, under the Library's own path. (Of the owner's 32 books 19 were counted twice: "30 in
		// progress", and the rows in the list knew nothing of it; 29 Dec 2026.)
		b.PerDay, b.DaysLeft = lg.pace(b.Path, b.Percent, now)
		if p := one[b.Path]; p != "" {
			b.logged, b.Path = b.Path, p
		}
		if had[b.Path] {
			continue
		}
		had[b.Path] = true
		if b.Percent >= 99.5 {
			b.Percent, b.PerDay, b.DaysLeft = 100, 0, 0
			rep.Finished = append(rep.Finished, b)
			continue
		}
		// (one that isn't there any more is no book to go on with; the simulator's samples never were)
		if b.Percent <= 0 || b.Source != "sample" && r.k.bookGone(b.Path) {
			continue
		}
		rep.Books = append(rep.Books, b)
	}
	g := lg.gains()
	for i := 27; i >= 0; i-- {
		d := now.AddDate(0, 0, -i).Format("2006-01-02")
		rep.Days = append(rep.Days, readingDay{Date: d, Gain: math.Round(g[d]*10) / 10})
	}
	rep.Streak, rep.Best, rep.ReadToday = streaks(g, now)
	return rep, lg
}

// Run keeps the log current every half hour, so days with reading are caught
// even if the hub isn't opened.
func (r *Reading) Run() {
	if r.k.Sim {
		return
	}
	time.Sleep(3 * time.Minute)
	for {
		r.scan(true)
		r.k.HabitsAuto() // a reading habit ticks itself
		time.Sleep(30 * time.Minute)
	}
}

func (k *Kernel) readingRoutes(mux *routeMux) {
	mux.HandleFunc("/api/reading", func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodGet {
			writeErr(w, 405, errors.New("GET only"))
			return
		}
		gone := k.forgetGoneBook()
		rep := k.Reading.Report()
		rep.Gone = gone
		writeJSON(w, rep)
	})
}

// ---- simulator samples

// simReading makes three books in progress and one finished, with a 40-day
// history: steady reading, two skipped days, a six-day streak up to today.
func simReading(now time.Time) ([]ReadingBook, readingLog) {
	day := func(n int) time.Time { return now.AddDate(0, 0, -n) }
	ms := func(t time.Time) int64 { return t.UnixMilli() }
	books := []ReadingBook{
		{Path: "documents/The Left Hand of Darkness - Ursula K. Le Guin.epub", Title: "The Left Hand of Darkness", Author: "Ursula K. Le Guin", Source: "sample"},
		{Path: "documents/Meditations - Marcus Aurelius.azw3", Title: "Meditations", Author: "Marcus Aurelius", Source: "sample"},
		{Path: "documents/A Brief History of Time - Stephen Hawking.epub", Title: "A Brief History of Time", Author: "Stephen Hawking", Source: "sample"},
		{Path: "documents/The Hobbit - J. R. R. Tolkien.epub", Title: "The Hobbit", Author: "J. R. R. Tolkien", Source: "sample"},
	}
	lg := readingLog{}
	put := func(n int, i int, pct float64) {
		d := day(n).Format("2006-01-02")
		if lg[d] == nil {
			lg[d] = map[string]float64{}
		}
		lg[d][books[i].Path] = pct
	}
	// The Hobbit: read from 40 to 26 days ago, finished
	for n, p := 40, 4.0; n >= 26; n-- {
		put(n, 3, math.Min(100, p))
		p += 7
	}
	// The Left Hand of Darkness: started 24 days ago, ~2.4%/day, skipping
	// days 9 and 6 ago, so today's streak is six days (today included)
	pct := 2.0
	for n := 24; n >= 0; n-- {
		if n == 9 || n == 6 {
			continue
		}
		if n != 24 {
			pct += 2.4
		}
		put(n, 0, pct)
	}
	// Meditations: dipped into now and then
	for _, n := range []int{20, 15, 11, 3} {
		put(n, 1, float64(40-n)*0.9)
	}
	// A Brief History of Time: opened yesterday
	put(1, 2, 3)

	last := map[string]int{}
	// whole days between dates, midnight to midnight (from now itself it
	// would round up after noon)
	today := time.Date(now.Year(), now.Month(), now.Day(), 0, 0, 0, 0, now.Location())
	for d, m := range lg {
		t, _ := time.ParseInLocation("2006-01-02", d, now.Location())
		n := int(math.Round(today.Sub(t).Hours() / 24))
		for p := range m {
			if v, ok := last[p]; !ok || n < v {
				last[p] = n
			}
		}
	}
	for i := range books {
		n := last[books[i].Path]
		d := day(n)
		books[i].LastRead = ms(time.Date(d.Year(), d.Month(), d.Day(), 21, 30-i*7, 0, 0, d.Location()))
		if n == 0 && books[i].LastRead > ms(now) {
			books[i].LastRead = ms(now.Add(-40 * time.Minute))
		}
		books[i].Percent = lg[d.Format("2006-01-02")][books[i].Path]
	}
	return mergeBooks(books), lg
}
