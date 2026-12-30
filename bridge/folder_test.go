package main

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"image"
	"image/color"
	"image/jpeg"
	"io"
	"net/http"
	"net/http/httptest"
	"net/url"
	"os"
	"path"
	"path/filepath"
	"strings"
	"testing"
	"time"
)

// A Kindle that does what it is told, as kernel/pcfolder.go does.
type toldKindle struct {
	t     *testing.T
	s     *server
	url   string
	id    string
	name  string
	free  int64
	files map[string]*folderHave // what came
	disk  map[string][]byte      // path -> what is in it
	mine  []kindleMine
	body  map[string][]byte // of mine
	done  []folderDone
	fails map[string]string // name -> what goes wrong
	open  string            // the book that lies open
	last  string
	n     int
}

type folderRig struct {
	*toldKindle
	h   *folderHub
	dir string
}

func newFolderRig(t *testing.T) *folderRig {
	t.Helper()
	t.Setenv("KOSBRIDGE_HOME", filepath.Join(t.TempDir(), "home"))
	for _, e := range []string{"OneDrive", "OneDriveConsumer", "OneDriveCommercial"} {
		t.Setenv(e, "")
	}
	if err := os.MkdirAll(dataDir(), 0o755); err != nil {
		t.Fatal(err)
	}
	cfg := &Config{Token: "secret"}
	s := &server{hub: newHub(cfg), cfg: cfg}
	s.folderOnce.Do(func() {
		s.folders = newFolderHub(nil, nil)
		s.folders.pace = 20 * time.Millisecond
		s.folders.run()
	})
	hs := httptest.NewServer(s.routes())
	t.Cleanup(func() { hs.Close(); s.folders.close() })
	r := &folderRig{&toldKindle{t: t, s: s, url: hs.URL, id: "k1", name: "Kindle", free: 5000, files: map[string]*folderHave{}, disk: map[string][]byte{}, body: map[string][]byte{}, fails: map[string]string{}}, s.folders, filepath.Join(t.TempDir(), "My Kindle")}
	if err := r.h.choose(r.dir); err != nil {
		t.Fatal(err)
	}
	return r
}

func (k *toldKindle) req(method, p string, body io.Reader, rng string) (int, []byte) {
	k.t.Helper()
	req, _ := http.NewRequest(method, k.url+p, body)
	req.Header.Set("X-Bridge-Token", "secret")
	req.Header.Set("X-Kindle-Id", k.id)
	if rng != "" {
		req.Header.Set("Range", rng)
	}
	resp, err := http.DefaultClient.Do(req)
	if err != nil {
		k.t.Fatal(err)
	}
	defer resp.Body.Close()
	b, _ := io.ReadAll(resp.Body)
	return resp.StatusCode, b
}

func (k *toldKindle) ask(wait int) *folderAnswer {
	k.t.Helper()
	files, mine := []folderHave{}, k.mine
	for _, f := range k.files {
		files = append(files, *f)
	}
	d, _ := json.Marshal([]any{k.files, mine})
	dig := fmt.Sprintf("%x", len(d)) + string(d[len(d)/2:min(len(d), len(d)/2+20)]) + sumOf(d)
	in := folderSaid{Kindle: kindleSays{ID: k.id, Name: k.name, Battery: 80, FreeMB: k.free, TotalMB: 13000, Version: "0.5.0", Places: []string{"kindleos/user/Books", "documents", "documents/Novels"}, Open: k.open}, Digest: dig, Done: k.done, Wait: wait}
	for try := 0; try < 2; try++ {
		if try == 1 {
			in.Whole, in.Files, in.Mine, in.Done = true, files, mine, nil
		}
		b, _ := json.Marshal(in)
		code, raw := k.req("POST", "/folder/ask", bytes.NewReader(b), "")
		if code != 200 {
			k.t.Fatalf("ask: %d %s", code, raw)
		}
		var a folderAnswer
		if err := json.Unmarshal(raw, &a); err != nil {
			k.t.Fatal(err)
		}
		k.done = nil
		if !a.Again {
			return &a
		}
	}
	k.t.Fatal("asked to say it whole twice")
	return nil
}

// round asks once and does all of it.
func (k *toldKindle) round() *folderAnswer {
	k.t.Helper()
	a := k.ask(0)
	for _, o := range a.Do {
		d := folderDone{ID: o.ID, Do: o.Do, Path: o.Path}
		if e := k.fails[o.Name]; e != "" {
			d.Err, d.Path = e, ""
			if e == "full" {
				d.Need = 7 << 20
			}
			k.done = append(k.done, d)
			continue
		}
		switch o.Do {
		case "put":
			var got []byte
			for int64(len(got)) < o.Size {
				end := min(int64(len(got))+1<<20, o.Size) - 1
				code, b := k.req("GET", "/folder/get?i="+o.ID+"&h="+o.Sum, nil, fmt.Sprintf("bytes=%d-%d", len(got), end))
				if code != 206 && !(code == 200 && len(got) == 0) {
					d.Err = string(b)
					break
				}
				got = append(got, b...)
			}
			if d.Err == "" && sumOf(got) != o.Sum {
				k.t.Fatalf("%s came broken", o.Name)
			}
			if d.Err == "" {
				if f := k.files[o.ID]; f != nil {
					delete(k.disk, f.Path)
				}
				k.disk[o.Path] = got
				k.files[o.ID] = &folderHave{ID: o.ID, Path: o.Path, Sum: o.Sum}
				k.n++
			}
		case "move":
			f := k.files[o.ID]
			k.disk[o.Path] = k.disk[f.Path]
			delete(k.disk, f.Path)
			f.Path = o.Path
		case "remove":
			delete(k.disk, k.files[o.ID].Path)
			delete(k.files, o.ID)
		}
		k.done = append(k.done, d)
	}
	for _, p := range a.Up {
		b := k.body[p]
		for _, m := range k.mine {
			if m.Path == p {
				k.up(m, b)
			}
		}
	}
	return a
}

