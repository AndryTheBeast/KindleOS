package main

import (
	"errors"
	"net/http"
	"strings"
	"time"
	"unicode"
)

// Its voice (item 75, part 8; the base of the local AI, step c).
//
// Asked something its rules have no answer to, the pet can answer in whole
// sentences of its own through a model: this Kindle's own small one, or the
// computer's (kosbridge's local AI, which runs on the computer's own
// processor). Which, if any, is its owner's choice: Settings › Companion ›
// Its voice. "rules" unless they say otherwise, and a child's pet keeps to
// its rules. No cloud is asked from here, ever: Gemini and Claude stay rows
// its owner taps.
//
// What a model is told: who the pet is (its name, kind and age), how it is
// now, the day and the hour, how long the two have been together, and the
// question as it was typed. This Kindle's own model is also given the
// sentences its owner told it that fit the question ("What I know about
// you"); the computer is not, because those never leave the Kindle. Nothing
// of the owner's notes, books or calendar goes to either.
//
//	GET  /api/pet/voice[?all=1] → {voice, can: {kindle, computer}} (all: the computer is asked whether its AI is ready, whatever the voice)
//	POST /api/pet/say {text} → {by: "rules", why} (the page's own words, and why no model)
//	                          or {by, name, id}: the answer is read at /api/ai/jobs/<id>
//
// The answer comes through the one door (aidoor.go), whole sentences at a
// time, and its page says who answered.

const (
	petSayLong  = 300 // letters of a question
	petSayWords = 60  // the most a model writes back: two or three sentences
)

var petVoices = []string{"rules", aiKindle, aiComputer}

// voice is which brain its owner chose, as far as it can be used now, and
// why not when it cannot.
func (p *petKeeper) voice() (brain, why string) {
	if p.k == nil || p.k.Settings == nil || p.k.Door == nil || p.k.kidsOn() {
		return "rules", ""
	}
	switch v := p.k.Settings.String("pet.voice"); v {
	case aiKindle:
		if p.k.Tiny == nil || p.k.Tiny.model(".ktm") == "" {
			return "rules", "This Kindle has no model of its own yet."
		}
		return aiKindle, ""
	case aiComputer:
		if !p.k.Door.paired() {
			return "rules", "No computer is connected."
		}
		return aiComputer, ""
	}
	return "rules", ""
}

// petAgeWords: how a model is told its age.
var petAgeWords = map[string]string{"baby": "a baby", "child": "a child", "young": "young", "grown": "grown up", "wise": "old and wise"}

// petHowWords: how it is, said to itself (petHow's words).
var petHowWords = map[string]string{"Not well": "you are not well today", "In a hurry": "you have to go, in a hurry", "Grumpy": "you are a little grumpy",
	"Sleepy": "you are sleepy", "Hungry": "you are hungry", "Dusty": "you are a bit dusty and would like a wash", "Bored": "you are a little bored",
	"Wants a cuddle": "you would like a cuddle", "Glad": "you are glad", "In the tub": "you are in the tub", "Eating": "you are eating", "Playing": "you are playing",
	"In your hands": "you are being held", "Content": "you are well"}

