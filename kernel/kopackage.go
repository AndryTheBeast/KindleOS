package main

// KOReader from the Store (item 66): fetched from KOReader's own releases on
// GitHub, checked against the SHA-256 GitHub gives for the file, and unpacked
// into the Kindle's koreader folder. It is the one thing KindleOS puts outside
// its own folders, so the Store says what comes, from where and how large
// before anything is downloaded.
//
// Only the program's own files are written or removed. The names in the
// package are kept in koreader/kindleos-files.txt, and Remove takes away those
// and nothing else: settings, reading places, dictionaries and whatever else
// lies in that folder stay. A KOReader somebody put there by hand has no such
// list, so it can be updated from here, but not removed.
//
//	GET  /api/koreader/release[?refresh=1]  {version, size, at, newer}
//	POST /api/koreader/install              then the event "koget" {done, total, state, error}
//	POST /api/koreader/stop                 ends the download
//	POST /api/koreader/remove

import (
	"archive/zip"
	"context"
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
	"strconv"
	"strings"
	"sync"
	"time"
)

const (
	koReleases   = "https://api.github.com/repos/koreader/koreader/releases/latest"
	koList       = "kindleos-files.txt" // in the koreader folder: what the package brought
	koMaxZip     = 150 << 20
	koMaxFiles   = 20000
	koMaxSpace   = 600 << 20
	koReleaseAge = 6 * time.Hour
)

type koRelease struct {
	Version string `json:"version"`
	Size    int64  `json:"size"`
	At      string `json:"at"` // 2026-08-01
	Newer   bool   `json:"newer"`

	url, sum string
	asked    time.Time
}

// koPackage is the download and what lies on the Kindle.
type koPackage struct {
	o      *KOReader
	client *http.Client
	source string // the releases' address (tests have their own)

	mu     sync.Mutex
	last   *koRelease
	stop   context.CancelFunc
	busy   bool
	done   int64
	total  int64
	state  string
	failed string
}

func newKOPackage(o *KOReader) *koPackage {
	return &koPackage{o: o, client: packClient(), source: koReleases}
}

func (p *koPackage) folder() string { return filepath.Join(p.o.k.userRoot(), "koreader") }

// installed is the version on the Kindle, as KOReader's own file says it.
func (p *koPackage) installed() string {
	b, _ := os.ReadFile(filepath.Join(p.folder(), "git-rev"))
	v, _, _ := strings.Cut(strings.TrimSpace(string(b)), "_")
	if len(v) > 40 {
		v = v[:40]
	}
	return strings.TrimPrefix(v, "v")
}

// koPlatform: which of KOReader's packages this Kindle runs. From firmware
// 5.16.3 on the Kindle's programs are built for hard floating point, and so
// must KOReader be; the loader's name tells which.
func koPlatform(k *Kernel) string {
	if k.Sim {
		return "kindlehf"
	}
	if _, err := os.Stat("/lib/ld-linux-armhf.so.3"); err == nil {
		return "kindlehf"
	}
	return "kindlepw2"
}

// verNumbers: "2026.07.1-12-gabc" → 2026 7 1 (what follows a hyphen is a build
// between two releases).
func verNumbers(v string) []int {
	v, _, _ = strings.Cut(strings.TrimPrefix(v, "v"), "-")
	out := []int{}
	for _, s := range strings.Split(v, ".") {
		n, _ := strconv.Atoi(s)
		out = append(out, n)
	}
	return out
}

func verNewer(a, b string) bool {
	x, y := verNumbers(a), verNumbers(b)
	for i := 0; i < len(x) || i < len(y); i++ {
		var p, q int
		if i < len(x) {
			p = x[i]
		}
		if i < len(y) {
			q = y[i]
		}
		if p != q {
			return p > q
		}
	}
	return false
}

func koOffline(error) error {
	return errors.New("KOReader’s releases can’t be reached. Is the Wi‑Fi on?")
}