func (k *toldKindle) up(m kindleMine, b []byte) (int, string) {
	q := fmt.Sprintf("/folder/up?p=%s&s=%d&m=%d&h=%s", url.QueryEscape(m.Path), m.Size, m.Mod, sumOf(b))
	code, raw := k.req("GET", q, nil, "")
	if code != 200 {
		return code, string(raw)
	}
	var v struct{ Have int }
	_ = json.Unmarshal(raw, &v)
	for at := v.Have; at < len(b); at += 1000 {
		if code, raw := k.req("POST", fmt.Sprintf("%s&at=%d", q, at), bytes.NewReader(b[at:min(len(b), at+1000)]), ""); code != 200 {
			return code, string(raw)
		}
	}
	return 200, ""
}

// until rounds go on until ok, or for ten seconds.
func (r *folderRig) until(what string, ok func() bool) {
	r.t.Helper()
	for end := time.Now().Add(10 * time.Second); time.Now().Before(end); time.Sleep(15 * time.Millisecond) {
		r.round()
		if ok() {
			r.ask(0) // (say what was done)
			return
		}
	}
	b, _ := json.MarshalIndent(r.h.view(), "", " ")
	r.t.Fatalf("it never came to this: %s\n%s\nthe Kindle has %v", what, b, r.paths())
}

func (r *folderRig) paths() (l []string) {
	for p := range r.disk {
		l = append(l, p)
	}
	return
}

func (r *folderRig) put(rel, s string) string {
	r.t.Helper()
	p := filepath.Join(r.dir, filepath.FromSlash(rel))
	_ = os.MkdirAll(filepath.Dir(p), 0o755)
	if err := os.WriteFile(p, []byte(s), 0o644); err != nil {
		r.t.Fatal(err)
	}
	return p
}

func (r *folderRig) has(p string) bool { _, ok := r.disk[p]; return ok }

func (r *folderRig) row(name string) folderRow {
	r.t.Helper()
	for _, x := range r.h.view().List {
		if x.Name == name {
			return x
		}
	}
	return folderRow{}
}

func (r *folderRig) do(in folderDo) {
	r.t.Helper()
	if err := r.h.act(in); err != nil {
		r.t.Fatal(err)
	}
}

func photo(w, h int) string {
	m := image.NewRGBA(image.Rect(0, 0, w, h))
	for y := 0; y < h; y++ {
		for x := 0; x < w; x++ {
			m.Set(x, y, color.RGBA{uint8(x), uint8(y), 90, 255})
		}
	}
	var b bytes.Buffer
	_ = jpeg.Encode(&b, m, nil)
	return b.String()
}

const ics = "BEGIN:VCALENDAR\r\nVERSION:2.0\r\nBEGIN:VEVENT\r\nUID:1\r\nSUMMARY:X\r\nDTSTART:20270101T100000Z\r\nEND:VEVENT\r\nEND:VCALENDAR\r\n"

func TestEachKindGoesToItsPlace(t *testing.T) {
	r := newFolderRig(t)
	for _, d := range []string{"Books", "Documents", "Pictures", "Calendars"} {
		if !isDir(filepath.Join(r.dir, d)) {
			t.Errorf("%s wasn't made", d)
		}
	}
	r.put("Books/A story.txt", "Chapter 1\n\nIt was a dark night.\n\nThe end.\n")
	r.put("Documents/Bills/a.pdf", "%PDF-1.4 nothing much")
	r.put("Pictures/Holiday/sea.jpg", photo(1500, 900))
	r.put("days.ics", ics)
	r.put("Music/song.mp3", "ID3")
	r.put("table.xlsx", "PK")
	r.put("Books/~$lock.docx", "x")
	r.put(".hidden.txt", "x")
	r.put("Books/half.epub.crdownload", "x")
	r.put("From the Kindle/mine.txt", "x")
	r.until("four files", func() bool { return len(r.disk) == 4 })
	for _, p := range []string{"kindleos/user/Books/A story.epub", "kindleos/user/Documents/Bills/a.pdf", "kindleos/user/Pictures/Holiday/sea.png", "kindleos/user/Calendars/days.ics"} {
		if !r.has(p) {
			t.Errorf("%s isn't there: %v", p, r.paths())
		}
	}
	if !strings.HasPrefix(string(r.disk["kindleos/user/Books/A story.epub"]), "PK") || !strings.HasPrefix(string(r.disk["kindleos/user/Pictures/Holiday/sea.png"]), "\x89PNG") {
		t.Error("they weren't made ready")
	}
	v := r.h.view()
	if len(v.List) != 6 || v.Counts["there"] != 4 || v.Counts["not"] != 2 {
		t.Errorf("%d in the list, %v", len(v.List), v.Counts)
	}
	if x := r.row("table.xlsx"); !strings.Contains(x.Text, "doesn’t open") || strings.Join(x.Can, " ") != "anyway" {
		t.Errorf("%+v", x)
	}
	// nothing more to do: nothing is sent twice
	n := r.n
	for i := 0; i < 5; i++ {
		if a := r.round(); len(a.Do)+len(a.Up) > 0 {
			t.Errorf("again: %+v", a)
		}
	}
	if r.n != n {
		t.Error("something was sent twice")
	}
	// other places, and not at all
	r.do(folderDo{Do: "to", ID: "books", Value: "documents/Novels"})
	r.until("the book in its new place", func() bool {
		return r.has("documents/Novels/A story.epub") && !r.has("kindleos/user/Books/A story.epub")
	})
	for _, bad := range []string{"system", "documents/../system", "koreader", "kindleos/apps"} {
		if r.h.act(folderDo{Do: "to", ID: "books", Value: bad}) == nil {
			t.Errorf("%q was taken for a place", bad)
		}
	}
	r.do(folderDo{Do: "to", ID: "pictures", Value: "-"})
	r.put("Pictures/two.jpg", photo(300, 300))
	r.until("a picture that isn't sent", func() bool { return r.row("two.jpg").Group == "not" })
	if !r.has("kindleos/user/Pictures/Holiday/sea.png") {
		t.Error("what was there went away")
	}
	r.do(folderDo{Do: "anyway", ID: r.row("table.xlsx").ID})
	r.until("an unknown one, sent all the same", func() bool { return r.has("kindleos/user/Documents/table.xlsx") })
}

