// Package gen makes up the sentences that the Kindle's understanding is
// trained on (kernel/tiny): for each kind of request many ways of saying it,
// in English and in European Portuguese, with every word's part known because
// the sentence was put together from parts. Nothing here comes from anybody's
// data: the patterns and the words were written for it.
//
// It is used on the computer only (cmd/tinytrain, and the tests); kosd does
// not carry it.
package gen

import (
	"math/rand"
	"strings"
	"unicode"

	"github.com/AndryTheBeast/KindleOS/kernel/tiny"
)

// Sentence is one made-up request.
type Sentence struct {
	Text   string
	Intent int    // index into tiny.Intents
	Lang   string // "en" or "pt"
	Toks   []tiny.Token
	Tags   []int // one of tiny.Tag… for each token
}

type part struct {
	text string
	tag  int
}

type maker struct {
	r    *rand.Rand
	lang string
}

func (m *maker) pick(l []string) string { return l[m.r.Intn(len(l))] }
func (m *maker) chance(p float64) bool  { return m.r.Float64() < p }

// sub fills what a list's entry leaves open: <p> a person, <ap> to a person
// and <dp> of a person (Portuguese: "à Ana", "do Rui"), <i> a thing to buy,
// <c> a town, <b> a book.
func (m *maker) sub(t string) string {
	for strings.Contains(t, "<") {
		a := strings.IndexByte(t, '<')
		b := strings.IndexByte(t[a:], '>') + a
		var w string
		switch t[a+1 : b] {
		case "p":
			w = m.pick(pick2(m.lang, peopleEN, peoplePT))
		case "ap", "dp":
			w = m.pick(peoplePT)
			to, of := "à ", "da "
			if strings.HasPrefix(w, "o ") {
				to, of = "ao ", "do "
			}
			if t[a+1:b] == "ap" {
				w = to + w[strings.IndexByte(w, ' ')+1:]
			} else {
				w = of + w[strings.IndexByte(w, ' ')+1:]
			}
		case "i":
			w = m.pick(pick2(m.lang, itemsEN, itemsPT))
		case "c":
			w = m.pick(pick2(m.lang, placesEN, placesPT))
		case "b":
			w = m.pick(books)
		default:
			panic("gen: unknown <" + t[a+1:b] + ">")
		}
		t = t[:a] + w + t[b+1:]
	}
	return t
}

// fill turns a pattern into parts: "remind me {when} to {what:task}".
func (m *maker) fill(pattern string) []part {
	var out []part
	for len(pattern) > 0 {
		a := strings.IndexByte(pattern, '{')
		if a < 0 {
			out = append(out, part{m.sub(pattern), tiny.TagO})
			break
		}
		if a > 0 {
			out = append(out, part{m.sub(pattern[:a]), tiny.TagO})
		}
		b := strings.IndexByte(pattern[a:], '}') + a
		key := pattern[a+1 : b]
		pattern = pattern[b+1:]
		kind, list, _ := strings.Cut(key, ":")
		switch kind {
		case "what":
			out = append(out, part{m.sub(m.what(list)), tiny.TagWhat})
		case "when":
			out = append(out, part{m.when(list), tiny.TagWhen})
		case "dur":
			out = append(out, part{m.dur(), tiny.TagDur})
		case "place":
			out = append(out, part{m.pick(pick2(m.lang, placesEN, placesPT)), tiny.TagPlace})
		case "placeo":
			out = append(out, part{m.pick(placesPTo), tiny.TagPlace})
		case "lang":
			out = append(out, part{m.pick(pick2(m.lang, langsEN, langsPT)), tiny.TagLang})
		case "list":
			out = append(out, part{m.pick(pick2(m.lang, listsEN, listsPT)), tiny.TagList})
		default:
			panic("gen: unknown part {" + key + "}")
		}
	}
	return out
}

func pick2(lang string, en, pt []string) []string {
	if lang == "pt" {
		return pt
	}
	return en
}

