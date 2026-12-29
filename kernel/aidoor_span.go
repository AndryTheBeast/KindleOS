package main

// What a request for an event says beyond its day and its start: when it
// ends, where it is, and its name where the message gives one. Read by the
// Kindle's own rules, as the day and the hour are (aidoor_tools.go, route):
// "between 8:30 and 19:30" was added as one hour from 8:30, and its place was
// lost (the user, on the Kindle, 28 Dec 2026).

import (
	"regexp"
	"strconv"
	"strings"
	"unicode"

	"github.com/AndryTheBeast/KindleOS/kernel/tiny"
)

// Every pattern here is matched on a copy of the message without its accents
// (spanFold): Go's \b knows only plain letters, and saw no word in "às 17".
const spanClock = `(\d{1,2})(?:\s*[:.h]\s*(\d{2}))?\s*(a\.?m\.?\b|p\.?m\.?\b|h\b|o'?clock\b)?`

const spanPart = `(?:noon|midnight|night|once|least|most|all|last|first|lunch|lunchtime|dinner ?time|breakfast|dawn|dusk|sunrise|sunset|(?:the |a |o )?(?:morning|afternoon|evening|night|weekend|end|start|beginning|moment|same|manha|tarde|noite|fim)|(?:the |my |o meu |a minha |meu |minha )?(?:calendar|kindle|list|notes?|to-?do|agenda|calendario|lista|notas?)|` + spanDays + `)\b`

const spanDays = `(?:today|tomorrow|tonight|hoje|amanha|(?:next|this) \w+|(?:mon|tues|wednes|thurs|fri|satur|sun)day|segunda|terca|quarta|quinta|sexta|sabado|domingo|january|february|march|april|may|june|july|august|september|october|november|december|janeiro|fevereiro|marco|abril|maio|junho|julho|agosto|setembro|outubro|novembro|dezembro)`

