package main

// The self-test's dictionaries: small ones made here (words chosen from the
// stand-in's own texts), a list that offers them, and a Wiktionary that knows
// a few words. All invented for the tests.

import (
	"bytes"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"net/http"
	"net/url"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"sync/atomic"
	"time"
)

const (
	dictStandInEN = "dict.en.en.selftest"
	dictStandInIT = "dict.it.it.selftest"
	dictStandInEL = "dict.el.en.selftest"
	dictStandInZZ = "dict.en.it.selftest" // the one with a long name and many words
)

type dictStandIn struct {
	down  atomic.Bool // no answer: Wi-Fi is off
	slow  atomic.Bool // packs come a little at a time (a download to stop)
	newer atomic.Bool // the list has newer packs than those put on the Kindle
}

const dictStandInDate, dictStandInNewer = "2026-12-01", "2026-12-15"

func (s *dictStandIn) date() string {
	if s.newer.Load() {
		return dictStandInNewer
	}
	return dictStandInDate
}

func dictSenses(l ...string) []DictSense {
	var out []DictSense
	for _, g := range l {
		p := strings.Split(g, "|") // meaning | example | label
		s := DictSense{G: p[0]}
		if len(p) > 1 {
			s.X = p[1]
		}
		if len(p) > 2 {
			s.L = p[2]
		}
		out = append(out, s)
	}
	return out
}

func dictStandInWords(id, date string) (*dictBuild, DictMeta) {
	b := &dictBuild{}
	add := func(w, pos, ipa, forms string, senses ...string) {
		b.add(DictEntry{W: w, P: pos, I: ipa, F: forms, S: dictSenses(senses...)})
	}
	m := DictMeta{ID: id, Date: date, Version: strings.ReplaceAll(date, "-", "."), Source: "the self-test’s stand-in", License: "CC BY-SA 4.0"}
	switch id {
	case dictStandInEN:
		m.Name, m.From, m.To, m.FromName, m.ToName = "English", "en", "en", "English", "English"
		add("run", "verb", "/ɹʌn/", "third-person runs, past ran, participle run", "to move fast on foot, faster than when walking|She ran to the station.", "to work, said of a machine|The clock has run for years.", "to manage|He runs a small library.")
		add("run", "noun", "/ɹʌn/", "plural runs", "an act of running|a morning run", "a series of things that follow each other")
		b.form("ran", "run", "past")
		b.form("runs", "run", "third-person")
		b.form("running", "run", "present participle")
		add("house", "noun", "/haʊs/", "plural houses", "a building where people live|The house stands by the river.")
		b.form("houses", "house", "plural")
		add("paper", "noun", "/ˈpeɪ.pɚ/", "plural papers", "a thin sheet made from fibres, for writing and printing on|a sheet of paper", "a newspaper||informal", "an essay or an article by a scholar")
		b.form("papers", "paper", "plural")
		add("ink", "noun", "/ɪŋk/", "", "a coloured liquid for writing, drawing and printing")
		add("light", "noun", "/laɪt/", "plural lights", "what makes it possible to see|The light of the lamp.", "a lamp")
		add("light", "adjective", "/laɪt/", "comparative lighter", "not heavy|a light bag", "not dark in colour")
		add("lighthouse", "noun", "/ˈlaɪt.haʊs/", "plural lighthouses", "a tower by the sea with a strong light that shows ships the way")
		add("word", "noun", "/wɜːd/", "plural words", "the smallest piece of a language that means something by itself")
		b.form("words", "word", "plural")
		add("text", "noun", "/tɛkst/", "plural texts", "words that are written")
		add("page", "noun", "/peɪdʒ/", "plural pages", "one side of a sheet in a book")
		b.form("pages", "page", "plural")
		add("book", "noun", "/bʊk/", "plural books", "sheets bound together to be read")
		add("read", "verb", "/ɹiːd/", "past read", "to look at written words and understand them")
		add("city", "noun", "/ˈsɪti/", "plural cities", "a large town")
		b.form("cities", "city", "plural")
		add("capital", "noun", "/ˈkæpɪtəl/", "plural capitals", "the city where a country’s government sits", "a large letter")
		add("river", "noun", "/ˈɹɪvə/", "plural rivers", "a large stream of water that flows to the sea")
		add("ice cream", "noun", "/ˈaɪs kɹiːm/", "", "a frozen sweet made from milk")
		// a script without spaces (the pack says English: only the finding of words is tried)
		add("図書館", "noun", "", "", "a library")
		add("図書", "noun", "", "", "books")
		add("Turkey", "name", "/ˈtɜːki/", "", "a country between Europe and Asia")
		add("turkey", "noun", "/ˈtɜːki/", "plural turkeys", "a large bird")
	case dictStandInIT:
		m.Name, m.From, m.To, m.FromName, m.ToName = "Italian", "it", "it", "Italian", "Italian"
		add("perché", "adverb", "/perˈke/", "", "per quale motivo|Perché leggi al buio?")
		add("carta", "noun, feminine", "/ˈkar.ta/", "plural carte", "foglio sottile fatto di fibre, su cui si scrive e si stampa", "documento||burocrazia")
		b.form("carte", "carta", "plural")
		add("leggere", "verb", "/ˈlɛd.dʒe.re/", "", "riconoscere le parole scritte e capirle|leggere un libro")
		b.form("leggo", "leggere", "first-person singular present")
		add("casa", "noun, feminine", "/ˈka.sa/", "plural case", "edificio in cui si vive")
		add("amico", "noun, masculine", "/aˈmi.ko/", "plural amici", "persona a cui si vuole bene")
		add("inchiostro", "noun, masculine", "/inˈkjɔ.stro/", "plural inchiostri", "liquido colorato per scrivere e stampare")
	case dictStandInEL:
		m.Name, m.From, m.To, m.FromName, m.ToName = "Greek to English", "el", "en", "Greek", "English"
		add("λέξη", "noun, feminine", "/ˈle.ksi/", "plural λέξεις", "word")
		b.form("λέξεις", "λέξη", "plural")
		add("σπίτι", "noun, neuter", "/ˈspi.ti/", "plural σπίτια", "house, home")
		add("χαρτί", "noun, neuter", "/xaɾˈti/", "plural χαρτιά", "paper")
		add("ουρανός", "noun, masculine", "/u.ɾaˈnos/", "", "sky")
	case dictStandInZZ:
		m.Name, m.From, m.To, m.FromName, m.ToName = "English to Italian, the large edition with every word there is", "en", "it", "English", "Italian"
		add("paper", "noun", "/ˈpeɪpə/", "", "carta, foglio", "giornale")
		add("house", "noun", "", "", "casa")
		for i := 0; i < 3000; i++ { // enough for many blocks
			w := fmt.Sprintf("word%c%c%c", 'a'+i%26, 'a'+i/26%26, 'a'+i/676%26)
			h := sha256.Sum256([]byte(w))
			b.add(DictEntry{W: w, P: "noun", S: dictSenses("parola inventata " + hex.EncodeToString(h[:]))})
		}
	}
	return b, m
}

