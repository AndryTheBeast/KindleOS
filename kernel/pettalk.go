package main

// Talking to the pet (point 11): the page Talk in its room.
//
// What is said on both sides is kept, a key a day (kv pet/talk-2026-12-30),
// 120 days at the most, and can be read again and deleted, one day or all.
// Who answers: its own rules (petwords.go), then what it knows and what it
// wonders (petcurious.go), and for an opinion, a dream or a tale the Kindle's
// own small model, which only ends a sentence that was begun for it. What the
// model wrote is looked at before it is said: one with a name, a number, a
// word about its owner or nonsense in it is thrown away, and a sentence of
// KindleOS's own is said instead. No computer and no cloud is ever asked.
//
// In the Kids profile it talks by its rules alone, keeps nothing of it and
// learns nothing.
//
//	GET  /api/pet/talk[?day=YYYY-MM-DD][&w=]  → {name, kind, day, lines, days, thinking, picture, model, asleep}
//	POST /api/pet/talk {say: "…"}             → {lines: [what was said, what it says], thinking}
//	                   {keep: <line>, yes: true|false}   its "Shall I remember that?"
//	                   {forget: "YYYY-MM-DD" | "all"}    a day of it, or everything
//	                   {stop: true}                      it needn't end that sentence
//
// The event "pet" {talk: {line}} says that a sentence is finished.

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"regexp"
	"sort"
	"strconv"
	"strings"
	"time"
	"unicode"
	"unicode/utf8"

	"github.com/AndryTheBeast/KindleOS/kernel/tiny"
)

type petLine struct {
	ID    int      `json:"id"`
	Who   string   `json:"who"` // you | pet
	Text  string   `json:"text"`
	At    int64    `json:"at"`
	Mood  string   `json:"mood,omitempty"`
	By    string   `json:"by,omitempty"` // "kindle": the model ended this sentence
	Quick []string `json:"quick,omitempty"`
	Keep  *petKeep `json:"keep,omitempty"`
	Do    *petDoor `json:"do,omitempty"`
	Topic string   `json:"topic,omitempty"`
	Ask   string   `json:"ask,omitempty"`
	Hard  bool     `json:"hard,omitempty"`
	Wait  bool     `json:"wait,omitempty"` // it is still thinking about it
}

type petTalkDay struct {
	Lines []petLine `json:"lines"`
	Next  int       `json:"next"`
}

const (
	petTalkKey  = "talk-"
	petTalkDays = 120 // so many days are kept
	petTalkMost = 300 // lines of one day
	petTalkLong = 600 // letters of what is said to it
	petThinks   = 40 * time.Second
	petThinksT  = 60 * time.Second // a tale
)

func (p *petKeeper) talkLoad(day string) *petTalkDay {
	d := &petTalkDay{}
	_ = p.k.KV.GetInto("pet", petTalkKey+day, d)
	for _, l := range d.Lines {
		if l.ID >= d.Next {
			d.Next = l.ID + 1
		}
	}
	if d.Next < 1 {
		d.Next = 1
	}
	return d
}

func (p *petKeeper) talkSave(day string, d *petTalkDay) error {
	if len(d.Lines) == 0 {
		return p.k.KV.Delete("pet", petTalkKey+day)
	}
	if len(d.Lines) > petTalkMost {
		d.Lines = d.Lines[len(d.Lines)-petTalkMost:]
	}
	raw, err := json.Marshal(d)
	if err != nil {
		return err
	}
	return p.k.KV.Put("pet", petTalkKey+day, raw)
}

// talkDays are the days there was a talk on, the newest first; the oldest go
// when there are too many.
func (p *petKeeper) talkDays() []string {
	keys, err := p.k.KV.Keys("pet")
	if err != nil {
		return nil
	}
	out := []string{}
	for _, k := range keys {
		if d, ok := strings.CutPrefix(k, petTalkKey); ok {
			if _, err := time.Parse(petDay, d); err == nil {
				out = append(out, d)
			}
		}
	}
	sort.Sort(sort.Reverse(sort.StringSlice(out)))
	for len(out) > petTalkDays {
		if p.k.KV.Delete("pet", petTalkKey+out[len(out)-1]) != nil {
			break
		}
		out = out[:len(out)-1]
	}
	return out
}

