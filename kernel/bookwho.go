package main

import (
	"sort"
	"strings"
	"time"
	"unicode"

	"github.com/AndryTheBeast/KindleOS/kernel/bookread"
)

// Who is who in a book up to the page reached, and questions about a chapter
// from its own words (the Companion reads along: item 75, petread.go).
//
// All of it by rules, on the Kindle. Only the text before the reader's place
// is ever read for it, so nothing from later in the book can be told: there
// is nothing to hold back.
//
// A name is a word written with a capital inside a sentence, where a capital
// says something. The count is kept for the parts read whole (whoTally), so
// the next look only reads on from there.

const (
	whoTime     = 1200 * time.Millisecond // one call works for so long, then says where to go on
	whoSentence = 240                     // letters of a sentence that are kept
	whoMost     = 60                      // names in a list
	whoKeep     = 15 * time.Minute        // the count of a book nobody asks about is dropped
	quizParts   = 12                      // a "chapter" without contents: the last so many parts
)

// whoAt is a sentence in the book: At and Len count in its part's own text as
// the shell sees it (as bookHit does), so the reader finds the very place.
type whoAt struct {
	Part int    `json:"part"`
	At   int    `json:"at"`
	Len  int    `json:"len"`
	Text string `json:"text"`
}

type whoCount struct {
	mid, start    int // written with a capital inside a sentence, and at the start of one
	title, speech int // after "Mr", beside "said"
	first, last   *whoAt
}

type whoTally struct {
	key   string // the book it is of
	parts int    // parts 0 to parts-1 are in it, whole
	names map[string]*whoCount
	phr   map[string]*whoCount // two names in a row, "Elizabeth Bennet", "Mr Darcy"
	low   map[string]int       // how often a word stood small ("will", "rose")
	pairs map[[2]string]int    // two names in one sentence
	sents int
}

func newWhoTally(key string) *whoTally {
	return &whoTally{key: key, names: map[string]*whoCount{}, phr: map[string]*whoCount{}, low: map[string]int{}, pairs: map[[2]string]int{}}
}

func (w *whoTally) clone() *whoTally {
	c := newWhoTally(w.key)
	c.parts, c.sents = w.parts, w.sents
	for k, v := range w.names {
		x := *v
		c.names[k] = &x
	}
	for k, v := range w.phr {
		x := *v
		c.phr[k] = &x
	}
	for k, v := range w.low {
		c.low[k] = v
	}
	for k, v := range w.pairs {
		c.pairs[k] = v
	}
	return c
}

// whoTitles go before a name and are none themselves.
var whoTitles = map[string]bool{
	"mr": true, "mrs": true, "ms": true, "miss": true, "dr": true, "sir": true, "lady": true, "lord": true,
	"captain": true, "professor": true, "prof": true, "uncle": true, "aunt": true, "king": true, "queen": true,
	"prince": true, "princess": true, "father": true, "mother": true, "brother": true, "sister": true, "colonel": true,
	"major": true, "general": true, "doctor": true, "master": true, "madam": true, "madame": true, "monsieur": true,
	"mademoiselle": true, "mme": true, "mlle": true, "herr": true, "frau": true, "senhor": true, "senhora": true,
	"sr": true, "sra": true, "dona": true, "dom": true, "don": true, "doña": true, "señor": true, "señora": true,
	"tio": true, "tia": true, "padre": true, "rei": true, "rainha": true, "capitão": true, "doutor": true, "doutora": true,
	"saint": true, "st": true, "inspector": true, "sergeant": true, "lieutenant": true, "count": true, "countess": true,
	"duke": true, "duchess": true, "baron": true, "judge": true, "president": true, "senator": true,
}

