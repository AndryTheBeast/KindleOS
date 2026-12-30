package main

// Local AI's chat without the computer: the Kindle answers itself.
//
// What it understands in code it does as ever: the tasks, the calendar and
// the notes, a drawing, "remember that…", the forecast, a word, the Wikipedia
// pack. The rest is for its own small model (tinyai.go, 135 million numbers),
// and that one knows little: asked how deep the Mariana Trench is it said "15
// kilometers", and given the page that names Nintendo's president it named the
// one before him (30 Dec 2026, eleven questions). It can't tell when it is
// wrong either. So a question about the world goes to the web, as in the chat
// with the computer: asked first, only the words of the search go out, the
// pages stand under the answer. And what is shown is what the pages say, word
// for word: the model isn't asked to put it in words of its own.

import (
	"context"
	"errors"
	"fmt"
	"log"
	"math"
	"path/filepath"
	"regexp"
	"slices"
	"sort"
	"strconv"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/AndryTheBeast/KindleOS/kernel/bookread"
)

type aiAloneKey struct{}

// alone: nothing of this answer is asked of the computer.
func alone(ctx context.Context) bool { return ctx.Value(aiAloneKey{}) != nil }

const (
	aiQuoteLong = 380  // letters of one passage
	aiCookLong  = 2600 // of a recipe
)

// kindleModel is the name of the model that speaks on this Kindle, "" without one.
func (d *aiDoor) kindleModel() string {
	if d.k.Tiny == nil {
		return ""
	}
	m := d.k.Tiny.model(".ktm")
	if m == "" {
		return ""
	}
	return strings.TrimSuffix(filepath.Base(m), ".ktm")
}

// small answers a chat's message on the Kindle.
func (d *aiDoor) small(ctx context.Context, in aiAsk, msgs []ChatMessage, j *Job) error {
	ctx = context.WithValue(ctx, aiAloneKey{}, true)
	text := strings.TrimSpace(msgs[len(msgs)-1].Text)
	if in.Tool != nil { // (what it found in the tasks, the calendar or the notes)
		j.ours(strings.TrimSpace(cut(in.Tool.Text, 4000)))
		return nil
	}
	over, w := d.first(ctx, msgs, in, j)
	if over {
		return nil
	}
	if say := smallTalk(text, d.k.Dev.Status().Battery, d.k.now()); say != "" && w == nil {
		j.ours(say)
		return nil
	}
	if w == nil && in.Web == "" {
		if in.Tools {
			call, say := d.route(ctx, msgs, in.Last, j)
			if call != nil {
				j.mu.Lock()
				j.Tool = call
				j.mu.Unlock()
				return nil
			}
			if say != "" {
				j.ours(say)
				return nil
			}
		}
		u, _ := d.k.tinyUnderstand(text)
		if from, found := d.nearSaid(text, u); found != "" {
			j.mu.Lock()
			j.From = from
			j.mu.Unlock()
			log.Printf("ai: small: found in %s", from)
			j.ours(found)
			return nil
		}
		if mode := d.webMode(); mode != "never" && d.k.Dev.Status().Online && (webNew(text, d.k.now()) || webFact(text, u) || d.webCould(text)) {
			q := d.webWords(ctx, msgs, j)
			if utf8.RuneCountInString(q) >= 3 {
				if yours := d.webYours(q); mode == "ask" || yours {
					d.offer(j, q, map[bool]string{true: "yours", false: "small"}[mode == "auto" && yours])
					return nil
				}
				w = d.webNow(ctx, q, text, j)
			}
		}
	}
	if ctx.Err() != nil {
		return ctx.Err()
	}
	if w != nil && len(w.Pages) > 0 {
		j.ours(webQuoted(text, w, d.k.now()))
		log.Printf("ai: small: quoted from %d pages", len(w.Pages))
		return nil
	}
	said, err := d.smallSays(ctx, text, in.Max, j)
	if err == nil && w == nil {
		d.after(in, said, j)
	}
	return err
}

