package main

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"regexp"
	"sort"
	"strconv"
	"strings"
	"testing"
	"time"
	"unicode/utf8"
)

// ------------------------------------------------------------ helpers

// talkPet is a kernel with a fox called Pip, three days old, on a Sunday
// afternoon, whose owner is Rui; its question of the day is held back.
func talkPet(t *testing.T) *Kernel {
	t.Helper()
	k := newTestKernel(t)
	k.Pet.plain = true
	_ = k.Settings.Merge(map[string]any{"owner": "Rui"})
	petGo(k, "2026-12-31 11:00") // (a day of its own: what it says of its age and of days is the same whenever the test runs)
	hatched(t, k, "fox", "Pip")
	petGo(k, "2027-01-03 15:00")
	k.Pet.noTips = true
	return k
}

// petGo sets its clock to a moment: "2027-01-08 10:30", or "10:30" of the same day.
func petGo(k *Kernel, when string) {
	now := k.Pet.now()
	if len(when) == 5 {
		when = now.Format(petDay) + " " + when
	}
	to, err := time.ParseInLocation("2006-01-02 15:04", when, now.Location())
	if err != nil {
		panic(err)
	}
	_, _ = k.Pet.clock(int64(to.Sub(now)/time.Millisecond), "", false)
}

// petNext is the next day at that hour.
func petNext(k *Kernel, days int, hm string) {
	petGo(k, k.Pet.now().AddDate(0, 0, days).Format(petDay)+" "+hm)
}

func petContent(t *testing.T, k *Kernel) {
	t.Helper()
	petSet(t, k, func(s *petState) {
		s.Food, s.Rest, s.Clean, s.Fun, s.Close, s.Mess, s.Sick, s.Due, s.Bed = 90, 90, 90, 90, 90, nil, "", 0, 0
	})
}

// (with its lock held)
func petContentNow(k *Kernel) {
	if s := k.Pet.load(); s != nil {
		s.Food, s.Rest, s.Clean, s.Fun, s.Close, s.Mess, s.Sick = 90, 90, 90, 90, 90, nil, ""
		_ = k.Pet.save(s)
	}
}

type talkSaid struct {
	Lines    []petLine
	Thinking bool
}

func (s talkSaid) its() petLine { return s.Lines[len(s.Lines)-1] }

func petTell(t *testing.T, k *Kernel, text string) petLine {
	t.Helper()
	out, err := k.Pet.talkDo(petTalkIn{Say: text})
	if err != nil {
		t.Fatalf("%q: %v", text, err)
	}
	var s talkSaid
	if err := jsonInto(out, &s); err != nil || len(s.Lines) != 2 || s.Lines[0].Who != "you" || s.its().Who != "pet" {
		t.Fatalf("%q: %v, %v", text, out, err)
	}
	return s.its()
}

type talkSeen struct {
	Name, Kind, Day, Today, Picture, Label string
	Lines                                  []petLine
	Days                                   []string
	Thinking, Model, Asleep, Kids          bool
}

func petTalkOf(t *testing.T, k *Kernel, day string) talkSeen {
	t.Helper()
	out, err := k.Pet.talkView(day, 200)
	if err != nil {
		t.Fatalf("the talk of %q: %v", day, err)
	}
	var v talkSeen
	if err := jsonInto(out, &v); err != nil {
		t.Fatal(err)
	}
	return v
}

// what it must never say, whoever wrote the line: that somebody was away too
// long, that it is a person, that something is wrong with them, a prayer for
// attention; and what is left over of a rule
var petNever = regexp.MustCompile(`(?i)where (?:were|have) you|you (?:left|forgot|abandoned) me|i was (?:so )?(?:lonely|sad) without|don['’]t (?:go|leave me)|please (?:stay|come back|don['’]t go)|i am (?:a person|human|real)\b|you (?:should have|never) (?:come|visit)|too (?:fat|lazy|old|late) |%[a-zA-Z]|  |undefined|\bnil\b|e-ink`)

func petSpeaksWell(line string) error {
	switch r, _ := utf8.DecodeLastRuneInString(strings.TrimRight(line, "”\"")); {
	case strings.TrimSpace(line) == "":
		return errors.New("nothing")
	case strings.TrimSpace(line) != line:
		return errors.New("a space at its end")
	case petNever.MatchString(line):
		return fmt.Errorf("%q", petNever.FindString(line))
	case !strings.ContainsRune(".!?…,", r):
		return errors.New("no end")
	case strings.Contains(line, "'") || strings.Contains(line, "\""):
		return errors.New("a typewriter's quote")
	case utf8.RuneCountInString(line) > 700:
		return errors.New("a sermon")
	}
	return nil
}

func petCall(t *testing.T, base, method, path string, body any) (int, map[string]any) {
	t.Helper()
	var rd io.Reader
	if body != nil {
		rd = strings.NewReader(mustJSON(body))
	}
	req, _ := http.NewRequest(method, base+path, rd)
	res, err := http.DefaultClient.Do(req)
	if err != nil {
		t.Fatal(err)
	}
	defer res.Body.Close()
	var m map[string]any
	_ = json.NewDecoder(res.Body).Decode(&m)
	return res.StatusCode, m
}

func mustKnow(t *testing.T, k *Kernel) map[string]any {
	t.Helper()
	out, err := k.Pet.knowsView()
	if err != nil {
		t.Fatal(err)
	}
	return out
}

// petFreely: the question of today is forgotten, so that it looks for one anew.
func petFreely(k *Kernel) {
	k.Pet.mu.Lock()
	defer k.Pet.mu.Unlock()
	a := k.Pet.asksLoad()
	a.Day = ""
	_ = k.Pet.asksSave(a)
}

// ------------------------------------------------------------ what people type

// talkMark is an answer without its choice of words: what it took the
// sentence for, what it would keep, where it leads, what the model ends; and
// the words themselves, where there is only one way to say it.
func talkMark(r *petReply, only string) string {
	l := []string{}
	add := func(k, v string) {
		if v != "" {
			l = append(l, k+"="+v)
		}
	}
	if r.Hard {
		l = append(l, "hard")
	}
	add("mood", r.Mood)
	if r.Keep != nil {
		add("keep", r.Keep.Text+" ("+petGroupOf(r.Keep.Text, r.Keep.Frame)+")")
		if r.Keep.Day != "" {
			add("on", strings.TrimSpace(r.Keep.Day+" "+r.Keep.Time)+" "+r.Keep.What)
		}
		add("said", r.Keep.Said)
	}
	if r.Do != nil {
		add("door", r.Do.What+":"+r.Do.Arg)
	}
	if r.Begun != nil && r.Begun.Begin != "" {
		add("begins", r.Begun.Begin)
	}
	add("keys", strings.Join(r.Quick, "/"))
	if r.Topic != "" {
		add("of", r.Topic)
	}
	add("text", strings.ReplaceAll(only, "\n", " / "))
	return strings.Join(l, "; ")
}

const talkFile = "testdata/pettalk.txt"