// whoSaid: a word of somebody speaking or doing, right beside a name.
var whoSaid = map[string]bool{
	"said": true, "says": true, "asked": true, "replied": true, "answered": true, "cried": true, "whispered": true,
	"shouted": true, "muttered": true, "laughed": true, "smiled": true, "nodded": true, "sighed": true, "shrugged": true,
	"thought": true, "felt": true, "knew": true, "told": true, "added": true, "continued": true, "exclaimed": true,
	// (what only somebody does: "Jonas ran to the stair" stood among the places. A town lies, stands and grows, so those are not here)
	"ran": true, "walked": true, "watched": true, "looked": true, "held": true, "took": true, "gave": true, "heard": true,
	"saw": true, "wanted": true, "wondered": true, "waited": true, "wrote": true, "called": true, "stared": true,
	"frowned": true, "grinned": true, "wept": true, "kissed": true, "hesitated": true, "agreed": true, "listened": true,
	"olhou": true, "correu": true, "viu": true, "ouviu": true, "esperou": true, "escreveu": true, "chamou": true,
	"hesitou": true, "concordou": true, "quis": true,
	"disse": true, "perguntou": true, "respondeu": true, "gritou": true, "murmurou": true, "sussurrou": true, "riu": true,
	"sorriu": true, "pensou": true, "sentiu": true, "exclamou": true, "acrescentou": true, "continuou": true,
	"dijo": true, "preguntó": true, "respondió": true, "dit": true, "demanda": true, "répondit": true,
	"sagte": true, "fragte": true, "antwortete": true, "rief": true,
}

// Two words with capitals are a first name and a family name, or a place
// ("Port Erin", "Baker Street", "New York"). Somebody speaks or does
// something, is called by a title, or by the first name alone; a place is not,
// and some words say so by themselves. (n: how often the first word stood.)
var whoPlaceFirst = map[string]bool{
	"port": true, "mount": true, "lake": true, "cape": true, "fort": true, "new": true, "north": true, "south": true,
	"east": true, "west": true, "upper": true, "lower": true, "isle": true, "castle": true, "river": true, "bay": true,
	"san": true, "santa": true, "são": true, "rio": true, "monte": true, "vila": true, "porto": true, "cabo": true,
	"serra": true, "ilha": true, "rua": true, "avenida": true, "praça": true, "largo": true, "los": true, "las": true,
}
var whoPlaceLast = map[string]bool{
	"street": true, "road": true, "lane": true, "square": true, "avenue": true, "park": true, "bridge": true,
	"river": true, "sea": true, "ocean": true, "bay": true, "island": true, "islands": true, "hill": true, "hills": true,
	"house": true, "hall": true, "castle": true, "abbey": true, "church": true, "station": true, "harbour": true,
	"harbor": true, "mountains": true, "valley": true, "lake": true, "wood": true, "forest": true, "city": true,
	"town": true, "county": true, "court": true, "gardens": true, "inn": true,
}

func (w *whoTally) somebody(a, b string, n int) bool {
	if whoPlaceFirst[strings.ToLower(a)] || whoPlaceLast[strings.ToLower(b)] {
		return false
	}
	if c := w.names[a]; c != nil && c.speech > 0 {
		return true
	}
	if c := w.names[b]; c != nil && (c.speech > 0 || c.title > 0) {
		return true
	}
	if pc := w.phr[a+" "+b]; pc != nil {
		return n-pc.mid-pc.start > 0 // the first name alone
	}
	return true
}

// whoNot: written with a capital, and nobody.
var whoNot = map[string]bool{
	"i": true, "ok": true, "god": true, "yes": true, "no": true, "oh": true, "ah": true,
	"monday": true, "tuesday": true, "wednesday": true, "thursday": true, "friday": true, "saturday": true, "sunday": true,
	"january": true, "february": true, "march": true, "april": true, "may": true, "june": true, "july": true,
	"august": true, "september": true, "october": true, "november": true, "december": true,
	"english": true, "french": true, "german": true, "italian": true, "spanish": true, "american": true, "british": true,
	"european": true, "christian": true, "christmas": true, "easter": true, "chapter": true, "part": true, "book": true,
}

// whoShort ends with a full stop and no sentence.
func whoShort(w string) bool {
	switch strings.ToLower(w) {
	case "mr", "mrs", "ms", "dr", "st", "sr", "sra", "prof", "mme", "mlle", "m", "no", "vs", "etc", "cf", "exmo":
		return true
	}
	return len([]rune(w)) == 1
}

