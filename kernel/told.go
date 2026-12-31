package main

// What somebody told the Kindle about themselves, in so many words: the part
// that Local AI's memory (aiknows.go) and the Companion's (petknows.go) share.
// Each keeps a list of its own under its own name, and neither reads the
// other's. A sentence is kept as it was said, one line, with the day it was
// said and where it is from; it can be struck out, and is then gone for good.
//
// toldIn notices such a sentence in a message ("I'm a vegetarian", "Answer
// shorter", "Vivo no Porto"): by rules, on the Kindle, and never where it is
// not sure. Whoever asks for it shows the sentence and asks before it is kept.

import (
	"encoding/json"
	"regexp"
	"strings"
	"sync"
	"unicode"
	"unicode/utf8"
)

type toldThing struct {
	ID    int    `json:"id"`
	Text  string `json:"text"`
	At    int64  `json:"at"`
	From  string `json:"from,omitempty"`  // "You said it", "You tapped it"; "" where the list has one source only
	Frame string `json:"frame,omitempty"` // what there is one of: name, home, answer-length…: a new one takes the old one's place
}

type toldKept struct {
	Told []toldThing `json:"told,omitempty"`
	Next int         `json:"next,omitempty"`
	No   []string    `json:"no,omitempty"` // what was answered with No, as marks that say nothing: not asked about again
}

type toldList struct {
	kv         *KVStore
	app, key   string
	most, long int // sentences, and letters of one
}

func (l toldList) load() *toldKept {
	kn := &toldKept{}
	_ = l.kv.GetInto(l.app, l.key, kn)
	told := kn.Told[:0]
	for _, t := range kn.Told { // (a restored backup or another hand: a sentence is one line, and not endless)
		t.Text = toldSentence(t.Text, l.long)
		if t.Text == "" || t.ID <= 0 {
			continue
		}
		if t.ID >= kn.Next {
			kn.Next = t.ID + 1
		}
		told = append(told, t)
	}
	if len(told) > l.most {
		told = told[len(told)-l.most:]
	}
	kn.Told = told
	if kn.Next < 1 {
		kn.Next = 1
	}
	return kn
}

func (l toldList) save(kn *toldKept) error {
	b, err := json.Marshal(kn)
	if err != nil {
		return err
	}
	return l.kv.Put(l.app, l.key, b)
}

// strike takes one out; false: there is no such one.
func (kn *toldKept) strike(id int) bool {
	for i, t := range kn.Told {
		if t.ID == id {
			kn.Told = append(kn.Told[:i:i], kn.Told[i+1:]...)
			return true
		}
	}
	return false
}

func (kn *toldKept) has(text string) bool {
	for _, t := range kn.Told {
		if strings.EqualFold(strings.TrimRight(t.Text, ".! "), strings.TrimRight(text, ".! ")) {
			return true
		}
	}
	return false
}

// about: the sentences that share a word that says something with a question.
func (kn *toldKept) about(q string) []toldThing {
	want, out := toldWordsAsked(q), []toldThing{}
	if len(want) == 0 {
		return out
	}
	for _, t := range kn.Told {
		have := petWordsOf(t.Text)
		for _, w := range want {
			if petHas(have, w) {
				out = append(out, t)
				break
			}
		}
	}
	return out
}

// toldWordsAsked: the words of a question that a sentence is looked for by.
func toldWordsAsked(q string) []string {
	want := petWordsOf(q)
	if petAboutMe(q) {
		return want
	}
	kept := want[:0]
	for _, w := range want {
		if !petOwnVerbs[w] {
			kept = append(kept, w)
		}
	}
	return kept
}

// toldSentence is something told, as it is kept: one line, no longer than long.
func toldSentence(s string, long int) string {
	s = strings.Join(strings.FieldsFunc(s, func(r rune) bool { return unicode.IsSpace(r) || unicode.IsControl(r) }), " ")
	if utf8.RuneCountInString(s) > long {
		s = strings.TrimSpace(string([]rune(s)[:long]))
	}
	return s
}

