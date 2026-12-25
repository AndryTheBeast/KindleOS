package main

// Offline Wikipedia packs: a small Wikipedia (about a thousand articles of one
// language, text only) kept on the Kindle as one file, for reading with Wi-Fi
// off. A pack is listed in the Store like an app (kind "wikipack"), downloaded
// once, and read by the Wikipedia app: its articles open at once, follow each
// other's links, and are found by search when there is no connection.
//
// A pack is a zip that is never unpacked (a thousand small files are slow on
// the Kindle's FAT disk and waste its clusters); articles are read out of it
// one at a time:
//
//	pack.json       {format: 1, id, name, lang, version, date, articles, words, source, license}
//	index.json      [{t: title, d: description, w: words}], sorted by title
//	redirects.json  {"other name, lower case": "Title"}: names the pack's own links use
//	a/<key>.json    one article as /api/wiki/article gives it (key: wikiKey(title))
//
// Packs live in packs/wiki/<id>.zip: not in data/ (backups stay small) and not
// in cache/ (never trimmed). `kosd wikipack` makes them on a computer
// (wikipack_build.go).
//
//	GET  /api/wiki/packs                {packs: [meta + size, installedAt]}
//	GET  /api/wiki/pack?id=[&letter=|&q=] {pack, letters: [{l, n}], letter, articles: [{title, description, words}]}
//	POST /api/store/install {id}        a "wikipack" entry of the catalog comes here (store.go)
//	POST /api/store/uninstall {id}      and leaves here
//
// While a pack downloads, the "wikipack" event says how far it is:
// {id, done, total} in bytes, then {id, state: "installed" | "removed" | "failed"}.

import (
	"archive/zip"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"log"
	"math/rand"
	"net/http"
	"os"
	"path/filepath"
	"sort"
	"strings"
	"sync"
	"time"
	"unicode"

	"golang.org/x/text/unicode/norm"
)

const (
	wikiPackKind       = "wikipack"
	wikiPackFormat     = 1
	wikiPackMaxSize    = 300 << 20 // the file
	wikiPackMaxArticle = 4 << 20   // one article, unpacked
	wikiPackMaxEntries = 20000
	wikiPackStall      = 60 * time.Second // a download that stands still this long is given up
)

// WikiPackMeta is a pack's pack.json, with the file's size and date added
// when installed packs are listed.
type WikiPackMeta struct {
	Format      int    `json:"format"`
	ID          string `json:"id"`
	Name        string `json:"name"`
	Lang        string `json:"lang"`
	Version     string `json:"version"`
	Date        string `json:"date"` // the day its articles were fetched
	Articles    int    `json:"articles"`
	Words       int    `json:"words"`
	Source      string `json:"source,omitempty"`
	License     string `json:"license,omitempty"`
	Size        int64  `json:"size,omitempty"`
	InstalledAt int64  `json:"installedAt,omitempty"`
}

type wikiPackEntry struct {
	T string `json:"t"`
	D string `json:"d,omitempty"`
	W int    `json:"w,omitempty"`
}

type wikiPack struct {
	meta      WikiPackMeta
	zr        *zip.ReadCloser
	files     map[string]*zip.File
	index     []wikiPackEntry
	redirects map[string]string
}

// WikiPacks keeps the installed packs open.
type WikiPacks struct {
	k      *Kernel
	mu     sync.Mutex
	open   map[string]*wikiPack
	loaded bool
	busy   map[string]bool // ids being downloaded
	client *http.Client
}

func NewWikiPacks(k *Kernel) *WikiPacks {
	return &WikiPacks{k: k, open: map[string]*wikiPack{}, busy: map[string]bool{}, client: packClient()}
}

func (p *WikiPacks) dir() string { return filepath.Join(p.k.Root, "packs", "wiki") }

func (p *WikiPacks) file(id string) string { return filepath.Join(p.dir(), id+".zip") }