var (
	// "between 8:30 and 19:30", "from 9 to 5", "das 9 às 17", "8:30-19:30", "9am to 5pm"
	spanBoth  = regexp.MustCompile(`(?i)(?:\b(?:between|from|entre|das|de|desde)\s+(?:as\s+)?)?\b` + spanClock + `\s*(?:-|–|—|\bto\b|\btill?\b|\buntil\b|\band\b|\be\b|\bate\b|\bas\b|\ba\b)\s*(?:as\s+|the\s+)?` + spanClock)
	spanEarly = regexp.MustCompile(`(?i)\b(?:\d\s*a\.?m\b|morning|manha)`)
	spanSaid  = regexp.MustCompile(`(?i)\b(between|from|entre|das|desde)\b`)
	// "until 19:30", "till 5pm", "até às 17h": an end alone, after a start said elsewhere
	spanEnd = regexp.MustCompile(`(?i)\b(?:(?:ending|ends?|finish(?:es|ing)?|over|acaba|termina) (?:at|as)|until|till?|ate)\s+(?:as\s+)?` + spanClock)
	// "for two hours", "for 90 minutes", "durante duas horas"
	spanFor = regexp.MustCompile(`(?i)\b(?:for|lasting|durante|por)\s+((?:an?|one|two|three|four|five|six|seven|eight|nine|ten|half an|half|uma?|duas|dois|tres|quatro|cinco|seis|meia|\d+(?:[.,]\d)?)\s*(?:hours?|hrs?|h|minutes?|mins?|horas?|minutos?))\b(\s+(?:and a half|e meia)\b)?`)

	// ("called" alone only after the event or its day and time: "a man called Rui" names no event)
	// a name the message gives: in marks ("called “Rock and roll”"), or plain ("name it work")
	spanNameSaid = `\b(?:rename (?:it|that|this|the event)(?: to)?|(?:name|title) (?:is|to|should be)|should be called|chama-se|name it|call it|title it|(?:event|one|appointment|meeting|it|something|evento) (?:called|named|titled)|named|titled|, called|with the (?:name|title)|(?:\d+(?:h|am|pm| am| pm)?|noon|today|tomorrow|tonight|amanha|` + spanDays + `) (?:called|chamad[oa])|chama-lhe|(?:evento|compromisso) chamad[oa]|com o (?:nome|titulo))(?: of| de)?\s*:?\s+`
	spanNameIn   = regexp.MustCompile(`(?i)` + spanNameSaid + `["“'‘]([^"”’]{1,80})["”'’]`)
	spanName     = regexp.MustCompile(`(?i)` + spanNameSaid + `(.+)`)
	// where a plain one ends: at the day, the time, the place, another clause
	spanNameEnd = regexp.MustCompile(`(?i)\s*(?:[,.;!?]|\s(?:and (?:its|it's|it is|put|add|set|at|on|the|then)|e (?:e|fica|poe)|on|at|from|between|for|until|till|in|located|its|it's|no|na|em|as|das|` + spanDays + `)\b|$)`)

	// where it is, said outright: "located at …", "location: …", "the place is …", "@ …"
	spanPlaceSaid = regexp.MustCompile(`(?i)(?:\b(?:located|taking place|held|happening|situated|localizad[oa]|fica)\s+(?:at|in|on|em|no|na)\b|\b(?:location|place|venue|address|local|morada|sitio)(?:\s+(?:is|to|should be|e|para)\b|\s*[:=])|(?:^|\s)@)\s*(?:(?:at|in)\s+)?(.+)`)
	spanMoves     = regexp.MustCompile(`(?i)taking|held|happening|fica`)
	// "at Rosa's", "in Lisbon", "at the office": taken where what follows is a name or a known kind of place
	spanPlaceAt = regexp.MustCompile(`(?i)\b(?:at|in|no|na|em)\s+(.+)`)
	// where a place ends
	spanPlaceEnd = regexp.MustCompile(`(?i)\s*(?:[:;!?]|\.(?:\s|\.|$)|,\s*(?:and|on|at|from|between|for|name|call|called|named|its|it's|` + spanDays + `)\b|\s(?:on|at|from|between|for|until|till|para|and (?:its|it's|it is|name|call|the|then)|e (?:chama|poe)\S*|name it|call it|called|named|as|das|` + spanDays + `)\b|$)`)
	// what follows "at" or "in" and is a time or the calendar itself, not a place
	spanNoPlace = regexp.MustCompile(`(?i)^(?:\d|(?:an?|one|two|three|half|about|around|um|uma|dois|duas) |(?:time|case|order|total|general|fact|advance)\b|` + spanPart + `)`)
	spanKnown   = regexp.MustCompile(`(?i)^(?:the |my |our |her |his |their )?(?:home|work|school|office|church|gym|hospital|clinic|library|station|airport|park|beach|bank|market|restaurant|cafe|pub|bar|cinema|theatre|theater|museum|hotel|garage|pharmacy|shop|store|mall|pool|stadium|university|college|house|flat|studio|salon|court|lab|casa|trabalho|escola|escritorio|igreja|ginasio|clinica|biblioteca|estacao|aeroporto|parque|praia|banco|mercado|restaurante|farmacia|loja|piscina|universidade)\b`)
)

// spanPlain: the letters a message may carry with an accent, and what they are without it.
var spanPlain = map[rune]rune{'á': 'a', 'à': 'a', 'â': 'a', 'ã': 'a', 'ä': 'a', 'é': 'e', 'è': 'e', 'ê': 'e', 'ë': 'e', 'í': 'i', 'ì': 'i', 'î': 'i', 'ï': 'i',
	'ó': 'o', 'ò': 'o', 'ô': 'o', 'õ': 'o', 'ö': 'o', 'ú': 'u', 'ù': 'u', 'û': 'u', 'ü': 'u', 'ç': 'c', 'ñ': 'n',
	'Á': 'A', 'À': 'A', 'Â': 'A', 'Ã': 'A', 'É': 'E', 'Ê': 'E', 'Í': 'I', 'Ó': 'O', 'Ô': 'O', 'Õ': 'O', 'Ú': 'U', 'Ç': 'C'}

