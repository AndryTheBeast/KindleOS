package bookread

import (
	"regexp"
	"strconv"
	"strings"
	"unicode"
	"unicode/utf8"

	"golang.org/x/net/html"
	"golang.org/x/net/html/atom"
	"golang.org/x/text/unicode/norm"
)

// Formulas as text. The Kindle's old WebKit doesn't draw MathML, and
// Wikipedia sends nothing else since the end of 2026: "for any real number x,
// one has" was followed by nothing (found 24 Dec 2026). A formula becomes a
// line that reads as it is said: e^(ix) = cos x + i sin x,
// x = (−b ± √(b² − 4ac))/(2a), ∑ (i = 1 to N) x_i.

type mathKind int

const (
	mathPlain mathKind = iota
	mathWord           // sin, lim, ∑: a space on both sides, but before its bracket
	mathFrac           // a/b: a space beside a factor
	mathMinus          // a sign: what follows stands against it
	mathTail           // x^k, x_i: a space before the next letter, which isn't part of it
)

const (
	mathBinary = "=≠<>≤≥≪≫≈≡∼~≃≅≜≝≔∝→←↔⇒⇐⇔⟹⟸⟺↦⟶∈∉∋⊂⊆⊃⊇∪∩∧∨+±∓−×÷·∗∘⊕⊗∖⊥∥∣"
	mathSign   = "+−±∓"
	mathBig    = "∑∏∫∬∭∮⋃⋂∐⨁⨂"
	mathAfter  = " ([{⟨⌊⌈|‖,;=<>≤≥+−±×·/→∈^_" // what a sign follows, or nothing
)

// the signs that every font has, for those that few have
var mathSame = strings.NewReplacer("\u2061", "", "\u2062", "", "\u2063", "", "\u2064", "", "\u200b", "", "\u2060", "",
	"⋅", "·", "∙", "·", "⋯", "…", "⋮", "…", "⋱", "…", "-", "−", "∕", "/", "⁄", "/", "ϕ", "φ", "ϵ", "ε", "⩽", "≤", "⩾", "≥", "\u00a0", " ")

var mathMarks = map[string]string{"¯": "\u0304", "‾": "\u0304", "―": "\u0304", "̅": "\u0304", "^": "\u0302", "ˆ": "\u0302", "~": "\u0303", "˜": "\u0303", "∼": "\u0303",
	"˙": "\u0307", "¨": "\u0308", "→": "", "⃗": "", "⟶": "", "⏞": "", "⏟": "", "_": "", "ˇ": "\u030c", "˘": "\u0306", "̂": "\u0302", "̃": "\u0303", "̇": "\u0307", "̈": "\u0308"}

var (
	mathSpaceRe = regexp.MustCompile(`\s+`)
	mathCommaRe = regexp.MustCompile(` ([,.;)\]}⟩])`)
	mathOpenRe  = regexp.MustCompile(`([(\[{⟨]) `)
	// one thing, that needs no brackets: 2, x, 12.5, x₁, σ_x², ∞, dx
	mathOneRe = regexp.MustCompile(`^(?:[\d.,]+|[d∂]?\p{L}\p{M}*[′″]?(?:_\p{L}+|[₀-₉]+)?[⁰¹²³⁴-⁹⁻ⁿ]*|∞)$`)
)

func mathTag(n *html.Node) string {
	if n.Type != html.ElementNode {
		return ""
	}
	return strings.ToLower(n.Data[strings.LastIndexByte(n.Data, ':')+1:])
}

// mathKids are the elements under n, with the boxes that only group opened.
func mathKids(n *html.Node, open bool) []*html.Node {
	var out []*html.Node
	for c := n.FirstChild; c != nil; c = c.NextSibling {
		switch t := mathTag(c); {
		case t == "" || t == "annotation" || t == "annotation-xml" || t == "mphantom":
		case open && (t == "mrow" || t == "mstyle" || t == "mpadded" || t == "menclose" || t == "semantics" || t == "merror" || t == "maction"):
			out = append(out, mathKids(c, true)...)
		default:
			out = append(out, c)
		}
	}
	return out
}

func mathText(n *html.Node) string {
	s := mathSame.Replace(TextOf(n))
	return strings.Map(func(r rune) rune {
		if r >= 0x1d400 && r <= 0x1d7ff { // 𝐅, 𝑥: letters of their own that few fonts have
			d, _ := utf8.DecodeRuneInString(norm.NFKC.String(string(r)))
			return d
		}
		return r
	}, s)
}

