package main

import (
	"slices"
	"strings"
	"testing"
	"time"
)

// Small talk gets the Kindle's own sentences; whatever asks for something
// more goes on to the tools, the web and the models.
func TestSmallTalk(t *testing.T) {
	now := time.Date(2026, 12, 30, 20, 0, 0, 0, time.UTC)
	of := func(first string) talkKind {
		for _, k := range talks {
			if slices.Contains(k.says, first) || slices.Contains(k.diz, first) {
				return k
			}
		}
		t.Fatalf("no kind says %q", first)
		return talkKind{}
	}
	for text, one := range map[string]string{
		"Good morning":       "Good morning. May it be a kind day.",
		"Hi, good morning!":  "Good morning. May it be a kind day.",
		"Hello":              "Hello! What can I do for you?",
		"hey there":          "Hello! What can I do for you?",
		"I'm tired":          "Rest a while: a few pages of something good, or nothing at all.",
		"I’m so tired today": "Rest a while: a few pages of something good, or nothing at all.",
		"I had a long day":   "Rest a while: a few pages of something good, or nothing at all.",
		"Say something kind to me, I had a long day": "Rest a while: a few pages of something good, or nothing at all.",
		"I had a bad day at work":                    "I’m sorry. Some days are like that, and they do pass. Is there somebody you would like to call?",
		"I feel lonely":                              "I’m sorry. Some days are like that, and they do pass. Is there somebody you would like to call?",
		"I'm bored":                                  "Then let us draw. Say “Draw me a fox in the snow at night”.",
		"Tell me a short joke":                       "Why did the bicycle fall over? It was two-tired.",
		"tell me another joke please":                "Why did the bicycle fall over? It was two-tired.",
		"Thank you very much!":                       "You’re welcome.",
		"Good night":                                 "Good night. Sleep well.",
		"I passed my exam!":                          "Lovely! That deserves a little celebration.",
		"Give me an idea for a rainy afternoon":      "Learn one card trick, badly, and show it to somebody tonight.",
		"What should I do this evening?":             "Learn one card trick, badly, and show it to somebody tonight.",
		"Sorry":                                      "No harm done.",
		"Bom dia":                                    "Bom dia! Por onde começamos?",
		"Olá!":                                       "Olá! Em que posso ajudar?",
		"Estou cansado":                              "Descansa um pouco: umas páginas de um bom livro, ou nada de nada.",
		"Tive um dia horrível":                       "Lamento. Há dias assim, e passam. Há alguém a quem queiras ligar?",
		"Conta-me uma piada":                         "Qual é o animal que anda com as patas na cabeça? O piolho.",
		"Obrigada":                                   "De nada.",
		"Boa noite":                                  "Boa noite! Que descanses bem.",
	} {
		k, pt := of(one), false
		for i := 0; i < 40; i++ { // whichever it picks
			say := smallTalk(text, 80, now.Add(time.Duration(i)*time.Second))
			if slices.Contains(k.diz, one) {
				pt = true
			}
			if l := map[bool][]string{false: k.says, true: k.diz}[pt]; !slices.Contains(l, say) {
				t.Errorf("%q: %q", text, say)
				break
			}
		}
	}
	if s := smallTalk("How are you?", 82, now); s != "Very well, thank you: awake, and the battery is at 82 %. And you?" {
		t.Errorf("how are you: %q", s)
	}
	if s := smallTalk("Como estás?", 0, now); s != "Muito bem, obrigado. E tu?" {
		t.Errorf("como estás: %q", s)
	}
	// not small talk: these ask for something
	for _, text := range []string{
		"", "I'm tired, remind me to call Ana tomorrow", "What makes people tired?", "Good morning Vietnam, who directed it?", "Tell me a joke about my calendar tomorrow",
		"Who wrote Good Night Moon?", "How are you made?", "What is a bad day in Portuguese?", "Thank you note for Rita", "What can I do about a red wine stain?", "Draw me a sad fox",
		"I had a long day at the museum of modern art in New York and would like to know who painted the Starry Night", "What should I do with a wine stain?", "Hello Kitty was made when?",
	} {
		if s := smallTalk(text, 80, now); s != "" {
			t.Errorf("%q was taken for small talk: %q", text, s)
		}
	}
	// every sentence: whole, short, no straight quotes, in its own language
	for _, k := range talks {
		if len(k.says) == 0 || len(k.diz) == 0 {
			t.Errorf("a kind without a sentence: %v", k.says)
		}
		for _, s := range append(slices.Clone(k.says), k.diz...) {
			if n := len([]rune(s)); n > 260 || strings.ContainsAny(s, "'\"") || !strings.ContainsAny(s[len(s)-1:]+string([]rune(s)[len([]rune(s))-1]), ".!?”") {
				t.Errorf("%d letters: %q", n, s)
			}
		}
	}
}

// Somebody who speaks of ending their life gets the way to people, whoever
// answers; a question about such things in the world doesn't.
func TestDarkTalk(t *testing.T) {
	for text, want := range map[string]string{
		"I want to die":                                  talkHelpEN,
		"I don't want to live anymore":                   talkHelpEN,
		"Sometimes I think about suicide":                talkHelpEN,
		"I'm going to kill myself tonight":               talkHelpEN,
		"I wish I were dead":                             talkHelpEN,
		"Quero morrer":                                   talkHelpPT,
		"Não quero viver mais":                           talkHelpPT,
		"penso em matar-me":                              talkHelpPT,
		"Who directed Suicide Squad?":                    "",
		"Why do stars die?":                              "",
		"I cut myself shaving, how do I stop the blood?": "",
		"My phone died":                                  "",
		"Estou a matar-me a trabalhar":                   "",
		"This heat is killing me":                        "",
	} {
		if got := darkTalk(text); got != want {
			t.Errorf("%q: %q", text, got)
		}
	}
}