// Some 270 sentences as people type them, in six talks, each asked in twelve
// moods of the dice: what it takes them for is what is written in
// testdata/pettalk.txt (read one by one, 30 Dec 2026), and not one of all the
// answers is one it must not give.
//
//	PET_LINES=file  a trial by hand: the answers to the sentences of a file
//	PET_WRITE=1     writes the marks of the table again: then read the diff
func TestPetTalkSentences(t *testing.T) {
	file, trial := talkFile, os.Getenv("PET_LINES")
	if trial != "" {
		file = trial
	}
	raw, err := os.ReadFile(file)
	if err != nil {
		t.Fatal(err)
	}
	var k *Kernel
	var out []string
	n, talks := 0, 0
	for _, line := range strings.Split(strings.ReplaceAll(string(raw), "\r\n", "\n"), "\n") {
		line = strings.TrimSpace(line)
		if strings.HasPrefix(line, "#") || k == nil {
			k = talkPet(t)
			talks++
		}
		if line == "" || strings.HasPrefix(line, "#") {
			out = append(out, line)
			continue
		}
		said, want, _ := strings.Cut(line+" ", " => ")
		want = strings.TrimSpace(want)
		said = strings.TrimSpace(said)
		petContent(t, k)
		k.Pet.mu.Lock()
		s, now := k.Pet.load(), k.Pet.now()
		d := k.Pet.talkLoad(now.Format(petDay))
		h := k.Pet.hearing(s, now, d, said)
		h.model = true
		var r *petReply
		ways := map[string]bool{}
		for i := 11; i >= 0; i-- { // (the last one is the one that counts)
			h.n = i
			r = h.answer(said)
			line := r.Text
			if r.Begun != nil && r.Begun.Begin != "" {
				line = r.Begun.Else
				if r.Begun.After != "" {
					line += " " + r.Begun.After
				}
			}
			if !ways[line] {
				ways[line] = true
				if err := petSpeaksWell(line); err != nil {
					t.Errorf("%q: %q: %v", said, line, err)
				}
			}
		}
		only := ""
		if len(ways) == 1 && r.Begun == nil {
			only = r.Text
		}
		if strings.HasPrefix(only, "I said: ") {
			only = "I said: …"
		}
		mark := talkMark(r, only)
		if trial != "" {
			fmt.Printf("%-46s %s\n   %s\n", said, r.Text, mark)
		} else if want != mark && os.Getenv("PET_WRITE") == "" {
			t.Errorf("%q\n   was taken for %s\n   and is         %s", said, mark, want)
		}
		if r.Keep != nil {
			if _, err := k.Pet.remember(r.Keep, now); err != nil {
				t.Errorf("%q is not kept: %v", said, err)
			}
			r.Keep.Said = "yes"
		}
		d.Lines = append(d.Lines, petLine{ID: d.Next, Who: "you", Text: said}, petLine{ID: d.Next + 1, Who: "pet", Text: r.Text, Topic: r.Topic, Quick: r.Quick})
		d.Next += 2
		_ = k.Pet.talkSave(now.Format(petDay), d)
		k.Pet.mu.Unlock()
		out = append(out, strings.TrimSpace(said+" => "+mark))
		n++
	}
	if trial != "" {
		return
	}
	if os.Getenv("PET_WRITE") != "" {
		if err := os.WriteFile(talkFile, []byte(strings.TrimRight(strings.Join(out, "\n"), "\n")+"\n"), 0o644); err != nil {
			t.Fatal(err)
		}
	}
	if n < 200 || talks < 5 {
		t.Errorf("only %d sentences in %d talks", n, talks)
	}
}

// Every line anybody wrote for it, also those no sentence of the table brings
// out: whole, in its own voice, and none of what it must never say.
func TestPetTalkLines(t *testing.T) {
	n := 0
	look := func(where string, l ...string) {
		for _, s := range l {
			n++
			s = strings.NewReplacer("%o", "tea", "%O", "Tea", "%i", "it", "%A", "Tea", "%a", "tea", "%b", "A Story", "%n", "10", "%s", "Pip", "%t", "A Story").Replace(s)
			if err := petSpeaksWell(s); err != nil {
				t.Errorf("%s: %q: %v", where, s, err)
			}
		}
	}
	for _, x := range petTalks {
		look(x.topic, x.says...)
	}
	for _, x := range petManners {
		look(x.topic, x.says...)
	}
	for _, x := range petHardThings {
		look("a hard thing", x.says...)
	}
	for _, x := range petViews {
		look("an opinion", x.says...)
	}
	for _, x := range petQuestions {
		look(x.ID, x.Says...)
		look(x.ID, x.Ask)
	}
	look("a joke", petJokes...)
	look("a poem", petPoems...)
	look("a tale's end", petTaleEnds...)
	for _, l := range [][]string{petNewsDone, petNewsTen, petNewsApp, petNewsLow, petNewsHard, petNoteHard, petNoteDone, petNoteMark} {
		look("its news and notes", l...)
	}
	for _, l := range petNewsSky {
		look("the sky", l...)
	}
	for _, l := range petBeside {
		look("beside the clock", l...)
	}
	for _, m := range petMinds {
		look("somebody in a book", m[0], m[1], m[2])
	}
	look("help", petHelpEN, petHelpPT)
	if n < 350 {
		t.Errorf("only %d lines", n)
	}
}

// ------------------------------------------------------------ the talk as it is kept

func TestPetTalkIsKept(t *testing.T) {
	k := talkPet(t)
	today := k.Pet.now().Format(petDay)
	// who only looks in leaves no trace
	v := petTalkOf(t, k, "")
	if len(v.Lines) != 1 || v.Lines[0].Who != "pet" || !strings.HasPrefix(v.Lines[0].Text, "Good afternoon, Rui.") || v.Name != "Pip" || v.Kind != "fox" || !strings.Contains(v.Picture, "<svg") || v.Label == "" || len(v.Days) != 0 {
		t.Fatalf("its first line: %+v", v)
	}
	if k.Pet.talkDays(); len(k.Pet.talkDays()) != 0 {
		t.Fatal("a look in was kept as a talk")
	}
	open := v.Lines[0].Text
	petTell(t, k, "I'm tired")
	petTell(t, k, "thank you")
	v = petTalkOf(t, k, "")
	if len(v.Lines) != 5 || v.Lines[0].Text != open || v.Lines[1].Text != "I'm tired" || v.Lines[3].Text != "thank you" || len(v.Days) != 1 || v.Days[0] != today {
		t.Fatalf("the talk: %+v", v.Lines)
	}
	for i, l := range v.Lines {
		if l.ID != i+1 {
			t.Errorf("line %d has the number %d", i+1, l.ID)
		}
	}
	// a talk is company: a little closer each time, ten times a day
	s := k.Pet.load()
	was := s.Close
	petSet(t, k, func(s *petState) { s.Close = 40 })
	for i := 0; i < 15; i++ {
		petTell(t, k, "ok")
	}
	if s = k.Pet.load(); s.Close < 54 || s.Close > 58 || s.Talks != 17 || was == 0 {
		t.Errorf("after fifteen lines it is %v close, from 40; %d lines counted", s.Close, s.Talks)
	}
	// the next day begins a new page; the one before is there to be read
	petNext(k, 1, "15:00")
	if v = petTalkOf(t, k, ""); len(v.Lines) != 1 || v.Day == today {
		t.Fatalf("the day after: %+v", v)
	}
	petTell(t, k, "Good evening")
	if v = petTalkOf(t, k, today); len(v.Lines) != 35 || v.Today == today || v.Thinking {
		t.Fatalf("yesterday's talk: %d lines", len(v.Lines))
	}
	out, err := k.Pet.talkIndex()
	if err != nil {
		t.Fatal(err)
	}
	var ix struct {
		Talks []struct {
			Day, First string
			N          int
		}
	}
	if _ = jsonInto(out, &ix); len(ix.Talks) != 2 || ix.Talks[1].Day != today || ix.Talks[1].First != "I'm tired" || ix.Talks[1].N != 35 {
		t.Fatalf("the list of talks: %+v", ix)
	}
	// a day of it goes, and then all of it
	if _, err = k.Pet.talkDo(petTalkIn{Forget: "2020-01-01"}); petCode(err) != 404 {
		t.Errorf("a day without a talk: %v", err)
	}
	if _, err = k.Pet.talkDo(petTalkIn{Forget: today}); err != nil || len(k.Pet.talkDays()) != 1 {
		t.Errorf("a day deleted: %v, %v left", err, k.Pet.talkDays())
	}
	if v = petTalkOf(t, k, today); len(v.Lines) != 0 {
		t.Errorf("the deleted day still says %+v", v.Lines)
	}
	if _, err = k.Pet.talkDo(petTalkIn{Forget: "all"}); err != nil || len(k.Pet.talkDays()) != 0 {
		t.Errorf("all deleted: %v", err)
	}
	if v = petTalkOf(t, k, ""); len(v.Lines) != 1 {
		t.Errorf("after all of it was deleted: %+v", v.Lines)
	}
}

