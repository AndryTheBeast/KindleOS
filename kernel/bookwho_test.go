package main

import (
	"fmt"
	"strings"
	"testing"
)

// the story the self-test reads along with (selftest_story.go): three chapters, who is in each
var whoBook = selftestStory

func whoParts(t *testing.T, upto int, u int) (*whoTally, []bookSentence, *bookLetters) {
	t.Helper()
	w := newWhoTally("test")
	var last []bookSentence
	var lt *bookLetters
	for n := 0; n <= upto; n++ {
		lt = bookPartText(whoBook[n])
		if n < upto {
			w.add(lt, n, -1)
		} else {
			last = w.add(lt, n, u)
		}
	}
	return w, last, lt
}

func whoNames(l []whoName) string {
	var out []string
	for _, x := range l {
		out = append(out, x.Name)
	}
	return strings.Join(out, ", ")
}

func whoFind(l []whoName, name string) *whoName {
	for i := range l {
		if l[i].Name == name {
			return &l[i]
		}
	}
	return nil
}

func TestWhoSentences(t *testing.T) {
	lt := bookPartText(whoBook[0])
	ss := lt.sentences(-1)
	var texts []string
	for _, s := range ss {
		texts = append(texts, string(lt.show[s.a:s.z]))
	}
	want := []string{
		"Chapter One",
		"It was late when Elizabeth Bennet came down the stairs.",
		"The house was quiet and the rain had stopped an hour ago.",
		"“Then you have seen him,” said Elizabeth.",
		"She put the letter on the table and looked at her sister for a long while.",
		"“I have,” Jane replied.",
		"“Mr. Darcy was at the gate this morning, and he would not come in.”",
	}
	for i, wnt := range want {
		if i >= len(texts) || texts[i] != wnt {
			t.Fatalf("sentence %d: %q, want %q (all: %q)", i, texts[min(i, len(texts)-1)], wnt, texts)
		}
	}
	// a heading is a sentence of its own, and "Mr." ends none
	for _, x := range texts {
		if strings.HasSuffix(x, "Mr.") || strings.HasPrefix(x, "Darcy was") {
			t.Errorf("cut after “Mr.”: %q", x)
		}
	}
	// the place of a sentence is where the shell finds it: At and Len count in the text
	all := string(lt.show)
	for _, s := range ss {
		p := lt.place(0, s)
		if !strings.HasPrefix(p.Text, strings.TrimRight(string(lt.show[s.a:min(s.a+20, s.z)]), " ")) {
			t.Errorf("place text %q is not the sentence %q", p.Text, string(lt.show[s.a:s.z]))
		}
		if p.Len <= 0 || p.At < 0 {
			t.Errorf("place %+v", p)
		}
	}
	_ = all
	// cut in the middle: only whole sentences before the place
	half := lt.sentences(lt.at[len(lt.show)/2])
	if len(half) == 0 || len(half) >= len(ss) {
		t.Fatalf("half the part gave %d of %d sentences", len(half), len(ss))
	}
	for _, s := range half {
		if s.z > len(lt.show)/2+1 {
			t.Errorf("a sentence past the place: %q", string(lt.show[s.a:s.z]))
		}
	}
	// nothing at all, and nothing but spaces
	if n := len((&bookLetters{}).sentences(-1)); n != 0 {
		t.Errorf("an empty part has %d sentences", n)
	}
	if n := len(bookPartText("<p> </p><p></p>").sentences(-1)); n != 0 {
		t.Errorf("an empty paragraph has %d sentences", n)
	}
}

