package main

// Dictionaries: packs kept on the Kindle, for looking words up with Wi-Fi off,
// and Wiktionary itself when no pack has the word (dict_online.go).
//
// A pack is one zip that is never unpacked and never read whole: the Kindle
// has 474 MB of memory, and a large language has a million words. Its words
// lie sorted in blocks of about 48 KB; only the first word of each block is
// kept in memory, so a look-up reads one block of words and the blocks its
// entries are in.
//
//	pack.json   {format: 1, kind: "dict", id, name, from, to, fromName, toName,
//	             version, date, words, forms, source, license}
//	keys.json   ["the first key of k/0", "the first key of k/1", …]
//	k/<n>       lines "key TAB refs", sorted by key. A key is a word without
//	            capitals and accents (dictFold). A ref "b:i" is line i of d/b;
//	            "~b:i:past" says the key is a form ("ran") of that entry ("run").
//	            Numbers are in base 36.
//	d/<n>       lines of JSON, one DictEntry each, in the order of their keys
//
// Packs live in packs/dict/<id>.zip, beside Wikipedia's: not in data/ (backups
// stay small) and not in cache/ (never trimmed). `kosd dictpack` makes them on
// a computer (dict_build.go). A list of what can be downloaded, dictionaries.json,
// lies where the packs do (setting dict.catalog).
//
//	GET  /api/dict                    {packs, jobs, freeMB, catalog: is there a list to ask}
//	GET  /api/dict/lookup?q=&lang=    {q, results: [{pack, name, from, to, entries}], packs}
//	GET  /api/dict/suggest?q=         {words: [{w, from}]}
//	GET  /api/dict/word?q=&at=&lang=  {from, to}: the longest word of the text over its
//	                                  letter at (Chinese, Japanese and Thai have no spaces)
//	GET  /api/dict/online?q=&lang=    the same as lookup, from Wiktionary
//	GET  /api/dict/catalog[?refresh=1] {packs: [entry + installed, update], updated}
//	POST /api/dict/install {id}       starts a download (event "dict")
//	POST /api/dict/stop {id}          stops it, or puts a failed one away
//	POST /api/dict/remove {id}

import (
	"archive/zip"
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"log"
	"net/http"
	"net/url"
	"os"
	"path/filepath"
	"regexp"
	"sort"
	"strconv"
	"strings"
	"sync"
	"time"
	"unicode"
	"unicode/utf16"

	"golang.org/x/text/unicode/norm"
)

const (
	dictFormat    = 1
	dictMaxSize   = 400 << 20 // a pack's file
	dictMaxBlock  = 1 << 20   // one block, unpacked
	dictMaxBlocks = 60000
	dictIdle      = 3 * time.Minute // a pack nobody asks is closed again
	dictKeepSome  = 12              // blocks kept in memory between two look-ups
	dictMaxHits   = 14              // entries a pack answers with
	dictParallel  = 2               // downloads at a time; the others wait
)

// DictMeta is a pack's pack.json; Size and InstalledAt are added when packs
// are listed.
type DictMeta struct {
	Format      int    `json:"format"`
	Kind        string `json:"kind"`
	ID          string `json:"id"`
	Name        string `json:"name"`
	From        string `json:"from"` // the language of its words
	To          string `json:"to"`   // the language it explains them in
	FromName    string `json:"fromName,omitempty"`
	ToName      string `json:"toName,omitempty"`
	Version     string `json:"version"`
	Date        string `json:"date"` // of its source
	Words       int    `json:"words"`
	Forms       int    `json:"forms,omitempty"`
	Source      string `json:"source,omitempty"`
	License     string `json:"license,omitempty"`
	Size        int64  `json:"size,omitempty"`
	InstalledAt int64  `json:"installedAt,omitempty"`
}

type DictSense struct {
	G string `json:"g"`           // the meaning
	L string `json:"l,omitempty"` // a label: "informal", "music"
	X string `json:"x,omitempty"` // an example
	R string `json:"r,omitempty"` // the word it only points to ("simple past of run")
}

type DictEntry struct {
	W  string      `json:"w"`
	P  string      `json:"p,omitempty"` // noun, verb…
	I  string      `json:"i,omitempty"` // how it is said (IPA)
	F  string      `json:"f,omitempty"` // its main forms: "plural houses"
	S  []DictSense `json:"s"`
	Of string      `json:"of,omitempty"` // set when the word asked for is a form of this one: "past", or "form"
}

type DictResult struct {
	Pack     string      `json:"pack"` // "" from Wiktionary
	Name     string      `json:"name"`
	From     string      `json:"from"`
	To       string      `json:"to"`
	FromName string      `json:"fromName,omitempty"`
	Entries  []DictEntry `json:"entries"`
}

type dictRef struct {
	block, line int
	form        string // "" for the word itself
}

type dictPack struct {
	meta  DictMeta
	path  string
	zr    *zip.ReadCloser
	keys  []*zip.File
	data  []*zip.File
	first []string
	used  time.Time
}

// ---------------------------------------------------------------- keys

