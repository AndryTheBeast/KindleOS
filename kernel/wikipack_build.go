package main

// `kosd wikipack`: makes an offline Wikipedia pack on a computer (wikipack.go
// reads it on the Kindle). It asks Wikipedia for a list of titles and for each
// article, one request at a time with a pause between them, cleans every
// article with the same code the Kindle uses for a live one, and writes the
// pack and the Store entry that goes with it.
//
//	kosd wikipack -lang en -out dist/packs
//	kosd wikipack -lang el -out dist/packs          (the same thousand subjects, in Greek)
//	kosd wikipack -lang en -titles my-list.txt -id wikipack.en.mine -name "My pack" -out .
//
// The list: English Wikipedia's "Vital articles, level 3" (about a thousand
// subjects every encyclopedia should cover, kept by its editors); for another
// language, the articles on the same subjects there. Or a file of titles, one
// a line.

import (
	"bytes"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"flag"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"os"
	"path/filepath"
	"sort"
	"strings"
	"time"
)

const wikiVitalPage = "Wikipedia:Vital articles/Level 3"

// where a language's Wikipedia is, and the pause between requests (the tests
// have one of their own)
var (
	wikiPackBase = func(lang string) string { return "https://" + lang + ".wikipedia.org" }
	wikiPackGap  = 120 * time.Millisecond
)

type wikiPackBuilder struct {
	get  func(u string, v any) (int, error)
	base func(lang string) string
	gap  time.Duration // between requests: one client, never in a hurry
	logf func(format string, a ...any)
}

func newWikiPackBuilder() *wikiPackBuilder {
	client := &http.Client{Timeout: 90 * time.Second}
	b := &wikiPackBuilder{gap: wikiPackGap, base: wikiPackBase, logf: func(f string, a ...any) { fmt.Fprintf(os.Stderr, f+"\n", a...) }}
	b.get = func(u string, v any) (int, error) {
		var last error
		for try := 0; try < 5; try++ {
			if try > 0 {
				time.Sleep(time.Duration(try*try) * 2 * time.Second)
			}
			req, _ := http.NewRequest(http.MethodGet, u, nil)
			req.Header.Set("User-Agent", "KindleOS-wikipack/"+Version+" (https://github.com/AndryTheBeast/KindleOS; makes offline packs)")
			req.Header.Set("Accept", "application/json")
			resp, err := client.Do(req)
			if err != nil {
				last = err
				continue
			}
			body, err := io.ReadAll(io.LimitReader(resp.Body, 32<<20))
			resp.Body.Close()
			if resp.StatusCode == 429 || resp.StatusCode >= 500 {
				last = saidNo{"Wikipedia", resp.StatusCode}
				continue
			}
			if resp.StatusCode >= 400 {
				return resp.StatusCode, saidNo{"Wikipedia", resp.StatusCode}
			}
			if err != nil {
				last = err
				continue
			}
			return resp.StatusCode, json.Unmarshal(body, v)
		}
		return 0, last
	}
	return b
}

func (b *wikiPackBuilder) api(lang string, q url.Values, v any) error {
	q.Set("format", "json")
	q.Set("formatversion", "2")
	q.Set("maxlag", "5")
	time.Sleep(b.gap)
	_, err := b.get(b.base(lang)+"/w/api.php?"+q.Encode(), v)
	return err
}

// vitalTitles is the list's articles on English Wikipedia.
func (b *wikiPackBuilder) vitalTitles() ([]string, error) {
	var res struct {
		Parse struct {
			Links []struct {
				NS     int    `json:"ns"`
				Title  string `json:"title"`
				Exists bool   `json:"exists"`
			} `json:"links"`
		} `json:"parse"`
	}
	if err := b.api("en", url.Values{"action": {"parse"}, "page": {wikiVitalPage}, "prop": {"links"}, "redirects": {"1"}}, &res); err != nil {
		return nil, err
	}
	var out []string
	for _, l := range res.Parse.Links {
		if l.NS == 0 && l.Exists {
			out = append(out, l.Title)
		}
	}
	if len(out) < 500 {
		return nil, fmt.Errorf("the list gave only %d articles: has %q moved?", len(out), wikiVitalPage)
	}
	return out, nil
}

// inLanguage finds the articles on the same subjects in another Wikipedia.
func (b *wikiPackBuilder) inLanguage(titles []string, lang string) ([]string, error) {
	var out []string
	for i := 0; i < len(titles); i += 50 {
		batch := titles[i:min(i+50, len(titles))]
		q := url.Values{"action": {"query"}, "prop": {"langlinks"}, "lllang": {lang}, "lllimit": {"max"}, "redirects": {"1"}, "titles": {strings.Join(batch, "|")}}
		for {
			var res struct {
				Query struct {
					Pages []struct {
						Langlinks []struct {
							Title string `json:"title"`
						} `json:"langlinks"`
					} `json:"pages"`
				} `json:"query"`
				Continue map[string]string `json:"continue"`
			}
			if err := b.api("en", q, &res); err != nil {
				return nil, err
			}
			for _, p := range res.Query.Pages {
				for _, l := range p.Langlinks {
					out = append(out, l.Title)
				}
			}
			if len(res.Continue) == 0 {
				break
			}
			for k, v := range res.Continue {
				q.Set(k, v)
			}
		}
	}
	sort.Strings(out)
	return out, nil
}