func TestWhoIsWho(t *testing.T) {
	// after chapter one: Elizabeth (with her family name), Jane, Mr Darcy; Meryton is a place
	w, _, _ := whoParts(t, 0, -1)
	people, others := w.list("en")
	got := whoNames(people)
	for _, name := range []string{"Elizabeth Bennet", "Jane", "Mr Darcy"} {
		if whoFind(people, name) == nil {
			t.Errorf("after chapter one: no %q among the people (%s)", name, got)
		}
	}
	for _, x := range people {
		if x.Name == "Then" || x.Name == "They" || x.Name == "She" || x.Name == "It" || x.Name == "Meryton" || x.Name == "Bennet" {
			t.Errorf("after chapter one: %q is nobody (%s)", x.Name, got)
		}
		if strings.Contains(got, "Wickham") || strings.Contains(got, "Mrs") {
			t.Fatalf("after chapter one somebody from later is known: %s", got)
		}
	}
	if whoFind(others, "Meryton") != nil {
		t.Errorf("Meryton stood twice only: not in the list yet (%s)", whoNames(others))
	}
	e := whoFind(people, "Elizabeth Bennet")
	if e == nil {
		t.Fatal("no Elizabeth")
	}
	if e.N != 5 {
		t.Errorf("Elizabeth was named 5 times in chapter one, the list says %d", e.N)
	}
	if e.First == nil || !strings.HasPrefix(e.First.Text, "It was late when Elizabeth Bennet") || e.First.Part != 0 {
		t.Errorf("where she was first met: %+v", e.First)
	}
	if e.Last == nil || !strings.HasPrefix(e.Last.Text, "Jane thought of the letter") {
		t.Errorf("where she was last seen: %+v", e.Last)
	}
	if len(e.With) == 0 || e.With[0] != "Jane" {
		t.Errorf("she is most often named with Jane: %v", e.With)
	}

	// after chapter two: the Bennets by their titles, and Meryton as a place
	w, _, _ = whoParts(t, 1, -1)
	people, others = w.list("en")
	got = whoNames(people)
	for _, name := range []string{"Elizabeth Bennet", "Jane", "Mr Darcy", "Mrs Bennet", "Mr Bennet"} {
		if whoFind(people, name) == nil {
			t.Errorf("after chapter two: no %q (%s)", name, got)
		}
	}
	if strings.Contains(got, "Wickham") {
		t.Errorf("after chapter two Wickham is known already: %s", got)
	}
	if whoFind(others, "Meryton") == nil {
		t.Errorf("Meryton is a place by now: others are %q, people %q", whoNames(others), got)
	}
	if d := whoFind(people, "Mr Darcy"); d == nil || d.N != 4 {
		t.Errorf("Mr Darcy, also as “Darcy”: 4 times, the list says %+v", d)
	}
	if people[0].Name != "Elizabeth Bennet" {
		t.Errorf("the most named first: %s", got)
	}

	// in the middle of chapter three: Wickham only once he has been read about
	lt := bookPartText(whoBook[2])
	cut := strings.Index(string(lt.show), "“So this is")
	w, _, _ = whoParts(t, 2, lt.at[len([]rune(string(lt.show)[:cut]))])
	people, _ = w.list("en")
	if x := whoFind(people, "Wickham"); x != nil {
		t.Errorf("Wickham was named twice before the place, and is in the list with %d", x.N)
	}
	w, _, _ = whoParts(t, 2, -1)
	people, _ = w.list("en")
	x := whoFind(people, "Wickham")
	if x == nil || x.N != 6 || !x.Person {
		t.Fatalf("at the end Wickham is known, 6 times, somebody who speaks: %+v (%s)", x, whoNames(people))
	}
	if x.First == nil || x.First.Part != 2 || x.First.Text != "Nobody had expected Wickham." {
		t.Errorf("Wickham's first sentence inside a sentence: %+v", x.First)
	}

	// read on from a count that is kept: the same as from the start
	a := newWhoTally("k")
	a.add(bookPartText(whoBook[0]), 0, -1)
	a.parts = 1
	b := a.clone()
	b.add(bookPartText(whoBook[1]), 1, -1)
	w2, _, _ := whoParts(t, 1, -1)
	p1, _ := b.list("en")
	p2, _ := w2.list("en")
	if whoNames(p1) != whoNames(p2) {
		t.Errorf("read on: %s; from the start: %s", whoNames(p1), whoNames(p2))
	}
	if p0, _ := a.list("en"); strings.Contains(whoNames(p0), "Mrs") {
		t.Errorf("the kept count changed when its copy read on: %s", whoNames(p0))
	}
	// a book with nobody in it
	n := newWhoTally("n")
	n.add(bookPartText("<p>the rain fell. it fell all day, and nobody minded it at all.</p>"), 0, -1)
	if p, o := n.list("en"); len(p)+len(o) != 0 {
		t.Errorf("nobody: %v %v", p, o)
	}
}

