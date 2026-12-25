package main

// A stand-in for Wikipedia, for the Go tests and the self-test sandbox: a few
// small articles in English and Italian shaped like the real API's answers
// (action=parse HTML with an infobox, references, a gallery, a navbox, math,
// a red link…), search, random, the day's feed (English only, as for many
// real languages), a redirect, and a switch that makes it stop answering so
// saved articles can be read "offline".

import (
	"bytes"
	"fmt"
	"net/http"
	"strings"
	"sync/atomic"
	"time"
)

type wikiStandIn struct {
	down atomic.Bool
	slow atomic.Bool // the whole of an article takes 2.5 s, its beginning none
	note func(kind string, data map[string]any)
}

type wikiPage struct {
	title, desc, html string
}

const wikiEInk = `<div class="mw-content-ltr mw-parser-output" lang="en" dir="ltr">
<div class="shortdescription nomobile noexcerpt noprint searchaux" style="display:none">Paper-like display</div>
<div role="note" class="hatnote navigation-not-searchable">For the ink in pens, see <a href="/wiki/Ink">Ink</a>.</div>
<style>.mw-parser-output .infobox{float:right}</style>
<table class="infobox vcard"><tbody>
<tr><th colspan="2" class="infobox-above">E-Ink Corporation</th></tr>
<tr><th scope="row" class="infobox-label">Founded</th><td class="infobox-data">1997<sup class="reference"><a href="#cite_note-1">[1]</a></sup></td></tr>
<tr><th scope="row" class="infobox-label">Founders</th><td class="infobox-data">Joseph Jacobson<br>Barrett Comiskey</td></tr>
<tr><th scope="row" class="infobox-label">Headquarters</th><td class="infobox-data"><a href="/wiki/Billerica">Billerica, Massachusetts</a></td></tr>
<tr><td colspan="2" class="infobox-image"><img src="logo.png" alt="logo"></td></tr>
</tbody></table>
<p><b>E-Ink</b> (electronic ink) is a kind of <a href="/wiki/Electronic_paper" title="Electronic paper">electronic paper</a>.<sup class="reference"><a href="#cite_note-2">[2]</a></sup> It needs power only to change the picture: a page stays on the screen with no power at all.</p>
<figure typeof="mw:File/Thumb"><img src="x.jpg"><figcaption>A reader</figcaption></figure>
<p>Each pixel holds capsules of black and white particles. In a simple model the shade follows <math class="mwe-math-element mwe-math-element-inline" xmlns="http://www.w3.org/1998/Math/MathML"><mrow data-mjx-texclass="ORD"><mstyle displaystyle="true" scriptlevel="0"><mi>s</mi><mo stretchy="false">=</mo><mi>k</mi><mo>⋅</mo><msup><mi>q</mi><mrow data-mjx-texclass="ORD"><mn>2</mn></mrow></msup></mstyle></mrow></math>. The <a href="/w/index.php?title=Paper_tablet&amp;action=edit&amp;redlink=1" class="new" title="Paper tablet (page does not exist)">paper tablet</a> uses it too.</p>
<div class="mw-heading mw-heading2"><h2 id="History">History</h2></div>
<p>The idea came from the <a href="/wiki/Media_Lab#History">Media Lab</a> in 1997.<sup class="noprint Inline-Template">[<i><a href="/wiki/Wikipedia:Citation_needed">citation needed</a></i>]</sup></p>
<div class="mw-heading mw-heading3"><h3 id="Patents">Patents</h3></div>
<blockquote><p>An electronic analogue of paper.</p></blockquote>
<ul><li>The first patent, 1997<ul><li>Microcapsules</li></ul></li><li>The second patent, 1998</li></ul>
<div class="mw-heading mw-heading2"><h2 id="Gallery">Gallery</h2></div>
<ul class="gallery mw-gallery-traditional"><li class="gallerybox">A picture</li></ul>
<div class="mw-heading mw-heading2"><h2 id="See_also">See also</h2></div>
<ul><li><a href="/wiki/Electronic_paper">Electronic paper</a></li></ul>
<div class="mw-heading mw-heading2"><h2 id="References">References</h2></div>
<div class="reflist"><ol class="references"><li id="cite_note-1">A source.</li></ol></div>
<div class="mw-heading mw-heading2"><h2 id="External_links">External links</h2></div>
<ul><li><a rel="nofollow" class="external text" href="https://example.com">Official website</a></li></ul>
<div role="navigation" class="navbox">Displays · Paper</div>
</div>`