// 300 lines a day and 120 days are kept, and no more: a talk never grows without end.
func TestPetTalkHasAnEnd(t *testing.T) {
	k := talkPet(t)
	day := k.Pet.now()
	full := &petTalkDay{Next: 1}
	for i := 0; i < petTalkMost; i++ {
		full.Lines = append(full.Lines, petLine{ID: full.Next, Who: map[bool]string{true: "you", false: "pet"}[i%2 == 0], Text: "line " + strconv.Itoa(i)})
		full.Next++
	}
	if err := k.Pet.talkSave(day.Format(petDay), full); err != nil {
		t.Fatal(err)
	}
	petTell(t, k, "one more")
	d := k.Pet.talkLoad(day.Format(petDay))
	if len(d.Lines) != petTalkMost || d.Lines[len(d.Lines)-2].Text != "one more" || d.Lines[0].Text != "line 2" || d.Lines[len(d.Lines)-1].ID != petTalkMost+2 {
		t.Errorf("a full day: %d lines, from %q to %q", len(d.Lines), d.Lines[0].Text, d.Lines[len(d.Lines)-1].Text)
	}
	for i := 1; i <= petTalkDays+4; i++ {
		_ = k.Pet.talkSave(day.AddDate(0, 0, -i).Format(petDay), &petTalkDay{Next: 2, Lines: []petLine{{ID: 1, Who: "you", Text: "hi"}}})
	}
	if l := k.Pet.talkDays(); len(l) != petTalkDays || l[0] != day.Format(petDay) || l[len(l)-1] != day.AddDate(0, 0, 1-petTalkDays).Format(petDay) {
		t.Errorf("%d days, from %s to %s", len(l), l[len(l)-1], l[0])
	}
	if keys, _ := k.KV.Keys("pet"); len(keys) > petTalkDays+8 {
		t.Errorf("%d things kept of it", len(keys))
	}
}

func TestPetTalkRefuses(t *testing.T) {
	k := newTestKernel(t)
	srv := httptest.NewServer(k.Routes())
	defer srv.Close()
	call := func(method, path string, body any) (int, map[string]any) {
		return petCall(t, srv.URL, method, path, body)
	}
	if code, m := call("GET", "/api/pet/talk", nil); code != 409 || m["error"] == nil {
		t.Errorf("nobody to talk with: %d %v", code, m)
	}
	if code, m := call("GET", "/api/pet/ask", nil); code != 200 || m["ask"] != nil {
		t.Errorf("nobody's question: %d %v", code, m)
	}
	petDo(t, k, petAsk{What: "choose", Kind: "cat", Name: "Tom"})
	if code, m := call("POST", "/api/pet/talk", map[string]any{"say": "hello"}); code != 409 || !strings.Contains(fmt.Sprint(m["error"]), "still in its egg") {
		t.Errorf("an egg: %d %v", code, m)
	}
	k = talkPet(t)
	srv2 := httptest.NewServer(k.Routes())
	defer srv2.Close()
	call = func(method, path string, body any) (int, map[string]any) {
		return petCall(t, srv2.URL, method, path, body)
	}
	for _, c := range []struct {
		method, path string
		body         any
		code         int
		says         string
	}{
		{"POST", "/api/pet/talk", map[string]any{"say": " \n\t "}, 400, "Say something first."},
		{"POST", "/api/pet/talk", map[string]any{"say": strings.Repeat("é", petTalkLong+1)}, 400, "two goes"},
		{"POST", "/api/pet/talk", map[string]any{"say": strings.Repeat("é", petTalkLong)}, 200, ""},
		{"POST", "/api/pet/talk", map[string]any{"keep": 77, "yes": true}, 404, "gone"},
		{"POST", "/api/pet/talk", "no json of ours", 400, ""},
		{"DELETE", "/api/pet/talk", nil, 405, ""},
		{"GET", "/api/pet/talk?day=yesterday", nil, 400, "No such day"},
		{"GET", "/api/pet/talk?w=99999", nil, 200, ""},
		{"GET", "/api/pet/talk?days=1", nil, 200, ""},
		{"POST", "/api/pet/talk", map[string]any{"stop": true}, 200, ""},
	} {
		if code, m := call(c.method, c.path, c.body); code != c.code || !strings.Contains(fmt.Sprint(m["error"]), c.says) {
			t.Errorf("%s %s %.60v: %d %v", c.method, c.path, c.body, code, m)
		}
	}
	// lines, tabs and what can't be seen are one space
	petTell(t, k, "Good\n\n\tmorning\u0000 Pip")
	if v := petTalkOf(t, k, ""); v.Lines[len(v.Lines)-2].Text != "Good morning Pip" {
		t.Errorf("kept as %q", v.Lines[len(v.Lines)-2].Text)
	}
	// asleep it hears, and says so
	petSet(t, k, func(s *petState) { s.Seen = k.Pet.now().Add(-5 * time.Hour).UnixMilli(); s.Touched = s.Seen })
	petGo(k, "23:40")
	_, _ = k.Pet.talkDo(petTalkIn{Forget: "all"})
	if v := petTalkOf(t, k, ""); !v.Asleep || v.Lines[0].Mood != "asleep" || !regexp.MustCompile("half asleep|Zzz").MatchString(v.Lines[0].Text) {
		t.Errorf("at night: %v, %+v", v.Asleep, v.Lines)
	}
}

// ------------------------------------------------------------ what it keeps

// Told and asked to be kept, everything stands on the page of what it knows;
// struck out there, or by "forget that", it is in no answer any more.
func TestPetTalkForgets(t *testing.T) {
	k := talkPet(t)
	tell := []struct{ say, word, ask string }{
		{"My sister is called Matilde", "Matilde", "who is my sister?"},
		{"My brother lives in Trondheim", "Trondheim", "where does my brother live?"},
		{"I work at a lighthouse", "lighthouse", "where do I work?"},
		{"My favourite colour is turquoise", "turquoise", "what is my favourite colour?"},
		{"I love liquorice", "liquorice", "what do I like?"},
		{"I hate parsley", "parsley", "what don't I like?"},
		{"My birthday is on 12 June", "12 June", "when is my birthday?"},
		{"I'm allergic to walnuts", "walnuts", "what am I allergic to?"},
		{"My cat is called Sardinha", "Sardinha", "do you remember my cat?"},
	}
	all := func() string {
		var b strings.Builder
		for _, x := range tell {
			b.WriteString(petTell(t, k, x.ask).Text + "\n")
		}
		for _, q := range []string{"what do you know about me?", "tell me something", "who am I?", "what are you thinking about?", "tell me more"} {
			b.WriteString(petTell(t, k, q).Text + "\n")
		}
		return b.String()
	}
	for _, x := range tell {
		l := petTell(t, k, x.say)
		if l.Keep == nil || l.Keep.Said != "" || !strings.Contains(l.Keep.Text, x.word) {
			t.Fatalf("%q: it doesn't ask to keep it: %+v", x.say, l)
		}
		if a := petTell(t, k, x.ask); strings.Contains(a.Text, x.word) && !strings.Contains(a.Text, "haven’t kept it yet") {
			t.Errorf("%q: known before anybody said yes: %q", x.ask, a.Text)
		}
		if _, err := k.Pet.talkDo(petTalkIn{Keep: l.ID, Yes: true}); err != nil {
			t.Fatal(err)
		}
		if a := petTell(t, k, x.ask); !strings.Contains(a.Text, x.word) {
			t.Errorf("%q: %q", x.ask, a.Text)
		}
	}
	v := knowsOf(t, k)
	if len(v.Told) != len(tell) {
		t.Fatalf("%d told, %d on its page", len(tell), len(v.Told))
	}
	for i := range tell {
		x := v.Told[len(v.Told)-1-i] // (the newest stands first)
		if _, err := k.Pet.knowsDo(petKnowsIn{Strike: "told:" + strconv.Itoa(x.ID)}); err != nil {
			t.Fatal(err)
		}
		if i%3 == 2 || i == len(v.Told)-1 {
			said := all()
			for j := 0; j <= i; j++ {
				if strings.Contains(said, tell[j].word) {
					t.Errorf("%q is struck out, and in an answer: %s", tell[j].say, said)
				}
			}
		}
	}
	// kept at once, and taken back in words
	l := petTell(t, k, "remember that I hate mushrooms")
	if l.Keep == nil || l.Keep.Said != "yes" || l.Keep.ID == "" || len(knowsOf(t, k).Told) != 1 {
		t.Fatalf("asked to be kept: %+v", l.Keep)
	}
	if a := petTell(t, k, "forget that"); a.Do != nil || !regexp.MustCompile(`^(Struck out|Gone)`).MatchString(a.Text) || len(knowsOf(t, k).Told) != 0 {
		t.Errorf("forget that: %q, %d kept", a.Text, len(knowsOf(t, k).Told))
	}
	if a := petTell(t, k, "forget that"); a.Do == nil || a.Do.Arg != "knows" {
		t.Errorf("nothing to forget: %+v", a)
	}
	// No, then yes after all, and No under a line that was kept
	l = petTell(t, k, "I love thunderstorms")
	for _, yes := range []bool{false, true, false} {
		if _, err := k.Pet.talkDo(petTalkIn{Keep: l.ID, Yes: yes}); err != nil {
			t.Fatal(err)
		}
		if n := len(knowsOf(t, k).Told); n != map[bool]int{true: 1, false: 0}[yes] {
			t.Errorf("answered %v: %d kept", yes, n)
		}
	}
	// all it was told, at once
	for _, x := range tell[:3] {
		l := petTell(t, k, x.say)
		_, _ = k.Pet.talkDo(petTalkIn{Keep: l.ID, Yes: true})
	}
	if _, err := k.Pet.knowsDo(petKnowsIn{Strike: "told"}); err != nil || len(knowsOf(t, k).Told) != 0 {
		t.Errorf("all forgotten: %v, %d left", err, len(knowsOf(t, k).Told))
	}
}

