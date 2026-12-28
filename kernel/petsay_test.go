package main

import (
	"strings"
	"testing"
	"time"
)

func petSayOf(t *testing.T, k *Kernel, text string) map[string]any {
	t.Helper()
	out, err := k.Pet.say(petSayIn{Text: text})
	if err != nil {
		t.Fatalf("say %q: %v", text, err)
	}
	return out
}

// Its rules answer unless its owner chose a model, and nobody is asked then.
func TestPetSayRulesFirst(t *testing.T) {
	k, pc := newPC(t)
	if _, err := k.Pet.say(petSayIn{Text: "hello"}); petCode(err) != 409 {
		t.Fatalf("nobody was asked: %v", err)
	}
	petDo(t, k, petAsk{What: "choose", Kind: "fox", Name: "Pip"})
	if _, err := k.Pet.say(petSayIn{Text: "hello"}); petCode(err) != 409 {
		t.Fatalf("an egg was asked: %v", err)
	}
	petDo(t, k, petAsk{What: "goodbye", Sure: true})
	hatched(t, k, "fox", "Pip")
	for _, bad := range []string{"", "  \n ", strings.Repeat("why ", 100)} {
		if _, err := k.Pet.say(petSayIn{Text: bad}); petCode(err) != 400 {
			t.Errorf("%q: %v", bad[:min(len(bad), 12)], err)
		}
	}
	if out := petSayOf(t, k, "what do you think of rain?"); out["by"] != "rules" || out["why"] != "" || out["id"] != nil {
		t.Fatalf("no voice chosen: %v", out)
	}
	_ = k.Settings.Merge(map[string]any{"pet": map[string]any{"voice": "a cloud"}})
	if out := petSayOf(t, k, "what do you think of rain?"); out["by"] != "rules" {
		t.Fatalf("a voice nobody knows: %v", out)
	}
	if len(pc.asked) != 0 {
		t.Fatalf("the computer was asked %d times with no voice chosen", len(pc.asked))
	}
	h := k.Routes()
	if c, out := call(t, h, "GET", "/api/pet/voice", nil); c != 200 || out["voice"] != "rules" || out["can"].(map[string]any)["computer"] != true || out["can"].(map[string]any)["kindle"] != false {
		t.Errorf("the voice: %d %v", c, out)
	}
	if c, _ := call(t, h, "GET", "/api/pet/say", nil); c != 405 {
		t.Errorf("GET /api/pet/say: %d", c)
	}
}

// Through the computer's own model: it is told who the pet is, how it is and
// what day it is, and the question. Never what its owner told it, nor their
// name: those stay on the Kindle.
func TestPetSayThroughTheComputer(t *testing.T) {
	k, pc := newPC(t)
	k.Pet.plain = true
	_ = k.Settings.Merge(map[string]any{"owner": "Ana", "pet": map[string]any{"voice": "computer"}})
	hatched(t, k, "fox", "Pip")
	if _, err := k.Pet.knowsDo(petKnowsIn{Tell: "My sister Wilhelmina likes rain"}); err != nil {
		t.Fatal(err)
	}
	petAdd(k, 3*24*time.Hour)
	petSet(t, k, func(s *petState) {
		s.Food, s.Rest, s.Clean, s.Fun, s.Close = 8, 90, 90, 90, 90
		s.Mess, s.Sick, s.Due, s.Bed, s.Missed, s.Back = nil, "", 0, 0, 0, 0
	})
	out := petSayOf(t, k, "  what do you think\n of rain?  ")
	if out["by"] != "computer" || out["name"] != "Local AI" || out["id"] == "" {
		t.Fatalf("asked through the computer: %v", out)
	}
	j := jobOf(k, out["id"].(string))
	if j == nil {
		t.Fatalf("no job %v", out["id"])
	}
	text, failed, _, _ := wholeJob(t, j)
	if failed != "" || !strings.HasPrefix(text, "First sentence here.") {
		t.Fatalf("its answer: %q, %q", text, failed)
	}
	pc.mu.Lock()
	asked := append([]pcAsked(nil), pc.asked...)
	pc.mu.Unlock()
	if len(asked) != 1 {
		t.Fatalf("the computer was asked %d times", len(asked))
	}
	a := asked[0]
	if a.last() != "what do you think of rain?" {
		t.Errorf("the question: %q", a.last())
	}
	for _, want := range []string{"You are Pip, a fox", "companion pet", "not an assistant", "in the first person", "You have been together for 3 days.", "Right now you are hungry.", "It is "} {
		if !strings.Contains(a.System, want) {
			t.Errorf("the card lacks %q:\n%s", want, a.System)
		}
	}
	for _, never := range []string{"Wilhelmina", "Ana", "sister", "private assistant"} {
		if strings.Contains(a.System, never) || strings.Contains(a.last(), never) {
			t.Errorf("%q went to the computer:\n%s", never, a.System)
		}
	}
	if a.Max != petSayWords {
		t.Errorf("it may write %d words", a.Max)
	}
	if w := k.Door.week(); w.Asked[aiComputer][0] != 1 {
		t.Errorf("counted: %v", w.Asked)
	}
	// asleep, it is not woken for a question
	petAt(k, "23:30")
	petSee(k)
	if out := petSayOf(t, k, "are you there?"); out["by"] != "rules" || out["why"] != "Pip is asleep." {
		t.Errorf("asleep: %v", out)
	}
	petAt(k, "12:00")
	petSee(k)
	// a child's pet keeps to its rules
	_ = k.Settings.Merge(map[string]any{"kids": map[string]any{"on": true, "apps": []any{"pet"}}})
	if out := petSayOf(t, k, "what do you think of rain?"); out["by"] != "rules" {
		t.Errorf("in the Kids profile: %v", out)
	}
	_ = k.Settings.Merge(map[string]any{"kids": map[string]any{"on": false}})
	// the computer is gone: its rules, and why
	_ = k.Secrets.Set(bridgeSecret, "")
	if out := petSayOf(t, k, "what do you think of rain?"); out["by"] != "rules" || out["why"] != "No computer is connected." {
		t.Errorf("without a computer: %v", out)
	}
	pc.mu.Lock()
	n := len(pc.asked)
	pc.mu.Unlock()
	if n != 1 {
		t.Errorf("the computer was asked %d times in all", n)
	}
}

