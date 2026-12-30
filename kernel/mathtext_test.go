package main

import (
	"net/url"
	"strings"
	"testing"

	"github.com/AndryTheBeast/KindleOS/kernel/bookread"
)

// Everywhere a page is read, a formula is there: in its sentence, or on a
// line of its own. Wikipedia's way until 2026 (a picture, and MathML that is
// hidden) as well, and a picture alone with its TeX.
func TestMathInPages(t *testing.T) {
	const m = `<mrow><mi>s</mi><mo>=</mo><mi>k</mi><mi>q</mi></mrow>`
	src := `<p>The shade is <math class="mwe-math-element" display="block">` + m + `</math>. It <a href="/wiki/Is">is <style>.x{}</style><math>` + m + `</math></a>
<span class="mwe-math-element"><span class="mwe-math-mathml-a11y" style="display:none"><math alttext="{\displaystyle old}">` + m + `</math></span><img alt="{\displaystyle old}" src="m.svg"></span>
or <span class="mwe-math-element"><img alt="{\displaystyle t+1}" src="m.svg"></span>, 10<sup><math><mn>4</mn></math></sup> times.</p>`
	blocks, _, err := ExtractWiki(src + `<ul><li>One <math display="block">` + m + `</math> more</li></ul>`)
	var got []string
	for _, b := range blocks {
		got = append(got, b.K+" "+strings.ReplaceAll(blockText(b), "\u00a0", " "))
	}
	if want := "p The shade is|f s = kq.|p It is s = kq s = kq or t+1, 10⁴ times.|li One|f s = kq|p more"; err != nil || strings.Join(got, "|") != want {
		t.Errorf("Wikipedia: %v\n%s\n%s", err, strings.Join(got, "|"), want)
	}
	// an article kept for later (Receive, News) has no lines of its own: a space instead
	at, _ := url.Parse("https://example.org/b")
	a, err := bookread.ExtractArticle(strings.NewReader("<html><body><article><h1>Shades</h1>"+src+strings.Repeat("<p>And a long paragraph after it, so that this is the article of the page.</p>", 8)+"</article></body></html>"), "text/html; charset=utf-8", at)
	if err != nil {
		t.Fatal(err)
	}
	if kept := strings.ReplaceAll(strings.Join(a.Blocks, "|"), "\u00a0", " "); !strings.Contains(kept, "The shade is s = kq.") && !strings.Contains(kept, "The shade is s = kq .") || strings.Contains(kept, "displaystyle") {
		t.Errorf("an article: %s", kept)
	}
	u, _ := url.Parse("https://example.org/a")
	page := strings.Join(bookread.WebRead(&bookread.WebAnswer{URL: u, Type: "text/html; charset=utf-8", Body: []byte("<html><body><h1>Shades</h1>" + src + "</body></html>")}, false).Pieces, "")
	page = strings.ReplaceAll(page, "\u00a0", " ")
	if !strings.Contains(page, "The shade is <br>s = kq.<br>") || strings.Count(page, "s = kq") != 3 || strings.Contains(page, "<math") {
		t.Errorf("the Browser: %s", page)
	}
}