// dictMark says whether a mark is left out of a key: accents on Latin, Greek
// and Cyrillic letters, and the vowel marks of Arabic and Hebrew. In other
// scripts (Hindi, Thai, Japanese) such marks are letters of their own.
func dictMark(r rune) bool {
	return r >= 0x300 && r <= 0x36F || r >= 0x591 && r <= 0x5C7 || r >= 0x64B && r <= 0x652 || r == 0x670 || r == 0xAD || r == 0x200C || r == 0x200D
}

// dictFold is a word's key: lower case, without accents, one space between
// words, a plain apostrophe.
func dictFold(s string) string {
	var b strings.Builder
	space := false
	for _, r := range norm.NFD.String(s) {
		switch {
		case dictMark(r):
			continue
		case unicode.IsSpace(r) || r == '_':
			space = b.Len() > 0
			continue
		case unicode.IsControl(r):
			continue
		case r == '\u2019' || r == '\u2018' || r == '\u02BC' || r == '`' || r == '\u00B4':
			r = '\''
		case r == '\u2010' || r == '\u2011':
			r = '-'
		case r == '\u0131': // a dotless i
			r = 'i'
		case r == 'ς':
			r = 'σ'
		case r == 'ß':
			if space {
				b.WriteByte(' ')
				space = false
			}
			b.WriteString("ss")
			continue
		}
		if space {
			b.WriteByte(' ')
			space = false
		}
		b.WriteRune(unicode.ToLower(r))
	}
	return norm.NFC.String(b.String())
}

// dictClean takes the marks of the sentence off a word or a phrase.
func dictClean(s string) string {
	s = strings.Join(strings.Fields(strings.ReplaceAll(s, "\u00AD", "")), " ")
	return strings.TrimFunc(s, func(r rune) bool { return unicode.IsPunct(r) || unicode.IsSymbol(r) || unicode.IsSpace(r) })
}

// dictTries is what to look for, in order: the words as they are, then
// without what hangs on them (the boy's, l'amico).
func dictTries(q string) []string {
	out := []string{}
	seen := map[string]bool{}
	add := func(s string) {
		if f := dictFold(dictClean(s)); f != "" && !seen[f] {
			seen[f] = true
			out = append(out, f)
		}
	}
	add(q)
	f := dictFold(dictClean(q))
	if strings.HasSuffix(f, "'s") {
		add(strings.TrimSuffix(f, "'s"))
	} else if i := strings.IndexByte(f, '\''); i > 0 && !strings.Contains(f, " ") {
		switch end := f[i+1:]; end {
		case "t": // "don't" is under "do", not under "t"
			if w := map[string]string{"won": "will", "can": "can", "shan": "shall"}[f[:i]]; w != "" {
				add(w)
			} else {
				add(strings.TrimSuffix(f[:i], "n"))
			}
		case "ll", "re", "ve", "d", "m":
			add(f[:i])
		default: // "l'amico", "d'água"
			if i <= 6 {
				add(end)
			}
		}
	}
	if strings.Contains(f, "-") {
		add(strings.ReplaceAll(f, "-", " "))
		add(strings.ReplaceAll(f, "-", ""))
	}
	return out
}

// dictStems is what an English word may be a form of, for a dictionary that
// has no list of forms: houses → house, tried → try, bigger → big.
func dictStems(w string) []string {
	out := []string{}
	cut := func(end, put string, min int) {
		if strings.HasSuffix(w, end) && len(w)-len(end) >= min {
			out = append(out, w[:len(w)-len(end)]+put)
		}
	}
	double := func(end string) {
		s := strings.TrimSuffix(w, end)
		if n := len(s); s != w && n >= 3 && s[n-1] == s[n-2] && !strings.ContainsRune("aeiou", rune(s[n-1])) {
			out = append(out, s[:n-1])
		}
	}
	cut("ies", "y", 2)
	cut("ves", "f", 2)
	cut("ves", "fe", 2)
	cut("es", "", 2)
	cut("s", "", 2)
	for _, e := range []string{"ed", "ing", "er", "est"} {
		double(e)
		cut("i"+e, "y", 2)
		cut(e, "", 3)
		cut(e, "e", 2)
	}
	cut("ly", "", 3)
	return out
}

// ---------------------------------------------------------------- a pack

var dictLangRe = regexp.MustCompile(`^[a-z]{2,3}(-[a-z]{2,8}){0,2}$`)

// dictLang reads a language as a book or a page names it ("en-GB" → "en").
func dictLang(s string) string {
	s = strings.ToLower(strings.TrimSpace(strings.ReplaceAll(s, "_", "-")))
	if i := strings.IndexByte(s, '-'); i > 0 {
		s = s[:i]
	}
	if !dictLangRe.MatchString(s) {
		return ""
	}
	return s
}