type whoWord struct {
	text   string
	a, z   int  // in show
	cap    bool // begins with a capital
	shout  bool // all of it in capitals
	first  bool // the sentence begins with it
	joined bool // nothing but a space (or a title's full stop) between it and the word before
}

// bookSentence is one sentence of a part, in show.
type bookSentence struct {
	a, z  int
	words []whoWord
}

// sentences cuts a part's text, as far as upto (in UTF-16; -1: all of it),
// into sentences. A sentence that is not whole before upto is left out.
func (t *bookLetters) sentences(upto int) []bookSentence {
	end := len(t.show)
	if upto >= 0 {
		end = sort.SearchInts(t.at, upto)
	}
	brk := map[int]bool{}
	for _, b := range t.breaks {
		brk[b] = true
	}
	var out []bookSentence
	cur := bookSentence{a: -1}
	fresh, joined := true, false
	shut := func(z int) {
		if cur.a >= 0 && len(cur.words) > 0 {
			cur.z = z
			out = append(out, cur)
		}
		cur, fresh, joined = bookSentence{a: -1}, true, false
	}
	isLetter := func(i int) bool {
		return i >= 0 && i < end && (unicode.IsLetter(t.show[i]) || unicode.IsDigit(t.show[i]))
	}
	for i := 0; i < end; {
		if brk[i] && cur.a >= 0 {
			z := i
			for z > cur.a && t.show[z-1] == ' ' {
				z--
			}
			shut(z)
		}
		r := t.show[i]
		switch {
		case unicode.IsLetter(r) || unicode.IsDigit(r):
			a := i
			for i < end && (isLetter(i) || ((t.show[i] == '\'' || t.show[i] == '\u2019' || t.show[i] == '-') && isLetter(i+1) && isLetter(i-1))) {
				i++
			}
			w := string(t.show[a:i])
			if n := len(w); n > 2 && (strings.HasSuffix(w, "'s") || strings.HasSuffix(w, "\u2019s")) { // Elizabeth's
				w = strings.TrimSuffix(strings.TrimSuffix(w, "'s"), "\u2019s")
			}
			if cur.a < 0 {
				cur.a = a
			}
			word := whoWord{text: w, a: a, z: i, first: fresh, joined: joined && !fresh}
			rs := []rune(w)
			word.cap = unicode.IsUpper(rs[0])
			word.shout = len(rs) > 1 && strings.ToUpper(w) == w && strings.ToLower(w) != w
			cur.words = append(cur.words, word)
			fresh, joined = false, true
			continue
		case r == ' ':
		case r == '.' || r == '!' || r == '?' || r == '\u2026':
			last := ""
			if n := len(cur.words); n > 0 && cur.words[n-1].z == i {
				last = cur.words[n-1].text
			}
			if r == '.' && last != "" && whoShort(last) {
				// "Mr. Darcy", "J. R. R.": no end, and the name goes on
				i++
				continue
			}
			z := i + 1
			for z < end && strings.ContainsRune(".!?\u2026\"'\u2019\u201D\u00BB)]", t.show[z]) {
				z++
			}
			// the end of a sentence: a space, then a capital, a quote or the end
			if z >= end {
				if upto < 0 || z < len(t.show) {
					shut(z)
				}
				i = z
				continue
			}
			if t.show[z] == ' ' && z+1 < end {
				n := t.show[z+1]
				if unicode.IsUpper(n) || unicode.IsDigit(n) || strings.ContainsRune("\"'\u2018\u201C\u00AB\u2014\u2013-([", n) {
					shut(z)
					i = z
					continue
				}
			}
			joined = false
			i = z
			continue
		case strings.ContainsRune("\"\u201C\u00AB\u2018", r):
			// speech begins with a capital whoever speaks (a straight quote opens
			// one when a letter follows it and none stands before it)
			if r != '"' || (isLetter(i+1) && (i == 0 || t.show[i-1] == ' ')) {
				fresh = true
				if cur.a < 0 {
					cur.a = i
				}
			}
			joined = false
		default:
			if cur.a < 0 && strings.ContainsRune("\u2014\u2013([\u00BF\u00A1", r) { // a line of speech after its dash
				cur.a = i
			}
			joined = false
		}
		i++
	}
	if cur.a >= 0 && upto < 0 { // the part's last words, without a full stop
		z := end
		for z > cur.a && t.show[z-1] == ' ' {
			z--
		}
		shut(z)
	}
	return out
}

