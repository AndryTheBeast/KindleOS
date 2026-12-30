package bookread

import (
	"strings"
	"unicode"

	"golang.org/x/net/html"
	"golang.org/x/net/html/atom"
)

// Raised and lowered figures in text from the web. A page writes a million as
// 10<sup>6</sup>; its plain text said "106", and an area "km2" (24 Dec 2026).
// raiseAll writes them as the characters there are for it, 10⁶ and km², and
// what has none with a ^: x^(2k). An ordinal ("19th") and the mark of a note
// ("[a]") stay as they are.

const (
	raisedFrom = "0123456789+-−–n()="
	raisedTo   = "⁰¹²³⁴⁵⁶⁷⁸⁹⁺⁻⁻⁻ⁿ⁽⁾⁼"
	loweredTo  = "₀₁₂₃₄₅₆₇₈₉"
)

// shifted is s in the characters of to, and whether each has one.
func shifted(s, from, to string) (string, bool) {
	f, t := []rune(from), []rune(to)
	var b strings.Builder
	for _, r := range s {
		at := -1
		for i := range t {
			if f[i] == r {
				at = i
			}
		}
		if at < 0 {
			return s, false
		}
		b.WriteRune(t[at])
	}
	return b.String(), s != ""
}

// raised is a <sup>'s text as it goes into a line; variable says that it is
// written in italics, as the letters of a formula are.
func raised(s string, variable bool) string {
	s = strings.TrimSpace(s)
	if s == "" || strings.HasPrefix(s, "[") {
		return s
	}
	if t, ok := shifted(strings.ReplaceAll(s, " ", ""), raisedFrom, raisedTo); ok {
		return t
	}
	if !variable && !strings.ContainsFunc(s, unicode.IsDigit) {
		return s
	}
	if len([]rune(s)) == 1 {
		return "^" + s
	}
	return "^(" + s + ")"
}

func IsNoteMark(n *html.Node) bool {
	c := Attr(n, "class")
	return strings.Contains(c, "reference") || strings.Contains(c, "citation") || strings.HasPrefix(TextOf(n), "[")
}

// RaiseAll does it to every <sup> and <sub> under n.
func RaiseAll(n *html.Node) {
	before := "" // the text just before a child
	for c := n.FirstChild; c != nil; c = c.NextSibling {
		if c.Type == html.TextNode {
			before = c.Data
			continue
		}
		if c.Type != html.ElementNode {
			continue
		}
		said, is := TextOf(c), ""
		switch {
		case c.DataAtom == atom.Sup && !IsNoteMark(c) && c.FirstChild != nil:
			is = raised(said, len(Find(c, atom.I))+len(Find(c, atom.Var)) > 0)
		case c.DataAtom == atom.Sub:
			// "CO2" says it as it is; "log₂8" and "1011₂" don't
			b := []rune(before)
			if len(b) > 0 && unicode.IsDigit(b[len(b)-1]) || strings.HasSuffix(before, "log") {
				is, _ = shifted(said, raisedFrom, loweredTo)
			}
		}
		if is == "" || is == said {
			RaiseAll(c)
			before = said
			continue
		}
		for c.FirstChild != nil {
			c.RemoveChild(c.FirstChild)
		}
		c.AppendChild(&html.Node{Type: html.TextNode, Data: is})
		before = is
	}
}