func openDictPack(path string) (*dictPack, error) {
	zr, err := zip.OpenReader(path)
	if err != nil {
		return nil, errors.New("This isn’t a dictionary (not a zip file).")
	}
	pk := &dictPack{path: path, zr: zr, used: time.Now()}
	ok := false
	defer func() {
		if !ok {
			_ = zr.Close()
		}
	}()
	if len(zr.File) > 2*dictMaxBlocks+2 {
		return nil, errors.New("This dictionary holds too many files.")
	}
	var info, keys *zip.File
	put := func(list *[]*zip.File, name string, f *zip.File) error {
		n, err := strconv.Atoi(name)
		if err != nil || n != len(*list) || f.UncompressedSize64 > dictMaxBlock {
			return errors.New("This dictionary’s blocks are damaged.")
		}
		*list = append(*list, f)
		return nil
	}
	for _, f := range zr.File {
		var err error
		switch {
		case f.Name == "pack.json":
			info = f
		case f.Name == "keys.json":
			keys = f
		case strings.HasPrefix(f.Name, "k/"):
			err = put(&pk.keys, f.Name[2:], f)
		case strings.HasPrefix(f.Name, "d/"):
			err = put(&pk.data, f.Name[2:], f)
		}
		if err != nil {
			return nil, err
		}
	}
	b, err := dictRead(info, 1<<20)
	if err != nil || json.Unmarshal(b, &pk.meta) != nil || pk.meta.Kind != "dict" {
		return nil, errors.New("This isn’t a dictionary (no pack.json).")
	}
	m := &pk.meta
	if m.Format != dictFormat {
		return nil, fmt.Errorf("This dictionary is of a kind this KindleOS can’t read (format %d).", m.Format)
	}
	if !validID(m.ID) || dictLang(m.From) != m.From || dictLang(m.To) != m.To || m.From == "" || m.To == "" {
		return nil, errors.New("This dictionary doesn’t say what it is.")
	}
	b, err = dictRead(keys, 8<<20)
	if err != nil || json.Unmarshal(b, &pk.first) != nil || len(pk.first) == 0 || len(pk.first) != len(pk.keys) || len(pk.data) == 0 {
		return nil, errors.New("This dictionary has no list of its words.")
	}
	if !sort.StringsAreSorted(pk.first) {
		return nil, errors.New("This dictionary’s words are out of order.")
	}
	m.Name = cut(strings.TrimSpace(m.Name), 80)
	if m.Name == "" {
		m.Name = "Dictionary"
	}
	m.FromName, m.ToName = cut(m.FromName, 40), cut(m.ToName, 40)
	ok = true
	return pk, nil
}

func dictRead(f *zip.File, limit int64) ([]byte, error) {
	if f == nil {
		return nil, os.ErrNotExist
	}
	rc, err := f.Open()
	if err != nil {
		return nil, err
	}
	defer rc.Close()
	b, err := io.ReadAll(io.LimitReader(rc, limit+1))
	if err == nil && int64(len(b)) > limit {
		err = errors.New("too large")
	}
	return b, err
}

// ---------------------------------------------------------------- all of them

type dictJob struct {
	ID     string `json:"id"`
	Name   string `json:"name"`
	State  string `json:"state"` // waiting | getting | checking | failed
	Done   int64  `json:"done"`
	Total  int64  `json:"total"`
	Error  string `json:"error,omitempty"`
	cancel context.CancelFunc
}

type dictBlock struct {
	key string
	b   []byte
}

// Dicts keeps the packs, their downloads and the list of what there is.
type Dicts struct {
	k      *Kernel
	mu     sync.Mutex
	metas  map[string]*DictMeta // every pack on the Kindle
	open   map[string]*dictPack // those in use now
	loaded bool
	blocks []dictBlock // the last ones read, newest last
	timer  *time.Timer
	client *http.Client

	jobMu sync.Mutex
	jobs  []*dictJob
	slots chan struct{}

	catMu sync.Mutex
	cat   *DictCatalog
	catAt time.Time
}

func NewDicts(k *Kernel) *Dicts {
	return &Dicts{k: k, metas: map[string]*DictMeta{}, open: map[string]*dictPack{}, client: packClient(), slots: make(chan struct{}, dictParallel)}
}

func (d *Dicts) dir() string           { return filepath.Join(d.k.Root, "packs", "dict") }
func (d *Dicts) file(id string) string { return filepath.Join(d.dir(), id+".zip") }
func (d *Dicts) cache(p ...string) string {
	return filepath.Join(append([]string{d.k.Root, "cache", "dict"}, p...)...)
}

// load reads what each pack says of itself, once. The caller holds mu.
func (d *Dicts) load() {
	if d.loaded {
		return
	}
	d.loaded = true
	ents, _ := os.ReadDir(d.dir())
	for _, e := range ents {
		n := e.Name()
		if strings.HasSuffix(n, ".part") {
			_ = os.Remove(filepath.Join(d.dir(), n)) // a download kosd didn't live to finish
			continue
		}
		if e.IsDir() || !strings.HasSuffix(n, ".zip") {
			continue
		}
		pk, err := openDictPack(filepath.Join(d.dir(), n))
		if err != nil {
			log.Printf("dict: %s left out: %v", n, err)
			continue
		}
		_ = pk.zr.Close()
		if pk.meta.ID == strings.TrimSuffix(n, ".zip") {
			d.note(pk)
		}
	}
}

func (d *Dicts) note(pk *dictPack) {
	m := pk.meta
	if info, err := os.Stat(d.file(m.ID)); err == nil {
		m.Size, m.InstalledAt = info.Size(), info.ModTime().UnixMilli()
	}
	d.metas[m.ID] = &m
}

// pack opens a pack for a look-up; it is closed again when nobody has asked
// anything for a while. The caller holds mu.
func (d *Dicts) pack(id string) *dictPack {
	if pk := d.open[id]; pk != nil {
		pk.used = time.Now()
		return pk
	}
	if d.metas[id] == nil {
		return nil
	}
	pk, err := openDictPack(d.file(id))
	if err != nil {
		log.Printf("dict: %s: %v", id, err)
		return nil
	}
	d.open[id] = pk
	if d.timer == nil {
		d.timer = time.AfterFunc(dictIdle, d.idle)
	}
	return pk
}