// ------------------------------------------------------------ noticing

type toldNotice struct {
	Text   string // the sentence as it would be kept
	Frame  string
	Asked  bool // it was said to be remembered ("remember that…")
	Manner bool // how to answer, not who somebody is
}

// (what may stand before it and says nothing)
var toldLead = regexp.MustCompile(`(?i)^(?:(?:and|also|well|so|yes|actually|by the way|btw|fyi|for your information|just so you know|you should know(?: that)?|note that|please|ok|okay|hey|hi|e|também|já agora|a propósito|na verdade|sim|olha|para que saibas)[\s,:]+|(?:no|não)\s*[,:]\s*)+`)

var toldRemember = regexp.MustCompile(`(?i)^(?:remember|do not forget|don['’]?t forget|keep in mind|never forget|lembra-te(?: de)?|não te esqueças(?: de)?|fica a saber|memoriza)(?: that\b| que\b|[:,])\s*(.{3,})$`)

// a message that is a job done on words, not somebody speaking of themselves
var toldJob = regexp.MustCompile(`(?i)\b(translate|traduz\w*|rewrite|reescreve\w*|correct|corrige\w*|proofread|summari[sz]e|resume|paraphrase|imagine|pretend|suppose|imagina|finge|supõe|write (?:a|an|me)|escreve(?:-me)? (?:um|uma)|poem|story|dialogue|roleplay|lyrics|in the voice of|as if)\b`)

type toldRule struct {
	re    *regexp.Regexp
	frame string // "$1" is what the first group holds, small
}

func toldRules(l [][2]string) []toldRule {
	out := make([]toldRule, len(l))
	for i, r := range l {
		out[i] = toldRule{regexp.MustCompile(`(?i)^(?:` + r[0] + `)$`), r[1]}
	}
	return out
}

const toldAny = `[^.!?]{2,90}`

