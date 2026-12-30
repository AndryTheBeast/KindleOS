package main

// Local AI before its model is asked: what the Kindle answers itself, what it
// looks up in what lies on it, and whether the web comes in (aiweb.go).
//
// In this order, the nearest first:
//
//	said to it          "remember that…", "what do you know about me?"  the Kindle's own words
//	asked in so many words   "search the web for…"                      the web
//	the Kindle's tools  tasks, calendar, notes                          aidoor_tools.go
//	what lies on it     the forecast, a dictionary, a Wikipedia pack     goes to the model as text
//	the web             a question about now, or a thing it doesn't know
//
// Without the computer the Kindle goes the same way, and its own small model
// stands at the end of it: aismall.go.

import (
	"context"
	"errors"
	"fmt"
	"log"
	"net/http"
	"regexp"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/AndryTheBeast/KindleOS/kernel/bookread"
	"github.com/AndryTheBeast/KindleOS/kernel/tiny"
)

// aiHow: the last answer once more, another way.
var aiHow = map[string]string{
	"shorter": "Say that again, much shorter: one or two sentences.",
	"simpler": "Say that again in simple, everyday words, as to somebody who knows nothing about it.",
}

const aiWebOff = "Looking on the web is switched off in Local AI’s settings."

// manner is what goes behind the instructions: the persona, and what is
// remembered of the owner and touches the question.
func (d *aiDoor) manner(persona, question string) string {
	out := d.along(question)
	if persona = strings.TrimSpace(persona); persona != "" {
		out = "\n" + persona + out
	}
	return out
}

// first is what comes before the Kindle's tools. over: it is answered, and
// the model isn't asked. w: the web was looked at, as the person said.
func (d *aiDoor) first(ctx context.Context, msgs []ChatMessage, in aiAsk, j *Job) (over bool, w *aiWebDone) {
	text := strings.TrimSpace(msgs[len(msgs)-1].Text)
	own := func(say string) (bool, *aiWebDone) {
		j.ours(say)
		return true, nil
	}
	if say := darkTalk(text); say != "" { // (before anything else, whoever answers: smalltalk.go)
		return own(say)
	}
	if in.Web == "no" {
		return false, nil
	}
	if in.Web == "yes" { // the person saw the words and tapped
		if d.webMode() == "never" {
			return own(aiWebOff)
		}
		q := webTrim(in.Query)
		if q == "" {
			q = d.webWords(ctx, msgs, j)
		}
		return false, d.webNow(ctx, q, text, j)
	}
	if say := d.ownWords(text); say != "" {
		return own(say)
	}
	if words := drawAsked(msgs); words != "" && in.For == "chat" && !d.k.kidsOn() && d.k.Backgrounds != nil {
		log.Printf("ai: tools: a drawing is asked for")
		if w := readWish(words); w.empty() && len(w.Missing) == 0 { // ("Can you draw?")
			return own(drawCan)
		}
		j.mu.Lock()
		j.Tool = d.call(aiToolDraw.Name, map[string]any{"prompt": words})
		j.mu.Unlock()
		return true, nil
	}
	if webSaid(text) != "" {
		if d.webMode() == "never" {
			return own(aiWebOff)
		}
		// (it was told to search: that is the yes; the words are shown with the answer)
		return false, d.webNow(ctx, d.webWords(ctx, msgs, j), text, j)
	}
	return false, nil
}

// webNow looks, and what was looked up stands in the job for the page.
func (d *aiDoor) webNow(ctx context.Context, q, question string, j *Job) *aiWebDone {
	w := d.webLook(ctx, q, question, j)
	log.Printf("ai: web: searched, %d pages, failed: %v", len(w.Pages), w.Failed != "")
	j.mu.Lock()
	j.Web = w
	j.mu.Unlock()
	return w
}