// release is KOReader's newest, asked for at most every six hours.
func (p *koPackage) release(force bool) (*koRelease, error) {
	p.mu.Lock()
	last := p.last
	p.mu.Unlock()
	if last == nil || force || time.Since(last.asked) > koReleaseAge {
		r, err := p.ask()
		if err != nil {
			return nil, err
		}
		p.mu.Lock()
		p.last, last = r, r
		p.mu.Unlock()
	}
	out := *last
	have := p.installed()
	out.Newer = p.o.There() && have != "" && verNewer(out.Version, have)
	return &out, nil
}

// The simulator, and the self-test's sandbox, never fetch the real thing: they
// have a small package of their own making.
const koSampleURL = "sample:"

func koSample(ctx context.Context, to string, tell func(done int64)) error {
	for i := int64(1); i <= 5; i++ {
		select {
		case <-ctx.Done():
			return errPackStopped
		case <-time.After(500 * time.Millisecond):
		}
		tell(i)
	}
	out, err := os.Create(to)
	if err != nil {
		return err
	}
	defer out.Close()
	z := zip.NewWriter(out)
	for name, text := range map[string]string{"koreader.sh": "#!/bin/sh\n", "reader.lua": "-- a stand-in\n", "git-rev": "v2026.07.1_2026-08-01\n", "plugins/sample.koplugin/main.lua": "-- a stand-in\n"} {
		w, err := z.Create("koreader/" + name)
		if err != nil {
			return err
		}
		if _, err := w.Write([]byte(text)); err != nil {
			return err
		}
	}
	return z.Close()
}

func (p *koPackage) ask() (*koRelease, error) {
	if p.o.k.Sim && p.source == koReleases {
		return &koRelease{Version: "2026.07.1", Size: 40708065, At: "2026-08-01", url: koSampleURL, asked: time.Now()}, nil
	}
	var b []byte
	var err error
	if file, ok := strings.CutPrefix(p.source, "file://"); ok {
		b, err = os.ReadFile(file)
	} else {
		var resp *http.Response
		req, e := http.NewRequest(http.MethodGet, p.source, nil)
		if e != nil {
			return nil, e
		}
		req.Header.Set("User-Agent", "KindleOS/"+Version)
		req.Header.Set("Accept", "application/vnd.github+json")
		ctx, cancel := context.WithTimeout(context.Background(), 40*time.Second)
		defer cancel()
		if resp, err = p.client.Do(req.WithContext(ctx)); err == nil {
			defer resp.Body.Close()
			if resp.StatusCode == 403 || resp.StatusCode == 429 {
				return nil, errors.New("GitHub answers no more questions for now. Try again in an hour.")
			}
			if resp.StatusCode != 200 {
				return nil, saidNo{"GitHub", resp.StatusCode}
			}
			b, err = io.ReadAll(io.LimitReader(resp.Body, 4<<20))
		}
	}
	if err != nil {
		return nil, koOffline(err)
	}
	return koParse(b, koPlatform(p.o.k))
}

// koParse finds this Kindle's package in GitHub's answer.
func koParse(b []byte, platform string) (*koRelease, error) {
	var in struct {
		Tag    string `json:"tag_name"`
		At     string `json:"published_at"`
		Assets []struct {
			Name   string `json:"name"`
			Size   int64  `json:"size"`
			Digest string `json:"digest"`
			URL    string `json:"browser_download_url"`
		} `json:"assets"`
	}
	if json.Unmarshal(b, &in) != nil || in.Tag == "" {
		return nil, errors.New("GitHub’s answer couldn’t be read. Try again later.")
	}
	for _, a := range in.Assets {
		if a.Name != "koreader-"+platform+"-"+in.Tag+".zip" {
			continue
		}
		sum, ok := strings.CutPrefix(strings.ToLower(a.Digest), "sha256:")
		if !ok || len(sum) != 64 {
			return nil, errors.New("KOReader’s newest package has no checksum, so KindleOS doesn’t take it.")
		}
		r := &koRelease{Version: strings.TrimPrefix(in.Tag, "v"), Size: a.Size, url: a.URL, sum: sum, asked: time.Now()}
		if len(in.At) >= 10 {
			r.At = in.At[:10]
		}
		return r, nil
	}
	return nil, errors.New("KOReader’s newest release has no package for this Kindle.")
}

