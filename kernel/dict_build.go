package main

// `kosd dictpack`: makes a dictionary pack on a computer (dict.go reads it on
// the Kindle), from a file that is already there. It fetches nothing.
//
//	kosd dictpack -type wiktionary -in el-extract.jsonl.gz -from el -to el -date 2026-12-19 -out dist/packs
//	kosd dictpack -type wordnet -in english-wordnet-2026.zip -from en -to en …
//	kosd dictpack -type freedict -in ita-eng.tei -from it -to en …
//
// wiktionary: a Wiktionary as kaikki.org's Wiktextract gives it, one JSON
// object a line (.jsonl, or .gz). wordnet: a zip or folder with data.noun and
// its fellows and the *.exc lists. freedict: a dictionary's .tei file.
//
// It writes <id>.zip and <id>.dict.json, its entry for dictionaries.json, and
// `kosd dictlist <folder>` puts those together into one.

import (
	"archive/zip"
	"bufio"
	"bytes"
	"compress/gzip"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"encoding/xml"
	"errors"
	"flag"
	"fmt"
	"io"
	"os"
	"path"
	"path/filepath"
	"sort"
	"strconv"
	"strings"
	"time"
	"unicode"
	"unicode/utf8"
)

const dictBlockSize = 48 << 10

// the languages' names, in English
var dictNames = map[string]string{
	"af": "Afrikaans", "ar": "Arabic", "ast": "Asturian", "bg": "Bulgarian", "br": "Breton", "ca": "Catalan", "cs": "Czech",
	"cy": "Welsh", "da": "Danish", "de": "German", "el": "Greek", "en": "English", "eo": "Esperanto", "es": "Spanish",
	"et": "Estonian", "eu": "Basque", "fa": "Persian", "fi": "Finnish", "fr": "French", "ga": "Irish", "gl": "Galician",
	"grc": "Ancient Greek", "he": "Hebrew", "hi": "Hindi", "hr": "Croatian", "hu": "Hungarian", "hy": "Armenian", "id": "Indonesian",
	"is": "Icelandic", "it": "Italian", "ja": "Japanese", "ka": "Georgian", "ko": "Korean", "ku": "Kurdish", "la": "Latin",
	"lt": "Lithuanian", "lv": "Latvian", "mk": "Macedonian", "ms": "Malay", "mt": "Maltese", "nl": "Dutch", "nn": "Norwegian Nynorsk",
	"no": "Norwegian", "pl": "Polish", "pt": "Portuguese", "ro": "Romanian", "ru": "Russian", "sh": "Serbo-Croatian", "sk": "Slovak",
	"sl": "Slovene", "sq": "Albanian", "sr": "Serbian", "sv": "Swedish", "sw": "Swahili", "th": "Thai", "tl": "Tagalog",
	"tr": "Turkish", "uk": "Ukrainian", "ur": "Urdu", "vi": "Vietnamese", "zh": "Chinese",
}

type dictForm struct{ form, word, how, pos string }

// dictBuild gathers a dictionary's entries and forms, in any order.
type dictBuild struct {
	entries []DictEntry
	forms   []dictForm
}

func (b *dictBuild) add(e DictEntry) {
	e.W = strings.Join(strings.Fields(e.W), " ")
	if dictFold(e.W) == "" || len(e.S) == 0 {
		return
	}
	e.W = cut(e.W, 120)
	b.entries = append(b.entries, e)
}

func (b *dictBuild) form(form, word, how string) { b.formOf(form, word, how, "") }

// formOf is a form of one kind of word: "went" is go, the verb, not "it's my go".
func (b *dictBuild) formOf(form, word, how, pos string) {
	form = strings.TrimSpace(form)
	if form == "" || form == "-" || form == word || len(form) > 120 {
		return
	}
	b.forms = append(b.forms, dictForm{form, word, how, pos})
}