// talkModel: may the Kindle's own model end a sentence for it? When there is
// one, unless its owner chose that its rules alone answer. The computer's is
// not asked here, whatever its voice is.
func (p *petKeeper) talkModel() bool {
	if p.k == nil || p.k.Tiny == nil || p.k.Settings == nil || p.k.kidsOn() || !p.k.Settings.Bool("pet.talkModel", true) {
		return false
	}
	return p.k.Tiny.model(".ktm") != ""
}

// hearing is all an answer is made from. (p.mu is held.)
func (p *petKeeper) hearing(s *petState, t time.Time, d *petTalkDay, text string) *petHears {
	f, _, _ := p.face(s, t)
	h := &petHears{p: p, s: s, f: f, t: t, kids: p.k.Settings != nil && p.k.kidsOn(), model: p.talkModel()}
	if !h.kids {
		kn := p.known()
		h.told = kn.Told
		// (asked twice and answered once is answered; what was kept and struck out since stays gone)
		over := map[string]bool{}
		for _, l := range d.Lines {
			if l.Keep != nil && l.Keep.Said != "" {
				over[petSign(l.Keep.Text)] = true
			}
		}
		for _, l := range d.Lines {
			if l.Keep != nil && l.Keep.Text != "" && !over[petSign(l.Keep.Text)] && !petHas(kn.No, petSign(l.Keep.Text)) {
				h.open = append(h.open, *l.Keep)
			}
		}
	}
	// (a sentence it was not to keep, or has struck out, is not dug up from the talk either)
	for i := 0; !h.kids && i+1 < len(d.Lines); i++ {
		if a, b := d.Lines[i], d.Lines[i+1]; a.Who == "you" && b.Who == "pet" && b.Keep == nil && !b.Hard {
			h.said = append(h.said, a.Text)
		}
	}
	for i := len(d.Lines) - 1; i >= 0; i-- {
		if d.Lines[i].Who == "pet" {
			if h.last == nil {
				l := d.Lines[i]
				h.last = &l
			} else {
				l := d.Lines[i]
				h.prev = &l
				break
			}
		}
	}
	h.n = petSeed(text, t.Format("2006-01-02 15:04:05"), strconv.Itoa(d.Next))
	return h
}

// opens is the line it opens the day's talk with: a greeting by the hour,
// what this day is, and what it wonders today. Not kept before something is
// said back: who only looks in leaves no trace.
func (p *petKeeper) opens(s *petState, t time.Time) petLine {
	f, _, _ := p.face(s, t)
	l := petLine{Who: "pet", At: t.UnixMilli(), Mood: petTalkMood(f, "")}
	name := ""
	if o := p.ownerFor(); o != "" && !p.k.kidsOn() {
		name = ", " + strings.Fields(o)[0]
	}
	if f.Asleep {
		l.Text = petSay([]string{"Mm? … I am half asleep. Go on, I am listening.", "Zzz… oh. You. Is it late? Tell me."}, t.YearDay(), s.Name)
		return l
	}
	l.Text = petGreets(t) + name + "."
	if petGreets(t) == "Still up" {
		l.Text = "Still up" + name + "? So am I."
	}
	if !p.k.kidsOn() {
		if w := p.dayWords(t); w != "" {
			l.Text += " " + w
		}
		if q := p.curious(s, f, t, true); q != nil {
			l.Text += " " + q.Text
			l.Ask, l.Quick = q.ID, q.Quick
			return l
		}
	}
	h := &petHears{p: p, s: s, f: f, t: t, n: petSeed(t.Format(petDay), "opens")}
	l.Text += " " + h.one("How is your day?", "What is new?", "Tell me something about today.", "Sit down, there is room on the rug.")
	l.Quick = []string{"Good", "So-so", "Hard", "Tell me a story"}
	return l
}

