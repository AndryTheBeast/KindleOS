package main

// The Kindle's models as packs (item 77). The understanding of a request is a
// part of kosd; a model of meanings (.kte) and a speaking model (.ktm) are
// files in packs/ai, and this is how they come there without a computer: a
// list (models.json, in a branch of its own as the dictionaries' is), read
// only when the owner opens it, and a download on the owner's tap, with its
// progress, a Stop, a check of the free space before and of the checksum
// after. Nothing is ever fetched by itself.
//
// A speaking model is larger than a branch takes (GitHub: 100 MB a file). It
// lies there in parts: the list names them in their order, and each is fetched
// to its place in the one file, which is then checked whole.

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"log"
	"net/http"
	"net/url"
	"os"
	"path/filepath"
	"strings"
	"time"
)

// tinyCatalogURL: where the list is published. The setting ai.catalog names
// another (a test's, or your own).
var tinyCatalogURL = "https://raw.githubusercontent.com/AndryTheBeast/KindleOS/models/models.json"

type tinyOffer struct {
	ID       string     `json:"id"`   // its file's name without the ending
	Kind     string     `json:"kind"` // talk | words
	Name     string     `json:"name"`
	Does     string     `json:"does"`  // one line: what it is for
	Langs    string     `json:"langs"` // "English", "English and Portuguese"
	Size     int64      `json:"size"`
	Sha256   string     `json:"sha256"`
	MemMB    int        `json:"memMB"` // what must be free while it works
	Source   string     `json:"source"`
	License  string     `json:"license"`
	Download string     `json:"download"`
	Parts    []tinyPart `json:"parts,omitempty"` // instead of download: the file in pieces
	// filled in here:
	File      string `json:"file"`
	Installed bool   `json:"installed"`
}

type tinyPart struct {
	Size     int64  `json:"size"`
	Download string `json:"download"`
}

const tinyPartsMax = 64

type tinyCatalog struct {
	Updated string      `json:"updated"`
	Models  []tinyOffer `json:"models"`
}

type tinyJob struct {
	ID     string `json:"id"`
	Name   string `json:"name"`
	File   string `json:"file"`
	State  string `json:"state"` // getting | checking | failed
	Done   int64  `json:"done"`
	Total  int64  `json:"total"`
	Error  string `json:"error,omitempty"`
	cancel context.CancelFunc
}

var errNoTinyList = errors.New("There is no list of models to download from yet.")

func (t *tinyAI) catalogURL() string {
	if u := t.k.Settings.String("ai.catalog"); u != "" {
		return u
	}
	return tinyCatalogURL
}

// offers is the list, with what is on the Kindle marked. It is asked for when
// the owner opens it (refresh), else at most once a day, and kept for when
// there is no Wi-Fi.
func (t *tinyAI) offers(refresh bool) ([]tinyOffer, error) {
	t.catMu.Lock()
	defer t.catMu.Unlock()
	u := t.catalogURL()
	if t.cat == nil || t.catFrom != u || refresh || ageOf(t.catAt) >= 24*time.Hour {
		kept := filepath.Join(t.k.Root, "cache", "tiny", "models.json")
		b, err := t.k.Store.get(u, 1<<20)
		fresh := err == nil
		if !fresh {
			// (the list was never published: said as it is, not as "no Wi-Fi")
			var no saidNo
			if errors.As(err, &no) && no.status == http.StatusNotFound {
				return nil, errNoTinyList
			}
			old, rerr := os.ReadFile(kept)
			if rerr != nil || t.catFrom != "" && t.catFrom != u {
				return nil, errors.New("Couldn’t get the list of models. Is the Kindle online?")
			}
			b = old
		}
		var c tinyCatalog
		if json.Unmarshal(b, &c) != nil {
			return nil, errors.New("The list of models can’t be read.")
		}
		base, _ := url.Parse(u)
		// where: an address of the list, whole; "" for one that nothing is fetched from
		where := func(ref string) string {
			at, err := url.Parse(ref)
			if err != nil || base == nil || ref == "" {
				return ""
			}
			full := base.ResolveReference(at).String()
			// only a test's list on the Kindle itself may name files there
			if strings.HasPrefix(full, "file:") && base.Scheme != "file" {
				return ""
			}
			return full
		}
		good, seen := []tinyOffer{}, map[string]bool{}
		for _, o := range c.Models {
			if len(o.Parts) == 0 {
				o.Parts = []tinyPart{{Size: o.Size, Download: o.Download}}
			}
			whole := int64(0)
			for i := range o.Parts {
				p := &o.Parts[i]
				if p.Download = where(p.Download); p.Download == "" || p.Size <= 0 || len(o.Parts) > tinyPartsMax {
					whole = -1
					break
				}
				whole += p.Size
			}
			if whole != o.Size {
				continue
			}
			o.Download = o.Parts[0].Download
			end := map[string]string{"talk": ".ktm", "words": ".kte"}[o.Kind]
			o.File = o.ID + end
			if end == "" || !packName(o.File) || seen[o.ID] || o.Size <= 0 || o.Size > packMax || len(o.Sha256) != 64 {
				continue
			}
			seen[o.ID] = true
			o.Name, o.Does, o.Langs = cut(o.Name, 60), cut(o.Does, 120), cut(o.Langs, 60)
			o.Source, o.License = cut(o.Source, 160), cut(o.License, 80)
			good = append(good, o)
		}
		c.Models = good
		if fresh && os.MkdirAll(filepath.Dir(kept), 0o755) == nil {
			_ = writeFileAtomic(kept, b, 0o644)
		}
		t.cat, t.catAt, t.catFrom = &c, wall(), u
	}
	out := make([]tinyOffer, len(t.cat.Models))
	copy(out, t.cat.Models)
	for i := range out {
		_, err := os.Stat(filepath.Join(t.k.tinyDir(), out[i].File))
		out[i].Installed = err == nil
	}
	return out, nil
}