// write makes the pack. The same words give the same file.
func (b *dictBuild) write(w io.Writer, meta *DictMeta) error {
	if len(b.entries) == 0 {
		return errors.New("no words")
	}
	type item struct {
		key string
		e   *DictEntry
	}
	items := make([]item, 0, len(b.entries))
	for i := range b.entries {
		items = append(items, item{dictFold(b.entries[i].W), &b.entries[i]})
	}
	sort.SliceStable(items, func(i, j int) bool {
		if items[i].key != items[j].key {
			return items[i].key < items[j].key
		}
		return items[i].e.W < items[j].e.W
	})

	stamp := time.Date(2026, 1, 1, 0, 0, 0, 0, time.UTC)
	if t, err := time.Parse("2006-01-02", meta.Date); err == nil {
		stamp = t
	}
	zw := zip.NewWriter(w)
	put := func(name string, body []byte) error {
		f, err := zw.CreateHeader(&zip.FileHeader{Name: name, Method: zip.Deflate, Modified: stamp})
		if err == nil {
			_, err = f.Write(body)
		}
		return err
	}
	b36 := func(n int) string { return strconv.FormatInt(int64(n), 36) }

	refs := map[string][]string{} // key → its refs
	type place struct{ at, pos string }
	places := map[string][]place{} // a word as written → where its entries are
	words := map[string]bool{}
	var buf bytes.Buffer
	block, line := 0, 0
	flush := func() error {
		if buf.Len() == 0 {
			return nil
		}
		err := put("d/"+strconv.Itoa(block), buf.Bytes())
		buf.Reset()
		block, line = block+1, 0
		return err
	}
	for _, it := range items {
		j, err := json.Marshal(it.e)
		if err != nil {
			return err
		}
		if buf.Len() > 0 && buf.Len()+len(j) > dictBlockSize {
			if err := flush(); err != nil {
				return err
			}
		}
		at := b36(block) + ":" + b36(line)
		refs[it.key] = append(refs[it.key], at)
		places[it.e.W] = append(places[it.e.W], place{at, strings.SplitN(it.e.P, ",", 2)[0]})
		words[it.e.W] = true
		buf.Write(j)
		buf.WriteByte('\n')
		line++
	}
	if err := flush(); err != nil {
		return err
	}
	if block > dictMaxBlocks {
		return errors.New("too many blocks")
	}

	forms := map[string]bool{}
	seen := map[string]bool{}
	for _, f := range b.forms {
		key := dictFold(f.form)
		to := places[f.word]
		if key == "" || len(to) == 0 || key == dictFold(f.word) || len(refs[key]) >= 24 {
			continue
		}
		same := false
		for _, p := range to {
			same = same || f.pos != "" && p.pos == f.pos
		}
		for _, p := range to {
			at := p.at
			if same && p.pos != f.pos || seen[key+"\x00"+at] {
				continue
			}
			seen[key+"\x00"+at] = true
			ref := "~" + at
			if f.how != "" {
				ref += ":" + strings.ReplaceAll(cut(f.how, 40), " ", "_")
			}
			refs[key] = append(refs[key], ref)
		}
		forms[key] = true
	}

	keys := make([]string, 0, len(refs))
	for k := range refs {
		keys = append(keys, k)
	}
	sort.Strings(keys)
	first := []string{}
	n := 0
	buf.Reset()
	for i, k := range keys {
		if buf.Len() == 0 {
			first = append(first, k)
		}
		buf.WriteString(k + "\t" + strings.Join(refs[k], " ") + "\n")
		if buf.Len() >= dictBlockSize || i == len(keys)-1 {
			if err := put("k/"+strconv.Itoa(n), buf.Bytes()); err != nil {
				return err
			}
			buf.Reset()
			n++
		}
	}
	j, _ := json.Marshal(first)
	if err := put("keys.json", j); err != nil {
		return err
	}
	meta.Format, meta.Kind, meta.Words, meta.Forms = dictFormat, "dict", len(words), len(forms)
	meta.Size, meta.InstalledAt = 0, 0
	j, _ = json.Marshal(meta)
	if err := put("pack.json", j); err != nil {
		return err
	}
	return zw.Close()
}

// ---------------------------------------------------------------- Wiktionary

type wiktLine struct {
	Word     string `json:"word"`
	Pos      string `json:"pos"`
	PosTitle string `json:"pos_title"`
	LangCode string `json:"lang_code"`
	Tags     []string
	Sounds   []struct {
		IPA string `json:"ipa"`
	} `json:"sounds"`
	Forms []struct {
		Form   string   `json:"form"`
		Tags   []string `json:"tags"`
		Source string   `json:"source"`
	} `json:"forms"`
	Senses []struct {
		Glosses []string          `json:"glosses"`
		Tags    []string          `json:"tags"`
		RawTags []string          `json:"raw_tags"`
		Topics  []string          `json:"topics"`
		FormOf  []wiktWord        `json:"form_of"`
		AltOf   []wiktWord        `json:"alt_of"`
		Example []json.RawMessage `json:"examples"`
	} `json:"senses"`
}