// A line that comes again and again is no "Which came first?" (the sample
// book's keeper counted the steps "2 and one more", then "1 and one more":
// seen in the simulator's picture, 27 Dec 2026).
func TestQuizAsksNoRefrain(t *testing.T) {
	text := "Marta kept the lamp that winter and the oil was low. "
	for i := 1; i <= 30; i++ {
		text += fmt.Sprintf("The keeper counted the steps, %d and one more, and looked over the water. ", i)
		if i%5 == 0 {
			text += fmt.Sprintf("On the %s morning nobody came up the hill from the village at all. ", []string{"first", "second", "third", "fourth", "fifth", "sixth"}[i/5-1])
		}
	}
	text += "Jonas brought new glass from the town when the storm had gone by. Nobody spoke of the boats again before the spring came round."
	lt := bookPartText("<p>" + text + "</p>")
	w := newWhoTally("q")
	var qs []quizSentence
	for _, s := range w.add(lt, 0, -1) {
		qs = append(qs, quizSentence{at: lt.place(0, s), a: s.a, words: s.words, text: string(lt.show[s.a:s.z])})
	}
	if len(qs) < 30 {
		t.Fatalf("%d sentences", len(qs))
	}
	people, _ := w.list("en")
	for seed := uint32(1); seed <= 40; seed++ {
		for _, a := range makeQuiz(qs, people, seed).Asks {
			if a.Kind != "first" {
				continue
			}
			for _, c := range a.Choices {
				if strings.Contains(c, "The keeper counted") || strings.Contains(c, "morning nobody came") {
					t.Fatalf("seed %d asks which of a refrain came first: %q", seed, a.Choices)
				}
			}
		}
	}
	if !quizAlike(qs[1].words, qs[2].words) || quizAlike(qs[0].words, qs[1].words) {
		t.Errorf("alike: the refrain %v, two different sentences %v", quizAlike(qs[1].words, qs[2].words), quizAlike(qs[0].words, qs[1].words))
	}
}

func TestBookQuiz(t *testing.T) {
	var qs []quizSentence
	w := newWhoTally("q")
	for n := range whoBook {
		lt := bookPartText(whoBook[n])
		for _, s := range w.add(lt, n, -1) {
			qs = append(qs, quizSentence{at: lt.place(n, s), a: s.a, words: s.words, text: string(lt.show[s.a:s.z])})
		}
	}
	people, _ := w.list("en")
	q := makeQuiz(qs, people, 7)
	if len(q.Asks) < 3 || len(q.Asks) > quizMost {
		t.Fatalf("%d questions: %+v", len(q.Asks), q.Asks)
	}
	kinds := map[string]int{}
	for _, a := range q.Asks {
		kinds[a.Kind]++
		if a.Right < 0 || a.Right >= len(a.Choices) || len(a.Choices) < 2 {
			t.Fatalf("a question without its answer: %+v", a)
		}
		seen := map[string]bool{}
		for _, c := range a.Choices {
			if seen[c] || c == "" {
				t.Errorf("a choice twice, or none: %q", a.Choices)
			}
			seen[c] = true
		}
		switch a.Kind {
		case "who", "word":
			if strings.Count(a.Text, quizBlank) != 1 {
				t.Errorf("one gap in the sentence: %q", a.Text)
			}
			// the gap filled with the right answer is a sentence of the book
			whole := strings.Replace(a.Text, quizBlank, a.Choices[a.Right], 1)
			found := false
			for _, part := range whoBook {
				if strings.Contains(string(bookPartText(part).show), strings.TrimSuffix(whole, "…")) {
					found = true
				}
			}
			if !found && a.Kind == "word" {
				t.Errorf("not a sentence of the book: %q", whole)
			}
			if a.Kind == "who" && strings.Contains(a.Text, strings.Fields(a.Choices[a.Right])[len(strings.Fields(a.Choices[a.Right]))-1]) {
				t.Errorf("the answer still stands in the sentence: %q, %q", a.Text, a.Choices[a.Right])
			}
		case "first":
			if len(a.Choices) != 2 {
				t.Errorf("two sentences to choose from: %q", a.Choices)
			}
			all := ""
			for _, part := range whoBook {
				all += string(bookPartText(part).show) + " "
			}
			if i, j := strings.Index(all, a.Choices[a.Right]), strings.Index(all, a.Choices[1-a.Right]); i < 0 || j < 0 || i >= j {
				t.Errorf("the right one does not come first: %q (%d, %d)", a.Choices, i, j)
			}
		}
		if a.Where == nil {
			t.Errorf("no place to read it again: %+v", a)
		}
	}
	if kinds["who"] == 0 || kinds["word"] == 0 || kinds["first"] == 0 {
		t.Errorf("every kind once at least: %v", kinds)
	}
	// the same seed asks the same, another seed something else
	again := makeQuiz(qs, people, 7)
	if len(again.Asks) != len(q.Asks) || again.Asks[0].Text != q.Asks[0].Text || again.Asks[0].Right != q.Asks[0].Right {
		t.Errorf("the same seed asked something else")
	}
	differs := false
	for seed := uint32(8); seed < 14; seed++ {
		o := makeQuiz(qs, people, seed)
		if len(o.Asks) > 0 && (o.Asks[0].Text != q.Asks[0].Text || o.Asks[0].Right != q.Asks[0].Right) {
			differs = true
		}
	}
	if !differs {
		t.Errorf("six other seeds asked the very same first question")
	}
	// too little to ask about: no questions, and no panic
	if q := makeQuiz(qs[:2], people, 1); len(q.Asks) != 0 {
		t.Errorf("two sentences gave %d questions", len(q.Asks))
	}
	if q := makeQuiz(nil, nil, 1); q == nil || len(q.Asks) != 0 {
		t.Errorf("nothing gave %+v", q)
	}
	// nobody known: the other two kinds still
	q = makeQuiz(qs, nil, 3)
	for _, a := range q.Asks {
		if a.Kind == "who" {
			t.Errorf("a who question with nobody known: %+v", a)
		}
	}
	if len(q.Asks) == 0 {
		t.Errorf("no questions without people")
	}
}