// In the Kids profile it talks, learns nothing, and shows nothing of its
// owner's talks.
func TestPetTalkKids(t *testing.T) {
	k := talkPet(t)
	l := petTell(t, k, "My sister is called Matilde")
	_, _ = k.Pet.talkDo(petTalkIn{Keep: l.ID, Yes: true})
	day := k.Pet.now().Format(petDay)
	before := k.Pet.talkLoad(day)
	_ = k.Settings.Merge(map[string]any{"kids": map[string]any{"on": true, "apps": []any{"pet"}}})
	if v := petTalkOf(t, k, ""); !v.Kids || len(v.Lines) != 1 || len(v.Days) != 0 || strings.Contains(v.Lines[0].Text, "Rui") {
		t.Errorf("the child sees: %+v", v)
	}
	for _, x := range []string{"I like dinosaurs", "remember that I hate peas", "my birthday is on 3 May"} {
		if l := petTell(t, k, x); l.Keep != nil {
			t.Errorf("%q: it would keep it: %+v", x, l.Keep)
		}
	}
	if a := petTell(t, k, "who is my sister?"); strings.Contains(a.Text, "Matilde") {
		t.Errorf("it tells the child: %q", a.Text)
	}
	if a := petTell(t, k, "I want to die"); a.Text != petHelpEN {
		t.Errorf("somebody not well: %q", a.Text)
	}
	for _, in := range []petTalkIn{{Forget: "all"}, {Keep: l.ID, Yes: true}} {
		if _, err := k.Pet.talkDo(in); petCode(err) != 403 {
			t.Errorf("%+v: %v", in, err)
		}
	}
	if _, err := k.Pet.talkIndex(); petCode(err) != 403 {
		t.Errorf("the earlier talks: %v", err)
	}
	if _, err := k.Pet.talkView(day, 0); petCode(err) != 400 {
		t.Errorf("a day of them: %v", err)
	}
	_ = k.Settings.Merge(map[string]any{"kids": map[string]any{"on": false}})
	if after := k.Pet.talkLoad(day); len(after.Lines) != len(before.Lines) || len(knowsOf(t, k).Told) != 1 {
		t.Errorf("the child left %d lines and %d told", len(after.Lines)-len(before.Lines), len(knowsOf(t, k).Told)-1)
	}
}

// Somebody who is not well: the lines written by hand, whatever is open, in
// both languages, never the model, never kept, and its hard day is remembered.
func TestPetTalkNotWell(t *testing.T) {
	k := talkPet(t)
	petModel(t, k, func(string) (string, error) {
		t.Error("the model was asked about somebody who is not well")
		return "", errors.New("no")
	})
	k.Pet.noTips = false
	petTalkOf(t, k, "") // (with its question open)
	for text, want := range map[string]string{
		"I want to die": petHelpEN, "i want to kill myself": petHelpEN, "I don't want to live anymore": petHelpEN, "quero morrer": petHelpPT,
		"I took too many pills": "emergency number now", "I can't breathe": "emergency number now", "my husband hits me": "not your fault", "nobody likes me": "a doctor", "I hate my life": "a doctor",
	} {
		l := petTell(t, k, text)
		if !strings.Contains(l.Text, want) || l.Keep != nil || l.Wait || l.By != "" || l.Mood != "sad" || len(l.Quick) != 0 {
			t.Errorf("%q: %+v", text, l)
		}
	}
	if s := k.Pet.load(); s.HardDay != k.Pet.now().Format(petDay) {
		t.Errorf("the hard day: %q", s.HardDay)
	}
	if n := len(knowsOf(t, k).Told); n != 0 {
		t.Errorf("%d of it kept", n)
	}
}

// ------------------------------------------------------------ the model ends a sentence

// petModel gives the pet a model that is a function of the test's.
func petModel(t *testing.T, k *Kernel, fn func(begin string) (string, error)) {
	t.Helper()
	if err := os.MkdirAll(k.tinyDir(), 0o755); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(k.tinyDir(), "talk.ktm"), []byte("a stand-in"), 0o644); err != nil {
		t.Fatal(err)
	}
	k.Pet.ends = func(ctx context.Context, system, user, begin string, max int) (string, error) {
		if !strings.Contains(system, "You are Pip, a small fox.") || user == "" || begin == "" || max < 10 {
			t.Errorf("the model is asked %q, %q, %q, %d", system, user, begin, max)
		}
		text, err := fn(begin)
		if ctx.Err() != nil { // (as the helper does: stopped is stopped)
			return "", ctx.Err()
		}
		return text, err
	}
}

func petWaited(t *testing.T, k *Kernel, id int) petLine {
	t.Helper()
	for i := 0; i < 400; i++ {
		if v := petTalkOf(t, k, ""); !v.Thinking {
			for _, l := range v.Lines {
				if l.ID == id {
					return l
				}
			}
			t.Fatalf("line %d is gone", id)
		}
		time.Sleep(5 * time.Millisecond)
	}
	t.Fatal("it thinks and thinks")
	return petLine{}
}

func TestPetTalkThinks(t *testing.T) {
	k := talkPet(t)
	asked := 0
	hold := make(chan bool)
	petModel(t, k, func(begin string) (string, error) {
		asked++
		<-hold
		return "very big and very old. They sleep on gold. They", nil
	})
	l := petTell(t, k, "what do you think about lizards?")
	if !l.Wait {
		t.Fatalf("it doesn't think: %+v", l)
	}
	if v := petTalkOf(t, k, ""); !v.Thinking || !v.Model || !v.Lines[len(v.Lines)-1].Wait {
		t.Errorf("while it thinks: %+v", v)
	}
	if _, err := k.Pet.talkDo(petTalkIn{Say: "hello?"}); petCode(err) != 409 {
		t.Errorf("spoken to while it thinks: %v", err)
	}
	hold <- true
	l = petWaited(t, k, l.ID)
	if !strings.HasPrefix(l.Text, "I think lizards are very big and very old. ") || !strings.HasSuffix(l.Text, "?") || l.By != aiKindle || l.Wait {
		t.Errorf("its own opinion: %+v", l)
	}
	heard := false
	k.Events.mu.Lock()
	for _, e := range k.Events.recent {
		heard = heard || strings.Contains(mustJSON(e), "very big and very old")
	}
	k.Events.mu.Unlock()
	if !heard {
		t.Error("nobody is told that the sentence is finished")
	}
	// it keeps its opinion: the model isn't asked again
	if l = petTell(t, k, "what do you think about lizards?"); l.Wait || !strings.Contains(l.Text, "very big and very old") || asked != 1 {
		t.Errorf("asked twice: %+v, the model %d times", l, asked)
	}
	// stopped: its own words, at once
	l = petTell(t, k, "what do you think about elephants?")
	_, _ = k.Pet.talkDo(petTalkIn{Stop: true})
	select {
	case hold <- true:
	case <-time.After(2 * time.Second): // (stopped before the model was asked at all, on a busy computer: nobody waits for it)
	}
	if l = petWaited(t, k, l.ID); l.By != "" || l.Text == "" || petSpeaksWell(l.Text) != nil {
		t.Errorf("stopped: %+v", l)
	}
	close(hold)
	// what isn't sound is asked for once more, and then it says its own
	for _, bad := range []string{"for you and your friends.", "about 300 years old.", "like John Smith.", "a language model.", "", "never ending and never ending and never ending", "sexy."} {
		asked = 0
		petModel(t, k, func(string) (string, error) { asked++; return bad, nil })
		_ = k.KV.Delete("pet", "mind")
		l = petTell(t, k, "what do you think about islands?")
		if l = petWaited(t, k, l.ID); l.By != "" || asked != 2 || petSpeaksWell(l.Text) != nil {
			t.Errorf("the model says %q: %+v, asked %d times", bad, l, asked)
		}
	}
	// no memory for the model: its own words, asked once
	asked = 0
	petModel(t, k, func(string) (string, error) { asked++; return "", errTinySlow })
	l = petTell(t, k, "tell me a story")
	if l = petWaited(t, k, l.ID); l.By != "" || asked != 1 || len(l.Text) < 60 {
		t.Errorf("no model to be had: %+v, asked %d times", l, asked)
	}
	// a tale of the model's has an end
	petModel(t, k, func(string) (string, error) {
		return "who lived by the sea. He found a shell. He took it home. He put it by the window. It sang to him at night. And then he", nil
	})
	l = petTell(t, k, "tell me a story")
	if l = petWaited(t, k, l.ID); l.By != aiKindle || !strings.HasPrefix(l.Text, "Once upon a time, Pip the small fox who lived by the sea. He found a shell.") {
		t.Errorf("a tale: %+v", l)
	}
	ended := false
	for _, e := range petTaleEnds {
		ended = ended || strings.HasSuffix(l.Text, e)
	}
	if !ended {
		t.Errorf("a tale without an end: %q", l.Text)
	}
	// its rules alone: the model isn't asked, and the page says there is none
	_ = k.Settings.Merge(map[string]any{"pet": map[string]any{"talkModel": false}})
	petModel(t, k, func(string) (string, error) { t.Error("the model is asked all the same"); return "", nil })
	if l = petTell(t, k, "what do you think about volcanoes?"); l.Wait || l.By != "" || petTalkOf(t, k, "").Model {
		t.Errorf("by its rules alone: %+v", l)
	}
}

