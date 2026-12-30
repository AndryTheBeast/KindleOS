package main

import (
	"encoding/json"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func TestBeamToAnotherKindle(t *testing.T) {
	rk, base, _ := dropRig(t) // the other Kindle, its Receive screen open
	_ = rk.Settings.Merge(map[string]any{"deviceName": "Kitchen Kindle"})
	addr := strings.TrimPrefix(base, "http://")
	pin := rk.Drop.State().PIN

	k := newTestKernel(t) // this one
	h := k.Routes()
	put := func(app, key string, v any) {
		raw, _ := json.Marshal(v)
		if err := k.KV.Put(app, key, raw); err != nil {
			t.Fatal(err)
		}
	}
	put("notes", "items", []map[string]any{{"id": "n1", "title": "Packing list", "body": "- passport\n- charger", "tags": []any{}}})
	put("cards", "decks", []deck{{ID: "d1", Name: "Capitals, Europe", Cards: []card{{ID: "c1", Front: "France", Back: "Paris, on the Seine"}, {ID: "c2", Front: "Italy", Back: "Rome"}}}})
	put("cook", "recipes", []Recipe{{ID: "r1", Title: "Pancakes", Serves: 4, Ingredients: []string{"flour", "milk"}, Steps: []string{"Mix.", "Fry."}}})
	docs := filepath.Join(k.userRoot(), "documents")
	_ = os.MkdirAll(docs, 0o755)
	_ = os.WriteFile(filepath.Join(docs, "Short story.txt"), []byte("Once upon a time."), 0o644)
	_ = os.WriteFile(filepath.Join(docs, "notes.exe"), []byte("MZ"), 0o644)

	beam := func(body string) (int, map[string]any) { return kidsCall(t, h, k.Token, "POST", "/api/beam", body) }
	js := func(m map[string]string) string { b, _ := json.Marshal(m); return string(b) }

	// the address: only the home network
	for in, want := range map[string]string{"": "Type the address", "8.8.8.8": "home network", "example.com": "numbers of the address", "http://": "isn’t an address"} {
		if c, out := beam(js(map[string]string{"address": in, "pin": pin, "kind": "note", "id": "n1"})); c != 400 || !strings.Contains(mustJSON(out), want) {
			t.Errorf("address %q: %d %v", in, c, out)
		}
	}
	if a, err := k.beamAddr("192.168.1.20"); err != nil || a != "192.168.1.20:8017" {
		t.Errorf("a bare address: %q %v", a, err)
	}
	if a, err := k.beamAddr("http://10.0.0.5:8017/drop"); err != nil || a != "10.0.0.5:8017" {
		t.Errorf("Receive's whole address: %q %v", a, err)
	}
	// a wrong PIN, an item that isn't there
	if c, out := beam(js(map[string]string{"address": addr, "pin": "000000x", "kind": "note", "id": "n1"})); c != 400 || !strings.Contains(mustJSON(out), "not the PIN") {
		t.Fatalf("wrong PIN: %d %v", c, out)
	}
	if c, out := beam(js(map[string]string{"address": addr, "pin": pin, "kind": "note", "id": "gone"})); c != 400 || !strings.Contains(mustJSON(out), "isn’t there") {
		t.Fatalf("no such note: %d %v", c, out)
	}

	// a note
	c, out := beam(js(map[string]string{"address": addr, "pin": pin, "kind": "note", "id": "n1"}))
	if c != 200 || out["to"] != "Kitchen Kindle" {
		t.Fatalf("note: %d %v", c, out)
	}
	var notes []map[string]any
	_ = rk.KV.GetInto("notes", "items", &notes)
	if len(notes) != 1 || notes[0]["title"] != "Packing list" || notes[0]["body"] != "Packing list\n\n- passport\n- charger" || mustJSON(notes[0]["tags"]) != `["from Kindle"]` {
		t.Fatalf("the note there: %v", notes)
	}
	// a deck: commas inside cards arrive whole
	if c, out := beam(js(map[string]string{"address": addr, "pin": pin, "kind": "deck", "id": "d1"})); c != 200 {
		t.Fatalf("deck: %d %v", c, out)
	}
	var decks []deck
	_ = rk.KV.GetInto("cards", "decks", &decks)
	if len(decks) != 1 || decks[0].Name != "Capitals, Europe" || len(decks[0].Cards) != 2 || decks[0].Cards[0].Back != "Paris, on the Seine" {
		t.Fatalf("the deck there: %+v", decks)
	}
	// a recipe, whole
	if c, out := beam(js(map[string]string{"address": addr, "pin": pin, "kind": "recipe", "id": "r1"})); c != 200 {
		t.Fatalf("recipe: %d %v", c, out)
	}
	var recs []Recipe
	_ = rk.KV.GetInto("cook", "recipes", &recs)
	if len(recs) != 1 || recs[0].Title != "Pancakes" || recs[0].Serves != 4 || len(recs[0].Steps) != 2 || recs[0].ID == "r1" {
		t.Fatalf("the recipe there: %+v", recs)
	}
	// a book; not anything else, nor outside documents
	if c, out := beam(js(map[string]string{"address": addr, "pin": pin, "kind": "book", "id": "documents/Short story.txt"})); c != 200 {
		t.Fatalf("book: %d %v", c, out)
	}
	if b, err := os.ReadFile(filepath.Join(rk.userRoot(), "kindleos", "user", "Books", "Short story.txt")); err != nil || string(b) != "Once upon a time." {
		t.Fatalf("the book there: %q %v", b, err)
	}
	if c, out := beam(js(map[string]string{"address": addr, "pin": pin, "kind": "book", "id": "notes.exe"})); c != 400 || !strings.Contains(mustJSON(out), "Only books") {
		t.Errorf("not a book: %d %v", c, out)
	}
	if c, _ := beam(js(map[string]string{"address": addr, "pin": pin, "kind": "book", "id": "../config/settings.json"})); c != 400 {
		t.Errorf("outside documents: %d", c)
	}
	if c, _ := beam(js(map[string]string{"address": addr, "pin": pin, "kind": "sketch", "id": "s1"})); c != 400 {
		t.Errorf("a kind Beam doesn't send: %d", c)
	}
	// what the other Kindle's Receive screen lists
	got := mustJSON(rk.Drop.State().Items)
	for _, want := range []string{`"kind":"note"`, `"kind":"deck"`, `"kind":"recipe"`, `"kind":"book"`} {
		if !strings.Contains(got, want) {
			t.Errorf("Receive lists no %s: %s", want, got)
		}
	}
	// the Kids profile can't beam
	_ = k.Settings.Merge(map[string]any{"kids": map[string]any{"on": true}})
	if c, _ := beam(js(map[string]string{"address": addr, "pin": pin, "kind": "note", "id": "n1"})); c != 403 {
		t.Errorf("kids: %d", c)
	}
}