func (m *maker) what(list string) string {
	pt := m.lang == "pt"
	switch list {
	case "task":
		return m.pick(pick2(m.lang, tasksEN, tasksPT))
	case "event":
		return m.pick(pick2(m.lang, eventsEN, eventsPT))
	case "note":
		return m.pick(pick2(m.lang, notesEN, notesPT))
	case "food":
		return m.pick(pick2(m.lang, foodsEN, foodsPT))
	case "word":
		return m.pick(pick2(m.lang, wordsEN, wordsPT))
	case "topic":
		return m.pick(pick2(m.lang, topicsEN, topicsPT))
	case "app":
		return m.pick(pick2(m.lang, appsEN, appsPT))
	case "query":
		return m.pick(pick2(m.lang, queriesEN, queriesPT))
	case "phrase": // (what is asked about is often in the other language)
		if m.chance(0.35) {
			return m.pick(pick2(m.lang, phrasesPT, phrasesEN))
		}
		return m.pick(pick2(m.lang, phrasesEN, phrasesPT))
	case "book":
		return m.pick(books)
	case "feel":
		return m.pick(pick2(m.lang, feelEN, feelPT))
	case "did":
		return m.pick(pick2(m.lang, didEN, didPT))
	case "habit":
		return m.pick(pick2(m.lang, habitsEN, habitsPT))
	case "item":
		return m.pick(pick2(m.lang, itemsEN, itemsPT))
	case "level":
		if m.chance(0.5) {
			return m.num() + "%"
		}
		return m.num()
	case "expr":
		return m.expr()
	case "conv": // "how many … km are 5 miles"
		x, y, _ := strings.Cut(m.pick(pick2(m.lang, unitPairsEN, unitPairsPT)), ">")
		if pt {
			return y + " " + m.pick([]string{"são", "tem", "há em", "dão"}) + " " + m.num() + " " + x
		}
		return y + " " + m.pick([]string{"are", "in", "is", "are there in", "make"}) + " " + m.num() + " " + x
	case "buy": // "milk and eggs"
		a, b := m.pick(pick2(m.lang, itemsEN, itemsPT)), m.pick(pick2(m.lang, itemsEN, itemsPT))
		if a == b || m.chance(0.6) {
			return a
		}
		if pt {
			return a + " e " + b
		}
		return a + " and " + b
	}
	panic("gen: unknown what:" + list)
}

func (m *maker) num() string {
	switch m.r.Intn(6) {
	case 0:
		return itoa(1 + m.r.Intn(9))
	case 1:
		return itoa(10 * (1 + m.r.Intn(10)))
	case 2:
		return itoa(1 + m.r.Intn(99))
	case 3:
		return itoa(100 + m.r.Intn(900))
	case 4:
		return itoa(5 * (1 + m.r.Intn(19)))
	}
	return itoa(1+m.r.Intn(40)) + "." + itoa(m.r.Intn(10))
}

func itoa(n int) string {
	if n == 0 {
		return "0"
	}
	var b []byte
	for ; n > 0; n /= 10 {
		b = append([]byte{byte('0' + n%10)}, b...)
	}
	return string(b)
}

// expr is a sum or a conversion said in words.
func (m *maker) expr() string {
	a, b := m.num(), m.num()
	if m.lang == "pt" {
		switch m.r.Intn(9) {
		case 0:
			return a + " mais " + b
		case 1:
			return a + " menos " + b
		case 2:
			return a + " vezes " + b
		case 3:
			return a + " a dividir por " + b
		case 4:
			return a + "% de " + b
		case 5:
			return a + " por cento de " + b
		case 6:
			u := m.pick(unitPairsPT)
			x, y, _ := strings.Cut(u, ">")
			return a + " " + x + " em " + y
		case 7:
			return "a raiz quadrada de " + a
		}
		u := m.pick(unitPairsPT)
		x, y, _ := strings.Cut(u, ">")
		return a + " " + x + " para " + y
	}
	switch m.r.Intn(10) {
	case 0:
		return a + " plus " + b
	case 1:
		return a + " minus " + b
	case 2:
		return a + " times " + b
	case 3:
		return a + " divided by " + b
	case 4:
		return a + "% of " + b
	case 5:
		return a + " percent of " + b
	case 6:
		u := m.pick(unitPairsEN)
		x, y, _ := strings.Cut(u, ">")
		return a + " " + x + " in " + y
	case 7:
		return "the square root of " + a
	case 8:
		return a + " multiplied by " + b
	}
	u := m.pick(unitPairsEN)
	x, y, _ := strings.Cut(u, ">")
	return a + " " + x + " to " + y
}