// who somebody is
var toldFacts = sync.OnceValue(func() []toldRule {
	return toldRules([][2]string{
		{`my name(?:['’]s| is) [\p{L}][\p{L}' -]{1,40}`, "name"},
		{`(?:you can |please )?call me [\p{L}][\p{L}' -]{1,30}`, "name"},
		{`i(?:['’]m| am) called [\p{L}][\p{L}' -]{1,30}`, "name"},
		{`i(?:['’]m| am)(?: now| also)? (?:not )?(?:an? )?(?:strict |lifelong )?(?:vegetarian|vegan|pescatarian|coeliac|celiac|diabetic|gluten[- ]free|teetotal|muslim|jewish|hindu|buddhist|catholic|christian)`, "food"},
		{`i(?:['’]m| am) (?:not )?(?:very |badly |mildly )?(?:allergic|intolerant) to ` + toldAny, ""},
		{`i(?:['’]m| am) (?:lactose|gluten)[- ]intolerant`, ""},
		{`i(?:['’]m| am)(?: also)? (?:left-handed|right-handed|colou?r[- ]?blind|dyslexic|deaf|blind|short-sighted|retired|married|single|divorced|widowed)`, ""},
		{`i(?:['’]m| am) \d{1,3}(?: years old)?`, "age"},
		{`i(?:['’]m| am) (?:originally )?from ` + toldAny, "from"},
		{`i(?:['’]m| am)(?: also)? an? [\p{L}][\p{L} -]{2,45}`, ""},
		{`i was born (?:in|on) ` + toldAny, "born"},
		{`i (?:now )?live (?:in|near|on|with|by|at|outside|above|beside|next to|close to|alone) ?` + toldAny, "home"},
		{`i (?:now )?work (?:as|at|for|in) ` + toldAny, "work"},
		{`i (?:now )?(?:study|teach) ` + toldAny, "study"},
		{`i (?:only |also |mostly |mainly )?speak ` + toldAny, "speak"},
		{`i(?: really| always| usually| also| mostly| absolutely)? (?:like|love|hate|prefer|enjoy|dislike|adore|collect|play) ` + toldAny, ""},
		{`i (?:do not|don['’]?t|never|can['’]?t|cannot) (?:like|eat|drink|stand|speak|smoke|drive|enjoy) ` + toldAny, ""},
		{`i have (?:an? |two |three |four |five |no |\d{1,2} )(?:(?:young|older|younger|little|big|small|old|black|white|twin) )?(?:cats?|dogs?|birds?|horses?|rabbits?|sons?|daughters?|kids?|child|children|brothers?|sisters?|wife|husband|partner|girlfriend|boyfriend|grandchild(?:ren)?|allerg(?:y|ies)|asthma|garden|car|bike)\b[^.!?]{0,60}`, ""},
		{`i have (?:diabetes|asthma|dyslexia|adhd|migraines?|high blood pressure|[\p{L} ]{2,30} allerg(?:y|ies))`, ""},
		{`my ((?:(?:best|oldest|youngest|older|younger|little|big|eldest|twin) )?(?:sister|brother|mother|father|mum|mom|dad|wife|husband|partner|girlfriend|boyfriend|son|daughter|friend|boss|grandmother|grandfather|grandma|grandpa|aunt|uncle|cousin|niece|nephew)['’]s birthday)(?: is|['’]s)(?: on| in)? ` + toldAny, "my $1"},
		{`my ((?:(?:best|oldest|youngest|older|younger|little|big|eldest|twin) )?(?:sister|brother|mother|father|mum|mom|dad|wife|husband|partner|girlfriend|boyfriend|son|daughter|friend|boss|neighbou?r|grandmother|grandfather|grandma|grandpa|aunt|uncle|cousin|cat|dog|horse|bird|rabbit|teacher|doctor|dentist)(?:['’]s name| name)?)(?:['’]s| is| are)(?: called| named)? ` + toldAny, "my $1"},
		{`my (birthday|native language|mother tongue|first language|job|profession|star sign|shoe size|blood type|home town|hometown)(?: is|['’]s)(?: on| in)? ` + toldAny, "my $1"},
		{`my (favou?rite [\p{L}]+(?: [\p{L}]+)?)(?: is| are|['’]s) ` + toldAny, "my $1"},
		// Portuguese
		{`(?:eu )?chamo-me [\p{L}][\p{L}' -]{1,30}`, "name"},
		{`o? ?meu nome é [\p{L}][\p{L}' -]{1,30}`, "name"},
		{`(?:podes )?tratar?-me por [\p{L}][\p{L}' -]{1,30}`, "name"},
		{`(?:eu )?(?:não )?sou (?:um |uma )?(?:vegetarian[oa]|vegan[oa]?|cel[ií]ac[oa]|diab[eé]tic[oa]|cat[oó]lic[oa]|muçulman[oa]|jude[ua]|budista)`, "food"},
		{`(?:eu )?sou (?:muito )?(?:al[eé]rgic[oa]|intolerante) (?:a|à|ao|às|aos) ` + toldAny, ""},
		{`(?:eu )?sou (?:de|do|da) ` + toldAny, "from"},
		{`(?:eu )?sou (?:canhot[oa]|dalt[oó]nic[oa]|disl[eé]xic[oa]|surd[oa]|reformad[oa]|casad[oa]|solteir[oa]|divorciad[oa]|professora?|m[eé]dic[oa]|enfermeir[oa]|engenheir[oa]|advogad[oa]|estudante|arquitet[oa]|programadora?|cozinheir[oa])`, ""},
		{`(?:eu )?tenho \d{1,3} anos`, "age"},
		{`(?:eu )?nasci (?:em|no|na|a) ` + toldAny, "born"},
		{`(?:eu )?(?:moro|vivo) (?:em|no|na|nos|nas|com|perto) ` + toldAny, "home"},
		{`(?:eu )?trabalho (?:em|no|na|como|para) ` + toldAny, "work"},
		{`(?:eu )?estudo ` + toldAny, "study"},
		{`(?:eu )?(?:só )?falo ` + toldAny, "speak"},
		{`(?:eu )?(?:não )?(?:gosto (?:muito )?(?:de|do|da|dos|das)|adoro|odeio|detesto|prefiro) ` + toldAny, ""},
		{`(?:eu )?(?:não|nunca) (?:como|bebo|fumo|conduzo) ` + toldAny, ""},
		{`(?:eu )?tenho (?:um |uma |dois |duas |três |\d{1,2} )(?:filh[oa]s?|irmã(?:o|os|s)?|gat[oa]s?|c(?:ão|ães|adela)|net[oa]s?|cavalos?)\b[^.!?]{0,60}`, ""},
		{`(?:o |a )?(?:meu|minha) ((?:melhor )?(?:irmã|irmão|mãe|pai|mulher|marido|namorad[oa]|filh[oa]|amig[oa]|chefe|avó|avô|ti[oa]|prim[oa]|gat[oa]|cão|cadela|aniversário|língua materna|profissão))(?: é| chama-se| são)(?: a| em| no dia)? ` + toldAny, "my $1"},
		{`(?:o |a )?(?:meu|minha) ([\p{L}]+ (?:favorit[oa]|preferid[oa])) é ` + toldAny, "my $1"},
	})
})

