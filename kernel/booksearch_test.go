package main

import (
	"strings"
	"testing"
	"unicode/utf16"

	"golang.org/x/net/html"
	"golang.org/x/net/html/atom"
)

// the part's text as the shell has it: every text node, one after the other
func shellText(h string) []uint16 {
	l, _ := html.ParseFragment(strings.NewReader(h), &html.Node{Type: html.ElementNode, Data: "div", DataAtom: atom.Div})
	var b strings.Builder
	var walk func(n *html.Node)
	walk = func(n *html.Node) {
		if n.Type == html.TextNode {
			b.WriteString(n.Data)
		}
		for k := n.FirstChild; k != nil; k = k.NextSibling {
			walk(k)
		}
	}
	for _, n := range l {
		walk(n)
	}
	return utf16.Encode([]rune(b.String()))
}

func TestBookSearchPlaces(t *testing.T) {
	h := "<h2>The Café</h2><p>One 😀 cafe, “two” cafés\nand a  <i>ca</i>f\u00adé. It\u2019s late</p><p>cafe</p><ul><li>no café<ul><li>CAFÉ</li></ul></li></ul>"
	text := shellText(h)
	for q, want := range map[string][]string{
		"cafe":     {"Café", "cafe", "café", "caf\u00adé", "cafe", "café", "CAFÉ"},
		"café":     {"Café", "cafe", "café", "caf\u00adé", "cafe", "café", "CAFÉ"},
		"\"two\"":  {"“two”"},
		"and a ca": {"and a  ca"},
		"it's":     {"It\u2019s"},
		"late":     {"late"},
		"latecafe": nil, // two paragraphs, no word
		"zebra":    nil,
	} {
		w := &bookLetters{}
		w.add(q)
		var got []string
		for _, x := range bookPartText(h).find(w.fold, 3) {
			if x.Part != 3 || x.At+x.Len > len(text) {
				t.Fatalf("%q: %+v", q, x)
			}
			got = append(got, string(utf16.Decode(text[x.At:x.At+x.Len])))
		}
		if strings.Join(got, "|") != strings.Join(want, "|") {
			t.Errorf("%q: %q, want %q", q, got, want)
		}
	}
	w := &bookLetters{}
	w.add("needle")
	long := "<p>" + strings.Repeat("some words here ", 20) + "a needle in it " + strings.Repeat("and more after ", 20) + "</p>"
	x := bookPartText(long).find(w.fold, 0)
	if len(x) != 1 || !strings.HasPrefix(x[0].Before, "…") || !strings.HasSuffix(x[0].Before, " a ") || !strings.HasSuffix(x[0].After, "…") || len([]rune(x[0].Before)) > 50 {
		t.Errorf("around it: %+v", x)
	}
}