func (t *tinyAI) jobList() []tinyJob {
	t.jobMu.Lock()
	defer t.jobMu.Unlock()
	out := []tinyJob{}
	for _, j := range t.jobs {
		c := *j
		c.cancel = nil
		out = append(out, c)
	}
	return out
}

func (t *tinyAI) set(j *tinyJob, change func()) {
	t.jobMu.Lock()
	change()
	ev := map[string]any{"id": j.ID, "state": j.State, "done": j.Done, "total": j.Total}
	t.jobMu.Unlock()
	t.k.Events.Publish("tiny", ev)
}

func (t *tinyAI) drop(id, state string) {
	t.jobMu.Lock()
	for i, j := range t.jobs {
		if j.ID == id {
			t.jobs = append(t.jobs[:i], t.jobs[i+1:]...)
			break
		}
	}
	t.jobMu.Unlock()
	t.k.Events.Publish("tiny", map[string]any{"id": id, "state": state})
}

// get begins the download of one model of the list. One at a time: a Kindle's
// Wi-Fi and flash are slow enough with one.
func (t *tinyAI) get(id string) (*tinyJob, error) {
	list, err := t.offers(false)
	if err != nil {
		return nil, err
	}
	var o *tinyOffer
	for i := range list {
		if list[i].ID == id {
			o = &list[i]
		}
	}
	if o == nil {
		return nil, errors.New("The list has no such model.")
	}
	if o.Installed {
		return nil, errors.New("That model is on this Kindle already.")
	}
	if free, total := diskSpace(t.k.Root); total > 0 && free < o.Size>>20+60 {
		return nil, fmt.Errorf("This Kindle has %d MB free, and the model needs %d. Make room first: Settings › Storage shows what takes it.", free, o.Size>>20+60)
	}
	t.jobMu.Lock()
	for _, j := range t.jobs {
		if j.State != "failed" {
			t.jobMu.Unlock()
			return nil, errors.New("One model is coming already: wait for it, or stop it.")
		}
	}
	kept := t.jobs[:0]
	for _, j := range t.jobs { // (a failed try of the same one is forgotten)
		if j.ID != id {
			kept = append(kept, j)
		}
	}
	ctx, cancel := context.WithCancel(context.Background())
	j := &tinyJob{ID: o.ID, Name: o.Name, File: o.File, State: "getting", Total: o.Size, cancel: cancel}
	t.jobs = append(kept, j)
	c := *j
	c.cancel = nil
	t.jobMu.Unlock()
	t.k.Events.Publish("tiny", map[string]any{"id": id, "state": "getting", "done": 0, "total": o.Size})
	go t.fetch(ctx, j, *o)
	return &c, nil
}

func (t *tinyAI) stopGet(id string) {
	t.jobMu.Lock()
	defer t.jobMu.Unlock()
	for i, j := range t.jobs {
		if j.ID != id {
			continue
		}
		if j.State == "failed" {
			t.jobs = append(t.jobs[:i], t.jobs[i+1:]...)
		} else {
			j.cancel()
		}
		return
	}
}

func (t *tinyAI) fetch(ctx context.Context, j *tinyJob, o tinyOffer) {
	defer j.cancel()
	err := t.fetchTo(ctx, j, o)
	if ctx.Err() != nil {
		t.drop(o.ID, "stopped")
		return
	}
	if err != nil {
		log.Printf("tiny: %s: %v", o.ID, err)
		t.set(j, func() { j.State, j.Error = "failed", err.Error() })
		return
	}
	t.drop(o.ID, "installed")
}

