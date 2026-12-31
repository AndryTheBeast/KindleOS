package main

// The pet takes an interest in its owner (point 12).
//
// It asks one question a day, never two: what it doesn't know yet, from the
// list below, or how something went that it was told of ("How did the exam
// go?"). "Not now" puts a question off for two weeks, "Don't ask that" for
// good. What it is answered is kept as a sentence its owner can read and
// strike out ("What I know"), like everything it was told: 200 at the most,
// in groups. Asked, picked and remembered by code; no model has a part in it.
//
// What it may look at to know its owner better has a switch each (Settings ›
// Companion › What it looks at): reading, habits, focus, tasks, the calendar
// and games are on, notes and the journal off until their owner says
// otherwise. Nothing of it leaves the Kindle, and in the Kids profile it
// learns nothing at all.
//
//	pet/asks  what was asked and how it was taken; what has a day of its own
//	pet/mind  what it thinks of things: asked again, it says the same

import (
	"encoding/json"
	"regexp"
	"strconv"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/AndryTheBeast/KindleOS/kernel/tiny"
)

// ------------------------------------------------------------ what it may look at

var petSeesKinds = []struct {
	ID, Name, Sub string
	On            bool
}{
	{"reading", "Reading", "Your books, when you read, who wrote them", true},
	{"habits", "Habits", "Which you keep, and for how long", true},
	{"focus", "Focus", "Which days you work on", true},
	{"tasks", "To-Do", "When you get things done", true},
	{"calendar", "Calendar", "Your fuller days, and how something went", true},
	{"games", "Games", "What you two play most", true},
	{"notes", "Notes", "What you wrote about yourself there", false},
	{"journal", "Journal", "What you wrote about yourself there", false},
}

// sees: may it look at that to know its owner better?
func (p *petKeeper) sees(what string) bool {
	if p.k == nil || p.k.Settings == nil {
		return true
	}
	for _, s := range petSeesKinds {
		if s.ID == what {
			return p.k.Settings.Bool("pet.sees."+what, s.On)
		}
	}
	return false
}

// ------------------------------------------------------------ groups

type petGroupName struct {
	ID   string `json:"id"`
	Name string `json:"name"`
}

var petGroupNames = []petGroupName{{"people", "People"}, {"likes", "Likes and dislikes"}, {"days", "Days"}, {"work", "Work"}, {"books", "Books"}, {"you", "You"}}

var (
	petGrPeople = regexp.MustCompile(`(?i)\b(?:sisters?|brothers?|mother|father|mum|mom|dad|parents|wife|husband|partner|girlfriend|boyfriend|sons?|daughters?|kids?|child|children|friends?|neighbou?rs?|grand\w+|aunt|uncle|cousins?|niece|nephew|family|cats?|dogs?|horse|bird|rabbit|irma|irmao|mae|pai|mulher|marido|namorad[oa]|filh[oa]s?|amig[oa]s?|avo|ti[oa]|prim[oa]s?|gat[oa]|cao)\b`)
	petGrDays   = regexp.MustCompile(`(?i)\b(?:birthday|anniversary|exam|wedding|holidays?|aniversario|on (?:mon|tues|wednes|thurs|fri|satur|sun)days?|every (?:day|week|month|year|morning|evening)|weekends?|sundays|mornings|evenings|usually|always|never)\b|\b\d{1,2} (?:january|february|march|april|may|june|july|august|september|october|november|december)\b`)
	petGrWork   = regexp.MustCompile(`(?i)\b(?:work|works|job|office|boss|colleagues?|profession|study|studies|teach|teacher|nurse|doctor|engineer|school|university|company|trabalho|estudo|emprego)\b`)
	petGrBooks  = regexp.MustCompile(`(?i)\b(?:books?|read|reading|novels?|authors?|stories|poems?|poetry|fantasy|crime|science fiction|thrillers?|comics|chapters?|series|livros?|ler|leio)\b`)
	petGrLikes  = regexp.MustCompile(`(?i)\b(?:like|love|hate|prefer|enjoy|dislike|adore|favou?rite|can['’]?t stand|afraid of|scared of|allergic|eat|drink|collect|play|gosto|adoro|odeio|prefiro|como|bebo|vegetarian|vegan)\b`)
)

// petGroupOf: which of the page's groups a sentence belongs to.
func petGroupOf(text, frame string) string {
	text += "\n" + talkPlain(text) // (once more without accents: for the rules, a word ends at one)
	switch {
	case strings.Contains(frame, "birthday"), strings.HasPrefix(frame, "day "):
		return "days"
	case frame == "work", frame == "study", frame == "my job", frame == "my profession":
		return "work"
	case petGrPeople.MatchString(text) && !strings.HasPrefix(frame, "my favourite"):
		return "people"
	case petGrBooks.MatchString(text):
		return "books"
	case petGrWork.MatchString(text):
		return "work"
	case petGrDays.MatchString(text) && !petGrLikes.MatchString(text):
		return "days"
	case petGrLikes.MatchString(text):
		return "likes"
	}
	return "you"
}

// ------------------------------------------------------------ what is told in a talk

const petRel = `(?:(?:best|oldest|youngest|older|younger|little|big|eldest|twin) )?(?:sister|brother|mother|father|mum|mom|dad|wife|husband|partner|girlfriend|boyfriend|son|daughter|friend|grandmother|grandfather|grandma|grandpa|aunt|uncle|cousin|cat|dog|niece|nephew)`

// (what only a companion asks to keep: too small for an assistant)
var petTellings = toldRules([][2]string{
	{`i(?:['’]m| am) (?:really |very |a bit |a little )?(?:afraid|scared|terrified) of ` + toldAny, ""},
	{`i (?:usually|always|often|normally|mostly) (?:get up|wake up|go to bed|go for|have|eat|drink|read|walk|run|swim|cook|sing|listen|write|call|visit|watch|play|sleep|work) ?` + `[^.!?]{0,90}`, ""},
	{`i (?:grew up|was raised) ` + toldAny, "grew up"},
	{`i used to ` + toldAny, ""},
	{`i(?:['’]ve| have) always wanted to ` + toldAny, ""},
	{`i want to (?:become|be) ` + toldAny, "want to be"},
	{`i can (?:play|speak|swim|ride|sing|dance|cook|draw|knit|juggle|whistle) ?[^.!?]{0,80}`, ""},
	{`my ` + petRel + ` (?:lives|works|likes|loves|hates|studies|plays|has|collects) ` + toldAny, ""},
	{`(?:my|the) (?:best thing|nicest thing|worst thing) (?:about|of|in) ` + toldAny, ""},
})

// petToldIn is toldIn with what a companion likes to hear besides.
func petToldIn(text string) *toldNotice {
	if n := toldIn(text); n != nil {
		return n
	}
	if strings.TrimSpace(text) == "" || utf8.RuneCountInString(text) > 400 || strings.ContainsAny(text, "“”\"«»`") || toldJob.MatchString(text) {
		return nil
	}
	for _, s := range toldSplit(text) {
		s = strings.TrimSpace(toldLead.ReplaceAllString(strings.TrimRight(s, ".! "), ""))
		if s == "" || strings.HasSuffix(s, "?") || petYouWord.MatchString(s) {
			continue
		}
		if at := toldThen.FindStringIndex(s); at != nil {
			s = s[:at[0]]
		}
		for _, r := range petTellings {
			if r.re.MatchString(s) {
				return &toldNotice{Text: toldUp(toldSentence(s, petToldLong-1)) + ".", Frame: r.frame}
			}
		}
	}
	return nil
}

// petKeep is "Shall I remember that?" under a line of the talk.
type petKeep struct {
	Text  string `json:"text"`
	Frame string `json:"frame,omitempty"`
	Day   string `json:"day,omitempty"` // it has a day of its own: asked about then
	Time  string `json:"time,omitempty"`
	What  string `json:"what,omitempty"` // "the exam"
	Said  string `json:"said,omitempty"` // yes | no: what was answered
	ID    string `json:"id,omitempty"`   // what it was kept as, for taking it back
}