func (d *Dicts) idle() {
	d.mu.Lock()
	defer d.mu.Unlock()
	for id, pk := range d.open {
		if time.Since(pk.used) >= dictIdle-time.Second {
			d.shut(id)
		}
	}
	d.timer = nil
	if len(d.open) > 0 {
		d.timer = time.AfterFunc(dictIdle, d.idle)
	} else {
		d.blocks = nil
	}
}

func (d *Dicts) shut(id string) {
	if pk := d.open[id]; pk != nil {
		_ = pk.zr.Close()
		delete(d.open, id)
	}
	kept := d.blocks[:0]
	for _, b := range d.blocks {
		if !strings.HasPrefix(b.key, id+"/") {
			kept = append(kept, b)
		}
	}
	d.blocks = kept
}

// Close stops the downloads and lets go of every file (a sandbox that is
// being deleted).
func (d *Dicts) Close() {
	d.jobMu.Lock()
	for _, j := range d.jobs {
		if j.cancel != nil {
			j.cancel()
		}
	}
	d.jobMu.Unlock()
	d.mu.Lock()
	defer d.mu.Unlock()
	if d.timer != nil {
		d.timer.Stop()
		d.timer = nil
	}
	for id := range d.open {
		d.shut(id)
	}
	d.metas, d.loaded, d.blocks = map[string]*DictMeta{}, false, nil
}

// block reads one block, or has it still. The caller holds mu.
func (d *Dicts) block(pk *dictPack, kind string, n int) []byte {
	list := pk.data
	if kind == "k" {
		list = pk.keys
	}
	if n < 0 || n >= len(list) {
		return nil
	}
	key := pk.meta.ID + "/" + kind + strconv.Itoa(n)
	for i := range d.blocks {
		if b := d.blocks[i]; b.key == key {
			d.blocks = append(append(d.blocks[:i:i], d.blocks[i+1:]...), b)
			return b.b
		}
	}
	b, err := dictRead(list[n], dictMaxBlock)
	if err != nil {
		log.Printf("dict: %s: block %s%d: %v", pk.meta.ID, kind, n, err)
		return nil
	}
	if len(d.blocks) >= dictKeepSome {
		d.blocks = append(d.blocks[:0:0], d.blocks[1:]...)
	}
	d.blocks = append(d.blocks, dictBlock{key, b})
	return b
}

// at is the key block a key would be in.
func (pk *dictPack) at(key string) int {
	n := sort.SearchStrings(pk.first, key)
	if n < len(pk.first) && pk.first[n] == key {
		return n
	}
	return n - 1
}

// refs finds a key's refs.
func (d *Dicts) refs(pk *dictPack, key string) []dictRef {
	b := d.block(pk, "k", pk.at(key))
	for len(b) > 0 {
		line := b
		if i := bytes.IndexByte(b, '\n'); i >= 0 {
			line, b = b[:i], b[i+1:]
		} else {
			b = nil
		}
		t := bytes.IndexByte(line, '\t')
		if t < 0 {
			continue
		}
		switch c := strings.Compare(string(line[:t]), key); {
		case c == 0:
			return dictRefs(string(line[t+1:]))
		case c > 0:
			return nil
		}
	}
	return nil
}

func dictRefs(s string) []dictRef {
	var out []dictRef
	for _, f := range strings.Split(s, " ") {
		form := strings.HasPrefix(f, "~")
		p := strings.SplitN(strings.TrimPrefix(f, "~"), ":", 3)
		if len(p) < 2 {
			continue
		}
		b, err1 := strconv.ParseInt(p[0], 36, 32)
		l, err2 := strconv.ParseInt(p[1], 36, 32)
		if err1 != nil || err2 != nil {
			continue
		}
		r := dictRef{block: int(b), line: int(l)}
		if form {
			r.form = "form"
			if len(p) == 3 && p[2] != "" {
				r.form = strings.ReplaceAll(p[2], "_", " ")
			}
		}
		out = append(out, r)
	}
	return out
}

// entry reads the entry a ref points to.
func (d *Dicts) entry(pk *dictPack, r dictRef) *DictEntry {
	b := d.block(pk, "d", r.block)
	for i := 0; i < r.line && b != nil; i++ {
		n := bytes.IndexByte(b, '\n')
		if n < 0 {
			return nil
		}
		b = b[n+1:]
	}
	if n := bytes.IndexByte(b, '\n'); n >= 0 {
		b = b[:n]
	}
	var e DictEntry
	if len(b) == 0 || json.Unmarshal(b, &e) != nil || e.W == "" || len(e.S) == 0 {
		return nil
	}
	e.Of = r.form
	return &e
}