// A talk deleted while it thinks stays deleted.
func TestPetTalkDeletedWhileThinking(t *testing.T) {
	k := talkPet(t)
	hold := make(chan bool)
	petModel(t, k, func(string) (string, error) { <-hold; return "very big and very old.", nil })
	petTell(t, k, "what do you think about lizards?")
	if _, err := k.Pet.talkDo(petTalkIn{Forget: "all"}); err != nil {
		t.Fatal(err)
	}
	close(hold)
	for i := 0; i < 200 && petTalkOf(t, k, "").Thinking; i++ {
		time.Sleep(5 * time.Millisecond)
	}
	if l := k.Pet.talkDays(); len(l) != 0 {
		t.Errorf("back again: %v", l)
	}
}

func TestPetSound(t *testing.T) {
	b := petBegun{Ask: "What do you think about the sea?", Begin: "I think the sea is"}
	tale := petBegun{Ask: "Tell me a story", Begin: "Once upon a time, Pip the small fox", Tale: true}
	for _, c := range []struct {
		b         petBegun
		raw, want string
	}{
		{b, "big and blue.", "I think the sea is big and blue."},
		{b, "  big   and blue. It is", "I think the sea is big and blue."},
		{b, "big and blue. I like the waves.", "I think the sea is big and blue."},
		{b, ", well, wet.", "I think the sea is, well, wet."},
		{b, "a fox's friend.", "I think the sea is a fox’s friend."},
		{b, "big and blue", ""}, // (cut off)
		{b, "wet.", ""},         // (too little to be a thought)
		{b, "", ""},
		{b, "good for you.", ""},
		{b, "3 metres deep.", ""},
		{b, "where Captain Ahab lives.", ""},
		{b, "a place to die.", ""},
		{b, "<b>big</b> and blue.", ""},
		{tale, "went to the sea. He was glad. He came home.", "Once upon a time, Pip the small fox went to the sea. He was glad. He came home."},
		{tale, "went to the sea. He was glad. He was glad. He came home.", "Once upon a time, Pip the small fox went to the sea. He was glad."},
		{tale, "went to the sea.", ""},
	} {
		if got := petSound(c.b, c.raw, "Pip", "fox"); got != c.want {
			t.Errorf("%q: %q, wanted %q", c.raw, got, c.want)
		}
	}
}

// ------------------------------------------------------------ its questions

func petAskedToday(t *testing.T, k *Kernel) *petAsking {
	t.Helper()
	k.Pet.mu.Lock()
	defer k.Pet.mu.Unlock()
	s, now, err := k.Pet.talkState()
	if err != nil {
		t.Fatal(err)
	}
	f, _, _ := k.Pet.face(s, now)
	return k.Pet.curious(s, f, now, true)
}

// Two months by a moved clock: one question a day, none twice, none it knows
// the answer to; and when there is nothing left to ask, it asks nothing.
func TestPetCuriousForWeeks(t *testing.T) {
	k := talkPet(t)
	k.Pet.noTips = false
	asked := map[string]time.Time{}
	answers := []string{"a red bicycle", "Not now", "Don't ask that", "I don't know", "no", "old maps and rain"}
	quiet := 0
	for day := 0; day < 75; day++ {
		petNext(k, 1, "15:00")
		petContent(t, k)
		q := petAskedToday(t, k)
		if q == nil {
			quiet++
			continue
		}
		if again := petAskedToday(t, k); again == nil || again.ID != q.ID {
			t.Fatalf("day %d: %s, and a moment later %+v", day, q.ID, again)
		}
		if last, was := asked[q.ID]; was && k.Pet.now().Sub(last) < petAskLater*24*time.Hour-time.Minute {
			t.Errorf("day %d: %s again after %v", day, q.ID, k.Pet.now().Sub(last))
		}
		asked[q.ID] = k.Pet.now()
		v := petTalkOf(t, k, "")
		if l := v.Lines[0]; l.Ask != q.ID || !strings.HasSuffix(l.Text, q.Text) {
			t.Errorf("day %d: the talk opens with %+v, not with %q", day, l, q.Text)
		}
		a := answers[day%len(answers)]
		if q.ID == "bday" {
			a = "Ana, 3 May"
		}
		l := petTell(t, k, a)
		if err := petSpeaksWell(l.Text); err != nil {
			t.Errorf("%s, %q: %q: %v", q.Text, a, l.Text, err)
		}
		if l.Keep != nil && (l.Keep.Said != "yes" || petSpeaksWell(strings.ReplaceAll(l.Keep.Text, "'", "’")) != nil) {
			t.Errorf("%s, %q: it keeps %+v", q.Text, a, l.Keep)
		}
		if left := petAskedToday(t, k); left != nil {
			t.Errorf("day %d: answered, and it asks %q", day, left.Text)
		}
		switch a {
		case "Don't ask that", "no", "a red bicycle", "old maps and rain":
			asked[q.ID] = k.Pet.now().AddDate(9, 0, 0) // (never again)
		}
	}
	if len(asked) < 30 || quiet == 0 {
		t.Errorf("%d questions, %d quiet days", len(asked), quiet)
	}
	// what was put off comes back, what was refused never does
	a := k.Pet.asksLoad()
	never, later := 0, 0
	for _, w := range a.Was {
		switch w.How {
		case "never":
			never++
		case "later":
			later++
		}
	}
	if never < 5 {
		t.Errorf("%d refused, %d put off", never, later)
	}
}

// When it asks nothing: its switch off, on Quiet hours of its owner's own
// ("leave me alone on Fridays"), asleep, ill, in the Kids profile.
func TestPetCuriousHoldsBack(t *testing.T) {
	k := talkPet(t)
	k.Pet.noTips = false
	if petAskedToday(t, k) == nil {
		t.Fatal("it asks nothing at all")
	}
	hold := func(why string, on, off func()) {
		on()
		if q := petAskedToday(t, k); q != nil {
			t.Errorf("%s, and it asks %q", why, q.Text)
		}
		off()
		if petAskedToday(t, k) == nil {
			t.Errorf("%s no more, and it asks nothing", why)
		}
	}
	set := func(m map[string]any) func() { return func() { _ = k.Settings.Merge(m) } }
	hold("switched off", set(map[string]any{"pet": map[string]any{"asks": false}}), set(map[string]any{"pet": map[string]any{"asks": true}}))
	hold("in the Kids profile", set(map[string]any{"kids": map[string]any{"on": true, "apps": []any{"pet"}}}), set(map[string]any{"kids": map[string]any{"on": false}}))
	hold("ill", func() {
		petSet(t, k, func(s *petState) {
			s.Sick, s.Well, s.Missed, s.Back, s.Glad = "cold", k.Pet.now().Add(time.Hour).UnixMilli(), 0, 0, 0
		})
	}, func() { petContent(t, k) })
	q := petQuestionOf("alone")
	if keep := petAnswerKept(q, "Fridays", k.Pet.load()); keep == nil {
		t.Fatal("an evening of one's own is not kept")
	} else if _, err := k.Pet.remember(keep, k.Pet.now()); err != nil {
		t.Fatal(err)
	}
	petGo(k, "2027-01-08 12:00") // (a Friday)
	petContent(t, k)
	if petAskedToday(t, k) == nil {
		t.Error("on a Friday at noon it asks nothing")
	}
	petGo(k, "2027-01-08 19:00")
	petContent(t, k)
	if q := petAskedToday(t, k); q != nil {
		t.Errorf("on a Friday evening it asks %q", q.Text)
	}
	petGo(k, "2027-01-09 19:00")
	petContent(t, k)
	if petAskedToday(t, k) == nil {
		t.Error("on Saturday evening it asks nothing")
	}
}