func petTalkMood(f *petFace, mood string) string {
	switch {
	case f.Asleep:
		return "asleep"
	case mood != "":
		return mood
	case f.Mood == "sick":
		return "sick"
	}
	return "calm"
}

type petTalkIn struct {
	Say    string `json:"say"`
	Keep   int    `json:"keep"`
	Yes    bool   `json:"yes"`
	Forget string `json:"forget"`
	Stop   bool   `json:"stop"`
	W      int    `json:"w"` // so many of the panel's pixels has its portrait
}

var errPetNone = petErr(409, "There is no companion yet.")

// talkState gives the pet as it is now, or why there can be no talk.
// (p.mu is held.)
func (p *petKeeper) talkState() (*petState, time.Time, error) {
	s, t := p.load(), p.now()
	if s == nil {
		return nil, t, errPetNone
	}
	if s.Hatched == 0 || s.hatching(t) {
		return nil, t, petErr(409, s.Name+" is still in its egg: it hears you, and can’t answer yet.")
	}
	if p.live(s, t) {
		_ = p.save(s)
	}
	return s, t, nil
}

func (p *petKeeper) talkView(day string, w int) (map[string]any, error) {
	p.mu.Lock()
	defer p.mu.Unlock()
	s, t, err := p.talkState()
	if err != nil {
		return nil, err
	}
	kids := p.k.Settings != nil && p.k.kidsOn()
	today := t.Format(petDay)
	if day == "" {
		day = today
	} else if _, err := time.Parse(petDay, day); err != nil || kids {
		return nil, petErr(400, "No such day.")
	}
	f, sc, _ := p.face(s, t)
	d, days := &petTalkDay{}, []string{}
	if !kids {
		d, days = p.talkLoad(day), p.talkDays()
	} else if p.kidsTalk != nil {
		d = p.kidsTalk
	}
	lines := append([]petLine{}, d.Lines...)
	if day == today && len(lines) == 0 {
		l := p.opens(s, t)
		p.talkOpen = &l
		lines = append(lines, l)
	}
	if !p.thinking() {
		for i := range lines {
			lines[i].Wait = false
		}
	}
	out := map[string]any{"name": s.Name, "kind": strings.ToLower(f.KindName), "day": day, "today": today, "lines": lines, "days": days, "thinking": day == today && p.thinking(),
		"model": p.talkModel(), "asleep": f.Asleep, "kids": kids, "long": petTalkLong}
	if w > 0 {
		out["picture"], out["label"] = p.talkPicture(f, sc, w), petLabel(f)
	}
	return out, nil
}

// talkPicture is its portrait beside its words.
func (p *petKeeper) talkPicture(f *petFace, sc petScene, w int) string {
	l := petLook{Kind: f.Kind, Mood: f.Mood, Age: f.Age, Shape: f.Shape, Dusty: sc.Dusty}
	if l.Mood == "wants" || l.Mood == "needs" || l.Mood == "eating" || l.Mood == "playing" || l.Mood == "held" || l.Mood == "bath" {
		l.Mood = "calm"
	}
	l.Hat, l.Specs, l.Neck = petWearing(f.On, f.Asleep, false)
	return petPortrait(w, l, petLabel(f))
}

func (p *petKeeper) thinking() bool { return p.thinkStop != nil }

