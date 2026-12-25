package main

import (
	"encoding/json"
	"fmt"
	"strings"
	"testing"
	"time"
)

func TestParseCards(t *testing.T) {
	for _, c := range []struct {
		name, in string
		want     []string // "front|back"
	}{
		{"comma", "hola,hello\nadiós,goodbye\n", []string{"hola|hello", "adiós|goodbye"}},
		{"header skipped, BOM, CRLF", "\ufeffFront,Back\r\ncat,gato\r\n", []string{"cat|gato"}},
		{"semicolon (Excel in Europe)", "Capital of France;Paris\nCapital of Italy;Rome", []string{"Capital of France|Paris", "Capital of Italy|Rome"}},
		{"tab, commas inside", "1, 2, 3\tcounting\n", []string{"1, 2, 3|counting"}},
		{"quoted, with a comma and a new line", "\"Paris, France\",\"Capital\nand largest city\"\n", []string{"Paris, France|Capital\nand largest city"}},
		{"\\n written out", "H2O,water\\nliquid\n", []string{"H2O|water\nliquid"}},
		{"lone lines, empty sides and repeats skipped", "title only\nfront,\n,back\na,b\na,b\n", []string{"a|b"}},
		{"extra columns ignored", "a,b,c,d\n", []string{"a|b"}},
		{"question/answer header", "question;answer\nwhy;because\n", []string{"why|because"}},
		{"a first line that isn't a header stays", "front,the front\n", []string{"front|the front"}},
	} {
		got := []string{}
		for _, cd := range ParseCards([]byte(c.in)) {
			if cd.ID != cardID(cd.Front, cd.Back) {
				t.Errorf("%s: id %s", c.name, cd.ID)
			}
			got = append(got, cd.Front+"|"+cd.Back)
		}
		if strings.Join(got, "§") != strings.Join(c.want, "§") {
			t.Errorf("%s: %q, want %q", c.name, got, c.want)
		}
	}
	if n := len(ParseCards([]byte(strings.Repeat("x", 3000) + ",y"))[0].Front); n != cardsMaxText {
		t.Errorf("a long side is cut to %d, got %d", cardsMaxText, n)
	}
	// Windows-1252 bytes don't break it
	if c := ParseCards([]byte("caf\xe9,coffee")); len(c) != 1 || c[0].Back != "coffee" {
		t.Errorf("Windows-1252: %+v", c)
	}
	for in, want := range map[string]string{"spanish_verbs-2.csv": "Spanish verbs 2", "élan.tsv": "Élan", ".csv": "Cards", "Kanji N5.csv": "Kanji N5"} {
		if got := deckName(in); got != want {
			t.Errorf("deckName(%q) = %q, want %q", in, got, want)
		}
	}
}