// otherNames asks which other titles lead to the pack's articles (redirects),
// and keeps those the pack's own links use: "World War Two" opens "World War
// II" without a connection.
func (b *wikiPackBuilder) otherNames(lang string, arts []*WikiArticle) (map[string]string, error) {
	used := map[string]bool{}
	for _, a := range arts {
		for _, bl := range a.Blocks {
			for _, r := range bl.R {
				// a link is [text, article]: strings as the reader makes it, any after JSON
				switch pair := r.(type) {
				case []string:
					if len(pair) == 2 {
						used[wikiPackTitleKey(pair[1])] = true
					}
				case []any:
					if t, ok := pair[len(pair)-1].(string); ok && len(pair) == 2 {
						used[wikiPackTitleKey(t)] = true
					}
				}
			}
		}
	}
	out := map[string]string{}
	for i := 0; i < len(arts); i += 50 {
		var titles []string
		for _, a := range arts[i:min(i+50, len(arts))] {
			titles = append(titles, a.Title)
		}
		q := url.Values{"action": {"query"}, "prop": {"redirects"}, "rdlimit": {"max"}, "rdnamespace": {"0"}, "rdprop": {"title"}, "titles": {strings.Join(titles, "|")}}
		for {
			var res struct {
				Query struct {
					Pages []struct {
						Title     string `json:"title"`
						Redirects []struct {
							Title string `json:"title"`
						} `json:"redirects"`
					} `json:"pages"`
				} `json:"query"`
				Continue map[string]string `json:"continue"`
			}
			if err := b.api(lang, q, &res); err != nil {
				return nil, err
			}
			for _, p := range res.Query.Pages {
				for _, r := range p.Redirects {
					if k := wikiPackTitleKey(r.Title); used[k] {
						out[k] = p.Title
					}
				}
			}
			if len(res.Continue) == 0 {
				break
			}
			for k, v := range res.Continue {
				q.Set(k, v)
			}
		}
		b.logf("  other names: %d of %d articles asked, %d kept", min(i+50, len(arts)), len(arts), len(out))
	}
	return out, nil
}

// build fetches the articles and writes the pack; it answers the pack's
// bytes and its meta.
func (b *wikiPackBuilder) build(meta WikiPackMeta, titles []string, limit int) ([]byte, WikiPackMeta, error) {
	seen := map[string]bool{}
	var arts []*WikiArticle
	names := map[string]string{}
	missing := 0
	for i, t := range titles {
		if limit > 0 && len(arts) >= limit {
			break
		}
		time.Sleep(b.gap)
		a, err := wikiFetchArticle(b.get, b.base(meta.Lang), meta.Lang, t, false)
		if err == errWikiMissing {
			missing++
			continue
		}
		if err != nil {
			return nil, meta, fmt.Errorf("%s: %w", t, err)
		}
		if seen[wikiKey(a.Title)] || len(a.Blocks) == 0 {
			continue
		}
		seen[wikiKey(a.Title)] = true
		if wikiPackTitleKey(t) != wikiPackTitleKey(a.Title) {
			names[wikiPackTitleKey(t)] = a.Title // the list named it by a redirect
		}
		arts = append(arts, a)
		if (i+1)%25 == 0 {
			b.logf("  %d of %d: %s", i+1, len(titles), a.Title)
		}
	}
	if len(arts) == 0 {
		return nil, meta, errors.New("no articles")
	}
	if missing > 0 {
		b.logf("  %d titles had no article", missing)
	}
	more, err := b.otherNames(meta.Lang, arts)
	if err != nil {
		return nil, meta, err
	}
	for k, v := range more {
		names[k] = v
	}
	var buf bytes.Buffer
	if err := wikiPackWrite(&buf, meta, arts, names); err != nil {
		return nil, meta, err
	}
	meta.Articles = len(arts)
	for _, a := range arts {
		meta.Words += a.Words
	}
	return buf.Bytes(), meta, nil
}

var wikiPackLangNames = map[string]string{"en": "English", "simple": "Simple English", "de": "Deutsch", "es": "Español", "fr": "Français",
	"it": "Italiano", "pt": "Português", "el": "Ελληνικά", "ja": "日本語", "nl": "Nederlands"}

