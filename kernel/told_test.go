package main

import (
	"strings"
	"testing"
)

// What a message says of whoever wrote it, and what it doesn't.
func TestToldIn(t *testing.T) {
	is := func(text, want, frame string) {
		t.Helper()
		n := toldIn(text)
		if n == nil {
			t.Errorf("%q: nothing noticed, want %q", text, want)
			return
		}
		if n.Text != want || n.Frame != frame {
			t.Errorf("%q: %q (%s), want %q (%s)", text, n.Text, n.Frame, want, frame)
		}
	}
	is("I'm a vegetarian. What can I cook tonight?", "I'm a vegetarian.", "food")
	is("I’m allergic to nuts", "I’m allergic to nuts.", "")
	is("By the way, I live in Porto.", "I live in Porto.", "home")
	is("I live in Porto, so what should I see first?", "I live in Porto.", "home")
	is("my sister is called Ana", "My sister is called Ana.", "my sister")
	is("My name is Rui", "My name is Rui.", "name")
	is("call me Rui", "Call me Rui.", "name")
	is("I am a teacher and I love it", "I am a teacher and I love it.", "")
	is("I work as a nurse at night", "I work as a nurse at night.", "work")
	is("I don't eat fish", "I don't eat fish.", "")
	is("I love old maps", "I love old maps.", "")
	is("I have two children", "I have two children.", "")
	is("My birthday is on 3 May", "My birthday is on 3 May.", "my birthday")
	is("My favourite composer is Bach", "My favourite composer is Bach.", "my favourite composer")
	is("I speak Portuguese and a little French", "I speak Portuguese and a little French.", "speak")
	is("No, I'm a vegan", "I'm a vegan.", "food")
	is("Answer shorter", "Answer in few words.", "length")
	is("Please keep your answers short from now on.", "Answer in few words.", "length")
	is("always answer in Portuguese", "Answer in Portuguese.", "tongue")
	is("write in simple words", "Use simple words.", "words")
	is("Explain in more detail please", "Answer in more detail.", "length")
	is("don't use bullet points", "Write without lists.", "lists")
	is("Sou vegetariana. O que posso cozinhar hoje?", "Sou vegetariana.", "food")
	is("Vivo no Porto", "Vivo no Porto.", "home")
	is("O meu nome é Rui", "O meu nome é Rui.", "name")
	is("A minha irmã chama-se Ana", "A minha irmã chama-se Ana.", "my irmã")
	is("Não gosto de peixe", "Não gosto de peixe.", "")
	is("Responde sempre em português", "Answer in Portuguese.", "tongue")
	is("Responde mais curto", "Answer in few words.", "length")
	is("Tenho dois filhos", "Tenho dois filhos.", "")
	for _, s := range []string{
		"", "Hello", "What is a vegetarian?", "Am I a vegetarian?", "I'm tired", "I'm a bit tired", "I'm at home", "I'm going to Lisbon", "I'm not sure",
		"I need a recipe", "I want to learn chess", "I love it", "I like your answer", "I like this", "I'd like a recipe with rice", "I prefer the second one",
		"I'm looking for a book", "If I'm a vegetarian, what can I eat?", "Imagine I live in Paris", "Translate this: I live in Paris", "Write a poem. I live in Paris.",
		"My phone is broken", "My question is about Rome", "My battery is low", "He says “I live in Paris”", "What should I do when I'm a parent?",
		"I live in Lisbon today", "Falo com ela amanhã", "Gosto disto", "Estou cansado", "Preciso de ajuda", "Does my sister like cake?",
		strings.Repeat("I live in Porto and write long letters. ", 15),
	} {
		if n := toldIn(s); n != nil {
			t.Errorf("%q: %q noticed, and it says nothing lasting", s, n.Text)
		}
	}
	for text, want := range map[string]string{
		"Remember that I'm a vegetarian":              "I'm a vegetarian.",
		"please remember: the key is under the stone": "The key is under the stone.",
		"Don't forget that my sister is called Ana!":  "My sister is called Ana.",
		"Lembra-te que a chave está na gaveta":        "A chave está na gaveta.",
		"Keep in mind that you should answer shorter": "You should answer shorter.",
	} {
		if n := toldIn(text); n == nil || !n.Asked || n.Text != want {
			t.Errorf("%q: %+v, want %q, asked to remember", text, n, want)
		}
	}
	// a thing to do is no thing to know
	for _, s := range []string{"Remember to buy milk", "Remind me that I have to call Ana", "Do you remember that I live in Porto?"} {
		if n := toldIn(s); n != nil && n.Asked {
			t.Errorf("%q was taken for something to remember: %q", s, n.Text)
		}
	}
}

func TestToldSplit(t *testing.T) {
	got := toldSplit("It costs 3.5 euros. Is that much? No!\nFine")
	want := []string{"It costs 3.5 euros.", "Is that much?", "No!", "Fine"}
	if strings.Join(got, "|") != strings.Join(want, "|") {
		t.Errorf("%q", got)
	}
}