// spanFold: the text without its accents, and for each byte of that copy
// where it stands in the text (and one more, for the end).
func spanFold(text string) (string, []int) {
	var b strings.Builder
	at := make([]int, 0, len(text)+1)
	for i, r := range text {
		if p, ok := spanPlain[r]; ok {
			r = p
		}
		n := b.Len()
		b.WriteRune(r)
		for k := n; k < b.Len(); k++ {
			at = append(at, i)
		}
	}
	return b.String(), append(at, len(text))
}

func spanTime(h, m, mark string) (mins int, sure bool, ok bool) {
	hh, err := strconv.Atoi(h)
	if err != nil || hh > 24 {
		return 0, false, false
	}
	mm := 0
	if m != "" {
		if mm, err = strconv.Atoi(m); err != nil || mm > 59 {
			return 0, false, false
		}
	}
	mark = strings.ToLower(strings.ReplaceAll(mark, ".", ""))
	switch {
	case mark == "pm":
		if hh < 12 {
			hh += 12
		}
		sure = true
	case mark == "am":
		if hh == 12 {
			hh = 0
		}
		sure = true
	case mark == "h" || hh >= 13 || hh == 0 || len(h) == 2 && h[0] == '0':
		sure = true
	}
	if hh == 24 {
		hh, mm = 23, 59
	}
	return hh*60 + mm, sure, true
}

func spanHM(mins int) string {
	if mins >= 24*60 {
		mins = 24*60 - 1
	}
	return pad2s(mins/60) + ":" + pad2s(mins%60)
}

func pad2s(n int) string {
	if n < 10 {
		return "0" + strconv.Itoa(n)
	}
	return strconv.Itoa(n)
}

// toolSpan: the start and the end of an event, where the message names an
// end: a range, an end after a start said elsewhere, or how long it lasts.
// start reads the hour out of a text (HH:MM, or ""): it is given the message
// without the words of the end, for of "from 8:30 to 19:30" the Kindle's
// reader keeps the hour said last. ok is false where no end is named, or
// where it can't be one.
func toolSpan(text string, start func(string) string) (from, to string, ok bool) {
	text, _ = spanFold(text)
	for _, m := range spanBoth.FindAllStringSubmatch(text, -1) {
		// (a bare figure on each side needs a word that says clock: "2 to 3 people", "on 3-1")
		if m[2] == "" && m[3] == "" && m[5] == "" && m[6] == "" && !spanSaid.MatchString(m[0]) {
			continue
		}
		a, asure, ok1 := spanTime(m[1], m[2], m[3])
		e, esure, ok2 := spanTime(m[4], m[5], m[6])
		if !ok1 || !ok2 {
			continue
		}
		if !asure {
			if strings.HasPrefix(strings.ToLower(m[6]), "p") && a+12*60 < e { // "from 8 to 10pm": both in the evening
				a += 12 * 60
			} else if a >= 60 && a < 7*60 && (!esure || e >= 12*60) { // one to six are in the afternoon
				a += 12 * 60
			}
		}
		if e = spanAfter(a, e, esure); e > a {
			return spanHM(a), spanHM(e), true
		}
	}
	if loc := spanEnd.FindStringIndex(text); loc != nil {
		m := spanEnd.FindStringSubmatch(text)
		rest := text[:loc[0]] + " " + text[loc[1]:]
		a, known := spanMins(start(rest))
		if e, esure, ok1 := spanTime(m[1], m[2], m[3]); ok1 && known {
			if strings.HasPrefix(strings.ToLower(m[3]), "p") && a+12*60 < e && !spanEarly.MatchString(rest) { // "at 8 until 10pm"
				a += 12 * 60
			}
			if e = spanAfter(a, e, esure); e > a {
				return spanHM(a), spanHM(e), true
			}
		}
	}
	if m := spanFor.FindStringSubmatch(text); m != nil {
		secs := 0
		if strings.HasPrefix(strings.ToLower(m[1]), "half") {
			secs = 1800
		} else if d, ok1 := tiny.ParseDur(m[1]); ok1 {
			if secs = d; m[2] != "" {
				secs += 1800
			}
		}
		a, known := spanMins(start(strings.Replace(text, m[0], " ", 1)))
		if known && secs >= 300 && a+secs/60 < 24*60 {
			return spanHM(a), spanHM(a + secs/60), true
		}
	}
	return "", "", false
}