// talkDo is everything the page does with the talk.
func (p *petKeeper) talkDo(in petTalkIn) (map[string]any, error) {
	p.mu.Lock()
	defer p.mu.Unlock()
	kids := p.k.Settings != nil && p.k.kidsOn()
	switch {
	case in.Stop:
		if p.thinkStop != nil {
			p.thinkStop()
		}
		return map[string]any{"ok": true}, nil
	case in.Forget != "":
		if kids {
			return nil, petErr(403, petOwnersOnly)
		}
		return p.talkForget(in.Forget)
	case in.Keep != 0:
		if kids {
			return nil, petErr(403, petOwnersOnly)
		}
		return p.talkKeep(in.Keep, in.Yes)
	}
	text := strings.Join(strings.FieldsFunc(in.Say, func(r rune) bool { return unicode.IsSpace(r) || unicode.IsControl(r) }), " ")
	if text == "" {
		return nil, petErr(400, "Say something first.")
	}
	if utf8.RuneCountInString(text) > petTalkLong {
		return nil, petErr(400, "That is a lot at once: say it in two goes.")
	}
	if p.thinking() {
		return nil, petErr(409, "One moment: it is still thinking.")
	}
	s, t, err := p.talkState()
	if err != nil {
		return nil, err
	}
	day := t.Format(petDay)
	d := p.kidsTalk
	if !kids {
		d = p.talkLoad(day)
	} else if d == nil || time.Since(p.kidsAt) > time.Hour {
		d = &petTalkDay{Next: 1}
	}
	if len(d.Lines) == 0 {
		if o := p.talkOpen; o != nil && time.UnixMilli(o.At).In(t.Location()).Format(petDay) == day {
			l := *o
			l.ID = d.Next
			d.Next++
			d.Lines = append(d.Lines, l)
		}
	}
	p.talkOpen = nil
	h := p.hearing(s, t, d, text)
	mine := petLine{ID: d.Next, Who: "you", Text: text, At: t.UnixMilli()}
	r := h.answer(text)
	its := petLine{ID: d.Next + 1, Who: "pet", Text: r.Text, At: t.UnixMilli(), Mood: petTalkMood(h.f, r.Mood), Quick: r.Quick, Do: r.Do, Topic: petShort(r.Topic, 80), Ask: r.Ask, Hard: r.Hard}
	d.Next += 2
	if r.Keep != nil && !kids {
		its.Keep = r.Keep
		if r.Keep.Said == "yes" { // (asked to be kept, or an answer to its own question: kept, and it can be taken back)
			id, err := p.remember(r.Keep, t)
			if err != nil {
				its.Keep = nil
				its.Text += " " + err.Error()
			} else {
				its.Keep.ID = id
			}
		}
	}
	if r.Begun != nil {
		b := *r.Begun
		switch {
		case b.Begin == "" || !h.model: // (nothing to end: what it says is kept in its mind)
			if b.Mind != "" && its.Text != "" {
				p.mindSet(b.Mind, its.Text)
			}
		default:
			its.Wait = true
			p.think(b, h, day, its.ID, kids)
		}
	}
	d.Lines = append(d.Lines, mine, its)
	if kids {
		p.kidsTalk, p.kidsAt = d, time.Now()
	} else if err := p.talkSave(day, d); err != nil {
		if p.thinkStop != nil {
			p.thinkStop()
		}
		return nil, err
	}
	if !kids {
		p.talked(s, t, r, h)
	}
	out := map[string]any{"lines": []petLine{mine, its}, "thinking": p.thinking()}
	if in.W > 0 {
		f, sc, _ := p.face(s, t)
		if its.Mood == "glad" && f.Mood == "calm" {
			f.Mood = "glad"
		}
		out["picture"], out["label"] = p.talkPicture(f, sc, min(in.W, 400)), petLabel(f)
	}
	return out, nil
}

// talkIndex is the list of its earlier talks: the day, how it began, and how
// many lines it has.
func (p *petKeeper) talkIndex() (map[string]any, error) {
	p.mu.Lock()
	defer p.mu.Unlock()
	s := p.load()
	if s == nil {
		return nil, errPetNone
	}
	if p.k.Settings != nil && p.k.kidsOn() {
		return nil, petErr(403, petOwnersOnly)
	}
	type one struct {
		Day   string `json:"day"`
		First string `json:"first"`
		N     int    `json:"n"`
	}
	l := []one{}
	for _, day := range p.talkDays() {
		d := p.talkLoad(day)
		o := one{Day: day, N: len(d.Lines)}
		for _, x := range d.Lines {
			if x.Who == "you" {
				o.First = petShort(x.Text, 80)
				break
			}
		}
		if o.N > 0 {
			l = append(l, o)
		}
	}
	return map[string]any{"name": s.Name, "talks": l, "keeps": petTalkDays}, nil
}