const wikiPaper = `<div class="mw-content-ltr mw-parser-output" lang="en" dir="ltr">
<p><b>Electronic paper</b> is a display that looks like ink on paper. The best known is <a href="/wiki/E-Ink">E-Ink</a>.</p>
<p>Its contrast is
<math class="mwe-math-element mwe-math-element-block" display="block"><mrow><mstyle displaystyle="true"><mi>C</mi><mo>=</mo><mfrac><mrow><msub><mi>L</mi><mn>1</mn></msub><mo>+</mo><mi>r</mi></mrow><mrow><msub><mi>L</mi><mn>2</mn></msub></mrow></mfrac></mstyle></mrow></math>, at 10<sup>4</sup> lux too.</p>
<div class="mw-heading mw-heading2"><h2 id="Uses">Uses</h2></div>
<p>Readers, shelf labels and signs.</p>
</div>`

const wikiInchiostro = `<div class="mw-content-ltr mw-parser-output" lang="it" dir="ltr">
<p>L'<b>inchiostro elettronico</b> è una tecnologia di <a href="/wiki/Carta_elettronica">carta elettronica</a>.</p>
<div class="mw-heading mw-heading2"><h2 id="Storia">Storia</h2></div>
<p>Nasce nel 1997 : al MIT.</p>
<div class="mw-heading mw-heading2"><h2 id="Note">Note</h2></div>
<ol class="references"><li>Fonte.</li></ol>
</div>`

// wikiLisbon is long, for pages and the Contents list.
func wikiLisbon() string {
	var b strings.Builder
	b.WriteString(`<div class="mw-content-ltr mw-parser-output" lang="en" dir="ltr">`)
	b.WriteString(`<table class="infobox ib-settlement"><tbody><tr><th class="infobox-label">Country</th><td class="infobox-data"><a href="/wiki/Portugal">Portugal</a></td></tr>`)
	b.WriteString(`<tr><th class="infobox-label">Population</th><td class="infobox-data">567,131</td></tr></tbody></table>`)
	b.WriteString(`<p><b>Lisbon</b> is the capital of <a href="/wiki/Portugal">Portugal</a>, on the river <a href="/wiki/Tagus">Tagus</a>.</p>`)
	for _, s := range []string{"Etymology", "History", "Geography", "Culture", "Economy", "Transport"} {
		fmt.Fprintf(&b, `<div class="mw-heading mw-heading2"><h2 id="%s">%s</h2></div>`, s, s)
		for i := 1; i <= 7; i++ {
			fmt.Fprintf(&b, `<p>%s, paragraph %d. Lisbon is one of the oldest cities in western Europe, older than London, Paris and Rome by centuries. Its hills look over the Tagus, and its trams climb streets of stone laid in patterns of black and white.</p>`, s, i)
		}
	}
	b.WriteString(`</div>`)
	return b.String()
}

// wikiShips is a big article: 48 headings, more than its Contents can show
// at once, and more text than is drawn in one go.
func wikiShips() string {
	var b strings.Builder
	b.WriteString(`<div class="mw-content-ltr mw-parser-output" lang="en" dir="ltr">`)
	b.WriteString(`<p><b>Tall ships</b> are large vessels with a tradition of rigged sails, most often found on <a href="/wiki/Lisbon">Lisbon</a>'s river in the summer.</p>`)
	for i := 1; i <= 12; i++ {
		fmt.Fprintf(&b, `<div class="mw-heading mw-heading2"><h2 id="Era_%d">Era %d</h2></div>`, i, i)
		for _, s := range []string{"Hulls", "Sails", "Crews"} {
			fmt.Fprintf(&b, `<div class="mw-heading mw-heading3"><h3 id="%s_%d">%s of era %d</h3></div>`, s, i, s, i)
			for j := 1; j <= 3; j++ {
				fmt.Fprintf(&b, `<p>%s of era %d, paragraph %d. The masts were cut from the forests of the north, floated down the rivers in spring and left to season for years before a yard would raise them over a deck of oak.</p>`, s, i, j)
			}
		}
	}
	b.WriteString(`</div>`)
	return b.String()
}

