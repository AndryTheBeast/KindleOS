package tiny

import (
	"reflect"
	"strings"
	"testing"
)

func TestTokens(t *testing.T) {
	for text, want := range map[string]string{
		"Remind me at 8:30 to call Ana":           "Remind/A me/a at/a 8:30/t to/a call/a Ana/A",
		"lembra-me de ligar à Ana amanhã às 8h30": "lembra/a me/a de/a ligar/a à/a Ana/A amanhã/a às/a 8h30/t",
		"what does 'ubiquitous' mean?":            "what/a does/a ubiquitous/a mean/a",
		"don't forget the neighbours' keys":       "don't/a forget/a the/a neighbours/a keys/a",
		"20% of 85, or 1.5 times 3/4":             "20%/% of/a 85/9 or/a 1.5/9 times/a 3/4/d",
		"on the 14th, 2026-03-04 at 8pm for 20m":  "on/a the/a 14th/o 2026-03-04/d at/a 8pm/t for/a 20m/u",
		"wi-fi off… E-Ink":                        "wi/a fi/a off/a E/A Ink/A",
		"15h, 7am, 45min, 2hrs, 3rd, 2,3":         "15h/t 7am/t 45min/u 2hrs/u 3rd/o 2,3/9",
		"  ":                                      "",
		"\xff\xfe call Ana \xc3":                  "call/a Ana/A", // bytes that are no text
		"'":                                       "",
		"São João — não há pão":                   "São/A João/A não/a há/a pão/a",
	} {
		var got []string
		for _, k := range Tokens(text) {
			got = append(got, k.Raw+"/"+k.Shape)
			if text[k.At:k.End] != k.Raw {
				t.Errorf("%q: %q is said to lie at %d to %d, where %q is", text, k.Raw, k.At, k.End, text[k.At:k.End])
			}
		}
		if strings.Join(got, " ") != want {
			t.Errorf("%q:\n  %s\nnot\n  %s", text, strings.Join(got, " "), want)
		}
	}
	if got := Fold("Amanhã às 8, São João: AÇÚCAR’s"); got != "amanha as 8, sao joao: acucar's" {
		t.Errorf("fold: %q", got)
	}
	// which language: English unless more of it is Portuguese
	for text, want := range map[string]string{
		"remind me to call Ana tomorrow": "en", "lembra-me de ligar à Ana amanhã": "pt", "timer 10": "en", "amanha as 8": "pt",
		"o que tenho para fazer": "pt", "what do I have to do": "en", "": "en", "Os Maias": "pt",
	} {
		if got := Speaks(Tokens(text)); got != want {
			t.Errorf("%q is taken for %s", text, got)
		}
	}
	// the same words give the same features, whatever was read before
	a := IntentFeats("Remind me at 8", Tokens("Remind me at 8"))
	b := IntentFeats("Remind me at 8", Tokens("Remind me at 8"))
	if !reflect.DeepEqual(a, b) || len(a) == 0 {
		t.Error("the features of one sentence differ from one reading to the next")
	}
	// a number is its kind, not itself: 8 and 9 look alike to the models
	if !reflect.DeepEqual(IntentFeats("timer 8", Tokens("timer 8")), IntentFeats("timer 9", Tokens("timer 9"))) {
		t.Error("two numbers give two sets of features")
	}
}