var dictStandInOnce struct {
	sync.Mutex
	made map[string][]byte
	meta map[string]DictMeta
}

// dictStandInPack is one of the packs as the builder writes it.
func dictStandInPack(id, date string) ([]byte, DictMeta) {
	s := &dictStandInOnce
	s.Lock()
	defer s.Unlock()
	if s.made == nil {
		s.made, s.meta = map[string][]byte{}, map[string]DictMeta{}
	}
	key := id + date
	if s.made[key] == nil {
		b, m := dictStandInWords(id, date)
		var buf bytes.Buffer
		if err := b.write(&buf, &m); err != nil {
			panic(err)
		}
		s.made[key], s.meta[key] = buf.Bytes(), m
	}
	return s.made[key], s.meta[key]
}

func dictStandInIDs() []string {
	return []string{dictStandInEN, dictStandInIT, dictStandInEL, dictStandInZZ}
}

// dictStandInList is the dictionaries.json that offers them.
func dictStandInList(date string) []byte {
	list := []DictOffer{}
	for _, id := range dictStandInIDs() {
		b, m := dictStandInPack(id, date)
		sum := sha256.Sum256(b)
		o := DictOffer{DictMeta: m, Download: id + ".zip", Sha256: hex.EncodeToString(sum[:])}
		o.Size = int64(len(b))
		list = append(list, o)
	}
	j, _ := json.Marshal(map[string]any{"updated": "2026-12-20", "packs": list})
	return j
}

// dictWriteSamples writes two of them and the list of all four into a folder
// (tools/page-sweep.js: a Kindle with dictionaries on it).
func dictWriteSamples(dir string) error {
	if err := os.MkdirAll(dir, 0o755); err != nil {
		return err
	}
	for _, id := range []string{dictStandInEN, dictStandInIT} {
		b, _ := dictStandInPack(id, "2026-12-01")
		if err := os.WriteFile(filepath.Join(dir, id+".zip"), b, 0o644); err != nil {
			return err
		}
	}
	return os.WriteFile(filepath.Join(dir, "dictionaries.json"), dictStandInList("2026-12-20"), 0o644)
}

