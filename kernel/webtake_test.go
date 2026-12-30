package main

import (
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"os"
	"strings"
	"sync"
	"testing"
	"time"
	"unicode/utf8"

	"github.com/AndryTheBeast/KindleOS/kernel/bookread"
)

// TestWebQuotes answers questions with their pages' own words, as the Kindle does without the
// computer. By hand:   WEB_QUOTES=FILE.json go test -v -run TestWebQuotes .   (what askweb.js wrote)
func TestWebQuotes(t *testing.T) {
	file := os.Getenv("WEB_QUOTES")
	if file == "" {
		t.Skip("by hand: WEB_QUOTES")
	}
	var list []struct {
		Q   string
		Web *struct {
			Q     string
			Pages []struct{ Title, URL, Site string }
		}
	}
	b, err := os.ReadFile(file)
	if err == nil {
		err = json.Unmarshal(b, &list)
	}
	if err != nil {
		t.Fatal(err)
	}
	for i, x := range list {
		if x.Web == nil {
			continue
		}
		w := &aiWebDone{Q: x.Web.Q}
		got := make([]*aiPage, len(x.Web.Pages))
		var wg sync.WaitGroup
		for n, p := range x.Web.Pages {
			wg.Add(1)
			go func() {
				defer wg.Done()
				if l := webTakeRead(p.URL); len(l) > 5 {
					got[n] = &aiPage{Title: p.Title, Site: p.Site, URL: p.URL, lines: l}
				}
			}()
		}
		wg.Wait()
		for _, p := range got {
			if p != nil {
				w.Pages = append(w.Pages, p)
			}
		}
		webPick(x.Q+" "+w.Q, w.Pages)
		left := w.Pages[:0]
		for _, p := range w.Pages {
			if len(p.take) > 0 {
				p.N = len(left) + 1
				left = append(left, p)
			}
		}
		w.Pages = left
		fmt.Printf("%d. %s\n%s\n\n", i+1, x.Q, webQuoted(x.Q, w, time.Now()))
	}
}

func webTakeRead(a string) []string {
	req, err := http.NewRequest("GET", a, nil)
	if err != nil {
		return nil
	}
	req.Header.Set("User-Agent", "Mozilla/5.0 (KindleOS "+Version+"; reader)")
	req.Header.Set("Accept", webAccept)
	req.Header.Set("Accept-Language", "en,pt;q=0.8,*;q=0.5")
	r, err := (&http.Client{Timeout: 15 * time.Second}).Do(req)
	if err != nil {
		return nil
	}
	defer r.Body.Close()
	if r.StatusCode != 200 {
		return nil
	}
	b, _ := io.ReadAll(io.LimitReader(r.Body, aiWebBody))
	_, l := bookread.PageFacts(b, r.Header.Get("Content-Type"), r.Request.URL)
	return l
}

// TestWebTake shows what Local AI takes from a real page for a question. Only by hand, never in a
// run of all tests:   WEB_TAKE="question|https://…|https://…" go test -v -run TestWebTake .
func TestWebTake(t *testing.T) {
	ask := os.Getenv("WEB_TAKE")
	if ask == "" {
		t.Skip("by hand: WEB_TAKE")
	}
	parts := strings.Split(ask, "|")
	var pages []*aiPage
	c := &http.Client{Timeout: 20 * time.Second}
	for i, a := range parts[1:] {
		req, _ := http.NewRequest("GET", a, nil)
		req.Header.Set("User-Agent", "Mozilla/5.0 (KindleOS "+Version+"; reader)")
		req.Header.Set("Accept", webAccept)
		req.Header.Set("Accept-Language", "en,pt;q=0.8,*;q=0.5")
		r, err := c.Do(req)
		if err != nil {
			t.Log(a, err)
			continue
		}
		b, _ := io.ReadAll(io.LimitReader(r.Body, aiWebBody))
		r.Body.Close()
		u, _ := url.Parse(a)
		p := &aiPage{N: i + 1, URL: a, Site: u.Hostname()}
		p.Title, p.lines = bookread.PageFacts(b, r.Header.Get("Content-Type"), u)
		n := 0
		for _, l := range p.lines {
			n += utf8.RuneCountInString(l)
		}
		t.Logf("%s: %d, %d bytes, %d lines, %d letters, ld+json %d", a, r.StatusCode, len(b), len(p.lines), n, strings.Count(string(b), "application/ld+json"))
		if os.Getenv("WEB_ALL") != "" {
			for _, l := range p.lines {
				t.Log("   . " + cut(l, 200))
			}
		}
		pages = append(pages, p)
	}
	webPick(parts[0], pages)
	for _, p := range pages {
		t.Log("--- " + p.Site)
		for _, l := range p.take {
			t.Log("   " + cut(l, 260))
		}
	}
}
