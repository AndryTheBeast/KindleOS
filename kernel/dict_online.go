package main

// Words no dictionary on the Kindle has, asked of Wiktionary: it knows words
// of every language and explains them in English. What it says "ran" is, "simple
// past of run", is followed to "run" itself. Each answer is kept (the newest
// 300), so a word looked up once opens without Wi-Fi too.

import (
	"crypto/sha1"
	"encoding/hex"
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"net/url"
	"os"
	"path/filepath"
	"sort"
	"strings"
	"time"
	"unicode"
	"unicode/utf8"

	"github.com/AndryTheBeast/KindleOS/kernel/bookread"
	"golang.org/x/net/html"
	"golang.org/x/net/html/atom"
)

const (
	dictOnlineKeep  = 300
	dictOnlineName  = "Wiktionary"
	dictOnlineLangs = 6
)

type wiktPart struct {
	PartOfSpeech string `json:"partOfSpeech"`
	Language     string `json:"language"`
	Definitions  []struct {
		Definition string   `json:"definition"`
		Examples   []string `json:"examples"`
	} `json:"definitions"`
}

// wiktText is a definition's words, and the word it is a form of, if that is
// all it says.
func wiktText(src string) (text, of string) {
	nodes, err := html.ParseFragment(strings.NewReader(src), &html.Node{Type: html.ElementNode, DataAtom: atom.Div, Data: "div"})
	if err != nil {
		return "", ""
	}
	var b strings.Builder
	formOf := false
	var walk func(n *html.Node, inLink bool)
	walk = func(n *html.Node, inLink bool) {
		if n.Type == html.TextNode {
			b.WriteString(n.Data)
			return
		}
		if n.Type == html.ElementNode {
			switch n.DataAtom {
			case atom.Style, atom.Script, atom.Link, atom.Ul, atom.Ol, atom.Dl:
				return
			case atom.Sup:
				if bookread.IsNoteMark(n) {
					return
				}
			}
			class := wiktAttr(n, "class")
			if strings.Contains(class, "form-of-definition-link") {
				inLink = true
			} else if strings.Contains(class, "form-of-definition") {
				formOf = true
			}
			if inLink && of == "" && n.DataAtom == atom.A {
				of = wiktAttr(n, "title")
			}
		}
		for c := n.FirstChild; c != nil; c = c.NextSibling {
			walk(c, inLink)
		}
	}
	top := &html.Node{Type: html.ElementNode, DataAtom: atom.Div, Data: "div"}
	for _, n := range nodes {
		top.AppendChild(n)
	}
	bookread.RaiseAll(top)
	walk(top, false)
	text = strings.Join(strings.Fields(b.String()), " ")
	text = strings.NewReplacer("( ", "(", " )", ")", " ,", ",", " .", ".").Replace(text)
	if !formOf || strings.Contains(of, ":") {
		of = ""
	}
	return text, of
}

func wiktAttr(n *html.Node, name string) string {
	for _, a := range n.Attr {
		if a.Key == name {
			return a.Val
		}
	}
	return ""
}

// wiktLabel takes a leading "(informal, music)" off a meaning.
func wiktLabel(g string) (label, rest string) {
	if strings.HasPrefix(g, "(") {
		if i := strings.IndexByte(g, ')'); i > 1 && i < 60 && len(g) > i+2 {
			return g[1:i], strings.TrimSpace(g[i+1:])
		}
	}
	return "", g
}

func (d *Dicts) onlineFile(word string) string {
	h := sha1.Sum([]byte(word))
	return d.cache("words", hex.EncodeToString(h[:10])+".json")
}