// talked: a talk is company too. It is counted for its diary, and it is
// close to who talks with it: a little, and a few times a day at the most.
func (p *petKeeper) talked(s *petState, t time.Time, r *petReply, h *petHears) {
	day := t.Format(petDay)
	if s.TalkDay != day {
		s.TalkDay, s.TalkN = day, 0
	}
	s.TalkN++
	s.Talks++
	if s.TalkN <= 10 && s.Bed == 0 {
		s.Close = min(100, s.Close+2)
	}
	if r.Hard {
		s.HardDay = day
	}
	_ = p.save(s)
}

func (p *petKeeper) talkForget(what string) (map[string]any, error) {
	days := p.talkDays()
	if what != "all" && !petHas(days, what) {
		return nil, petErr(404, "There is no talk of that day.")
	}
	if p.thinkStop != nil {
		p.thinkStop()
	}
	n := 0
	for _, d := range days {
		if what == "all" || d == what {
			if err := p.k.KV.Delete("pet", petTalkKey+d); err != nil {
				return nil, err
			}
			n++
		}
	}
	p.talkOpen = nil
	p.k.Events.Publish("pet", map[string]any{"talk": map[string]any{"gone": what}})
	return map[string]any{"gone": n, "days": p.talkDays()}, nil
}

// talkKeep answers "Shall I remember that?" under a line of today's or
// yesterday's talk; No also takes back what was kept.
func (p *petKeeper) talkKeep(line int, yes bool) (map[string]any, error) {
	t := p.now()
	for _, day := range []string{t.Format(petDay), t.AddDate(0, 0, -1).Format(petDay)} {
		d := p.talkLoad(day)
		for i := range d.Lines {
			l := &d.Lines[i]
			if l.ID != line || l.Keep == nil {
				continue
			}
			if yes {
				id, err := p.remember(l.Keep, t)
				if err != nil {
					return nil, err
				}
				l.Keep.Said, l.Keep.ID = "yes", id
			} else if err := p.keepNot(l.Keep); err != nil {
				return nil, err
			}
			if err := p.talkSave(day, d); err != nil {
				return nil, err
			}
			p.k.Events.Publish("pet", map[string]any{"knows": true})
			return map[string]any{"line": *l}, nil
		}
	}
	return nil, petErr(404, "That line is gone.")
}

// talkShut: "Shall I remember that?" is over under every line of today that
// asked it of this sentence ("": of any), for it was struck out on the page of
// what it knows: nothing in the talk brings it back.
func (p *petKeeper) talkShut(text string) error {
	day := p.now().Format(petDay)
	d, shut := p.talkLoad(day), false
	for i := range d.Lines {
		if k := d.Lines[i].Keep; k != nil && k.Said == "" && (text == "" || petSign(k.Text) == petSign(text)) {
			k.Said, shut = "no", true
		}
	}
	if !shut {
		return nil
	}
	return p.talkSave(day, d)
}

// keepNot: what a line of the talk asked to keep, or did keep, is not to be
// kept; it isn't asked about again.
func (p *petKeeper) keepNot(k *petKeep) error {
	if k.ID != "" {
		if err := p.unkeep(k.ID); err != nil {
			return err
		}
	}
	k.Said, k.ID = "no", ""
	kn := p.known()
	if m := petSign(k.Text); !petHas(kn.No, m) {
		kn.No = append(kn.No, m)
		if len(kn.No) > 200 {
			kn.No = kn.No[len(kn.No)-200:]
		}
		return p.toldList().save(kn)
	}
	return nil
}

// unkeep strikes out what an answer was kept as. (One that is gone already
// is no error.)
func (p *petKeeper) unkeep(id string) error {
	if n, ok := strings.CutPrefix(id, "day:"); ok {
		k, _ := strconv.Atoi(n)
		_, err := p.dayStrike(k)
		return err
	}
	k, _ := strconv.Atoi(strings.TrimPrefix(id, "told:"))
	kn := p.known()
	if !kn.strike(k) {
		return nil
	}
	return p.toldList().save(kn)
}