// second is what comes after the tools, for a message that is none of theirs:
// what lies on the Kindle (note, for the model), or the web, or the offer to
// look there.
func (d *aiDoor) second(ctx context.Context, msgs []ChatMessage, j *Job) (note string, offer bool, w *aiWebDone) {
	text := strings.TrimSpace(msgs[len(msgs)-1].Text)
	u, _ := d.k.tinyUnderstand(text)
	if from, found := d.near(text, u); found != "" {
		j.mu.Lock()
		j.From = from
		j.mu.Unlock()
		log.Printf("ai: near: found in %s", from)
		return "\n\n[The reader looked in its own " + from + " and found:\n" + found + "\n]\nAnswer the person's message from this, briefly. If what they asked for isn't in it, say so.", false, nil
	}
	mode := d.webMode()
	if mode == "never" || !d.k.Dev.Status().Online {
		return "", false, nil
	}
	fresh := webNew(text, d.k.now())
	if !fresh && !(mode == "auto" && webFact(text, u)) {
		return "", false, nil
	}
	q := d.webWords(ctx, msgs, j)
	if utf8.RuneCountInString(q) < 3 {
		return "", false, nil
	}
	yours := mode == "auto" && d.webYours(q)
	if mode == "ask" || yours {
		d.offer(j, q, map[bool]string{true: "yours", false: "new"}[yours])
		return "", true, nil
	}
	return "", false, d.webNow(ctx, q, text, j)
}

// unsure: the model's first sentence said that it doesn't know, and the web
// may be asked by itself. true: the answer is written.
func (d *aiDoor) unsure(ctx context.Context, in aiAsk, system string, j *Job) bool {
	msgs := in.messages()
	text := strings.TrimSpace(msgs[len(msgs)-1].Text)
	if !d.webCould(text) || !d.k.Dev.Status().Online {
		return false
	}
	q := d.webWords(ctx, msgs, j)
	if utf8.RuneCountInString(q) < 3 || d.webYours(q) {
		return false
	}
	w := d.webNow(ctx, q, text, j)
	if len(w.Pages) == 0 {
		return false
	}
	_, err := d.webAnswer(ctx, text, d.manner(strings.TrimSpace(in.System), text), in, w, j)
	return err == nil
}

// webCould: a message that a search may answer at all.
func (d *aiDoor) webCould(text string) bool {
	n := utf8.RuneCountInString(text)
	return n >= 6 && n <= 240 && !webOwnThings.MatchString(text) && !webMakes.MatchString(text) && !webYou.MatchString(text) && webQuestion(text)
}

// after: the answer is there. It may not have known, and the message may say
// something of its writer.
func (d *aiDoor) after(in aiAsk, text string, j *Job) {
	msgs := in.messages()
	asked := strings.TrimSpace(msgs[len(msgs)-1].Text)
	j.mu.Lock()
	from := j.From
	j.mu.Unlock()
	head := string([]rune(text)[:min(400, utf8.RuneCountInString(text))])
	if in.Web == "" && in.How == "" && from == "" && d.webMode() != "never" && d.webCould(asked) && webUnsure.MatchString(head) && d.k.Dev.Status().Online {
		if q := webPlainWords(msgs); utf8.RuneCountInString(q) >= 3 {
			d.offer(j, q, "unsure")
		}
	}
	if in.How != "" || in.Tool != nil {
		return
	}
	if k := d.notices(asked); k != nil {
		j.mu.Lock()
		j.Keep = k
		j.mu.Unlock()
	}
}

// webPlainWords: the words to search for, from the question itself and, where it
// points back ("How tall is it?"), the one before. The model isn't asked.
func webPlainWords(msgs []ChatMessage) string {
	last := len(msgs) - 1
	for last >= 0 && msgs[last].Role != "user" {
		last--
	}
	if last < 0 {
		return ""
	}
	asked := strings.TrimSpace(msgs[last].Text)
	if q := webSaid(asked); q != "" {
		return q
	}
	q := webTrim(webLead.ReplaceAllString(asked, ""))
	if webBack.MatchString(asked) && len(strings.Fields(asked)) <= 9 {
		for i := last - 1; i >= 0; i-- {
			if msgs[i].Role == "user" {
				return webTrim(webLead.ReplaceAllString(msgs[i].Text, "") + " " + q)
			}
		}
	}
	return q
}