// place of a sentence, as the shell counts.
func (t *bookLetters) place(part int, s bookSentence) *whoAt {
	z := s.z
	if z > len(t.show) {
		z = len(t.show)
	}
	last := t.at[z-1] + 1
	if t.show[z-1] > 0xFFFF {
		last++
	}
	text := string(t.show[s.a:z])
	if rs := []rune(text); len(rs) > whoSentence {
		cut := whoSentence
		for cut > whoSentence-40 && rs[cut] != ' ' {
			cut--
		}
		text = strings.TrimRight(string(rs[:cut]), " ,;:") + "\u2026"
	}
	return &whoAt{Part: part, At: t.at[s.a], Len: last - t.at[s.a], Text: text}
}

// add counts a part's names, as far as upto.
func (w *whoTally) add(t *bookLetters, part, upto int) []bookSentence {
	ss := t.sentences(upto)
	for _, s := range ss {
		w.sents++
		var at *whoAt
		where := func() *whoAt {
			if at == nil {
				at = t.place(part, s)
			}
			return at
		}
		count := func(m map[string]*whoCount, key string, mid bool) *whoCount {
			c := m[key]
			if c == nil {
				c = &whoCount{}
				m[key] = c
			}
			if mid {
				c.mid++
				if c.first == nil {
					c.first = where()
				}
				c.last = where()
			} else {
				c.start++
			}
			return c
		}
		var here []string
		for i, x := range s.words {
			lowered := strings.ToLower(x.text)
			if !x.cap {
				w.low[lowered]++
				continue
			}
			if x.shout || whoNot[lowered] || len([]rune(x.text)) < 2 {
				continue
			}
			if whoTitles[lowered] {
				continue
			}
			titled := i > 0 && s.words[i-1].cap && whoTitles[strings.ToLower(s.words[i-1].text)] && x.joined
			c := count(w.names, x.text, !x.first || titled)
			if titled {
				c.title++
				p := count(w.phr, s.words[i-1].text+" "+x.text, true)
				p.title++
			}
			said := func(j int) bool {
				return j >= 0 && j < len(s.words) && !s.words[j].cap && whoSaid[strings.ToLower(s.words[j].text)]
			}
			if (said(i-1) && x.joined) || (said(i+1) && s.words[i+1].joined) {
				c.speech++
			}
			// a first name and a family name: both inside the sentence, or the
			// first of them at its start (counted apart: "Then Elizabeth" is none)
			if i > 0 && x.joined && s.words[i-1].cap && !s.words[i-1].shout && !titled && !whoNot[strings.ToLower(s.words[i-1].text)] {
				count(w.phr, s.words[i-1].text+" "+x.text, !s.words[i-1].first)
			}
			// who is named in one sentence with whom: a name of two words once, by its first
			if !(i > 0 && x.joined && s.words[i-1].cap && !titled && !s.words[i-1].shout && !whoNot[strings.ToLower(s.words[i-1].text)]) {
				here = append(here, x.text)
			}
		}
		if len(here) >= 2 && len(here) <= 5 {
			for i := 0; i < len(here); i++ {
				for j := i + 1; j < len(here); j++ {
					a, b := here[i], here[j]
					if a == b {
						continue
					}
					if a > b {
						a, b = b, a
					}
					w.pairs[[2]string{a, b}]++
				}
			}
		}
	}
	return ss
}

// whoName is one line of the list.
type whoName struct {
	Name   string   `json:"name"`
	N      int      `json:"n"` // how often so far
	First  *whoAt   `json:"first,omitempty"`
	Last   *whoAt   `json:"last,omitempty"`
	With   []string `json:"with,omitempty"`
	Person bool     `json:"person"`

	key string
}

