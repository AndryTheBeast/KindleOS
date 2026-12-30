package main

import (
	"archive/zip"
	"bytes"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"log"
	"net/http"
	"os"
	"path"
	"path/filepath"
	"sort"
	"strings"
	"sync"
	"time"

	"github.com/AndryTheBeast/KindleOS/kernel/bookread"
)

// The store catalog lives in a GitHub repo as one registry.json (see
// store/registry.json and docs/STORE.md). Each app is either a release zip
// (download) or a folder inside a repo (repo + path + ref). An entry of kind
// "wikipack" is an offline Wikipedia pack: one file, kept by wikipack.go.

type Changelog struct {
	Version string   `json:"version"`
	Date    string   `json:"date"`
	Notes   []string `json:"notes"`
}

type StoreApp struct {
	ID          string      `json:"id"`
	Name        string      `json:"name"`
	Kind        string      `json:"kind"` // app | game | addon | theme | widget
	Category    string      `json:"category"`
	Version     string      `json:"version"`
	Author      string      `json:"author"`
	Summary     string      `json:"summary"`
	Description string      `json:"description"`
	Icon        string      `json:"icon"`
	Size        int64       `json:"size"`
	Download    string      `json:"download,omitempty"`
	Repo        string      `json:"repo,omitempty"`
	Path        string      `json:"path,omitempty"`
	Ref         string      `json:"ref,omitempty"`
	Homepage    string      `json:"homepage,omitempty"`
	MinOS       string      `json:"minOS,omitempty"`
	Permissions []string    `json:"permissions,omitempty"`
	Changelog   []Changelog `json:"changelog,omitempty"`
	Featured    bool        `json:"featured,omitempty"`
	// Its page (storeshots.go): pictures beside the registry.json, a few short
	// lines on what it has, and what it can do. From is the registry it came
	// from, set here and never read from a catalog.
	Screenshots []StoreShot     `json:"screenshots,omitempty"`
	Features    storeLines      `json:"features,omitempty"`
	Functions   []StoreFunction `json:"functions,omitempty"`
	From        string          `json:"from,omitempty"`
	// An offline Wikipedia pack (kind "wikipack", wikipack.go): its download's
	// SHA-256, how many articles, which Wikipedia, and the text's licence.
	Sha256   string `json:"sha256,omitempty"`
	Articles int    `json:"articles,omitempty"`
	Lang     string `json:"lang,omitempty"`
	License  string `json:"license,omitempty"`
}

type Category struct {
	ID   string `json:"id"`
	Name string `json:"name"`
	Icon string `json:"icon"`
}

type Registry struct {
	Version    int        `json:"version"`
	Name       string     `json:"name"`
	Updated    string     `json:"updated"`
	Categories []Category `json:"categories"`
	Apps       []StoreApp `json:"apps"`
	FetchedAt  int64      `json:"fetchedAt"`
	// Sources that couldn't be read, with why; Stale: none could, and this is
	// the catalog kept from before.
	Failed map[string]string `json:"failed,omitempty"`
	Stale  string            `json:"stale,omitempty"`
	Source string            `json:"source"`
}

// Manifest is each installed app's manifest.json.
type Manifest struct {
	ID          string   `json:"id"`
	Name        string   `json:"name"`
	Kind        string   `json:"kind"`
	Version     string   `json:"version"`
	Author      string   `json:"author"`
	Entry       string   `json:"entry"` // default index.html
	Icon        string   `json:"icon"`
	Category    string   `json:"category"`
	Description string   `json:"description"`
	Permissions []string `json:"permissions"`
	// Addons/widgets: what they plug into ("lockscreen", "home", "statusbar").
	Slots []string `json:"slots,omitempty"`
	// Set by the store at install time.
	InstalledAt int64  `json:"installedAt,omitempty"`
	Source      string `json:"source,omitempty"`
}