// ------------------------------------------------------------ the model ends a sentence

// petWho is who the pet is, for the model. It never changes for one pet, so
// that its beginning is worked out once and kept (tiny/serve.go).
func petWho(name, kind string) string {
	return "You are " + name + ", a small " + kind + ". You are gentle and curious. You speak in short, simple sentences."
}

// think has the model end a sentence, and puts it where the line waits.
// (p.mu is held; the model is asked without it.)
func (p *petKeeper) think(b petBegun, h *petHears, day string, line int, kids bool) {
	most := petThinks
	if b.Tale {
		most = petThinksT
	}
	ctx, stop := context.WithTimeout(context.Background(), most)
	p.thinkStop = stop
	name, kind := h.s.Name, h.kind()
	ends := p.k.Tiny.end
	if p.ends != nil {
		ends = p.ends
	}
	go func() {
		defer stop()
		text, by := b.Else, ""
		for try := 0; try < 2 && ctx.Err() == nil; try++ {
			raw, err := ends(ctx, petWho(name, kind), b.Ask, b.Begin, b.Max)
			if err != nil {
				break
			}
			if out := petSound(b, raw, name, kind); out != "" {
				text, by = out, aiKindle
				break
			}
		}
		p.mu.Lock()
		defer p.mu.Unlock()
		p.thinkStop = nil
		if by != "" && b.Mind != "" {
			p.mindSet(b.Mind, text)
		}
		if by != "" && b.After != "" {
			text += " " + b.After
		}
		if by != "" && b.Tale {
			text += " " + petTaleEnds[petSeed(text)%len(petTaleEnds)]
		}
		d := p.kidsTalk
		if !kids {
			d = p.talkLoad(day)
		}
		if d == nil {
			return
		}
		for i := range d.Lines {
			if d.Lines[i].ID == line && d.Lines[i].Wait {
				d.Lines[i].Text, d.Lines[i].By, d.Lines[i].Wait = text, by, false
				if !kids {
					_ = p.talkSave(day, d)
				}
				p.k.Events.Publish("pet", map[string]any{"talk": map[string]any{"line": d.Lines[i]}})
				return
			}
		}
	}()
}

var petTaleEnds = []string{"And that is as far as I know it.", "Then it was bedtime, for everybody in it.", "The rest I shall dream up tonight.", "And they are still talking about it."}

// what a model's sentence must not have in it: its owner, an assistant's
// ways, what is not for a pet, and numbers, which it makes up
var petUnsound = regexp.MustCompile(`(?i)\b(?:you|your|yours|you['’]\w+|user|assistant|language model|an ai|chatbot|openai|sorry|apologi\w+|blood\w*|kill\w*|dead|died?|dying|death|gun|knife|weapon\w*|sex\w*|naked|drunk|drugs?|alcohol|beer|wine|hell|damn|stupid|hate|suicide|god|jesus|allah|war|murder\w*|corpse|gash|funeral|hospital|cancer|pip:|friend:|https?|www)\b|[0-9*#<>{}\[\]|_=]`)

// petSound is what of the model's words can be said, or "": whole sentences,
// in order, up to the first that isn't sound.
func petSound(b petBegun, raw, name, kind string) string {
	raw = strings.TrimSpace(strings.Join(strings.Fields(raw), " "))
	begin := b.Show
	if begin == "" {
		begin = b.Begin
	}
	joined := begin + " " + raw
	if raw == "" || strings.HasPrefix(raw, ",") || strings.HasPrefix(raw, "'") || strings.HasPrefix(raw, "’") {
		joined = begin + raw
	}
	ends := sentencesOf(strings.NewReplacer(" '", " ", "\"", "", "“", "", "”", "", "...", "…").Replace(joined))
	most, long := 1, 170
	if b.Tale {
		most, long = 5, 460
	}
	var out []string
	seen, n := map[string]bool{}, 0
	for i, s := range ends {
		last := []rune(s)[utf8.RuneCountInString(s)-1]
		if last != '.' && last != '!' && last != '?' { // (cut off in the middle)
			break
		}
		low := strings.ToLower(s)
		bad := petUnsound.MatchString(s) || seen[low] || petStrange(s, name, kind, b.Ask) || petStutters(low)
		if i == 0 && strings.HasPrefix(low, "i dreamt") && strings.Contains(low[8:], "dream") {
			bad = true
		}
		if bad || n+utf8.RuneCountInString(s) > long {
			break
		}
		seen[low] = true
		out = append(out, s)
		n += utf8.RuneCountInString(s) + 1
		if len(out) == most {
			break
		}
	}
	if len(out) == 0 || b.Tale && len(out) < 2 || !b.Tale && len(strings.Fields(out[0])) < len(strings.Fields(begin))+2 {
		return ""
	}
	return strings.ReplaceAll(strings.Join(out, " "), "'", "’")
}