// spanAfter: the end as minutes of the day, for an event that starts at a.
// "from 9 to 5" ends in the afternoon; one that ends the next morning ends
// here with its day (the Calendar's events don't cross midnight).
func spanAfter(a, e int, sure bool) int {
	if e <= a && !sure && e < 12*60 {
		e += 12 * 60
	}
	if e < a && a >= 17*60 {
		return 24*60 - 1
	}
	return e
}

func spanMins(hm string) (int, bool) {
	if len(hm) != 5 {
		return 0, false
	}
	h, err1 := strconv.Atoi(hm[:2])
	m, err2 := strconv.Atoi(hm[3:])
	return h*60 + m, err1 == nil && err2 == nil
}

func spanTidy(s string) string {
	s = strings.Trim(strings.Join(strings.Fields(s), " "), " .,:;!?\"'“”‘’…")
	if s == "" {
		return ""
	}
	r := []rune(s)
	if unicode.IsLower(r[0]) {
		r[0] = unicode.ToUpper(r[0])
	}
	return string(r)
}

// toolNamed: the name the message gives the event ("name it work"), or "".
func toolNamed(text string) string {
	flat, at := spanFold(text)
	from, to := 0, 0
	if m := spanNameIn.FindStringSubmatchIndex(flat); m != nil {
		from, to = m[2], m[3]
	} else if m := spanName.FindStringSubmatchIndex(flat); m != nil {
		from, to = m[2], m[3]
		if loc := spanNameEnd.FindStringIndex(flat[from:to]); loc != nil {
			to = from + loc[0]
		}
	}
	name := spanTidy(text[at[from]:at[to]])
	if len([]rune(name)) > 80 || !toolNames(name) {
		return ""
	}
	return name
}

// toolPlace: where the event is, as the message says it, or "". Said outright
// ("located at …", "location: …") it is taken as it stands; after a plain
// "at" or "in" only a name (a capital) or a kind of place everybody knows.
func toolPlace(text string) string {
	flat, at := spanFold(text)
	cut := func(from, to int) (place, plain string) {
		if loc := spanPlaceEnd.FindStringIndex(flat[from:to]); loc != nil {
			to = from + loc[0]
		}
		tidy := func(s string) string {
			return strings.Trim(strings.Join(strings.Fields(s), " "), " .,:;!?\"'“”‘’…")
		}
		return tidy(text[at[from]:at[to]]), tidy(flat[from:to])
	}
	if m := spanPlaceSaid.FindStringSubmatchIndex(flat); m != nil {
		p, plain := cut(m[2], m[3])
		when := spanMoves.MatchString(flat[m[0]:m[2]]) && spanNoPlace.MatchString(plain) // ("happening in two days", "held on Friday")
		if p != "" && len([]rune(p)) <= 120 && !when {
			return p
		}
	}
	for i := 0; i < len(flat); {
		m := spanPlaceAt.FindStringSubmatchIndex(flat[i:])
		if m == nil {
			break
		}
		p, plain := cut(i+m[2], i+m[3])
		if r := []rune(p); len(r) > 0 && len(r) <= 80 && !spanNoPlace.MatchString(plain) && (unicode.IsUpper(r[0]) || spanKnown.MatchString(plain)) {
			return p
		}
		i += m[2]
	}
	return ""
}