type AppStore struct {
	k      *Kernel
	mu     sync.Mutex
	cache  *Registry
	client *http.Client
	shotMu sync.Mutex // drawing a picture (storeshots.go)
	diskMu sync.Mutex // an app's folder being put in place or removed: one at a time
}

func NewAppStore(k *Kernel) *AppStore {
	s := &AppStore{k: k, client: &http.Client{Timeout: 60 * time.Second}}
	s.tidy()
	return s
}

// tidy puts right what a power cut in the middle of an installation left: the
// app as it was before goes back in its place, half-written files go.
func (s *AppStore) tidy() {
	ents, err := os.ReadDir(s.appsDir())
	if err != nil {
		return
	}
	for _, e := range ents {
		p := filepath.Join(s.appsDir(), e.Name())
		if dst, ok := strings.CutSuffix(p, ".old"); ok {
			if _, err := os.Stat(dst); os.IsNotExist(err) {
				log.Printf("store: %s put back (its update was cut short)", filepath.Base(dst))
				_ = renameRetry(p, dst)
				continue
			}
			_ = os.RemoveAll(p)
		} else if strings.HasSuffix(p, ".installing") {
			_ = os.RemoveAll(p)
		}
	}
}

func (s *AppStore) appsDir() string { return filepath.Join(s.k.Root, "apps") }

func (s *AppStore) registryURLs() []string {
	urls := []string{}
	if u := s.k.Settings.String("store.registry"); u != "" {
		urls = append(urls, u)
	}
	// Extra community registries, added in Store › Sources.
	if extra, ok := s.k.Settings.Path("store.sources").([]any); ok {
		for _, e := range extra {
			if u, ok := e.(string); ok && u != "" {
				urls = append(urls, u)
			}
		}
	}
	return urls
}

// Catalog returns the merged registry, refetching when older than 6 hours.
func (s *AppStore) Catalog(force bool) (*Registry, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	cacheFile := filepath.Join(s.k.Root, "cache", "registry.json")
	if s.cache == nil {
		if b, err := os.ReadFile(cacheFile); err == nil {
			var r Registry
			if json.Unmarshal(b, &r) == nil {
				s.cache = &r
			}
		}
	}
	if !force && s.cache != nil && ageOf(time.Unix(s.cache.FetchedAt, 0)) < 6*time.Hour {
		return s.cache, nil
	}
	merged := &Registry{Version: 1, Name: "KindleOS Store", FetchedAt: time.Now().Unix()}
	seenCat, seenApp := map[string]bool{}, map[string]bool{}
	var firstErr error
	for _, u := range s.registryURLs() {
		r, err := s.fetchRegistry(u)
		if err != nil {
			if firstErr == nil {
				firstErr = err
			}
			if merged.Failed == nil {
				merged.Failed = map[string]string{}
			}
			merged.Failed[u] = err.Error()
			continue
		}
		merged.Source += u + " "
		if merged.Updated < r.Updated {
			merged.Updated = r.Updated
		}
		for _, c := range r.Categories {
			if !seenCat[c.ID] {
				seenCat[c.ID] = true
				merged.Categories = append(merged.Categories, c)
			}
		}
		for _, a := range r.Apps {
			if validID(a.ID) && !seenApp[a.ID] {
				seenApp[a.ID] = true
				tidyStorePage(&a, u)
				merged.Apps = append(merged.Apps, a)
			}
		}
	}
	if len(merged.Apps) == 0 && firstErr != nil {
		if s.cache != nil {
			old := *s.cache // offline: keep showing the last catalog
			old.Failed, old.Stale = merged.Failed, firstErr.Error()
			return &old, nil
		}
		return nil, firstErr
	}
	s.cache = merged
	b, _ := json.Marshal(merged)
	_ = writeFileAtomic(cacheFile, b, 0o644)
	return merged, nil
}

func (s *AppStore) fetchRegistry(u string) (*Registry, error) {
	b, err := s.get(u, 4<<20)
	if err != nil {
		return nil, err
	}
	var r Registry
	switch {
	case isPage(b):
		return nil, errSignIn
	case json.Unmarshal(b, &r) != nil, r.Apps == nil:
		return nil, errOdd
	}
	return &r, nil
}

