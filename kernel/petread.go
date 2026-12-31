package main

import (
	"errors"
	"net/http"
	"regexp"
	"sort"
	"strconv"
	"strings"
	"time"

	"github.com/AndryTheBeast/KindleOS/kernel/bookread"
)

// Reading together (item 75, part 5). The pet is its owner's reading
// companion: it counts the pages and minutes read with it, keeps a streak
// that forgives a day off, writes itself a note about each finished book,
// collects the words that were looked up and asks them later, knows who is
// who up to the page reached (bookwho.go), asks about a chapter from the
// book's own text (bookquiz.go) and has an idea for the next book.
//
// Nothing of it runs by itself: KindleOS's reader says what was read
// (/api/pet/read), and everything else is reckoned when it is looked at. Books
// read in the Kindle's own reader or in KOReader count for the streak and for
// "finished" through the reading log (reading.go). Nothing leaves the Kindle.

const (
	petReadDays    = 120 // days of minutes that are kept
	petBooksMost   = 200 // finished books it has a note about
	petWordsMost   = 300
	petWordLen     = 48
	petMeaningLen  = 220
	petRestEvery   = 7  // one day without reading is forgiven in so many
	petReadPost    = 60 // pages one report can have (the reader reports every ten)
	petReadPostMin = 180
	petWordKnown   = 3 // answered right so often, a word is known
	petWordRound   = 5
)

type petReadBook struct {
	Path   string `json:"path,omitempty"`
	Title  string `json:"title"`
	Author string `json:"author,omitempty"`
	At     int64  `json:"at"`
	Days   int    `json:"days,omitempty"` // from its first page to its last, when that is known
	Note   string `json:"note"`           // what the pet wrote about it, then, and for good
}

type petKeptWord struct {
	W     string `json:"w"`
	G     string `json:"g"`              // what it means
	From  string `json:"from,omitempty"` // the book it stood in
	At    int64  `json:"at"`
	Asked int    `json:"asked,omitempty"`
	Right int    `json:"right,omitempty"`
	Card  bool   `json:"card,omitempty"` // it is a flashcard too
}

type petBookNow struct {
	Path    string  `json:"path"`
	Title   string  `json:"title"`
	Author  string  `json:"author,omitempty"`
	Percent float64 `json:"percent"`
	Left    int     `json:"left,omitempty"` // minutes to its end at the owner's pace
	At      int64   `json:"at"`
}

// petReading is what a pet keeps of reading together.
type petReading struct {
	Pages   int            `json:"pages,omitempty"`
	Minutes int            `json:"minutes,omitempty"`
	Days    map[string]int `json:"days,omitempty"` // day → minutes
	Books   []petReadBook  `json:"books,omitempty"`
	Words   []petKeptWord  `json:"words,omitempty"`
	Quizzes int            `json:"quizzes,omitempty"`
	Right   int            `json:"right,omitempty"`
	Asked   int            `json:"asked,omitempty"`
	Book    *petBookNow    `json:"book,omitempty"`  // the one last read in KindleOS's own reader
	Level   int            `json:"level,omitempty"` // the last level it has told its owner about
	Deck    string         `json:"deck,omitempty"`  // the deck in Flashcards its words go to
}

// petReadLevels: what it is called after so many pages together.
var petReadLevels = []struct {
	Pages int    `json:"pages"`
	Name  string `json:"name"`
}{{0, "New to books"}, {20, "Page-turner"}, {100, "Chapter-chaser"}, {300, "Bookworm"}, {1000, "Shelf-climber"}, {3000, "Librarian"}, {10000, "Keeper of the library"}}

func petReadLevel(pages int) int {
	n := 0
	for i, l := range petReadLevels {
		if pages >= l.Pages {
			n = i
		}
	}
	return n
}