func (t *tinyAI) fetchTo(ctx context.Context, j *tinyJob, o tinyOffer) error {
	dir := t.k.tinyDir()
	if err := os.MkdirAll(dir, 0o755); err != nil {
		return err
	}
	// (not NAME.part: that is the lab's own half-fetched file, which goes on where it stopped)
	if old, _ := filepath.Glob(filepath.Join(dir, ".*.coming")); len(old) > 0 { // (what a download left that was cut off by a restart)
		for _, p := range old {
			_ = os.Remove(p)
		}
	}
	part := filepath.Join(dir, "."+o.File+".coming")
	defer os.Remove(part)
	t.k.downloading(1) // (from the first part to the last check: the Kindle stays awake between them too)
	defer t.k.downloading(-1)
	damaged := errors.New("The download was damaged on the way. Try again.")
	client, sum, at := packClient(), "", int64(0)
	for _, p := range o.Parts {
		from := at
		f := &packFetch{k: t.k, client: client, url: p.Download, size: p.Size, at: from, max: packMax, what: "The model",
			tooLarge: "This model is larger than KindleOS takes (700 MB).",
			offline:  func(error) error { return errors.New("The connection was lost. Check the Wi‑Fi and try again.") },
			progress: func(done, _ int64) {
				t.set(j, func() { j.State, j.Done = "getting", min(from+done, o.Size) })
			}}
		var err error
		if sum, err = f.to(ctx, part); err != nil {
			return err
		}
		at += p.Size
		if info, err := os.Stat(part); err != nil || info.Size() != at {
			return damaged
		}
	}
	t.set(j, func() { j.State, j.Done = "checking", j.Total })
	if len(o.Parts) > 1 { // (the parts' own sums say nothing of their order)
		if sum = fileSHA(part); ctx.Err() != nil { // (some seconds on the Kindle: a Stop meanwhile counts)
			return ctx.Err()
		}
	}
	if sum != strings.ToLower(o.Sha256) {
		return damaged
	}
	if !tinyLooksRight(part, o.Kind) {
		return errors.New("The download is no model of this kind.")
	}
	path := filepath.Join(dir, o.File)
	if strings.HasSuffix(o.File, ".ktm") {
		t.Stop() // (a speaking model is kept open by the helper: the new one takes its place)
	}
	if err := renameRetry(part, path); err != nil {
		return err
	}
	_ = os.RemoveAll(filepath.Join(t.k.Root, "cache", "tiny", "meanings.json")) // (worked out with another model of meanings)
	log.Printf("tiny: %s installed (%d MB)", o.File, o.Size>>20)
	return nil
}

// tinyLooksRight reads a file's first bytes: a speaking model begins "KTM1",
// a model of meanings "KTE1". (The whole of it is opened only by the helper.)
func tinyLooksRight(path, kind string) bool {
	f, err := os.Open(path)
	if err != nil {
		return false
	}
	defer f.Close()
	b := make([]byte, 4)
	if _, err := f.Read(b); err != nil {
		return false
	}
	return string(b) == map[string]string{"talk": "KTM1", "words": "KTE1"}[kind]
}

func (t *tinyAI) storeRoutes(mux *routeMux) {
	mux.HandleFunc("/api/tiny/offers", func(w http.ResponseWriter, r *http.Request) {
		list, err := t.offers(r.URL.Query().Get("fresh") == "1")
		if err != nil {
			code := 502
			if err == errNoTinyList {
				code = 404
			}
			writeErr(w, code, err)
			return
		}
		free, _ := diskSpace(t.k.Root)
		writeJSON(w, map[string]any{"models": list, "jobs": t.jobList(), "freeMB": free})
	})
	mux.HandleFunc("/api/tiny/get", func(w http.ResponseWriter, r *http.Request) {
		var in struct {
			ID   string `json:"id"`
			Stop bool   `json:"stop"`
		}
		if r.Method != http.MethodPost {
			writeJSON(w, map[string]any{"jobs": t.jobList()})
			return
		}
		if err := readJSON(r, &in); err != nil {
			writeErr(w, 400, err)
			return
		}
		if in.Stop {
			t.stopGet(in.ID)
			writeJSON(w, map[string]any{"jobs": t.jobList()})
			return
		}
		j, err := t.get(in.ID)
		if err != nil {
			writeErr(w, 400, err)
			return
		}
		writeJSON(w, j)
	})
}
