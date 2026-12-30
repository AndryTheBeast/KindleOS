package main

import (
	"bytes"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"image"
	"net/http"
	"net/url"
	"os"
	"path"
	"path/filepath"
	"regexp"
	"sort"
	"strconv"
	"strings"
	"time"

	"github.com/AndryTheBeast/KindleOS/kernel/bookread"
)

// What a Store page shows besides its name and version: pictures of the app,
// its features and what it can do (item 56). All of it comes from a catalog,
// so from anyone: a wrong shape is left out instead of refusing the whole
// catalog, and a picture is never passed on as it came. It is fetched from
// beside its registry.json, checked, drawn again as a gray PNG in two sizes
// (small, for the page; full, for a tap on it) and kept in cache/shots/, so
// the page is quick and works without Wi‑Fi the next time.

const (
	shotMax    = 400 << 10 // a picture's download
	shotSmallW = 480
	shotsKept  = 160 // files in cache/shots: 80 pictures, about 4 MB

	storeMaxShots     = 8
	storeMaxFeatures  = 12
	storeMaxFunctions = 24
)

// StoreShot is a picture on a Store page: a file beside the registry.json, by
// its relative path, and a line under it. A plain string is the file alone.
type StoreShot struct {
	File    string `json:"file"`
	Caption string `json:"caption,omitempty"`
}

func (s *StoreShot) UnmarshalJSON(b []byte) error {
	type plain StoreShot
	if json.Unmarshal(b, &s.File) != nil && json.Unmarshal(b, (*plain)(s)) != nil {
		*s = StoreShot{}
	}
	return nil
}

// StoreFunction is one thing the app can do: its name and a sentence on how.
// A plain string is the name alone.
type StoreFunction struct {
	Title string `json:"title"`
	Text  string `json:"text,omitempty"`
}

func (f *StoreFunction) UnmarshalJSON(b []byte) error {
	type plain StoreFunction
	if json.Unmarshal(b, &f.Title) != nil && json.Unmarshal(b, (*plain)(f)) != nil {
		*f = StoreFunction{}
	}
	return nil
}

// storeLines is a list of short texts; anything that isn't one is left out.
type storeLines []string

func (l *storeLines) UnmarshalJSON(b []byte) error {
	var raw []json.RawMessage
	*l = nil
	if json.Unmarshal(b, &raw) != nil {
		return nil
	}
	for _, r := range raw {
		var s string
		if json.Unmarshal(r, &s) == nil && strings.TrimSpace(s) != "" {
			*l = append(*l, strings.TrimSpace(s))
		}
	}
	return nil
}

// tidyStorePage readies an entry of the registry at u for its page: where it
// came from (never what the entry says about that itself), and no more
// pictures and lines than a page can use.
func tidyStorePage(a *StoreApp, u string) {
	a.From = u
	shots := []StoreShot{}
	for _, s := range a.Screenshots {
		if shotFile.MatchString(s.File) && len(shots) < storeMaxShots {
			shots = append(shots, s)
		}
	}
	a.Screenshots = shots
	funcs := []StoreFunction{}
	for _, f := range a.Functions {
		if strings.TrimSpace(f.Title) != "" && len(funcs) < storeMaxFunctions {
			funcs = append(funcs, f)
		}
	}
	a.Functions = funcs
	if len(a.Features) > storeMaxFeatures {
		a.Features = a.Features[:storeMaxFeatures]
	}
}

// A picture's path: names with no dot in front, so never "..", at most six
// deep, a PNG or a JPEG.
var shotFile = regexp.MustCompile(`^([A-Za-z0-9_][A-Za-z0-9_.\-]*/){0,5}[A-Za-z0-9_][A-Za-z0-9_.\-]*\.(png|jpg|jpeg)$`)

// shotURL is the address of a picture named in the registry at reg.
func shotURL(reg, file string) (string, error) {
	if !shotFile.MatchString(file) {
		return "", fmt.Errorf("%q is not a picture's path", file)
	}
	if p, ok := strings.CutPrefix(reg, "file://"); ok {
		return "file://" + path.Join(path.Dir(filepath.ToSlash(p)), file), nil
	}
	u, err := url.Parse(reg)
	if err != nil || u.Host == "" || (u.Scheme != "https" && u.Scheme != "http") {
		return "", errors.New("the catalog has no address to get pictures from")
	}
	return (&url.URL{Scheme: u.Scheme, Host: u.Host, Path: path.Join("/", path.Dir("/"+u.Path), file)}).String(), nil
}

