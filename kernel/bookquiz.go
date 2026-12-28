package main

import (
	"sort"
	"strings"
	"unicode"
)

// Questions about a chapter, made from its own sentences (bookwho.go reads
// them, up to the reader's place). Three kinds: who a sentence is about, which
// word stood in it, and which of two sentences came first. No model and no
// answer key: the book is the key.

const (
	quizMost      = 5
	quizWordsLow  = 8  // words of a sentence that is asked about, at least
	quizWordsHigh = 34 // … and at most
	quizBlank     = "_____"
)

type quizSentence struct {
	at    *whoAt
	a     int // where it begins in its part's text: its words count from there
	text  string
	words []whoWord
}

// quizAsk is one question. Right is the place of the right answer in Choices.
type quizAsk struct {
	Kind    string   `json:"kind"` // who | word | first
	Ask     string   `json:"ask"`
	Text    string   `json:"text,omitempty"` // the sentence, with a gap
	Choices []string `json:"choices"`
	Right   int      `json:"right"`
	Where   *whoAt   `json:"where,omitempty"` // where it stands, to read it again
}

type bookQuiz struct {
	Asks []quizAsk `json:"asks"`
}

// quizRand: the same questions for the same seed on every machine.
type quizRand uint32

func (r *quizRand) next(n int) int {
	*r = *r*1664525 + 1013904223
	if n <= 1 {
		return 0
	}
	return int(uint32(*r)>>8) % n
}

func (r *quizRand) shuffle(n int, swap func(i, j int)) {
	for i := n - 1; i > 0; i-- {
		swap(i, r.next(i+1))
	}
}

// gap puts a gap where the word from a to z (in runes of text) stands.
func quizGap(text string, a, z int) string {
	rs := []rune(text)
	if a < 0 || z > len(rs) || a >= z {
		return text
	}
	return string(rs[:a]) + quizBlank + string(rs[z:])
}

func quizTrim(text string) string {
	rs := []rune(strings.TrimSpace(text))
	if len(rs) > whoSentence {
		cut := whoSentence
		for cut > whoSentence-40 && rs[cut] != ' ' {
			cut--
		}
		return strings.TrimRight(string(rs[:cut]), " ,;:") + "\u2026"
	}
	return string(rs)
}

// quizAlike: do two sentences say the same in nearly the same words? (seven of
// ten of the shorter one's words stand in the other.)
func quizAlike(a, b []whoWord) bool {
	if len(a) > len(b) {
		a, b = b, a
	}
	if len(a) == 0 {
		return true
	}
	in := make(map[string]bool, len(b))
	for _, w := range b {
		in[strings.ToLower(w.text)] = true
	}
	same := 0
	for _, w := range a {
		if in[strings.ToLower(w.text)] {
			same++
		}
	}
	return same*10 >= len(a)*7
}