// wikiPackTitleKey is how a title is compared: lower case, spaces for
// underscores.
func wikiPackTitleKey(t string) string {
	return strings.ToLower(strings.ReplaceAll(strings.TrimSpace(t), "_", " "))
}

// wikiPackFold drops accents and case, for sorting and searching ("Égypte"
// sorts under E, "Άγιο" under Α).
func wikiPackFold(s string) string {
	var b strings.Builder
	for _, r := range norm.NFD.String(s) {
		if unicode.Is(unicode.Mn, r) {
			continue
		}
		b.WriteRune(unicode.ToLower(r))
	}
	return b.String()
}

// wikiPackLetter is the heading a title is listed under: its first letter,
// without accents, or "#" for digits and signs.
func wikiPackLetter(title string) string {
	for _, r := range wikiPackFold(title) {
		if unicode.IsLetter(r) {
			return string(unicode.ToUpper(r))
		}
		break
	}
	return "#"
}

// openWikiPack opens and checks a pack file.
func openWikiPack(path string) (*wikiPack, error) {
	zr, err := zip.OpenReader(path)
	if err != nil {
		return nil, errors.New("This isn’t a Wikipedia pack (not a zip file).")
	}
	pk := &wikiPack{zr: zr, files: map[string]*zip.File{}, redirects: map[string]string{}}
	ok := false
	defer func() {
		if !ok {
			_ = zr.Close()
		}
	}()
	if len(zr.File) > 2*wikiPackMaxEntries {
		return nil, errors.New("This pack holds too many files.")
	}
	var total uint64
	for _, f := range zr.File {
		if f.UncompressedSize64 > wikiPackMaxArticle*8 {
			return nil, fmt.Errorf("This pack holds a file that is too large (%s).", f.Name)
		}
		total += f.UncompressedSize64
		pk.files[f.Name] = f
	}
	if total > 2<<30 {
		return nil, errors.New("This pack is too large when unpacked.")
	}
	if err := pk.readJSON("pack.json", 1<<20, &pk.meta); err != nil {
		return nil, errors.New("This isn’t a Wikipedia pack (no pack.json).")
	}
	m := &pk.meta
	if m.Format != wikiPackFormat {
		return nil, fmt.Errorf("This pack is of a kind this KindleOS can’t read (format %d).", m.Format)
	}
	if !validID(m.ID) {
		return nil, errors.New("This pack has no valid id.")
	}
	if l, err := wikiLang(m.Lang); err != nil || l != m.Lang {
		return nil, errors.New("This pack doesn’t say which Wikipedia it is from.")
	}
	if err := pk.readJSON("index.json", 16<<20, &pk.index); err != nil {
		return nil, errors.New("This pack has no list of its articles.")
	}
	if len(pk.index) == 0 || len(pk.index) > wikiPackMaxEntries {
		return nil, errors.New("This pack has no articles, or too many.")
	}
	for _, e := range pk.index {
		if e.T == "" || pk.files["a/"+wikiKey(e.T)+".json"] == nil {
			return nil, fmt.Errorf("This pack lists an article it doesn’t hold (%s).", cut(e.T, 60))
		}
	}
	sort.SliceStable(pk.index, func(i, j int) bool { return wikiPackFold(pk.index[i].T) < wikiPackFold(pk.index[j].T) })
	if pk.files["redirects.json"] != nil {
		_ = pk.readJSON("redirects.json", 16<<20, &pk.redirects)
	}
	m.Articles = len(pk.index)
	m.Name = cut(strings.TrimSpace(m.Name), 80)
	if m.Name == "" {
		m.Name = "Wikipedia pack"
	}
	ok = true
	return pk, nil
}

func (pk *wikiPack) readJSON(name string, limit int64, v any) error {
	f := pk.files[name]
	if f == nil {
		return os.ErrNotExist
	}
	rc, err := f.Open()
	if err != nil {
		return err
	}
	defer rc.Close()
	b, err := io.ReadAll(io.LimitReader(rc, limit+1))
	if err != nil {
		return err
	}
	if int64(len(b)) > limit {
		return errors.New("too large")
	}
	return json.Unmarshal(b, v)
}