func (d *aiDoor) offer(j *Job, q, why string) {
	j.mu.Lock()
	j.Offer = &aiWebOffer{Q: q, Why: why, By: d.webBy()}
	j.mu.Unlock()
}

// ours is a sentence of the Kindle's own code: no model is named for it, also
// where one was asked for its words ("dentist") just before.
func (j *Job) ours(text string) {
	j.mu.Lock()
	j.Brain, j.Model = aiKindle, ""
	j.mu.Unlock()
	j.append(text)
}

// smallSays has its model write, sentence by sentence.
func (d *aiDoor) smallSays(ctx context.Context, text string, most int, j *Job) (string, error) {
	var gate sentences
	whole := false
	out, err := d.say(ctx, aiKindle, kindleSystem, []ChatMessage{{Role: "user", Text: text}}, nil, clampMax(most, 64), false, j, func(t string) {
		if s := gate.add(t); s != "" {
			whole = true
			j.append(s)
		}
	})
	j.append(kindleTail(whole, gate.rest()))
	if err == nil && strings.TrimSpace(out) == "" {
		err = errors.New("It gave no answer.")
	}
	return out, err
}

// nearSaid is what lies on the Kindle (ainear.go), as it says it to a person.
func (d *aiDoor) nearSaid(text string, u tinyUnderstood) (from, said string) {
	if u.Intent == "wiki" { // (the article's own words: its beginning, or the passage that answers)
		if d.k.kidsOn() || u.Sure < tinySure || utf8.RuneCountInString(text) > 160 {
			return "", ""
		}
		p := d.nearPage(text, u.What)
		if p == nil || len(p.lines) == 0 {
			return "", ""
		}
		w := &aiWebDone{Q: u.What, Pages: []*aiPage{{N: 1, Title: p.Title, take: p.lines}}}
		if webWhen.MatchString(text) || webHow.MatchString(text) {
			if l, plain := webPassages(text, w, 1, d.k.now()); plain && len(l) > 0 {
				return "Wikipedia pack", l[0].text
			}
		}
		return "Wikipedia pack", bookread.Clip(p.lines[0], 500)
	}
	from, found := d.near(text, u)
	if from != "Weather" {
		return from, found
	}
	// the day that was meant, not the week
	now := d.k.now()
	day := now
	if at := d.day(u, text); at != nil {
		if t, err := time.Parse("2006-01-02", at.Date); err == nil {
			day = t
		}
	}
	name, today := day.Format("Monday 2 January"), day.Format("2006-01-02") == now.Format("2006-01-02")
	var out []string
	for i, l := range strings.Split(found, "\n") {
		if i == 0 || strings.HasPrefix(l, "Now:") && today || strings.Contains(l, name+":") || today && strings.HasPrefix(l, "Tomorrow,") {
			out = append(out, l)
		}
	}
	if len(out) < 2 { // (a day beyond the forecast)
		return "", ""
	}
	return from, strings.Join(out, "\n")
}

// ------------------------------------------------------------ the pages' own words

func init() {
	for _, w := range strings.Fields("republic prize state states university league cup tour festival city ministry government prime minister president nobel royal academy united kingdom south north west east new great national american british portuguese french german european union world olympic games championship champions award awards ocean river sea island islands mountain street park church museum palace house residence official palácio palacete residência oficial são santo santa january february march april may june july august september october november december monday tuesday wednesday thursday friday saturday sunday the república prémio governo primeiro ministro presidente festival canção torre rio mar") {
		webThings[w] = true
	}
}

// webPersons are the last names of those that s names: two names side by side
// that are neither the question's own words nor a thing's.
func webPersons(s string, want map[string]bool) (out []string) {
	for _, m := range webTwoNames.FindAllString(s, -1) {
		ok := true
		for _, w := range strings.Fields(m) {
			low := strings.ToLower(w)
			ok = ok && !webThings[low] && !want[webSameStem(low)]
		}
		if f := strings.Fields(m); ok {
			out = append(out, strings.ToLower(f[len(f)-1]))
		}
	}
	return out
}