// Through this Kindle's own model: a short card, with what its owner told it
// that fits the question (two sentences at the most). Without a model, its
// rules, and why.
func TestPetSayThroughTheKindle(t *testing.T) {
	k := tinyKernel(t, false)
	k.Pet.plain = true
	_ = k.Settings.Merge(map[string]any{"pet": map[string]any{"voice": "kindle"}})
	hatched(t, k, "owl", "Momo")
	if out := petSayOf(t, k, "hello there"); out["by"] != "rules" || out["why"] != "This Kindle has no model of its own yet." {
		t.Fatalf("without a model: %v", out)
	}
	for _, s := range []string{"My sister is called Ana", "Ana plays the cello", "Ana lives by the sea", "I like tea"} {
		if _, err := k.Pet.knowsDo(petKnowsIn{Tell: s}); err != nil {
			t.Fatal(err)
		}
	}
	s := k.Pet.load()
	f, _, _ := k.Pet.face(s, k.Pet.now())
	card := k.Pet.sayCard(aiKindle, f, k.Pet.now(), k.Pet.knowsAbout("who is Ana?"))
	if !strings.HasPrefix(card, "You are Momo, a small owl, somebody's pet and friend. Now you are ") ||
		!strings.Contains(card, "Answer as Momo, in one short, warm sentence.") ||
		!strings.Contains(card, "You know: My sister is called Ana.") || !strings.Contains(card, "You know: Ana plays the cello.") ||
		strings.Contains(card, "sea") || strings.Contains(card, "tea") {
		t.Errorf("the Kindle's card: %s", card)
	}
	if n := len(strings.Fields(card)); n > 50 {
		t.Errorf("the Kindle's card has %d words: every one is paid for in seconds", n)
	}
	if long := k.Pet.sayCard(aiComputer, f, k.Pet.now(), k.Pet.knowsAbout("who is Ana?")); strings.Contains(long, "Ana") {
		t.Errorf("the computer's card has what it was told: %s", long)
	}
	// with a model
	k = tinyKernel(t, true)
	k.Pet.plain = true
	_ = k.Settings.Merge(map[string]any{"pet": map[string]any{"voice": "kindle"}})
	hatched(t, k, "owl", "Momo")
	out := petSayOf(t, k, "hello there")
	if out["by"] != "kindle" || out["name"] != "This Kindle" {
		t.Fatalf("through the Kindle: %v", out)
	}
	j := jobOf(k, out["id"].(string))
	if j == nil {
		t.Fatal("no job")
	}
	if _, failed, _, _ := wholeJob(t, j); failed != "" && failed != "It gave no answer." { // (a model of chance may end at once)
		t.Errorf("its answer failed: %s", failed)
	}
	if c, v := call(t, k.Routes(), "GET", "/api/pet/voice", nil); c != 200 || v["voice"] != "kindle" || v["can"].(map[string]any)["kindle"] != true {
		t.Errorf("the voice: %d %v", c, v)
	}
}

// jobOf finds a job the door started, by the id its page was given.
func jobOf(k *Kernel, id string) *Job {
	k.AI.mu.Lock()
	defer k.AI.mu.Unlock()
	return k.AI.jobs[id]
}
