package main

// What the Kindle asks of the folder (its half: kernel/pcfolder.go).
//
//	POST /folder/ask   says what the Kindle is and has, and what it did; gets what is to be done
//	GET  /folder/get   ?i=ID&h=SUM, with Range: a piece of a file
//	GET  /folder/up    ?p=&s=&m=&h=: how much of a file of the Kindle's is here
//	POST /folder/up    the same and &at=: the next piece of it

import (
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"os"
	"path"
	"path/filepath"
	"sort"
	"strconv"
	"strings"
	"time"
	"unicode"
)

const (
	folderOrders  = 50 // in one answer
	folderUps     = 20
	folderSayMax  = 8 << 20
	folderPieceUp = 4 << 20
	folderUpMost  = 512 << 20
	backupsKept   = 10
	keptPlace     = "kindleos/backups/"
)

type kindleHas struct {
	Path  string `json:"p"`
	Want  string `json:"w"` // the place it was sent to (it may have got a number there, or been moved)
	Sum   string `json:"h"`
	State string `json:"s,omitempty"` // changed, gone
	At    int64  `json:"at"`
}

type kindleErr struct {
	What string `json:"e"`
	Need int64  `json:"need,omitempty"`
	At   int64  `json:"at"`
	N    int    `json:"n"`
	Free int64  `json:"free,omitempty"`
	Sum  string `json:"h,omitempty"`
}

type kindleMine struct {
	Path string `json:"p"`
	Size int64  `json:"s"`
	Mod  int64  `json:"m"`
}

type kindleGave struct { // a file of the Kindle's that is here
	Size int64  `json:"s"`
	Mod  int64  `json:"m"`
	Sum  string `json:"h"`
	File string `json:"f"` // in the folder
	At   int64  `json:"at"`
}

type kindleSays struct {
	ID       string   `json:"id"`
	Name     string   `json:"name"`
	Model    string   `json:"model"`
	Firmware string   `json:"firmware"`
	Version  string   `json:"version"`
	Battery  int      `json:"battery"`
	Charging bool     `json:"charging"`
	FreeMB   int64    `json:"freeMB"`
	TotalMB  int64    `json:"totalMB"`
	Places   []string `json:"places"`
	Open     string   `json:"open"` // the book that lies open there: it is left alone
}

type folderKindle struct {
	kindleSays
	Seen   int64                  `json:"seen"`
	Have   map[string]*kindleHas  `json:"have"`
	Err    map[string]*kindleErr  `json:"err"`
	Gave   map[string]*kindleGave `json:"gave"`
	Sub    string                 `json:"sub"` // its folder in From the Kindle: "" for the first
	Digest string                 `json:"-"`
	Mine   []kindleMine           `json:"-"`
	sent   map[string]kindleHas   // what was ordered and not yet reported
	now    *folderNow
}

type folderNow struct {
	Item string `json:"item,omitempty"`
	Name string `json:"name"`
	Done int64  `json:"done"`
	Size int64  `json:"size"`
	Up   bool   `json:"up,omitempty"`
	at   time.Time
}

func (k *folderKindle) ready() {
	if k.Have == nil {
		k.Have = map[string]*kindleHas{}
	}
	if k.Err == nil {
		k.Err = map[string]*kindleErr{}
	}
	if k.Gave == nil {
		k.Gave = map[string]*kindleGave{}
	}
	if k.sent == nil {
		k.sent = map[string]kindleHas{}
	}
	for id, x := range k.Have {
		if x == nil {
			delete(k.Have, id)
		}
	}
	for id, x := range k.Err {
		if x == nil {
			delete(k.Err, id)
		}
	}
	for id, x := range k.Gave {
		if x == nil {
			delete(k.Gave, id)
		}
	}
}

type folderHave struct {
	ID    string `json:"i"`
	Path  string `json:"p"`
	State string `json:"s"`
	Sum   string `json:"h"`
}

type folderDone struct {
	ID   string `json:"i"`
	Do   string `json:"do"`
	Path string `json:"p"`
	Err  string `json:"e"`
	Need int64  `json:"need"`
}