var wikiStandInPages = map[string][]wikiPage{
	"en": {
		{"E-Ink", "Paper-like display", wikiEInk},
		{"Electronic paper", "Display technology", wikiPaper},
		{"Tall ships", "Large sailing vessels", "ships"},
		{"Lisbon", "Capital and largest city of Portugal", ""},
	},
	"it": {
		{"Inchiostro elettronico", "Tecnologia di visualizzazione", wikiInchiostro},
	},
}

var wikiStandInRedirects = map[string]string{"Electronic ink": "E-Ink", "Lisboa": "Lisbon"}

// wikiStandInPackID is the offline pack the self-test's Store offers: the
// stand-in's English articles and one more, "Paper", that only the pack has
// (so a test can tell the pack from the network).
const wikiStandInPackID = "wikipack.en.selftest"

func wikiStandInPack() ([]byte, WikiPackMeta) {
	meta := WikiPackMeta{ID: wikiStandInPackID, Name: "Wikipedia essentials: Self-test", Lang: "en", Version: "2026.12.1",
		Date: "2026-12-01", Source: "the self-test’s stand-in", License: "CC BY-SA 4.0, Wikipedia’s contributors"}
	at := time.Date(2026, 12, 1, 12, 0, 0, 0, time.UTC).UnixMilli()
	pages := append([]wikiPage{}, wikiStandInPages["en"]...)
	pages = append(pages, wikiPage{"Paper", "Material for writing and printing",
		`<div class="mw-parser-output"><p><b>Paper</b> is a thin sheet made from fibres. <a href="/wiki/Electronic_ink">Electronic ink</a> imitates it, and <a href="/wiki/Lisboa">Lisboa</a> prints on it.</p></div>`})
	var arts []*WikiArticle
	for _, p := range pages {
		src := p.html
		if src == "ships" { // only from the network
			continue
		}
		if src == "" {
			src = wikiLisbon()
		}
		blocks, facts, _ := ExtractWiki(src)
		arts = append(arts, &WikiArticle{Title: p.title, Lang: "en", Description: p.desc, Facts: facts, Blocks: blocks,
			URL:      "https://en.wikipedia.org/wiki/" + strings.ReplaceAll(p.title, " ", "_"),
			Sections: wikiSections(blocks), Words: wikiWords(blocks), Fetched: at})
	}
	var buf bytes.Buffer
	if err := wikiPackWrite(&buf, meta, arts, wikiStandInRedirects); err != nil {
		panic(err)
	}
	meta.Articles = len(arts)
	return buf.Bytes(), meta
}

func wikiNorm(t string) string {
	t = strings.TrimSpace(strings.ReplaceAll(t, "_", " "))
	if t == "" {
		return t
	}
	return strings.ToUpper(t[:1]) + t[1:]
}

func (s *wikiStandIn) page(lang, title string) *wikiPage {
	t := wikiNorm(title)
	if r, ok := wikiStandInRedirects[t]; ok {
		t = r
	}
	for _, p := range wikiStandInPages[lang] {
		if p.title == t {
			out := p
			switch out.html {
			case "":
				out.html = wikiLisbon()
			case "ships":
				out.html = wikiShips()
			}
			return &out
		}
	}
	return nil
}