type wiktWord struct {
	Word string `json:"word"`
}

var wiktPos = map[string]string{
	"adj": "adjective", "adv": "adverb", "prep": "preposition", "conj": "conjunction", "pron": "pronoun", "det": "determiner",
	"intj": "interjection", "num": "number", "name": "name", "noun": "noun", "verb": "verb", "phrase": "phrase", "prep_phrase": "phrase",
	"proverb": "proverb", "particle": "particle", "article": "article", "suffix": "suffix", "prefix": "prefix", "abbrev": "abbreviation",
	"contraction": "contraction", "character": "character", "symbol": "symbol", "adj_noun": "adjective", "postp": "postposition",
	"phraseologicalUnit": "phrase", "adv_phrase": "phrase", "affix": "affix", "infix": "infix", "interfix": "interfix", "classifier": "classifier",
	"root": "root", "punct": "punctuation", "combining_form": "combining form", "letter": "letter", "syllable": "syllable",
}

// what is worth saying before a meaning
var wiktShow = map[string]bool{"archaic": true, "obsolete": true, "dated": true, "historical": true, "rare": true, "slang": true,
	"informal": true, "colloquial": true, "formal": true, "literary": true, "poetic": true, "vulgar": true, "offensive": true, "derogatory": true,
	"figuratively": true, "euphemistic": true, "humorous": true, "dialectal": true, "regional": true, "UK": true, "US": true,
	"transitive": true, "intransitive": true, "reflexive": true, "uncountable": true}

// where a word or a meaning is at home. A Brazilian state says Brazil: "Goias"
// tells a reader in Europe less than that it isn't theirs.
var wiktPlace = map[string]string{"Brazil": "Brazil", "Northeast-Brazil": "Brazil", "Southern-Brazil": "Brazil", "North-Brazil": "Brazil",
	"Rio Grande do Sul": "Brazil", "Bahia": "Brazil", "Minas Gerais": "Brazil", "Rio de Janeiro": "Brazil", "Ceará": "Brazil",
	"Pernambuco": "Brazil", "Goias": "Brazil", "Amazonas": "Brazil", "Maranhão": "Brazil", "Pará": "Brazil", "Mato Grosso": "Brazil",
	"São Paulo": "Brazil", "Portugal": "Portugal", "Angola": "Angola", "Moçambique": "Mozambique", "Mozambique": "Mozambique",
	"Galicia": "Galicia", "Trás-os-Montes": "Trás-os-Montes", "Minho": "Minho", "Beira": "Beira", "As Beiras": "Beira",
	"Alentejo": "Alentejo", "Algarve": "Algarve", "Barroso": "Barroso"}

// what an edition says in its own language and Wiktextract hands on as it is
var wiktRaw = map[string]string{"gíria": "slang", "arcaísmo": "archaic", "regionalismo": "regional", "sentido figurado": "figuratively",
	"popular": "colloquial", "pejorative": "derogatory", "familiar": "colloquial"}

// senseLabel is what stands before a meaning: where it is at home, how it is
// used, or else its subject; three words at most.
func senseLabel(tags, raw, topics []string) string {
	var l []string
	add := func(s string) {
		if s != "" && len(l) < 3 && !hasStr(l, s) {
			l = append(l, s)
		}
	}
	all := append(append([]string{}, tags...), raw...)
	for _, t := range all {
		add(wiktPlace[t])
	}
	for _, t := range all {
		if wiktShow[t] {
			add(t)
		} else {
			add(wiktRaw[strings.ToLower(t)])
		}
	}
	if len(l) == 0 && len(topics) > 0 {
		add(strings.ReplaceAll(topics[0], "-", " "))
	}
	return strings.Join(l, ", ")
}

// tags of a form that are not a form of the word
var wiktSkipForm = map[string]bool{"romanization": true, "table-tags": true, "inflection-template": true, "class": true, "auxiliary": true,
	"multiword-construction": true, "canonical": true, "transliteration": true, "error-unknown-tag": true}

// the words for a form, in the order they are said
var wiktHow = []string{"first-person", "second-person", "third-person", "singular", "plural", "nominative", "genitive", "dative", "accusative",
	"vocative", "ablative", "instrumental", "locative", "masculine", "feminine", "neuter", "definite", "present", "past", "imperfect", "future",
	"conditional", "subjunctive", "imperative", "participle", "gerund", "infinitive", "comparative", "superlative", "diminutive", "alternative"}