var (
	petLikesRe = regexp.MustCompile(`(?i)^i(?: really| always| usually| also| mostly| absolutely)? (?:like|love|prefer|enjoy|adore|collect|play) (.+)$`)
	petHatesRe = regexp.MustCompile(`(?i)^i(?: really| absolutely)? (?:(?:do not|don['’]?t|never|can['’]?t|cannot) (?:like|eat|drink|stand|enjoy)|hate|dislike) (.+)$`)
	petIsA     = regexp.MustCompile(`(?i)^i(?:['’]m| am)(?: also)? (an? .+)$`)
	petFavIs   = regexp.MustCompile(`(?i)^my favou?rite [\p{L} -]{2,30}? (?:is|are) (.{1,40})$`)
	petKinIs   = regexp.MustCompile(`(?i)^my (` + petRel + `) `)
	petCalled  = regexp.MustCompile(`(?i)^my (.+?)(?:['’]s name)? (?:is|are)(?: called| named)? ([\p{Lu}][\p{L}'’-]+)$`)
)

// hears is what it says to something its owner told of themselves, with the
// question whether it may keep it.
func (h *petHears) hears(n *toldNotice, text string) *petReply {
	kn := &toldKept{Told: h.told}
	plain := strings.TrimRight(n.Text, ".")
	if h.kids {
		return h.says(nil, "How nice to know! I keep nothing in here, but I heard you.", "Is that so? Tell me more!")
	}
	if kn.has(n.Text) {
		return h.says(nil, "I remember! You told me before.", "I know, and I haven’t forgotten it.")
	}
	r := &petReply{Topic: plain}
	keep := &petKeep{Text: n.Text, Frame: n.Frame}
	if n.Asked {
		r.Text = h.one("I shall keep it.", "Noted, in my best writing.", "That one stays with me.")
		keep.Said = "yes"
		r.Keep = keep
		return r
	}
	// (a day comes with it: "my exam is on Friday" is asked about when it was)
	if d := h.planned(text); d != nil && d.Keep != nil && !strings.Contains(n.Frame, "birthday") {
		return d
	}
	thing := func(re *regexp.Regexp) string {
		if m := re.FindStringSubmatch(plain); m != nil {
			return petThing(m[1])
		}
		return ""
	}
	switch m := petCalled.FindStringSubmatch(plain); {
	case m != nil && n.Frame != "name" && !strings.HasPrefix(n.Frame, "my favou"):
		r.Text = h.one(m[2]+". That is a good name. What is "+m[2]+" like?", m[2]+"! Now I know who you mean. What do you like about "+m[2]+"?")
	case n.Frame == "name":
		r.Text = h.one("That suits you.", "A good name. I shall say it with care.")
	case strings.Contains(n.Frame, "birthday"), strings.Contains(strings.ToLower(plain), "birthday is"):
		r.Text = h.one("A day to keep in mind! I shall remind you when it comes.", "Birthdays are my favourite kind of day. I shall think of it.")
	case n.Frame == "food" || strings.Contains(strings.ToLower(plain), "allergic"):
		r.Text = h.one("Good to know, before I offer you anything.", "Then I eat that for you.")
	case n.Frame == "home" || n.Frame == "from":
		r.Text = h.one("What do you see from your window there?", "Do you like it there?")
	case n.Frame == "work" || n.Frame == "study":
		r.Text = h.one("What do you like best about it?", "Is it a good place to be all day?")
	case n.Frame == "age":
		r.Text = h.one("A good age. I am younger, and I snore more.")
	default:
		if m := petIsA.FindStringSubmatch(plain); m != nil {
			o := petThing(m[1])
			if o == "" {
				o = "that"
			}
			r.Text = strings.ReplaceAll(h.one("%O! What do you like best about it?", "%O! I would have guessed something like that. Is it a good life?"), "%O", toldUp(o))
		} else if o := thing(petHatesRe); o != "" {
			r.Text = strings.ReplaceAll(strings.ReplaceAll(h.one("No %o, then. I shall keep %t away from you.", "Not everybody has to like %o. What is wrong with %t?"), "%o", o), "%t", petThem(o))
		} else if o := thing(petLikesRe); o != "" {
			r.Text = strings.ReplaceAll(strings.ReplaceAll(h.one("%O! What do you like about it?", "%O! How did that begin?", "I like that you like %o."), "%O", toldUp(o)), "%o", o)
			if petPlural(o) {
				r.Text = strings.ReplaceAll(r.Text, "about it?", "about them?")
			}
		} else if o := thing(petFavIs); o != "" {
			r.Text = strings.ReplaceAll(h.one("%O. A good choice, I think.", "%O! Since when?"), "%O", toldUp(o))
		} else if m := petKinIs.FindStringSubmatch(plain); m != nil {
			r.Text = strings.ReplaceAll(h.one("Now I know your %o a little better.", "Is that so! What else should I know about your %o?"), "%o", strings.ToLower(m[1]))
		} else {
			r.Text = h.one("I didn’t know that. I like knowing it.", "Is that so! Tell me more about it.", "That tells me something about you.")
		}
	}
	if !petHas(h.p.toldList().load().No, petSign(n.Text)) {
		r.Keep = keep
	}
	return r
}

// petSign is a sentence as a mark that says nothing: what was answered with
// No is not asked about again, and what it was stands nowhere.
func petSign(s string) string {
	return strconv.FormatInt(int64(petSeed(strings.ToLower(strings.TrimRight(s, ".! ")))), 36)
}

// ------------------------------------------------------------ what has a day of its own

var petEvents = regexp.MustCompile(`(?i)\b(?:(?:my|our|the|an?|a big|a job|his|her)(?: [\p{L}-]+){0,2} )?(exam|test|interview|meeting|appointment|operation|surgery|race|marathon|match|game|concert|party|wedding|trip|flight|journey|presentation|date|audition|competition|recital|performance|graduation|check-?up|dinner|lunch|holiday|move|first day|driving test|speech|deadline|picnic|play|show|visit|reunion|dentist|doctor)\b`)
var petComes = regexp.MustCompile(`(?i)^(?:(?:and|so|well|oh),? )*(` + petPerson + `) (?:is|are) (?:coming|visiting|arriving|moving|getting married|leaving)\b`)
var petGoing = regexp.MustCompile(`(?i)^(?:(?:and|so|well|oh),? )*(?:i ?['’]?m|i am|we ?['’]?re|we are|i ?['’]?ll|i will|we ?['’]?ll|we will) (?:going to |go to |going |travelling to |traveling to |flying to |driving to |seeing |visiting |meeting |see |visit |meet )(.+)$`)
var petStarts = regexp.MustCompile(`(?i)\bi (?:start|begin) (?:at )?(?:my|a|the) (?:new )?(?:job|school|course|studies|work|university)\b`)
var petCareful = regexp.MustCompile(`(?i)\b(dentist|doctor|vet|operation|surgery|hospital|funeral|check-?up|scan|blood test)\b`)
var petNextSome = regexp.MustCompile(`(?i)\b(?:next (?:week|month|weekend)|this weekend|the day after tomorrow)\b`)
var petHasIt = regexp.MustCompile(`(?i)\b(?:is|are|have|has|got|having|there ?['’]?s|there is|going|coming|starts?|begins?)\b`)

const petDaysMost, petDaysAhead = 40, 400