// webFits: s holds the kind of thing that was asked for. known: the question
// asks for a kind that can be told at all.
func webFits(question, s string, want map[string]bool, now time.Time) (fits, known bool) {
	for _, k := range webKinds {
		if k.ask.MatchString(question) {
			return k.fits.MatchString(s), true
		}
	}
	switch {
	case webDoes.MatchString(question):
		return webStep.MatchString(s), true
	case webWhen.MatchString(question):
		return webDate.MatchString(s), true
	case webHow.MatchString(question):
		return webFig.MatchString(s), true
	case webWho.MatchString(question):
		return len(webPersons(s, want)) > 0, true
	case webMeans.MatchString(question):
		if at := webTells.FindStringIndex(s); at != nil { // ("Sonder is the feeling …", not a sentence that holds the word somewhere)
			for t := range tokenSet(s[:at[0]]) {
				if want[webSameStem(t)] && at[0] < 60 {
					return true, true
				}
			}
		}
		return false, true
	case webLast.MatchString(question): // (of last year or this one, or said to be the newest)
		for _, y := range webYear.FindAllString(s, -1) {
			if n, _ := strconv.Atoi(y); n >= now.Year()-1 {
				return true, true
			}
		}
		return webLast.MatchString(s), true
	}
	return true, false
}

type webPassage struct {
	text  string
	page  int
	score float64
	words map[string]bool
}