// dur is a length of time.
func (m *maker) dur() string {
	if m.lang == "pt" {
		switch m.r.Intn(12) {
		case 0:
			return m.pick(numsPT) + " minutos"
		case 1:
			return itoa(1+m.r.Intn(90)) + " minutos"
		case 2:
			return itoa(1+m.r.Intn(60)) + " min"
		case 3:
			return "uma hora"
		case 4:
			return "uma hora e meia"
		case 5:
			return "meia hora"
		case 6:
			return itoa(2+m.r.Intn(8)) + " horas"
		case 7:
			return itoa(1+m.r.Intn(3)) + "h" + itoa(10+5*m.r.Intn(9))
		case 8:
			return itoa(10+5*m.r.Intn(11)) + " segundos"
		case 9:
			return "um minuto"
		case 10:
			return "um quarto de hora"
		}
		return strings.Replace(m.pick(numsPT), "dois", "duas", 1) + " horas"
	}
	switch m.r.Intn(14) {
	case 0:
		return m.pick(numsEN) + " minutes"
	case 1:
		return itoa(1+m.r.Intn(90)) + " minutes"
	case 2:
		return itoa(1+m.r.Intn(60)) + " min"
	case 3:
		return "an hour"
	case 4:
		return "an hour and a half"
	case 5:
		return "half an hour"
	case 6:
		return itoa(2+m.r.Intn(8)) + " hours"
	case 7:
		return itoa(1+m.r.Intn(3)) + "h" + itoa(10+5*m.r.Intn(9))
	case 8:
		return itoa(10+5*m.r.Intn(11)) + " seconds"
	case 9:
		return "a minute"
	case 10:
		return itoa(1+m.r.Intn(60)) + " mins"
	case 11:
		return "one hour"
	case 12:
		return itoa(1+m.r.Intn(45)) + "m"
	}
	return m.pick(numsEN) + " hours"
}

func (m *maker) clock(pt bool) string {
	h := 1 + m.r.Intn(12)
	switch m.r.Intn(9) {
	case 0:
		return itoa(h)
	case 1:
		return itoa(h) + ":" + []string{"00", "15", "30", "45", "10", "20", "05", "50"}[m.r.Intn(8)]
	case 2:
		if pt {
			return itoa(6+m.r.Intn(17)) + "h"
		}
		return itoa(h) + []string{"am", "pm"}[m.r.Intn(2)]
	case 3:
		if pt {
			return itoa(6+m.r.Intn(17)) + "h" + []string{"15", "30", "45"}[m.r.Intn(3)]
		}
		return itoa(h) + " " + []string{"am", "pm"}[m.r.Intn(2)]
	case 4:
		return itoa(13+m.r.Intn(11)) + ":" + []string{"00", "30"}[m.r.Intn(2)]
	case 5:
		if pt {
			return itoa(h) + " da " + []string{"manhã", "tarde", "noite"}[m.r.Intn(3)]
		}
		return itoa(h) + " o'clock"
	case 6:
		if pt {
			return itoa(h) + " e meia"
		}
		return "half past " + itoa(h)
	case 7:
		if pt {
			return itoa(h) + " e um quarto"
		}
		return "quarter past " + itoa(h)
	}
	if pt {
		return itoa(h) + " horas"
	}
	return itoa(h) + ":30" + []string{"am", "pm"}[m.r.Intn(2)]
}