type folderSaid struct {
	Kindle kindleSays   `json:"kindle"`
	Digest string       `json:"digest"`
	Files  []folderHave `json:"files"`
	Mine   []kindleMine `json:"mine"`
	Whole  bool         `json:"whole"`
	Done   []folderDone `json:"done"`
	Wait   int          `json:"wait"`
}

type folderOrder struct {
	ID   string `json:"i"`
	Do   string `json:"do"`
	Path string `json:"p"`
	Size int64  `json:"s"`
	Sum  string `json:"h"`
	Name string `json:"n"`
}

type folderAnswer struct {
	On      bool          `json:"on"`
	Folder  string        `json:"folder"`
	Again   bool          `json:"again"`
	Do      []folderOrder `json:"do"`
	Up      []string      `json:"up"`
	Waiting int           `json:"waiting"`
	Trouble int           `json:"trouble"`
	Asks    int           `json:"asks"`
}

// hear takes in what the Kindle says. nil: it is to be said whole.
func (h *folderHub) hear(in *folderSaid) *folderKindle { // mu held
	k := h.st.Kindles[in.Kindle.ID]
	if k == nil {
		k = &folderKindle{}
		k.ready()
		if len(h.st.Kindles) > 0 {
			k.Sub = kindleName(orWord(in.Kindle.Name, "Kindle"), 40)
			for _, o := range h.st.Kindles {
				if strings.EqualFold(o.Sub, k.Sub) {
					k.Sub += " " + clip(in.Kindle.ID, 4)
					break
				}
			}
		}
		h.st.Kindles[in.Kindle.ID] = k
	}
	k.kindleSays, k.Seen = in.Kindle, nowMs()
	h.asked = time.Now()
	for _, d := range in.Done {
		h.did(k, d)
	}
	if in.Whole {
		k.Digest, k.Mine = in.Digest, in.Mine
		old := k.Have
		k.Have = map[string]*kindleHas{}
		for _, f := range in.Files {
			x := &kindleHas{Path: f.Path, Want: f.Path, Sum: f.Sum, State: f.State, At: nowMs()}
			if o := old[f.ID]; o != nil {
				x.Want, x.At = o.Want, o.At
			}
			// (One we don't know is of another folder, or of a list that was lost: the next look
			// finds the file, by the same number.)
			if h.st.Items[f.ID] != nil && x.State == "gone" && (old[f.ID] == nil || old[f.ID].State != "gone") {
				h.note("%s was deleted on the Kindle", path.Base(f.Path))
			}
			k.Have[f.ID] = x
		}
		h.sweep()
	}
	if len(in.Done) > 0 || in.Whole {
		h.news()
	}
	if k.Digest != in.Digest {
		return nil
	}
	return k
}

func (h *folderHub) did(k *folderKindle, d folderDone) {
	order := k.sent[d.ID+d.Do]
	delete(k.sent, d.ID+d.Do)
	x := h.st.Items[d.ID]
	name := path.Base(orWord(d.Path, order.Path))
	if x != nil {
		name = path.Base(x.Rel)
	}
	if d.Err != "" {
		if d.Do == "remove" && d.Err == "changed" { // it was changed there: it stays
			if x != nil {
				x.Answer = "keep"
			}
			h.note("%s was changed on the Kindle, so it stays there", name)
			return
		}
		e := k.Err[d.ID]
		if e == nil || e.What != d.Err {
			e = &kindleErr{What: d.Err}
			k.Err[d.ID] = e
		}
		e.N++
		e.At, e.Need, e.Free, e.Sum = nowMs(), d.Need, k.FreeMB, order.Sum
		if e.N == 1 {
			h.note("%s: %s", name, lowerFirst(kindleTrouble(e)))
		}
		return
	}
	delete(k.Err, d.ID)
	switch d.Do {
	case "put", "move":
		was := k.Have[d.ID]
		k.Have[d.ID] = &kindleHas{Path: d.Path, Want: order.Path, Sum: order.Sum, At: nowMs()}
		switch {
		case d.Do == "move":
			h.note("%s was moved on the Kindle", name)
		case was != nil && was.State == "":
			h.note("%s was brought up to date on the Kindle", name)
		default:
			h.note("%s went to the Kindle", name)
		}
	case "remove":
		delete(k.Have, d.ID)
		h.note("%s went into the Kindle’s trash", name)
		h.sweep()
	}
}