func mathWords(s string) bool {
	return utf8.RuneCountInString(s) > 1 && !strings.ContainsFunc(s, func(r rune) bool { return !unicode.IsLetter(r) })
}

func mathTidy(s string) string {
	s = mathSpaceRe.ReplaceAllString(s, " ")
	s = mathOpenRe.ReplaceAllString(mathCommaRe.ReplaceAllString(s, "$1"), "$1")
	return strings.TrimSpace(s)
}

// wrapped puts brackets around what isn't one thing.
func mathWrap(s string) string {
	in := strings.TrimLeft(s, "√⁰¹²³⁴⁵⁶⁷⁸⁹ⁿ") // a root is one thing as well
	if mathOneRe.MatchString(in) || mathBracketed(in) {
		return s
	}
	return "(" + s + ")"
}

func mathBracketed(s string) bool {
	if !strings.HasPrefix(s, "(") || !strings.HasSuffix(s, ")") {
		return false
	}
	deep := 0
	for i, r := range s {
		if r == '(' {
			deep++
		} else if r == ')' {
			if deep--; deep == 0 && i < len(s)-1 {
				return false
			}
		}
	}
	return deep == 0
}

func mathRow(ns []*html.Node) string {
	out, was := "", mathPlain
	for _, c := range ns {
		if mathTag(c) == "mo" || mathTag(c) == "mover" && strings.ContainsAny(mathOver(c), mathBinary) {
			op := mathText(c)
			if mathTag(c) == "mover" {
				op = mathOver(c)
			}
			last, _ := utf8.DecodeLastRuneInString(strings.TrimRight(out, " "))
			switch {
			case op == "":
				continue
			case op == "," || op == ";":
				out = strings.TrimRight(out, " ") + op + " "
				was = mathPlain
				continue
			case strings.Contains(mathSign, op) && (out == "" || strings.ContainsRune(mathAfter, last)):
				out += op // a sign, not a sum
				was = mathMinus
				continue
			case strings.Contains(mathBinary, op):
				if op == "∣" {
					op = "|"
				}
				out = strings.TrimRight(out, " ") + " " + op + " "
				was = mathPlain
				continue
			}
		}
		s, kind := mathOne(c)
		if s == "" {
			continue
		}
		// a space beside a word or a fraction, unless a bracket or a sign stands there
		if was == mathTail {
			if r, _ := utf8.DecodeRuneInString(s); unicode.IsLetter(r) || unicode.IsDigit(r) {
				out += " "
			}
			was = mathPlain
		}
		if out != "" && was != mathMinus && (was != mathPlain || kind != mathPlain) {
			a, _ := utf8.DecodeLastRuneInString(out)
			b, _ := utf8.DecodeRuneInString(s)
			if !strings.ContainsRune(" ([{⟨|/", a) && !strings.ContainsRune(" )]}⟩|,;.!/", b) && (b != '(' || was == mathFrac || kind != mathPlain) {
				out += " "
			}
		}
		out += s
		was = kind
	}
	return mathTidy(out)
}

// mathOver is the sign under a word: "=" with "def" on it.
func mathOver(n *html.Node) string {
	if k := mathKids(n, false); len(k) > 0 {
		if b := mathKids(k[0], true); len(b) == 0 && mathTag(k[0]) == "mo" || len(b) == 1 && mathTag(b[0]) == "mo" {
			return mathText(k[0])
		}
	}
	return ""
}

func mathPart(k []*html.Node, i int) string {
	if i >= len(k) {
		return ""
	}
	return mathRow(mathSelf(k[i]))
}

// mathSelf is an argument as a row: its own parts where it only groups them.
func mathSelf(n *html.Node) []*html.Node {
	switch mathTag(n) {
	case "mrow", "mstyle", "mpadded", "menclose", "semantics", "merror", "maction":
		return mathKids(n, true)
	case "mphantom", "none":
		return nil
	}
	return []*html.Node{n}
}