func (r *petReading) tidy(t time.Time) {
	if r.Pages < 0 {
		r.Pages = 0
	}
	if r.Minutes < 0 {
		r.Minutes = 0
	}
	cut := "" // (read from the store, nobody knows the pet's day: the old days go when it reads next)
	if !t.IsZero() {
		cut = t.AddDate(0, 0, -petReadDays).Format(petDay)
	}
	for d, m := range r.Days {
		if _, err := time.Parse(petDay, d); err != nil || d < cut || m <= 0 {
			delete(r.Days, d)
		}
	}
	if n := len(r.Books); n > petBooksMost {
		r.Books = r.Books[n-petBooksMost:]
	}
	if n := len(r.Words); n > petWordsMost {
		r.Words = r.Words[n-petWordsMost:]
	}
	if r.Level < 0 || r.Level >= len(petReadLevels) {
		r.Level = 0
	}
}

// petStreak counts the days in a row with reading, back from today. A day
// that is not over does not break it, and one day off in petRestEvery is
// forgiven when there was reading on the day before it: days is how many were
// read, forgiven how many were let go.
func petStreak(read func(day string) bool, today time.Time) (days, forgiven int, readToday bool) {
	readToday = read(today.Format(petDay))
	n := 0
	if !readToday {
		n = 1
	}
	lastGap := -petRestEvery
	for ; n < 3660; n++ {
		if read(today.AddDate(0, 0, -n).Format(petDay)) {
			days++
			continue
		}
		// (n counts back: the gap forgiven before this one is the later day)
		if days > 0 && n-lastGap >= petRestEvery && read(today.AddDate(0, 0, -n-1).Format(petDay)) {
			forgiven++
			lastGap = n
			continue
		}
		break
	}
	return days, forgiven, readToday
}

func clipRunes(s string, n int) string {
	s = strings.Join(strings.Fields(s), " ")
	if rs := []rune(s); len(rs) > n {
		cut := n - 1
		for cut > n-24 && cut > 0 && rs[cut] != ' ' {
			cut--
		}
		if cut <= 0 || rs[cut] != ' ' {
			cut = n - 1
		}
		return strings.TrimRight(string(rs[:cut]), " ,;:.") + "\u2026"
	}
	return s
}

// petBookNote is what it writes about a finished book: once, and then it
// stands as it was written.
func petBookNote(owner string, b petReadBook) string {
	who := "We"
	if owner != "" {
		who = owner + " and I"
	}
	out := who + " finished \u201C" + b.Title + "\u201D"
	if b.Author != "" {
		out += " by " + b.Author
	}
	out += "."
	switch {
	case b.Days == 1:
		out += " In a single day."
	case b.Days > 1:
		out += " " + strconv.Itoa(b.Days) + " days from the first page to the last."
	}
	ends := []string{"I liked the last page best.", "I am going to miss everybody in it.", "I want to hear it again one day.",
		"The ending was not what I expected.", "I kept the best sentence for myself.", "It was good company."}
	if b.Days > 30 {
		ends = []string{"It was a long one, and we did it.", "A whole season of evenings went into it."}
	} else if b.Days > 0 && b.Days <= 3 {
		ends = append(ends, "That went fast.", "We could not put it down.")
	}
	h := 0
	for _, r := range b.Title {
		h = h*31 + int(r)
	}
	if h < 0 {
		h = -h
	}
	return out + " " + ends[h%len(ends)]
}

func (r *petReading) has(path, title string) bool {
	for _, b := range r.Books {
		if (path != "" && b.Path == path) || (b.Path == "" && b.Title == title) {
			return true
		}
	}
	return false
}

func (p *petKeeper) owner() string {
	if p.k == nil || p.k.Settings == nil {
		return ""
	}
	// ("owner" is Settings › Name & device. It read "userName", which no page
	// ever writes: a finished book's note never had the owner's name in it.)
	o := strings.Join(strings.Fields(p.k.Settings.String("owner")), " ")
	if len([]rune(o)) > petOwnerMost {
		return ""
	}
	return o
}