// wikiPackMain is `kosd wikipack …`.
func wikiPackMain(args []string) error {
	fs := flag.NewFlagSet("wikipack", flag.ContinueOnError)
	lang := fs.String("lang", "en", "the Wikipedia: en, el, simple…")
	out := fs.String("out", ".", "the folder for the pack and its Store entry")
	titlesFile := fs.String("titles", "", "a file of titles, one a line (default: the thousand vital articles)")
	id := fs.String("id", "", "the pack's id (default wikipack.<lang>.vital)")
	name := fs.String("name", "", "the pack's name in the Store")
	limit := fs.Int("n", 0, "at most this many articles (0: all of the list)")
	baseURL := fs.String("download-base", "", "where the pack will be served from: the Store entry's download is this + the file's name")
	if err := fs.Parse(args); err != nil {
		return err
	}
	l, err := wikiLang(*lang)
	if err != nil {
		return err
	}
	b := newWikiPackBuilder()
	langName := wikiPackLangNames[l]
	if langName == "" {
		langName = strings.ToUpper(l)
	}
	meta := WikiPackMeta{ID: *id, Name: *name, Lang: l, Date: time.Now().UTC().Format("2006-01-02"),
		License: "CC BY-SA 4.0, Wikipedia’s contributors"}
	meta.Version = strings.ReplaceAll(meta.Date, "-", ".")
	var titles []string
	if *titlesFile != "" {
		raw, err := os.ReadFile(*titlesFile)
		if err != nil {
			return err
		}
		for _, t := range strings.Split(string(raw), "\n") {
			if t = strings.TrimSpace(t); t != "" && !strings.HasPrefix(t, "#") {
				titles = append(titles, t)
			}
		}
		meta.Source = "A list of " + fmt.Sprint(len(titles)) + " titles"
		if meta.ID == "" || meta.Name == "" {
			return errors.New("with -titles, give the pack an -id and a -name")
		}
	} else {
		b.logf("Asking English Wikipedia for its vital articles…")
		if titles, err = b.vitalTitles(); err != nil {
			return err
		}
		if l != "en" {
			b.logf("Finding the same subjects on %s.wikipedia.org…", l)
			if titles, err = b.inLanguage(titles, l); err != nil {
				return err
			}
		}
		meta.Source = "English Wikipedia’s “Vital articles”, level 3"
		if meta.ID == "" {
			meta.ID = "wikipack." + l + ".vital"
		}
		if meta.Name == "" {
			meta.Name = "Wikipedia essentials: " + langName
		}
	}
	if !validID(meta.ID) {
		return errors.New("that id won’t do: letters, digits, dots and dashes")
	}
	b.logf("%d titles; fetching from %s.wikipedia.org (about %d minutes)…", len(titles), l, len(titles)*700/60000+1)
	data, meta, err := b.build(meta, titles, *limit)
	if err != nil {
		return err
	}
	if err := os.MkdirAll(*out, 0o755); err != nil {
		return err
	}
	file := meta.ID + "-" + meta.Version + ".zip"
	if err := os.WriteFile(filepath.Join(*out, file), data, 0o644); err != nil {
		return err
	}
	sum := sha256.Sum256(data)
	entry := wikiPackStoreEntry(meta, int64(len(data)), hex.EncodeToString(sum[:]), strings.TrimRight(*baseURL, "/")+"/"+file, langName)
	eb, _ := json.MarshalIndent(entry, "", "  ")
	if err := os.WriteFile(filepath.Join(*out, meta.ID+".store.json"), append(eb, '\n'), 0o644); err != nil {
		return err
	}
	b.logf("%s: %d articles, %d words, %.1f MB", file, meta.Articles, meta.Words, float64(len(data))/1048576)
	return nil
}

// wikiPackStoreEntry is the pack's entry for a Store registry's "apps".
func wikiPackStoreEntry(m WikiPackMeta, size int64, sum, download, langName string) map[string]any {
	month := m.Date
	if t, err := time.Parse("2006-01-02", m.Date); err == nil {
		month = t.Format("January 2006")
	}
	return map[string]any{
		"id": m.ID, "name": m.Name, "kind": wikiPackKind, "category": "reading", "version": m.Version,
		"author":  "Wikipedia’s contributors",
		"summary": fmt.Sprintf("%d Wikipedia articles to read with Wi‑Fi off.", m.Articles),
		"description": fmt.Sprintf("A small Wikipedia in %s that lives on your Kindle: %d articles on the subjects every encyclopedia should cover (people, history, science, the arts, places), text only, as they were in %s. "+
			"They open at once in the Wikipedia app, follow each other’s links and are found by its search, all without a connection. With Wi‑Fi on, any article can still fetch its latest version.\n\n"+
			"The list is %s. The text is from Wikipedia, under CC BY-SA 4.0.", langName, m.Articles, month, m.Source),
		"icon": "wiki", "size": size, "sha256": sum, "download": download,
		"articles": m.Articles, "lang": m.Lang, "license": m.License,
		"changelog": []map[string]any{{"version": m.Version, "date": m.Date, "notes": []string{fmt.Sprintf("%d articles as of %s", m.Articles, month)}}},
	}
}