// planned: something with a day that is still to come ("My exam is on
// Friday"). It offers to ask how it went.
func (h *petHears) planned(text string) *petReply {
	if h.kids || strings.HasSuffix(strings.TrimSpace(text), "?") || utf8.RuneCountInString(text) > 160 {
		return nil
	}
	w, ok := h.p.when(text, h.t)
	if !ok || !w.DaySaid || w.Date == "" {
		return nil
	}
	day, err := time.ParseInLocation(petDay, w.Date, h.t.Location())
	today := time.Date(h.t.Year(), h.t.Month(), h.t.Day(), 0, 0, 0, 0, h.t.Location())
	if err != nil || day.Before(today) || day.Sub(today) > petDaysAhead*24*time.Hour {
		return nil
	}
	what := ""
	switch {
	case petStarts.MatchString(text):
		what = "the first day"
	case petCareful.MatchString(text) && (petHasIt.MatchString(text) || petGoing.MatchString(text)):
		what = "the " + strings.ToLower(petCareful.FindStringSubmatch(text)[1])
	case petEvents.MatchString(text) && petHasIt.MatchString(text):
		what = "the " + strings.ToLower(petEvents.FindStringSubmatch(text)[1])
	case petComes.MatchString(text):
		what = "visit:" + petThing(petComes.FindStringSubmatch(text)[1])
	case petGoing.MatchString(text):
		o := petThing(petGoing.FindStringSubmatch(text)[1])
		for _, d := range petDayTails {
			o = strings.TrimSpace(d.ReplaceAllString(o, ""))
		}
		if o == "" {
			return nil
		}
		what = "go:" + o
	default:
		return nil
	}
	when := h.p.dayWord(day, h.t)
	if m := petNextSome.FindString(text); m != "" {
		when = strings.ToLower(m)
	}
	r := &petReply{Topic: strings.TrimPrefix(what, "the ")}
	switch {
	case petCareful.MatchString(what):
		r.Text = h.one(toldUp(when)+". I hope it goes gently.", toldUp(when)+", then. I shall think of you.")
	case strings.HasPrefix(what, "visit:"):
		r.Text = h.one(toldUp(when)+"! Shall I put on my good hat?", "Company, "+when+"! That is something to look forward to.")
	case petHas([]string{"the exam", "the test", "the interview", "the presentation", "the audition", "the driving test", "the speech", "the race", "the competition", "the marathon", "the deadline"}, what):
		r.Text = h.one(toldUp(when)+". You will do it, one line after the other. I keep my paws crossed.", toldUp(when)+"! I am a little nervous for you already.")
	default:
		r.Text = h.one(toldUp(when)+"! That is something to look forward to.", toldUp(when)+"! I want to hear all about it.")
	}
	r.Keep = &petKeep{Text: toldUp(toldSentence(strings.TrimRight(strings.TrimSpace(text), ".! "), petToldLong-1)) + ".", Day: w.Date, Time: w.Time, What: what}
	return r
}

var petDayTails = []*regexp.Regexp{
	regexp.MustCompile(`(?i)\b(?:on |this |next |the )*(?:mon|tues|wednes|thurs|fri|satur|sun)day\b.*$`),
	regexp.MustCompile(`(?i)\b(?:today|tomorrow|tonight|the day after tomorrow|next (?:week|month)|this (?:evening|afternoon|weekend)|in (?:a|\w+) (?:days?|weeks?|months?))\b.*$`),
	regexp.MustCompile(`(?i)\b(?:on |the )*\d{1,2}(?:st|nd|rd|th)?(?: of)? (?:january|february|march|april|may|june|july|august|september|october|november|december)\b.*$`),
	regexp.MustCompile(`(?i)\b(?:on |the )?(?:january|february|march|april|may|june|july|august|september|october|november|december) \d{1,2}\b.*$`),
	regexp.MustCompile(`(?i)\bat \d{1,2}(?::\d\d)?(?: ?[ap]m)?\b.*$`),
}

// when reads a day out of words, by its own clock.
func (p *petKeeper) when(text string, t time.Time) (tiny.When, bool) {
	first := 1
	if n, ok := p.k.Settings.Get("weekStart").(float64); ok {
		first = int(n) % 7
	}
	return tiny.ParseWhen(text, t, tiny.WhenOpt{WeekStart: first})
}

// dayWord is a day as one says it: "today", "tomorrow", "on Friday", "on 3 May".
func (p *petKeeper) dayWord(day, now time.Time) string {
	today := time.Date(now.Year(), now.Month(), now.Day(), 0, 0, 0, 0, now.Location())
	switch n := int(day.Sub(today).Hours()/24 + 0.5); {
	case n == 0:
		return "today"
	case n == 1:
		return "tomorrow"
	case n > 1 && n < 7:
		return "on " + day.Weekday().String()
	}
	return "on " + petTipDay(day)
}

type petDue struct {
	ID    int    `json:"id"`
	Text  string `json:"text"`
	What  string `json:"what"`
	Day   string `json:"day"`
	Time  string `json:"time,omitempty"`
	Asked string `json:"asked,omitempty"` // the day it was asked about
	From  string `json:"from,omitempty"`  // "calendar"
}

// asksHow is the question about it once it has been.
func (d petDue) asksHow() string {
	if v, ok := strings.CutPrefix(d.What, "visit:"); ok {
		return "How was it with " + v + "?"
	}
	if g, ok := strings.CutPrefix(d.What, "go:"); ok {
		if strings.HasPrefix(g, "to ") {
			return "You went " + g + ": how was it?"
		}
		return "How was it: " + g + "?"
	}
	switch d.What {
	case "the dentist", "the doctor", "the vet":
		return "How was it at " + d.What + "’s?"
	case "the hospital", "the funeral":
		return "How was it, at " + d.What + "?"
	}
	return "How did " + d.What + " go?"
}

// ripe: it has been, and not for longer than two days.
func (d petDue) ripe(t time.Time) bool {
	day, err := time.ParseInLocation(petDay, d.Day, t.Location())
	if err != nil || d.Asked != "" {
		return false
	}
	at := day.Add(18 * time.Hour)
	if hm, err := time.Parse("15:04", d.Time); err == nil {
		at = day.Add(time.Duration(hm.Hour()+2)*time.Hour + time.Duration(hm.Minute())*time.Minute)
	}
	return !t.Before(at) && t.Before(day.AddDate(0, 0, 3))
}

// ------------------------------------------------------------ its questions

type petQuestion struct {
	ID, Group string
	Ask       string
	Quick     []string
	Keep      string // the sentence it makes of an answer: %a the answer
	Frame     string
	Known     string // words: one of them in what it was told, and it knows already
	Says      []string
	Book      bool // only with a book in hand
}