func (p *koPackage) say(done, total int64, state, failed string) {
	p.mu.Lock()
	p.done, p.total, p.state, p.failed = done, total, state, failed
	p.mu.Unlock()
	d := map[string]any{"done": done, "total": total, "state": state}
	if failed != "" {
		d["error"] = failed
	}
	p.o.k.Events.Publish("koget", d)
}

// running: KOReader is open, from here or from KUAL.
func (o *KOReader) running() bool {
	if o.Open() {
		return true
	}
	for _, p := range procTable() {
		if p.Name == "reader.lua" || p.Name == "koreader.sh" {
			return true
		}
	}
	return false
}

var errKOBusy = errors.New("KOReader is being downloaded already")

// begin starts the download and answers at once.
func (p *koPackage) begin() error {
	if p.o.running() {
		return errors.New("Close KOReader first.")
	}
	rel, err := p.release(false)
	if err != nil {
		return err
	}
	p.mu.Lock()
	if p.busy {
		p.mu.Unlock()
		return errKOBusy
	}
	ctx, cancel := context.WithCancel(context.Background())
	p.busy, p.stop = true, cancel
	p.mu.Unlock()
	p.say(0, rel.Size, "", "")
	go func() {
		err := p.get(ctx, rel)
		cancel()
		p.mu.Lock()
		p.busy, p.stop = false, nil
		p.mu.Unlock()
		switch {
		case errors.Is(err, errPackStopped):
			p.say(0, 0, "stopped", "")
		case err != nil:
			log.Printf("koreader: %v", err)
			p.say(0, 0, "failed", err.Error())
		default:
			log.Printf("koreader: %s installed", rel.Version)
			p.say(rel.Size, rel.Size, "installed", "")
		}
	}()
	return nil
}

func (p *koPackage) get(ctx context.Context, rel *koRelease) error {
	k := p.o.k
	work := filepath.Join(k.Root, "cache", "koreader-new")
	_ = os.RemoveAll(work)
	if err := os.MkdirAll(work, 0o755); err != nil {
		return err
	}
	defer os.RemoveAll(work)
	// the package and what comes out of it: about three times its size
	if free, total := diskSpace(k.Root); total > 0 && free < (rel.Size*4)>>20+20 {
		return fmt.Errorf("Not enough room on the Kindle: KOReader needs %d MB and %d MB are free.", (rel.Size*4)>>20+20, free)
	}
	pack := filepath.Join(work, "koreader.zip")
	if rel.url == koSampleURL {
		if err := koSample(ctx, pack, func(n int64) { p.say(rel.Size/6*n, rel.Size, "", "") }); err != nil {
			return err
		}
		return p.unpack(ctx, rel, pack, work)
	}
	f := &packFetch{k: k, client: p.client, url: rel.url, size: rel.Size, max: koMaxZip,
		tooLarge: "KOReader’s package is larger than KindleOS takes (150 MB).", offline: koOffline,
		progress: func(done, total int64) { p.say(done, total, "", "") }}
	sum, err := f.to(ctx, pack)
	if err != nil {
		return err
	}
	if sum != rel.sum {
		return errors.New("The download doesn’t match KOReader’s checksum. Try again.")
	}
	return p.unpack(ctx, rel, pack, work)
}

func (p *koPackage) unpack(ctx context.Context, rel *koRelease, pack, work string) error {
	k := p.o.k
	p.say(rel.Size, rel.Size, "unpacking", "")
	k.downloading(1) // still awake while it unpacks
	defer k.downloading(-1)
	names, err := koUnpack(ctx, pack, work)
	if err != nil {
		return err
	}
	_ = os.Remove(pack)
	if p.o.running() {
		return errors.New("KOReader was opened meanwhile. Close it, then try again.")
	}
	return p.put(filepath.Join(work, "koreader"), names)
}