// Somebody who never speaks and has no title is still somebody: "Jonas ran to
// the stair" stood under "Places and other names" (seen on the first picture
// of the page, 27 Dec 2026). A town that lies and stands stays a place.
func TestWhoDoesIsSomebody(t *testing.T) {
	w := newWhoTally("test")
	w.add(bookPartText("<p>The storm came from the north. When the glass broke, Jonas held the frame. All night Jonas watched the lamp.</p>"+
		"<p>In the morning Port Erin lay white with salt. Nobody had come to Port Erin for a week, and Port Erin stood as empty as ever.</p>"+
		"<p>Later Jonas ran to the stair, and the keeper followed.</p>"), 0, -1)
	people, others := w.list("en")
	if whoFind(people, "Jonas") == nil {
		t.Errorf("Jonas held, watched and ran: he is somebody (people: %s; others: %s)", whoNames(people), whoNames(others))
	}
	for _, x := range people {
		if strings.Contains(x.Name, "Erin") || strings.Contains(x.Name, "Port") {
			t.Errorf("%q is a place, and stands among the people", x.Name)
		}
	}
	if whoFind(others, "Port Erin") == nil {
		t.Errorf("Port Erin, named three times, is a place to keep (others: %s)", whoNames(others))
	}
	// a first and a family name that always go together, and a street
	w = newWhoTally("test")
	w.add(bookPartText("<p>That year Sherlock Holmes said nothing. Nobody knew Sherlock Holmes better, and nobody asked Sherlock Holmes twice.</p>"+
		"<p>The fog lay over Baker Street. He walked along Baker Street, and he knew Baker Street well.</p>"+
		"<p>She had met Anna Weiss once. Then she saw Anna Weiss again, and after that Anna Weiss wrote to her. Anna did not write twice.</p>"), 0, -1)
	people, others = w.list("en")
	for _, name := range []string{"Sherlock Holmes", "Anna Weiss"} {
		if whoFind(people, name) == nil {
			t.Errorf("%s is somebody (people: %s; others: %s)", name, whoNames(people), whoNames(others))
		}
	}
	if whoFind(people, "Baker Street") != nil || whoFind(others, "Baker Street") == nil {
		t.Errorf("Baker Street is a place (people: %s; others: %s)", whoNames(people), whoNames(others))
	}
	// and in Portuguese
	w = newWhoTally("test")
	w.add(bookPartText("<p>Naquela noite Inês olhou o mar. Depois Inês correu para casa, e ninguém a viu. De manhã Inês esperou à porta.</p>"), 0, -1)
	people, others = w.list("pt")
	if whoFind(people, "Inês") == nil {
		t.Errorf("Inês olhou, correu e esperou: she is somebody (people: %s; others: %s)", whoNames(people), whoNames(others))
	}
}

func TestQuoted(t *testing.T) {
	for in, want := range map[string]string{
		"Fear is the mind-killer.":               "“Fear is the mind-killer.”",
		"“Close the shutters,” said Marta.":      "“‘Close the shutters,’ said Marta.”",
		"\"Close the shutters,\" said Marta.":    "“‘Close the shutters,’ said Marta.”",
		"He said (\"no\") and left.":             "“He said (‘no’) and left.”",
		"« Fermez les volets », dit Marta.":      "“‘Fermez les volets’, dit Marta.”",
		"It’s the keeper’s lamp.":                "“It’s the keeper’s lamp.”",
		"":                                       "“”",
		"She wrote “no” and then “yes” under it": "“She wrote ‘no’ and then ‘yes’ under it”",
	} {
		if got := quoted(in); got != want {
			t.Errorf("quoted(%q) = %q, want %q", in, got, want)
		}
	}
}