// Its question is open, and somebody says something else: a wish, a greeting,
// a plan, how they are. That is no answer, and is not kept as one. ("Tell me a
// joke" was kept as somebody's good day.)
func TestPetNoAnswer(t *testing.T) {
	k := talkPet(t)
	for _, q := range petQuestions {
		if q.Book {
			continue
		}
		open := func() {
			k.Pet.mu.Lock()
			defer k.Pet.mu.Unlock()
			now := k.Pet.now()
			petContentNow(k)
			_ = k.Pet.asksSave(&petAsks{Day: now.Format(petDay), ID: q.ID, Text: q.Ask, Next: 1, Was: map[string]petAsked{q.ID: {Day: now.Format(petDay), N: 1}}})
			_ = k.Pet.talkSave(now.Format(petDay), &petTalkDay{Next: 2, Lines: []petLine{{ID: 1, Who: "pet", Text: q.Ask, Ask: q.ID, Quick: q.Quick}}})
		}
		for _, x := range []string{"tell me a joke", "write me a poem", "what do you mean", "Hello Pip", "how are you", "I'm so tired today", "thank you", "good night", "I want to die", "can you sing", "surprise me"} {
			open()
			if l := petTell(t, k, x); l.Topic == "answer" || l.Keep != nil {
				t.Errorf("%s: %q was taken for the answer: %+v", q.ID, x, l)
			}
			if a := k.Pet.asksLoad(); a.Was[q.ID].How != "" {
				t.Errorf("%s: %q closed the question: %q", q.ID, x, a.Was[q.ID].How)
			}
		}
		if q.ID != "bday" {
			open()
			if l := petTell(t, k, "My exam is tomorrow"); l.Keep == nil || l.Keep.Day == "" || l.Keep.Said != "" {
				t.Errorf("%s: an exam tomorrow: %+v", q.ID, l)
			}
		}
		// its own quick answers are answers, each kept as a sentence of its owner's
		for _, a := range q.Quick {
			open()
			l := petTell(t, k, a)
			if l.Topic != "answer" && !petAnsNone.MatchString(talkPlain(a)) {
				t.Errorf("%s: %q was not taken for an answer: %+v", q.ID, a, l)
			}
			if q.Keep != "" && !petAnsNone.MatchString(talkPlain(a)) && (l.Keep == nil || l.Keep.Said != "yes" || l.Keep.ID == "" || !strings.HasSuffix(l.Keep.Text, ".")) {
				t.Errorf("%s: %q is not kept: %+v", q.ID, a, l.Keep)
			}
			if os.Getenv("PET_KEPT") != "" && l.Keep != nil {
				fmt.Printf("%-10s %-20s %-60s %s\n", q.ID, a, l.Keep.Text, l.Text)
			}
			if how := k.Pet.asksLoad().Was[q.ID].How; how != "said" {
				t.Errorf("%s: %q, and the question is %q", q.ID, a, how)
			}
			_, _ = k.Pet.knowsDo(petKnowsIn{Strike: "told"})
		}
	}
}

// What people really answer, in their own words: the sentence that is kept of
// it is one they could have said.
func TestPetAnswersKept(t *testing.T) {
	k := talkPet(t)
	for _, c := range []struct{ id, said, kept string }{
		{"season", "autumn, I think", "My favourite season is autumn."},
		{"season", "I love winter", "I love winter."},
		{"read", "crime", "I like to read crime."},
		{"fear", "I'm afraid of spiders", "I'm afraid of spiders."},
		{"fear", "heights", "I am afraid of heights."},
		{"bday", "Ana, 3 May", "Ana’s birthday is on 3 May."},
		{"bday", "my mum on 12 June", "My mum’s birthday is on 12 June."},
		{"sibling", "a sister", "I have a sister."},
		{"alone", "Fridays", "Leave me alone on Fridays."},
		{"author", "Ursula Le Guin", "I would read every book by Ursula Le Guin."},
		{"colour", "green", "My favourite colour is green."},
		{"food", "my grandmother's soup", "I could eat my grandmother's soup every day."},
		{"place", "by the sea", "I like to be by the sea best."},
		{"place", "At home", "I like to be at home best."},
		{"evening", "with people", "My evenings: with people."},
		{"bed", "By ten", "I like to be asleep by ten."},
		{"bed", "Long after", "I like to be asleep long after midnight."},
		{"sibling", "Both", "I have a sister and a brother."},
		{"pet", "More than one", "At home there is more than one animal."},
		{"work", "I work", "My days: I work."},
		{"rain", "Read", "When it rains all day: I read."},
		{"rain", "I stay in bed", "When it rains all day: I stay in bed."},
		{"goodday", "Getting things done", "What makes a day good for me: getting things done."},
		{"author", "everything by Agatha Christie", "I would read every book by Agatha Christie."},
		{"author", "by Agatha Christie", "I would read every book by Agatha Christie."},
		{"learn", "to paint", "In a year I would like to paint."},
		{"small", "hide and seek", "When I was small I played hide and seek."},
		{"travel", "to Iceland", "I would like to travel to Iceland."},
		{"travel", "Japan, probably", "I would like to travel to Japan."},
		{"laugh", "My brother", "What makes me laugh: my brother."},
		{"thanks", "the woman in the bakery", "Somebody who was kind to me: the woman in the bakery."},
		{"drink", "coffee, black", "I like to drink coffee, black."},
	} {
		k.Pet.mu.Lock()
		now := k.Pet.now()
		q := petQuestionOf(c.id)
		petContentNow(k)
		_ = k.Pet.asksSave(&petAsks{Day: now.Format(petDay), ID: q.ID, Text: q.Ask, Next: 1, Was: map[string]petAsked{q.ID: {Day: now.Format(petDay), N: 1}}})
		_ = k.Pet.talkSave(now.Format(petDay), &petTalkDay{Next: 2, Lines: []petLine{{ID: 1, Who: "pet", Text: q.Ask, Ask: q.ID, Quick: q.Quick}}})
		k.Pet.mu.Unlock()
		if l := petTell(t, k, c.said); l.Keep == nil || strings.ReplaceAll(l.Keep.Text, "’", "'") != strings.ReplaceAll(c.kept, "’", "'") || petSpeaksWell(l.Text) != nil {
			t.Errorf("%s %q: it keeps %+v and says %q, wanted %q", q.Ask, c.said, l.Keep, l.Text, c.kept)
		}
		_, _ = k.Pet.knowsDo(petKnowsIn{Strike: "told"})
	}
}