// not one of those after all: "I love it", "I like your answer", "I'm a bit tired"
var toldPassing = regexp.MustCompile(`(?i)^my [\p{L}’' ]{2,40} (?:is|are) (?:\p{L}+ly )?(?:com|go|sleep|play|sitt|sit|stay|visit|leav|mov|cry|bark|wait|talk|try|eat|look|gett|feel|be|hav|mak|do|call|sing|work|snor|purr)ing\b|(?i)^(?:i(?:['’]m| am)?|eu)?\s*(?:really |always |absolutely )?(?:like|love|hate|prefer|enjoy|dislike|adore|don['’]?t like|do not like|don['’]?t enjoy|can['’]?t stand|play|gosto (?:muito )?(?:disto|disso|dessa?|desta?|da tua|do teu)|adoro (?:isto|isso|a tua|o teu)|prefiro (?:isto|isso|est\w|ess\w))\b\s*(?:it|this|that|these|those|you|your|the (?:answer|idea|sound|first|second|last|other)|how you|what you|when you|to know|to see|to hear)?\s*$|(?i)^i\s+(?:really |always |absolutely )?(?:like|love|hate|prefer|enjoy|dislike|don['’]?t like|do not like)\s+(?:it|this|that|these|those|you|your|the (?:answer|idea|sound|first|second|last|other)|how you|what you|when you|to know|to see|to hear)\b|(?i)^i(?:['’]m| am)(?: also)? an? (?:bit|little|lot|mess|idiot|fool|while|huge fan of (?:you|this|that))\b|(?i)^(?:eu )?(?:só )?falo (?:com|de|sobre)\b|(?i)\b(?:today|tonight|right now|at the moment|this (?:morning|week|evening)|hoje|agora|neste momento)\b`)