func (s *AppStore) get(u string, limit int64) ([]byte, error) {
	tooBig := func() error {
		if limit < 1<<20 {
			return fmt.Errorf("%s is larger than %d KB", u, limit>>10)
		}
		return fmt.Errorf("%s is larger than %d MB", u, limit>>20)
	}
	if p, ok := strings.CutPrefix(u, "file://"); ok {
		if st, err := os.Stat(p); err == nil && st.Size() > limit {
			return nil, tooBig()
		}
		return os.ReadFile(p)
	}
	req, _ := http.NewRequest("GET", u, nil)
	req.Header.Set("User-Agent", "KindleOS/"+Version)
	if tok, _ := s.k.Secrets.Get("github").(string); tok != "" && githubAddress(u) {
		req.Header.Set("Authorization", "Bearer "+tok) // optional, lifts GitHub rate limits
	}
	resp, err := s.client.Do(req)
	if err != nil {
		return nil, netWords(err)
	}
	defer resp.Body.Close()
	if resp.StatusCode != 200 {
		return nil, saidNo{req.URL.Hostname(), resp.StatusCode}
	}
	b, err := io.ReadAll(io.LimitReader(resp.Body, limit+1))
	if int64(len(b)) > limit {
		return nil, tooBig()
	}
	if err != nil {
		return nil, errCutOff
	}
	return b, nil
}

func (s *AppStore) Installed() []Manifest {
	out := []Manifest{}
	ents, _ := os.ReadDir(s.appsDir())
	for _, e := range ents {
		if !e.IsDir() {
			continue
		}
		b, err := os.ReadFile(filepath.Join(s.appsDir(), e.Name(), "manifest.json"))
		if err != nil {
			continue
		}
		var m Manifest
		if json.Unmarshal(b, &m) == nil && m.ID == e.Name() {
			if m.Entry == "" {
				m.Entry = "index.html"
			}
			out = append(out, m)
		}
	}
	sort.Slice(out, func(i, j int) bool { return strings.ToLower(out[i].Name) < strings.ToLower(out[j].Name) })
	return out
}

func (s *AppStore) Install(id string) (*Manifest, error) {
	cat, err := s.Catalog(false)
	if err != nil {
		return nil, err
	}
	var app *StoreApp
	for i := range cat.Apps {
		if cat.Apps[i].ID == id {
			app = &cat.Apps[i]
		}
	}
	if app == nil {
		return nil, fmt.Errorf("%s is not in the store", id)
	}

	if app.Kind == wikiPackKind {
		m, err := s.k.WikiPacks.Install(app)
		if err != nil {
			return nil, err
		}
		return m.manifest(), nil
	}

	files := s.simFiles(app)
	switch {
	case files != nil:
	case app.Download != "":
		b, err := s.get(app.Download, 64<<20)
		if err != nil {
			return nil, err
		}
		files, err = unzip(b, "")
		if err != nil {
			return nil, err
		}
		files = stripCommonRoot(files)
	case app.Repo != "":
		ref := app.Ref
		if ref == "" {
			ref = "main"
		}
		b, err := s.get(fmt.Sprintf("https://codeload.github.com/%s/zip/%s", app.Repo, ref), 128<<20)
		if err != nil {
			return nil, err
		}
		all, err := unzip(b, "")
		if err != nil {
			return nil, err
		}
		all = stripCommonRoot(all) // GitHub wraps everything in "<repo>-<ref>/"
		prefix := strings.Trim(app.Path, "/")
		files = map[string][]byte{}
		for name, data := range all {
			if prefix == "" {
				files[name] = data
			} else if strings.HasPrefix(name, prefix+"/") {
				files[strings.TrimPrefix(name, prefix+"/")] = data
			}
		}
	default:
		return nil, errors.New("store entry has neither download nor repo")
	}
	return s.installFiles(id, files, "store")
}