// webRoutes: POST /api/ai/web {messages} → {q, by, ask}: the words that "Look
// it up" under an answer would search for. Nothing is searched here. ask: they
// are shown first, also where the web is looked at without a question.
func (d *aiDoor) webRoutes(mux *routeMux) {
	mux.HandleFunc("/api/ai/web", func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodPost {
			writeErr(w, 405, errors.New("POST"))
			return
		}
		var in struct{ Messages []ChatMessage }
		if err := readJSON(r, &in); err != nil {
			writeErr(w, 400, err)
			return
		}
		mode := d.webMode()
		if mode == "never" {
			writeErr(w, 403, errors.New(aiWebOff))
			return
		}
		q := webPlainWords(in.Messages)
		writeJSON(w, map[string]any{"q": q, "by": d.webBy(), "ask": mode != "auto" || utf8.RuneCountInString(q) < 3 || d.webYours(q)})
	})
}

// ------------------------------------------------------------ what lies on the Kindle

// near looks in what the Kindle has by itself: the forecast it keeps, the
// dictionaries and the Wikipedia packs on it. from "" where none has it.
func (d *aiDoor) near(text string, u tinyUnderstood) (from, found string) {
	if d.k.kidsOn() || u.Sure < tinySure || utf8.RuneCountInString(text) > 160 {
		return "", ""
	}
	switch u.Intent {
	case "weather":
		if s := d.nearWeather(text, u); s != "" {
			return "Weather", s
		}
	case "define":
		if s := d.nearWord(u.What); s != "" {
			return "Dictionary", s
		}
	case "wiki":
		if s := d.nearWiki(text, u.What); s != "" {
			return "Wikipedia pack", s
		}
	}
	return "", ""
}

// (what the Kindle's reading takes for a time: "in Paris tomorrow")
var nearPlace = regexp.MustCompile(`(?i)\b(?:in|at|near|around|over|em|no|na)\s+(?:the\s+)?(\p{L}{2,})`)

var nearTimes = func() map[string]bool {
	m := map[string]bool{}
	for _, w := range strings.Fields("the an one two three four five few next coming morning afternoon evening night noon midnight weekend week hour hours day days minutes home here my time moment january february march april may june july august september october november december general total uma um dois duas três próximo próxima fim manhã tarde noite sábado domingo casa meu minha momento janeiro fevereiro março abril maio junho julho agosto setembro outubro novembro dezembro") {
		m[w] = true
	}
	return m
}()

// nearWeather: only for the place whose forecast this is. "Will it rain in
// Paris?" is not answered with the sky over the owner's house.
func (d *aiDoor) nearWeather(text string, u tinyUnderstood) string {
	if d.k.Weather == nil {
		return ""
	}
	f := d.k.Weather.Cached()
	if f == nil || len(f.Daily) == 0 {
		return ""
	}
	places := []string{u.Place}
	for _, m := range nearPlace.FindAllStringSubmatch(text, -1) {
		if !nearTimes[strings.ToLower(m[1])] {
			places = append(places, m[1])
		}
	}
	for _, p := range places {
		if p = strings.ToLower(strings.TrimSpace(p)); p != "" && !strings.Contains(strings.ToLower(f.Place), p) {
			return ""
		}
	}
	now := d.k.now()
	at := time.Unix(f.Updated, 0).In(now.Location())
	if now.Sub(at) > 36*time.Hour {
		return ""
	}
	deg, wind := "°C", "km/h"
	if f.Units == "imperial" {
		deg, wind = "°F", "mph"
	}
	var b strings.Builder
	fmt.Fprintf(&b, "Forecast for %s, fetched %s.\nNow: %.0f%s, %s, wind %.0f %s.\n", f.Place, at.Format("Monday 15:04"), f.Temp, deg, strings.ToLower(f.Text), f.Wind, wind)
	for i, day := range f.Daily {
		t, err := time.Parse("2006-01-02", day.Date)
		if err != nil || i > 7 {
			continue
		}
		name := t.Format("Monday 2 January")
		switch day.Date {
		case now.Format("2006-01-02"):
			name = "Today, " + name
		case now.AddDate(0, 0, 1).Format("2006-01-02"):
			name = "Tomorrow, " + name
		}
		if day.Date < now.Format("2006-01-02") {
			continue
		}
		fmt.Fprintf(&b, "%s: %s, %.0f to %.0f%s, chance of rain %d %%", name, strings.ToLower(day.Text), day.Min, day.Max, deg, day.Rain)
		if len(day.Sunrise) > 11 && len(day.Sunset) > 11 && i < 2 {
			fmt.Fprintf(&b, ", sunrise %s, sunset %s", day.Sunrise[11:min(16, len(day.Sunrise))], day.Sunset[11:min(16, len(day.Sunset))])
		}
		b.WriteString(".\n")
	}
	return strings.TrimSpace(b.String())
}