// find is a pack's answer to a key: the word itself, spelled as asked first,
// then what the word is a form of.
func (d *Dicts) find(pk *dictPack, key, asked string) []DictEntry {
	var out []DictEntry
	seen := map[[2]int]bool{}
	for _, r := range d.refs(pk, key) {
		id := [2]int{r.block, r.line}
		if seen[id] || len(out) >= 3*dictMaxHits {
			continue
		}
		seen[id] = true
		if e := d.entry(pk, r); e != nil {
			out = append(out, *e)
		}
	}
	rank := func(e DictEntry) int {
		n := 0
		switch {
		case e.W == asked:
		case strings.EqualFold(e.W, asked):
			n = 1
		default:
			n = 2
		}
		if e.Of != "" {
			n += 3
		}
		return n
	}
	// Asked for by another form, two words can answer: "casas" is casa's and
	// casar's. The one with the most meanings is the likelier, and of two alike
	// the noun; the entries of one word stay together.
	type weight struct{ most, noun, at int }
	words := map[string]weight{}
	for i, e := range out {
		w, ok := words[e.W]
		if !ok {
			w.at = i
		}
		if len(e.S) > w.most {
			w.most, w.noun = len(e.S), 0
			if strings.HasPrefix(e.P, "noun") {
				w.noun = 1
			}
		}
		words[e.W] = w
	}
	sort.SliceStable(out, func(i, j int) bool {
		if a, b := rank(out[i]), rank(out[j]); a != b || a < 3 {
			return a < b
		}
		a, b := words[out[i].W], words[out[j].W]
		if a.most != b.most {
			return a.most > b.most
		}
		if a.noun != b.noun {
			return a.noun > b.noun
		}
		return a.at < b.at
	})
	if len(out) > dictMaxHits {
		out = out[:dictMaxHits]
	}
	return out
}

// List is the packs on the Kindle, the one that answers first at the top.
func (d *Dicts) List() []DictMeta {
	d.mu.Lock()
	defer d.mu.Unlock()
	d.load()
	return d.ordered()
}

// ordered: the order the person gave (setting dict.order), then by name.
func (d *Dicts) ordered() []DictMeta {
	place := map[string]int{}
	if l, ok := d.k.Settings.Path("dict.order").([]any); ok {
		for i, v := range l {
			if s, ok := v.(string); ok && place[s] == 0 {
				place[s] = i + 1
			}
		}
	}
	out := []DictMeta{}
	for _, m := range d.metas {
		out = append(out, *m)
	}
	sort.Slice(out, func(i, j int) bool {
		a, b := place[out[i].ID], place[out[j].ID]
		if a != b {
			return a != 0 && (b == 0 || a < b)
		}
		return strings.ToLower(out[i].Name) < strings.ToLower(out[j].Name)
	})
	return out
}

func (d *Dicts) Has(id string) bool {
	d.mu.Lock()
	defer d.mu.Unlock()
	d.load()
	return d.metas[id] != nil
}

// Lookup asks the packs. With a language (the book's), those of that language
// answer; the others only when none of them knows the word.
func (d *Dicts) Lookup(q, lang string) []DictResult {
	d.mu.Lock()
	defer d.mu.Unlock()
	d.load()
	asked := dictClean(q)
	tries := dictTries(q)
	var mine, rest []DictResult
	var missed []DictMeta
	lemmas := map[string][]string{} // language → what the word is a form of
	add := func(m DictMeta, es []DictEntry) {
		r := DictResult{Pack: m.ID, Name: m.Name, From: m.From, To: m.To, FromName: m.FromName, Entries: es}
		if lang != "" && m.From != lang {
			rest = append(rest, r)
		} else {
			mine = append(mine, r)
		}
	}
	for _, m := range d.ordered() {
		pk := d.pack(m.ID)
		if pk == nil {
			continue
		}
		var es []DictEntry
		for _, t := range tries {
			if es = d.find(pk, t, asked); len(es) > 0 {
				break
			}
		}
		if len(es) == 0 {
			missed = append(missed, m)
			continue
		}
		for _, e := range es {
			if e.Of != "" {
				lemmas[m.From] = append(lemmas[m.From], e.W)
			}
		}
		add(m, es)
	}
	// a dictionary without forms: what another one says the word is a form of,
	// or for English its usual endings
	for _, m := range missed {
		stems := append([]string{}, lemmas[m.From]...)
		if m.From == "en" && m.Forms == 0 && len(tries) > 0 {
			stems = append(stems, dictStems(tries[0])...)
		}
		for _, s := range stems {
			es := d.find(d.pack(m.ID), dictFold(s), s)
			if len(es) == 0 {
				continue
			}
			for i := range es {
				if es[i].Of == "" {
					es[i].Of = "form"
				}
			}
			add(m, es)
			break
		}
	}
	if len(mine) == 0 {
		mine = rest
	}
	if mine == nil {
		mine = []DictResult{}
	}
	return mine
}

type dictWord struct {
	W    string `json:"w"`
	From string `json:"from"`
}