// simFiles: the simulator installs the app that lies in its own store folder,
// so that a changed game is tested before it is published (until 26 Dec 2026
// the self-test always tried GitHub's). nil: not there, or a real Kindle.
func (s *AppStore) simFiles(app *StoreApp) map[string][]byte {
	if _, sim := s.k.Dev.(*SimDevice); !sim || app.Repo == "" || !filepath.IsLocal(filepath.FromSlash(app.Path)) {
		return nil
	}
	dir := filepath.Join(s.k.Root, filepath.FromSlash(app.Path))
	files := map[string][]byte{}
	err := filepath.WalkDir(dir, func(p string, d os.DirEntry, err error) error {
		if err != nil || d.IsDir() {
			return err
		}
		b, err := os.ReadFile(p)
		if err != nil {
			return err
		}
		rel, err := filepath.Rel(dir, p)
		files[filepath.ToSlash(rel)] = b
		return err
	})
	if err != nil || files["manifest.json"] == nil {
		return nil
	}
	return files
}

// installFiles installs an app's files (manifest.json among them) as id:
// staged in a folder of its own, then swapped in, so a failed update never
// leaves a half-installed app. source: "store" or "dev".
func (s *AppStore) installFiles(id string, files map[string][]byte, source string) (*Manifest, error) {
	mb, ok := files["manifest.json"]
	if !ok {
		return nil, errors.New("package has no manifest.json")
	}
	var m Manifest
	if err := json.Unmarshal(mb, &m); err != nil {
		return nil, fmt.Errorf("manifest.json: %w", err)
	}
	if m.ID != id {
		return nil, fmt.Errorf("manifest id %q does not match store id %q", m.ID, id)
	}

	// Stage into a temp folder, then swap, so a failed update never leaves
	// a half-installed app behind. User data (data/<id>) is untouched.
	s.diskMu.Lock()
	defer s.diskMu.Unlock()
	dst := filepath.Join(s.appsDir(), id)
	stage := dst + ".installing"
	_ = os.RemoveAll(stage)
	defer os.RemoveAll(stage) // whatever goes wrong, nothing half written stays
	for name, data := range files {
		p, err := bookread.SafeJoin(stage, name)
		if err != nil {
			return nil, err
		}
		if err := os.MkdirAll(filepath.Dir(p), 0o755); err != nil {
			return nil, err
		}
		if err := os.WriteFile(p, data, 0o644); err != nil {
			return nil, err
		}
	}
	m.InstalledAt = time.Now().Unix()
	m.Source = source
	if m.Entry == "" {
		m.Entry = "index.html"
	}
	mb, _ = json.MarshalIndent(m, "", "  ")
	if err := os.WriteFile(filepath.Join(stage, "manifest.json"), mb, 0o644); err != nil {
		return nil, err
	}
	_ = os.RemoveAll(dst + ".old")
	if _, err := os.Stat(dst); err == nil {
		if err := renameRetry(dst, dst+".old"); err != nil {
			return nil, err
		}
	}
	if err := renameRetry(stage, dst); err != nil {
		_ = renameRetry(dst+".old", dst)
		return nil, err
	}
	_ = os.RemoveAll(dst + ".old")
	s.k.Events.Publish("apps", map[string]string{"installed": id})
	return &m, nil
}

// renameRetry renames, trying again for up to two seconds: on Windows (the
// simulator) a folder whose files were just written can be held for a moment
// by a virus scanner, and the rename is refused ("Access is denied").
func renameRetry(from, to string) error {
	var err error
	for i := 0; i < 12; i++ {
		if err = os.Rename(from, to); err == nil || os.IsNotExist(err) {
			return err
		}
		time.Sleep(time.Duration(30+20*i) * time.Millisecond)
	}
	return err
}