func kindleTrouble(e *kindleErr) string {
	switch e.What {
	case "full":
		return "The Kindle is full: " + bytesWord(e.Need) + " are missing"
	case "reading":
		return "It lies open on the Kindle: the new one comes when it is closed"
	case "changed":
		return "It was changed on the Kindle"
	case "place":
		return "The Kindle takes no files in that place"
	case "cut":
		return "It didn’t arrive whole. It is sent again"
	case "gone":
		return "It isn’t on the Kindle any more"
	}
	return strings.ToUpper(e.What[:1]) + e.What[1:]
}

func bytesWord(n int64) string {
	switch {
	case n >= 1e9:
		return fmt.Sprintf("%.1f GB", float64(n)/1e9)
	case n >= 1e6:
		return fmt.Sprintf("%d MB", (n+5e5)/1e6)
	}
	return fmt.Sprintf("%d KB", max(1, (n+500)/1000))
}

// holds: this order is not to be repeated yet.
func (e *kindleErr) holds(x *folderItem, k *folderKindle) bool {
	if e == nil || e.Sum != "" && e.Sum != x.OSum {
		return false
	}
	age := time.Duration(nowMs()-e.At) * time.Millisecond
	switch e.What {
	case "full":
		return k.FreeMB <= e.Free && age < 6*time.Hour
	case "reading": // (while the book lies open nothing is ordered: see orders. Closed, it is at once; but
		// one that is refused over and over, though nothing lies open, has to wait)
		return e.N > 3 && age < 5*time.Second
	case "cut":
		return e.N >= 3 && age < time.Hour
	case "place":
		return true
	}
	return age < time.Duration(min(e.N, 6))*10*time.Minute
}

// goneAsk: files that were deleted here and lie on this Kindle, about which the user is asked.
func (h *folderHub) goneAsk(k *folderKindle) (ask []*folderItem) {
	all := 0
	var gone []*folderItem
	for _, x := range h.sorted() {
		if x.Twin != "" || x.Gone != 0 && x.Answer != "" { // (answered: it is no part of the folder any more)
			continue
		}
		all++
		if o := k.Have[x.ID]; x.Gone != 0 && x.Answer == "" && o != nil && o.State != "gone" {
			gone = append(gone, x)
		}
	}
	if h.cfg.Gone == "ask" {
		return gone
	}
	if h.cfg.Gone != "remove" {
		return nil
	}
	// (those that went from the Kindle already count too: lately)
	n, _ := h.lately()
	n = max(n, len(gone))
	many := n > 10 && n*2 > all+n-len(gone)
	for _, x := range gone {
		if many && !x.Ask {
			x.Ask, h.dirty = true, true
		}
		if x.Ask {
			ask = append(ask, x)
		}
	}
	return ask
}

// orders: what this Kindle is to do now. (mu held)
func (h *folderHub) orders(k *folderKindle) (do []folderOrder) {
	add := func(x *folderItem, o folderOrder) {
		o.ID, o.Name = x.ID, path.Base(x.Rel)
		if len(do) < folderOrders {
			do = append(do, o)
			k.sent[x.ID+o.Do] = kindleHas{Path: o.Path, Sum: o.Sum}
		}
	}
	asks := map[string]bool{}
	for _, x := range h.goneAsk(k) {
		asks[x.ID] = true
	}
	targets := h.targets()
	_, calm := h.lately()
	for _, x := range h.sorted() {
		has := k.Have[x.ID]
		if has != nil && has.Path == k.Open {
			continue
		}
		if x.Gone != 0 || x.Off {
			remove := x.Answer == "remove" || x.Off || x.Answer == "" && h.cfg.Gone == "remove" && !asks[x.ID] && calm
			if has != nil && has.State == "" && remove && !k.Err[x.ID].holds(x, k) {
				add(x, folderOrder{Do: "remove"})
			}
			continue
		}
		want := targets[x.ID]
		if want == "" || want == k.Open || k.Err[x.ID].holds(x, k) {
			continue
		}
		switch {
		case has == nil, has.State != "gone" && has.Sum != x.OSum:
			add(x, folderOrder{Do: "put", Path: want, Size: x.OSize, Sum: x.OSum})
		case has.State == "gone": // deleted there: not again, unless the user says so
		case has.Want != want:
			add(x, folderOrder{Do: "move", Path: want, Sum: has.Sum})
		}
	}
	return
}