func mathOne(n *html.Node) (string, mathKind) {
	k := mathKids(n, false)
	switch t := mathTag(n); t {
	case "mi", "mn", "mo", "mtext", "ms":
		s := mathText(n)
		if t == "mtext" && n.FirstChild != nil && n.FirstChild.Type == html.TextNode {
			s = mathSpaceRe.ReplaceAllString(mathSame.Replace(n.FirstChild.Data), " ") // with the spaces it begins and ends in
		}
		if t != "mtext" && (mathWords(s) || strings.Contains(mathBig, s) && s != "") {
			return s, mathWord
		}
		return s, mathPlain
	case "mspace":
		if w, err := strconv.ParseFloat(strings.TrimRight(Attr(n, "width"), "emx "), 64); err == nil && w <= 0 {
			return "", mathPlain
		}
		return " ", mathPlain
	case "msup", "msub", "msubsup", "munder", "munderover", "mover":
		return mathScripts(t, k)
	case "mfrac":
		a, b := mathPart(k, 0), mathPart(k, 1)
		if strings.HasPrefix(Attr(n, "linethickness"), "0") {
			return a + " over " + b, mathFrac
		}
		if strings.Contains(a, " ") {
			a = mathWrap(a)
		}
		return a + "/" + mathWrap(b), mathFrac
	case "msqrt":
		return "√" + mathWrap(mathRow(mathKids(n, true))), mathPlain
	case "mroot":
		return mathUp(mathPart(k, 1)) + "√" + mathWrap(mathPart(k, 0)), mathPlain
	case "mfenced":
		open, end := "(", ")"
		for _, a := range n.Attr {
			if a.Key == "open" {
				open = a.Val
			} else if a.Key == "close" {
				end = a.Val
			}
		}
		var in []string
		for i := range k {
			in = append(in, mathPart(k, i))
		}
		return open + strings.Join(in, ", ") + end, mathPlain
	case "mtable":
		return strings.Join(mathTable(n, ", "), "; "), mathPlain
	case "mmultiscripts":
		before, after, pre := "", "", false
		for i := 1; i < len(k); i++ {
			if mathTag(k[i]) == "mprescripts" {
				pre = true
				continue
			}
			s := mathDown(mathPart(k, i)) + mathUp(mathPart(k, i+1))
			if i++; pre {
				before += s
			} else {
				after += s
			}
		}
		return before + mathPart(k, 0) + after, mathPlain
	}
	return mathRow(mathKids(n, true)), mathPlain
}

func mathUp(s string) string {
	switch {
	case s == "" || strings.Trim(s, "′″‴*†") == "":
		return s
	case s == "∘" || s == "°":
		return "°"
	}
	s = strings.ReplaceAll(s, " ", "")
	if t, ok := shifted(s, raisedFrom, raisedTo); ok {
		return t
	}
	if utf8.RuneCountInString(s) == 1 || mathBracketed(s) {
		return "^" + s
	}
	return "^(" + s + ")"
}

func mathDown(s string) string {
	s = strings.ReplaceAll(s, " ", "")
	if t, ok := shifted(s, raisedFrom, loweredTo); ok || s == "" {
		return t
	}
	if strings.ContainsFunc(s, func(r rune) bool { return !unicode.IsLetter(r) && !unicode.IsDigit(r) && !unicode.IsMark(r) }) && !mathBracketed(s) {
		return "_(" + s + ")"
	}
	return "_" + s
}

func mathScripts(tag string, k []*html.Node) (string, mathKind) {
	base, kind := mathPart(k, 0), mathPlain
	if mathWords(base) || base != "" && strings.Contains(mathBig, base) {
		kind = mathWord
	}
	under, over := mathPart(k, 1), mathPart(k, 2)
	if tag == "msup" || tag == "mover" {
		under, over = "", under
	}
	sum := base != "" && strings.Contains(mathBig, base)
	switch {
	case sum && under != "" && over != "":
		return base + " (" + under + " to " + over + ")", mathFrac // what follows it stands apart, a bracket too
	case sum && under != "", tag == "munder" && kind == mathWord:
		return base + " (" + under + ")", mathFrac
	case tag == "mover" || tag == "munder" || tag == "munderover":
		mark, ok := mathMarks[over]
		if letters := utf8.RuneCountInString(norm.NFC.String(base)); ok && mark != "" && letters < 5 && mathOneRe.MatchString(base) {
			r, size := utf8.DecodeRuneInString(base)
			return norm.NFC.String(string(r)+mark) + base[size:], kind
		} else if ok && mark == "\u0304" {
			return "mean(" + base + ")", kind
		}
		return base, kind
	}
	if strings.ContainsAny(base, " /") {
		base = mathWrap(base)
	}
	up := mathUp(over)
	if s := mathDown(under) + up; kind == mathPlain && (strings.HasPrefix(up, "^") || up == "" && strings.HasPrefix(s, "_")) {
		kind = mathTail
	}
	return base + mathDown(under) + up, kind
}