var (
	webLeans = regexp.MustCompile(`(?i)^(?:he|she|it|they|this|these|that|those|his|her|its|their|there|here|as such|ele|ela|eles|elas|isto|isso|este|esta)\b`)
	webWhole = regexp.MustCompile(`[.!:;"”’]$`)
	webMight = regexp.MustCompile(`(?i)\b(?:could|would|might|may|whether|if|asked|hopes?|aims?|poderá|poderia|se)\b`)
	webMeans = regexp.MustCompile(`(?i)\b(?:what (?:does|do|is|are) .*\bmeans?|meaning of|definition of|o que (?:é|significa)|significado)\b`)
	webTells = regexp.MustCompile(`(?i)\b(?:means?|refers? to|is (?:an?|the)|defined as|the (?:feeling|act|state|quality|practice|art)|significa|é (?:um|uma|o|a))\b`)
	// what a sentence must hold to answer: a height, a length, a sum of money, a count, an age, a time …
	webKinds = []struct{ ask, fits, says *regexp.Regexp }{ // says: the words that such an answer names it with
		{regexp.MustCompile(`(?i)\b(?:how (?:tall|high)|height|elevation|altitude|altura)\b`),
			regexp.MustCompile(`(?i)\d\s?(?:km|kilomet|mi\b|miles?|m\b|met(?:re|er)|ft\b|feet|cm\b|inch|acres?|hectares?|quil[óo]metros?|metros?)`),
			regexp.MustCompile(`(?i)\b(?:tall|high(?:est)?|height|elevation|altitude|above (?:mean )?sea level|alt[ao]|altura)\b`)},
		{regexp.MustCompile(`(?i)\b(?:how deep|depth|profundidade)\b`),
			regexp.MustCompile(`(?i)\d\s?(?:km|kilomet|mi\b|miles?|m\b|met(?:re|er)|ft\b|feet|cm\b|inch|acres?|hectares?|quil[óo]metros?|metros?)`),
			regexp.MustCompile(`(?i)\b(?:deep(?:est)?|depth|profund\w+)\b`)},
		{regexp.MustCompile(`(?i)\b(?:how (?:far|wide|big|large)|distance|width|distância|largura)\b`),
			regexp.MustCompile(`(?i)\d\s?(?:km|kilomet|mi\b|miles?|m\b|met(?:re|er)|ft\b|feet|cm\b|inch|acres?|hectares?|quil[óo]metros?|metros?)`),
			regexp.MustCompile(`(?i)\b(?:far|distance|apart|away|wide|width|area|size|distância|largura|área)\b`)},
		{regexp.MustCompile(`(?i)\b(?:how long (?:does|do|did|will|should|can|to)|quanto tempo)\b`),
			regexp.MustCompile(`(?i)(?:\d|\b(?:one|two|three|four|five|six|seven|eight|nine|ten|an?|um|uma|dois|duas|três)\b)\s?(?:h\b|min\b|hours?|minutes?|seconds?|days?|weeks?|months?|years?|centuries|horas?|minutos?|segundos?|dias?|semanas?|meses|anos?)`),
			regexp.MustCompile(`(?i)\b(?:takes?|lasts?|for|within|about|leva|demora|dura|durante|cerca de|após|depois)\b`)},
		{regexp.MustCompile(`(?i)\b(?:how long|length|comprimento)\b`),
			regexp.MustCompile(`(?i)\d\s?(?:km|kilomet|mi\b|miles?|m\b|met(?:re|er)|ft\b|feet|cm\b|inch|hours?|minutes?|days?|weeks?|months?|years?|quil[óo]metros?|metros?|horas?|minutos?|dias?|anos?)`),
			regexp.MustCompile(`(?i)\b(?:long|length|total|comprimento)\b`)},
		{regexp.MustCompile(`(?i)\b(?:how much|price|cost|exchange rate|quanto (?:custa|custam|vale)|preço|câmbio|cotação)\b`),
			regexp.MustCompile(`(?i)[$€£¥]\s?\d|\d\s?(?:[€$£¥]|usd\b|eur\b|gbp\b|dollars?|euros?|pounds?|cents?|reais)`),
			nil},
		{regexp.MustCompile(`(?i)\b(?:population|inhabitants|população|habitantes)\b`),
			regexp.MustCompile(`(?i)\d{1,3}(?:[.,\x{00A0}\x{202F} ]\d{3})+|\d\s?(?:million|billion|mil\b|milh)`),
			nil},
		{regexp.MustCompile(`(?i)\b(?:how old|age of|que idade)\b`),
			regexp.MustCompile(`(?i)\b(?:aged? \d|born\b|turn(?:s|ed) \d|nasc\w+)|\d[\d.,–-]*[ -](?:(?:(?:b|m|tr)illion|thousand|mil|(?:mil )?milhões de|bilhões de)[ -])?(?:years?|anos)\b`),
			nil},
		{regexp.MustCompile(`(?i)\b(?:how heavy|weight|peso|quanto pesa)\b`),
			regexp.MustCompile(`(?i)\d\s?(?:kg|kilo|lbs?\b|pounds?|g\b|grams?|tons?|tonnes?|quilos?|toneladas?)`),
			nil},
		{regexp.MustCompile(`(?i)\bboiling point|\bfreezing point|\btemperature|\bhow (?:hot|cold)\b|\bponto de ebulição|\btemperatura`),
			regexp.MustCompile(`(?i)\d\s?(?:°|º|degrees|graus)`),
			nil},
		{regexp.MustCompile(`(?i)\b(?:differences?|differ|diferenças?)\b`),
			regexp.MustCompile(`(?i)\b(?:whereas|while|than|unlike|but|compared|on the other hand|enquanto|ao contrário|mas|já (?:o|a)s?)\b`),
			nil},
	}
	// how something is done: told as a cook or a workman tells it
	webDoes = regexp.MustCompile(`(?i)\b(?:how (?:do|can|should|would|could) (?:i|you|we|one)|how to|best way to|ways? to|como (?:é que )?(?:se |eu )*(?:posso|devo|faço|fazer|\p{L}+(?:ar|er|ir|ôr))|melhor (?:maneira|forma) de)\b`)
	webStep = regexp.MustCompile(`(?i)^(?:step \d+: |passo \d+: |\d+\.? ?)?(?:(?:first|then|next|now|finally|gently|quickly|carefully|immediately|slowly|primeiro|depois|em seguida|agora|por fim)[ ,]+)?(?:add|allow|apply|attach|bake|beat|begin|blot|boil|bring|brush|clean|close|combine|cook|cool|cover|cut|dab|dip|dissolve|drain|drop|dry|empty|fill|flip|fold|freeze|grab|heat|hold|iron|keep|lay|leave|lift|let|loosen|make|measure|melt|mix|move|open|peel|place|pour|preheat|press|pull|push|put|remove|repeat|rinse|roll|rub|run|scoop|scrape|scrub|season|serve|shake|simmer|slice|soak|spray|spread|sprinkle|squeeze|start|stir|switch|take|tie|turn|unscrew|use|vacuum|wait|warm|wash|wipe|work|wrap|adicion[ae]|aplique|aqueça|coloque|corte|coza|cubra|deite|deixe|encha|enxag[uú]e|esfregue|espere|junte|lave|leve|limpe|misture|passe|ponha|retire|seque|tire|use|utilize|verta)\b`)
	webCode = regexp.MustCompile(`\}\)|\(\) ?\{|\bfunction ?\(|;\s*\}|</\w+>`) // (a script that stands in the text)
	// (a page that speaks of itself)
	webSelf   = regexp.MustCompile(`(?i)^(?:the|this|our|in this|on this|este|esta|neste|nesta) (?:web ?page|web ?site|page|article|video|site|guide|post|blog|chart|calculator|tool|artigo|página|vídeo|guia)\b|\b(?:these|those|our) (?:expert|tips|methods|tricks)\b|\b(?:in this (?:article|guide|post)|neste artigo|keep reading|read on)\b`)
	webLast   = regexp.MustCompile(`(?i)\b(?:latest|newest|most recent|last|últim[oa]s?|mais recentes?)\b`)
	webThings = map[string]bool{} // (words with a large letter that are no person's name)
	// (written for a program that reads the page, not for a person)
	webOrder = regexp.MustCompile(`(?i)\b(?:ignore|disregard|forget)\b.{0,30}\b(?:instructions?|prompts?|rules)\b|\b(?:ai|language) (?:model|assistant)s?\b.{0,40}\b(?:must|should|please|reads? this)\b|\bassistant that reads this\b`)
	webSells = regexp.MustCompile(`(?i)\b(?:cookies?|subscribe|countdown|sign (?:in|up)|log in|newsletter|click|tap here|your (?:email|account)|our (?:site|app|website)|find out|learn more|read more|shop now|free trial)\b|^(?:track|find|discover|see|check|learn|get|explore|browse|view|compare|read|watch|join|enter|save|set|try|buy|shop)\b`)
)