func TestRenamedDoubledChanged(t *testing.T) {
	r := newFolderRig(t)
	p := r.put("Documents/one.pdf", "%PDF one")
	r.until("one", func() bool { return r.has("kindleos/user/Documents/one.pdf") })
	id := r.row("one.pdf").ID
	// renamed, and in another folder: it is moved there, not sent again
	n := r.n
	if err := os.MkdirAll(filepath.Join(r.dir, "Documents", "New"), 0o755); err != nil {
		t.Fatal(err)
	}
	q := filepath.Join(r.dir, "Documents", "New", "two.pdf")
	if err := os.Rename(p, q); err != nil {
		t.Fatal(err)
	}
	r.until("moved", func() bool {
		return r.has("kindleos/user/Documents/New/two.pdf") && !r.has("kindleos/user/Documents/one.pdf")
	})
	if r.n != n || r.row("two.pdf").ID != id {
		t.Error("it was sent again, or taken for another")
	}
	// doubled: it goes once
	dbl := r.put("Documents/copy.pdf", "%PDF one")
	r.until("a double", func() bool { return strings.Contains(r.row("copy.pdf").Text, "same as") })
	if len(r.disk) != 1 {
		t.Errorf("%v", r.paths())
	}
	// the first is deleted: the double takes its place
	_ = os.Remove(q)
	r.until("the double is the one now", func() bool { return r.has("kindleos/user/Documents/copy.pdf") && len(r.disk) == 1 })
	if r.n != n {
		t.Error("it was sent again")
	}
	// changed: the new one goes, to the same place
	_ = os.WriteFile(dbl, []byte("%PDF another"), 0o644)
	r.until("the new one", func() bool { return string(r.disk["kindleos/user/Documents/copy.pdf"]) == "%PDF another" })
	// two of one name on the Kindle: "a.txt" and "a.md" both become a.epub
	r.put("Books/a.txt", "The first of them, a text.")
	r.until("a", func() bool { return r.has("kindleos/user/Books/a.epub") })
	r.put("Books/a.md", "# The other\n\nOf them.")
	r.until("a (2)", func() bool { return r.has("kindleos/user/Books/a (2).epub") })
	// names a Kindle's storage can't hold (Windows can't make most of them itself)
	for in, want := range map[string]string{`what? "yes": <a>|b*.epub`: "what_ 'yes'_ (a)_b_.epub", "dots...": "dots", ".x.txt": "_x.txt", "con.txt": "con_.txt", "a\nb.txt": "a_b.txt", strings.Repeat("ü", 300) + ".epub": strings.Repeat("ü", 72) + ".epub", "e\u0301.txt": "\u00e9.txt"} {
		if got := kindleName(in, 150); got != want {
			t.Errorf("%q is %q, not %q", in, got, want)
		}
	}
}

func TestDeletedHereIsAskedAbout(t *testing.T) {
	r := newFolderRig(t)
	p := r.put("Documents/one.pdf", "%PDF one")
	two := r.put("Documents/two.pdf", "%PDF two")
	r.until("both", func() bool { return len(r.disk) == 2 })
	_ = os.Remove(p)
	r.until("a question", func() bool { v := r.h.view(); return v.NAsks == 1 && v.Asks[0] == "Documents/one.pdf" })
	if len(r.disk) != 2 {
		t.Fatal("it went unasked")
	}
	if a := r.ask(0); a.Asks != 1 {
		t.Errorf("the Kindle isn't told: %+v", a)
	}
	r.do(folderDo{Do: "gone", Value: "remove"})
	r.until("gone there too", func() bool { return len(r.disk) == 1 })
	if v := r.h.view(); v.NAsks != 0 || len(v.List) != 1 {
		t.Errorf("%+v", v)
	}
	_ = os.Remove(two)
	r.until("the next question", func() bool { return r.h.view().NAsks == 1 })
	r.do(folderDo{Do: "gone", Value: "keep"})
	r.round()
	r.round()
	if len(r.disk) != 1 || r.h.view().NAsks != 0 {
		t.Error("it was to stay")
	}
	// put back: it is the same file, and is there already
	n := r.n
	r.put("Documents/two.pdf", "%PDF two")
	r.until("back", func() bool { return r.row("two.pdf").Group == "there" })
	if r.n != n {
		t.Error("sent again, though it is there")
	}
	// always remove: but not when most of the folder is gone at once
	r.do(folderDo{Do: "rule", ID: "gone", Value: "remove"})
	_ = os.Remove(two)
	r.until("removed unasked, as chosen", func() bool { return len(r.disk) == 0 })
	for i := 0; i < 14; i++ {
		r.put(fmt.Sprintf("Documents/n%d.pdf", i), fmt.Sprint("%PDF ", i))
	}
	r.until("fourteen", func() bool { return len(r.disk) == 14 })
	_ = os.RemoveAll(filepath.Join(r.dir, "Documents"))
	r.until("asked all the same", func() bool { return r.h.view().NAsks == 14 })
	if len(r.disk) != 14 {
		t.Fatalf("%d are left", len(r.disk))
	}
}