// finish notes a finished book, with how long it took by the reading log.
// (logged: its path there, when another copy of it was read.)
func (p *petKeeper) finish(s *petState, t time.Time, path, logged, title, author string, lg readingLog) bool {
	if title == "" || s.Read.has(path, title) {
		return false
	}
	b := petReadBook{Path: path, Title: clipRunes(title, 120), Author: clipRunes(author, 80), At: t.UnixMilli()}
	first := ""
	if logged == "" {
		logged = path
	}
	for d, m := range lg {
		if _, ok := m[logged]; ok && (first == "" || d < first) {
			first = d
		}
	}
	if d0, err := time.ParseInLocation(petDay, first, t.Location()); err == nil && path != "" {
		if b.Days = int(t.Sub(d0).Hours()/24) + 1; b.Days < 1 {
			b.Days = 1
		}
	}
	b.Note = petBookNote(p.owner(), b)
	s.Read.Books = append(s.Read.Books, b)
	return true
}

// petReadIn is what KindleOS's reader says after some pages.
type petReadIn struct {
	Path    string  `json:"path"`
	Title   string  `json:"title"`
	Author  string  `json:"author"`
	Pages   int     `json:"pages"`
	Minutes float64 `json:"minutes"`
	Percent float64 `json:"percent"`
	Left    int     `json:"left"`
}

// report is what the Kindle knows about its owner's reading, in every reader.
func (p *petKeeper) report() (ReadingReport, readingLog) {
	if p.rep != nil {
		return p.rep()
	}
	if p.k == nil || p.k.Reading == nil || p.k.KV == nil {
		return ReadingReport{}, readingLog{}
	}
	return p.k.Reading.reportLog()
}

// readWith adds what was read. It answers with what the pet has to say to a
// chapter's end, when the reader wants a word for it.
func (p *petKeeper) readWith(in petReadIn) (map[string]any, error) {
	p.mu.Lock()
	defer p.mu.Unlock()
	s, t := p.load(), p.now()
	if s == nil || s.Hatched == 0 || s.hatching(t) {
		return nil, petErr(409, "There is nobody to read with yet.")
	}
	p.live(s, t)
	if s.Read == nil {
		s.Read = &petReading{}
	}
	r := s.Read
	pages, mins := in.Pages, int(in.Minutes+0.5)
	if pages < 0 || mins < 0 || in.Percent < 0 || in.Percent > 100.5 {
		return nil, petErr(400, "That is no reading.")
	}
	if pages > petReadPost {
		pages = petReadPost
	}
	if mins > petReadPostMin {
		mins = petReadPostMin
	}
	was := petReadLevel(r.Pages)
	r.Pages += pages
	r.Minutes += mins
	if mins > 0 {
		if r.Days == nil {
			r.Days = map[string]int{}
		}
		r.Days[t.Format(petDay)] += mins
	}
	if mins >= 5 { // read to for a while: it grows up from that too
		if s.Care == nil {
			s.Care = map[string]int{}
		}
		s.Care["read"]++
		s.Close = fall(s.Close, float64(min(mins, 20))*0.3)
	}
	title := clipRunes(in.Title, 120)
	done := false
	if p.struck("book") { // (struck out of what it knows: it reads along, and keeps no book's name)
		r.Book = nil
	} else if in.Path != "" && title != "" {
		r.Book = &petBookNow{Path: in.Path, Title: title, Author: clipRunes(in.Author, 80), Percent: in.Percent, Left: max(0, in.Left), At: t.UnixMilli()}
		if in.Percent >= 99.5 {
			_, lg := p.report()
			done = p.finish(s, t, in.Path, "", title, in.Author, lg)
		}
	}
	r.tidy(t)
	if err := p.save(s); err != nil {
		return nil, err
	}
	now := petReadLevel(r.Pages)
	out := map[string]any{"pages": r.Pages, "minutes": r.Minutes, "level": petReadLevels[now].Name, "finished": done}
	if now > was {
		out["levelUp"] = true
	}
	return out, nil
}