var petQuestions = []petQuestion{
	{ID: "season", Group: "likes", Ask: "Which season is yours?", Quick: []string{"Spring", "Summer", "Autumn", "Winter"}, Keep: "My favourite season is %a.", Frame: "my favourite season", Known: "season", Says: []string{"%A! I shall look at the garden with your eyes then."}},
	{ID: "read", Group: "books", Ask: "What do you like to read best?", Quick: []string{"Crime", "Fantasy", "True stories", "Love stories"}, Keep: "I like to read %a.", Frame: "like to read", Known: "read", Says: []string{"%A! Then I know which shelf to sit by.", "Good. I shall look at your shelf with that in mind."}},
	{ID: "noread", Group: "books", Ask: "Is there a kind of book you never finish?", Quick: []string{"Horror", "Romance", "Long ones", "None"}, Keep: "I don’t like to read %a.", Frame: "not to read", Says: []string{"Then I never pull one of those from the shelf for you."}},
	{ID: "people", Group: "people", Ask: "Who do you talk to most? I would like to know the name when you say it.", Keep: "I talk most to %a.", Frame: "talk most", Says: []string{"Now I know who that is. Thank you."}},
	{ID: "sibling", Group: "people", Ask: "Do you have brothers or sisters?", Quick: []string{"A sister", "A brother", "Both", "No"}, Keep: "I have %a.", Frame: "siblings", Known: "sister brother", Says: []string{"That explains things. Good things."}},
	{ID: "goodday", Group: "you", Ask: "What makes a day a good one for you?", Quick: []string{"Time to read", "Good company", "Getting things done", "Quiet"}, Keep: "What makes a day good for me: %a.", Frame: "a good day", Says: []string{"Then I know what to wish you.", "I like that. For me it is soup."}},
	{ID: "evening", Group: "days", Ask: "What do your evenings look like?", Quick: []string{"A book", "With people", "Work", "The sofa"}, Keep: "My evenings: %a.", Frame: "my evenings", Known: "evenings", Says: []string{"I shall keep the lamp low for that."}},
	{ID: "alone", Group: "days", Ask: "Is there an evening you would rather be left alone? I would keep quiet then.", Quick: []string{"No", "Mondays", "Fridays", "Sundays"}, Keep: "Leave me alone on %a.", Frame: "leave alone", Says: []string{"Then I am as quiet as a bookmark on that evening."}},
	{ID: "comfort", Group: "you", Ask: "What helps you when a day was hard?", Quick: []string{"A walk", "A book", "Music", "Talking"}, Keep: "On a hard day %a helps me.", Frame: "hard day", Says: []string{"I shall remember that for a day that needs it."}},
	{ID: "morning", Group: "days", Ask: "Are you one for mornings or for nights?", Quick: []string{"Mornings", "Nights", "Neither"}, Keep: "I am one for %a.", Frame: "mornings or nights", Says: []string{"I could tell, a little.", "Good. Then I know when to keep my voice down."}},
	{ID: "drink", Group: "likes", Ask: "Tea, coffee, or something else?", Quick: []string{"Tea", "Coffee", "Water", "Chocolate"}, Keep: "I like to drink %a.", Frame: "drink", Known: "drink coffee tea", Says: []string{"%A. I like the smell from here."}},
	{ID: "food", Group: "likes", Ask: "What would you eat every day, if nobody minded?", Quick: []string{"Pasta", "Bread", "Soup", "Something sweet"}, Keep: "I could eat %a every day.", Frame: "eat every day", Says: []string{"We should have that. Often."}},
	{ID: "music", Group: "likes", Ask: "What do you listen to when nobody else is in?", Keep: "I like to listen to %a.", Frame: "listen", Known: "listen music", Says: []string{"I shall hum something like it."}},
	{ID: "bday", Group: "days", Ask: "Whose birthday should I keep in mind for you? Say it as “Ana, 3 May”.", Keep: "%b", Frame: "birthday of", Says: []string{"I shall think of it on the day."}},
	{ID: "place", Group: "you", Ask: "Where in the world do you like to be best?", Quick: []string{"At home", "By the sea", "In the hills", "In a city"}, Keep: "I like to be %a best.", Frame: "like to be", Says: []string{"I would come too. I fit in a pocket."}},
	{ID: "childbook", Group: "books", Ask: "Which book do you remember from when you were small?", Keep: "A book I remember from when I was small: %a.", Frame: "childhood book", Says: []string{"I would like to read that one with you some day."}},
	{ID: "author", Group: "books", Ask: "Is there somebody whose every book you would read?", Quick: []string{"No"}, Keep: "I would read every book by %a.", Frame: "favourite author", Says: []string{"I shall look on your shelf for that name."}},
	{ID: "work", Group: "work", Ask: "What do you do all day, when you are not here?", Quick: []string{"I work", "I study", "I am retired", "A bit of everything"}, Keep: "My days: %a.", Frame: "work", Known: "work study job", Says: []string{"So that is where you go. Thank you for telling me."}},
	{ID: "workbest", Group: "work", Ask: "What is the best part of what you do?", Keep: "The best part of what I do: %a.", Frame: "best of work", Says: []string{"I hope there is some of it tomorrow."}},
	{ID: "learn", Group: "you", Ask: "What would you like to be able to do in a year from now?", Keep: "In a year I would like to %a.", Frame: "in a year", Says: []string{"I shall ask you again in a while how it goes."}},
	{ID: "small", Group: "you", Ask: "What did you play when you were small?", Keep: "When I was small I played %a.", Frame: "when small", Says: []string{"I would have played along."}},
	{ID: "laugh", Group: "likes", Ask: "What makes you laugh, really laugh?", Keep: "What makes me laugh: %a.", Frame: "laugh", Says: []string{"I shall try to do it like that."}},
	{ID: "fear", Group: "you", Ask: "Is there something you are afraid of? I am afraid of the vacuum cleaner.", Quick: []string{"Spiders", "Heights", "The dark", "Nothing"}, Keep: "I am afraid of %a.", Frame: "afraid", Known: "afraid scared", Says: []string{"Then we look the other way together."}},
	{ID: "animal", Group: "likes", Ask: "Which animal would you be for a day?", Quick: []string{"A cat", "A bird", "A whale", "A fox"}, Keep: "For a day I would be %a.", Frame: "animal", Says: []string{"I see it at once."}},
	{ID: "sunday", Group: "days", Ask: "What is a Sunday for?", Quick: []string{"Sleeping", "Family", "Going out", "Nothing at all"}, Keep: "My Sundays are for %a.", Frame: "sundays", Known: "sundays", Says: []string{"A good use of one."}},
	{ID: "smell", Group: "likes", Ask: "Which smell do you like best?", Quick: []string{"Coffee", "Rain", "Old books", "The sea"}, Keep: "The smell I like best is %a.", Frame: "smell", Says: []string{"Mm. I can almost smell it."}},
	{ID: "proud", Group: "you", Ask: "What are you a little proud of?", Keep: "I am a little proud of %a.", Frame: "proud of", Says: []string{"You may be. I am, too, now."}},
	{ID: "gift", Group: "people", Ask: "What was the best present you were ever given?", Keep: "The best present I was given: %a.", Frame: "best present", Says: []string{"Somebody knew you well."}},
	{ID: "pet", Group: "people", Ask: "Are there other animals at home? I only ask.", Quick: []string{"A cat", "A dog", "None", "More than one"}, Keep: "At home there is %a.", Frame: "animals at home", Known: "cat dog", Says: []string{"Say hello from me. Carefully, if it is a cat."}},
	{ID: "bookwho", Group: "books", Ask: "In our book: who do you trust least so far?", Quick: []string{"All of them", "Nobody yet"}, Keep: "In “%t” I trust %a least.", Frame: "book trust", Says: []string{"Ha. We shall see who is right.", "I had my eye on that one too."}, Book: true},
	{ID: "bookend", Group: "books", Ask: "In our book: how do you think it ends?", Keep: "How I think “%t” ends: %a.", Frame: "book end", Says: []string{"I write it down, and we look when we are there."}, Book: true},
	{ID: "bed", Group: "days", Ask: "When do you like to be asleep?", Quick: []string{"By ten", "By eleven", "By midnight", "Long after"}, Keep: "I like to be asleep %a.", Frame: "asleep by", Says: []string{"I shall yawn a little before that."}},
	{ID: "rain", Group: "likes", Ask: "What do you do when it rains all day?", Quick: []string{"Read", "Bake", "Go out anyway", "Sleep"}, Keep: "When it rains all day: %a.", Frame: "rainy day", Says: []string{"I like that better than the sun, almost."}},
	{ID: "talktopic", Group: "you", Ask: "What could you talk about for an hour?", Keep: "I could talk for an hour about %a.", Frame: "talk for an hour", Says: []string{"Then I bring a cushion. Start whenever you like."}},
	{ID: "quiet", Group: "you", Ask: "Where is it quiet for you?", Quick: []string{"At home", "Outside", "On the train", "In a book"}, Keep: "It is quiet for me %a.", Frame: "quiet place", Says: []string{"I like quiet with you in it."}},
	{ID: "film", Group: "likes", Ask: "Which film could you see again tomorrow?", Keep: "A film I could see again: %a.", Frame: "film", Known: "film films", Says: []string{"I would sit on the armrest."}},
	{ID: "letter", Group: "people", Ask: "Is there somebody you have wanted to write to for a while?", Quick: []string{"Yes", "No"}, Keep: "", Says: []string{"Then maybe this evening. Three lines are enough, they always are."}},
	{ID: "firsthour", Group: "days", Ask: "What is the first thing you do in the morning?", Keep: "The first thing in the morning: %a.", Frame: "first thing", Says: []string{"Mine is a stretch, front paws first."}},
	{ID: "colour", Group: "likes", Ask: "Which colour do you like best? I only have grey ones here.", Quick: []string{"Blue", "Green", "Red", "Yellow"}, Keep: "My favourite colour is %a.", Frame: "my favourite colour", Known: "colour", Says: []string{"I shall imagine it. I am good at that."}},
	{ID: "thanks", Group: "people", Ask: "Who was kind to you lately?", Keep: "Somebody who was kind to me: %a.", Frame: "kind to me", Says: []string{"Good. The world needs that sort."}},
	{ID: "hobby", Group: "likes", Ask: "What do your hands like to do?", Quick: []string{"Cook", "Draw", "Garden", "Fix things"}, Keep: "My hands like to %a.", Frame: "hands", Says: []string{"I would hold the thread, or the screws."}},
	{ID: "travel", Group: "you", Ask: "Where would you go tomorrow, if it cost nothing?", Keep: "I would like to travel to %a.", Frame: "travel to", Known: "travel", Says: []string{"I start packing. One leaf, one cushion."}},
	{ID: "word", Group: "likes", Ask: "Do you have a favourite word?", Keep: "My favourite word is %a.", Frame: "my favourite word", Says: []string{"I say it to myself now. Yes. It is good."}},
}

func petQuestionOf(id string) *petQuestion {
	for i := range petQuestions {
		if petQuestions[i].ID == id {
			return &petQuestions[i]
		}
	}
	return nil
}

const (
	petAskLater = 14 // days until a question put off is asked again
	petAskAgain = 10 // days until one that got no answer comes back,
	petAskMost  = 2  // so many times
)