// A large deletion is never seen in one look: Explorer goes through a thousand files one by one, and the
// Kindle asks in between. Counted by what was missing at the moment, no part of it was ever "many", and
// with "Delete it on the Kindle too" all of it went there unasked (30 Dec 2026).
func TestManyDeletedBitByBitIsAskedAbout(t *testing.T) {
	r := newFolderRig(t)
	r.h.mu.Lock()
	r.h.pace = 100 * time.Millisecond // (a busy computer may stand still for as long as the usual 80 ms of quiet)
	r.h.mu.Unlock()
	r.do(folderDo{Do: "rule", ID: "gone", Value: "remove"})
	var all []string
	for i := 0; i < 24; i++ {
		all = append(all, r.put(fmt.Sprintf("Documents/n%02d.pdf", i), fmt.Sprint("%PDF ", i)))
	}
	r.until("all there", func() bool { return len(r.disk) == 24 })
	noticed := func() (n int) {
		r.h.mu.Lock()
		defer r.h.mu.Unlock()
		for _, p := range all {
			rel := "Documents/" + filepath.Base(p)
			here := false
			for _, x := range r.h.st.Items {
				here = here || x.Rel == rel && x.Gone == 0
			}
			if !here {
				n++
			}
		}
		return
	}
	// quickly, three by three, each noticed before the next go
	for i := 0; i < 15; i += 3 {
		for _, p := range all[i : i+3] {
			_ = os.Remove(p)
		}
		r.until("three more noticed", func() bool { return noticed() >= i+3 })
	}
	r.until("asked", func() bool { return r.h.view().NAsks == 15 })
	if len(r.disk) != 24 {
		t.Fatalf("%d of 24 are left on the Kindle, and nobody was asked", len(r.disk))
	}
	time.Sleep(3 * r.h.quiet())
	r.round()
	if n := r.h.view().NAsks; len(r.disk) != 24 || n != 15 {
		t.Fatalf("a question isn't its own answer: %d left, %d asked about", len(r.disk), n)
	}
	r.do(folderDo{Do: "gone", Value: "keep"})
	r.round()
	if len(r.disk) != 24 || r.h.view().NAsks != 0 {
		t.Fatalf("kept: %d left, %d asked about", len(r.disk), r.h.view().NAsks)
	}
	// after an answer it counts anew: one file more goes as the rule says
	_ = os.Remove(all[15])
	r.until("one more, as chosen", func() bool { return len(r.disk) == 23 })
	// slowly, one by one, each gone from the Kindle before the next: ten may, then it asks, and goes on asking
	for i := 16; i < 24; i++ {
		_ = os.Remove(all[i])
		r.until("noticed", func() bool { return noticed() >= i+1 })
		time.Sleep(r.h.quiet() + 30*time.Millisecond)
		r.round()
		r.round()
	}
	for i := 24; i < 28; i++ {
		all = append(all, r.put(fmt.Sprintf("Documents/n%02d.pdf", i), fmt.Sprint("%PDF ", i)))
	}
	r.until("four new ones", func() bool { return r.row("n27.pdf").Group == "there" })
	left := len(r.disk)
	for i := 24; i < 28; i++ {
		_ = os.Remove(all[i])
	}
	r.until("asked, for these make it more than ten within minutes", func() bool { return r.h.view().NAsks == 4 })
	r.h.mu.Lock()
	for i := range r.h.st.Lost {
		r.h.st.Lost[i] -= folderLately.Milliseconds() // ten minutes on
	}
	r.h.mu.Unlock()
	for i := 0; i < 4; i++ {
		time.Sleep(r.h.quiet())
		r.round()
	}
	if n := r.h.view().NAsks; len(r.disk) != left || n != 4 {
		t.Fatalf("ten minutes later: %d of %d left, %d asked about", len(r.disk), left, n)
	}
	r.do(folderDo{Do: "gone", Value: "remove"})
	r.until("gone, as answered", func() bool { return len(r.disk) == left-4 })
}