// list is who has come up so far: people first, the most named first.
func (w *whoTally) list(lang string) (people, others []whoName) {
	german := strings.HasPrefix(strings.ToLower(lang), "de")
	// the titles a family name is called by ("Mr Bennet", "Mrs Bennet"), and
	// the family name a first name goes with ("Elizabeth Bennet")
	titled := map[string][]string{}
	full := map[string]string{}
	fullN := map[string]int{}
	for p, c := range w.phr {
		parts := strings.SplitN(p, " ", 2)
		a, b := parts[0], parts[1]
		if whoTitles[strings.ToLower(a)] {
			if c.mid >= 2 {
				titled[b] = append(titled[b], p)
			}
			continue
		}
		n := c.mid
		if na := w.names[a]; na != nil && na.mid > 0 { // "Elizabeth Bennet said" at a sentence's start counts once Elizabeth is somebody
			n += c.start
		}
		if n >= 2 && n > fullN[a] {
			full[a], fullN[a] = b, n
		}
	}
	is := func(key string) bool {
		c := w.names[key]
		if c == nil || ((c.mid+c.start < 3 || c.mid < 2) && c.title < 2) { // three times, twice of them inside a sentence; or twice by a title
			return false
		}
		if l := w.low[strings.ToLower(key)]; l > c.mid/3 && c.title == 0 && c.speech < 2 { // "Then", "Rose"
			return false
		}
		if german && c.title == 0 && c.speech == 0 && full[key] == "" {
			return false
		}
		return true
	}
	var all []whoName
	swallowed := map[string]bool{} // a family name that only ever stands behind one first name
	for a, b := range full {
		if !is(a) {
			continue
		}
		if cb := w.names[b]; cb != nil && len(titled[b]) == 0 && fullN[a]*5 >= cb.mid*4 {
			swallowed[b] = true
		}
	}
	for key, c := range w.names {
		if !is(key) || swallowed[key] {
			continue
		}
		n := c.mid + c.start
		ts := titled[key]
		sort.Slice(ts, func(i, j int) bool {
			if w.phr[ts[i]].mid != w.phr[ts[j]].mid {
				return w.phr[ts[i]].mid > w.phr[ts[j]].mid
			}
			return ts[i] < ts[j]
		})
		switch {
		case len(ts) == 1: // Darcy is Mr Darcy
			all = append(all, whoName{Name: ts[0], N: n, First: c.first, Last: c.last, Person: true, key: key})
		case len(ts) > 1: // the Bennets: each by their title, and whoever is called by the bare name
			rest := n
			for _, p := range ts {
				pc := w.phr[p]
				rest -= pc.mid
				all = append(all, whoName{Name: p, N: pc.mid, First: pc.first, Last: pc.last, Person: true, key: key})
			}
			if rest >= 3 && full[key] == "" {
				all = append(all, whoName{Name: key, N: rest, First: c.first, Last: c.last, Person: true, key: key})
			}
		case full[key] != "":
			all = append(all, whoName{Name: key + " " + full[key], N: n, First: c.first, Last: c.last, Person: w.somebody(key, full[key], n), key: key})
		default:
			all = append(all, whoName{Name: key, N: n, First: c.first, Last: c.last, Person: c.speech > 0, key: key})
		}
	}
	sort.Slice(all, func(i, j int) bool {
		if all[i].N != all[j].N {
			return all[i].N > all[j].N
		}
		return all[i].Name < all[j].Name
	})
	// whom they are named with most: by the name each key is best known under
	best := map[string]string{}
	for _, x := range all {
		if best[x.key] == "" {
			best[x.key] = x.Name
		}
	}
	for i := range all {
		type with struct {
			name string
			n    int
		}
		var l []with
		for pr, n := range w.pairs {
			other := ""
			switch all[i].key {
			case pr[0]:
				other = pr[1]
			case pr[1]:
				other = pr[0]
			}
			if other == "" || n < 2 || best[other] == "" {
				continue
			}
			l = append(l, with{best[other], n})
		}
		sort.Slice(l, func(a, b int) bool {
			if l[a].n != l[b].n {
				return l[a].n > l[b].n
			}
			return l[a].name < l[b].name
		})
		for k := 0; k < len(l) && k < 3; k++ {
			all[i].With = append(all[i].With, l[k].name)
		}
	}
	people, others = []whoName{}, []whoName{}
	for _, x := range all {
		if x.Person && len(people) < whoMost {
			people = append(people, x)
		} else if !x.Person && len(others) < whoMost/2 {
			others = append(others, x)
		}
	}
	return people, others
}