// Suggest lists words that begin with what was typed, shortest first within
// each dictionary's order.
func (d *Dicts) Suggest(q string, limit int) []dictWord {
	d.mu.Lock()
	defer d.mu.Unlock()
	d.load()
	out := []dictWord{}
	key := dictFold(dictClean(q))
	if key == "" {
		return out
	}
	seen := map[string]bool{}
	for _, m := range d.ordered() {
		pk := d.pack(m.ID)
		if pk == nil {
			continue
		}
		var refs []dictRef
		n := pk.at(key)
		if n < 0 {
			n = 0
		}
	blocks:
		for i := 0; i < 4 && n+i < len(pk.first); i++ {
			for _, line := range strings.Split(string(d.block(pk, "k", n+i)), "\n") {
				t := strings.IndexByte(line, '\t')
				if t < 0 || line[:t] < key {
					continue
				}
				if !strings.HasPrefix(line[:t], key) {
					break blocks
				}
				for _, r := range dictRefs(line[t+1:]) {
					if r.form == "" {
						refs = append(refs, r)
						break
					}
				}
				if len(refs) >= limit {
					break blocks
				}
			}
		}
		for _, r := range refs {
			if e := d.entry(pk, r); e != nil && !seen[m.From+"\x00"+e.W] && len(out) < limit {
				seen[m.From+"\x00"+e.W] = true
				out = append(out, dictWord{e.W, m.From})
			}
		}
		if len(out) >= limit {
			break
		}
	}
	return out
}

// WordOver finds, in a text without spaces, the longest word a dictionary
// has over its letter at: from and to, in letters as JavaScript counts them.
func (d *Dicts) WordOver(text string, at int, lang string) (int, int) {
	r := utf16.Encode([]rune(text))
	if at < 0 || at >= len(r) || len(r) > 40 {
		return 0, 0
	}
	d.mu.Lock()
	defer d.mu.Unlock()
	d.load()
	from, to := at, at
	for _, m := range d.ordered() {
		if lang != "" && m.From != lang {
			continue
		}
		pk := d.pack(m.ID)
		if pk == nil {
			continue
		}
		for a := 0; a <= at; a++ {
			for b := len(r); b > at && b-a > to-from; b-- {
				if key := dictFold(string(utf16.Decode(r[a:b]))); key != "" && len(d.refs(pk, key)) > 0 {
					from, to = a, b
				}
			}
		}
		if to > from {
			break
		}
	}
	if to == from && lang != "" {
		d.mu.Unlock()
		from, to = d.WordOver(text, at, "")
		d.mu.Lock()
	}
	return from, to
}

// Remove deletes a pack.
func (d *Dicts) Remove(id string) error {
	d.mu.Lock()
	defer d.mu.Unlock()
	d.load()
	if d.metas[id] == nil {
		return errors.New("That dictionary isn’t on this Kindle.")
	}
	d.shut(id)
	if err := os.Remove(d.file(id)); err != nil && !os.IsNotExist(err) {
		return err
	}
	delete(d.metas, id)
	d.k.Events.Publish("dict", map[string]any{"id": id, "state": "removed"})
	return nil
}

// ---------------------------------------------------------------- the list of what there is

type DictOffer struct {
	DictMeta
	Download string `json:"download"`
	Sha256   string `json:"sha256"`
	// set here, never read from the list
	Installed bool `json:"installed"`
	Update    bool `json:"update"`
}

type DictCatalog struct {
	Updated string      `json:"updated"`
	Packs   []DictOffer `json:"packs"`
}

// dictCatalogURL is where the packs are published: a branch of its own, for the
// Store downloads the whole main branch to install an app (18 MB more, there).
// The setting dict.catalog names another list (a test's, or your own).
var dictCatalogURL = "https://raw.githubusercontent.com/AndryTheBeast/KindleOS/dictionaries/dictionaries.json"

func (d *Dicts) catalogURL() string {
	if u := d.k.Settings.String("dict.catalog"); u != "" {
		return u
	}
	return dictCatalogURL
}

var errNoDictList = errors.New("There is no list of dictionaries to download from yet.")

// Catalog is the list, asked for once a day and kept for when there is no
// Wi-Fi.
func (d *Dicts) Catalog(refresh bool) (*DictCatalog, error) {
	d.catMu.Lock()
	defer d.catMu.Unlock()
	u := d.catalogURL()
	if u == "" {
		return nil, errNoDictList
	}
	if d.cat != nil && !refresh && ageOf(d.catAt) < 24*time.Hour {
		return d.cat, nil
	}
	b, err := d.k.Store.get(u, 8<<20)
	kept := d.cache("catalog.json")
	fresh := err == nil
	if !fresh {
		old, rerr := os.ReadFile(kept)
		if rerr != nil {
			return nil, errors.New("Couldn’t get the list of dictionaries. Is the Kindle online?")
		}
		b = old
	}
	var c DictCatalog
	if json.Unmarshal(b, &c) != nil {
		return nil, errors.New("The list of dictionaries can’t be read.")
	}
	base, _ := url.Parse(u)
	good := []DictOffer{}
	seen := map[string]bool{}
	for _, o := range c.Packs {
		at, err := url.Parse(o.Download)
		if err != nil || base == nil || o.Download == "" {
			continue
		}
		o.Download = base.ResolveReference(at).String()
		// only a test's list on the Kindle itself may name files there
		if strings.HasPrefix(o.Download, "file:") && base.Scheme != "file" {
			continue
		}
		if !validID(o.ID) || seen[o.ID] || dictLang(o.From) != o.From || dictLang(o.To) != o.To || o.From == "" || o.To == "" || o.Size <= 0 || len(o.Sha256) != 64 {
			continue
		}
		seen[o.ID] = true
		o.Installed, o.Update, o.InstalledAt = false, false, 0
		o.Name, o.FromName, o.ToName = cut(o.Name, 80), cut(o.FromName, 40), cut(o.ToName, 40)
		o.Source, o.License = cut(o.Source, 160), cut(o.License, 80)
		good = append(good, o)
	}
	c.Packs = good
	if fresh && os.MkdirAll(filepath.Dir(kept), 0o755) == nil {
		_ = writeFileAtomic(kept, b, 0o644)
	}
	d.cat, d.catAt = &c, wall()
	return d.cat, nil
}