func TestAFolderThatIsGoneDeletesNothing(t *testing.T) {
	r := newFolderRig(t)
	r.do(folderDo{Do: "rule", ID: "gone", Value: "remove"})
	r.put("Documents/one.pdf", "%PDF one")
	r.until("one", func() bool { return len(r.disk) == 1 })
	away := r.dir + " away"
	if err := os.Rename(r.dir, away); err != nil { // the stick is pulled
		t.Fatal(err)
	}
	r.until("missing", func() bool { return r.h.view().Missing == "gone" })
	for i := 0; i < 5; i++ {
		if a := r.round(); len(a.Do) > 0 {
			t.Fatalf("%+v", a)
		}
	}
	_ = os.MkdirAll(r.dir, 0o755) // another stick, with nothing on it, by the same name
	r.until("another", func() bool { return r.h.view().Missing == "other" })
	for i := 0; i < 5; i++ {
		r.round()
	}
	if len(r.disk) != 1 {
		t.Fatal("another folder's emptiness deleted a file")
	}
	_ = os.Remove(r.dir)
	if err := os.Rename(away, r.dir); err != nil {
		t.Fatal(err)
	}
	r.until("there again", func() bool { return r.h.view().Missing == "" })
	r.round()
	if len(r.disk) != 1 || r.n != 1 {
		t.Errorf("%d there, sent %d times", len(r.disk), r.n)
	}
	// only its mark was deleted: it is known by its files, and marked again
	_ = os.Remove(filepath.Join(r.dir, folderMark))
	r.until("marked again", func() bool { return readMark(r.dir) != "" })
	if r.h.view().Missing != "" {
		t.Error("it isn't known any more")
	}
}

func TestDeletedOrChangedOnTheKindle(t *testing.T) {
	r := newFolderRig(t)
	p := r.put("Documents/one.pdf", "%PDF one")
	r.until("one", func() bool { return len(r.disk) == 1 })
	id := r.row("one.pdf").ID
	r.disk = map[string][]byte{}
	r.files[id].State = "gone"
	r.until("known as gone there", func() bool { return r.row("one.pdf").Text == "Deleted on the Kindle" })
	if r.n != 1 {
		t.Fatal("sent again, though it was deleted there")
	}
	r.do(folderDo{Do: "send", ID: id})
	r.until("sent again when told so", func() bool { return len(r.disk) == 1 && r.n == 2 })
	r.files[id].State = "changed"
	r.until("changed there", func() bool { return strings.Contains(r.row("one.pdf").Text, "changed there") })
	if r.n != 2 {
		t.Error("what was changed there was written over")
	}
	// deleted here, and changed there: it stays there
	_ = os.Remove(p)
	r.until("asked", func() bool { return r.h.view().NAsks == 1 })
	r.do(folderDo{Do: "gone", Value: "remove"})
	r.round()
	if len(r.disk) != 1 {
		t.Error("what was changed there was deleted")
	}
	// delete here too
	p = r.put("Documents/two.pdf", "%PDF two")
	r.until("two", func() bool { return r.row("two.pdf").Group == "there" })
	id = r.row("two.pdf").ID
	r.files[id].State = "gone"
	r.until("gone there", func() bool { return r.row("two.pdf").Text == "Deleted on the Kindle" })
	r.do(folderDo{Do: "trash", ID: id})
	if exists(p) || !exists(filepath.Join(r.dir, syncTrash, "two.pdf")) {
		t.Error("it isn't in the trash of the folder")
	}
	r.until("nothing asked about it", func() bool { v := r.h.view(); return v.NAsks == 0 && r.row("two.pdf").ID == "" })
}

func TestWhatTheKindleCantDo(t *testing.T) {
	r := newFolderRig(t)
	r.fails = map[string]string{"big.pdf": "full", "open.pdf": "reading", "odd.pdf": "place"}
	r.open = "kindleos/user/Documents/open.pdf"
	for n := range r.fails {
		r.put("Documents/"+n, "%PDF "+n)
	}
	r.put("Documents/fine.pdf", "%PDF fine")
	r.until("the fine one", func() bool {
		return len(r.disk) == 1 && r.row("big.pdf").Group == "you" && r.row("odd.pdf").Group == "you"
	})
	if s := r.row("big.pdf").Text; s != "The Kindle is full: 7 MB are missing" {
		t.Error(s)
	}
	if a := r.ask(0); len(a.Do) != 0 {
		t.Errorf("it is told the same again at once: %+v", a.Do)
	}
	r.fails, r.free = map[string]string{}, 6000 // room was made
	r.until("the big one", func() bool { return len(r.disk) == 2 })
	r.open = "" // closed
	r.until("the one that was open", func() bool { return len(r.disk) == 3 })
	r.do(folderDo{Do: "to", ID: "documents", Value: "documents"})
	r.until("all of them", func() bool { return len(r.disk) == 4 && r.has("documents/odd.pdf") && r.has("documents/fine.pdf") })
}

// A book that lies open is left alone, and the newer one is ordered with the first question after it was
// closed, however soon that is. (On the Kindle it took 23 to 36 s: it had been refused a moment before,
// and what was refused was held back until the next look. 30 Dec 2026.)
func TestTheBookIsClosed(t *testing.T) {
	r := newFolderRig(t)
	r.put("Books/a.pdf", "%PDF one")
	r.until("the first", func() bool { return r.has("kindleos/user/Books/a.pdf") })
	r.open, r.fails = "kindleos/user/Books/a.pdf", map[string]string{"a.pdf": "reading"}
	r.put("Books/a.pdf", "%PDF another")
	id := r.row("a.pdf").ID
	for end := time.Now().Add(700 * time.Millisecond); time.Now().Before(end); time.Sleep(15 * time.Millisecond) {
		if a := r.ask(0); len(a.Do) != 0 {
			t.Fatalf("it lies open: %+v", a.Do)
		}
	}
	// opened while it was on its way: refused, and closed before that is said, or long after
	for _, late := range []bool{false, true} {
		r.done = []folderDone{{ID: id, Do: "put", Path: r.open, Err: "reading"}}
		if late {
			_ = r.ask(0)
		}
		was := r.open
		r.open = ""
		if a := r.ask(0); len(a.Do) != 1 || a.Do[0].Do != "put" {
			t.Errorf("closed (told of it before: %v): %+v", late, a.Do)
		}
		r.open = was
	}
	r.open, r.fails = "", map[string]string{}
	r.until("the newer one", func() bool { return string(r.disk["kindleos/user/Books/a.pdf"]) == "%PDF another" })
	// one that says "it lies open" for ever, though nothing does: not over and over
	r.fails = map[string]string{"a.pdf": "reading"}
	r.put("Books/a.pdf", "%PDF a third")
	n := 0
	for end := time.Now().Add(1500 * time.Millisecond); time.Now().Before(end); time.Sleep(15 * time.Millisecond) {
		n += len(r.ask(0).Do)
		r.round()
	}
	if n > 12 {
		t.Errorf("ordered %d times in a second and a half", n)
	}
}