func (d *aiDoor) nearWord(word string) string {
	word = strings.Trim(strings.TrimSpace(word), "“”\"'’?.!,")
	if d.k.Dicts == nil || word == "" || len(strings.Fields(word)) > 3 {
		return ""
	}
	for _, r := range d.k.Dicts.Lookup(word, "") {
		var b strings.Builder
		n := 0
		for _, e := range r.Entries {
			for _, s := range e.S {
				if n >= 5 || s.G == "" {
					break
				}
				n++
				fmt.Fprintf(&b, "%s (%s): %s", e.W, e.P, s.G)
				if s.X != "" {
					b.WriteString(" Example: " + s.X)
				}
				b.WriteString("\n")
			}
		}
		if n > 0 {
			return strings.TrimSpace(b.String())
		}
	}
	return ""
}

// nearWiki: the article of a pack on this Kindle that is called as what was
// asked for, its beginning and the lines that touch the question.
func (d *aiDoor) nearWiki(text, what string) string {
	p := d.nearPage(text, what)
	if p == nil {
		return ""
	}
	head := ""
	if len(p.lines) > 0 {
		head = bookread.Clip(p.lines[0], 700)
	}
	out := p.Title + "\n" + head
	for _, s := range p.take {
		if s != head && utf8.RuneCountInString(out) < 1800 {
			out += "\n" + s
		}
	}
	return out
}

// nearPage is that article: its lines, and those that touch the question.
func (d *aiDoor) nearPage(text, what string) *aiPage {
	what = webTrim(webLead.ReplaceAllString(what, ""))
	if d.k.WikiPacks == nil || what == "" {
		return nil
	}
	lang := tiny.Speaks(tiny.Tokens(text))
	for _, l := range []string{lang, "en"} {
		for _, r := range d.k.WikiPacks.Search(l, what, 2) {
			a := d.k.WikiPacks.Article(l, r.Title)
			if a == nil || !webTitled(a.Title, what) {
				continue
			}
			p := &aiPage{Title: a.Title}
			for _, b := range a.Blocks {
				if s := oneLine(blockText(b)); utf8.RuneCountInString(s) > 20 {
					p.lines = append(p.lines, s)
				}
			}
			webPick(text, []*aiPage{p})
			return p
		}
		if lang == "en" {
			break
		}
	}
	return nil
}

// webTitled: the article is about what was asked for: every word of it that
// says something stands in the title.
func webTitled(title, what string) bool {
	have := map[string]bool{}
	for _, w := range webTokens(title) {
		have[webStem(w)] = true
	}
	n := 0
	for _, w := range webTokens(what) {
		if petSmallWords[w] || webDull[w] {
			continue
		}
		if n++; !have[webStem(w)] {
			return false
		}
	}
	return n > 0
}