// ups: which of the Kindle's own files are to come.
func (h *folderHub) ups(k *folderKindle) (up []string) {
	for _, m := range k.Mine {
		back := strings.HasPrefix(m.Path, keptPlace)
		if back && !h.cfg.Backups || !back && !h.cfg.Up || m.Size <= 0 || m.Size > folderUpMost {
			continue
		}
		if g := k.Gave[m.Path]; g != nil && g.Size == m.Size && g.Mod == m.Mod {
			continue
		}
		if up = append(up, m.Path); len(up) >= folderUps {
			break
		}
	}
	return
}

func (h *folderHub) answer(k *folderKindle) *folderAnswer { // mu held
	a := &folderAnswer{On: true, Folder: filepath.Base(h.cfg.Dir), Do: []folderOrder{}, Up: []string{}}
	if h.missing != "" {
		return a
	}
	a.Do = append(a.Do, h.orders(k)...)
	a.Up = append(a.Up, h.ups(k)...)
	for _, x := range h.st.Items {
		if x.Gone != 0 || x.Twin != "" || x.Off || h.cfg.place(x.Kind) == "-" && !x.Anyway {
			continue
		}
		switch {
		case x.State == "trouble" || x.State == "locked":
			a.Trouble++
		case x.State == "waiting" || x.State == "ready" && x.How != h.how(x):
			a.Waiting++
		}
	}
	a.Asks = len(h.goneAsk(k))
	return a
}

func (s *server) folderAsk(w http.ResponseWriter, r *http.Request) {
	var in folderSaid
	b, err := io.ReadAll(http.MaxBytesReader(w, r.Body, folderSayMax))
	if err == nil {
		err = json.Unmarshal(b, &in)
	}
	if err != nil || in.Kindle.ID == "" || len(in.Kindle.ID) > 64 {
		fail(w, http.StatusBadRequest, "that isn’t what a Kindle says")
		return
	}
	h := s.folder()
	h.mu.Lock()
	if !h.cfg.On || h.cfg.Dir == "" {
		h.mu.Unlock()
		writeJSON(w, 200, &folderAnswer{Do: []folderOrder{}, Up: []string{}})
		return
	}
	back := time.Since(h.asked) > 90*time.Second // it was away: what has changed meanwhile?
	k := h.hear(&in)
	if k == nil {
		a := &folderAnswer{On: true, Again: true, Folder: filepath.Base(h.cfg.Dir), Do: []folderOrder{}, Up: []string{}}
		h.mu.Unlock()
		if back {
			h.look()
		}
		writeJSON(w, 200, a)
		return
	}
	h.mu.Unlock()
	if back {
		h.look()
	}
	began := time.Now()
	end := time.After(time.Duration(max(0, min(in.Wait, 55))) * time.Second)
	var first *folderAnswer
	for {
		h.mu.Lock()
		a, ch := &folderAnswer{Do: []folderOrder{}, Up: []string{}}, h.changed
		if h.cfg.On {
			a = h.answer(k)
		}
		k.now = nil
		h.asked = time.Now()
		h.mu.Unlock()
		if first == nil {
			first = a
		}
		other := a.On != first.On || a.Waiting != first.Waiting || a.Trouble != first.Trouble || a.Asks != first.Asks
		if len(a.Do)+len(a.Up) > 0 || other && time.Since(began) > 6*time.Second {
			writeJSON(w, 200, a)
			return
		}
		select {
		case <-ch:
			if other || time.Since(began) < 6*time.Second { // (many changes in a row are one)
				select {
				case <-time.After(300 * time.Millisecond):
				case <-r.Context().Done():
					return
				}
			}
		case <-time.After(20 * time.Second): // (what was held back may be due)
		case <-end:
			writeJSON(w, 200, a)
			return
		case <-r.Context().Done():
			return
		case <-h.ctx.Done():
			writeJSON(w, 200, a)
			return
		}
	}
}