// when says when: a day, a time, or both. kind: "" any, "time", "date".
func (m *maker) when(kind string) string {
	pt := m.lang == "pt"
	date := func() string {
		if pt {
			switch m.r.Intn(16) {
			case 0, 1:
				return "amanhã"
			case 2:
				return "hoje"
			case 3:
				return "depois de amanhã"
			case 4, 5:
				return m.dayPT("na ", "no ")
			case 6:
				return m.dayPT("na próxima ", "no próximo ")
			case 7:
				return "para a semana"
			case 8:
				return "na próxima semana"
			case 9:
				return "daqui a " + itoa(2+m.r.Intn(9)) + " dias"
			case 10:
				return "no dia " + itoa(1+m.r.Intn(28))
			case 11:
				return "dia " + itoa(1+m.r.Intn(28)) + " de " + m.pick(monthsPT)
			case 12:
				return "a " + itoa(1+m.r.Intn(28)) + " de " + m.pick(monthsPT)
			case 13:
				return m.dayPT("", "")
			case 14:
				return m.dayPT("esta ", "este ")
			}
			return "daqui a uma semana"
		}
		switch m.r.Intn(18) {
		case 0, 1:
			return "tomorrow"
		case 2:
			return "today"
		case 3:
			return "the day after tomorrow"
		case 4, 5:
			return "on " + m.pick(daysEN)
		case 6:
			return "next " + m.pick(daysEN)
		case 7:
			return "next week"
		case 8:
			return "this " + m.pick(daysEN)
		case 9:
			return "in " + itoa(2+m.r.Intn(9)) + " days"
		case 10:
			return "on the " + ordinal(1+m.r.Intn(28))
		case 11:
			return "on " + itoa(1+m.r.Intn(28)) + " " + m.pick(monthsEN)
		case 12:
			return "on " + m.pick(monthsEN) + " " + ordinal(1+m.r.Intn(28))
		case 13:
			return m.pick(daysEN)
		case 14:
			return "in a week"
		case 15:
			return "next month"
		case 16:
			return "in two weeks"
		}
		return m.pick(monthsEN) + " " + itoa(1+m.r.Intn(28))
	}
	clock := func() string {
		if pt {
			switch m.r.Intn(10) {
			case 0:
				return "ao meio-dia"
			case 1:
				return "à meia-noite"
			case 2:
				return "de manhã"
			case 3:
				return "à tarde"
			case 4:
				return "à noite"
			case 5:
				return "daqui a " + itoa(2+m.r.Intn(5)) + " horas"
			case 6:
				return "daqui a " + itoa(5*(1+m.r.Intn(11))) + " minutos"
			}
			return "às " + m.clock(true)
		}
		switch m.r.Intn(11) {
		case 0:
			return "at noon"
		case 1:
			return "at midnight"
		case 2:
			return "in the morning"
		case 3:
			return "in the afternoon"
		case 4:
			return "in the evening"
		case 5:
			return "in " + itoa(2+m.r.Intn(5)) + " hours"
		case 6:
			return "in " + itoa(5*(1+m.r.Intn(11))) + " minutes"
		case 7:
			return "in an hour"
		}
		return "at " + m.clock(false)
	}
	switch kind {
	case "time":
		return clock()
	case "date":
		return date()
	case "bare": // after "for": "for Friday at 10", "para sexta às 10"
		if pt {
			d := []string{"amanhã", "hoje", m.dayPT("", ""), "dia " + itoa(1+m.r.Intn(28)), "a semana que vem", "depois de amanhã", "o fim de semana"}[m.r.Intn(7)]
			switch m.r.Intn(4) {
			case 0:
				return "as " + m.clock(true)
			case 1:
				return d + " às " + m.clock(true)
			}
			return d
		}
		d := []string{"tomorrow", "today", m.pick(daysEN), "the " + ordinal(1+m.r.Intn(28)), "next week", "the weekend", "next " + m.pick(daysEN)}[m.r.Intn(7)]
		switch m.r.Intn(4) {
		case 0:
			return m.clock(false)
		case 1:
			return d + " at " + m.clock(false)
		}
		return d
	case "tonight":
		if pt {
			return []string{"esta noite", "hoje à noite", "logo à noite", "esta tarde", "hoje de manhã"}[m.r.Intn(5)]
		}
		return []string{"tonight", "this evening", "this afternoon", "this morning", "later today"}[m.r.Intn(5)]
	}
	switch m.r.Intn(10) {
	case 0, 1, 2:
		return date()
	case 3, 4:
		return clock()
	case 5:
		return m.when("tonight")
	case 6:
		return clock() + " " + date()
	}
	return date() + " " + clock()
}

// dayPT is a day of the week with what stands before it: "na sexta",
// "no sábado", "na próxima segunda-feira".
func (m *maker) dayPT(f, mas string) string {
	i := m.r.Intn(len(daysPT))
	d := daysPT[i]
	if i >= 5 {
		return mas + d
	}
	if m.chance(0.3) {
		d += "-feira"
	}
	return f + d
}

func ordinal(n int) string {
	s := "th"
	if n%100 < 11 || n%100 > 13 {
		switch n % 10 {
		case 1:
			s = "st"
		case 2:
			s = "nd"
		case 3:
			s = "rd"
		}
	}
	return itoa(n) + s
}

// typo spoils one word as a hurried finger does: two letters swapped, one
// dropped, or one doubled.
func (m *maker) typo(s string) string {
	words := strings.Fields(s)
	var long []int
	for i, w := range words {
		if len([]rune(w)) >= 5 && unicode.IsLetter([]rune(w)[0]) {
			long = append(long, i)
		}
	}
	if len(long) == 0 {
		return s
	}
	at := long[m.r.Intn(len(long))]
	rs := []rune(words[at])
	i := 1 + m.r.Intn(len(rs)-2)
	switch m.r.Intn(3) {
	case 0:
		rs[i], rs[i+1] = rs[i+1], rs[i]
	case 1:
		rs = append(rs[:i], rs[i+1:]...)
	default:
		rs = append(rs[:i+1], rs[i:]...)
	}
	words[at] = string(rs)
	return strings.Join(words, " ")
}