// readingNews is said at a look into its room: a new level, once.
func (p *petKeeper) readingNews(s *petState, t time.Time) bool {
	if s.Read == nil || s.Hatched == 0 || s.Bed != 0 || s.Bath != 0 {
		return false
	}
	now := petReadLevel(s.Read.Pages)
	if now <= s.Read.Level {
		return false
	}
	s.Read.Level = now
	if s.SayUntil < t.UnixMilli() && !s.newsWaits() { // nothing else is being said, or waits to be
		l := petReadLevels[now]
		s.Say = s.Name + " is a " + l.Name + " now: " + strconv.Itoa(l.Pages) + " pages together."
		s.SayUntil = t.Add(petSaying).UnixMilli()
	}
	return true
}

// petNextBook is its idea for the next one.
type petNextBook struct {
	Path   string `json:"path"`
	Title  string `json:"title"`
	Author string `json:"author,omitempty"`
	Why    string `json:"why"`
}

// petSuggest picks a book that was not begun: one more by the author of the
// last finished one, else the newest on the shelf. skip: a suggestion that
// was turned down ("Another").
func petSuggest(shelf []FileEntry, begun map[string]bool, lastAuthor string, skip int) *petNextBook {
	return petSuggestFor(shelf, begun, []petAuthor{{lastAuthor, "More by " + lastAuthor}}, nil, skip)
}

// petAuthor is somebody whose books come before the others, and why.
type petAuthor struct{ Name, Why string }

// petAuthorsOf is what its owner told it of the people whose books stand on
// the shelf: who is named in a sentence they like, and who in one they don't.
// (A surname of four letters or more is a name enough: "I love Le Guin".)
func petAuthorsOf(told []toldThing, shelf []FileEntry) (likes []petAuthor, not map[string]bool) {
	not = map[string]bool{}
	seen := map[string]bool{}
	for _, e := range shelf {
		who := strings.TrimSpace(e.Author)
		if who == "" || seen[who] {
			continue
		}
		seen[who] = true
		words := strings.Fields(strings.ToLower(who))
		last := strings.Trim(words[len(words)-1], ".,;")
		for _, x := range told {
			low := " " + strings.ToLower(strings.NewReplacer(".", " ", ",", " ", "!", " ", "?", " ").Replace(x.Text)) + " "
			if !strings.Contains(low, " "+strings.ToLower(who)+" ") && (len([]rune(last)) < 4 || !strings.Contains(low, " "+last+" ")) {
				continue
			}
			if petDislikes.MatchString(low) {
				not[who] = true
			} else if petLikes.MatchString(low) {
				likes = append(likes, petAuthor{who, "You told me you like " + who})
			}
		}
	}
	return likes, not
}

var (
	petDislikes = regexp.MustCompile(`\b(hate|dislike|can['’]t stand|cannot stand|(?:don['’]t|do not|never) (?:like|love|enjoy|want|read))\b`)
	petLikes    = regexp.MustCompile(`\b(like|love|loved|enjoy|adore|favou?rite|every book by|best)\b`)
)

// petSuggestFor puts the books of those authors first, in their order, leaves
// out those of the ones its owner doesn't like, and then takes the newest.
func petSuggestFor(shelf []FileEntry, begun map[string]bool, first []petAuthor, not map[string]bool, skip int) *petNextBook {
	var more, rest []FileEntry
	var whys []string
	used := map[string]bool{}
	for _, a := range first {
		if a.Name == "" {
			continue
		}
		for _, e := range shelf {
			if e.Dir || begun[e.Path] || used[e.Path] || e.Locked || strings.HasPrefix(e.Name, ".") || !strings.EqualFold(strings.TrimSpace(e.Author), a.Name) {
				continue
			}
			used[e.Path] = true
			more, whys = append(more, e), append(whys, a.Why)
		}
	}
	for _, e := range shelf {
		if e.Dir || begun[e.Path] || used[e.Path] || e.Locked || strings.HasPrefix(e.Name, ".") || not[strings.TrimSpace(e.Author)] {
			continue
		}
		rest = append(rest, e)
	}
	all := append(more, rest...)
	if len(all) == 0 {
		return nil
	}
	if skip < 0 {
		skip = 0
	}
	i := skip % len(all)
	e := all[i]
	title := e.Title
	if title == "" {
		title = titleFromName(e.Path)
	}
	why := "The newest on your shelf"
	switch {
	case i < len(more):
		why = whys[i]
	case i > len(more):
		why = "Waiting on your shelf"
	}
	return &petNextBook{Path: e.Path, Title: title, Author: e.Author, Why: why}
}