// petAsked is how a question was taken: later | never | said, or "" (asked,
// and no answer came).
type petAsked struct {
	Day string `json:"day"`
	How string `json:"how,omitempty"`
	N   int    `json:"n,omitempty"`
}

// petAsks is what "pet/asks" holds.
type petAsks struct {
	Day  string              `json:"day,omitempty"` // the day of the question asked last,
	ID   string              `json:"id,omitempty"`  // and which: a question's name, "day:<id>" or "found:<mark>"
	Text string              `json:"text,omitempty"`
	Done bool                `json:"done,omitempty"` // answered or put off: none more that day
	Was  map[string]petAsked `json:"was,omitempty"`
	Days []petDue            `json:"days,omitempty"`
	Next int                 `json:"next,omitempty"`
	Seen map[string]string   `json:"seen,omitempty"` // things of the calendar it has asked about, by their mark: the day
}

func (p *petKeeper) asksLoad() *petAsks {
	a := &petAsks{}
	_ = p.k.KV.GetInto("pet", "asks", a)
	if a.Was == nil {
		a.Was = map[string]petAsked{}
	}
	if a.Seen == nil {
		a.Seen = map[string]string{}
	}
	if a.Next < 1 {
		a.Next = 1
	}
	return a
}

func (p *petKeeper) asksSave(a *petAsks) error {
	raw, err := json.Marshal(a)
	if err != nil {
		return err
	}
	return p.k.KV.Put("pet", "asks", raw)
}

// mindOf is what it said of a thing before ("" never): it keeps its opinions.
func (p *petKeeper) mindOf(key string) string {
	m := map[string]string{}
	_ = p.k.KV.GetInto("pet", "mind", &m)
	return m[key]
}

const petMindMost = 200

func (p *petKeeper) mindSet(key, said string) {
	m := map[string]string{}
	_ = p.k.KV.GetInto("pet", "mind", &m)
	if m == nil {
		m = map[string]string{}
	}
	for k := range m { // (a dream is one night's)
		if strings.HasPrefix(k, "dream:") && k < key && strings.HasPrefix(key, "dream:") {
			delete(m, k)
		}
	}
	for k := range m {
		if len(m) < petMindMost {
			break
		}
		delete(m, k)
	}
	m[key] = said
	if raw, err := json.Marshal(m); err == nil {
		_ = p.k.KV.Put("pet", "mind", raw)
	}
}

type petAsking struct {
	ID    string   `json:"id"`
	Text  string   `json:"text"`
	Quick []string `json:"quick,omitempty"`
}

var petAsksAlone = regexp.MustCompile(`(?i)leave me alone on (?:the )?(mon|tues|wednes|thurs|fri|satur|sun)days?`)

// leftAlone: this is an evening its owner wants for themselves.
func (p *petKeeper) leftAlone(t time.Time) bool {
	if t.Hour() < 17 {
		return false
	}
	for _, x := range p.known().Told {
		if m := petAsksAlone.FindStringSubmatch(x.Text); m != nil && strings.HasPrefix(strings.ToLower(t.Weekday().String()), strings.ToLower(m[1])) {
			return true
		}
	}
	return false
}

// curious is today's question, or nil: one a day, at a good moment, never
// what it knows. It is counted as asked once it was shown (show).
func (p *petKeeper) curious(s *petState, f *petFace, t time.Time, show bool) *petAsking {
	if s == nil || s.Hatched == 0 || f == nil || f.Age == "egg" || f.Asleep || f.Visiting != nil || f.Hiding || f.Mood == "sick" || f.Mood == "needs" || p.noTips ||
		p.k.Settings == nil || !p.k.Settings.Bool("pet.asks", true) || p.k.kidsOn() || p.leftAlone(t) {
		return nil
	}
	a, today := p.asksLoad(), t.Format(petDay)
	if a.Day == today { // the same all day, until it was answered
		if a.Done {
			return nil
		}
		return p.askingOf(a, a.ID, s)
	}
	id, text := p.askNext(a, s, t)
	if id == "" {
		return nil
	}
	if show {
		was := a.Was[id]
		a.Day, a.ID, a.Text, a.Done = today, id, text, false
		if !strings.HasPrefix(id, "day:") && !strings.HasPrefix(id, "found:") {
			was.Day, was.N, was.How = today, was.N+1, ""
			a.Was[id] = was
		}
		if err := p.asksSave(a); err != nil {
			return nil
		}
	}
	a.ID, a.Text = id, text
	return p.askingOf(a, id, s)
}

func (p *petKeeper) askingOf(a *petAsks, id string, s *petState) *petAsking {
	q := petQuestionOf(id)
	if q == nil {
		if a.Text == "" {
			return nil
		}
		quick := []string{"Very well", "So-so", "Not well"}
		if strings.HasPrefix(id, "found:") {
			quick = petYesNo
		}
		return &petAsking{ID: id, Text: a.Text, Quick: quick}
	}
	return &petAsking{ID: q.ID, Text: q.Ask, Quick: q.Quick}
}

// askNext picks: how something went first, then what it found written about
// its owner, then what it doesn't know.
func (p *petKeeper) askNext(a *petAsks, s *petState, t time.Time) (id, text string) {
	today := t.Format(petDay)
	for _, d := range a.Days {
		if d.ripe(t) {
			return "day:" + strconv.Itoa(d.ID), d.asksHow()
		}
	}
	if p.sees("calendar") && p.k.mayOpen("calendar") {
		if d, ok := p.dayOfCalendar(a, t); ok {
			d.ID, d.From = a.Next, "calendar"
			a.Next++
			a.Seen[petSign(d.Text+d.Day)] = today
			a.Days = append(a.Days, d)
			return "day:" + strconv.Itoa(d.ID), d.asksHow()
		}
	}
	if n := p.found(t); n != nil {
		return "found:" + petSign(n.Text), "You wrote somewhere: “" + strings.TrimRight(n.Text, ".") + "”. Shall I remember that about you?"
	}
	kn := p.known()
	days := func(from string) int {
		d, err := time.ParseInLocation(petDay, from, t.Location())
		if err != nil {
			return 9999
		}
		return int(t.Sub(d).Hours() / 24)
	}
	var can []*petQuestion
	for i := range petQuestions {
		q := &petQuestions[i]
		was, before := a.Was[q.ID]
		switch {
		case was.How == "never" || was.How == "said":
			continue
		case was.How == "later" && days(was.Day) < petAskLater:
			continue
		case before && was.How == "" && (was.N >= petAskMost || days(was.Day) < petAskAgain):
			continue
		case q.Book && (s.Read == nil || s.Read.Book == nil || s.Read.Book.Title == "" || !p.sees("reading")):
			continue
		case petKnows(kn, q):
			continue
		}
		can = append(can, q)
	}
	if len(can) == 0 || len(kn.Told) >= petToldMost {
		return "", ""
	}
	// (the first ones first, a little mixed: two pets don't ask the same on the same day)
	q := can[petSeed(today, s.Name)%min(len(can), 6)]
	return q.ID, q.Ask
}

func petKnows(kn *toldKept, q *petQuestion) bool {
	for _, x := range kn.Told {
		if q.Frame != "" && x.Frame == q.Frame {
			return true
		}
		if q.Known == "" {
			continue
		}
		have := petWordsOf(x.Text)
		for _, w := range strings.Fields(q.Known) {
			if petHas(have, w) {
				return true
			}
		}
	}
	return false
}

// dayOfCalendar: something of today or yesterday that has been, of the kind
// one asks about.
func (p *petKeeper) dayOfCalendar(a *petAsks, t time.Time) (petDue, bool) {
	for back := 0; back <= 1; back++ {
		day := t.AddDate(0, 0, -back)
		for _, e := range p.k.shownEvents() {
			title := strings.TrimSpace(e.Title)
			m := petEvents.FindStringSubmatch(title)
			if m == nil || !e.occursOn(day) || utf8.RuneCountInString(title) > 60 {
				continue
			}
			d := petDue{Text: title, What: "the " + strings.ToLower(m[1]), Day: day.Format(petDay), Time: e.Time}
			if e.AllDay {
				d.Time = ""
			}
			if d.ripe(t) && a.Seen[petSign(d.Text+d.Day)] == "" {
				return d, true
			}
		}
	}
	return petDue{}, false
}