func TestFlashcardsReview(t *testing.T) {
	k := newTestKernel(t)
	h := k.Routes()
	today := k.now().Format("2006-01-02")
	var text strings.Builder
	for i := 1; i <= 15; i++ {
		fmt.Fprintf(&text, "q%d,a%d\n", i, i)
	}
	body, _ := json.Marshal(map[string]string{"name": "Numbers", "text": text.String()})
	c, out := kidsCall(t, h, k.Token, "POST", "/api/cards/import", string(body))
	if c != 200 || out["cards"] != float64(15) || out["name"] != "Numbers" {
		t.Fatalf("import: %d %v", c, out)
	}
	deckID := out["id"].(string)
	if c, out := kidsCall(t, h, k.Token, "POST", "/api/cards/import", `{"name":"x","text":"nothing here"}`); c != 400 || !strings.Contains(fmt.Sprint(out), "No cards found") {
		t.Fatalf("no cards: %d %v", c, out)
	}
	// more cards for the deck: repeats (any case) are left out
	c, out = kidsCall(t, h, k.Token, "POST", "/api/cards/import", `{"deck":"`+deckID+`","text":"Q1,A1\nq16,a16"}`)
	if c != 200 || out["added"] != float64(1) {
		t.Fatalf("add to a deck: %d %v", c, out)
	}
	if c, out := kidsCall(t, h, k.Token, "POST", "/api/cards/import", `{"deck":"`+deckID+`","text":"q16,a16"}`); c != 400 || !strings.Contains(fmt.Sprint(out), "already has") {
		t.Fatalf("nothing new: %d %v", c, out)
	}
	if c, _ := kidsCall(t, h, k.Token, "POST", "/api/cards/import", `{"deck":"nope","text":"a,b"}`); c != 400 {
		t.Fatalf("no such deck: %d", c)
	}
	// 10 new a day
	q := k.Cards.Queue("")
	list := q["cards"].([]cardView)
	if len(list) != 10 || q["fresh"] != 10 || q["due"] != 0 {
		t.Fatalf("queue: %d cards %v", len(list), q)
	}
	if list[0].Front != "q1" || list[0].Name != "Numbers" || list[0].Next["again"] != 1 || list[0].Next["good"] != 4 || list[0].Next["easy"] != 6 {
		t.Fatalf("first card: %+v", list[0])
	}
	// grading: Good brings it back in 4 days; a new card started today
	// counts against the day's new cards
	c, out = kidsCall(t, h, k.Token, "POST", "/api/cards/review", `{"deck":"`+deckID+`","id":"`+list[0].ID+`","grade":"good"}`)
	if c != 200 || out["due"] != addDays(today, 4) {
		t.Fatalf("good: %d %v", c, out)
	}
	if c, _ := kidsCall(t, h, k.Token, "POST", "/api/cards/review", `{"deck":"`+deckID+`","id":"nope","grade":"good"}`); c != 400 {
		t.Fatalf("an unknown card: %d", c)
	}
	if c, _ := kidsCall(t, h, k.Token, "POST", "/api/cards/review", `{"deck":"`+deckID+`","id":"`+list[1].ID+`","grade":"meh"}`); c != 400 {
		t.Fatalf("a wrong grade: %d", c)
	}
	q = k.Cards.Queue(deckID)
	if n := len(q["cards"].([]cardView)); n != 9 || q["reviewed"] != 1 {
		t.Fatalf("after one: %d %v", n, q)
	}
	// Again: due tomorrow, so not in today's queue
	_, _ = k.Cards.Grade(deckID, list[1].ID, "again")
	_, s := kidsCall(t, h, k.Token, "GET", "/api/cards", "")
	per := s["decks"].(map[string]any)[deckID].(map[string]any)
	if s["fresh"] != float64(8) || per["learned"] != float64(2) || per["total"] != float64(16) || per["due"] != float64(0) {
		t.Fatalf("summary: %v", s)
	}
	// a card due today comes first
	st := k.Cards.state()
	cd := st[stateID(deckID, list[1].ID)]
	cd.Due = today
	st[stateID(deckID, list[1].ID)] = cd
	_ = k.Cards.put("state", st)
	if q := k.Cards.Queue(""); q["due"] != 1 || q["cards"].([]cardView)[0].ID != list[1].ID {
		t.Fatalf("due first: %v", q)
	}
	// another deck: the day's new cards are shared
	_, _ = k.Cards.AddDeck("More", ParseCards([]byte("x,y\nz,w")))
	if q := k.Cards.Queue(""); q["fresh"] != 8 {
		t.Fatalf("two decks: %v", q)
	}

	// the Kids profile: its own progress, the decks can't change
	k.Settings.Merge(map[string]any{"kids": map[string]any{"on": true}})
	if q := k.Cards.Queue(deckID); q["fresh"] != 10 || q["due"] != 0 {
		t.Fatalf("kids start fresh: %v", q)
	}
	if c, _ := kidsCall(t, h, k.Token, "POST", "/api/cards/review", `{"deck":"`+deckID+`","id":"`+list[5].ID+`","grade":"easy"}`); c != 200 {
		t.Fatalf("kids review: %d", c)
	}
	if _, ok := k.Cards.state()[stateID(deckID, list[5].ID)]; !ok {
		t.Fatal("the kids' progress wasn't kept")
	}
	for _, r := range [][3]string{{"PUT", "/api/kv/cards/decks", `[]`}, {"DELETE", "/api/kv/cards/decks", ""}, {"POST", "/api/cards/import", `{"text":"a,b"}`}, {"POST", "/api/cards/tidy", `{}`}} {
		if c, _ := kidsCall(t, h, k.Token, r[0], r[1], r[2]); c != 403 {
			t.Errorf("kids %s %s: %d, want 403", r[0], r[1], c)
		}
	}
	k.Settings.Merge(map[string]any{"kids": map[string]any{"on": false}})
	if _, ok := k.Cards.state()[stateID(deckID, list[5].ID)]; ok {
		t.Fatal("a child's review moved the owner's progress")
	}

	// tidy: progress of cards that are gone is let go, a deck in Recently
	// deleted keeps its own
	var decks []deck
	_ = k.KV.GetInto("cards", "decks", &decks)
	var keep []deck
	var binned deck
	for _, d := range decks {
		if d.ID == deckID {
			binned = d
		} else {
			keep = append(keep, d)
		}
	}
	_ = k.Cards.put("decks", keep)
	bin, _ := json.Marshal([]map[string]any{{"id": "b1", "app": "cards", "item": binned, "title": "Numbers", "at": time.Now().UnixMilli()}})
	_ = k.KV.Put("bin", "items", bin)
	if c, _ := kidsCall(t, h, k.Token, "POST", "/api/cards/tidy", `{}`); c != 200 {
		t.Fatalf("tidy: %d", c)
	}
	if len(k.Cards.state()) != 2 {
		t.Fatalf("a binned deck keeps its progress: %v", k.Cards.state())
	}
	_ = k.KV.Put("bin", "items", []byte("[]"))
	_ = k.Cards.Forget()
	if len(k.Cards.state()) != 0 {
		t.Fatalf("gone for good: %v", k.Cards.state())
	}
	k.Settings.Merge(map[string]any{"kids": map[string]any{"on": true}})
	if len(k.Cards.state()) != 0 {
		t.Fatalf("the kids' progress is tidied too: %v", k.Cards.state())
	}
}

func TestDropCSVMakesADeck(t *testing.T) {
	k, base, phone := dropRig(t)
	signIn(t, k, base, phone)
	code, out := upload(t, phone, base, "spanish_verbs.csv", []byte("front,back\nser,to be\nestar,to be (for now)\n"))
	if code != 200 {
		t.Fatalf("upload: %d %v", code, out)
	}
	b, _ := json.Marshal(out["saved"])
	if !strings.Contains(string(b), `"kind":"deck"`) || !strings.Contains(string(b), `"name":"Spanish verbs"`) || !strings.Contains(string(b), "2 cards") {
		t.Fatalf("saved: %s", b)
	}
	var decks []deck
	_ = k.KV.GetInto("cards", "decks", &decks)
	if len(decks) != 1 || len(decks[0].Cards) != 2 || decks[0].Cards[1].Back != "to be (for now)" {
		t.Fatalf("decks: %+v", decks)
	}
	if code, out := upload(t, phone, base, "empty.csv", []byte("just a title\n")); code != 400 || !strings.Contains(fmt.Sprint(out), "No cards found") {
		t.Fatalf("no cards: %d %v", code, out)
	}
	if code, _ := upload(t, phone, base, "x.exe", []byte("MZ")); code != 415 {
		t.Fatalf("not a book: %d", code)
	}
}
