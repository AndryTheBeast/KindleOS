package main

import (
	"bytes"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"image"
	"image/png"
	"io"
	"net/http"
	"path"
	"sort"
	"strconv"
	"sync"
	"time"
)

// The self-test's stand-in for the folder on the computer (the real one: bridge/folder*.go). The
// tool "pcfolder" says what lies in it; the kernel's own side (pcfolder.go) does the rest as on a Kindle.

type fixFolder struct {
	mu                     sync.Mutex
	set                    bool // there is a folder there
	off                    bool // switched off there
	name                   string
	files                  map[string]fixFile // by id
	gone                   []string
	waiting, trouble, asks int
	slow                   time.Duration // for each piece
	takes                  bool          // what is made on the Kindle goes there
	got                    map[string][]byte
	have                   []folderHave
	rounds                 int
}

type fixFile struct {
	path string
	b    []byte
	sum  string
}

// pcFolder is the tool. args: {name, off, none, waiting, trouble, asks, slow (ms), takes, files: [{id,
// path, text, kb}], gone: [id]}; without any it only says what it got and what the Kindle has.
func (f *fixtures) pcFolder(args map[string]any) map[string]any {
	d := &f.fold
	d.mu.Lock()
	defer d.mu.Unlock()
	if len(args) > 0 {
		num := func(k string) int { n, _ := args[k].(float64); return int(n) }
		yes := func(k string) bool { b, _ := args[k].(bool); return b }
		d.set, d.off, d.takes = !yes("none"), yes("off"), yes("takes")
		d.waiting, d.trouble, d.asks = num("waiting"), num("trouble"), num("asks")
		d.slow = time.Duration(num("slow")) * time.Millisecond
		if d.name, _ = args["name"].(string); d.name == "" {
			d.name = "My Kindle"
		}
		d.gone = nil
		if l, ok := args["gone"].([]any); ok {
			for _, x := range l {
				id, _ := x.(string)
				delete(d.files, id)
				d.gone = append(d.gone, id)
			}
		}
		if l, ok := args["files"].([]any); ok {
			d.files, d.got = map[string]fixFile{}, map[string][]byte{}
			for _, x := range l {
				m, _ := x.(map[string]any)
				id, _ := m["id"].(string)
				p, _ := m["path"].(string)
				text, _ := m["text"].(string)
				b := []byte(text)
				switch kb, _ := m["kb"].(float64); {
				case kb > 0: // so large, of no kind that opens
					b = bytes.Repeat([]byte(text+"."), int(kb)<<10/(len(text)+1))
				case text == "" && path.Ext(p) == ".epub":
					b = plainBook()
				case text == "png":
					b = fixPicture()
				}
				sum := sha256.Sum256(b)
				d.files[id] = fixFile{p, b, hex.EncodeToString(sum[:])}
			}
		}
	}
	got := []string{}
	for p := range d.got {
		got = append(got, p)
	}
	sort.Strings(got)
	return map[string]any{"got": got, "have": d.have, "rounds": d.rounds}
}

func fixPicture() []byte {
	img := image.NewGray(image.Rect(0, 0, 60, 40))
	for i := range img.Pix {
		img.Pix[i] = uint8(i * 5)
	}
	var b bytes.Buffer
	_ = png.Encode(&b, img)
	return b.Bytes()
}

func (f *fixtures) folderRoutes(mux *http.ServeMux) {
	d := &f.fold
	mux.HandleFunc("/folder/ask", f.bridgeAuth(func(w http.ResponseWriter, r *http.Request) {
		if f.pcOld.Load() {
			http.NotFound(w, r)
			return
		}
		var in folderSay
		_ = json.NewDecoder(io.LimitReader(r.Body, 8<<20)).Decode(&in)
		d.mu.Lock()
		defer d.mu.Unlock()
		d.rounds++
		if in.Whole {
			d.have = in.Files
		} else if d.have == nil {
			fixJSON(w, 200, folderAnswer{On: true, Again: true})
			return
		}
		if !d.set {
			fixJSON(w, 200, folderAnswer{})
			return
		}
		a := folderAnswer{On: !d.off, Folder: d.name, Waiting: d.waiting, Trouble: d.trouble, Asks: d.asks}
		has := map[string]folderHave{}
		for _, x := range d.have {
			has[x.ID] = x
		}
		ids := []string{}
		for id := range d.files {
			ids = append(ids, id)
		}
		sort.Strings(ids)
		for _, id := range ids {
			x := d.files[id]
			if h, ok := has[id]; !d.off && (!ok || h.State != "gone" && h.Sum != x.sum) {
				a.Do = append(a.Do, folderOrder{ID: id, Do: "put", Path: x.path, Size: int64(len(x.b)), Sum: x.sum, Name: path.Base(x.path)})
			}
		}
		for _, id := range d.gone {
			if h, ok := has[id]; ok && !d.off {
				a.Do = append(a.Do, folderOrder{ID: id, Do: "remove", Path: h.Path, Sum: h.Sum})
			}
		}
		for _, m := range in.Mine {
			if d.takes && !d.off && d.got[m.Path] == nil {
				a.Up = append(a.Up, m.Path)
			}
		}
		fixJSON(w, 200, a)
	}))
	mux.HandleFunc("/folder/get", f.bridgeAuth(func(w http.ResponseWriter, r *http.Request) {
		d.mu.Lock()
		x, slow := d.files[r.URL.Query().Get("i")], d.slow
		d.mu.Unlock()
		if x.sum == "" || x.sum != r.URL.Query().Get("h") {
			fixJSON(w, 410, map[string]string{"error": "that file has changed since"})
			return
		}
		time.Sleep(slow)
		http.ServeContent(w, r, "", time.Time{}, bytes.NewReader(x.b))
	}))
	mux.HandleFunc("/folder/up", f.bridgeAuth(func(w http.ResponseWriter, r *http.Request) {
		p := r.URL.Query().Get("p")
		d.mu.Lock()
		have := len(d.got[p])
		d.mu.Unlock()
		if r.Method == http.MethodGet {
			fixJSON(w, 200, map[string]int{"have": have})
			return
		}
		b, _ := io.ReadAll(io.LimitReader(r.Body, 32<<20))
		if at, _ := strconv.Atoi(r.URL.Query().Get("at")); at != have {
			fixJSON(w, 409, map[string]string{"error": "not in order"})
			return
		}
		d.mu.Lock()
		if d.got == nil {
			d.got = map[string][]byte{}
		}
		d.got[p] = append(d.got[p], b...)
		d.mu.Unlock()
		fixJSON(w, 200, map[string]bool{"ok": true})
	}))
}