func wiktFormName(tags []string) string {
	has := map[string]bool{}
	for _, t := range tags {
		has[t] = true
	}
	out := []string{}
	for _, t := range wiktHow {
		if has[t] {
			out = append(out, t)
		}
	}
	if len(out) > 4 {
		out = out[:4]
	}
	return strings.Join(out, " ")
}

// wiktionary reads one line of a Wiktextract file.
func (b *dictBuild) wiktionary(line []byte, lang string) error {
	var w wiktLine
	if err := json.Unmarshal(line, &w); err != nil {
		return err
	}
	if w.LangCode != lang || w.Word == "" {
		return nil
	}
	pos := wiktPos[w.Pos]
	if pos == "" {
		pos = strings.ToLower(strings.ReplaceAll(w.Pos, "_", " "))
	}
	// letters and signs explain themselves, badly
	if pos == "punctuation" || pos == "character" && utf8.RuneCountInString(w.Word) == 1 && unicode.In([]rune(w.Word)[0], unicode.Latin, unicode.Greek, unicode.Cyrillic) {
		return nil
	}
	e := DictEntry{W: w.Word, P: pos}
	for _, g := range []string{"masculine", "feminine", "neuter", "common-gender"} {
		if pos == "noun" && (hasStr(w.Tags, g) || len(w.Senses) > 0 && hasStr(w.Senses[0].Tags, g)) {
			e.P += ", " + strings.TrimSuffix(g, "-gender")
			break
		}
	}
	for _, s := range w.Sounds {
		if s.IPA != "" && len(s.IPA) <= 60 {
			e.I = s.IPA
			break
		}
	}
	seen := map[string]bool{}
	for _, s := range w.Senses {
		of := append(append([]wiktWord{}, s.FormOf...), s.AltOf...)
		if len(of) > 0 && of[0].Word != "" {
			how := wiktFormName(s.Tags)
			if how == "" && len(s.AltOf) > 0 {
				how = "alternative"
			}
			for _, o := range of {
				b.formOf(w.Word, o.Word, how, pos)
			}
			continue
		}
		if len(s.Glosses) == 0 || len(e.S) >= 20 {
			continue
		}
		g := strings.Join(strings.Fields(s.Glosses[len(s.Glosses)-1]), " ")
		if g == "" || seen[g] {
			continue
		}
		seen[g] = true
		d := DictSense{G: cut(g, 500)}
		d.L = senseLabel(s.Tags, s.RawTags, s.Topics)
		if len(e.S) < 4 {
			for _, raw := range s.Example {
				var x struct {
					Text        string `json:"text"`
					English     string `json:"english"`
					Translation string `json:"translation"`
				}
				if json.Unmarshal(raw, &x) != nil || x.Text == "" || len(x.Text) > 200 {
					continue
				}
				d.X = strings.Join(strings.Fields(x.Text), " ")
				if t := x.Translation + x.English; t != "" && x.Translation != x.English && len(t) <= 200 {
					d.X += " (" + strings.Join(strings.Fields(t), " ") + ")"
				}
				break
			}
		}
		e.S = append(e.S, d)
	}
	if len(e.S) == 0 {
		return nil
	}
	var show []string
	for _, f := range w.Forms {
		skip := f.Form == "" || f.Form == "-" || f.Form == w.Word
		for _, t := range f.Tags {
			skip = skip || wiktSkipForm[t]
		}
		// "avrei andato": the parts are words of their own
		if skip || strings.Contains(f.Form, " ") && !strings.Contains(w.Word, " ") {
			continue
		}
		how := wiktFormName(f.Tags)
		b.formOf(f.Form, w.Word, how, pos)
		if f.Source == "" && how != "" && how != "alternative" && len(show) < 4 {
			show = append(show, how+" "+f.Form)
		}
	}
	e.F = strings.Join(show, ", ")
	b.add(e)
	return nil
}

func hasStr(l []string, s string) bool {
	for _, x := range l {
		if x == s {
			return true
		}
	}
	return false
}

func (b *dictBuild) wiktionaryFile(r io.Reader, lang string, logf func(string, ...any)) error {
	br := bufio.NewReaderSize(r, 1<<20)
	bad, n := 0, 0
	for {
		line, err := br.ReadBytes('\n')
		if len(bytes.TrimSpace(line)) > 0 {
			n++
			// most lines of a whole edition are other languages: don't parse them
			if bytes.Contains(line, []byte(`"lang_code": "`+lang+`"`)) || bytes.Contains(line, []byte(`"lang_code":"`+lang+`"`)) {
				if b.wiktionary(line, lang) != nil {
					bad++
				}
			}
			if n%500000 == 0 && logf != nil {
				logf("%d lines, %d entries, %d forms", n, len(b.entries), len(b.forms))
			}
		}
		if err == io.EOF {
			break
		}
		if err != nil {
			return err
		}
	}
	if bad > 0 && logf != nil {
		logf("%d lines could not be read", bad)
	}
	return nil
}