func (s *wikiStandIn) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	q := r.URL.Query()
	if s.note != nil {
		s.note("wikipedia", map[string]any{"path": r.URL.Path, "q": r.URL.RawQuery, "ua": r.UserAgent()})
	}
	if s.down.Load() {
		panic(http.ErrAbortHandler) // no answer at all: as without Wi-Fi
	}
	parts := strings.Split(strings.Trim(r.URL.Path, "/"), "/")
	// /feed/v1/wikipedia/<lang>/featured/YYYY/MM/DD
	if len(parts) == 8 && parts[0] == "feed" && parts[4] == "featured" {
		if parts[3] != "en" {
			http.Error(w, "not found", 404)
			return
		}
		fixJSON(w, 200, map[string]any{
			"tfa": map[string]any{"titles": map[string]any{"normalized": "Lisbon"}, "description": "Capital of Portugal",
				"extract": "<b>Lisbon</b> is the capital and largest city of Portugal."},
			"onthisday": []map[string]any{
				{"year": 1997, "text": "The company behind <b>E-Ink</b> is founded.", "pages": []map[string]any{{"titles": map[string]any{"normalized": "E-Ink"}}}},
				{"year": 1147, "text": "The siege of Lisbon ends.", "pages": []map[string]any{{"titles": map[string]any{"normalized": "Lisbon"}}}},
				{"year": 1903, "text": "A powered aeroplane flies for the first time.", "pages": []map[string]any{}},
			},
		})
		return
	}
	// /wikipedia/<lang>/w/…
	if len(parts) < 4 || parts[0] != "wikipedia" {
		http.Error(w, "not found", 404)
		return
	}
	lang := parts[1]
	rest := strings.Join(parts[2:], "/")
	switch {
	case rest == "w/rest.php/v1/search/page":
		term := strings.ToLower(strings.TrimSpace(q.Get("q")))
		pages := []map[string]any{}
		for _, p := range wikiStandInPages[lang] {
			body := p.html
			if body == "" {
				body = "Lisbon Portugal capital"
			}
			if term != "" && (strings.Contains(strings.ToLower(p.title), term) || strings.Contains(strings.ToLower(plainText(body)), term)) {
				pages = append(pages, map[string]any{"title": p.title, "key": strings.ReplaceAll(p.title, " ", "_"), "description": p.desc,
					"excerpt": `A page about <span class="searchmatch">` + p.title + `</span> &amp; more`})
			}
		}
		fixJSON(w, 200, map[string]any{"pages": pages})
	case rest == "w/api.php" && q.Get("action") == "parse":
		p := s.page(lang, q.Get("page"))
		if p == nil {
			fixJSON(w, 200, map[string]any{"error": map[string]any{"code": "missingtitle", "info": "The page you specified doesn't exist."}})
			return
		}
		if q.Get("section") == "0" {
			if i := strings.Index(p.html, `<div class="mw-heading mw-heading2">`); i > 0 {
				p.html = p.html[:i] + "</div>"
			}
		} else if s.slow.Load() {
			select {
			case <-time.After(2500 * time.Millisecond):
			case <-r.Context().Done():
			}
		}
		fixJSON(w, 200, map[string]any{"parse": map[string]any{"title": p.title, "pageid": 1, "text": p.html,
			"properties": map[string]any{"wikibase-shortdesc": p.desc}}})
	case rest == "w/api.php" && q.Get("action") == "query" && q.Get("prop") == "redirects":
		// the other names of each title asked for (the pack builder)
		pages := []map[string]any{}
		for _, t := range strings.Split(q.Get("titles"), "|") {
			reds := []map[string]any{}
			for from, to := range wikiStandInRedirects {
				if to == t {
					reds = append(reds, map[string]any{"ns": 0, "title": from})
				}
			}
			pages = append(pages, map[string]any{"title": t, "redirects": reds})
		}
		fixJSON(w, 200, map[string]any{"query": map[string]any{"pages": pages}})
	case rest == "w/api.php" && q.Get("list") == "random":
		t := "Electronic paper"
		if lang == "it" {
			t = "Inchiostro elettronico"
		}
		fixJSON(w, 200, map[string]any{"query": map[string]any{"random": []map[string]any{{"id": 2, "ns": 0, "title": t}}}})
	default:
		http.Error(w, "not found", 404)
	}
}