// koUnpack writes the package's koreader folder under dir and answers its
// files' names, relative to that folder. The package also has a menu entry for
// KUAL; that folder isn't ours to change, so it is left out.
func koUnpack(ctx context.Context, pack, dir string) ([]string, error) {
	bad := errors.New("KOReader’s package isn’t what KindleOS expected, so nothing was changed.")
	z, err := zip.OpenReader(pack)
	if err != nil {
		return nil, bad
	}
	defer z.Close()
	if len(z.File) > koMaxFiles {
		return nil, bad
	}
	var names []string
	var space int64
	seen := map[string]bool{}
	for _, f := range z.File {
		if ctx.Err() != nil {
			return nil, errPackStopped
		}
		rel, ok := strings.CutPrefix(f.Name, "koreader/")
		if !ok || rel == "" || strings.HasSuffix(rel, "/") {
			continue
		}
		if !f.Mode().IsRegular() || path.Clean(rel) != rel || !filepath.IsLocal(filepath.FromSlash(rel)) || strings.ContainsAny(rel, "\\\n\r") {
			return nil, bad
		}
		if rel == koList || koTheirs(rel) {
			continue
		}
		to := filepath.Join(dir, "koreader", filepath.FromSlash(rel))
		if err := os.MkdirAll(filepath.Dir(to), 0o755); err != nil {
			return nil, err
		}
		n, err := koWrite(f, to, koMaxSpace-space)
		if err != nil {
			return nil, err
		}
		if space += n; space >= koMaxSpace {
			return nil, bad
		}
		if !seen[rel] {
			seen[rel] = true
			names = append(names, rel)
		}
	}
	for _, need := range []string{"koreader.sh", "reader.lua", "git-rev"} {
		if !seen[need] {
			return nil, bad
		}
	}
	sort.Strings(names)
	return names, nil
}

func koWrite(f *zip.File, to string, room int64) (int64, error) {
	src, err := f.Open()
	if err != nil {
		return 0, err
	}
	defer src.Close()
	out, err := os.OpenFile(to, os.O_CREATE|os.O_WRONLY|os.O_TRUNC, 0o755)
	if err != nil {
		return 0, err
	}
	n, err := io.Copy(out, io.LimitReader(src, room))
	if e := out.Close(); err == nil {
		err = e
	}
	return n, err
}

// koTheirs: what KOReader writes for its reader (settings, places, words
// looked up). A package has none of it; if one ever did, it isn't taken.
func koTheirs(rel string) bool {
	switch top, _, _ := strings.Cut(rel, "/"); top {
	case "settings", "history", "docsettings", "hashdocsettings", "cache", "clipboard", "screenshots", "patches", "styletweaks",
		"settings.reader.lua", "defaults.persistent.lua", "defaults.custom.lua", "history.lua", "crash.log":
		return true
	}
	return strings.HasPrefix(rel, "settings.reader.lua")
}

// put moves the new files into the koreader folder. The start script comes
// last: until then the old one starts the old program.
func (p *koPackage) put(from string, names []string) error {
	to := p.folder()
	old := p.list()
	if err := os.MkdirAll(to, 0o755); err != nil {
		return err
	}
	ordered := append([]string{}, names...)
	sort.SliceStable(ordered, func(i, j int) bool { return ordered[i] != "koreader.sh" && ordered[j] == "koreader.sh" })
	// first the list, so that a move cut short can be taken away or done again
	both := append(append([]string{}, old...), names...)
	if err := p.keepList(both); err != nil {
		return err
	}
	for _, n := range ordered {
		dst := filepath.Join(to, filepath.FromSlash(n))
		if err := os.MkdirAll(filepath.Dir(dst), 0o755); err != nil {
			return err
		}
		if err := renameRetry(filepath.Join(from, filepath.FromSlash(n)), dst); err != nil {
			return fmt.Errorf("KOReader’s files couldn’t all be written (%v). Download it again.", err)
		}
	}
	// what the last package had and this one hasn't
	now := map[string]bool{}
	for _, n := range names {
		now[n] = true
	}
	var gone []string
	for _, n := range old {
		if !now[n] {
			gone = append(gone, n)
		}
	}
	p.erase(gone)
	return p.keepList(names)
}