// ---------------------------------------------------------------- WordNet

// wordnet reads the classic database files: data.<pos> holds the meanings
// ("| gloss; "example"" after the words), <pos>.exc the irregular forms.
func (b *dictBuild) wordnet(files map[string][]byte) error {
	type key struct{ w, p string }
	at := map[key]int{}
	names := map[string]string{"noun": "noun", "verb": "verb", "adj": "adjective", "adv": "adverb"}
	order := []string{"noun", "verb", "adj", "adv"}
	var found []DictEntry
	for _, pos := range order {
		data := files["data."+pos]
		if data == nil {
			return fmt.Errorf("data.%s is missing", pos)
		}
		senses := map[string]DictSense{} // offset → meaning
		words := map[string]map[string]string{}
		for _, line := range strings.Split(string(data), "\n") {
			bar := strings.Index(line, "| ")
			f := strings.Fields(line)
			if strings.HasPrefix(line, " ") || bar < 0 || len(f) < 6 {
				continue
			}
			n, err := strconv.ParseInt(f[3], 16, 32)
			if err != nil || len(f) < 4+2*int(n) {
				continue
			}
			gloss := strings.TrimSpace(line[bar+2:])
			s := DictSense{G: gloss}
			if i := strings.Index(gloss, `; "`); i > 0 {
				s.G = gloss[:i]
				x := gloss[i+3:]
				if j := strings.IndexByte(x, '"'); j > 0 {
					s.X = x[:j]
				}
			}
			senses[f[0]] = s
			as := map[string]string{}
			for i := 0; i < int(n); i++ {
				w := f[4+2*i]
				if j := strings.IndexByte(w, '('); j > 0 {
					w = w[:j]
				}
				as[strings.ToLower(w)] = strings.ReplaceAll(w, "_", " ")
			}
			words[f[0]] = as
		}
		// index.<pos> puts a word's meanings in the order of their use
		idx := files["index."+pos]
		if idx == nil {
			return fmt.Errorf("index.%s is missing", pos)
		}
		for _, line := range strings.Split(string(idx), "\n") {
			f := strings.Fields(line)
			if strings.HasPrefix(line, " ") || len(f) < 6 {
				continue
			}
			n, _ := strconv.Atoi(f[2])
			if n <= 0 || len(f) < n {
				continue
			}
			e := DictEntry{P: names[pos]}
			for _, off := range f[len(f)-n:] {
				if s, ok := senses[off]; ok && len(e.S) < 20 {
					if e.W == "" {
						e.W = words[off][f[0]]
					}
					e.S = append(e.S, s)
				}
			}
			if e.W == "" {
				e.W = strings.ReplaceAll(f[0], "_", " ")
			}
			if len(e.S) > 0 {
				at[key{e.W, pos}] = n
				found = append(found, e)
			}
		}
	}
	// "run" is first of all a verb (41 meanings) and only then a score in
	// baseball (16): the kind of word with the most meanings comes first. As
	// many: the adjective, for "better" and "left".
	rank := func(e DictEntry) int {
		for p, n := range names {
			if n == e.P {
				r := 2 * at[key{e.W, p}]
				if p == "adj" {
					r++
				}
				return r
			}
		}
		return 0
	}
	sort.SliceStable(found, func(i, j int) bool {
		if a, b := strings.ToLower(found[i].W), strings.ToLower(found[j].W); a != b {
			return a < b
		}
		return rank(found[i]) > rank(found[j])
	})
	for _, e := range found {
		b.add(e)
	}
	for _, pos := range order {
		for _, line := range strings.Split(string(files[pos+".exc"]), "\n") {
			f := strings.Fields(line)
			if len(f) < 2 {
				continue
			}
			for _, w := range f[1:] {
				b.formOf(strings.ReplaceAll(f[0], "_", " "), strings.ReplaceAll(w, "_", " "), "", names[pos])
			}
		}
	}
	// the regular forms, by the rules: houses, tried, stopping, biggest
	short := map[string]string{}
	for p, n := range names {
		short[n] = p
	}
	for _, e := range found { // in their order: the same words give the same file
		k := key{e.W, short[e.P]}
		if strings.ContainsAny(k.w, " -'.0123456789") || strings.ToLower(k.w) != k.w || len(k.w) < 3 {
			continue
		}
		for _, f := range englishForms(k.w, k.p) {
			b.formOf(f[0], k.w, f[1], names[k.p])
		}
	}
	return nil
}