// Offers is the list with what is on the Kindle marked.
func (d *Dicts) Offers(refresh bool) (*DictCatalog, error) {
	c, err := d.Catalog(refresh)
	if err != nil {
		return nil, err
	}
	have := map[string]DictMeta{}
	for _, m := range d.List() {
		have[m.ID] = m
	}
	out := &DictCatalog{Updated: c.Updated, Packs: append([]DictOffer{}, c.Packs...)}
	for i := range out.Packs {
		m, ok := have[out.Packs[i].ID]
		out.Packs[i].Installed = ok
		out.Packs[i].Update = ok && out.Packs[i].Date > m.Date
	}
	return out, nil
}

// ---------------------------------------------------------------- downloads

func (d *Dicts) Jobs() []dictJob {
	d.jobMu.Lock()
	defer d.jobMu.Unlock()
	out := []dictJob{}
	for _, j := range d.jobs {
		out = append(out, *j)
	}
	return out
}

func (d *Dicts) job(id string) *dictJob {
	for _, j := range d.jobs {
		if j.ID == id {
			return j
		}
	}
	return nil
}

// set changes a job and tells the shell.
func (d *Dicts) set(j *dictJob, change func()) {
	d.jobMu.Lock()
	change()
	ev := map[string]any{"id": j.ID, "state": j.State, "done": j.Done, "total": j.Total}
	d.jobMu.Unlock()
	d.k.Events.Publish("dict", ev)
}

func (d *Dicts) drop(id string) {
	d.jobMu.Lock()
	defer d.jobMu.Unlock()
	for i, j := range d.jobs {
		if j.ID == id {
			d.jobs = append(d.jobs[:i:i], d.jobs[i+1:]...)
			return
		}
	}
}

// dictSpare is the room left on the Kindle after a download, in MB.
const dictSpare = 50

// dictRoom says in plain words when a download doesn't fit (0 total: unknown).
func dictRoom(name string, size, pending, freeMB, totalMB int64) error {
	if totalMB <= 0 {
		return nil
	}
	mb := func(n int64) int64 { return (n + 1<<20 - 1) >> 20 }
	left := freeMB - mb(pending) - dictSpare
	if mb(size) <= left {
		return nil
	}
	if left < 0 {
		left = 0
	}
	return fmt.Errorf("“%s” needs %d MB, and only %d MB can be used on this Kindle. Remove a dictionary or some books first.", name, mb(size), left)
}

// Install starts a download; it goes on by itself.
func (d *Dicts) Install(id string) error {
	c, err := d.Catalog(false)
	if err != nil {
		return err
	}
	var o *DictOffer
	for i := range c.Packs {
		if c.Packs[i].ID == id {
			o = &c.Packs[i]
		}
	}
	if o == nil {
		return errors.New("That dictionary isn’t in the list.")
	}
	if o.Size > dictMaxSize {
		return errors.New("This dictionary is larger than KindleOS takes (400 MB).")
	}
	free, total := diskSpace(d.k.Root)
	d.jobMu.Lock()
	var pending int64
	for _, j := range d.jobs {
		if j.State != "failed" {
			if j.ID == id {
				d.jobMu.Unlock()
				return errors.New("This dictionary is already downloading.")
			}
			pending += j.Total - j.Done
		}
	}
	if err := dictRoom(o.Name, o.Size, pending, free, total); err != nil {
		d.jobMu.Unlock()
		return err
	}
	ctx, cancel := context.WithCancel(context.Background())
	j := &dictJob{ID: id, Name: o.Name, State: "waiting", Total: o.Size, cancel: cancel}
	if old := d.job(id); old != nil {
		*old = *j
		j = old
	} else {
		d.jobs = append(d.jobs, j)
	}
	d.jobMu.Unlock()
	d.k.Events.Publish("dict", map[string]any{"id": id, "state": "waiting", "done": 0, "total": o.Size})
	go d.run(ctx, j, *o)
	return nil
}

func (d *Dicts) run(ctx context.Context, j *dictJob, o DictOffer) {
	defer j.cancel()
	select {
	case d.slots <- struct{}{}:
		defer func() { <-d.slots }()
	case <-ctx.Done():
	}
	var err error
	if ctx.Err() == nil {
		err = d.get(ctx, j, o)
	}
	if ctx.Err() != nil {
		d.drop(o.ID)
		d.k.Events.Publish("dict", map[string]any{"id": o.ID, "state": "stopped"})
		return
	}
	if err != nil {
		log.Printf("dict: %s: %v", o.ID, err)
		d.set(j, func() { j.State, j.Error = "failed", err.Error() })
		return
	}
	d.drop(o.ID)
	d.k.Events.Publish("dict", map[string]any{"id": o.ID, "state": "installed"})
}