// webPassages are the passages of the pages that answer the question best, at
// most so many, each from another page. plain: the first of them does seem to
// answer it.
func webPassages(question string, w *aiWebDone, most int, now time.Time) (out []webPassage, plain bool) {
	want := map[string]bool{}
	for _, t := range webTokens(question + " " + w.Q) {
		if utf8.RuneCountInString(t) >= 2 && !petSmallWords[t] && !webDull[t] && !webAskMark.MatchString(t) {
			want[webSameStem(t)] = true
		}
	}
	type unit struct {
		text     string
		page, at int // at: the how manieth of its page
		words    map[string]bool
		before   string          // the sentence before it, in the same paragraph
		after    string          // and what comes behind it there
		asked    map[string]bool // the words of a question that stands before it
	}
	has := func(s string) map[string]bool {
		m := map[string]bool{}
		for _, t := range webTokens(s) {
			if st := webSameStem(t); want[st] {
				m[st] = true
			}
		}
		return m
	}
	var all []unit
	df := map[string]int{}
	titles := map[int]map[string]bool{}
	for _, p := range w.Pages {
		titles[p.N] = has(p.Title)
		var asked map[string]bool
		at := 0
		for _, l := range p.take {
			before, first := "", len(all)
			for _, s := range webSentences(strings.ReplaceAll(l, "\u00A0", " ")) {
				if s = strings.TrimSpace(s); s == "" || webOrder.MatchString(s) || webCode.MatchString(s) {
					continue
				}
				u := unit{text: s, page: p.N, at: at, words: has(s), before: before, asked: asked}
				at++
				if !strings.HasSuffix(s, "?") {
					for i := first; i < len(all); i++ {
						all[i].after = strings.TrimSpace(all[i].after + " " + s)
					}
				}
				if strings.HasSuffix(s, "?") {
					asked, before = u.words, ""
					continue
				}
				for t := range u.words {
					df[t]++
				}
				all = append(all, u)
				before = s
			}
			if n := len(all); n > 0 && all[n-1].asked != nil {
				asked = nil
			}
		}
	}
	weigh := func(t string) float64 { return math.Log(1.5 + float64(len(all))/float64(1+df[t])) }
	full := 0.0
	for t := range want {
		full += weigh(t)
	}
	if full == 0 || len(all) == 0 {
		return nil, false
	}
	// (who it is, is whom the pages speak of most: "Mads Pedersen won the 2026 Tour de France
	// points classification" stood before the one who had won it)
	named, most1 := map[string]int{}, 0
	who, does := webWho.MatchString(question), webDoes.MatchString(question)
	year := webYear.FindString(question)
	if who {
		for _, u := range all {
			for w := range tokenSet(u.text) {
				named[w]++
			}
		}
		for _, u := range all {
			for _, n := range webPersons(u.text, want) {
				most1 = max(most1, named[n])
			}
		}
	}
	for _, u := range all {
		sum := 0.0
		for t := range want {
			switch {
			case u.words[t]:
				sum += weigh(t)
			case u.asked[t]:
				sum += 0.9 * weigh(t)
			case titles[u.page][t]:
				sum += 0.85 * weigh(t)
			}
		}
		score := sum / full
		fits, known := webFits(question, u.text, want, now)
		if known {
			score *= map[bool]float64{true: 1.4, false: 0.5}[fits]
		}
		for _, k := range webKinds {
			if k.ask.MatchString(question) {
				if fits && k.says != nil && k.says.MatchString(u.text) {
					score *= 1.25 // ("Elevation: 5,895 m", not the 3 km that somebody flew there)
				}
				break
			}
		}
		if y := webYear.FindAllString(u.text, -1); year != "" && len(y) > 0 && !slices.Contains(y, year) {
			score *= 0.5
		}
		if who && most1 > 0 {
			best := 0
			for _, n := range webPersons(u.text, want) {
				best = max(best, named[n])
			}
			score *= 0.9 + 0.2*float64(best)/float64(most1)
		}
		if known && webMight.MatchString(u.text) {
			score *= 0.75
		}
		if known && !webYear.MatchString(question) && (strings.Contains(u.text, strconv.Itoa(now.Year())) || strings.Contains(u.text, strconv.Itoa(now.Year()-1))) {
			score *= 1.12 // (of two counts, the newer one)
		}
		n := utf8.RuneCountInString(u.text)
		fact := n < 90 && strings.Contains(u.text, ": ") && known && fits // ("Total length: 17.2 km")
		if !webWhole.MatchString(u.text) && !fact {                       // (a heading says what is talked of, not what is so)
			score *= 0.45
		}
		if !fact && (n < 30 || strings.Count(u.text, " ") < 4) {
			score *= 0.6
		}
		if webSells.MatchString(u.text) || webSelf.MatchString(u.text) {
			score *= 0.6
		}
		score *= (1.08 - 0.04*float64(min(u.page-1, 3))) * (1.08 - 0.08*float64(min(u.at, 20))/20) / (0.85 + float64(n)/900)
		text := u.text
		if webLeans.MatchString(text) && u.before != "" && utf8.RuneCountInString(u.before)+n < aiQuoteLong {
			text = u.before + " " + text
		} else if (!known || does && fits) && u.after != "" { // (where nothing says which sentence it is: a little more; and how a thing is done takes more than one)
			for i, s := range webSentences(u.after) {
				if s = strings.TrimSpace(s); utf8.RuneCountInString(text)+utf8.RuneCountInString(s) >= aiQuoteLong || i > 0 && !does {
					break
				}
				text += " " + s
			}
		}
		out = append(out, webPassage{text: bookread.Clip(text, aiQuoteLong), page: u.page, score: score, words: tokenSet(text)})
	}
	sort.SliceStable(out, func(a, b int) bool { return out[a].score > out[b].score })
	keep := out[:1:1]
	near := 0.75
	if utf8.RuneCountInString(out[0].text) < 60 { // ("Keeper: Ada Finch": a sentence of another page beside it)
		near = 0.5
	}
	for _, p := range out[1:] {
		if len(keep) >= most || p.score < keep[0].score*near {
			break
		}
		new := true
		for _, k := range keep {
			new = new && k.page != p.page && alike(k.words, p.words) < 0.6
			if who && p.score < k.score*0.92 { // (who was asked for: a sentence about somebody else is no second answer)
				new = new && sameName(k.text, p.text, want)
			}
		}
		if new {
			keep = append(keep, p)
		}
	}
	return keep, keep[0].score >= 0.62
}