// englishForms is the regular forms of an English word.
func englishForms(w, pos string) [][2]string {
	last, prev := w[len(w)-1], w[len(w)-2]
	vowel := func(c byte) bool { return strings.IndexByte("aeiou", c) >= 0 }
	y := last == 'y' && !vowel(prev)
	hiss := strings.HasSuffix(w, "s") || strings.HasSuffix(w, "x") || strings.HasSuffix(w, "z") || strings.HasSuffix(w, "ch") || strings.HasSuffix(w, "sh")
	s := w + "s"
	if y {
		s = w[:len(w)-1] + "ies"
	} else if hiss {
		s = w + "es"
	}
	// one short syllable doubles its last letter: stop, stopped
	syl := 0
	for i := 0; i < len(w); i++ {
		if (vowel(w[i]) || w[i] == 'y' && i > 0) && (i == 0 || !vowel(w[i-1])) {
			syl++
		}
	}
	double := syl == 1 && !vowel(last) && vowel(prev) && len(w) >= 3 && !vowel(w[len(w)-3]) && strings.IndexByte("wxy", last) < 0
	stem := func(end string) string {
		switch {
		case y && end[0] == 'e':
			return w[:len(w)-1] + "i" + end
		case last == 'e' && end[0] == 'e':
			return w + end[1:]
		case last == 'e' && prev != 'e' && prev != 'o' && end == "ing":
			return w[:len(w)-1] + end
		case double:
			return w + string(last) + end
		}
		return w + end
	}
	switch pos {
	case "noun":
		return [][2]string{{s, "plural"}}
	case "verb":
		return [][2]string{{s, "third-person"}, {stem("ed"), "past"}, {stem("ing"), "present participle"}}
	case "adj":
		if syl == 1 || y && syl == 2 {
			return [][2]string{{stem("er"), "comparative"}, {stem("est"), "superlative"}}
		}
	}
	return nil
}

// ---------------------------------------------------------------- FreeDict

type teiSense struct {
	Cits []struct {
		Type   string   `xml:"type,attr"`
		Quotes []string `xml:"quote"`
		Orths  []string `xml:"form>orth"`
		Cits   []struct {
			Quotes []string `xml:"quote"`
		} `xml:"cit"`
	} `xml:"cit"`
	Defs   []string   `xml:"def"`
	Usg    []string   `xml:"usg"`
	Senses []teiSense `xml:"sense"`
}

type teiEntry struct {
	Forms []struct {
		Orths []string `xml:"orth"`
		Prons []string `xml:"pron"`
		Forms []struct {
			Type  string   `xml:"type,attr"`
			Orths []string `xml:"orth"`
		} `xml:"form"`
		Type string `xml:"type,attr"`
	} `xml:"form"`
	Gram struct {
		Pos []string `xml:"pos"`
		Gen []string `xml:"gen"`
	} `xml:"gramGrp"`
	Senses []teiSense `xml:"sense"`
}

var teiPos = map[string]string{"n": "noun", "v": "verb", "adj": "adjective", "adv": "adverb", "prep": "preposition", "conj": "conjunction",
	"pron": "pronoun", "int": "interjection", "num": "number", "pn": "name", "vt": "verb", "vi": "verb", "art": "article",
	"s": "noun"} // substantivo: English to Portuguese

