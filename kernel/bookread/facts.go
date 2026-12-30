package bookread

import (
	"bytes"
	"encoding/json"
	"math"
	"net/url"
	"regexp"
	"strconv"
	"strings"
	"unicode/utf8"

	"golang.org/x/net/html"
	"golang.org/x/net/html/atom"
	"golang.org/x/net/html/charset"
)

// A page's words for somebody who looks for one answer in it (aiweb.go): the
// reader's article leaves out what an answer often stands in, a table of
// results or the box of facts beside an encyclopedia's text, and wants a page
// to have an article at all. Here every paragraph, list item and row of a
// table is one line, in the page's order, and the page's furniture is gone.

const (
	factsMost = 1200 // lines of one page
	factsLong = 1600 // letters of one line
)

// PageFacts reads a page's title and its lines. A page without words gives none.
func PageFacts(body []byte, contentType string, page *url.URL) (title string, lines []string) {
	var doc *html.Node
	var err error
	if utf, e := charset.NewReader(bytes.NewReader(body), contentType); e == nil {
		doc, err = html.Parse(utf)
	} else {
		doc, err = html.Parse(bytes.NewReader(body))
	}
	if err != nil {
		return "", nil
	}
	PlainMath(doc, mathSpaces)
	site := meta(doc, "og:site_name", "application-name")
	if title = meta(doc, "og:title", "twitter:title"); title == "" {
		if t := Find(doc, atom.Title); len(t) > 0 {
			title = TextOf(t[0])
		}
	}
	title = Clip(cleanTitle(title, site), 160)
	recipe := pageRecipe(doc) // (before the page is read: what is junk to it, a script, holds this)
	seen := map[string]bool{}
	add := func(t string) {
		t = strings.TrimSpace(factsMark.ReplaceAllString(citeRe.ReplaceAllString(t, ""), ""))
		if n := utf8.RuneCountInString(t); n < 3 || len(lines) >= factsMost || seen[t] {
			return
		} else if n > factsLong {
			t = Clip(t, factsLong)
		}
		seen[t] = true // (a menu that stands twice, a card shown for two widths)
		lines = append(lines, t)
	}
	var walk func(n *html.Node, deep int)
	walk = func(n *html.Node, deep int) {
		if deep > 400 || factsJunk(n) {
			return
		}
		switch n.DataAtom {
		case atom.Table:
			if len(Find(n, atom.Table)) == 1 { // (one that holds others is a page's frame, not a table)
				for _, l := range tableLines(n) {
					add(l)
				}
				return
			}
		case atom.P, atom.Blockquote, atom.Pre, atom.H1, atom.H2, atom.H3, atom.H4, atom.H5, atom.H6, atom.Dt, atom.Dd, atom.Figcaption:
			if t := TextOf(n); !linkOnly(n, t) {
				add(t)
			}
			return
		case atom.Li:
			if len(Find(n, atom.Li)) == 1 {
				if t := TextOf(n); !linkOnly(n, t) {
					add(t)
				}
				return
			}
		case atom.Div, atom.Section, atom.Span, atom.Td:
			if !holdsBlocks(n) {
				if t := TextOf(n); !linkOnly(n, t) {
					add(t)
				}
				return
			}
		}
		// words that lie between the blocks belong together
		loose := ""
		for c := n.FirstChild; c != nil; c = c.NextSibling {
			if c.Type == html.TextNode || c.Type == html.ElementNode && inlineTags[c.DataAtom] && !holdsBlocks(c) {
				if !factsJunk(c) {
					loose += textOfAny(c)
				}
				continue
			}
			add(strings.TrimSpace(oneSpace(loose)))
			loose = ""
			walk(c, deep+1)
		}
		add(strings.TrimSpace(oneSpace(loose)))
	}
	for _, l := range recipe {
		add(l)
	}
	if b := Find(doc, atom.Body); len(b) > 0 {
		walk(b[0], 0)
	}
	return title, lines
}