// how to answer: what is kept, and what it is in place of
var toldManners = []struct {
	re          *regexp.Regexp
	text, frame string
}{
	{regexp.MustCompile(`(?i)^(?:(?:always|from now on|in future|sempre|a partir de agora)[\s,]+)?(?:please )?(?:answer|reply|write|speak|talk|respond|explain(?: things)?|be|keep (?:it|your answers|answers)|make your answers|your answers should be|responde|escreve|sê)(?: to me| me|-me)?(?: always| sempre)?(?: much| a bit| a little| bem| um pouco)? (?:shorter|short|more briefly|brief|briefer|concise|more concise|more concisely|briefly|mais curto|curto|mais breve|breve|de forma breve|com menos palavras|with fewer words|in fewer words)(?: from now on| always| please| in future| a partir de agora| sempre| por favor)*$`), "Answer in few words.", "length"},
	{regexp.MustCompile(`(?i)^(?:(?:always|from now on|in future|sempre|a partir de agora)[\s,]+)?(?:please )?(?:answer|reply|write|speak|talk|respond|explain(?: things)?|be|keep (?:it|your answers|answers)|responde|escreve|explica|sê)(?: to me| me|-me)?(?: always| sempre)?(?: a bit| a little| um pouco)? (?:longer|in (?:more )?detail|more detailed|at length|mais longo|com mais detalhe|em detalhe|com mais pormenor)(?: from now on| always| please| in future| a partir de agora| sempre| por favor)*$`), "Answer in more detail.", "length"},
	{regexp.MustCompile(`(?i)^(?:(?:always|from now on|in future|sempre|a partir de agora)[\s,]+)?(?:please )?(?:answer|reply|write|speak|talk|respond|explain(?: things| it)?|use|keep (?:it|your answers)|responde|escreve|explica|fala|usa)(?: to me| me|-me)?(?: always| sempre)? (?:(?:in |with |com |em )?(?:simple|simpler|easy|easier|plain|everyday) (?:words|terms|language|english)|more simply|simply|simple|simpler|(?:com |em )?palavras (?:mais )?simples|de forma (?:mais )?simples|mais simples)(?: from now on| always| please| in future| a partir de agora| sempre| por favor)*$`), "Use simple words.", "words"},
	{regexp.MustCompile(`(?i)^(?:(?:always|from now on|in future|sempre|a partir de agora)[\s,]+)?(?:please )?(?:no|don['’]?t use|do not use|never use|answer without|write without|without|sem|não uses|nunca uses)(?: any)? (?:lists?|bullet points?|bullets|listas?|tópicos)(?: from now on| always| please| in future| a partir de agora| sempre| por favor)*$`), "Write without lists.", "lists"},
	{regexp.MustCompile(`(?i)^(?:(?:always|from now on|in future|sempre|a partir de agora)[\s,]+)?(?:please )?(?:no|don['’]?t use|do not use|never use|answer without|without|sem|não uses|nunca uses)(?: any)? (?:emojis?|smileys?)(?: from now on| always| please| in future| a partir de agora| sempre| por favor)*$`), "Write without emojis.", "emojis"},
}

var toldTongue = regexp.MustCompile(`(?i)^(?:(?:always|from now on|in future|sempre|a partir de agora)[\s,]+)?(?:please )?(?:answer|reply|write|speak|talk|respond|responde|escreve|fala)(?: to me| with me| me|-me| comigo)?(?: always| sempre)? (?:only )?(?:in|em) (british english|european portuguese|brazilian portuguese|english|portuguese|spanish|french|german|italian|dutch|inglês|português(?: europeu| de portugal)?|espanhol|francês|alemão|italiano|holandês)(?: from now on| always| please| in future| a partir de agora| sempre| por favor)*$`)

var toldTongues = map[string]string{"inglês": "English", "português": "Portuguese", "português europeu": "European Portuguese", "português de portugal": "European Portuguese",
	"espanhol": "Spanish", "francês": "French", "alemão": "German", "italiano": "Italian", "holandês": "Dutch"}

// toldIn is what a message says of whoever wrote it, or nil. The first such
// sentence counts: one thing is asked about at a time.
func toldIn(text string) *toldNotice {
	text = strings.TrimSpace(text)
	if text == "" || utf8.RuneCountInString(text) > 400 || strings.Count(text, "\n") > 3 || strings.ContainsAny(text, "“”\"«»`") {
		return nil
	}
	if m := toldRemember.FindStringSubmatch(toldLead.ReplaceAllString(text, "")); m != nil && !strings.HasSuffix(text, "?") {
		said := toldSentence(strings.TrimRight(m[1], ".! ")+".", 140)
		n := &toldNotice{Text: toldUp(said), Asked: true}
		if in := toldOne(strings.TrimRight(m[1], ".! ")); in != nil {
			n.Text, n.Frame, n.Manner = in.Text, in.Frame, in.Manner
		}
		return n
	}
	if toldJob.MatchString(text) {
		return nil
	}
	for _, s := range toldSplit(text) {
		if strings.HasSuffix(s, "?") { // ("I live in Porto, so what should I see?" tells before it asks)
			at := toldThen.FindStringIndex(s)
			if at == nil {
				continue
			}
			s = s[:at[0]]
		}
		if n := toldOne(strings.TrimRight(s, ".! ")); n != nil {
			return n
		}
	}
	return nil
}