// sayCard is who the pet is, for a model. The Kindle's own gets a short one
// (it reads a word or two a second) with what its owner told it that fits.
func (p *petKeeper) sayCard(brain string, f *petFace, t time.Time, told []string) string {
	kind := strings.ToLower(f.KindName)
	how := petHowWords[petHow(f)]
	if how == "" {
		how = "you are well"
	}
	if brain == aiKindle {
		card := "You are " + f.Name + ", a small " + kind + ", somebody's pet and friend. Now " + how + ". Answer as " + f.Name + ", in one short, warm sentence."
		for i, s := range told {
			if i == 2 { // (two at the most: every word is paid for in seconds)
				break
			}
			card += " You know: " + strings.TrimRight(s, ".!?") + "."
		}
		return card
	}
	age := petAgeWords[f.Age]
	if age == "" {
		age = "small"
	}
	together := "You came out of your egg today."
	if f.Days > 0 {
		together = "You have been together for " + petCount(f.Days, "day", "days") + "."
	}
	return "You are " + f.Name + ", a " + kind + ", " + age + ". You live on somebody's E-Ink reader as their companion pet: a small friend, not an assistant. " +
		"Speak as " + f.Name + " in the first person, warmly and plainly, in one or two short sentences. No lists, no headings, no emoji. " +
		"You give no advice on health, law or money, and you make up no facts about your owner: if you don't know, say so in your own way. " +
		"It is " + t.Format("Monday, 2 January 2006") + ", " + p.clockWord(t.Hour()*60+t.Minute()) + ". " + together + " Right now " + how + "."
}

type petSayIn struct {
	Text string `json:"text"`
}

// say starts an answer in its own voice, or says that its rules answer.
func (p *petKeeper) say(in petSayIn) (map[string]any, error) {
	text := strings.Join(strings.FieldsFunc(in.Text, func(r rune) bool { return unicode.IsSpace(r) || unicode.IsControl(r) }), " ")
	if text == "" {
		return nil, petErr(400, "Say something first.")
	}
	if r := []rune(text); len(r) > petSayLong {
		return nil, petErr(400, "That is a lot at once: say it in fewer words.")
	}
	p.mu.Lock()
	s, t := p.load(), p.now()
	if s == nil || s.Hatched == 0 {
		p.mu.Unlock()
		return nil, petErr(409, "There is no companion yet.")
	}
	if p.live(s, t) { // (as it is now: it may have fallen asleep since it was last looked at)
		_ = p.save(s)
	}
	f, _, _ := p.face(s, t)
	p.mu.Unlock()
	if f.Asleep {
		return map[string]any{"by": "rules", "why": f.Name + " is asleep."}, nil
	}
	brain, why := p.voice()
	if brain == "rules" {
		return map[string]any{"by": "rules", "why": why}, nil
	}
	var told []string
	if brain == aiKindle { // (what its owner told it stays on the Kindle: the computer's model is not given it)
		told = p.knowsAbout(text)
	}
	j, _, err := p.k.Door.ask(aiAsk{Kind: "text", For: "pet", Brain: brain, System: p.sayCard(brain, f, t, told), Text: text, Max: petSayWords})
	if err != nil {
		return map[string]any{"by": "rules", "why": err.Error()}, nil
	}
	return map[string]any{"by": brain, "name": aiNames[brain], "id": j.ID}, nil
}

func (p *petKeeper) sayRoutes(mux *routeMux) {
	mux.HandleFunc("/api/pet/voice", func(w http.ResponseWriter, r *http.Request) {
		v := "rules"
		if p.k.Settings != nil {
			for _, known := range petVoices {
				if p.k.Settings.String("pet.voice") == known {
					v = known
				}
			}
		}
		// (the computer: connected, and its local AI set up and switched on; asked for only when it is the voice chosen)
		pc := p.k.Door != nil && p.k.Door.paired()
		if pc && (v == aiComputer || r.URL.Query().Get("all") != "") {
			pc = p.k.Door.computer(r.Context(), false).Ready
		}
		writeJSON(w, map[string]any{"voice": v, "can": map[string]bool{
			aiKindle:   p.k.Tiny != nil && p.k.Tiny.model(".ktm") != "",
			aiComputer: pc,
		}})
	})
	mux.HandleFunc("/api/pet/say", func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodPost {
			writeErr(w, 405, errors.New("POST"))
			return
		}
		var in petSayIn
		if err := readJSON(r, &in); err != nil {
			writeErr(w, 400, err)
			return
		}
		out, err := p.say(in)
		if err != nil {
			petFail(w, err)
			return
		}
		writeJSON(w, out)
	})
}