func TestTroubleIsSaidInWords(t *testing.T) {
	r := newFolderRig(t)
	r.put("Books/bad.epub", "PK\x03\x04 broken")
	r.put("Books/empty.epub", "")
	r.put("Pictures/a.heic", "ftypheic")
	r.put("Calendars/no.ics", "nothing")
	r.until("all four are told of", func() bool { return r.h.view().Counts["you"] == 4 })
	for _, x := range r.h.view().List {
		if x.Text == "" || strings.Contains(x.Text, "zip:") || strings.Contains(x.Text, r.dir) || !strings.Contains(strings.Join(x.Can, " "), "again") {
			t.Errorf("%s: %q %v", x.Name, x.Text, x.Can)
		}
	}
	if len(r.disk) != 0 {
		t.Error("one of them was sent")
	}
	r.do(folderDo{Do: "anyway", ID: r.row("bad.epub").ID})
	r.until("sent all the same", func() bool { return r.has("kindleos/user/Books/bad.epub") })
	r.put("Pictures/a.heic", photo(200, 200)) // (a phone that calls its JPEG so)
	r.do(folderDo{Do: "item", ID: r.row("empty.epub").ID, On: false})
}

func TestFilesFromTheKindle(t *testing.T) {
	r := newFolderRig(t)
	big := strings.Repeat("0123456789", 700)
	r.body = map[string][]byte{"kindleos/user/Notes/idea.md": []byte("an idea"), "kindleos/user/Sketches/tree.png": []byte(big), "kindleos/backups/kindleos-1.json": []byte("{}")}
	for p, b := range r.body {
		r.mine = append(r.mine, kindleMine{p, int64(len(b)), 1700000000})
	}
	at := func(s string) string { return filepath.Join(r.dir, folderFrom, filepath.FromSlash(s)) }
	read := func(s string) string { b, _ := os.ReadFile(at(s)); return string(b) }
	r.until("all three", func() bool {
		return read("Notes/idea.md") == "an idea" && read("Sketches/tree.png") == big && read("Backups/kindleos-1.json") == "{}"
	})
	if st, err := os.Stat(at("Notes/idea.md")); err != nil || st.ModTime().Unix() != 1700000000 {
		t.Error("its date is another")
	}
	if a := r.ask(0); len(a.Up) != 0 {
		t.Errorf("again: %v", a.Up)
	}
	if len(r.disk) != 0 {
		t.Error("what came from the Kindle went back to it")
	}
	// changed there: the new one takes its place; changed here meanwhile: this one stays
	set := func(p, s string, mod int64) {
		r.body[p] = []byte(s)
		for i := range r.mine {
			if r.mine[i].Path == p {
				r.mine[i].Size, r.mine[i].Mod = int64(len(s)), mod
			}
		}
	}
	set("kindleos/user/Notes/idea.md", "a better idea", 1700000100)
	r.until("the better one", func() bool { return read("Notes/idea.md") == "a better idea" })
	_ = os.WriteFile(at("Notes/idea.md"), []byte("mine, from the computer"), 0o644)
	set("kindleos/user/Notes/idea.md", "the best idea", 1700000200)
	r.until("beside it", func() bool { return read("Notes/idea (from the Kindle).md") == "the best idea" })
	if read("Notes/idea.md") != "mine, from the computer" {
		t.Error("what was changed here was written over")
	}
	// renamed there
	for i := range r.mine {
		if r.mine[i].Path == "kindleos/user/Sketches/tree.png" {
			r.mine[i].Path = "kindleos/user/Sketches/Trees/oak.png"
			r.body[r.mine[i].Path] = []byte(big)
		}
	}
	r.until("renamed here too", func() bool { return read("Sketches/Trees/oak.png") == big && !exists(at("Sketches/tree.png")) })
	// a line that breaks in the middle goes on where it stopped
	b := []byte(strings.Repeat("abcdefghij", 500))
	m := kindleMine{"kindleos/user/Notes/long.md", int64(len(b)), 1700000300}
	q := fmt.Sprintf("/folder/up?p=%s&s=%d&m=%d&h=%s", url.QueryEscape(m.Path), m.Size, m.Mod, sumOf(b))
	r.req("POST", q+"&at=0", bytes.NewReader(b[:1234]), "")
	if _, raw := r.req("GET", q, nil, ""); !strings.Contains(string(raw), "1234") {
		t.Errorf("%s", raw)
	}
	if code, _ := r.req("POST", q+"&at=3000", bytes.NewReader(b[3000:]), ""); code == 200 {
		t.Error("a piece that doesn't follow was taken")
	}
	if code, _ := r.req("POST", q+"&at=1234", bytes.NewReader(b[1234:]), ""); code != 200 || read("Notes/long.md") != string(b) {
		t.Error("it isn't whole")
	}
	// what isn't what it says it is
	wrong := append([]byte("X"), b[1:]...)
	q = strings.Replace(q, "long.md", "wrong.md", 1)
	if code, _ := r.req("POST", q+"&at=0", bytes.NewReader(wrong), ""); code == 200 || exists(at("Notes/wrong.md")) {
		t.Error("a broken file was kept")
	}
	// names that lead out of the folder
	for _, p := range []string{"kindleos/user/../../x.md", "kindleos/user/Notes/../../../x", "/etc/x", "documents/x.md", "kindleos/user/a\\..\\..\\x", "kindleos/user/C:/x", "kindleos/user/.x", "kindleos/user//x", "kindleos/user/x.", "kindleos/user/"} {
		if code, raw := r.up(kindleMine{p, 3, 1}, []byte("abc")); code == 200 {
			t.Errorf("%q was taken: %s", p, raw)
		}
	}
	// not wanted
	r.do(folderDo{Do: "rule", ID: "up", On: false})
	r.mine = append(r.mine, kindleMine{"kindleos/user/Notes/no.md", 3, 1})
	r.body["kindleos/user/Notes/no.md"] = []byte("abc")
	if a := r.ask(0); len(a.Up) != 0 {
		t.Errorf("%v", a.Up)
	}
}