// reading is its page about reading together.
func (p *petKeeper) reading(skip int) (map[string]any, error) {
	p.mu.Lock()
	defer p.mu.Unlock()
	s, t := p.load(), p.now()
	if s == nil || s.Hatched == 0 || s.hatching(t) {
		return nil, petErr(409, "There is nobody to read with yet.")
	}
	if s.Read == nil {
		s.Read = &petReading{}
	}
	r := s.Read
	rep, lg := p.report()
	// books finished since it is here, in the Kindle's own reader or in KOReader too
	hatched, keep := s.Hatched, false
	for i := len(rep.Finished) - 1; i >= 0; i-- {
		b := rep.Finished[i]
		if b.Source == "sample" || b.LastRead < hatched {
			continue
		}
		if p.finish(s, time.UnixMilli(b.LastRead).In(t.Location()), b.Path, b.logged, b.Title, b.Author, lg) {
			keep = true
		}
	}
	sort.SliceStable(r.Books, func(i, j int) bool { return r.Books[i].At < r.Books[j].At })
	if keep {
		r.tidy(t)
		_ = p.save(s)
	}
	// (the simulator's made-up history is nobody's: there only what was read with it counts)
	gains := lg.gains()
	for _, src := range rep.Sources {
		if src == "sample" {
			gains = nil
		}
	}
	read := func(day string) bool { return r.Days[day] > 0 || gains[day] > 0.05 }
	days, forgiven, today := petStreak(read, t)
	lv := petReadLevel(r.Pages)
	out := map[string]any{
		"name": s.Name, "pages": r.Pages, "minutes": r.Minutes,
		"streak": map[string]any{"days": days, "forgiven": forgiven, "today": today},
		"level":  map[string]any{"n": lv, "name": petReadLevels[lv].Name},
		"words":  len(r.Words), "quizzes": r.Quizzes, "right": r.Right, "asked": r.Asked,
	}
	if lv+1 < len(petReadLevels) {
		out["level"].(map[string]any)["next"] = petReadLevels[lv+1].Name
		out["level"].(map[string]any)["to"] = petReadLevels[lv+1].Pages - r.Pages
	}
	known := 0
	for _, w := range r.Words {
		if w.Right >= petWordKnown {
			known++
		}
	}
	out["known"] = known
	week := make([]int, 7) // the last seven days' minutes, today last
	for i := range week {
		week[i] = r.Days[t.AddDate(0, 0, i-6).Format(petDay)]
	}
	out["week"] = week
	// the book in progress: the one read last, wherever it was read
	begun := map[string]bool{}
	for _, b := range rep.Books {
		begun[b.Path] = true
	}
	for _, b := range rep.Finished {
		begun[b.Path] = true
	}
	for _, b := range r.Books {
		begun[b.Path] = true
	}
	// (the simulator's sample books are nobody's: not in hand)
	var now map[string]any
	var nowAt int64
	for _, b := range rep.Books {
		if b.Source == "sample" {
			continue
		}
		now = map[string]any{"path": b.Path, "title": b.Title, "author": b.Author, "percent": b.Percent, "daysLeft": b.DaysLeft, "source": b.Source}
		nowAt = b.LastRead
		if r.Book != nil && r.Book.Path == b.Path && r.Book.Left > 0 {
			now["left"] = r.Book.Left
		}
		break
	}
	// what was read with it last, when that is the newer (its place is kept a moment after the page is turned)
	if b := r.Book; b != nil && b.Percent > 0 && b.Percent < 99.5 && b.At >= nowAt && (now == nil || now["path"] != b.Path) && !p.k.bookGone(b.Path) {
		now = map[string]any{"path": b.Path, "title": b.Title, "author": b.Author, "percent": b.Percent, "left": b.Left, "source": "kindleos"}
		begun[b.Path] = true
	} else if b != nil && now != nil && now["path"] == b.Path && b.At >= nowAt {
		now["percent"] = b.Percent
		if b.Percent >= 99.5 {
			now = nil // its last page was read a moment ago
		}
	}
	if now != nil {
		out["now"] = now
	}
	fin := []petReadBook{}
	for i := len(r.Books) - 1; i >= 0; i-- {
		fin = append(fin, r.Books[i])
	}
	out["finished"] = fin
	// what next: when nothing is being read, and when the book in hand is nearly through
	nearly := false
	if now != nil {
		pct, _ := now["percent"].(float64)
		nearly = pct >= 90
	}
	if (now == nil || nearly) && p.k != nil {
		last := ""
		if n := len(r.Books); n > 0 {
			last = r.Books[n-1].Author
		}
		// one more by who wrote the last; then by somebody its owner told it of, or reads most of all
		shelf := p.k.bookShelf()
		likes, not := petAuthorsOf(p.known().Told, shelf)
		first := append([]petAuthor{{last, "More by " + last}}, likes...)
		if not[last] {
			first = likes
		}
		if who, n := p.favouriteAuthor(); n >= 3 && !not[who] && p.sees("reading") && !petHas(s.Struck, "author") {
			first = append(first, petAuthor{who, "You read more by " + who + " than by anybody"})
		}
		if nx := petSuggestFor(shelf, begun, first, not, skip); nx != nil {
			out["next"] = nx
		}
	}
	return out, nil
}