// What stands in a sentence for the eye alone: how a name is spoken, in signs
// that few know ("(/ˈaɪfəl/ EYE-fəl)"), and the marks of footnotes.
var factsMark = regexp.MustCompile(`\s*\([^()]*(?:ⓘ|/[^/()\s]*[ˈˌəɪʊɔæʃʒθðŋɑɛ][^/()]*/|\[[^\[\]()]*[ˈˌəɪʊɔæʃʒθðŋɑɛ][^\[\]()]*\])[^()]*\)|\s*ⓘ|\s*\[(?:\d{1,3}(?:\.\d{1,3})+|[a-z]{1,2}|(?:note|nb|n) \d+|[a-z]+ needed|[a-z]+\?)\]`)

// FactsMakes and FactsStep begin the lines of a recipe, or of a page that says how something is done.
const (
	FactsMakes = "Ingredients: "
	FactsStep  = "Step "
	FactsWay   = "Way: " // (the steps that follow are one way of several, or one part)
)

// pageRecipe is the recipe that a page of cooking carries for machines
// (schema.org, in a script): what goes in, on one line, then step by step. The
// page itself tells a story first, and cuts its list into tick boxes. The same
// for the steps of "How to remove red wine", under the name of each way.
func pageRecipe(doc *html.Node) []string {
	var out []string
	var steps func(v any) []string
	steps = func(v any) []string {
		switch x := v.(type) {
		case string:
			var l []string
			for _, s := range strings.Split(x, "\n") {
				if s = bareText(s); s != "" {
					l = append(l, s)
				}
			}
			return l
		case []any:
			var l []string
			for _, e := range x {
				l = append(l, steps(e)...)
			}
			return l
		case map[string]any: // HowToStep has a text, HowToSection its own list
			if in, ok := x["itemListElement"]; ok {
				l := steps(in)
				if t, _ := x["name"].(string); x["@type"] == "HowToSection" && len(l) > 0 && bareText(t) != "" {
					l = append([]string{FactsWay + strings.TrimRight(bareText(t), ".: ")}, l...)
				}
				return l
			}
			if t, _ := x["text"].(string); t != "" {
				return steps(strings.ReplaceAll(t, "\n", " "))
			}
			t, _ := x["name"].(string)
			return steps(t)
		}
		return nil
	}
	var look func(v any, deep int)
	look = func(v any, deep int) {
		if deep > 6 || len(out) > 0 {
			return
		}
		switch x := v.(type) {
		case []any:
			for _, e := range x {
				look(e, deep+1)
			}
		case map[string]any:
			is := false
			switch k := x["@type"].(type) {
			case string:
				is = k == "Recipe" || k == "HowTo"
			case []any:
				for _, e := range k {
					is = is || e == "Recipe"
				}
			}
			if !is {
				look(x["@graph"], deep+1)
				look(x["mainEntity"], deep+1)
				return
			}
			in := steps(x["recipeIngredient"])
			do := steps(x["recipeInstructions"])
			if x["@type"] == "HowTo" {
				in, do = nil, steps(x["step"])
			}
			if len(in) == 0 && len(do) == 0 {
				return
			}
			if len(in) > 0 {
				out = append(out, FactsMakes+Clip(cookParts(strings.Join(in, "; ")), 1200))
			}
			i, ways := 0, x["@type"] == "HowTo"
			for _, s := range do {
				if strings.HasPrefix(s, FactsWay) {
					if ways {
						out, i = append(out, s), 0
					}
					continue
				}
				if i++; i > 20 || len(out) > 60 {
					break
				}
				out = append(out, FactsStep+strconv.Itoa(i)+": "+Clip(s, 400))
			}
		}
	}
	for _, s := range Find(doc, atom.Script) {
		if !strings.Contains(strings.ToLower(Attr(s, "type")), "ld+json") || s.FirstChild == nil || len(s.FirstChild.Data) > 1<<19 {
			continue
		}
		var v any
		if json.Unmarshal([]byte(strings.TrimSpace(s.FirstChild.Data)), &v) == nil {
			look(v, 0)
		}
	}
	return out
}

