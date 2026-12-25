package main

import (
	"net/url"
	"strings"
	"testing"
)

func TestRaised(t *testing.T) {
	for _, x := range []struct {
		in       string
		variable bool
		want     string
	}{{"6", false, "⁶"}, {"−3", false, "⁻³"}, {"-3", false, "⁻³"}, {"2+", false, "²⁺"}, {"n", true, "ⁿ"}, {"n − 1", true, "ⁿ⁻¹"},
		{"th", false, "th"}, {"e", false, "e"}, {"k", true, "^k"}, {"2k", true, "^(2k)"}, {"3/2", false, "^(3/2)"}, {"[a]", false, "[a]"}, {"", false, ""}, {" 2 ", false, "²"}} {
		if got := raised(x.in, x.variable); got != x.want {
			t.Errorf("%q: %q, not %q", x.in, got, x.want)
		}
	}
}

// "10⁶" came out as "106" in Wikipedia, in the articles saved from the web
// and in the online dictionary, which said "19 century" too.
func TestRaisedInPages(t *testing.T) {
	const src = `about 3 × 10<sup>8</sup> m/s, 5 km<sup>2</sup>, the 19<sup>th</sup> century, <a href="/wiki/Ten">10<sup>−9</sup></a>, x<sup><i>k</i></sup>, CO<sub>2</sub>, 1011<sub>2</sub> and log<sub>2</sub> 8`
	const want = "about 3 × 10⁸ m/s, 5 km², the 19th century, 10⁻⁹, x^k, CO2, 1011₂ and log₂ 8"
	blocks, facts, err := ExtractWiki(`<table class="infobox"><tbody><tr><th class="infobox-label">Area</th><td class="infobox-data">113,729 km<sup>2</sup></td></tr></tbody></table><p>It is ` + src + `<sup class="reference"><a>[1]</a></sup>.</p>`)
	if err != nil || len(blocks) != 1 || blockText(blocks[0]) != "It is "+want+"." || len(facts) != 1 || facts[0][1] != "113,729 km²" {
		t.Errorf("Wikipedia: %v %q %v", blocks, facts, err)
	}
	if got, _ := wiktText(`<span>It is ` + src + `</span><sup class="reference">[1]</sup><sup>[2]</sup>`); got != "It is "+want {
		t.Errorf("the dictionary: %q", got)
	}
	u, _ := url.Parse("https://example.org/a")
	p := strings.Repeat("The harbour was quiet and the captain counted the steps to the bridge. ", 6)
	a, err := ExtractArticle(strings.NewReader("<html><head><title>T</title></head><body><article><h1>T</h1><p>"+p+"</p><p>It is "+src+", as every evening since the lamp was changed.</p><p>"+p+"</p></article></body></html>"), "text/html; charset=utf-8", u)
	if err != nil || !strings.Contains(a.Text(), want) {
		t.Errorf("an article: %v %+v", err, a)
	}
}