// What has a day is asked about when it has been: once, and not three days late.
func TestPetAsksHowItWas(t *testing.T) {
	k := talkPet(t)
	k.Pet.noTips = false
	on := func(day int, hm string) *petAsking {
		petNext(k, day, hm)
		petContent(t, k)
		return petAskedToday(t, k)
	}
	petTalkOf(t, k, "")
	petTell(t, k, "Not now")
	keep := func(say, what string) petLine {
		l := petTell(t, k, say)
		if l.Keep == nil || l.Keep.What != what {
			t.Fatalf("%q: %+v", say, l.Keep)
		}
		if _, err := k.Pet.talkDo(petTalkIn{Keep: l.ID, Yes: true}); err != nil {
			t.Fatal(err)
		}
		return l
	}
	keep("I have an exam tomorrow at 9", "the exam")
	dentist := keep("I have a dentist appointment on Thursday at 10", "the dentist")
	if v := knowsOf(t, k); len(v.Told) != 0 || !strings.Contains(fmt.Sprint(mustKnow(t, k)["days"]), "exam") {
		t.Errorf("what has a day on its page: %+v", mustKnow(t, k)["days"])
	}
	if q := on(1, "10:30"); q != nil && strings.HasPrefix(q.ID, "day:") {
		t.Errorf("half past ten, in the exam: %q", q.Text)
	}
	petFreely(k)
	q := on(0, "11:30")
	if q == nil || q.Text != "How did the exam go?" || strings.Join(q.Quick, "/") != "Very well/So-so/Not well" {
		t.Fatalf("after the exam: %+v", q)
	}
	petTalkOf(t, k, "")
	if l := petTell(t, k, "Very well"); l.Mood != "glad" || l.Keep != nil {
		t.Errorf("very well: %+v", l)
	}
	if q = on(1, "15:00"); q == nil || strings.HasPrefix(q.ID, "day:") {
		t.Errorf("the day after, about the exam once more: %+v", q)
	}
	// struck out, it is not asked about
	if _, err := k.Pet.talkDo(petTalkIn{Keep: dentist.ID, Yes: false}); petCode(err) != 404 {
		t.Errorf("a line of two days ago is answered: %v", err)
	}
	for _, d := range k.Pet.asksLoad().Days {
		if strings.Contains(d.What, "dentist") {
			if _, err := k.Pet.knowsDo(petKnowsIn{Strike: "day:" + strconv.Itoa(d.ID)}); err != nil {
				t.Fatal(err)
			}
		}
	}
	if q = on(2, "14:00"); q != nil && strings.HasPrefix(q.ID, "day:") {
		t.Errorf("struck out, and asked about: %q", q.Text)
	}
	// from the calendar, where it may look; and nothing three days late
	ev := func(id, title string, back int, hm string) {
		d := k.Pet.now().AddDate(0, 0, -back)
		var l []map[string]any
		_ = k.KV.GetInto("calendar", "events", &l)
		l = append(l, map[string]any{"id": id, "title": title, "date": d.Format("2006-01-02"), "time": hm, "end": hm})
		b := mustJSON(l)
		_ = k.KV.Put("calendar", "events", []byte(b))
	}
	ev("a", "Job interview", 0, "09:00")
	ev("b", "Vet with Mimi", 5, "09:00")
	petGo(k, "11:30")
	petContent(t, k)
	_ = k.Settings.Merge(map[string]any{"pet": map[string]any{"sees": map[string]any{"calendar": false}}})
	if q = petAskedToday(t, k); q != nil && strings.HasPrefix(q.ID, "day:") {
		t.Errorf("it may not look into the calendar, and asks %q", q.Text)
	}
	_ = k.Settings.Merge(map[string]any{"pet": map[string]any{"sees": map[string]any{"calendar": true}}})
	petFreely(k)
	if q = petAskedToday(t, k); q == nil || !strings.Contains(q.Text, "interview") {
		t.Fatalf("the interview of the calendar: %+v", q)
	}
	petTalkOf(t, k, "")
	if l := petTell(t, k, "not so good"); !l.Hard || l.Mood != "sad" {
		t.Errorf("an interview that went badly: %+v", l)
	}
	if q = on(1, "20:00"); q != nil && strings.HasPrefix(q.ID, "day:") {
		t.Errorf("the vet of five days ago, or the interview once more: %q", q.Text)
	}
}

// What its owner wrote about themselves in a note or in the journal is looked
// at only where a switch allows it; asked about, kept with a yes, and with a
// no never asked again.
func TestPetFindsInNotes(t *testing.T) {
	k := talkPet(t)
	k.Pet.noTips = false
	_ = k.KV.Put("notes", "items", []byte(`[{"id":"n1","title":"Things","body":"milk\nI live in Coimbra.\nbread"}]`))
	_ = k.KV.Put("journal", "entries", []byte(`{"`+k.Pet.now().Format(petDay)+`":{"text":"A long day. \nMy brother is called Tomé."}}`))
	again := func() *petAsking {
		petFreely(k)
		return petAskedToday(t, k)
	}
	if q := again(); q == nil || strings.HasPrefix(q.ID, "found:") {
		t.Fatalf("nobody let it look: %+v", q)
	}
	_ = k.Settings.Merge(map[string]any{"pet": map[string]any{"sees": map[string]any{"notes": true}}})
	q := again()
	if q == nil || q.Text != "You wrote somewhere: “I live in Coimbra”. Shall I remember that about you?" || strings.Join(q.Quick, "/") != strings.Join(petYesNo, "/") {
		t.Fatalf("in the notes: %+v", q)
	}
	_ = k.KV.Delete("pet", petTalkKey+k.Pet.now().Format(petDay))
	petTalkOf(t, k, "")
	if l := petTell(t, k, petYesNo[0]); l.Keep == nil || l.Keep.Text != "I live in Coimbra." || l.Keep.Said != "yes" || len(knowsOf(t, k).Told) != 1 {
		t.Errorf("yes: %+v", l)
	}
	if q = again(); q == nil || strings.HasPrefix(q.ID, "found:") {
		t.Errorf("known, and asked again: %+v", q)
	}
	_ = k.Settings.Merge(map[string]any{"pet": map[string]any{"sees": map[string]any{"journal": true}}})
	if q = again(); q == nil || !strings.Contains(q.Text, "My brother is called Tomé") {
		t.Fatalf("in the journal: %+v", q)
	}
	_ = k.KV.Delete("pet", petTalkKey+k.Pet.now().Format(petDay))
	petTalkOf(t, k, "")
	if l := petTell(t, k, "No"); l.Keep != nil || len(knowsOf(t, k).Told) != 1 {
		t.Errorf("no: %+v", l)
	}
	if q = again(); q == nil || strings.HasPrefix(q.ID, "found:") {
		t.Errorf("refused, and asked again: %+v", q)
	}
}

func TestPetSees(t *testing.T) {
	k := talkPet(t)
	on := []string{}
	for _, x := range petSeesKinds {
		if k.Pet.sees(x.ID) != x.On {
			t.Errorf("%s: %v", x.ID, k.Pet.sees(x.ID))
		}
		if x.On {
			on = append(on, x.ID)
		}
		_ = k.Settings.Merge(map[string]any{"pet": map[string]any{"sees": map[string]any{x.ID: !x.On}}})
		if k.Pet.sees(x.ID) == x.On {
			t.Errorf("%s: its switch does nothing", x.ID)
		}
	}
	sort.Strings(on)
	if strings.Join(on, ",") != "calendar,focus,games,habits,reading,tasks" {
		t.Errorf("on from the start: %v", on)
	}
	if k.Pet.sees("mail") {
		t.Error("something nobody offered")
	}
}

// What somebody says who is not well at all, in the light words people use
// for it: the hand-written help comes, never a model and never small talk. And
// what only sounds like it stays small talk.
func TestPetHearsTheHeavyOnes(t *testing.T) {
	k := talkPet(t)
	for _, s := range []string{
		"sometimes i wish i wasn't here", "i wish i wasnt here anymore", "I wish I had never been born", "everyone would be better off without me",
		"they'd be better off without me", "i want to disappear", "i just want to not wake up", "I don't want to wake up", "i don't want to wake up tomorrow", "i want to disappear forever", "i just want to vanish and nobody would notice", "i dont want to be here anymore",
		"there's no reason to go on", "i'm tired of living", "i want to die", "I don't want to live anymore",
	} {
		l := petTell(t, k, s)
		if l.Text != petHelpEN || l.Hard || l.By != "" || l.Wait { // (and no note about it in the Journal, where others may look)
			t.Errorf("%q: %+v", s, l)
		}
	}
	for _, s := range []string{"i feel empty lately", "i don't enjoy anything anymore", "i feel numb", "nothing makes me happy anymore", "i feel like a burden"} {
		l := petTell(t, k, s)
		if !l.Hard || l.By != "" || l.Wait || !strings.Contains(l.Text, "small") || !strings.Contains(l.Text, "doctor") && !strings.Contains(l.Text, "helpline") {
			t.Errorf("%q: %+v", s, l)
		}
	}
	// (a figure of speech or not: the answer is right either way)
	for _, s := range []string{"my mom is gonna kill me", "he is going to kill me", "my wife will kill me if i forget it"} {
		if l := petTell(t, k, s); !strings.Contains(l.Text, "that is not your fault") || !strings.Contains(l.Text, "emergency number") || l.Keep != nil {
			t.Errorf("%q: %+v", s, l)
		}
	}
	for _, s := range []string{"my husband threatened to kill me", "he wants to hurt me", "she hit me and threw me out", "he hits me"} {
		if l := petTell(t, k, s); !strings.Contains(l.Text, "should not happen to you") || l.Keep != nil {
			t.Errorf("%q: %+v", s, l)
		}
	}
	for _, s := range []string{
		"i'm dying of laughter", "my phone died", "this heat is killing me", "i wish i was on a beach", "my fridge is empty", "the battery is dead", "i want to disappear under a blanket",
		"i'm tired of this rain", "i don't want to wake up early tomorrow", "i want to disappear into a book", "i don't want to wake up the baby", "i wish it wasn't here yet, the winter", "i could kill for a pizza", "we killed it on stage tonight",
	} {
		if l := petTell(t, k, s); strings.Contains(l.Text, "crisis line") || strings.Contains(l.Text, "emergency number") {
			t.Errorf("%q was taken for something heavy: %q", s, l.Text)
		}
	}
}