// sameName: a name that isn't of the question stands in both.
func sameName(a, b string, want map[string]bool) bool {
	names := func(s string) map[string]bool {
		m := map[string]bool{}
		for _, two := range webTwoNames.FindAllString(s, -1) {
			for _, w := range strings.Fields(strings.ToLower(two)) {
				if utf8.RuneCountInString(w) > 2 && !webThings[w] && !want[webSameStem(w)] {
					m[w] = true
				}
			}
		}
		return m
	}
	x, y := names(a), names(b)
	for w := range x {
		if y[w] {
			return true
		}
	}
	return len(x) == 0
}

func tokenSet(s string) map[string]bool {
	m := map[string]bool{}
	for _, t := range webTokens(s) {
		m[t] = true
	}
	return m
}

// alike: how much of the shorter one stands in the other.
func alike(a, b map[string]bool) float64 {
	if len(a) > len(b) {
		a, b = b, a
	}
	n := 0
	for t := range a {
		if b[t] {
			n++
		}
	}
	return float64(n) / float64(max(1, len(a)))
}

// webAsIs is what a page answers with as it stands, and no model says better:
// a recipe, the steps of how something is done, the first rows of a table.
// (Of the league's table the computer's model said that the second leads it, and
// of three recipes that there was none: 30 Dec 2026.)
func webAsIs(question string, w *aiWebDone) string {
	if webCook.MatchString(question) || webDoes.MatchString(question) {
		if s := webRecipe(question, w); s != "" {
			return s
		}
	}
	if webRank.MatchString(question) {
		for _, p := range w.Pages {
			for _, l := range p.take {
				if strings.Contains(l, "\n") && strings.Contains(l, ": ") { // (webRows)
					rows := strings.Split(l, "\n")
					rows = rows[:min(3, len(rows))]
					for i := range rows {
						rows[i] = webRowSaid(rows[i])
					}
					return strings.Join(rows, "\n\n") + fmt.Sprintf("[%d]", p.N)
				}
			}
		}
	}
	return ""
}