// article reads one article, by its title or a name the pack knows it by.
func (pk *wikiPack) article(title string) *WikiArticle {
	name := "a/" + wikiKey(title) + ".json"
	if pk.files[name] == nil {
		t, ok := pk.redirects[wikiPackTitleKey(title)]
		if !ok {
			return nil
		}
		name = "a/" + wikiKey(t) + ".json"
	}
	var a WikiArticle
	if pk.readJSON(name, wikiPackMaxArticle, &a) != nil || a.Title == "" {
		return nil
	}
	if a.Blocks == nil {
		a.Blocks = []WikiBlock{}
	}
	if a.Sections == nil {
		a.Sections = []WikiSection{}
	}
	a.Lang = pk.meta.Lang
	a.Pack = pk.meta.ID
	a.PackDate = pk.meta.Date
	return &a
}

// load opens every pack in the folder, once.
func (p *WikiPacks) load() {
	if p.loaded {
		return
	}
	p.loaded = true
	ents, _ := os.ReadDir(p.dir())
	for _, e := range ents {
		n := e.Name()
		if e.IsDir() || !strings.HasSuffix(n, ".zip") {
			if strings.HasSuffix(n, ".part") {
				_ = os.Remove(filepath.Join(p.dir(), n)) // a download kosd didn't live to finish
			}
			continue
		}
		id := strings.TrimSuffix(n, ".zip")
		pk, err := openWikiPack(filepath.Join(p.dir(), n))
		if err != nil || pk.meta.ID != id {
			if err == nil {
				_ = pk.zr.Close()
			}
			log.Printf("wikipack: %s left out: %v", n, err)
			continue
		}
		if info, err := e.Info(); err == nil {
			pk.meta.Size = info.Size()
			pk.meta.InstalledAt = info.ModTime().UnixMilli()
		}
		p.open[id] = pk
	}
}

// Close lets go of every pack's file (a sandbox that is being deleted).
func (p *WikiPacks) Close() {
	p.mu.Lock()
	defer p.mu.Unlock()
	for id, pk := range p.open {
		_ = pk.zr.Close()
		delete(p.open, id)
	}
	p.loaded = false
}

// List is the installed packs, by name.
func (p *WikiPacks) List() []WikiPackMeta {
	p.mu.Lock()
	defer p.mu.Unlock()
	p.load()
	out := []WikiPackMeta{}
	for _, pk := range p.open {
		out = append(out, pk.meta)
	}
	sort.Slice(out, func(i, j int) bool { return strings.ToLower(out[i].Name) < strings.ToLower(out[j].Name) })
	return out
}

func (p *WikiPacks) Has(id string) bool {
	p.mu.Lock()
	defer p.mu.Unlock()
	p.load()
	return p.open[id] != nil
}

// packsOf is the packs of one language, the newest first, so the same article
// in two packs comes from the fresher one.
func (p *WikiPacks) packsOf(lang string) []*wikiPack {
	p.load()
	var out []*wikiPack
	for _, pk := range p.open {
		if pk.meta.Lang == lang {
			out = append(out, pk)
		}
	}
	sort.Slice(out, func(i, j int) bool {
		if out[i].meta.Date != out[j].meta.Date {
			return out[i].meta.Date > out[j].meta.Date
		}
		return out[i].meta.ID < out[j].meta.ID
	})
	return out
}

// packsIn is packsOf for callers that don't hold the lock.
func (p *WikiPacks) packsIn(lang string) []*wikiPack {
	p.mu.Lock()
	defer p.mu.Unlock()
	return p.packsOf(lang)
}

// Article finds an article in the packs of a language.
func (p *WikiPacks) Article(lang, title string) *WikiArticle {
	p.mu.Lock()
	defer p.mu.Unlock()
	for _, pk := range p.packsOf(lang) {
		if a := pk.article(title); a != nil {
			return a
		}
	}
	return nil
}