func (b *dictBuild) freedict(r io.Reader) error {
	dec := xml.NewDecoder(r)
	dec.Strict = false
	dec.Entity = xml.HTMLEntity
	one := func(s string) string { return strings.Join(strings.Fields(s), " ") }
	for {
		t, err := dec.Token()
		if err == io.EOF {
			return nil
		}
		if err != nil {
			return err
		}
		st, ok := t.(xml.StartElement)
		if !ok || st.Name.Local != "entry" {
			continue
		}
		var x teiEntry
		if err := dec.DecodeElement(&x, &st); err != nil {
			return err
		}
		e := DictEntry{}
		var more []string
		for _, f := range x.Forms {
			for _, o := range f.Orths {
				if o = one(o); o == "" {
					continue
				}
				if e.W == "" && f.Type != "infl" {
					e.W = o
				} else {
					more = append(more, o)
				}
			}
			if len(f.Prons) > 0 && e.I == "" {
				e.I = strings.Trim(one(f.Prons[0]), "/[] ")
				if e.I != "" {
					e.I = "/" + e.I + "/"
				}
			}
			for _, g := range f.Forms {
				for _, o := range g.Orths {
					more = append(more, one(o))
				}
			}
		}
		if len(x.Gram.Pos) > 0 {
			p := strings.Trim(one(x.Gram.Pos[0]), "().,") // "vi)"
			if teiPos[p] != "" {
				p = teiPos[p]
			}
			e.P = p
			if len(x.Gram.Gen) > 0 {
				g := one(x.Gram.Gen[0])
				if n := map[string]string{"m": "masculine", "masc": "masculine", "f": "feminine", "fem": "feminine", "n": "neuter", "neut": "neuter"}[g]; n != "" {
					g = n
				}
				e.P = strings.TrimPrefix(e.P+", "+g, ", ")
			}
		}
		seen := map[string]bool{}
		var walk func(l []teiSense)
		walk = func(l []teiSense) {
			for _, s := range l {
				var g []string
				d := DictSense{}
				for _, c := range s.Cits {
					for _, q := range append(append([]string{}, c.Quotes...), c.Orths...) {
						if q = one(q); q == "" {
							continue
						}
						if c.Type == "example" {
							if d.X == "" && len(q) <= 200 {
								d.X = q
								if len(c.Cits) > 0 && len(c.Cits[0].Quotes) > 0 {
									d.X += " (" + one(c.Cits[0].Quotes[0]) + ")"
								}
							}
						} else if !hasStr(g, q) {
							g = append(g, q)
						}
					}
				}
				for _, q := range s.Defs {
					if q = one(q); q != "" {
						if len(g) == 0 {
							g = append(g, q)
						} else if d.L == "" && len(q) <= 80 {
							d.L = q
						}
					}
				}
				if len(s.Usg) > 0 && d.L == "" {
					d.L = cut(one(s.Usg[0]), 60)
				}
				if d.G = cut(strings.Join(g, ", "), 500); d.G != "" && !seen[d.G] && len(e.S) < 20 {
					seen[d.G] = true
					e.S = append(e.S, d)
				}
				walk(s.Senses)
			}
		}
		walk(x.Senses)
		b.add(e)
		for _, o := range more {
			b.form(o, e.W, "")
		}
	}
}

// ---------------------------------------------------------------- the command