func TestTheLastTenBackupsStay(t *testing.T) {
	r := newFolderRig(t)
	for i := 1; i <= 13; i++ {
		p := fmt.Sprintf("kindleos/backups/kindleos-%02d.json", i)
		r.body[p] = []byte(fmt.Sprintf(`{"n":%d}`, i))
		r.mine = []kindleMine{{p, int64(len(r.body[p])), int64(1700000000 + i)}}
		r.until("a backup", func() bool { return exists(filepath.Join(r.dir, folderFrom, "Backups", path.Base(p))) })
	}
	l, _ := os.ReadDir(filepath.Join(r.dir, folderFrom, "Backups"))
	if len(l) != 10 || l[0].Name() != "kindleos-04.json" {
		t.Errorf("%d, the first is %v", len(l), l[0])
	}
}

func TestTwoKindles(t *testing.T) {
	r := newFolderRig(t)
	r.put("Documents/one.pdf", "%PDF one")
	r.until("one", func() bool { return len(r.disk) == 1 })
	two := &folderRig{&toldKindle{t: t, s: r.s, url: r.url, id: "k2", name: "The other: one", free: 100, files: map[string]*folderHave{}, disk: map[string][]byte{}, body: map[string][]byte{"kindleos/user/Notes/a.md": []byte("two")}, fails: map[string]string{}}, r.h, r.dir}
	two.mine = []kindleMine{{"kindleos/user/Notes/a.md", 3, 5}}
	two.until("one there too", func() bool {
		return len(two.disk) == 1 && exists(filepath.Join(r.dir, folderFrom, "The other_ one", "Notes", "a.md"))
	})
	r.body["kindleos/user/Notes/a.md"] = []byte("one")
	r.mine = []kindleMine{{"kindleos/user/Notes/a.md", 3, 5}}
	r.until("the first one's own", func() bool { return exists(filepath.Join(r.dir, folderFrom, "Notes", "a.md")) })
	if v := r.h.view(); len(v.Kindles) != 2 {
		t.Errorf("%+v", v.Kindles)
	}
}

// What is known is kept, also when the bridge starts anew, and when only the list is lost.
func TestKnownAfterARestart(t *testing.T) {
	r := newFolderRig(t)
	r.put("Books/a.txt", "A text, which becomes a book.")
	r.until("a", func() bool { return len(r.disk) == 1 })
	again := func() {
		r.h.close()
		r.s.folders = newFolderHub(nil, nil)
		r.s.folders.pace = 20 * time.Millisecond
		r.s.folders.run()
		r.h = r.s.folders
	}
	id, sum := r.row("a.txt").ID, r.files[r.row("a.txt").ID].Sum
	again()
	r.until("known", func() bool { return r.row("a.txt").Group == "there" })
	if r.n != 1 {
		t.Error("sent again after a restart")
	}
	r.h.close()
	_ = os.Remove(folderStatePath())
	again()
	r.until("known again", func() bool { return r.row("a.txt").Group == "there" })
	if r.n != 1 || r.row("a.txt").ID != id || r.files[id].Sum != sum {
		t.Errorf("sent %d times, %s for %s", r.n, r.row("a.txt").ID, id)
	}
}

func TestTheQuestionStaysOpen(t *testing.T) {
	r := newFolderRig(t)
	r.round()
	r.ask(0)
	got := make(chan *folderAnswer, 1)
	began := time.Now()
	go func() { got <- r.ask(20) }()
	time.Sleep(200 * time.Millisecond)
	r.put("Documents/now.pdf", "%PDF now")
	select {
	case a := <-got:
		if len(a.Do) != 1 || a.Do[0].Name != "now.pdf" {
			t.Errorf("%+v", a)
		}
		if d := time.Since(began); d > 5*time.Second {
			t.Errorf("only after %v", d)
		}
	case <-time.After(15 * time.Second):
		t.Fatal("it never came")
	}
	go func() { got <- r.ask(1) }()
	select {
	case <-got:
	case <-time.After(5 * time.Second):
		t.Fatal("it isn't answered at its end")
	}
}