// Search looks in the packs' titles, other names and descriptions: the best
// matches first (the title itself, then titles that begin with the words,
// then a word that does, then anywhere).
func (p *WikiPacks) Search(lang, term string, limit int) []wikiResult {
	p.mu.Lock()
	defer p.mu.Unlock()
	return wikiPackSearch(p.packsOf(lang), term, limit)
}

func wikiPackSearch(packs []*wikiPack, term string, limit int) []wikiResult {
	t := wikiPackFold(strings.Join(strings.Fields(term), " "))
	out := []wikiResult{}
	if t == "" {
		return out
	}
	type hit struct {
		rank int
		e    wikiPackEntry
	}
	best := map[string]hit{}
	note := func(rank int, e wikiPackEntry) {
		k := wikiPackTitleKey(e.T)
		if h, ok := best[k]; !ok || rank < h.rank {
			best[k] = hit{rank, e}
		}
	}
	for _, pk := range packs {
		byTitle := map[string]wikiPackEntry{}
		for _, e := range pk.index {
			byTitle[wikiPackTitleKey(e.T)] = e
			f := wikiPackFold(e.T)
			switch {
			case f == t:
				note(0, e)
			case strings.HasPrefix(f, t):
				note(1, e)
			case strings.Contains(f, " "+t) || strings.Contains(f, "("+t) || strings.Contains(f, "-"+t):
				note(2, e)
			case strings.Contains(f, t):
				note(3, e)
			case len(t) >= 3 && strings.Contains(wikiPackFold(e.D), t):
				note(5, e)
			}
		}
		for alias, title := range pk.redirects {
			if f := wikiPackFold(alias); f == t || (len(t) >= 3 && strings.HasPrefix(f, t)) {
				if e, ok := byTitle[wikiPackTitleKey(title)]; ok {
					note(4, e)
				}
			}
		}
	}
	hits := make([]hit, 0, len(best))
	for _, h := range best {
		hits = append(hits, h)
	}
	sort.Slice(hits, func(i, j int) bool {
		if hits[i].rank != hits[j].rank {
			return hits[i].rank < hits[j].rank
		}
		return wikiPackFold(hits[i].e.T) < wikiPackFold(hits[j].e.T)
	})
	for _, h := range hits {
		if len(out) >= limit {
			break
		}
		out = append(out, wikiResult{Title: h.e.T, Description: h.e.D, Words: h.e.W})
	}
	return out
}

// Random picks an article from the packs of a language ("" when there is none).
func (p *WikiPacks) Random(lang string) string {
	p.mu.Lock()
	defer p.mu.Unlock()
	packs := p.packsOf(lang)
	n := 0
	for _, pk := range packs {
		n += len(pk.index)
	}
	if n == 0 {
		return ""
	}
	i := rand.Intn(n)
	for _, pk := range packs {
		if i < len(pk.index) {
			return pk.index[i].T
		}
		i -= len(pk.index)
	}
	return ""
}

type wikiPackLetterCount struct {
	L string `json:"l"`
	N int    `json:"n"`
}

// Browse lists a pack for its page: the letters its titles begin with, and
// the articles under one letter (the first when none is asked for) or those
// that match q.
func (p *WikiPacks) Browse(id, letter, q string) (map[string]any, error) {
	p.mu.Lock()
	defer p.mu.Unlock()
	p.load()
	pk := p.open[id]
	if pk == nil {
		return nil, errors.New("That pack isn’t on this Kindle.")
	}
	if strings.TrimSpace(q) != "" {
		return map[string]any{"pack": pk.meta, "q": q, "articles": wikiPackSearch([]*wikiPack{pk}, q, 50)}, nil
	}
	var letters []wikiPackLetterCount
	at := map[string]int{}
	for _, e := range pk.index {
		l := wikiPackLetter(e.T)
		i, ok := at[l]
		if !ok {
			i = len(letters)
			at[l] = i
			letters = append(letters, wikiPackLetterCount{L: l})
		}
		letters[i].N++
	}
	// "#" (digits and signs) goes last
	sort.SliceStable(letters, func(i, j int) bool { return letters[i].L != "#" && letters[j].L == "#" })
	if _, ok := at[letter]; !ok {
		letter = letters[0].L
	}
	arts := []wikiResult{}
	for _, e := range pk.index {
		if wikiPackLetter(e.T) == letter {
			arts = append(arts, wikiResult{Title: e.T, Description: e.D, Words: e.W})
		}
	}
	return map[string]any{"pack": pk.meta, "letters": letters, "letter": letter, "articles": arts}, nil
}

