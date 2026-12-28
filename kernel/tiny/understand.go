package tiny

import (
	"strings"
)

// The kinds of request the Kindle understands by itself, and the parts of
// one. New ones go at the end: the models are trained anew when this changes
// (go run ./cmd/tinytrain), and a test fails until they are.
var Intents = []string{
	"task",      // remember to do something: "remind me to call Ana tomorrow at 8"
	"event",     // something in the calendar: "dentist on Friday at 10"
	"note",      // write something down: "note that the plumber comes at noon"
	"timer",     // "ten minutes for the eggs"
	"alarm",     // "wake me at 7"
	"agenda",    // what is in the calendar: "what do I have tomorrow?"
	"tasks",     // what is to do: "what is on my list?"
	"weather",   // "will it rain on Saturday?"
	"define",    // a word's meaning: "what does serendipity mean?"
	"wiki",      // look something up: "who was Fernando Pessoa?"
	"calc",      // a sum or a conversion in words: "how many km are 5 miles?"
	"find",      // in the owner's own things: "where is my note about the tap?"
	"open",      // an app: "open the calculator"
	"light",     // the front light: "make the screen brighter"
	"theme",     // dark or light: "dark mode please"
	"wifi",      // "turn the Wi-Fi off"
	"read",      // "go on with my book"
	"focus",     // "start a focus session of 25 minutes"
	"translate", // "how do you say thank you in Portuguese?"
	"lock",      // "lock the Kindle"
	"habit",     // done today: "I went for a run"
	"chat",      // talk, or a question about the world: not for the Kindle's own helper
}

// The parts of a request: what a word belongs to.
var Tags = []string{"O", "WHAT", "WHEN", "DUR", "PLACE", "LANG", "LIST"}

const (
	TagO = iota
	TagWhat
	TagWhen
	TagDur
	TagPlace
	TagLang
	TagList
)

// IntentFeats are what the first model looks at: the words, pairs of words,
// the first and the last, pieces of words (so that "tommorow" is still near
// "tomorrow"), and what kinds of figures there are.
func IntentFeats(text string, toks []Token) []uint32 {
	f := make([]uint32, 0, 8+6*len(toks))
	prev := "<s>"
	for i, t := range toks {
		w := t.norm()
		f = append(f, hash("w", w), hash("b", prev, w))
		if i == 0 {
			f = append(f, hash("f", w))
		}
		if i == 1 {
			f = append(f, hash("f2", prev, w))
		}
		if t.Shape == "a" || t.Shape == "A" {
			if n := len(t.Low); n >= 4 {
				s := "^" + t.Low + "$"
				for j := 0; j+3 <= len(s); j++ {
					f = append(f, hash("c", s[j:j+3]))
				}
			}
		} else {
			f = append(f, hash("s", t.Shape))
		}
		prev = w
	}
	f = append(f, hash("b", prev, "</s>"), hash("l", prev))
	n := len(toks)
	switch {
	case n <= 1:
		f = append(f, hash("n", "1"))
	case n <= 3:
		f = append(f, hash("n", "3"))
	case n <= 6:
		f = append(f, hash("n", "6"))
	default:
		f = append(f, hash("n", "many"))
	}
	if strings.ContainsAny(text, "?") {
		f = append(f, hash("q"))
	}
	return f
}

// TagFeats are what the second model looks at for one word: the word and its
// neighbours, its shape and its ends, the tag of the word before, and what
// kind of request the first model took it for.
func TagFeats(toks []Token, i int, prevTag, intent string, f []uint32) []uint32 {
	f = f[:0]
	at := func(j int) string {
		if j < 0 {
			return "<s>"
		}
		if j >= len(toks) {
			return "</s>"
		}
		return toks[j].norm()
	}
	w0, wp, wn := at(i), at(i-1), at(i+1)
	f = append(f,
		hash("w0", w0), hash("w-1", wp), hash("w+1", wn), hash("w-2", at(i-2)), hash("w+2", at(i+2)),
		hash("sh", toks[i].Shape), hash("p", prevTag), hash("p", prevTag, w0), hash("p", prevTag, wp),
		hash("L", intent), hash("L", intent, w0), hash("L", intent, wp), hash("L", intent, wn), hash("L", intent, prevTag),
		hash("b-", wp, w0), hash("b+", w0, wn), hash("t-", at(i-2), wp, w0),
		hash("L", intent, prevTag, w0),
	)
	if low := toks[i].Low; len(low) >= 4 && (toks[i].Shape == "a" || toks[i].Shape == "A") {
		f = append(f, hash("pre", low[:3]), hash("suf", low[len(low)-3:]))
	}
	switch {
	case i == 0:
		f = append(f, hash("i", "0"))
	case i == 1:
		f = append(f, hash("i", "1"))
	case i < 4:
		f = append(f, hash("i", "few"))
	}
	if r := len(toks) - 1 - i; r < 3 {
		f = append(f, hash("e", string(rune('0'+r))), hash("L", intent, "e", string(rune('0'+r))))
	}
	return f
}