// ---------------------------------------------------------------- its words

type petWordsIn struct {
	Add    *petKeptWord `json:"add"`
	Forget string       `json:"forget"`
	Asked  []struct {
		W     string `json:"w"`
		Right bool   `json:"right"`
	} `json:"asked"`
	Cards []string `json:"cards"` // these are flashcards now
	Deck  string   `json:"deck"`  // … in this deck
}

// petWordAsk is one question of its round: which of these does the word mean?
type petWordAsk struct {
	W       string   `json:"w"`
	From    string   `json:"from,omitempty"`
	Choices []string `json:"choices"`
	Right   int      `json:"right"`
}

// petWordAsks makes a round of the words it is least sure the owner knows.
// Three words at least: the wrong answers are the meanings of other words.
func petWordAsks(words []petKeptWord, seed uint32) []petWordAsk {
	out := []petWordAsk{}
	if len(words) < 3 {
		return out
	}
	rnd := quizRand(seed*2654435761 + 99)
	order := make([]int, len(words))
	for i := range order {
		order[i] = i
	}
	rnd.shuffle(len(order), func(i, j int) { order[i], order[j] = order[j], order[i] })
	sort.SliceStable(order, func(a, b int) bool {
		x, y := words[order[a]], words[order[b]]
		if x.Right != y.Right {
			return x.Right < y.Right
		}
		return x.Asked < y.Asked
	})
	for _, i := range order {
		if len(out) >= petWordRound {
			break
		}
		w := words[i]
		right := clipRunes(w.G, 110)
		ch := []string{right}
		others := make([]int, 0, len(words))
		for j := range words {
			if j != i {
				others = append(others, j)
			}
		}
		rnd.shuffle(len(others), func(a, b int) { others[a], others[b] = others[b], others[a] })
		for _, j := range others {
			g := clipRunes(words[j].G, 110)
			dup := false
			for _, c := range ch {
				if c == g {
					dup = true
				}
			}
			if !dup {
				ch = append(ch, g)
			}
			if len(ch) == 3 {
				break
			}
		}
		if len(ch) < 3 {
			continue
		}
		at := rnd.next(3)
		ch[0], ch[at] = ch[at], ch[0]
		out = append(out, petWordAsk{W: w.W, From: w.From, Choices: ch, Right: at})
	}
	return out
}

