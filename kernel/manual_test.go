package main

import (
	"encoding/json"
	"net/http/httptest"
	"os"
	"path/filepath"
	"testing"
)

func TestManualRoute(t *testing.T) {
	k := newTestKernel(t)
	get := func(q string) (int, string) {
		w := httptest.NewRecorder()
		k.manualRoute(w, httptest.NewRequest("GET", "/api/manual"+q, nil))
		return w.Code, w.Body.String()
	}
	if c, _ := get(""); c != 404 {
		t.Error("no manual, and no 404:", c)
	}
	d := filepath.Join(k.ui(), "manual")
	_ = os.MkdirAll(d, 0o755)
	_ = os.WriteFile(filepath.Join(d, "index.json"), []byte(`[{"page":"notes","title":"Notes","app":true}]`), 0o644)
	_ = os.WriteFile(filepath.Join(d, "notes.md"), []byte("Write **here**.\n"), 0o644)
	_ = os.WriteFile(filepath.Join(k.ui(), "secret.md"), []byte("no"), 0o644)
	var l []struct{ Page string }
	if c, b := get(""); c != 200 || json.Unmarshal([]byte(b), &l) != nil || len(l) != 1 || l[0].Page != "notes" {
		t.Error(c, b)
	}
	var p struct{ Page, Text string }
	if c, b := get("?page=notes"); c != 200 || json.Unmarshal([]byte(b), &p) != nil || p.Text != "Write **here**.\n" {
		t.Error(c, b)
	}
	for _, q := range []string{"?page=none", "?page=../secret", "?page=..%2Fsecret", "?page=notes.md", "?page=Notes", "?page=index", "?page=-", "?page=a%00"} {
		if c, b := get(q); c != 404 && c != 400 {
			t.Error(q, c, b)
		}
	}
}

// Every page the shell can ask for is there, and none is out of date in a way
// Go can see: the list and the files are the same.
func TestManualPagesAreThere(t *testing.T) {
	d := filepath.Join("..", "ui", "manual")
	b, err := os.ReadFile(filepath.Join(d, "index.json"))
	if err != nil {
		t.Fatal(err)
	}
	var l []struct{ Page, Title string }
	if err := json.Unmarshal(b, &l); err != nil || len(l) < 40 {
		t.Fatal(len(l), err)
	}
	for _, p := range l {
		if st, err := os.Stat(filepath.Join(d, p.Page+".md")); err != nil || st.Size() < 40 || !manualPage.MatchString(p.Page) || p.Title == "" {
			t.Errorf("%+v: %v", p, err)
		}
	}
	if es, _ := os.ReadDir(d); len(es) != len(l)+1 {
		t.Errorf("%d files for %d pages", len(es), len(l))
	}
}