func (d *Dicts) get(ctx context.Context, j *dictJob, o DictOffer) error {
	if err := os.MkdirAll(d.dir(), 0o755); err != nil {
		return err
	}
	part := filepath.Join(d.dir(), "."+o.ID+".part")
	defer os.Remove(part)
	f := &packFetch{k: d.k, client: d.client, url: o.Download, size: o.Size, max: dictMaxSize,
		tooLarge: "This dictionary is larger than KindleOS takes (400 MB).",
		offline:  func(error) error { return errors.New("The connection was lost. Check the Wi‑Fi and try again.") },
		progress: func(done, total int64) {
			d.set(j, func() {
				j.State, j.Done = "getting", done
				if total > 0 {
					j.Total = total
				}
			})
		}}
	sum, err := f.to(ctx, part)
	if err != nil {
		return err
	}
	d.set(j, func() { j.State, j.Done = "checking", j.Total })
	if sum != strings.ToLower(o.Sha256) {
		return errors.New("The download was damaged on the way. Try again.")
	}
	pk, err := openDictPack(part)
	if err != nil {
		return err
	}
	_ = pk.zr.Close()
	if pk.meta.ID != o.ID {
		return errors.New("The download is another dictionary than the list said.")
	}
	d.mu.Lock()
	defer d.mu.Unlock()
	d.load()
	d.shut(o.ID)
	_ = os.Remove(d.file(o.ID))
	if err := renameRetry(part, d.file(o.ID)); err != nil {
		delete(d.metas, o.ID)
		return err
	}
	d.note(pk)
	log.Printf("dict: %s installed (%d words, %d KB)", o.ID, pk.meta.Words, o.Size>>10)
	return nil
}

// Stop ends a download, or puts a failed one away.
func (d *Dicts) Stop(id string) error {
	d.jobMu.Lock()
	j := d.job(id)
	failed := j != nil && j.State == "failed"
	d.jobMu.Unlock()
	if j == nil {
		return errors.New("Nothing to stop: that download is over.")
	}
	if failed {
		d.drop(id)
		d.k.Events.Publish("dict", map[string]any{"id": id, "state": "stopped"})
		return nil
	}
	j.cancel()
	return nil
}

// ---------------------------------------------------------------- routes

func (k *Kernel) dictRoutes(mux *routeMux) {
	mux.HandleFunc("/api/dict", func(w http.ResponseWriter, r *http.Request) {
		free, _ := diskSpace(k.Root)
		writeJSON(w, map[string]any{"packs": k.Dicts.List(), "jobs": k.Dicts.Jobs(), "freeMB": free, "catalog": k.Dicts.catalogURL() != ""})
	})
	word := func(r *http.Request) (string, string) {
		return cut(r.URL.Query().Get("q"), 120), dictLang(r.URL.Query().Get("lang"))
	}
	mux.HandleFunc("/api/dict/lookup", func(w http.ResponseWriter, r *http.Request) {
		q, lang := word(r)
		if dictClean(q) == "" {
			writeErr(w, 400, errors.New("No word to look up."))
			return
		}
		writeJSON(w, map[string]any{"q": dictClean(q), "results": k.Dicts.Lookup(q, lang), "packs": len(k.Dicts.List())})
	})
	mux.HandleFunc("/api/dict/suggest", func(w http.ResponseWriter, r *http.Request) {
		q, _ := word(r)
		writeJSON(w, map[string]any{"words": k.Dicts.Suggest(q, 12)})
	})
	mux.HandleFunc("/api/dict/word", func(w http.ResponseWriter, r *http.Request) {
		q, lang := word(r)
		at, _ := strconv.Atoi(r.URL.Query().Get("at"))
		from, to := k.Dicts.WordOver(q, at, lang)
		writeJSON(w, map[string]any{"from": from, "to": to})
	})
	mux.HandleFunc("/api/dict/online", func(w http.ResponseWriter, r *http.Request) {
		q, lang := word(r)
		if dictClean(q) == "" {
			writeErr(w, 400, errors.New("No word to look up."))
			return
		}
		res, err := k.Dicts.Online(q, lang)
		if err != nil {
			writeErr(w, 502, err)
			return
		}
		writeJSON(w, map[string]any{"q": dictClean(q), "results": res})
	})
	mux.HandleFunc("/api/dict/catalog", func(w http.ResponseWriter, r *http.Request) {
		c, err := k.Dicts.Offers(r.URL.Query().Get("refresh") != "")
		if err != nil {
			code := 502
			if errors.Is(err, errNoDictList) {
				code = 404
			}
			writeErr(w, code, err)
			return
		}
		writeJSON(w, c)
	})
	act := func(path string, do func(id string) error) {
		mux.HandleFunc(path, func(w http.ResponseWriter, r *http.Request) {
			var body struct {
				ID string `json:"id"`
			}
			if r.Method != http.MethodPost || readJSON(r, &body) != nil || !validID(body.ID) {
				writeErr(w, 400, errors.New("Which dictionary?"))
				return
			}
			if err := do(body.ID); err != nil {
				writeErr(w, 409, err)
				return
			}
			writeJSON(w, map[string]any{"ok": true})
		})
	}
	act("/api/dict/install", k.Dicts.Install)
	act("/api/dict/stop", k.Dicts.Stop)
	act("/api/dict/remove", k.Dicts.Remove)
}