func (s *AppStore) Uninstall(id string, keepData bool) error {
	if !validID(id) {
		return errors.New("invalid app id")
	}
	if s.k.WikiPacks.Has(id) {
		return s.k.WikiPacks.Remove(id)
	}
	s.diskMu.Lock()
	defer s.diskMu.Unlock()
	if _, err := os.Stat(filepath.Join(s.appsDir(), id)); err != nil {
		return errors.New("that app isn’t installed") // "notes" is no Store app: its data isn't to go
	}
	// Windows (the simulator) refuses while another request reads the app's
	// manifest: a moment later it goes
	err := os.RemoveAll(filepath.Join(s.appsDir(), id))
	for i := 0; err != nil && i < 5; i++ {
		time.Sleep(100 * time.Millisecond)
		err = os.RemoveAll(filepath.Join(s.appsDir(), id))
	}
	if err != nil {
		return err
	}
	if !keepData {
		_ = s.k.KV.DropApp(id)
	}
	s.k.Events.Publish("apps", map[string]string{"removed": id})
	return nil
}

func unzip(b []byte, _ string) (map[string][]byte, error) {
	if isPage(b) {
		return nil, errSignIn
	}
	zr, err := zip.NewReader(bytes.NewReader(b), int64(len(b)))
	if err != nil {
		return nil, errors.New("What came isn’t the app: its package is damaged. Try again later.")
	}
	out := map[string][]byte{}
	var total int64
	for _, f := range zr.File {
		if f.FileInfo().IsDir() {
			continue
		}
		name := path.Clean(strings.ReplaceAll(f.Name, "\\", "/"))
		if strings.HasPrefix(name, "../") || strings.HasPrefix(name, "/") || name == ".." {
			return nil, fmt.Errorf("unsafe path in zip: %s", f.Name)
		}
		total += int64(f.UncompressedSize64)
		if total > 256<<20 {
			return nil, errors.New("package unpacks to more than 256 MB")
		}
		rc, err := f.Open()
		if err != nil {
			return nil, err
		}
		data, err := io.ReadAll(rc)
		rc.Close()
		if err != nil {
			return nil, err
		}
		out[name] = data
	}
	return out, nil
}

// stripCommonRoot removes a single top-level folder shared by every file.
func stripCommonRoot(files map[string][]byte) map[string][]byte {
	root := ""
	for name := range files {
		i := strings.Index(name, "/")
		if i < 0 {
			return files
		}
		if root == "" {
			root = name[:i+1]
		} else if !strings.HasPrefix(name, root) {
			return files
		}
	}
	out := map[string][]byte{}
	for name, d := range files {
		out[strings.TrimPrefix(name, root)] = d
	}
	return out
}

func (s *AppStore) Routes(mux *routeMux) {
	mux.HandleFunc("/api/store/catalog", func(w http.ResponseWriter, r *http.Request) {
		cat, err := s.Catalog(r.URL.Query().Get("refresh") == "1")
		if err != nil {
			writeErr(w, 502, err)
			return
		}
		writeJSON(w, cat)
	})
	mux.HandleFunc("/api/store/shot", s.shotRoute)
	mux.HandleFunc("/api/store/installed", func(w http.ResponseWriter, r *http.Request) {
		writeJSON(w, s.Installed())
	})
	mux.HandleFunc("/api/store/install", func(w http.ResponseWriter, r *http.Request) {
		var in struct{ ID string }
		if err := readJSON(r, &in); err != nil || !validID(in.ID) {
			writeErr(w, 400, errors.New("give a valid id"))
			return
		}
		m, err := s.Install(in.ID)
		if err != nil {
			writeErr(w, 502, err)
			return
		}
		writeJSON(w, m)
	})
	mux.HandleFunc("/api/store/uninstall", func(w http.ResponseWriter, r *http.Request) {
		var in struct {
			ID       string
			KeepData bool
		}
		if err := readJSON(r, &in); err != nil {
			writeErr(w, 400, err)
			return
		}
		if err := s.Uninstall(in.ID, in.KeepData); err != nil {
			writeErr(w, 400, err)
			return
		}
		writeJSON(w, map[string]bool{"ok": true})
	})
}