func (p *petKeeper) wordsDo(in petWordsIn) (map[string]any, error) {
	p.mu.Lock()
	defer p.mu.Unlock()
	s, t := p.load(), p.now()
	if s == nil || s.Hatched == 0 || s.hatching(t) {
		return nil, petErr(409, "There is nobody to keep words yet.")
	}
	if s.Read == nil {
		s.Read = &petReading{}
	}
	r := s.Read
	find := func(w string) int {
		for i := range r.Words {
			if strings.EqualFold(r.Words[i].W, w) {
				return i
			}
		}
		return -1
	}
	out := map[string]any{}
	if a := in.Add; a != nil && p.struck("words") {
		// (struck out of what it knows: it keeps no word that is looked up)
	} else if a != nil {
		w, g := strings.Join(strings.Fields(a.W), " "), clipRunes(a.G, petMeaningLen)
		if w == "" || g == "" || len([]rune(w)) > petWordLen {
			return nil, petErr(400, "A word and what it means, please.")
		}
		if i := find(w); i >= 0 { // looked up again: it is not known yet, then
			old := r.Words[i]
			r.Words = append(r.Words[:i], r.Words[i+1:]...)
			old.G, old.At = g, t.UnixMilli()
			if a.From != "" {
				old.From = clipRunes(a.From, 120)
			}
			if old.Right >= petWordKnown {
				old.Right = petWordKnown - 1
			}
			r.Words = append(r.Words, old)
			out["again"] = true
		} else {
			r.Words = append(r.Words, petKeptWord{W: w, G: g, From: clipRunes(a.From, 120), At: t.UnixMilli()})
		}
	}
	if in.Forget != "" {
		if in.Forget == "*" {
			r.Words = nil
		} else if i := find(in.Forget); i >= 0 {
			r.Words = append(r.Words[:i], r.Words[i+1:]...)
		} else {
			return nil, petErr(404, "It has no such word.")
		}
	}
	right, n := 0, 0
	for _, a := range in.Asked {
		if i := find(a.W); i >= 0 {
			n++
			r.Words[i].Asked++
			if a.Right {
				r.Words[i].Right++
				right++
			}
		}
	}
	if n > 0 {
		p.live(s, t)
		s.Fun = fall(s.Fun, 4)
		out["say"] = petQuizSay(s.Name, right, n, "word")
	}
	for _, w := range in.Cards {
		if i := find(w); i >= 0 {
			r.Words[i].Card = true
		}
	}
	if in.Deck != "" {
		r.Deck = clipRunes(in.Deck, 64)
	}
	r.tidy(t)
	if err := p.save(s); err != nil {
		return nil, err
	}
	out["n"] = len(r.Words)
	return out, nil
}

func (p *petKeeper) wordList(ask bool, seed uint32) (map[string]any, error) {
	p.mu.Lock()
	defer p.mu.Unlock()
	s, t := p.load(), p.now()
	if s == nil || s.Hatched == 0 || s.hatching(t) {
		return nil, petErr(409, "There is nobody to keep words yet.")
	}
	words := []petKeptWord{}
	deck := ""
	if s.Read != nil {
		for i := len(s.Read.Words) - 1; i >= 0; i-- { // the newest first
			words = append(words, s.Read.Words[i])
		}
		deck = s.Read.Deck
	}
	out := map[string]any{"name": s.Name, "words": words, "known": petWordKnown, "deck": deck}
	if ask {
		out["asks"] = petWordAsks(words, seed)
	}
	return out, nil
}

// petQuizSay is its word about a round of questions. It never blames.
func petQuizSay(name string, right, of int, what string) string {
	n := strconv.Itoa(right) + " of " + strconv.Itoa(of)
	switch {
	case of <= 0:
		return ""
	case right == of && what == "word":
		return n + ". " + name + " has nothing left to teach you today."
	case right == of:
		return n + ". " + name + " knew you were listening."
	case right*2 >= of:
		return n + ". " + name + " nods: well read."
	case right > 0 && what == "word":
		return n + ". " + name + " will ask the others again."
	case right > 0:
		return n + ". " + name + " says it was a tricky chapter."
	case what == "word":
		return "None this time. " + name + " says they are hard words."
	}
	return "None this time. " + name + " blames the book."
}