const wiktStandInFormOf = `<span class="form-of-definition use-with-mention"><a rel="mw:WikiLink" href="/wiki/Appendix:Glossary#past_tense" title="Appendix:Glossary">simple past</a> of <span class="form-of-definition-link"><i class="Latn mention" lang="en"><a rel="mw:WikiLink" href="/wiki/run#English" title="run">run</a></i></span></span>`

var wiktStandInWords = map[string]string{
	"serendipity": `{"en":[{"partOfSpeech":"Noun","language":"English","definitions":[
		{"definition":"<span class=\"usage-label-sense\">(<a href=\"/wiki/x\">uncountable</a>)</span> A combination of events which have come together <a rel=\"mw:WikiLink\" href=\"/wiki/by_chance\" title=\"by chance\">by chance</a> to make a surprisingly good outcome.","parsedExamples":[],"examples":["The most random <b>serendipity</b> brought the two of us together."]},
		{"definition":"<style>.x{}</style>An unsought, unintended discovery."}]}]}`,
	"ran": `{"en":[{"partOfSpeech":"Verb","language":"English","definitions":[{"definition":` + wiktQuote(wiktStandInFormOf) + `}]}],
		"other":[{"partOfSpeech":"Verb","language":"Middle English","definitions":[{"definition":"an old spelling"}]}]}`,
	"run": `{"en":[{"partOfSpeech":"Noun","language":"English","definitions":[{"definition":"Act or instance of running."}]},
		{"partOfSpeech":"Verb","language":"English","definitions":[{"definition":"To move swiftly."}]}]}`,
	"casa": `{"it":[{"partOfSpeech":"Noun","language":"Italian","definitions":[{"definition":"<a href=\"/wiki/house\" title=\"house\">house</a>, <a href=\"/wiki/home\" title=\"home\">home</a>"}]}],
		"es":[{"partOfSpeech":"Noun","language":"Spanish","definitions":[{"definition":"house"}]}],
		"mul":[{"partOfSpeech":"Symbol","language":"Translingual","definitions":[{"definition":"a sign"}]}]}`,
}

func wiktQuote(s string) string { b, _ := json.Marshal(s); return string(b) }

func (s *dictStandIn) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	if s.down.Load() {
		panic(http.ErrAbortHandler) // no answer at all: as without Wi-Fi
	}
	name := r.URL.Path[strings.LastIndexByte(r.URL.Path, '/')+1:]
	if strings.Contains(r.URL.Path, "/page/definition/") {
		word, _ := url.PathUnescape(name)
		w.Header().Set("Content-Type", "application/json")
		if body, ok := wiktStandInWords[word]; ok {
			_, _ = w.Write([]byte(body))
			return
		}
		w.WriteHeader(404)
		_, _ = w.Write([]byte(`{"status":404,"type":"Internal error"}`))
		return
	}
	if name == "dictionaries.json" {
		w.Header().Set("Content-Type", "application/json")
		_, _ = w.Write(dictStandInList(s.date()))
		return
	}
	for _, id := range dictStandInIDs() {
		if name != id+".zip" {
			continue
		}
		b, _ := dictStandInPack(id, s.date())
		if !s.slow.Load() {
			http.ServeContent(w, r, name, time.Time{}, bytes.NewReader(b))
			return
		}
		w.Header().Set("Content-Length", fmt.Sprint(len(b)))
		for i := 0; i < len(b); i += len(b)/60 + 1 {
			end := i + len(b)/60 + 1
			if end > len(b) {
				end = len(b)
			}
			if _, err := w.Write(b[i:end]); err != nil {
				return
			}
			if f, ok := w.(http.Flusher); ok {
				f.Flush()
			}
			select {
			case <-r.Context().Done():
				return
			case <-time.After(250 * time.Millisecond):
			}
		}
		return
	}
	http.NotFound(w, r)
}

// putStandIn puts a stand-in pack on the Kindle without a download, or takes
// it off.
func (d *Dicts) putStandIn(id string, on bool) error {
	if !on {
		if !d.Has(id) {
			return nil
		}
		return d.Remove(id)
	}
	if d.Has(id) {
		return nil
	}
	b, _ := dictStandInPack(id, dictStandInDate)
	if err := os.MkdirAll(d.dir(), 0o755); err != nil {
		return err
	}
	if err := os.WriteFile(d.file(id), b, 0o644); err != nil {
		return err
	}
	d.mu.Lock()
	defer d.mu.Unlock()
	d.load()
	pk, err := openDictPack(d.file(id))
	if err != nil {
		return err
	}
	_ = pk.zr.Close()
	d.note(pk)
	return nil
}