// petStrange: a name in it that is neither its own nor in the question.
func petStrange(s, name, kind, ask string) bool {
	for i, w := range strings.FieldsFunc(s, func(r rune) bool { return !unicode.IsLetter(r) && r != '\'' && r != '’' }) {
		r, _ := utf8.DecodeRuneInString(w)
		if i == 0 || !unicode.IsUpper(r) || w == "I" || strings.HasPrefix(w, "I'") || strings.HasPrefix(w, "I’") {
			continue
		}
		bare := strings.TrimSuffix(strings.TrimSuffix(w, "'s"), "’s")
		if strings.EqualFold(bare, name) || strings.EqualFold(bare, kind) || strings.Contains(strings.ToLower(ask), strings.ToLower(bare)) {
			continue
		}
		return true
	}
	return false
}

// petStutters: the same three words twice running.
func petStutters(low string) bool {
	w := strings.Fields(low)
	for i := 0; i+5 < len(w); i++ {
		if w[i] == w[i+3] && w[i+1] == w[i+4] && w[i+2] == w[i+5] {
			return true
		}
	}
	return false
}

// end has the Kindle's own model go on from a beginning; it gives what the
// model wrote after it.
func (t *tinyAI) end(ctx context.Context, system, user, begin string, max int) (string, error) {
	model := t.model(".ktm")
	if model == "" {
		return "", errTinyNone
	}
	a, err := t.ask(ctx, tiny.Request{Op: "say", Model: model, System: system, User: user, Begin: begin, Max: max, Temp: petTemp, Seed: time.Now().UnixNano()}, t.talkRoom(model), func(tiny.Answer) {})
	if err != nil {
		return "", err
	}
	if a.Reply == nil {
		return "", errTinyGone
	}
	return a.Reply.Text, nil
}

// petTemp: more freely than for an answer: an opinion is not looked up.
const petTemp = 0.5

func (p *petKeeper) talkRoutes(mux *routeMux) {
	mux.HandleFunc("/api/pet/talk", func(w http.ResponseWriter, r *http.Request) {
		var out map[string]any
		var err error
		switch r.Method {
		case http.MethodGet:
			if r.URL.Query().Get("days") != "" {
				out, err = p.talkIndex()
				break
			}
			pw, _ := strconv.Atoi(r.URL.Query().Get("w"))
			out, err = p.talkView(r.URL.Query().Get("day"), max(0, min(pw, 400)))
		case http.MethodPost:
			var in petTalkIn
			if err := readJSON(r, &in); err != nil {
				writeErr(w, 400, err)
				return
			}
			out, err = p.talkDo(in)
		default:
			writeErr(w, 405, errors.New("GET or POST"))
			return
		}
		if err != nil {
			petFail(w, err)
			return
		}
		writeJSON(w, out)
	})
	mux.HandleFunc("/api/pet/ask", func(w http.ResponseWriter, r *http.Request) {
		p.mu.Lock()
		defer p.mu.Unlock()
		s, t, err := p.talkState()
		if err != nil {
			writeJSON(w, map[string]any{"ask": nil})
			return
		}
		f, _, _ := p.face(s, t)
		writeJSON(w, map[string]any{"name": s.Name, "ask": p.curious(s, f, t, false)})
	})
}