func dictPackMain(args []string) error {
	fl := flag.NewFlagSet("dictpack", flag.ContinueOnError)
	kind := fl.String("type", "wiktionary", "wiktionary, wordnet or freedict (or sample: the self-test's small ones, with their list)")
	in := fl.String("in", "", "the source: a file (or, for wordnet, a zip or a folder)")
	from := fl.String("from", "", "the language of the words (it, el, grc)")
	to := fl.String("to", "", "the language they are explained in")
	id := fl.String("id", "", "the pack's id (made from its languages when left out)")
	name := fl.String("name", "", "its name (the same)")
	date := fl.String("date", "", "the date of the source, YYYY-MM-DD")
	source := fl.String("source", "", "where the words come from")
	license := fl.String("license", "", "their licence")
	out := fl.String("out", ".", "the folder for the pack")
	if err := fl.Parse(args); err != nil {
		return err
	}
	if *kind == "sample" {
		return dictWriteSamples(*out)
	}
	if *in == "" || dictLang(*from) != *from || dictLang(*to) != *to || *from == "" || *to == "" {
		return errors.New("say -in <file> -from <language> -to <language>")
	}
	if _, err := time.Parse("2006-01-02", *date); err != nil {
		return errors.New("say -date YYYY-MM-DD, the date of the source")
	}
	logf := func(f string, a ...any) { fmt.Fprintf(os.Stderr, f+"\n", a...) }
	b := &dictBuild{}
	switch *kind {
	case "wiktionary":
		f, err := os.Open(*in)
		if err != nil {
			return err
		}
		defer f.Close()
		var r io.Reader = f
		if strings.HasSuffix(*in, ".gz") {
			if r, err = gzip.NewReader(bufio.NewReaderSize(f, 1<<20)); err != nil {
				return err
			}
		}
		if err := b.wiktionaryFile(r, *from, logf); err != nil {
			return err
		}
		if *source == "" {
			*source = "Wiktionary, extracted by kaikki.org"
		}
		if *license == "" {
			*license = "CC BY-SA 4.0"
		}
	case "wordnet":
		files, err := dictSourceFiles(*in)
		if err != nil {
			return err
		}
		if err := b.wordnet(files); err != nil {
			return err
		}
		if *source == "" {
			*source = "Open English WordNet"
		}
		if *license == "" {
			*license = "CC BY 4.0"
		}
	case "freedict":
		f, err := os.Open(*in)
		if err != nil {
			return err
		}
		defer f.Close()
		if err := b.freedict(bufio.NewReaderSize(f, 1<<20)); err != nil {
			return err
		}
		if *source == "" {
			*source = "FreeDict"
		}
		if *license == "" {
			return errors.New("say -license: every FreeDict dictionary has its own (the .tei file's <availability>)")
		}
	default:
		return fmt.Errorf("no such type: %s", *kind)
	}

	fn, tn := dictNames[*from], dictNames[*to]
	if fn == "" || tn == "" {
		return fmt.Errorf("dictNames has no name for %s or %s", *from, *to)
	}
	if *name == "" {
		*name = fn + " to " + tn
		if *from == *to {
			*name = fn
		}
	}
	if *id == "" {
		*id = "dict." + *from + "." + *to + "." + *kind
	}
	if !validID(*id) {
		return fmt.Errorf("not an id: %s", *id)
	}
	meta := &DictMeta{ID: *id, Name: *name, From: *from, To: *to, FromName: fn, ToName: tn, Version: strings.ReplaceAll(*date, "-", "."),
		Date: *date, Source: *source, License: *license}
	if err := os.MkdirAll(*out, 0o755); err != nil {
		return err
	}
	var file bytes.Buffer
	if err := b.write(&file, meta); err != nil {
		return err
	}
	dst := filepath.Join(*out, *id+".zip")
	if err := os.WriteFile(dst, file.Bytes(), 0o644); err != nil {
		return err
	}
	pk, err := openDictPack(dst)
	if err != nil {
		return fmt.Errorf("the pack made can't be read: %w", err)
	}
	_ = pk.zr.Close()
	sum := sha256.Sum256(file.Bytes())
	o := DictOffer{DictMeta: *meta, Download: *id + ".zip", Sha256: hex.EncodeToString(sum[:])}
	o.Size = int64(file.Len())
	j, _ := json.MarshalIndent(o, "", "  ")
	if err := os.WriteFile(filepath.Join(*out, *id+".dict.json"), j, 0o644); err != nil {
		return err
	}
	logf("%s: %d words, %d forms, %.1f MB", dst, meta.Words, meta.Forms, float64(o.Size)/(1<<20))
	return nil
}

// dictSourceFiles is the files of a zip or a folder, by their bare names.
func dictSourceFiles(in string) (map[string][]byte, error) {
	out := map[string][]byte{}
	if st, err := os.Stat(in); err != nil {
		return nil, err
	} else if st.IsDir() {
		ents, _ := os.ReadDir(in)
		for _, e := range ents {
			if !e.IsDir() {
				if b, err := os.ReadFile(filepath.Join(in, e.Name())); err == nil {
					out[e.Name()] = b
				}
			}
		}
		return out, nil
	}
	zr, err := zip.OpenReader(in)
	if err != nil {
		return nil, err
	}
	defer zr.Close()
	for _, f := range zr.File {
		if b, err := dictRead(f, 200<<20); err == nil && !strings.HasSuffix(f.Name, "/") {
			out[path.Base(f.Name)] = b
		}
	}
	return out, nil
}

// dictListMain puts a folder's *.dict.json together into dictionaries.json.
func dictListMain(args []string) error {
	if len(args) != 1 {
		return errors.New("say the folder with the packs")
	}
	found, _ := filepath.Glob(filepath.Join(args[0], "*.dict.json"))
	sort.Strings(found)
	c := map[string]any{"updated": time.Now().UTC().Format("2006-01-02")}
	list := []json.RawMessage{}
	for _, f := range found {
		b, err := os.ReadFile(f)
		if err != nil {
			return err
		}
		list = append(list, b)
	}
	c["packs"] = list
	b, err := json.MarshalIndent(c, "", " ")
	if err != nil {
		return err
	}
	fmt.Fprintf(os.Stderr, "%d dictionaries\n", len(list))
	return os.WriteFile(filepath.Join(args[0], "dictionaries.json"), b, 0o644)
}