// Remove deletes a pack.
func (p *WikiPacks) Remove(id string) error {
	p.mu.Lock()
	defer p.mu.Unlock()
	p.load()
	pk := p.open[id]
	if pk == nil {
		return errors.New("That pack isn’t on this Kindle.")
	}
	_ = pk.zr.Close()
	delete(p.open, id)
	if err := os.Remove(p.file(id)); err != nil && !os.IsNotExist(err) {
		return err
	}
	p.k.Events.Publish("wikipack", map[string]any{"id": id, "state": "removed"})
	return nil
}

// Install downloads a catalog's pack, checks it and puts it in place of an
// older one of the same id.
func (p *WikiPacks) Install(app *StoreApp) (*WikiPackMeta, error) {
	if app == nil || !validID(app.ID) || app.Download == "" {
		return nil, errors.New("The Store’s entry for this pack has no download.")
	}
	p.mu.Lock()
	if p.busy[app.ID] {
		p.mu.Unlock()
		return nil, errors.New("This pack is already downloading.")
	}
	p.busy[app.ID] = true
	p.mu.Unlock()
	defer func() {
		p.mu.Lock()
		delete(p.busy, app.ID)
		p.mu.Unlock()
	}()
	m, err := p.install(app)
	if err != nil {
		p.k.Events.Publish("wikipack", map[string]any{"id": app.ID, "state": "failed"})
		return nil, err
	}
	p.k.Events.Publish("wikipack", map[string]any{"id": app.ID, "state": "installed"})
	return m, nil
}

func (p *WikiPacks) install(app *StoreApp) (*WikiPackMeta, error) {
	if app.Size > wikiPackMaxSize {
		return nil, errors.New("This pack is larger than KindleOS takes (300 MB).")
	}
	if err := os.MkdirAll(p.dir(), 0o755); err != nil {
		return nil, err
	}
	// room for the download beside an older copy, and some to spare
	if free, total := diskSpace(p.k.Root); total > 0 && app.Size > 0 && free < app.Size>>20+30 {
		return nil, fmt.Errorf("Not enough room on the Kindle: the pack needs %d MB and %d MB are free.", app.Size>>20+30, free)
	}
	part := filepath.Join(p.dir(), "."+app.ID+".part")
	defer os.Remove(part)
	sum, err := p.fetch(app, part)
	if err != nil {
		return nil, err
	}
	if want := strings.ToLower(strings.TrimSpace(app.Sha256)); want != "" && want != sum {
		return nil, errors.New("The download doesn’t match the Store’s checksum. Try again.")
	}
	pk, err := openWikiPack(part)
	if err != nil {
		return nil, err
	}
	meta := pk.meta
	_ = pk.zr.Close()
	if meta.ID != app.ID {
		return nil, errors.New("The download is another pack than the Store said.")
	}

	p.mu.Lock()
	defer p.mu.Unlock()
	p.load()
	if old := p.open[app.ID]; old != nil {
		_ = old.zr.Close()
		delete(p.open, app.ID)
	}
	_ = os.Remove(p.file(app.ID))
	if err := renameRetry(part, p.file(app.ID)); err != nil {
		return nil, err
	}
	pk, err = openWikiPack(p.file(app.ID))
	if err != nil {
		return nil, err
	}
	if info, err := os.Stat(p.file(app.ID)); err == nil {
		pk.meta.Size = info.Size()
		pk.meta.InstalledAt = info.ModTime().UnixMilli()
	}
	p.open[app.ID] = pk
	m := pk.meta
	log.Printf("wikipack: %s installed (%d articles, %d KB)", m.ID, m.Articles, m.Size>>10)
	return &m, nil
}