// found: a sentence its owner wrote about themselves in a note or in the
// journal, where they let it look.
func (p *petKeeper) found(t time.Time) *toldNotice {
	kn := p.known()
	look := func(text string) *toldNotice {
		for _, line := range strings.Split(text, "\n") {
			if n := toldIn(strings.TrimSpace(line)); n != nil && !n.Manner && !kn.has(n.Text) && !petHas(kn.No, petSign(n.Text)) && !petForeign(n.Text) {
				return n
			}
		}
		return nil
	}
	if p.sees("notes") && p.k.mayOpen("notes") {
		var notes []struct {
			Title string `json:"title"`
			Body  string `json:"body"`
		}
		_ = p.k.KV.GetInto("notes", "items", &notes)
		for i, n := range notes {
			if i == 200 {
				break
			}
			if x := look(n.Title + "\n" + n.Body); x != nil {
				return x
			}
		}
	}
	if p.sees("journal") && p.k.mayOpen("journal") {
		var entries map[string]struct {
			Text string `json:"text"`
		}
		_ = p.k.KV.GetInto("journal", "entries", &entries)
		for back := 0; back < 30; back++ {
			if x := look(entries[t.AddDate(0, 0, -back).Format(petDay)].Text); x != nil {
				return x
			}
		}
	}
	return nil
}

var (
	petAnsNone  = regexp.MustCompile(`^(?:no|none|nope|nobody|nothing|no one|noone|neither|never|not really|nowhere|i don ?t|i have none)$`)
	petAnsLater = regexp.MustCompile(`^(?:not now|later|skip|another time|maybe later|ask me later|not today|next question|pass)$`)
	petAnsNever = regexp.MustCompile(`^(?:don ?t ask (?:that|me that|this)(?: again)?|none of your business|that(?: ?s| is) private|i don ?t want to (?:say|tell you|talk about (?:it|that))|stop asking)$`)
	petAnsIdk   = regexp.MustCompile(`^(?:i don ?t know|dunno|idk|no idea|not sure|i(?: ?m| am) not sure|hard to say|who knows)$`)
	petAnsLead  = regexp.MustCompile(`(?i)^(?:(?:well|oh|hm+|probably|maybe|i think|i guess|i suppose|definitely|certainly|mostly|it(?: is|['’]s)|that(?: is| would be|['’]s)|i would say|i['’]d say|i['’]d|i would|i(?: really)? (?:like|love|prefer)(?: to)?|i(?: am|['’]m)(?: afraid of| proud of)?)[, ]+)+`)
	petAnsWell  = regexp.MustCompile(`\b(?:very well|well|good|great|fine|wonderful|amazing|perfect(?:ly)?|passed|won|lovely|nice|happy|fantastic|yes|better than|i did it|got it|super|excellent|brilliant)\b`)
	petAnsBad   = regexp.MustCompile(`\b(?:not (?:so |very |too |that )?(?:well|good|great)|bad(?:ly)?|terrible|terribly|awful|horrible|failed|lost|didn ?t (?:go|pass|work)|poorly|worse|disaster|cancelled|canceled|sad|hard|boring|wrong)\b`)
	petAnsSo    = regexp.MustCompile(`\b(?:so so|ok|okay|alright|all right|not bad|fine i guess|meh|mixed|average|we(?: ?ll| will) see|don ?t know)\b`)
	petBdaySaid = regexp.MustCompile(`(?i)^(?:it(?: is|['’]s) )?(.{2,40}?)(?:['’]s)?(?: birthday)?(?:,| is| on|:)+ ?(?:on )?(?:the )?(\d{1,2})(?:st|nd|rd|th)?(?: of)? (january|february|march|april|may|june|july|august|september|october|november|december)$`)
)

// answered takes what was said to its open question; nil when it wasn't an
// answer (it goes on as anything else that is said to it).
func (h *petHears) answered(text, plain string) *petReply {
	id := h.last.Ask
	a := h.p.asksLoad()
	end := func(how string) {
		if a.ID == id {
			a.Done = true
		}
		if q := petQuestionOf(id); q != nil {
			was := a.Was[id]
			was.How, was.Day = how, h.t.Format(petDay)
			a.Was[id] = was
		}
		_ = h.p.asksSave(a)
	}
	switch {
	case petAnsLater.MatchString(plain):
		end("later")
		return h.says(nil, "Another time, then.", "All right. It can wait.")
	case petAnsNever.MatchString(plain):
		end("never")
		return h.says(nil, "Then I won’t ask that again.", "Understood. That one is yours.")
	}
	if n, ok := strings.CutPrefix(id, "day:"); ok {
		k, _ := strconv.Atoi(n)
		what := ""
		for i := range a.Days {
			if a.Days[i].ID == k {
				a.Days[i].Asked, what = h.t.Format(petDay), a.Days[i].What
			}
		}
		end("said")
		_ = what
		switch {
		case petAnsBad.MatchString(plain):
			return &petReply{Text: h.one("Oh. I am sorry. You went, and that counts for more than it feels like today.", "That is a pity. Come and sit, and tell me the worst bit."), Mood: "sad", Hard: true, Topic: "sad"}
		case petAnsSo.MatchString(plain):
			return h.says(nil, "In between, then. It is behind you now, that is the good part.", "Fair enough. What was the best minute of it?")
		case petAnsWell.MatchString(plain):
			return &petReply{Text: h.one("I knew it! Well, I hoped it very loudly.", "Oh, good! I had my paws crossed all day."), Mood: "glad", Topic: "good"}
		}
		return h.says(nil, "Thank you for telling me. I had been wondering.", "So that is how it was. I am glad I asked.")
	}
	if strings.HasPrefix(id, "found:") {
		yes := petIsYes.MatchString(plain)
		if !yes && !petIsNo.MatchString(plain) {
			return nil
		}
		n := h.p.found(h.t)
		end("said")
		if n == nil || "found:"+petSign(n.Text) != id {
			return h.says(nil, "It isn’t there any more. Never mind.")
		}
		if yes {
			return &petReply{Text: h.one("I shall keep it.", "That one stays with me."), Keep: &petKeep{Text: n.Text, Frame: n.Frame, Said: "yes"}}
		}
		kn := h.p.known()
		kn.No = append(kn.No, petSign(n.Text))
		_ = h.p.toldList().save(kn)
		return h.says(nil, "Then I never read it.")
	}
	q := petQuestionOf(id)
	if q == nil {
		return nil
	}
	if petAnsIdk.MatchString(plain) {
		end("later")
		return h.says(nil, "You don’t have to know it today. I ask another time.")
	}
	if petAnsNone.MatchString(plain) {
		end("said")
		return h.says(nil, "Good to know, too.", "No is an answer. Thank you.")
	}
	// (somebody who says how they are, wants something of it, or tells of something else, hasn't answered)
	if !petHasFold(q.Quick, text) && (petNoAnswer.MatchString(plain) || petAsksStory.MatchString(strings.TrimRight(strings.TrimSpace(text), "?!. "))) {
		return nil
	}
	if q.ID != "bday" && !petHasFold(q.Quick, text) {
		if h.planned(text) != nil {
			return nil
		}
		if n := petToldIn(text); n != nil && n.Frame != "" && q.Frame != "" && n.Frame != q.Frame {
			return nil
		}
	}
	if len(strings.Fields(plain)) > 1 && !petHasFold(q.Quick, text) && !(q.ID == "fear" && petFearOf.MatchString(plain)) {
		for i := range petTalks {
			if k := &petTalks[i]; (k.hard || petHowTheyAre[k.topic]) && k.re.MatchString(plain) {
				return nil
			}
		}
	}
	end("said")
	said := strings.TrimRight(strings.TrimSpace(text), ".! ")
	r := &petReply{Topic: "answer"}
	if q.Keep != "" {
		r.Keep = petAnswerKept(q, said, h.s)
	}
	short := petAnsShort(q, said)
	r.Text = strings.ReplaceAll(h.one(q.Says...), "%A", toldUp(short))
	if utf8.RuneCountInString(short) > 40 || petYouWord.MatchString(short) || petFlip("so "+short) != "so "+short && petFlip("so "+short) != "So "+short {
		l := []string{}
		for _, s := range q.Says {
			if !strings.Contains(s, "%A") {
				l = append(l, s)
			}
		}
		if len(l) == 0 {
			l = []string{"Thank you. I like knowing that."}
		}
		r.Text = h.one(l...)
	}
	return r
}

var petFearOf = regexp.MustCompile(`\b(?:afraid|scared|terrified) of\b`)