func toldOne(s string) *toldNotice {
	s = strings.TrimSpace(toldLead.ReplaceAllString(strings.TrimSpace(s), ""))
	if s == "" {
		return nil
	}
	for _, m := range toldManners {
		if m.re.MatchString(s) {
			return &toldNotice{Text: m.text, Frame: m.frame, Manner: true}
		}
	}
	if m := toldTongue.FindStringSubmatch(s); m != nil {
		in := strings.ToLower(m[1])
		if t := toldTongues[in]; t != "" {
			in = t
		}
		return &toldNotice{Text: "Answer in " + strings.Join(strings.Fields(petNames(in)), " ") + ".", Frame: "tongue", Manner: true}
	}
	if toldPassing.MatchString(s) {
		return nil
	}
	// ("…, so what can I cook": what is told ends at the comma)
	if at := toldThen.FindStringIndex(s); at != nil {
		s = s[:at[0]]
	}
	for _, r := range toldFacts() {
		m := r.re.FindStringSubmatch(s)
		if m == nil {
			continue
		}
		frame := r.frame
		if strings.Contains(frame, "$1") && len(m) > 1 {
			frame = strings.Replace(frame, "$1", strings.ToLower(m[1]), 1)
			// (there is one name of a sister, and any number of other things to say of her:
			// "My sister is a nurse" took the place of "My sister is called Ana" until 30 Dec 2026)
			if toldKin.MatchString(s) && !petCalled.MatchString(s) {
				frame = ""
			}
		}
		return &toldNotice{Text: toldUp(toldSentence(s, 139)) + ".", Frame: frame}
	}
	return nil
}

var toldKin = regexp.MustCompile(`(?i)^my (?:(?:best|oldest|youngest|older|younger|little|big|eldest|twin) )?(?:sister|brother|mother|father|mum|mom|dad|wife|husband|partner|girlfriend|boyfriend|son|daughter|friend|boss|neighbou?r|grandmother|grandfather|grandma|grandpa|aunt|uncle|cousin|cat|dog|horse|bird|rabbit|teacher|doctor|dentist)(?:['’]s| is| are) `)

var toldThen = regexp.MustCompile(`(?i)(?:,\s*(?:so|and|but|what|how|which|can|could|please|e|mas|por isso|então|que|o que|como|podes)\b|\s+(?:so what|so how|so please|por isso)\b)`)

// toldSplit: a message's sentences, each with its own mark at its end.
func toldSplit(text string) []string {
	var out []string
	from := 0
	for i, r := range text {
		if r != '.' && r != '!' && r != '?' && r != '\n' && r != ';' {
			continue
		}
		end := i + utf8.RuneLen(r)
		if r == '.' && end < len(text) && text[end] != ' ' && text[end] != '\n' { // "3.5"
			continue
		}
		if s := strings.TrimSpace(text[from:end]); s != "" {
			out = append(out, strings.TrimRight(s, "; "))
		}
		from = end
	}
	if s := strings.TrimSpace(text[from:]); s != "" {
		out = append(out, s)
	}
	return out
}

func toldUp(s string) string {
	r, n := utf8.DecodeRuneInString(s)
	if n == 0 {
		return s
	}
	return string(unicode.ToUpper(r)) + s[n:]
}

// petNames gives each word its large letter.
func petNames(s string) string {
	l := strings.Fields(s)
	for i := range l {
		l[i] = toldUp(l[i])
	}
	return strings.Join(l, " ")
}