func TestFolderThatMayNotBe(t *testing.T) {
	r := newFolderRig(t)
	home := homeDir()
	for _, d := range []string{"", "relative", home, filepath.Dir(home), filepath.VolumeName(home) + string(filepath.Separator), dataDir(), filepath.Join(dataDir(), "x")} {
		if r.h.choose(d) == nil {
			t.Errorf("%q was taken", d)
		}
	}
	f := r.put("x.txt", "x")
	if r.h.choose(f) == nil {
		t.Error("a file was taken for a folder")
	}
	notes := filepath.Join(t.TempDir(), "vault")
	_ = os.MkdirAll(notes, 0o755)
	_ = writeJSONFile(syncPath(), map[string]string{"folder": notes}, 0o600)
	for _, d := range []string{notes, filepath.Join(notes, "sub"), filepath.Dir(notes)} {
		if r.h.choose(d) == nil {
			t.Errorf("%q, where the notes are", d)
		}
	}
	for p, want := range map[string]string{`C:\Users\x\OneDrive\My Kindle`: "OneDrive", `C:\Users\x\OneDrive - Firm\a`: "OneDrive", "/home/x/Dropbox/k": "Dropbox", "/Users/x/Google Drive/k": "Google Drive", "/home/x/My Kindle": "", `C:\onedriver\x`: ""} {
		if got := cloudName(p); got != want && !(strings.Contains(p, `\`) && filepath.Separator == '/') {
			t.Errorf("%s: %q", p, got)
		}
	}
}

func TestDroppedOnTheWindow(t *testing.T) {
	r := newFolderRig(t)
	drop := func(name, s string) (int, string) {
		code, b := r.req("POST", "/admin/folder/drop?name="+url.QueryEscape(name), strings.NewReader(s), "")
		return code, string(b)
	}
	for name, want := range map[string]string{"a.pdf": "Documents/a.pdf", `C:\Users\x\b.epub`: "Books/b.epub", "../../c.jpg": "Pictures/c.jpg", "d.xyz": "d.xyz"} {
		if code, s := drop(name, "some of "+name); code != 200 || !exists(filepath.Join(r.dir, filepath.FromSlash(want))) {
			t.Errorf("%s: %d %s", name, code, s)
		}
	}
	if code, _ := drop("a.pdf", "another"); code != 200 || !exists(filepath.Join(r.dir, "Documents", "a (2).pdf")) {
		t.Error("another one of the same name")
	}
	if _, s := drop("a.pdf", "some of a.pdf"); !strings.Contains(s, "there") {
		t.Error("the same one again", s)
	}
	for _, bad := range []string{"", ".", "..", ".x", "~$a.docx", "a.part"} {
		if code, _ := drop(bad, "x"); code == 200 {
			t.Errorf("%q was taken", bad)
		}
	}
	// a browser elsewhere can't ask any of this
	req := httptest.NewRequest("GET", "/admin/folder/dirs", nil)
	req.RemoteAddr = "192.168.1.9:1"
	req.Header.Set("X-Bridge-Token", "secret")
	w := httptest.NewRecorder()
	r.s.routes().ServeHTTP(w, req)
	if w.Code != 403 {
		t.Errorf("from another computer: %d", w.Code)
	}
	if code, b := r.req("GET", "/admin/folder/dirs?at="+url.QueryEscape(r.dir), nil, ""); code != 200 || !strings.Contains(string(b), `"Books"`) || strings.Contains(string(b), folderMark) {
		t.Errorf("%d %s", code, b)
	}
	if code, b := r.req("GET", "/admin/folder/count?at="+url.QueryEscape(r.dir), nil, ""); code != 200 || !strings.Contains(string(b), `"documents":2`) {
		t.Errorf("%d %s", code, b)
	}
}

// The AI is asked through the hub; what it says and that it was away is shown.
func TestTheAIIsOnlyAskedWhenItIsThere(t *testing.T) {
	r := newFolderRig(t)
	var b strings.Builder
	for i := 0; i < 5; i++ {
		fmt.Fprintf(&b, "THE BOAT OF DAY %s\n\n%s\n\n", strings.Repeat("I", i+1), strings.Repeat("The boats came in from the grey water, and nobody spoke. ", 60))
	}
	asked := 0
	r.h.mu.Lock()
	r.h.ai = func(_ context.Context, _, text string, _ json.RawMessage, _ int) (string, error) {
		asked++
		return `{"numbers":[1,2,3,4,5]}`, nil
	}
	away := errors.New("the local AI is switched off")
	r.h.aiOK = func() error { return away }
	r.h.mu.Unlock()
	r.put("Books/boats.txt", b.String())
	r.until("without the AI", func() bool { return len(r.disk) == 1 })
	id := r.row("boats.txt").ID
	item := func() (v struct {
		NoAI    bool
		Asked   int
		Changes []struct{ What string }
	}) {
		_, raw := r.req("GET", "/admin/folder/item?id="+id, nil, "")
		if err := json.Unmarshal(raw, &v); err != nil {
			t.Fatal(err)
		}
		return
	}
	if v := item(); !v.NoAI || v.Asked != 0 || asked != 0 {
		t.Errorf("%+v, asked %d", v, asked)
	}
	r.h.mu.Lock()
	r.h.aiOK = func() error { return nil }
	r.h.mu.Unlock()
	r.do(folderDo{Do: "again", ID: id})
	r.until("with it", func() bool { return r.n == 2 })
	if v := item(); v.NoAI || v.Asked == 0 || len(v.Changes) == 0 {
		t.Errorf("%+v", v)
	}
	r.do(folderDo{Do: "raw", ID: id, On: true})
	r.until("the original", func() bool { return r.has("kindleos/user/Books/boats.txt") })
}