func mathTable(n *html.Node, sep string) []string {
	var out []string
	for _, r := range mathKids(n, false) {
		tag := mathTag(r)
		if tag != "mtr" && tag != "mlabeledtr" {
			continue
		}
		var cells []string
		var all []*html.Node
		for i, c := range mathKids(r, false) {
			if tag == "mlabeledtr" && i == 0 {
				continue
			}
			all = append(all, mathKids(c, true)...)
			if s := mathRow(mathKids(c, true)); s != "" {
				cells = append(cells, s)
			}
		}
		s := strings.Join(cells, sep)
		if sep == "" { // the two sides of an equation: one row
			s = mathRow(all)
		}
		if s != "" {
			out = append(out, s)
		}
	}
	return out
}

// mathLines is a formula as text: a line, or several where it has rows of its own.
func mathLines(m *html.Node) []string {
	ns := mathKids(m, true)
	table, rest := (*html.Node)(nil), ""
	for _, n := range ns {
		if s, _ := mathOne(n); mathTag(n) == "mtable" && table == nil {
			table = n
		} else {
			rest += strings.TrimSpace(s)
		}
	}
	if table != nil && strings.Trim(rest, ",.;") == "" {
		if l := mathTable(table, ""); len(l) > 0 {
			l[len(l)-1] += rest
			return l
		}
	}
	if s := mathRow(ns); s != "" {
		return []string{s}
	}
	return nil
}

var texDisplayRe = regexp.MustCompile(`^\{\\(?:displaystyle|textstyle)\s*(.*)\}$`)

// PlainMath puts every formula under n into words. A formula shown on its own
// is handed to block, which says what stands in the page for it.
func PlainMath(n *html.Node, block func(lines []string) []*html.Node) {
	for c := n.FirstChild; c != nil; {
		next := c.NextSibling
		if c.Type != html.ElementNode {
			c = next
			continue
		}
		m, wrap := c, mathTag(c) != "math"
		if wrap {
			if !strings.Contains(Attr(c, "class"), "mwe-math-element") {
				PlainMath(c, block)
				c = next
				continue
			}
			// how Wikipedia sent it until 2026: MathML that is hidden, and a picture
			m = nil
			var look func(*html.Node)
			look = func(x *html.Node) {
				for k := x.FirstChild; k != nil && m == nil; k = k.NextSibling {
					if mathTag(k) == "math" {
						m = k
					} else {
						look(k)
					}
				}
			}
			look(c)
		}
		var lines []string
		if m != nil {
			lines = mathLines(m)
		}
		if len(lines) == 0 {
			tex := Attr(c, "alttext")
			if m != nil && tex == "" {
				tex = Attr(m, "alttext")
			}
			if i := Find(c, atom.Img); tex == "" && len(i) > 0 {
				tex = Attr(i[0], "alt")
			}
			if x := texDisplayRe.FindStringSubmatch(strings.TrimSpace(tex)); x != nil {
				tex = x[1]
			}
			if tex = strings.TrimSpace(tex); tex != "" {
				lines = []string{tex}
			}
		}
		own := Attr(c, "display") == "block" || m != nil && Attr(m, "display") == "block"
		var in []*html.Node
		if own && len(lines) > 0 {
			// the comma or full stop after it stays with it
			if next != nil && next.Type == html.TextNode {
				if a := strings.TrimLeft(next.Data, " \t\r\n"); a != "" && strings.ContainsRune(",.;", rune(a[0])) && (len(a) == 1 || strings.ContainsRune(" \t\r\n", rune(a[1]))) {
					last := len(lines) - 1
					lines[last] = strings.TrimRight(lines[last], ",.; ") + a[:1]
					next.Data = a[1:]
				}
			}
			in = block(lines)
		} else if len(lines) > 0 {
			s := strings.Join(lines, "; ")
			if utf8.RuneCountInString(s) <= 16 { // "c = 0" isn't broken over two lines
				s = strings.ReplaceAll(s, " ", "\u00a0")
			}
			in = []*html.Node{{Type: html.TextNode, Data: s}}
		}
		for _, x := range in {
			n.InsertBefore(x, c)
		}
		n.RemoveChild(c)
		c = next
	}
}

// mathBreaks: a formula shown on its own, between line breaks
func mathBreaks(lines []string) []*html.Node {
	br := func() *html.Node { return &html.Node{Type: html.ElementNode, DataAtom: atom.Br, Data: "br"} }
	out := []*html.Node{br()}
	for _, l := range lines {
		out = append(out, &html.Node{Type: html.TextNode, Data: l}, br())
	}
	return out
}

// mathSpaces: in text that has no lines of its own
func mathSpaces(lines []string) []*html.Node {
	return []*html.Node{{Type: html.TextNode, Data: " " + strings.Join(lines, "; ") + " "}}
}