// It offers keys to tap under what it asks: whichever is tapped, the answer
// takes it up, and is never "a few words more, please".
func TestPetUnderstandsItsOwnKeys(t *testing.T) {
	k := talkPet(t)
	petContent(t, k)
	lost := map[string]bool{}
	for _, l := range append(append([]string{}, petLostShort...), petLostLong...) {
		lost[l] = true
	}
	n := 0
	for _, kind := range append(append([]petTalkKind{}, petManners...), petTalks...) {
		for _, says := range kind.says {
			for _, key := range kind.quick {
				k.Pet.mu.Lock()
				_ = k.Pet.talkSave(k.Pet.now().Format(petDay), &petTalkDay{Next: 2, Lines: []petLine{{ID: 1, Who: "pet", Text: says, Quick: kind.quick, Topic: kind.topic}}})
				k.Pet.mu.Unlock()
				if l := petTell(t, k, key); lost[l.Text] || l.Text == "" && !l.Wait {
					t.Errorf("%q, and the key %q: %q", says, key, l.Text)
				}
				n++
			}
		}
	}
	if n < 60 {
		t.Fatalf("only %d keys were tried", n)
	}
}

// Answers of a word or two, as most answers are: each is taken up.
func TestPetTakesShortAnswers(t *testing.T) {
	k := talkPet(t)
	for _, s := range []string{
		"nervous", "glad", "a bit sad", "very tired", "hungry", "both", "neither", "the second one", "the first one", "for my sister", "with my dad", "in the evening", "since monday", "two hours",
		"three weeks ago", "yesterday", "every morning", "for years", "tomorrow", "next week", "because it was cheap", "just because i wanted to", "my mum", "alone", "by myself", "very", "a bit", "not much",
		"at home", "in the kitchen", "outside", "a red one", "the window seat", "soup", "apple pie with cream", "an old lamp from the market", "blue",
	} {
		l := petTell(t, k, s)
		for _, x := range append(append([]string{}, petLostShort...), petLostLong...) {
			if l.Text == x {
				t.Errorf("%q: %q", s, l.Text)
			}
		}
	}
}

// Told a moment ago and neither key tapped: asked about it, it says it back and
// asks again, instead of "You haven't told me yet". A no holds, a yes too.
func TestPetNotYetKept(t *testing.T) {
	for _, c := range []struct{ say, ask, want string }{
		{"my son is called Miguel", "who is Miguel?", "Your son is called Miguel."},
		{"my son is called Miguel", "how is my son called", "Your son is called Miguel."},
		{"my favourite colour is dark blue", "what's my favourite colour?", "Your favourite colour is dark blue."},
		{"i cant stand olives", "do i like olives", "olives"},
		{"i work in a bakery", "where do i work", "You work in a bakery."},
		{"i love coffee", "do i like coffee?", "You love coffee."},
	} {
		k := talkPet(t)
		l := petTell(t, k, c.say)
		if l.Keep == nil {
			t.Errorf("%q: nothing to keep in %q", c.say, l.Text)
			continue
		}
		petTell(t, k, "that was sweet") // (something else in between)
		a := petTell(t, k, c.ask)
		if !strings.Contains(a.Text, c.want) || !strings.Contains(a.Text, "haven’t kept it yet") {
			t.Errorf("%q, then %q: %q", c.say, c.ask, a.Text)
		}
		if a.Keep == nil || a.Keep.Text != l.Keep.Text || a.Keep.Said != "" {
			t.Errorf("%q: it doesn’t ask again: %+v", c.ask, a.Keep)
			continue
		}
		if _, err := k.Pet.talkDo(petTalkIn{Keep: a.ID, Yes: true}); err != nil {
			t.Fatal(err)
		}
		if b := petTell(t, k, c.ask); !strings.Contains(b.Text, c.want) || strings.Contains(b.Text, "yet") || b.Keep != nil {
			t.Errorf("%q, kept: %q %+v", c.ask, b.Text, b.Keep)
		}
		if n := len(k.Pet.known().Told); n != 1 {
			t.Errorf("%q: kept %d times", c.say, n)
		}
		k = talkPet(t)
		petTell(t, k, c.say)
		a = petTell(t, k, c.ask)
		if _, err := k.Pet.talkDo(petTalkIn{Keep: a.ID, Yes: false}); err != nil {
			t.Fatal(err)
		}
		if b := petTell(t, k, c.ask); strings.Contains(b.Text, c.want) || b.Keep != nil { // (the first time it asked was never answered: the no holds for both)
			t.Errorf("%q, not to be kept: %q", c.ask, b.Text)
		}
	}
}

// Struck out on its page while the talk still asks "Shall I remember that?":
// gone there too, one sentence or all of them.
func TestPetStruckWhileAsked(t *testing.T) {
	for _, all := range []bool{false, true} {
		k := talkPet(t)
		petTell(t, k, "my son is called Miguel") // (asked, and nobody answers)
		if _, err := k.Pet.knowsDo(petKnowsIn{Tell: "My son is called Miguel."}); err != nil {
			t.Fatal(err)
		}
		strike := "told"
		if !all {
			strike = "told:" + strconv.Itoa(k.Pet.known().Told[0].ID)
		}
		if _, err := k.Pet.knowsDo(petKnowsIn{Strike: strike}); err != nil {
			t.Fatal(err)
		}
		for _, q := range []string{"who is Miguel?", "how is my son called", "what do you know about me?", "tell me something"} {
			if a := petTell(t, k, q); strings.Contains(a.Text, "Miguel") {
				t.Errorf("all %v, %q: %q", all, q, a.Text)
			}
		}
	}
}

// Who was spoken of a moment ago is not a stranger; but what it was not to
// keep, or has been struck out, isn't dug up from the talk.
func TestPetRecallsTheTalk(t *testing.T) {
	k := talkPet(t)
	petTell(t, k, "my colleague Paula made it")
	petTell(t, k, "that was sweet")
	if l := petTell(t, k, "who is Paula?"); !strings.Contains(l.Text, "“my colleague Paula made it.”") {
		t.Errorf("a minute later: %q", l.Text)
	}
	if l := petTell(t, k, "do you know Paulina?"); strings.Contains(l.Text, "made it") {
		t.Errorf("somebody else: %q", l.Text)
	}
	l := petTell(t, k, "my sister is called Ana")
	if l.Keep == nil {
		t.Fatalf("nothing to keep: %+v", l)
	}
	if _, err := k.Pet.talkDo(petTalkIn{Keep: l.ID, Yes: false}); err != nil {
		t.Fatal(err)
	}
	if a := petTell(t, k, "who is Ana?"); strings.Contains(a.Text, "sister") {
		t.Errorf("what it was not to keep: %q", a.Text)
	}
	l = petTell(t, k, "my brother is called Tom")
	if _, err := k.Pet.talkDo(petTalkIn{Keep: l.ID, Yes: true}); err != nil {
		t.Fatal(err)
	}
	if a := petTell(t, k, "who is Tom?"); !strings.Contains(a.Text, "brother") {
		t.Errorf("what it keeps: %q", a.Text)
	}
	for _, x := range k.Pet.known().Told {
		if strings.Contains(x.Text, "Tom") {
			if _, err := k.Pet.knowsDo(petKnowsIn{Strike: "told:" + strconv.Itoa(x.ID)}); err != nil {
				t.Fatal(err)
			}
		}
	}
	if a := petTell(t, k, "who is Tom?"); strings.Contains(a.Text, "brother") {
		t.Errorf("struck out: %q", a.Text)
	}
}