// petHowTheyAre: what is said of oneself just now ("I'm so tired today"), and
// is no answer to anything it asked. (It was kept as somebody's favourite
// season.)
var petHowTheyAre = map[string]bool{"tired": true, "sad": true, "lonely": true, "worried": true, "angry": true, "bored": true, "ill": true, "sleep": true, "food": true}

// petNoAnswer: what is said to it while its question is open, and has nothing
// to do with it: a wish ("tell me a joke"), a question without its mark, a
// greeting, a goodbye. ("Tell me a joke" was kept as somebody's good day.)
var petNoAnswer = regexp.MustCompile(`^(?:(?:please|now|and|first|but|so) )*(?:` +
	`(?:can|could|will|would|do|did|are|were|have|should) you\b.*|` +
	`(?:what|who|whose|where|when|why|how|which) (?:is|are|am|do|does|did|can|could|would|should|was|were|will|s|re|much|many|old|far)\b.*|` +
	`(?:tell|write|read|sing|show|give|make|recite|teach|help|remind|wake|call|ask) (?:me|us)\b.*|` +
	`(?:tell|write|recite) (?:a|an|another)\b.*|say (?:something|that again|it again)\b.*|surprise me|talk to me|remember (?:that|this|my|i)\b.*|` +
	`(?:hi|hello|hey|good (?:morning|afternoon|evening|night)|good ?bye|bye|bye bye|thanks|thank you|sorry|i (?:have|need) to (?:go|leave))(?: (?:pip|you|there|now|so much|very much))?)$`)

var petIsYes = regexp.MustCompile(`^(?:yes|yeah|yep|sure|ok|okay|please do|do|you may|of course|yes please)$`)
var petIsNo = regexp.MustCompile(`^(?:no|nope|nah|please don ?t|don ?t|rather not|no thanks|no thank you)$`)

func petHasFold(l []string, s string) bool {
	for _, x := range l {
		if strings.EqualFold(x, strings.TrimSpace(s)) {
			return true
		}
	}
	return false
}

// petSaysSelf: a sentence with somebody and a verb in it. ("My grandmother's
// soup" is an answer, and no sentence.)
var petSaysSelf = regexp.MustCompile(`(?i)^(?:i|i['’](?:m|ve|d)|we|we['’](?:re|ve))\b|\b(?:is|are|was|were|has|have|lives?|works?|likes?|loves?|hates?)\b`)

// petAsKept: a quick answer in the words the kept sentence needs.
var petAsKept = map[string]string{
	"sibling:both": "a sister and a brother", "pet:more than one": "more than one animal", "bed:long after": "long after midnight",
	"rain:read": "I read", "rain:bake": "I bake", "rain:go out anyway": "I go out anyway", "rain:sleep": "I sleep",
}

var petCapitalWord = map[string]bool{"mondays": true, "tuesdays": true, "wednesdays": true, "thursdays": true, "fridays": true, "saturdays": true, "sundays": true,
	"monday": true, "tuesday": true, "wednesday": true, "thursday": true, "friday": true, "saturday": true, "sunday": true, "i": true, "i'm": true, "i’m": true}

var petAnsTail = regexp.MustCompile(`(?i),? (?:i think|i guess|i suppose|i(?: ?['’]d| would) say|probably|maybe|of course|for sure)$`)

var petAnsAll = regexp.MustCompile(`(?i)^(?:everything|anything|all(?: the books)?|every book|any book) (?:by|of|from) `)

// petAnsShort is the answer itself: without "well, I think it is" before it
// and "I guess" behind, and without the word the kept sentence has already
// ("by Ursula" for a book by her). ("I like to be the sea best" stood on its
// page: every "by" was cut off.)
func petAnsShort(q *petQuestion, said string) string {
	short := strings.TrimSpace(petAnsTail.ReplaceAllString(petAnsLead.ReplaceAllString(said, ""), ""))
	if q.Frame == "favourite author" {
		short = petAnsAll.ReplaceAllString(short, "")
	}
	if before, _, ok := strings.Cut(q.Keep, " %a"); ok {
		w := strings.ToLower(before[strings.LastIndex(before, " ")+1:]) + " "
		if len(short) > len(w) && strings.ToLower(short[:len(w)]) == w {
			short = strings.TrimSpace(short[len(w):])
		}
	}
	if short == "" {
		return said
	}
	return short
}

// petAnswerKept makes the sentence it keeps of an answer: a whole sentence
// of its owner's as they said it, else theirs in the question's own.
func petAnswerKept(q *petQuestion, said string, s *petState) *petKeep {
	if n := petToldIn(said); n != nil && !n.Manner && petSaysSelf.MatchString(said) {
		return &petKeep{Text: n.Text, Frame: n.Frame, Said: "yes"}
	}
	if q.ID == "bday" {
		if m := petBdaySaid.FindStringSubmatch(said); m != nil {
			who := strings.TrimSpace(m[1])
			return &petKeep{Text: toldUp(who) + "’s birthday is on " + m[2] + " " + toldUp(strings.ToLower(m[3])) + ".", Frame: "birthday of " + strings.ToLower(who), Said: "yes"}
		}
		return &petKeep{Text: toldUp(toldSentence(said, 100)) + ".", Frame: "", Said: "yes"}
	}
	short := petAnsShort(q, said)
	if as := petAsKept[q.ID+":"+strings.ToLower(said)]; as != "" {
		short = as
	} else if strings.HasPrefix(short, "I ") {
		if !strings.Contains(q.Keep, ": %a") { // (a sentence of its own: "I paint")
			return &petKeep{Text: toldSentence(short, petToldLong-1) + ".", Frame: q.Frame, Said: "yes"}
		}
	} else if w, _, _ := strings.Cut(short, " "); !petCapitalWord[strings.ToLower(w)] && (petHasFold(q.Quick, said) || len(strings.Fields(short)) <= 3 && !petProper(short)) {
		short = lowerFirst(short)
	}
	text := strings.ReplaceAll(q.Keep, "%a", short)
	if s != nil && s.Read != nil && s.Read.Book != nil {
		text = strings.ReplaceAll(text, "%t", petShort(s.Read.Book.Title, 40))
	}
	return &petKeep{Text: toldSentence(text, petToldLong), Frame: q.Frame, Said: "yes"}
}

// petProper: a name, as far as one can tell: a capital after the first word,
// or a first word that isn't one of the small ones everybody starts with.
func petProper(s string) bool {
	w := strings.Fields(s)
	for i, x := range w {
		if i > 0 && x != strings.ToLower(x) {
			return true
		}
	}
	return len(w) > 0 && w[0] != strings.ToLower(w[0]) && !petCommon[strings.ToLower(w[0])]
}

var petCommon = map[string]bool{"a": true, "an": true, "the": true, "my": true, "at": true, "in": true, "on": true, "to": true, "and": true, "all": true, "some": true, "anything": true, "everything": true,
	"tea": true, "coffee": true, "books": true, "music": true, "reading": true, "walking": true, "running": true, "cooking": true, "blue": true, "green": true, "red": true, "yellow": true, "black": true, "white": true,
	"jazz": true, "rock": true, "pop": true, "classical": true, "football": true, "cards": true, "chess": true, "bread": true, "pasta": true, "rice": true, "soup": true, "chocolate": true, "history": true, "poems": true}

// ------------------------------------------------------------ keeping

// remember keeps what "Shall I remember that?" was answered with Yes. It
// gives what it is kept as.
func (p *petKeeper) remember(k *petKeep, t time.Time) (string, error) {
	if k.Day != "" {
		a := p.asksLoad()
		for _, d := range a.Days {
			if d.Day == k.Day && strings.EqualFold(d.Text, k.Text) {
				return "day:" + strconv.Itoa(d.ID), nil
			}
		}
		d := petDue{ID: a.Next, Text: k.Text, What: k.What, Day: k.Day, Time: k.Time}
		a.Next++
		a.Days = append(a.Days, d)
		if len(a.Days) > petDaysMost {
			a.Days = a.Days[len(a.Days)-petDaysMost:]
		}
		return "day:" + strconv.Itoa(d.ID), p.asksSave(a)
	}
	kn := p.known()
	text := petSentence(k.Text)
	if text == "" {
		return "", petErr(400, "Tell it something first.")
	}
	for _, x := range kn.Told {
		if strings.EqualFold(strings.TrimRight(x.Text, ".! "), strings.TrimRight(text, ".! ")) {
			return "told:" + strconv.Itoa(x.ID), nil
		}
	}
	if k.Frame != "" { // (there is one of it: the new one takes the old one's place)
		for i, x := range kn.Told {
			if x.Frame == k.Frame {
				kn.Told = append(kn.Told[:i:i], kn.Told[i+1:]...)
				break
			}
		}
	}
	if len(kn.Told) >= petToldMost {
		return "", petErr(409, "It can keep "+strconv.Itoa(petToldMost)+" things you tell it. Strike one out first.")
	}
	id := kn.Next
	kn.Told = append(kn.Told, toldThing{ID: id, Text: text, At: t.UnixMilli(), Frame: k.Frame})
	kn.Next++
	return "told:" + strconv.Itoa(id), p.toldList().save(kn)
}