// fetch copies the pack to a file and answers its SHA-256 (packfetch.go).
func (p *WikiPacks) fetch(app *StoreApp, to string) (string, error) {
	f := &packFetch{k: p.k, client: p.client, url: app.Download, size: app.Size, max: wikiPackMaxSize,
		tooLarge: "This pack is larger than KindleOS takes (300 MB).", offline: wikiOffline,
		progress: func(done, total int64) {
			p.k.Events.Publish("wikipack", map[string]any{"id": app.ID, "done": done, "total": total})
		}}
	return f.to(context.Background(), to)
}

// manifest is a pack as the Store's install answer wants it.
func (m *WikiPackMeta) manifest() *Manifest {
	return &Manifest{ID: m.ID, Name: m.Name, Kind: wikiPackKind, Version: m.Version, Icon: "wiki", Category: "reading",
		InstalledAt: m.InstalledAt, Source: "store"}
}

// wikiPackWrite writes a pack: the articles, their index and the other names
// they are known by.
func wikiPackWrite(w io.Writer, meta WikiPackMeta, arts []*WikiArticle, redirects map[string]string) error {
	zw := zip.NewWriter(w)
	sort.SliceStable(arts, func(i, j int) bool { return wikiPackFold(arts[i].Title) < wikiPackFold(arts[j].Title) })
	seen := map[string]bool{}
	index := []wikiPackEntry{}
	words := 0
	var kept []*WikiArticle
	for _, a := range arts {
		k := wikiKey(a.Title)
		if a.Title == "" || seen[k] {
			continue
		}
		seen[k] = true
		kept = append(kept, a)
		index = append(index, wikiPackEntry{T: a.Title, D: a.Description, W: a.Words})
		words += a.Words
	}
	meta.Format = wikiPackFormat
	meta.Articles = len(index)
	meta.Words = words
	meta.Size, meta.InstalledAt = 0, 0
	// a fixed time: the same articles give the same file
	stamp := time.Date(2026, 1, 1, 0, 0, 0, 0, time.UTC)
	if t, err := time.Parse("2006-01-02", meta.Date); err == nil {
		stamp = t
	}
	put := func(name string, v any) error {
		b, err := json.Marshal(v)
		if err != nil {
			return err
		}
		f, err := zw.CreateHeader(&zip.FileHeader{Name: name, Method: zip.Deflate, Modified: stamp})
		if err != nil {
			return err
		}
		_, err = f.Write(b)
		return err
	}
	if err := put("pack.json", meta); err != nil {
		return err
	}
	if err := put("index.json", index); err != nil {
		return err
	}
	clean := map[string]string{}
	for alias, title := range redirects {
		if a := wikiPackTitleKey(alias); a != "" && seen[wikiKey(title)] && !seen[wikiKey(alias)] {
			clean[a] = title
		}
	}
	if err := put("redirects.json", clean); err != nil {
		return err
	}
	for _, a := range kept {
		c := *a
		c.Pack, c.PackDate = "", ""
		if err := put("a/"+wikiKey(a.Title)+".json", &c); err != nil {
			return err
		}
	}
	return zw.Close()
}

func (k *Kernel) wikiPackRoutes(mux *routeMux) {
	mux.HandleFunc("/api/wiki/packs", func(w http.ResponseWriter, r *http.Request) {
		writeJSON(w, map[string]any{"packs": k.WikiPacks.List()})
	})
	mux.HandleFunc("/api/wiki/pack", func(w http.ResponseWriter, r *http.Request) {
		q := r.URL.Query()
		res, err := k.WikiPacks.Browse(q.Get("id"), q.Get("letter"), cut(q.Get("q"), 200))
		if err != nil {
			writeErr(w, 404, err)
			return
		}
		writeJSON(w, res)
	})
}