// kindleOf: the Kindle that asks; without a request, the one that was here last. (mu held)
func (h *folderHub) kindleOf(r *http.Request) *folderKindle {
	if r != nil {
		if k := h.st.Kindles[r.Header.Get("X-Kindle-Id")]; k != nil {
			return k
		}
	}
	var best *folderKindle
	for _, k := range h.st.Kindles {
		if best == nil || k.Seen > best.Seen {
			best = k
		}
	}
	return best
}

func (s *server) folderGet(w http.ResponseWriter, r *http.Request) {
	h := s.folder()
	q := r.URL.Query()
	h.mu.Lock()
	x := h.st.Items[q.Get("i")]
	if x == nil || x.State != "ready" || x.OSum == "" || x.OSum != q.Get("h") || x.Gone != 0 || h.missing != "" {
		h.mu.Unlock()
		fail(w, http.StatusGone, "it has changed on the computer: ask again")
		return
	}
	in, dir := *x, h.cfg.Dir
	var at int64
	_, _ = fmt.Sscanf(r.Header.Get("Range"), "bytes=%d-", &at)
	h.asked = time.Now()
	if k := h.kindleOf(r); k != nil {
		fresh := k.now == nil || k.now.Item != in.ID || time.Since(k.now.at) > 700*time.Millisecond
		k.now = &folderNow{Item: in.ID, Name: path.Base(in.Rel), Done: at, Size: in.OSize, at: time.Now()}
		if fresh {
			h.news()
		}
	}
	h.mu.Unlock()
	p := filepath.Join(dir, filepath.FromSlash(in.Rel))
	if in.File != "" {
		p = filepath.Join(preparedDir(), in.File)
	}
	f, err := os.Open(p)
	if err != nil {
		h.redo(in.ID, in.File != "")
		fail(w, http.StatusGone, "it can’t be read on the computer just now")
		return
	}
	defer f.Close()
	st, err := f.Stat()
	if err != nil || st.Size() != in.OSize || in.File == "" && st.ModTime().UnixMilli() != in.Mod {
		h.redo(in.ID, in.File != "")
		fail(w, http.StatusGone, "it has just been changed on the computer")
		return
	}
	w.Header().Set("Content-Type", "application/octet-stream")
	http.ServeContent(w, r, "", time.Time{}, f)
}

// redo: what was made of it is gone (somebody tidied up): it is made again.
func (h *folderHub) redo(id string, made bool) {
	h.look()
	if !made {
		return
	}
	h.mu.Lock()
	if x := h.st.Items[id]; x != nil {
		x.State, x.How = "waiting", ""
		h.news()
	}
	h.mu.Unlock()
}

// ---------------------------------------------------------------- from the Kindle

// upPlace: where a file of the Kindle's goes, in the folder.
func upPlace(p, sub string) (string, error) {
	rest, ok := strings.CutPrefix(p, userPlace)
	if !ok {
		if rest, ok = strings.CutPrefix(p, keptPlace); !ok {
			return "", fmt.Errorf("that is no file of yours")
		}
		rest = "Backups/" + rest
	}
	out := folderFrom
	if sub != "" {
		out += "/" + sub
	}
	parts := strings.Split(rest, "/")
	for i, s := range parts {
		if s == "" || s == "." || s == ".." || strings.HasPrefix(s, ".") || strings.ContainsAny(s, `\:*?"<>|`) || strings.IndexFunc(s, unicode.IsControl) >= 0 || strings.TrimRight(s, " .") != s || len(s) > 250 {
			return "", fmt.Errorf("a file of that name can’t be kept here")
		}
		if i < len(parts)-1 {
			s = kindleName(s, 100)
		}
		out += "/" + s
	}
	return out, nil
}