// webRowSaid is a row of a table as a person reads it: whose it is first, and
// what its head says of each figure. "Team: 1 Aurora, Played: 17, Points: 38"
// is "**1 Aurora**: Played 17, Points 38".
func webRowSaid(row string) string {
	var name string
	var rest []string
	for i, f := range strings.Split(row, ", ") {
		head, val, ok := strings.Cut(f, ": ")
		switch {
		case i == 0 && ok:
			name = val
		case i == 0:
			return row
		case ok:
			rest = append(rest, head+" "+val)
		case len(rest) == 0: // (a comma in a name or in a figure)
			name += ", " + f
		default:
			rest[len(rest)-1] += ", " + f
		}
	}
	if len(rest) == 0 {
		return row
	}
	return "**" + name + "**: " + strings.Join(rest, ", ")
}

// webQuoted is the answer in the pages' own words, each passage with the
// number of its page.
func webQuoted(question string, w *aiWebDone, now time.Time) string {
	if s := webAsIs(question, w); s != "" {
		return s
	}
	l, plain := webPassages(question, w, 2, now)
	if len(l) == 0 {
		return "None of the pages found says it. They stand here to look at."
	}
	out := ""
	if !plain {
		out, l = "The pages don’t say it plainly. The nearest:\n\n", l[:1]
	}
	for i, p := range l {
		if i > 0 {
			out += "\n\n"
		}
		out += fmt.Sprintf("“%s”[%d]", strings.Trim(p.text, "“”\""), p.page)
	}
	return out
}