// drawShot checks a downloaded picture and draws it again in the Kindle's 16
// grays: full (never larger than the screen) and small.
func drawShot(b []byte) (full, small []byte, err error) {
	c, _, err := image.DecodeConfig(bytes.NewReader(b))
	if err != nil {
		return nil, nil, errors.New("this picture can't be read")
	}
	if c.Width < 100 || c.Height < 100 || c.Width > 2600 || c.Height > 2600 {
		return nil, nil, fmt.Errorf("a picture of %d × %d is no picture of a screen", c.Width, c.Height)
	}
	img, _, err := image.Decode(bytes.NewReader(b))
	if err != nil {
		return nil, nil, errors.New("this picture can't be read")
	}
	g := bookread.OnPaper(img)
	w, h := g.Rect.Dx(), g.Rect.Dy()
	if w > bookread.ShotW || h > bookread.ShotH {
		k := min(float64(bookread.ShotW)/float64(w), float64(bookread.ShotH)/float64(h))
		w, h = max(1, int(float64(w)*k)), max(1, int(float64(h)*k))
	}
	if full, err = bookread.Gray16PNG(bookread.ShrinkGray(g, w, h)); err != nil {
		return nil, nil, err
	}
	sw := min(shotSmallW, w)
	small, err = bookread.Gray16PNG(bookread.ShrinkGray(g, sw, max(1, h*sw/w)))
	return full, small, err
}

// localShot is our own copy of a picture: the package carries the first
// party apps' (store/), so their pages have pictures without Wi‑Fi. same
// says whether it is of the version the catalog offers.
func (s *AppStore) localShot(a *StoreApp, file string) (b []byte, same bool) {
	if a.From != s.k.Settings.String("store.registry") {
		return nil, false
	}
	dir := filepath.Join(s.k.Root, "store")
	b, err := s.get(fileURL(filepath.Join(dir, filepath.FromSlash(file))), shotMax)
	if err != nil {
		return nil, false
	}
	var own Registry
	if rb, err := os.ReadFile(filepath.Join(dir, "registry.json")); err == nil && json.Unmarshal(rb, &own) == nil {
		for _, o := range own.Apps {
			same = same || o.ID == a.ID && o.Version == a.Version
		}
	}
	return b, same
}

var errNoShot = errors.New("no such picture")

// Shot is picture n (from 1) of an app's page, as a PNG file on the Kindle.
func (s *AppStore) Shot(id string, n int, small bool) (string, error) {
	cat, err := s.Catalog(false)
	if err != nil {
		return "", err
	}
	var app *StoreApp
	for i := range cat.Apps {
		if cat.Apps[i].ID == id {
			app = &cat.Apps[i]
		}
	}
	if app == nil || n < 1 || n > len(app.Screenshots) {
		return "", errNoShot
	}
	file := app.Screenshots[n-1].File
	u, err := shotURL(app.From, file)
	if err != nil {
		return "", err
	}
	sum := sha256.Sum256([]byte(u + "|" + app.Version))
	dir := filepath.Join(s.k.Root, "cache", "shots")
	base := filepath.Join(dir, hex.EncodeToString(sum[:10]))
	name := func(small bool) string {
		if small {
			return base + "-s.png"
		}
		return base + ".png"
	}
	if st, err := os.Stat(name(small)); err == nil && st.Size() > 0 {
		now := time.Now()
		_ = os.Chtimes(name(small), now, now) // the last looked at is the last to go
		return name(small), nil
	}
	b, same := s.localShot(app, file)
	if !same {
		if got, err := s.get(u, shotMax); err == nil {
			b = got
		} else if b == nil {
			return "", err
		}
	}
	s.shotMu.Lock() // one picture in memory at a time
	defer s.shotMu.Unlock()
	full, little, err := drawShot(b)
	if err != nil {
		return "", err
	}
	if err := os.MkdirAll(dir, 0o755); err != nil {
		return "", err
	}
	if err := writeFileAtomic(name(false), full, 0o644); err != nil {
		return "", err
	}
	if err := writeFileAtomic(name(true), little, 0o644); err != nil {
		return "", err
	}
	trimShots(dir, shotsKept)
	return name(small), nil
}

// trimShots keeps the n files looked at last.
func trimShots(dir string, n int) {
	ents, _ := os.ReadDir(dir)
	if len(ents) <= n {
		return
	}
	type old struct {
		name string
		at   time.Time
	}
	all := []old{}
	for _, e := range ents {
		if i, err := e.Info(); err == nil {
			all = append(all, old{e.Name(), i.ModTime()})
		}
	}
	sort.Slice(all, func(i, j int) bool { return all[i].at.After(all[j].at) })
	for i := n; i < len(all); i++ {
		_ = os.Remove(filepath.Join(dir, all[i].name))
	}
}

// githubAddress says whether u is GitHub's own, over https: only there does
// the user's GitHub token go. (It went to any address with "github" in it,
// so another source's https://example.com/github/registry.json got it too.)
func githubAddress(u string) bool {
	p, err := url.Parse(u)
	if err != nil || p.Scheme != "https" || p.User != nil {
		return false
	}
	h := strings.ToLower(p.Host)
	return h == "github.com" || strings.HasSuffix(h, ".github.com") || strings.HasSuffix(h, ".githubusercontent.com")
}

func (s *AppStore) shotRoute(w http.ResponseWriter, r *http.Request) {
	q := r.URL.Query()
	n, _ := strconv.Atoi(q.Get("n"))
	f, err := s.Shot(q.Get("id"), n, q.Get("small") == "1")
	if err != nil {
		code := 502
		if errors.Is(err, errNoShot) {
			code = 404
		}
		writeErr(w, code, err)
		return
	}
	w.Header().Set("Content-Type", "image/png")
	w.Header().Set("Cache-Control", "private, max-age=3600")
	http.ServeFile(w, r, f)
}