func (s *server) folderUp(w http.ResponseWriter, r *http.Request) {
	h := s.folder()
	h.upMu.Lock()
	defer h.upMu.Unlock()
	q := r.URL.Query()
	p, sum := q.Get("p"), q.Get("h")
	size, e1 := strconv.ParseInt(q.Get("s"), 10, 64)
	mod, e2 := strconv.ParseInt(q.Get("m"), 10, 64)
	if e1 != nil || e2 != nil || size <= 0 || size > folderUpMost || len(sum) != 64 || strings.Trim(sum, "0123456789abcdef") != "" {
		fail(w, http.StatusBadRequest, "that isn’t what a Kindle says")
		return
	}
	h.mu.Lock()
	k, dir, on, away := h.kindleOf(r), h.cfg.Dir, h.cfg.On, h.missing != ""
	var sub string
	if k != nil {
		sub = k.Sub
	}
	h.asked = time.Now()
	h.mu.Unlock()
	if k == nil || !on || dir == "" {
		fail(w, http.StatusConflict, "there is no folder on the computer")
		return
	}
	if away || !isDir(dir) {
		fail(w, http.StatusConflict, "the folder on the computer isn’t there just now")
		return
	}
	rel, err := upPlace(p, sub)
	if err != nil {
		fail(w, http.StatusBadRequest, err.Error())
		return
	}
	g := &kindleGave{Size: size, Mod: mod, Sum: sum, File: rel, At: nowMs()}
	part := filepath.Join(upDir(), sum+".part")
	st, err := os.Stat(part)
	var have int64
	if err == nil {
		have = st.Size()
	}
	if r.Method == http.MethodGet {
		if have > size {
			_ = os.Remove(part)
			have = 0
		}
		if have < size && h.upKnown(k, p, dir, g) {
			writeJSON(w, 200, map[string]int64{"have": size})
			return
		}
		if have == size { // whole, and never given its name
			if err := h.upDone(k, p, dir, part, g); err != nil {
				_ = os.Remove(part)
				have = 0
			}
		}
		writeJSON(w, 200, map[string]int64{"have": have})
		return
	}
	at, err := strconv.ParseInt(q.Get("at"), 10, 64)
	if err != nil || at < 0 || at > have || at >= size {
		fail(w, http.StatusConflict, "that piece doesn’t follow the last one")
		return
	}
	if free := diskFree(dir); free > 0 && free < size-at+(200<<20) {
		fail(w, http.StatusInsufficientStorage, "the computer’s disk is full")
		return
	}
	if err := os.MkdirAll(upDir(), 0o700); err != nil {
		fail(w, http.StatusInternalServerError, err.Error())
		return
	}
	f, err := os.OpenFile(part, os.O_CREATE|os.O_WRONLY, 0o600)
	if err == nil {
		if err = f.Truncate(at); err == nil {
			if _, err = f.Seek(at, io.SeekStart); err == nil {
				var n int64
				n, err = io.Copy(f, io.LimitReader(r.Body, min(folderPieceUp, size-at)))
				at += n
			}
		}
		if e := f.Close(); err == nil {
			err = e
		}
	}
	if err != nil {
		fail(w, http.StatusBadGateway, "that piece didn’t arrive")
		return
	}
	h.mu.Lock()
	k.now = &folderNow{Name: path.Base(p), Done: at, Size: size, Up: true, at: time.Now()}
	h.news()
	h.mu.Unlock()
	if at == size {
		if err := h.upDone(k, p, dir, part, g); err != nil {
			fail(w, http.StatusConflict, err.Error())
			return
		}
	}
	writeJSON(w, 200, map[string]int64{"have": at})
}