// whoAnswer is what the reader is told: the list, or where to go on reading.
type whoAnswer struct {
	Done   bool      `json:"done"`
	Next   int       `json:"next,omitempty"` // not done: so many parts are read
	Of     int       `json:"of,omitempty"`
	People []whoName `json:"people,omitempty"`
	Others []whoName `json:"others,omitempty"`
	Quiz   *bookQuiz `json:"quiz,omitempty"`
}

// partLetters is a part's text; nil when it can't be read.
func (s *Books) partLetters(z bookread.Box, b *bookread.Book, n int) *bookLetters {
	if pb, ok := z.(bookread.PageBox); ok {
		return bookPartText(pb.Text(n))
	}
	p := b.Cuts[n]
	if s.cut != p.File {
		pieces, _, err := b.Clean(z, p.File)
		if err != nil {
			return nil // a broken chapter is skipped
		}
		s.cut, s.pieces = p.File, pieces
	}
	if p.Piece < len(s.pieces) {
		return bookPartText(s.pieces[p.Piece])
	}
	return nil
}

// who reads on to the place (part, and u letters into it: UTF-16, -1 for all
// of the part), for whoTime at most, and then says who has come up so far.
// With quiz, questions about the text from part from on are made as well.
func (s *Books) who(rel, as string, part, u int, quiz bool, from int, seed uint32) (out whoAnswer, err error) {
	err = s.with(rel, as, func(z bookread.Box, b *bookread.Book) error {
		if part < 0 || part >= len(b.Cuts) {
			return bookread.ErrPart
		}
		key := s.path + "\x00" + as + "\x00" + time.Unix(0, s.mod).String()
		if s.tally == nil || s.tally.key != key || s.tally.parts > part {
			s.tally = newWhoTally(key)
		}
		if s.tallyIdle != nil {
			s.tallyIdle.Stop()
		}
		s.tallyIdle = time.AfterFunc(whoKeep, func() {
			s.mu.Lock()
			s.tally = nil
			s.mu.Unlock()
		})
		until := time.Now().Add(whoTime)
		for s.tally.parts < part {
			if time.Now().After(until) {
				out = whoAnswer{Next: s.tally.parts, Of: part}
				return nil
			}
			if t := s.partLetters(z, b, s.tally.parts); t != nil {
				s.tally.add(t, s.tally.parts, -1)
			}
			s.tally.parts++
		}
		now := s.tally.clone()
		var last []bookSentence
		var lastT *bookLetters
		if t := s.partLetters(z, b, part); t != nil {
			last, lastT = now.add(t, part, u), t
		}
		out.Done = true
		out.People, out.Others = now.list(b.Lang)
		if !quiz {
			return nil
		}
		if from < 0 || from > part {
			from = part
		}
		if part-from >= quizParts {
			from = part - quizParts + 1
		}
		var qs []quizSentence
		for n := from; n <= part; n++ {
			t, ss := lastT, last
			if n < part {
				if t = s.partLetters(z, b, n); t == nil {
					continue
				}
				ss = t.sentences(-1)
			}
			for _, x := range ss {
				qs = append(qs, quizSentence{at: t.place(n, x), a: x.a, words: x.words, text: string(t.show[x.a:min(x.z, len(t.show))])})
			}
		}
		out.Quiz = makeQuiz(qs, out.People, seed)
		out.People, out.Others = nil, nil
		return nil
	})
	return out, err
}