// Understood is what the Kindle made of a request.
type Understood struct {
	Intent string  `json:"intent"`
	Sure   float32 `json:"sure"`   // 0 to 1: how sure the model is
	Second string  `json:"second"` // what it would have said otherwise
	What   string  `json:"what,omitempty"`
	When   string  `json:"when,omitempty"` // the words that say when, as written
	Dur    string  `json:"dur,omitempty"`
	Place  string  `json:"place,omitempty"`
	Lang   string  `json:"lang,omitempty"`
	List   string  `json:"list,omitempty"`
	In     string  `json:"in"` // "en" or "pt": the language it was asked in
}

// Understander holds the two models.
type Understander struct {
	Intent *Linear
	Tag    *Linear
}

// Understand says what a request is about and which of its words say what,
// when, how long, where.
func (u *Understander) Understand(text string) Understood {
	toks := Tokens(text)
	out := Understood{In: Speaks(toks)}
	if len(toks) == 0 {
		out.Intent, out.Second = "chat", "chat"
		return out
	}
	best, sure, second := u.Intent.Best(IntentFeats(text, toks))
	out.Intent, out.Sure = u.Intent.Labels[best], sure
	if second >= 0 {
		out.Second = u.Intent.Labels[second]
	}
	tags := u.Tags(toks, out.Intent)
	out.What = tidy(span(text, toks, tags, TagWhat))
	out.When = span(text, toks, tags, TagWhen)
	out.Dur = span(text, toks, tags, TagDur)
	out.Place = span(text, toks, tags, TagPlace)
	out.Lang = span(text, toks, tags, TagLang)
	out.List = span(text, toks, tags, TagList)
	return out
}

// Tags gives each word its part, from left to right.
func (u *Understander) Tags(toks []Token, intent string) []int {
	tags := make([]int, len(toks))
	prev := "<s>"
	var f []uint32
	for i := range toks {
		f = TagFeats(toks, i, prev, intent, f)
		best, _, _ := u.Tag.Best(f)
		tags[i] = best
		prev = u.Tag.Labels[best]
	}
	return tags
}

// span puts the words of one part together, as they were written. When and
// how long may stand in two places ("tomorrow wake me at 7"): all of it
// counts, in its order. Of the others only the longest run does: one stray
// word is not a second "what".
func span(text string, toks []Token, tags []int, tag int) string {
	var runs [][2]int
	for i := 0; i < len(toks); {
		if tags[i] != tag {
			i++
			continue
		}
		j := i
		for j+1 < len(toks) && tags[j+1] == tag {
			j++
		}
		runs = append(runs, [2]int{i, j})
		i = j + 1
	}
	if len(runs) == 0 {
		return ""
	}
	if tag == TagWhen || tag == TagDur {
		var parts []string
		for _, r := range runs {
			parts = append(parts, strings.TrimSpace(text[toks[r[0]].At:toks[r[1]].End]))
		}
		return strings.Join(parts, " ")
	}
	best := runs[0]
	for _, r := range runs[1:] {
		if r[1]-r[0] > best[1]-best[0] {
			best = r
		}
	}
	return strings.TrimSpace(text[toks[best[0]].At:toks[best[1]].End])
}

var ptWords = words("de da do das dos que para pra com uma um os as ao aos na no nas nos meu minha meus minhas amanha hoje ontem e nao sim quando onde como qual quais quanto quantos esta este isto por favor obrigado obrigada lembra lembrar abre abrir liga desliga tenho temos fazer faz diz dia horas minutos semana tarde noite manha preciso quero podes pode o em se vai chover tempo nota tarefa lista compras luz ecra livro ler escreve procura mostra sobre segunda terca quarta quinta sexta sabado domingo feira proxima proximo daqui depois antes ate ha sao foi ja mais muito tambem ou mas")
var enWords = words("the to of and is in on at my i you it for what when where how do does have with this that please remind tomorrow today open turn off note task list will be are can about find show set an next week minutes hours need want should up down from by not there any some its am was")

func words(s string) map[string]bool {
	m := map[string]bool{}
	for _, w := range strings.Fields(s) {
		m[w] = true
	}
	return m
}

// Speaks says which of the owner's two languages a request is in. English
// unless more of its words are Portuguese ones.
func Speaks(toks []Token) string {
	pt, en := 0, 0
	for _, t := range toks {
		if t.Low != t.Raw && strings.ToLower(t.Raw) != t.Low { // an accent: not English
			pt++
		}
		if ptWords[t.Low] && !enWords[t.Low] {
			pt++
		}
		if enWords[t.Low] && !ptWords[t.Low] {
			en++
		}
	}
	if pt > en {
		return "pt"
	}
	return "en"
}

// tidy takes off the thing's words what only led on to the day or the place
// ("send the tax form by" Monday) and what stood around it.
func tidy(what string) string {
	for {
		w := strings.TrimRight(strings.TrimSpace(what), ",;:.!?")
		i := strings.LastIndexByte(w, ' ')
		if i < 0 {
			return w
		}
		switch strings.ToLower(w[i+1:]) {
		case "by", "on", "at", "for", "until", "till", "before", "in", "to", "and",
			"até", "ate", "para", "em", "no", "na", "de", "às", "as", "e", "antes":
			what = w[:i]
		default:
			return w
		}
	}
}