// upKnown: the file is here already, as it is there: one that was only renamed on the Kindle
// takes its new name here too.
func (h *folderHub) upKnown(k *folderKindle, p, dir string, g *kindleGave) bool {
	h.mu.Lock()
	defer h.mu.Unlock()
	mine := map[string]bool{}
	for _, m := range k.Mine {
		mine[m.Path] = true
	}
	abs := func(rel string) string { return filepath.Join(dir, filepath.FromSlash(rel)) }
	if st, err := os.Stat(abs(g.File)); err == nil && st.Size() == g.Size {
		if s, _ := fileSum(abs(g.File)); s == g.Sum {
			k.Gave[p] = g
			h.dirty = true
			return true
		}
	}
	for was, o := range k.Gave {
		if o.Sum != g.Sum || o.Size != g.Size || mine[was] || was == p || exists(abs(g.File)) {
			continue
		}
		if s, _ := fileSum(abs(o.File)); s != g.Sum {
			continue
		}
		if os.MkdirAll(filepath.Dir(abs(g.File)), 0o755) != nil || os.Rename(abs(o.File), abs(g.File)) != nil {
			continue
		}
		delete(k.Gave, was)
		k.Gave[p] = g
		h.note("%s is now %s, as on the Kindle", path.Base(o.File), path.Base(g.File))
		h.news()
		return true
	}
	return false
}

// upDone: all of it is here. It is checked, and gets its name.
func (h *folderHub) upDone(k *folderKindle, p, dir, part string, g *kindleGave) error {
	if s, err := fileSum(part); err != nil || s != g.Sum {
		_ = os.Remove(part)
		return fmt.Errorf("it didn’t arrive whole")
	}
	to := filepath.Join(dir, filepath.FromSlash(g.File))
	if err := os.MkdirAll(filepath.Dir(to), 0o755); err != nil {
		return err
	}
	h.mu.Lock()
	was := k.Gave[p]
	h.mu.Unlock()
	if exists(to) {
		s, _ := fileSum(to)
		if was == nil || was.File != g.File || s != was.Sum { // the user's own, or changed here: it stays
			ext := path.Ext(g.File)
			base := strings.TrimSuffix(g.File, ext)
			for n := 1; exists(to); n++ {
				word := " (from the Kindle)"
				if n > 1 {
					word = fmt.Sprintf(" (from the Kindle %d)", n)
				}
				g.File = base + word + ext
				to = filepath.Join(dir, filepath.FromSlash(g.File))
			}
		}
	}
	if err := moveInto(part, to); err != nil {
		return err
	}
	t := time.Unix(g.Mod, 0)
	_ = os.Chtimes(to, t, t)
	h.mu.Lock()
	defer h.mu.Unlock()
	k.Gave[p] = g
	k.now = nil
	if strings.HasPrefix(p, keptPlace) {
		h.oldBackups(k, dir)
	} else {
		h.note("%s came from the Kindle", path.Base(g.File))
	}
	h.news()
	return nil
}

// oldBackups keeps the last ten of those that came. (mu held)
func (h *folderHub) oldBackups(k *folderKindle, dir string) {
	var l []string
	for p := range k.Gave {
		if strings.HasPrefix(p, keptPlace) {
			l = append(l, p)
		}
	}
	sort.Slice(l, func(i, j int) bool { return k.Gave[l[i]].Mod > k.Gave[l[j]].Mod })
	for _, p := range l[min(len(l), backupsKept):] {
		f := filepath.Join(dir, filepath.FromSlash(k.Gave[p].File))
		if s, err := fileSum(f); err == nil && s == k.Gave[p].Sum {
			_ = os.Remove(f)
		}
		delete(k.Gave, p)
	}
}

// moveInto gives a finished file its place, also on another disk.
func moveInto(from, to string) error {
	if os.Rename(from, to) == nil {
		return nil
	}
	in, err := os.Open(from)
	if err != nil {
		return err
	}
	defer func() { in.Close(); _ = os.Remove(from) }()
	tmp := to + ".part"
	out, err := os.Create(tmp)
	if err != nil {
		return err
	}
	if _, err = io.Copy(out, in); err == nil {
		err = out.Sync()
	}
	if e := out.Close(); err == nil {
		err = e
	}
	if err == nil {
		err = os.Rename(tmp, to)
	}
	if err != nil {
		_ = os.Remove(tmp)
	}
	return err
}
