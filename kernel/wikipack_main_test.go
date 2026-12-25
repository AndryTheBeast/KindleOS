package main

import (
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

// The whole of `kosd wikipack`, against a Wikipedia of the test's own: the
// list of vital articles, the same subjects in Greek (its answer in two
// parts), a list from a file, and every way to ask for it wrongly.
func TestWikiPackMain(t *testing.T) {
	_, _, s, _ := wikiRig(t)
	vital, asked := 600, []string{}
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		q := r.URL.Query()
		switch {
		case q.Get("action") == "parse" && q.Get("page") == wikiVitalPage:
			asked = append(asked, "vital")
			links := []map[string]any{{"ns": 4, "title": "Wikipedia:About", "exists": true}, {"ns": 0, "title": "A red link", "exists": false}}
			for i, name := range []string{"Lisbon", "E-Ink", "Electronic paper"} {
				if i < vital {
					links = append(links, map[string]any{"ns": 0, "title": name, "exists": true})
				}
			}
			for i := 3; i < vital; i++ {
				links = append(links, map[string]any{"ns": 0, "title": fmt.Sprintf("No such article %d", i), "exists": true})
			}
			_ = json.NewEncoder(w).Encode(map[string]any{"parse": map[string]any{"links": links}})
		case q.Get("prop") == "langlinks" && q.Get("lllang") != "":
			asked = append(asked, "langlinks "+q.Get("lllang")+" "+q.Get("llcontinue"))
			if !strings.HasPrefix(q.Get("titles"), "Lisbon|") {
				_, _ = w.Write([]byte(`{"query":{"pages":[{"title":"x"}]}}`))
			} else if q.Get("llcontinue") == "" {
				_, _ = w.Write([]byte(`{"query":{"pages":[{"langlinks":[{"title":"` + map[string]string{"it": "Inchiostro elettronico", "el": "Lisbon"}[q.Get("lllang")] + `"}]}]},"continue":{"llcontinue":"2|","continue":"||"}}`))
			} else {
				_, _ = w.Write([]byte(`{"query":{"pages":[{"langlinks":[{"title":"E-Ink"}]}]}}`))
			}
		default:
			s.ServeHTTP(w, r)
		}
	}))
	defer srv.Close()
	base, gap := wikiPackBase, wikiPackGap
	wikiPackBase, wikiPackGap = func(lang string) string { return srv.URL + "/wikipedia/" + lang }, 0
	defer func() { wikiPackBase, wikiPackGap = base, gap }()

	entry := func(dir, id string) map[string]any {
		t.Helper()
		raw, err := os.ReadFile(filepath.Join(dir, id+".store.json"))
		var e map[string]any
		if err != nil || json.Unmarshal(raw, &e) != nil {
			t.Fatalf("no Store entry for %s: %v", id, err)
		}
		if zips, _ := filepath.Glob(filepath.Join(dir, id+"-*.zip")); len(zips) != 1 {
			t.Fatalf("the packs of %s: %v", id, zips)
		} else if pk, err := openWikiPack(zips[0]); err != nil {
			t.Fatal(err)
		} else {
			pk.zr.Close()
		}
		return e
	}

	// the vital ones in English, at most two
	dir := filepath.Join(t.TempDir(), "new", "folder")
	if err := wikiPackMain([]string{"-out", dir, "-n", "2", "-download-base", "https://example.com/packs/"}); err != nil {
		t.Fatal(err)
	}
	e := entry(dir, "wikipack.en.vital")
	if e["name"] != "Wikipedia essentials: English" || e["articles"] != 2.0 || !strings.HasPrefix(fmt.Sprint(e["download"]), "https://example.com/packs/wikipack.en.vital-") {
		t.Fatalf("the entry: %v", e)
	}

	// the same subjects in another language: fifty at a time, and a second
	// part where there is one
	b := newWikiPackBuilder()
	b.logf = t.Logf
	titles, err := b.vitalTitles()
	if err != nil || len(titles) != 600 || titles[0] != "Lisbon" {
		t.Fatalf("the list: %d %v", len(titles), err)
	}
	asked = nil
	there, err := b.inLanguage(titles, "el")
	if err != nil || strings.Join(there, ",") != "E-Ink,Lisbon" || len(asked) != 13 || asked[1] != "langlinks el 2|" {
		t.Fatalf("in Greek: %v %v %d", there, err, len(asked))
	}
	dir = t.TempDir()
	if err := wikiPackMain([]string{"-lang", "it", "-out", dir, "-id", "wikipack.it.mine", "-name", "Mine"}); err != nil {
		t.Fatal(err)
	}
	if e = entry(dir, "wikipack.it.mine"); e["name"] != "Mine" {
		t.Fatalf("its own name: %v", e)
	}

	// a list from a file: empty lines and remarks don't count
	list := filepath.Join(dir, "list.txt")
	if err := os.WriteFile(list, []byte("# mine\n\nLisbon\r\n  E-Ink  \n"), 0o644); err != nil {
		t.Fatal(err)
	}
	if err := wikiPackMain([]string{"-titles", list, "-id", "wikipack.en.list", "-name", "List", "-out", dir}); err != nil {
		t.Fatal(err)
	}
	if e = entry(dir, "wikipack.en.list"); e["articles"] != 2.0 {
		t.Fatalf("from a file: %v", e)
	}

	// asked for wrongly: it says why, and writes nothing
	empty, file := t.TempDir(), filepath.Join(dir, "list.txt")
	vital = 20
	for want, args := range map[string][]string{
		"flag provided but not defined": {"-nonsense"},
		"":                              {"-lang", "no such language!"},
		"give the pack an -id":          {"-titles", list},
		"that id won’t do":              {"-titles", list, "-id", "../up", "-name", "x"},
		"no-such-file":                  {"-titles", filepath.Join(dir, "no-such-file")},
		"the list gave only 3 articles": {"-lang", "en"},
	} {
		if want == "the list gave only 3 articles" {
			vital = 3
		}
		if err := wikiPackMain(append(args, "-out", empty)); err == nil || !strings.Contains(err.Error(), want) {
			t.Errorf("%v: %v", args, err)
		}
	}
	if l, _ := os.ReadDir(empty); len(l) != 0 {
		t.Errorf("it wrote %v", l)
	}
	// a folder that can't be one
	if err := wikiPackMain([]string{"-titles", list, "-id", "a.b", "-name", "x", "-out", filepath.Join(file, "sub")}); err == nil {
		t.Error("a folder inside a file")
	}
	// Wikipedia away: no pack either
	srv.Close()
	if _, err := (&wikiPackBuilder{get: func(string, any) (int, error) { return 0, os.ErrDeadlineExceeded }, base: wikiPackBase, logf: t.Logf}).inLanguage([]string{"Lisbon"}, "el"); err == nil {
		t.Error("no connection, and no word of it")
	}
}

// The sample dictionaries of the page sweep are ones the Kindle can read.
func TestDictWriteSamples(t *testing.T) {
	dir := filepath.Join(t.TempDir(), "dictionaries")
	if err := dictPackMain([]string{"-type", "sample", "-out", dir}); err != nil {
		t.Fatal(err)
	}
	zips, _ := filepath.Glob(filepath.Join(dir, "*.zip"))
	raw, err := os.ReadFile(filepath.Join(dir, "dictionaries.json"))
	var l struct{ Packs []DictOffer }
	if len(zips) != 2 || err != nil || json.Unmarshal(raw, &l) != nil || len(l.Packs) != 4 {
		t.Fatalf("%v, %d on the list, %v", zips, len(l.Packs), err)
	}
	if err := dictWriteSamples(filepath.Join(zips[0], "sub")); err == nil {
		t.Error("a folder inside a file")
	}
}