// strange puts a word that does not exist in the place of one of a part's
// words ("call Ana" → "call Movari", "buy milk" → "buy teluno").
func (m *maker) strange(s string) string {
	words := strings.Fields(s)
	var can []int
	for i, w := range words {
		rs := []rune(w)
		if len(rs) >= 3 && unicode.IsLetter(rs[0]) && unicode.IsLetter(rs[len(rs)-1]) {
			can = append(can, i)
		}
	}
	if len(can) == 0 {
		return s
	}
	at := can[m.r.Intn(len(can))]
	const cons, vow = "bcdfglmnprstvz", "aeiou"
	var b []byte
	for n := 2 + m.r.Intn(3); n > 0; n-- {
		b = append(b, cons[m.r.Intn(len(cons))], vow[m.r.Intn(len(vow))])
		if m.chance(0.25) {
			b = append(b, "nrsl"[m.r.Intn(4)])
		}
	}
	if unicode.IsUpper([]rune(words[at])[0]) {
		b[0] -= 'a' - 'A'
	}
	words[at] = string(b)
	return strings.Join(words, " ")
}

// Make gives one made-up request of the kind asked for.
func Make(r *rand.Rand, intent int) Sentence {
	name := tiny.Intents[intent]
	m := &maker{r: r, lang: "en"}
	if r.Float64() < 0.4 {
		m.lang = "pt"
	}
	pats := patterns[name+"/"+m.lang]
	if len(pats) == 0 {
		panic("gen: no patterns for " + name + " in " + m.lang)
	}
	parts := m.fill(m.pick(pats))
	// how people begin and end
	if m.chance(0.25) && name != "chat" {
		parts = append([]part{{m.pick(pick2(m.lang, leadsEN, leadsPT)), tiny.TagO}}, parts...)
	}
	if m.chance(0.2) && name != "chat" {
		parts = append(parts, part{m.pick(pick2(m.lang, tailsEN, tailsPT)), tiny.TagO})
	}
	// a word nobody has seen: the models must read a part from where it
	// stands, not from knowing its words
	for i := range parts {
		p := map[int]float64{tiny.TagWhat: 0.22, tiny.TagPlace: 0.3, tiny.TagList: 0.08}[parts[i].tag]
		if name == "chat" {
			p = 0
		}
		if m.chance(p) {
			parts[i].text = m.strange(parts[i].text)
		}
	}
	// spoiled a little: a typo, accents left out, all in small letters, no mark at the end
	for i := range parts {
		if m.chance(0.06) {
			parts[i].text = m.typo(parts[i].text)
		}
	}
	plain := m.lang == "pt" && m.chance(0.45)
	lower := m.chance(0.55)
	var b strings.Builder
	type span struct{ a, b, tag int }
	var spans []span
	for _, p := range parts {
		t := strings.TrimSpace(p.text)
		if t == "" {
			continue
		}
		if plain {
			t = unaccent(t)
		}
		if lower {
			t = strings.ToLower(t)
		}
		if b.Len() > 0 && !strings.HasPrefix(t, ",") && !strings.HasPrefix(t, "?") && !strings.HasPrefix(t, ".") && !strings.HasPrefix(t, ":") && !strings.HasPrefix(t, "!") {
			b.WriteByte(' ')
		}
		a := b.Len()
		b.WriteString(t)
		spans = append(spans, span{a, b.Len(), p.tag})
	}
	text := b.String()
	if (strings.HasSuffix(text, "?") || strings.HasSuffix(text, ".")) && m.chance(0.5) {
		text = text[:len(text)-1]
	}
	if !lower && len(text) > 0 && m.chance(0.7) {
		rs := []rune(text)
		rs[0] = unicode.ToUpper(rs[0])
		text = string(rs)
	}
	toks := tiny.Tokens(text)
	tags := make([]int, len(toks))
	for i, t := range toks {
		for _, s := range spans {
			if t.At >= s.a && t.At < s.b {
				tags[i] = s.tag
			}
		}
	}
	return Sentence{Text: text, Intent: intent, Lang: m.lang, Toks: toks, Tags: tags}
}

// unaccent: as typed on a keyboard where accents are slow (the letters stay
// in their case, and the ç becomes a c).
func unaccent(s string) string {
	var b strings.Builder
	for _, r := range s {
		low := []rune(tiny.Fold(string(r)))
		if len(low) == 1 && r > 0x7f {
			if unicode.IsUpper(r) {
				b.WriteRune(unicode.ToUpper(low[0]))
			} else {
				b.WriteRune(low[0])
			}
			continue
		}
		b.WriteRune(r)
	}
	return b.String()
}