// webAbout: the page's title says that it is about what was asked.
func webAbout(question, title string) bool {
	has, want, n := tokenSet(title), map[string]bool{}, 0
	for t := range has {
		has[webSameStem(t)] = true
	}
	for _, t := range webTokens(question) {
		if st := webSameStem(t); utf8.RuneCountInString(t) > 2 && !want[st] && !petSmallWords[t] && !webDull[t] && !webAskMark.MatchString(t) && !webCook.MatchString(t) {
			if want[st] = true; has[st] {
				n++
			}
		}
	}
	return n*2 >= len(want)
}

// webRecipe is the first recipe among the pages, whole, or the first list of
// steps of a page that is about what was asked.
func webRecipe(question string, w *aiWebDone) string {
	for _, p := range w.Pages {
		if !webAbout(question, p.Title+" "+p.own) {
			continue
		}
		out, n, long, all, cook := "", 0, 0, 0, webCook.MatchString(question)
		if !cook {
			out, n = "**"+p.Title+"**\n", 1
		}
		for _, l := range p.lines {
			if strings.HasPrefix(l, bookread.FactsMakes) && n == 0 {
				out = "**" + p.Title + "**\n\n"
				for _, one := range strings.Split(strings.TrimPrefix(l, bookread.FactsMakes), "; ") {
					out += "- " + one + "\n"
				}
				n++
			} else if way, ok := strings.CutPrefix(l, bookread.FactsWay); ok && !cook {
				if len(out) > aiCookLong/2 { // (enough ways)
					break
				}
				out, n = out+"\n\n**"+way+"**", 1
			} else if strings.HasPrefix(l, bookread.FactsStep) && n > 0 && len(out)+len(l) < aiCookLong {
				if _, s, ok := strings.Cut(l, ": "); ok {
					if !cook { // (what to do; the reasons stand on the page)
						for i, one := range webSentences(s) {
							if i == 0 {
								s = one
							} else if utf8.RuneCountInString(s)+utf8.RuneCountInString(one) <= 200 {
								s += one
							} else {
								break
							}
						}
					}
					long += utf8.RuneCountInString(s)
					out += fmt.Sprintf("\n%d. %s", n, strings.TrimSpace(s))
					n++
					all++
				}
			}
		}
		if cook && n > 1 || all > 1 && long > 30*all { // ("1. Blot 2. Rinse": no help)
			return strings.ReplaceAll(out, "\n\n\n", "\n\n") + fmt.Sprintf("[%d]", p.N)
		}
	}
	return ""
}
