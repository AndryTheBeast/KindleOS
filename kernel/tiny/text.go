// Package tiny is the Kindle's own small AI (item 77): models that the Kindle
// itself can run, with the computer and the Wi-Fi off. Plain Go, no library
// of anybody's: it is built for the Kindle with everything else.
//
//   - understanding a request (intent.go, tagger.go, when.go): two small
//     models of our own, trained here from made-up sentences (cmd/tinytrain)
//     and kept inside kosd (a few hundred KB);
//   - finding by meaning (embed.go): a static embedding model, a pack;
//   - speaking (llm.go): a very small language model, a pack, if the Kindle
//     runs one well enough.
//
// kosd never runs a model itself: `kosd -ai` is a program of its own, started
// when asked and gone after a minute (kernel/tinyai.go), so that a model that
// grows or crashes never takes kosd along.
package tiny

import (
	"strings"
	"unicode"
)

// Token is one word of a request, as it was written and as the models see it.
type Token struct {
	Raw   string // as written
	Low   string // lower case, accents folded ("amanhã" → "amanha")
	Shape string // "a" a word, "A" a Capitalised one, "9" a number, "t" a time (8:30, 8h, 8pm), "d" a date (3/4, 2026-03-04), "%" a number with a unit sign
	At    int    // where it begins in the text (bytes)
	End   int    // and ends
}

// fold gives a letter without its accent, in lower case: what a person
// types on a keyboard that makes accents slow. Only the Latin letters of the
// languages KindleOS speaks to its owner.
func fold(r rune) rune {
	r = unicode.ToLower(r)
	if r < 0x80 {
		return r
	}
	switch r {
	case 'á', 'à', 'â', 'ã', 'ä', 'å', 'ā', 'ă', 'ą':
		return 'a'
	case 'ç', 'ć', 'č', 'ĉ', 'ċ':
		return 'c'
	case 'é', 'è', 'ê', 'ë', 'ē', 'ė', 'ę', 'ě':
		return 'e'
	case 'í', 'ì', 'î', 'ï', 'ī', 'į', 'ı':
		return 'i'
	case 'ñ', 'ń', 'ň':
		return 'n'
	case 'ó', 'ò', 'ô', 'õ', 'ö', 'ø', 'ō', 'ő':
		return 'o'
	case 'ú', 'ù', 'û', 'ü', 'ū', 'ů', 'ű', 'ų':
		return 'u'
	case 'ý', 'ÿ':
		return 'y'
	case 'š', 'ś', 'ş':
		return 's'
	case 'ž', 'ź', 'ż':
		return 'z'
	case 'ď', 'đ':
		return 'd'
	case 'ť', 'ţ':
		return 't'
	case 'ř':
		return 'r'
	case 'ł', 'ľ':
		return 'l'
	case 'ğ':
		return 'g'
	case '’', '‘', 'ʼ':
		return '\''
	}
	return r
}

// Fold gives a text in lower case without accents.
func Fold(s string) string {
	plain := true
	for i := 0; i < len(s); i++ {
		if c := s[i]; c >= 0x80 || c >= 'A' && c <= 'Z' {
			plain = false
			break
		}
	}
	if plain {
		return s
	}
	var b strings.Builder
	b.Grow(len(s))
	for _, r := range s {
		b.WriteRune(fold(r))
	}
	return b.String()
}

func isWord(r rune) bool { return unicode.IsLetter(r) || unicode.IsDigit(r) || r == '\'' || r == '’' }

// Tokens cuts a request into its words. A time or a date stays one word
// ("8:30", "8h30", "3/4", "2026-03-04", "8pm"), so does a number with its
// decimal point or sign ("1.5", "50%"); everything else that is not a letter
// or a figure divides.
func Tokens(text string) []Token {
	var out []Token
	// (where each sign begins, in bytes: a byte that is no text counts as one)
	rs := make([]rune, 0, len(text))
	at := make([]int, 0, len(text)+1)
	for i, r := range text {
		rs = append(rs, r)
		at = append(at, i)
	}
	at = append(at, len(text))
	for i := 0; i < len(rs); {
		r := rs[i]
		if !isWord(r) || r == '\'' || r == '’' { // (a quote mark before a word is no part of it)
			i++
			continue
		}
		j := i
		if unicode.IsDigit(r) {
			// figures, with what holds a time, a date or a decimal together
			for j < len(rs) {
				c := rs[j]
				if unicode.IsDigit(c) {
					j++
					continue
				}
				if (c == ':' || c == '.' || c == ',' || c == '/' || c == '-') && j+1 < len(rs) && unicode.IsDigit(rs[j+1]) && j > i {
					j++
					continue
				}
				break
			}
			// "8h", "8h30", "8pm", "8am", "10min", "50%", "1st"
			k := j
			for k < len(rs) && unicode.IsLetter(rs[k]) && k-j < 4 {
				k++
			}
			suffix := Fold(string(rs[j:k]))
			switch suffix {
			case "h", "am", "pm", "a", "p", "min", "mins", "m", "s", "st", "nd", "rd", "th", "hr", "hrs", "sec", "secs", "º", "ª":
				j = k
				if suffix == "h" { // "8h30"
					for j < len(rs) && unicode.IsDigit(rs[j]) {
						j++
					}
				}
			}
			if j < len(rs) && rs[j] == '%' {
				j++
			}
		} else {
			for j < len(rs) && isWord(rs[j]) {
				j++
			}
			// an apostrophe at the end is a quote, not part of the word
			for j > i+1 && (rs[j-1] == '\'' || rs[j-1] == '’') {
				j--
			}
			if j == i { // (a lone apostrophe)
				i++
				continue
			}
		}
		raw := string(rs[i:j])
		out = append(out, Token{Raw: raw, Low: Fold(raw), Shape: shape(raw), At: at[i], End: at[j]})
		i = j
	}
	return out
}

func shape(raw string) string {
	rs := []rune(raw)
	if !unicode.IsDigit(rs[0]) {
		if unicode.IsUpper(rs[0]) {
			return "A"
		}
		return "a"
	}
	low := Fold(raw)
	n := 0 // the figures it begins with
	for n < len(low) && (low[n] >= '0' && low[n] <= '9' || n > 0 && strings.IndexByte(":.,/-", low[n]) >= 0) {
		n++
	}
	switch end := low[n:]; {
	case strings.HasSuffix(low, "%"):
		return "%"
	case strings.Count(low, "-") == 2 || strings.Contains(low, "/"):
		return "d"
	case end == "st" || end == "nd" || end == "rd" || end == "th" || end == "º" || end == "ª":
		return "o"
	case strings.Contains(low, ":") || strings.HasPrefix(end, "h") && end != "hr" && end != "hrs" || end == "am" || end == "pm" || end == "a" || end == "p":
		return "t"
	case end != "":
		return "u"
	}
	return "9"
}

// hash is FNV-1a over a feature's name.
func hash(parts ...string) uint32 {
	h := uint32(2166136261)
	for i, p := range parts {
		if i > 0 {
			h ^= '|'
			h *= 16777619
		}
		for j := 0; j < len(p); j++ {
			h ^= uint32(p[j])
			h *= 16777619
		}
	}
	return h
}

// norm is how a word counts for the models: a number is "9", a time "<t>".
func (t Token) norm() string {
	switch t.Shape {
	case "9":
		return "<9>"
	case "t":
		return "<t>"
	case "d":
		return "<d>"
	case "%":
		return "<%>"
	case "u":
		return "<u>"
	case "o":
		return "<o>"
	}
	return t.Low
}