// list is what our last package brought (nothing: it wasn't put there by us).
func (p *koPackage) list() []string {
	b, err := os.ReadFile(filepath.Join(p.folder(), koList))
	if err != nil {
		return nil
	}
	var out []string
	for _, l := range strings.Split(string(b), "\n") {
		l = strings.TrimRight(l, "\r")
		if l != "" && !strings.HasPrefix(l, "#") && path.Clean(l) == l && filepath.IsLocal(filepath.FromSlash(l)) && !koTheirs(l) {
			out = append(out, l)
		}
	}
	return out
}

func (p *koPackage) keepList(names []string) error {
	s := "# KOReader's own files, as KindleOS unpacked them. The Store's Remove takes away these and nothing else.\n" + strings.Join(names, "\n") + "\n"
	return writeFileAtomic(filepath.Join(p.folder(), koList), []byte(s), 0o644)
}

// erase takes files away, then the folders that are empty without them.
func (p *koPackage) erase(names []string) {
	dirs := map[string]bool{}
	for _, n := range names {
		_ = os.Remove(filepath.Join(p.folder(), filepath.FromSlash(n)))
		for d := path.Dir(n); d != "."; d = path.Dir(d) {
			dirs[d] = true
		}
	}
	var deep []string
	for d := range dirs {
		deep = append(deep, d)
	}
	sort.Slice(deep, func(i, j int) bool { return len(deep[i]) > len(deep[j]) })
	for _, d := range deep {
		_ = os.Remove(filepath.Join(p.folder(), filepath.FromSlash(d))) // only when empty
	}
}

func (p *koPackage) remove() error {
	if p.o.running() {
		return errors.New("Close KOReader first.")
	}
	p.mu.Lock()
	busy := p.busy
	p.mu.Unlock()
	if busy {
		return errKOBusy
	}
	names := p.list()
	if len(names) == 0 {
		return errors.New("KindleOS didn’t put this KOReader here, so it doesn’t remove it. Delete its folder from a computer.")
	}
	p.erase(names)
	_ = os.Remove(filepath.Join(p.folder(), koList))
	_ = os.Remove(p.folder()) // only when nothing of the reader's is left in it
	log.Printf("koreader: removed (%d files)", len(names))
	return nil
}

// about is what the Store shows of it.
func (p *koPackage) about(out map[string]any) {
	p.mu.Lock()
	defer p.mu.Unlock()
	out["busy"], out["done"], out["total"], out["state"] = p.busy, p.done, p.total, p.state
	if p.failed != "" {
		out["error"] = p.failed
	}
	if p.o.There() {
		out["version"], out["ours"] = p.installed(), len(p.list()) > 0
	}
}

func (p *koPackage) routes(mux *routeMux) {
	mux.HandleFunc("/api/koreader/release", func(w http.ResponseWriter, r *http.Request) {
		rel, err := p.release(r.URL.Query().Get("refresh") == "1")
		if err != nil {
			writeErr(w, 502, err)
			return
		}
		writeJSON(w, rel)
	})
	post := func(at string, do func() error) {
		mux.HandleFunc(at, func(w http.ResponseWriter, r *http.Request) {
			if r.Method != http.MethodPost {
				writeErr(w, 405, errors.New("POST only"))
				return
			}
			if err := do(); err != nil {
				code := 400
				if errors.Is(err, errKOBusy) {
					code = 409
				}
				writeErr(w, code, err)
				return
			}
			writeJSON(w, map[string]any{"ok": true})
		})
	}
	post("/api/koreader/install", p.begin)
	post("/api/koreader/remove", p.remove)
	post("/api/koreader/stop", func() error {
		p.mu.Lock()
		defer p.mu.Unlock()
		if p.stop != nil {
			p.stop()
		}
		return nil
	})
}