// daysKept: what has a day, as the page of what it knows says it. What has
// been for a week goes by itself.
func (p *petKeeper) daysKept(t time.Time) []petDue {
	a := p.asksLoad()
	out, cut := []petDue{}, t.AddDate(0, 0, -7).Format(petDay)
	for _, d := range a.Days {
		if d.Day >= cut {
			out = append(out, d)
		}
	}
	if len(out) != len(a.Days) {
		a.Days = out
		_ = p.asksSave(a)
	}
	return out
}

func (p *petKeeper) dayStrike(id int) (bool, error) {
	a := p.asksLoad()
	for i, d := range a.Days {
		if d.ID == id {
			a.Days = append(a.Days[:i:i], a.Days[i+1:]...)
			if a.ID == "day:"+strconv.Itoa(id) {
				a.Done = true
			}
			return true, p.asksSave(a)
		}
	}
	return false, nil
}

// ------------------------------------------------------------ birthdays of others

var petBdayTold = regexp.MustCompile(`(?i)^(.{2,60}?)['’]s? birthday(?: is|['’]s)?(?: on)?(?: the)? (?:(\d{1,2})(?:st|nd|rd|th)?(?: of)? (january|february|march|april|may|june|july|august|september|october|november|december)|(january|february|march|april|may|june|july|august|september|october|november|december) (\d{1,2})(?:st|nd|rd|th)?)`)

// birthdays: whose birthday, of the people it was told of, is on that day.
func (p *petKeeper) birthdays(t time.Time) []string {
	var out []string
	for _, x := range p.known().Told {
		m := petBdayTold.FindStringSubmatch(x.Text)
		if m == nil {
			continue
		}
		day, month := m[2], m[3]
		if day == "" {
			day, month = m[5], m[4]
		}
		if n, _ := strconv.Atoi(day); n == t.Day() && strings.EqualFold(month, t.Month().String()) {
			who := petThing(m[1])
			if who == "" {
				who = m[1]
			}
			out = append(out, who)
		}
	}
	return out
}

// dayWords is what it has to say of this day: a birthday it was told of, and
// what is on today that its owner told it.
func (p *petKeeper) dayWords(t time.Time) string {
	if l := p.birthdays(t); len(l) > 0 {
		return "It is " + petOwned(l[0]) + " birthday today."
	}
	today := t.Format(petDay)
	for _, d := range p.asksLoad().Days {
		if d.Day == today && d.Asked == "" && !d.ripe(t) && d.From == "" {
			switch {
			case strings.HasPrefix(d.What, "visit:"):
				return "Today is the day: " + strings.TrimPrefix(d.What, "visit:") + "!"
			case strings.HasPrefix(d.What, "go:"):
				return "Today is the day. Have a good time!"
			}
			return "Good luck with " + d.What + " today."
		}
	}
	return ""
}

func petOwned(s string) string {
	if strings.HasSuffix(s, "s") {
		return s + "’"
	}
	return s + "’s"
}

// ------------------------------------------------------------ what it noticed by counting

// countedOf is what the owner's own records say of them, where they let it
// look: whose books they read most, the habit they keep best, the days they
// focus on, get things done on, and their fullest one. Nothing is kept of it:
// it is counted when somebody asks.
func (p *petKeeper) countedOf(s *petState, t time.Time) []petFact {
	k := p.k
	if k == nil || k.KV == nil {
		return nil
	}
	var out []petFact
	add := func(id, text, from string) { out = append(out, petFact{id, text, from}) }
	open := func(sees, app, id string) bool {
		return p.sees(sees) && !petHas(s.Struck, id) && !k.lockedApp(app)
	}
	if open("reading", "library", "author") {
		if who, n := p.favouriteAuthor(); n >= 3 {
			add("author", "You read more by "+who+" than by anybody else.", "I noticed")
		}
	}
	// (the weekday that has clearly more than its share of something)
	top := func(n [7]int, least int) (time.Weekday, bool) {
		sum, best := 0, 0
		for i, v := range n {
			sum += v
			if v > n[best] {
				best = i
			}
		}
		return time.Weekday(best), sum >= least && n[best]*100 >= sum*30
	}
	from := t.AddDate(0, 0, -56).Format(petDay)
	if open("habits", "habits", "habit") {
		var items []struct {
			Name string         `json:"name"`
			Log  map[string]any `json:"log"`
		}
		_ = k.KV.GetInto("habits", "items", &items)
		name, best := "", 0
		for _, it := range items {
			n := 0
			for back := 0; back < 30; back++ {
				switch x := it.Log[t.AddDate(0, 0, -back).Format(petDay)].(type) {
				case bool:
					if x {
						n++
					}
				case float64:
					if x > 0 {
						n++
					}
				}
			}
			if n > best && strings.TrimSpace(it.Name) != "" {
				name, best = strings.TrimSpace(it.Name), n
			}
		}
		if best >= 10 {
			add("habit", "“"+petShort(name, 40)+"” is the habit you keep best: "+strconv.Itoa(best)+" of the last 30 days.", "From Habits")
		}
	}
	if open("focus", "focus", "focus") {
		var lg []struct {
			Date    string  `json:"date"`
			Minutes float64 `json:"minutes"`
		}
		_ = k.KV.GetInto("focus", "log", &lg)
		var n [7]int
		for _, x := range lg {
			if d, err := time.Parse(petDay, x.Date); err == nil && x.Date >= from && x.Minutes > 0 {
				n[d.Weekday()] += int(x.Minutes)
			}
		}
		if d, ok := top(n, 200); ok {
			add("focus", "You focus most on "+d.String()+"s.", "From Focus")
		}
	}
	if open("tasks", "todo", "done") {
		var tasks []struct {
			Done   bool `json:"done"`
			DoneAt any  `json:"doneAt"`
		}
		_ = k.KV.GetInto("todo", "items", &tasks)
		var n [7]int
		for _, x := range tasks {
			if d, ok := x.DoneAt.(string); ok && x.Done && d >= from {
				if at, err := time.Parse(petDay, d); err == nil {
					n[at.Weekday()]++
				}
			}
		}
		if d, ok := top(n, 10); ok {
			add("done", d.String()+" is the day you get most things done.", "From To-Do")
		}
	}
	if open("calendar", "calendar", "busy") {
		var n [7]int
		evs := k.shownEvents()
		for back := 0; back < 42; back++ {
			day := t.AddDate(0, 0, -back)
			for _, e := range evs {
				if !e.AllDay && e.Time != "" && e.occursOn(day) {
					n[day.Weekday()]++
				}
			}
		}
		if d, ok := top(n, 10); ok {
			add("busy", d.String()+" is your fullest day.", "From your calendar")
		}
	}
	return out
}

// favouriteAuthor: whose books its owner has opened most, and how many.
func (p *petKeeper) favouriteAuthor() (string, int) {
	var rep ReadingReport
	switch {
	case p.rep != nil:
		rep, _ = p.rep()
	case p.k.Reading != nil:
		rep = p.k.Reading.Report()
	}
	n, seen, best := map[string]int{}, map[string]bool{}, ""
	for _, l := range [][]ReadingBook{rep.Books, rep.Finished} {
		for _, b := range l {
			who := strings.TrimSpace(b.Author)
			if who == "" || b.Source == "sample" || seen[b.Path+b.Title] || strings.EqualFold(who, "unknown") {
				continue
			}
			seen[b.Path+b.Title] = true
			if n[who]++; n[who] > n[best] || n[who] == n[best] && who < best {
				best = who
			}
		}
	}
	return best, n[best]
}
