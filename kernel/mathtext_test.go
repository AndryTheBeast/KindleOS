package main

import (
	"net/url"
	"strings"
	"testing"

	"golang.org/x/net/html"
)

// Formulas read as text, each as Wikipedia writes it.
func TestMathText(t *testing.T) {
	frac := func(a, b string) string { return "<mfrac><mrow>" + a + "</mrow><mrow>" + b + "</mrow></mfrac>" }
	sup := func(a, b string) string { return "<msup><mi>" + a + "</mi><mrow>" + b + "</mrow></msup>" }
	disc := "<msqrt><mrow>" + sup("b", "<mn>2</mn>") + "<mo>−</mo><mn>4</mn><mi>a</mi><mi>c</mi></mrow></msqrt>"
	for _, x := range [][2]string{
		{"<mi>E</mi><mo>=</mo><mi>m</mi>" + sup("c", "<mn>2</mn>"), "E = mc²"},
		{"<mi>x</mi><mo>=</mo>" + frac("<mo>−</mo><mi>b</mi><mo>±</mo>"+disc, "<mn>2</mn><mi>a</mi>"), "x = (−b ± √(b² − 4ac))/(2a)"},
		{frac(disc, "<mn>2</mn><mi>a</mi>") + "<mo>,</mo>", "√(b² − 4ac)/(2a),"},
		{"<mi>x</mi><mo>=</mo><mo>−</mo>" + frac("<mi>b</mi>", "<mn>2</mn><mi>a</mi>"), "x = −b/(2a)"},
		{sup("e", "<mi>i</mi><mi>x</mi>") + "<mo>=</mo><mi>cos</mi><mo>\u2061</mo><mi>x</mi><mo>+</mo><mi>i</mi><mi>sin</mi><mo>\u2061</mo><mi>x</mi>", "e^(ix) = cos x + i sin x"},
		{"<mi>sin</mi><mo>\u2061</mo><mo>(</mo><mi>x</mi><mo>)</mo>", "sin(x)"},
		{"<munderover><mo>∑</mo><mrow><mi>i</mi><mo>=</mo><mn>1</mn></mrow><mi>N</mi></munderover><msub><mi>x</mi><mi>i</mi></msub>", "∑ (i = 1 to N) x_i"},
		{"<msubsup><mo>∫</mo><mn>0</mn><mi>∞</mi></msubsup><mi>f</mi><mo>(</mo><mi>x</mi><mo>)</mo><mspace width=\"0.167em\"></mspace><mi>d</mi><mi>x</mi>", "∫ (0 to ∞) f(x) dx"},
		{"<munder><mo>lim</mo><mrow><mi>x</mi><mo>→</mo><mn>0</mn></mrow></munder><mi>f</mi>", "lim (x → 0) f"},
		{"<mover><mi>x</mi><mo>¯</mo></mover><mo>=</mo><mover><mi>𝐅</mi><mo>→</mo></mover>", "x̄ = F"},
		{"<mi>f</mi><mover><mo>=</mo><mtext>def</mtext></mover><mi>g</mi>", "f = g"},
		{"<mroot><mi>x</mi><mn>3</mn></mroot><mo>⋅</mo><msqrt><mi>y</mi></msqrt>", "³√x · √y"},
		{"<mo>(</mo><mfrac linethickness=\"0\"><mi>n</mi><mi>k</mi></mfrac><mo>)</mo>", "(n over k)"},
		{"<mo>(</mo><mtable><mtr><mtd><mn>1</mn></mtd><mtd><mn>0</mn></mtd></mtr><mtr><mtd><mn>0</mn></mtd><mtd><mo>−</mo><mn>1</mn></mtd></mtr></mtable><mo>)</mo>", "(1, 0; 0, −1)"},
		{"<mtable><mtr><mtd><mi>a</mi></mtd><mtd><mo>=</mo><mi>b</mi></mtd></mtr><mtr><mtd></mtd><mtd><mo>=</mo><mo>−</mo><mi>c</mi></mtd></mtr></mtable><mo>.</mo>", "a = b|= −c."},
		{"<msup><mrow></mrow><mn>14</mn></msup><mi mathvariant=\"normal\">C</mi>", "¹⁴C"},
		{"<msup><mi>f</mi><mo>′</mo></msup><mo>(</mo><mi>a</mi><mo>)</mo><mo>≤</mo><mn>90</mn><msup><mrow></mrow><mo>∘</mo></msup>", "f′(a) ≤ 90°"},
		{"<mmultiscripts><mi>C</mi><none></none><none></none><mprescripts></mprescripts><mn>6</mn><mn>14</mn></mmultiscripts>", "₆¹⁴C"},
		{"<mfenced open=\"[\" close=\"]\"><mi>a</mi><mi>b</mi></mfenced>", "[a, b]"},
		{"<msub><mi>v</mi><mrow><mi>m</mi><mi>a</mi><mi>x</mi></mrow></msub><mo>+</mo><msub><mi>a</mi><mrow><mi>n</mi><mo>+</mo><mn>1</mn></mrow></msub>", "v_max + a_(n+1)"},
		{"<mi>x</mi><mtext>&#xa0;where&#xa0;</mtext><mi>y</mi><mphantom><mi>z</mi></mphantom>", "x where y"},
		{"<semantics><mrow><mi>a</mi></mrow><annotation encoding=\"application/x-tex\">\\alpha</annotation></semantics>", "a"},
		{sup("x", "<mi>k</mi>") + "<msub><mi>y</mi><mi>i</mi></msub><mi>z</mi><mo>(</mo><mn>2</mn><mo>)</mo>", "x^k y_i z(2)"},
		{"", ""},
	} {
		doc, err := html.Parse(strings.NewReader("<p><math>" + x[0] + "</math></p>"))
		if err != nil {
			t.Fatal(err)
		}
		var m *html.Node
		var look func(*html.Node)
		look = func(n *html.Node) {
			if n.Data == "math" {
				m = n
			}
			for c := n.FirstChild; c != nil; c = c.NextSibling {
				look(c)
			}
		}
		look(doc)
		if got := strings.Join(mathLines(m), "|"); got != x[1] {
			t.Errorf("%s\n is %q, not %q", x[0], got, x[1])
		}
	}
}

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
	a, err := ExtractArticle(strings.NewReader("<html><body><article><h1>Shades</h1>"+src+strings.Repeat("<p>And a long paragraph after it, so that this is the article of the page.</p>", 8)+"</article></body></html>"), "text/html; charset=utf-8", at)
	if err != nil {
		t.Fatal(err)
	}
	if kept := strings.ReplaceAll(strings.Join(a.Blocks, "|"), "\u00a0", " "); !strings.Contains(kept, "The shade is s = kq.") && !strings.Contains(kept, "The shade is s = kq .") || strings.Contains(kept, "displaystyle") {
		t.Errorf("an article: %s", kept)
	}
	u, _ := url.Parse("https://example.org/a")
	page := strings.Join(webRead(&webAnswer{url: u, ct: "text/html; charset=utf-8", body: []byte("<html><body><h1>Shades</h1>" + src + "</body></html>")}, false).parts, "")
	page = strings.ReplaceAll(page, "\u00a0", " ")
	if !strings.Contains(page, "The shade is <br>s = kq.<br>") || strings.Count(page, "s = kq") != 3 || strings.Contains(page, "<math") {
		t.Errorf("the Browser: %s", page)
	}
}