// quizDone notes a round about a chapter.
func (p *petKeeper) quizDone(right, of int) (map[string]any, error) {
	p.mu.Lock()
	defer p.mu.Unlock()
	s, t := p.load(), p.now()
	if s == nil || s.Hatched == 0 || s.hatching(t) {
		return nil, petErr(409, "There is nobody to ask yet.")
	}
	if of < 1 || of > quizMost || right < 0 || right > of {
		return nil, petErr(400, "That is no round of questions.")
	}
	p.live(s, t)
	if s.Read == nil {
		s.Read = &petReading{}
	}
	s.Read.Quizzes++
	s.Read.Right += right
	s.Read.Asked += of
	s.Fun = fall(s.Fun, 6)
	leaves := 0
	if w, ok := petWayOf("quiz"); ok {
		leaves = s.pay(t.Format(petDay), w, 1)
	}
	if err := p.save(s); err != nil {
		return nil, err
	}
	return map[string]any{"say": petQuizSay(s.Name, right, of, "chapter"), "leaves": leaves, "quizzes": s.Read.Quizzes}, nil
}

// bookShelf is every book KindleOS reads, the newest first (the Library's list).
func (k *Kernel) bookShelf() []FileEntry {
	out, _ := k.libraryBooks()
	return out
}

func (p *petKeeper) readRoutes(mux *routeMux) {
	fail := func(w http.ResponseWriter, err error) {
		var pe *petError
		if errors.As(err, &pe) {
			writeErr(w, pe.code, err)
			return
		}
		code := 400
		if errors.Is(err, bookread.ErrPart) {
			code = 404
		} else if errors.Is(err, bookread.ErrLocked) || errors.Is(err, bookread.ErrPassword) {
			code = 423
		}
		writeErr(w, code, err)
	}
	num := func(r *http.Request, name string, def int) int {
		if n, err := strconv.Atoi(r.URL.Query().Get(name)); err == nil {
			return n
		}
		return def
	}
	// what was read with it (POST), and its page about reading together (GET)
	mux.HandleFunc("/api/pet/read", func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodPost {
			out, err := p.reading(num(r, "skip", 0))
			if err != nil {
				fail(w, err)
				return
			}
			writeJSON(w, out)
			return
		}
		var in petReadIn
		if err := readJSON(r, &in); err != nil {
			writeErr(w, 400, err)
			return
		}
		out, err := p.readWith(in)
		if err != nil {
			fail(w, err)
			return
		}
		writeJSON(w, out)
	})
	// the words it has collected (GET, with ask=1 a round of questions), and
	// what is done with them (POST)
	mux.HandleFunc("/api/pet/words", func(w http.ResponseWriter, r *http.Request) {
		var out map[string]any
		var err error
		if r.Method == http.MethodPost {
			var in petWordsIn
			if err := readJSON(r, &in); err != nil {
				writeErr(w, 400, err)
				return
			}
			out, err = p.wordsDo(in)
		} else {
			out, err = p.wordList(r.URL.Query().Get("ask") == "1", uint32(num(r, "seed", 0)))
		}
		if err != nil {
			fail(w, err)
			return
		}
		writeJSON(w, out)
	})
	// who is who up to the place (part, and u letters into it), read on a
	// little at a time; with quiz=1 questions about the text from part `from`
	// on. POST: how a round of them went.
	mux.HandleFunc("/api/pet/who", func(w http.ResponseWriter, r *http.Request) {
		if r.Method == http.MethodPost {
			var in struct{ Right, Of int }
			if err := readJSON(r, &in); err != nil {
				writeErr(w, 400, err)
				return
			}
			out, err := p.quizDone(in.Right, in.Of)
			if err != nil {
				fail(w, err)
				return
			}
			writeJSON(w, out)
			return
		}
		q := r.URL.Query()
		out, err := p.k.Books.who(q.Get("path"), q.Get("as"), num(r, "part", -1), num(r, "u", -1), q.Get("quiz") == "1", num(r, "from", -1), uint32(num(r, "seed", 0)))
		if err != nil {
			fail(w, err)
			return
		}
		writeJSON(w, out)
	})
}