func makeQuiz(ss []quizSentence, people []whoName, seed uint32) *bookQuiz {
	rnd := quizRand(seed*2654435761 + 12345)
	out := &bookQuiz{Asks: []quizAsk{}}
	var fit []int // sentences long enough to ask about, short enough to read
	for i, s := range ss {
		if n := len(s.words); n >= quizWordsLow && n <= quizWordsHigh && len([]rune(s.text)) <= whoSentence {
			fit = append(fit, i)
		}
	}
	if len(fit) < 3 {
		return out
	}
	// --- who: a sentence that names one of the people, and nobody else
	byKey := map[string]string{} // the word in the text → the name in the list
	var names []string
	for _, p := range people {
		w := strings.Fields(p.Name)
		key := w[0]
		if whoTitles[strings.ToLower(key)] && len(w) > 1 {
			key = w[len(w)-1]
		}
		if byKey[key] == "" {
			byKey[key] = p.Name
			names = append(names, p.Name)
		}
	}
	type whoQ struct {
		s, a, z int
		name    string
	}
	var whos []whoQ
	if len(names) >= 3 {
		for _, i := range fit {
			s := ss[i]
			hit, n := -1, 0
			for k, w := range s.words {
				if w.cap && byKey[w.text] != "" {
					n++
					hit = k
				}
			}
			if n != 1 {
				continue
			}
			w := s.words[hit]
			a, z := w.a, w.a+len([]rune(w.text))
			// with its title or its family name, as it stands there
			if hit > 0 && s.words[hit-1].cap && w.joined && whoTitles[strings.ToLower(s.words[hit-1].text)] {
				a = s.words[hit-1].a
			}
			if hit+1 < len(s.words) && s.words[hit+1].cap && s.words[hit+1].joined && strings.HasSuffix(byKey[w.text], " "+s.words[hit+1].text) {
				z = s.words[hit+1].a + len([]rune(s.words[hit+1].text))
			}
			whos = append(whos, whoQ{i, a - s.a, z - s.a, byKey[w.text]})
		}
		rnd.shuffle(len(whos), func(i, j int) { whos[i], whos[j] = whos[j], whos[i] })
	}
	// --- word: a long word that stands once in the chapter
	seen := map[string]int{}
	for _, s := range ss {
		for _, w := range s.words {
			seen[strings.ToLower(w.text)]++
		}
	}
	type wordQ struct {
		s, k int
		word string
	}
	var words []wordQ
	var pool []string
	for _, i := range fit {
		for k, w := range ss[i].words {
			rs := []rune(w.text)
			if w.cap || len(rs) < 7 || len(rs) > 14 || seen[w.text] != 1 || !unicode.IsLetter(rs[0]) || strings.ContainsAny(w.text, "'\u2019-0123456789") {
				continue
			}
			words = append(words, wordQ{i, k, w.text})
			pool = append(pool, w.text)
		}
	}
	rnd.shuffle(len(words), func(i, j int) { words[i], words[j] = words[j], words[i] })
	sort.Strings(pool)
	// --- first: two sentences far apart
	type firstQ struct{ a, b int }
	var firsts []firstQ
	var short []int
	for _, i := range fit {
		if n := len(ss[i].words); n <= 22 {
			short = append(short, i)
		}
	}
	// (a line that comes again and again, word for word or all but a word, is
	// no question: "which came first" of a refrain and itself has no answer)
	again := map[int]bool{}
	refrain := func(i int) bool {
		if r, ok := again[i]; ok {
			return r
		}
		again[i] = false
		for _, j := range short {
			if j != i && quizAlike(ss[i].words, ss[j].words) {
				again[i] = true
				break
			}
		}
		return again[i]
	}
	for try := 0; try < 12 && len(short) >= 6; try++ {
		a, b := short[rnd.next(len(short)/3)], short[len(short)-1-rnd.next(len(short)/3)]
		if a != b && !refrain(a) && !refrain(b) {
			firsts = append(firsts, firstQ{a, b})
		}
	}
	used := map[int]bool{}
	usedName := map[string]bool{}
	take := func(kind string) bool {
		switch kind {
		case "who":
			for _, q := range whos {
				if used[q.s] || usedName[q.name] {
					continue
				}
				used[q.s], usedName[q.name] = true, true
				ch := []string{q.name}
				var rest []string
				for _, n := range names {
					if n != q.name {
						rest = append(rest, n)
					}
				}
				rnd.shuffle(len(rest), func(i, j int) { rest[i], rest[j] = rest[j], rest[i] })
				ch = append(ch, rest[:min(len(rest), 3)]...)
				right := rnd.next(len(ch))
				ch[0], ch[right] = ch[right], ch[0]
				out.Asks = append(out.Asks, quizAsk{Kind: "who", Ask: "Who?", Text: quizTrim(quizGap(ss[q.s].text, q.a, q.z)), Choices: ch, Right: right, Where: ss[q.s].at})
				return true
			}
		case "word":
			for _, q := range words {
				if used[q.s] {
					continue
				}
				// three others of the chapter, as like it as there are: the same ending first
				var like, any []string
				end := func(w string) string { rs := []rune(w); return string(rs[len(rs)-2:]) }
				for _, w := range pool {
					if w == q.word {
						continue
					}
					if end(w) == end(q.word) {
						like = append(like, w)
					} else {
						any = append(any, w)
					}
				}
				rnd.shuffle(len(like), func(i, j int) { like[i], like[j] = like[j], like[i] })
				rnd.shuffle(len(any), func(i, j int) { any[i], any[j] = any[j], any[i] })
				others := append(like, any...)
				if len(others) < 2 {
					return false
				}
				used[q.s] = true
				ch := append([]string{q.word}, others[:min(len(others), 3)]...)
				right := rnd.next(len(ch))
				ch[0], ch[right] = ch[right], ch[0]
				w := ss[q.s].words[q.k]
				a := w.a - ss[q.s].a
				out.Asks = append(out.Asks, quizAsk{Kind: "word", Ask: "Which word stood here?", Text: quizTrim(quizGap(ss[q.s].text, a, a+len([]rune(w.text)))), Choices: ch, Right: right, Where: ss[q.s].at})
				return true
			}
		case "first":
			for _, q := range firsts {
				if used[q.a] || used[q.b] {
					continue
				}
				used[q.a], used[q.b] = true, true
				ch, right := []string{quizTrim(ss[q.a].text), quizTrim(ss[q.b].text)}, 0
				if rnd.next(2) == 1 {
					ch[0], ch[1], right = ch[1], ch[0], 1
				}
				out.Asks = append(out.Asks, quizAsk{Kind: "first", Ask: "Which came first?", Choices: ch, Right: right, Where: ss[q.a].at})
				return true
			}
		}
		return false
	}
	for _, kind := range []string{"who", "word", "first", "who", "word", "word", "who", "first"} {
		if len(out.Asks) >= quizMost {
			break
		}
		take(kind)
	}
	return out
}