// wiktionary asks for one spelling: every language that has it, English
// first. A word it doesn't have is an empty answer.
func (d *Dicts) wiktionary(word string) ([]DictResult, error) {
	kept := d.onlineFile(word)
	if b, err := os.ReadFile(kept); err == nil {
		var res []DictResult
		if json.Unmarshal(b, &res) == nil {
			now := time.Now()
			_ = os.Chtimes(kept, now, now) // looked up again: kept longer
			return res, nil
		}
	}
	u := d.k.endpoint("wiktionary", "https://en.wiktionary.org") + "/api/rest_v1/page/definition/" + url.PathEscape(strings.ReplaceAll(word, " ", "_"))
	req, err := http.NewRequest(http.MethodGet, u, nil)
	if err != nil {
		return nil, err
	}
	// Wikimedia asks clients to say who they are: the project, never the owner
	req.Header.Set("User-Agent", "KindleOS/"+Version+" (E-Ink reader)")
	req.Header.Set("Accept", "application/json")
	resp, err := d.k.Drop.client.Do(req)
	if err != nil {
		return nil, errors.New("Couldn’t reach Wiktionary. Is the Kindle online?")
	}
	defer resp.Body.Close()
	res := []DictResult{}
	if resp.StatusCode == 404 {
		return res, nil // not kept: it may be written tomorrow
	}
	if resp.StatusCode != 200 {
		return nil, saidNo{"Wiktionary", resp.StatusCode}
	}
	var m map[string][]wiktPart
	if err := json.NewDecoder(io.LimitReader(resp.Body, 6<<20)).Decode(&m); err != nil {
		return nil, errors.New("Wiktionary’s answer can’t be read.")
	}
	for code, parts := range m {
		by := map[string]int{} // "other" holds several languages
		for _, p := range parts {
			if p.Language == "Translingual" || p.Language == "" {
				continue
			}
			i, ok := by[p.Language]
			if !ok {
				i = len(res)
				by[p.Language] = i
				from := dictLang(code)
				if code == "other" {
					from = ""
				}
				res = append(res, DictResult{Name: dictOnlineName, From: from, To: "en", FromName: cut(p.Language, 40)})
			}
			e := DictEntry{W: word, P: strings.ToLower(p.PartOfSpeech)}
			for _, def := range p.Definitions {
				g, of := wiktText(def.Definition)
				if g == "" || len(e.S) >= 20 {
					continue
				}
				s := DictSense{R: of}
				s.L, s.G = wiktLabel(cut(g, 600))
				if len(def.Examples) > 0 {
					if x, _ := wiktText(def.Examples[0]); len(x) <= 240 {
						s.X = x
					}
				}
				e.S = append(e.S, s)
			}
			if len(e.S) > 0 {
				res[i].Entries = append(res[i].Entries, e)
			}
		}
	}
	good := res[:0]
	for _, r := range res {
		if len(r.Entries) > 0 {
			good = append(good, r)
		}
	}
	sort.SliceStable(good, func(i, j int) bool {
		if (good[i].From == "en") != (good[j].From == "en") {
			return good[i].From == "en"
		}
		return good[i].FromName < good[j].FromName
	})
	if b, err := json.Marshal(good); err == nil && os.MkdirAll(filepath.Dir(kept), 0o755) == nil {
		_ = writeFileAtomic(kept, b, 0o644)
		trimNewest(filepath.Dir(kept), dictOnlineKeep)
	}
	return good, nil
}

// trimNewest keeps a folder's newest files.
func trimNewest(dir string, keep int) {
	ents, err := os.ReadDir(dir)
	if err != nil || len(ents) <= keep {
		return
	}
	type f struct {
		name string
		at   time.Time
	}
	var fs []f
	for _, e := range ents {
		if info, err := e.Info(); err == nil && !e.IsDir() {
			fs = append(fs, f{e.Name(), info.ModTime()})
		}
	}
	sort.Slice(fs, func(i, j int) bool { return fs[i].at.After(fs[j].at) })
	for i := keep; i < len(fs); i++ {
		_ = os.Remove(filepath.Join(dir, fs[i].name))
	}
}

// Online looks a word up in Wiktionary. The spelling as it stands, and with a
// small first letter (a word that begins a sentence).
func (d *Dicts) Online(q, lang string) ([]DictResult, error) {
	word := dictClean(q)
	spell := []string{word}
	if r, n := utf8.DecodeRuneInString(word); unicode.IsUpper(r) && word[n:] == strings.ToLower(word[n:]) {
		spell = append(spell, string(unicode.ToLower(r))+word[n:])
	}
	if tries := dictTries(word); len(tries) > 1 {
		spell = append(spell, tries[len(tries)-1])
	}
	var out []DictResult
	for _, w := range spell {
		res, err := d.wiktionary(w)
		if err != nil {
			if len(out) > 0 {
				break
			}
			return nil, err
		}
		if lang != "" {
			for _, r := range res {
				if r.From == lang {
					return []DictResult{d.follow(r, w)}, nil
				}
			}
		}
		out = append(out, res...)
	}
	if len(out) > dictOnlineLangs {
		out = out[:dictOnlineLangs]
	}
	if len(out) > 0 {
		out[0] = d.follow(out[0], word)
	}
	if out == nil {
		out = []DictResult{}
	}
	return out, nil
}

// follow puts "run" in place of "ran: simple past of run".
func (d *Dicts) follow(r DictResult, word string) DictResult {
	of, how := "", ""
	for _, e := range r.Entries {
		for _, s := range e.S {
			if s.R == "" || (of != "" && s.R != of) {
				return r
			}
			if of == "" {
				of = s.R
				how = strings.TrimSpace(strings.TrimSuffix(s.G, " of "+of))
			}
		}
	}
	if of == "" || of == word {
		return r
	}
	res, err := d.wiktionary(of)
	if err != nil {
		return r
	}
	if how == "" || len(how) > 60 {
		how = "form"
	}
	for _, x := range res {
		if x.FromName != r.FromName {
			continue
		}
		es := append([]DictEntry{}, x.Entries...)
		// the same part of speech first: "ran" is the verb
		sort.SliceStable(es, func(i, j int) bool { return es[i].P == r.Entries[0].P && es[j].P != r.Entries[0].P })
		for i := range es {
			if es[i].P == r.Entries[0].P {
				es[i].Of = how
			}
		}
		x.Entries = es
		return x
	}
	return r
}