var decimalRe = regexp.MustCompile(`\b(\d+)\.(\d+)\b`)

// cookParts writes "0.33333334326744 cup" as a cook does: "1/3 cup".
func cookParts(s string) string {
	return decimalRe.ReplaceAllStringFunc(s, func(m string) string {
		v, err := strconv.ParseFloat(m, 64)
		if err != nil {
			return m
		}
		whole := math.Floor(v)
		for _, p := range []struct {
			v float64
			s string
		}{{0.125, "1/8"}, {0.25, "1/4"}, {1.0 / 3, "1/3"}, {0.375, "3/8"}, {0.5, "1/2"}, {0.625, "5/8"}, {2.0 / 3, "2/3"}, {0.75, "3/4"}, {0.875, "7/8"}} {
			if math.Abs(v-whole-p.v) < 0.006 {
				if whole == 0 {
					return p.s
				}
				return strconv.Itoa(int(whole)) + " " + p.s
			}
		}
		return m
	})
}

// bareText takes the marks out of a text that may be HTML in a string.
func bareText(s string) string {
	if strings.ContainsAny(s, "<&") {
		if n, err := html.Parse(strings.NewReader(s)); err == nil {
			s = TextOf(n)
		}
	}
	return strings.TrimSpace(oneSpace(s))
}

func textOfAny(n *html.Node) string {
	if n.Type == html.TextNode {
		return n.Data
	}
	return TextOf(n) + " "
}

func holdsBlocks(n *html.Node) bool {
	for c := n.FirstChild; c != nil; c = c.NextSibling {
		if c.Type != html.ElementNode {
			continue
		}
		if !inlineTags[c.DataAtom] && c.DataAtom != atom.Br || holdsBlocks(c) {
			return true
		}
	}
	return false
}

// factsJunk is furniture without what names a box of facts.
func factsJunk(n *html.Node) bool {
	if n.Type == html.CommentNode {
		return true
	}
	if n.Type != html.ElementNode {
		return false
	}
	if n.DataAtom == atom.Figure || n.DataAtom == atom.Header { // (its caption, a page's own heading)
		return false
	}
	if furniture(n) {
		name := strings.ToLower(Attr(n, "class") + " " + Attr(n, "id"))
		return dropTags[n.DataAtom] || !strings.Contains(name, "infobox") || strings.Contains(name, "navbox")
	}
	return false
}

// tableLines are a table's rows: "Population: 548,703", or "Aurora | 6:10 | in".
func tableLines(t *html.Node) []string {
	var out []string
	for _, tr := range Find(t, atom.Tr) {
		if factsJunk(tr) {
			continue
		}
		var cells []string
		for c := tr.FirstChild; c != nil; c = c.NextSibling {
			if c.DataAtom == atom.Td || c.DataAtom == atom.Th {
				if s := strings.TrimSpace(citeRe.ReplaceAllString(cellText(c), "")); s != "" {
					cells = append(cells, s)
				}
			}
		}
		switch len(cells) {
		case 0:
		case 1:
			out = append(out, cells[0])
		case 2:
			out = append(out, strings.TrimRight(cells[0], ": ")+": "+cells[1])
		default:
			out = append(out, strings.Join(cells, " | "))
		}
	}
	return out
}

// cellText is a cell without its styles, scripts and hidden sort keys.
func cellText(n *html.Node) string {
	var b strings.Builder
	var walk func(*html.Node)
	walk = func(n *html.Node) {
		if n.Type == html.TextNode {
			b.WriteString(n.Data)
			return
		}
		if n.Type != html.ElementNode || factsJunk(n) {
			return
		}
		brk := !inlineTags[n.DataAtom]
		if brk {
			b.WriteByte(' ')
		}
		for c := n.FirstChild; c != nil; c = c.NextSibling {
			walk(c)
		}
		if brk {
			b.WriteByte(' ')
		}
	}
	walk(n)
	return strings.TrimSpace(oneSpace(b.String()))
}
