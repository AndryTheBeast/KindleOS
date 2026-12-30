package main

import (
	"bytes"
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"sync"
	"sync/atomic"
	"testing"
	"time"
)

// folderPC stands in for the computer: it hands out the orders of a test and remembers what it was told.
type folderPC struct {
	mu     sync.Mutex
	t      testing.TB
	files  map[string][]byte // by sum
	orders []folderOrder
	up     []string
	said   []folderSay
	got    map[string][]byte
	forget bool // it has just been started: it doesn't know what a digest stands for
	cutAt  int  // the line breaks after so many bytes of a piece, once
	lie    bool // what it sends isn't what its sum says
	off    bool
	hangs  time.Duration
	asked  func() // while a piece is on its way
	srv    *httptest.Server
}

func sum(b []byte) string { h := sha256.Sum256(b); return hex.EncodeToString(h[:]) }

func (p *folderPC) put(id, path string, body []byte) folderOrder {
	p.files[sum(body)] = body
	return folderOrder{ID: id, Do: "put", Path: path, Size: int64(len(body)), Sum: sum(body), Name: filepath.Base(path)}
}

func (p *folderPC) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	p.mu.Lock()
	defer p.mu.Unlock()
	if r.Header.Get("X-Bridge-Token") != "folder-token" {
		w.WriteHeader(401)
		return
	}
	q := r.URL.Query()
	switch r.URL.Path {
	case "/folder/ask":
		var in folderSay
		if err := json.NewDecoder(r.Body).Decode(&in); err != nil {
			p.t.Error(err)
		}
		p.said = append(p.said, in)
		if p.forget {
			p.forget = false
			writeJSON(w, folderAnswer{On: true, Again: true})
			return
		}
		if p.hangs > 0 {
			p.mu.Unlock()
			select {
			case <-r.Context().Done():
			case <-time.After(p.hangs):
			}
			p.mu.Lock()
		}
		a := folderAnswer{On: !p.off, Folder: "My Kindle", Do: p.orders, Up: p.up, Waiting: 2, Trouble: 1}
		p.orders, p.up = nil, nil
		writeJSON(w, a)
	case "/folder/get":
		b := p.files[q.Get("h")]
		if p.asked != nil {
			p.asked()
		}
		if b == nil {
			writeErr(w, 410, fmt.Errorf("that file has changed since"))
			return
		}
		if p.lie {
			b = bytes.ToUpper(b)
		}
		var from, to int
		if n, _ := fmt.Sscanf(r.Header.Get("Range"), "bytes=%d-%d", &from, &to); n != 2 {
			p.t.Errorf("asked for all of it at once: %q", r.Header.Get("Range"))
		}
		if p.cutAt > 0 {
			w.Header().Set("Content-Length", strconv.Itoa(to-from+1))
			w.WriteHeader(206)
			_, _ = w.Write(b[from : from+p.cutAt])
			w.(http.Flusher).Flush()
			p.cutAt = 0
			panic(http.ErrAbortHandler)
		}
		http.ServeContent(w, r, "", time.Time{}, bytes.NewReader(b))
	case "/folder/up":
		if r.Method == "GET" {
			writeJSON(w, map[string]int{"have": len(p.got[q.Get("p")])})
			return
		}
		b, _ := io.ReadAll(r.Body)
		if at, _ := strconv.Atoi(q.Get("at")); at != len(p.got[q.Get("p")]) {
			writeErr(w, 409, fmt.Errorf("not in order"))
			return
		}
		p.got[q.Get("p")] = append(p.got[q.Get("p")], b...)
		writeJSON(w, map[string]bool{"ok": true})
	default:
		w.WriteHeader(404)
	}
}

func newFolderPC(t testing.TB) (*Kernel, *folderPC) {
	k := newTestKernel(t)
	p := &folderPC{t: t, files: map[string][]byte{}, got: map[string][]byte{}}
	p.srv = httptest.NewServer(p)
	t.Cleanup(p.srv.Close)
	_ = k.Settings.Merge(map[string]any{"claude": map[string]any{"bridge": p.srv.URL}, "deviceName": "Reader"})
	_ = k.Secrets.Set(bridgeSecret, "folder-token")
	return k, p
}

func (p *folderPC) lastSaid() folderSay {
	p.mu.Lock()
	defer p.mu.Unlock()
	return p.said[len(p.said)-1]
}

func TestFolderFromTheComputer(t *testing.T) {
	k, p := newFolderPC(t)
	ctx := context.Background()
	round := func() {
		t.Helper()
		if err := k.Folder.Round(ctx, 0); err != nil {
			t.Fatal(err)
		}
	}
	read := func(rel string) string {
		b, _ := os.ReadFile(filepath.Join(k.userRoot(), filepath.FromSlash(rel)))
		return string(b)
	}
	big := bytes.Repeat([]byte("a long tale, told slowly. "), 100000) // 2.6 MB: three pieces
	p.orders = []folderOrder{p.put("a1", "kindleos/user/Books/Fantasy/Tale.epub", big), p.put("b2", "kindleos/user/Pictures/Cat.png", []byte("cat"))}
	round()
	if read("kindleos/user/Books/Fantasy/Tale.epub") != string(big) || read("kindleos/user/Pictures/Cat.png") != "cat" {
		t.Fatal("the files did not come")
	}
	if l, _ := os.ReadDir(filepath.Join(k.userRoot(), filepath.FromSlash(comingDir))); len(l) != 0 {
		t.Errorf("pieces left: %v", l)
	}
	s := p.lastSaid()
	if s.Kindle["name"] != "Reader" || s.Kindle["version"] != Version || len(s.Kindle["id"].(string)) != 16 || !strings.Contains(fmt.Sprint(s.Kindle["places"]), "kindleos/user/Books documents") && !strings.Contains(fmt.Sprint(s.Kindle["places"]), "kindleos/user/Books") {
		t.Errorf("who is asking: %v", s.Kindle)
	}
	round()
	s = p.lastSaid()
	if len(s.Done) != 2 || s.Done[0].Err != "" || s.Done[0].Path != "kindleos/user/Books/Fantasy/Tale.epub" || !s.Whole || len(s.Files) != 2 || s.Files[0].State != "" {
		t.Fatalf("what was done: %+v", s)
	}
	round() // nothing new: said by its digest alone
	if s = p.lastSaid(); s.Whole || len(s.Files) != 0 || len(s.Done) != 0 {
		t.Errorf("said all over again: %+v", s)
	}
	p.forget = true // the computer was started anew: it asks for the whole once
	round()
	if s = p.lastSaid(); !s.Whole || len(s.Files) != 2 {
		t.Errorf("asked for the whole: %+v", s)
	}
	// it is known what came: the page, the notice
	v := k.Folder.view()
	if l := v["last"].([]folderFile); len(l) != 2 || l[0].Name != "Cat.png" || v["files"] != 2 || v["waiting"] != 2 || v["folder"] != "My Kindle" || v["error"] != "" {
		t.Errorf("the page: %v", v)
	}
	items, _, _ := k.Notify.List()
	if len(items) != 1 || items[0].Kind != "folder" || items[0].Title != "2 files from your computer" || items[0].Body != "Tale, Cat" {
		t.Errorf("the notice: %+v", items)
	}
	// one by one: still one notice while it isn't read; the same file again isn't said twice
	k.Folder.cameNotice([]folderOrder{{Path: "kindleos/user/Books/Long.fb2.zip"}})
	k.Folder.cameNotice([]folderOrder{{Path: "kindleos/user/Books/Long.fb2.zip"}})
	if items, _, _ = k.Notify.List(); len(items) != 1 || items[0].Title != "3 files from your computer" || items[0].Body != "Long, Tale and 1 more" {
		t.Errorf("gathered: %+v", items)
	}
	_ = k.Notify.mark("read", nil)
	k.Folder.cameNotice([]folderOrder{{Path: "kindleos/user/Books/Late.epub"}})
	if items, _, _ = k.Notify.List(); len(items) != 2 || items[0].Title != "From your computer" || items[0].Body != "Late" {
		t.Errorf("read, then one more: %+v", items)
	}

	// the reading place goes along when it is moved from the computer
	_ = k.KV.Put("library", "places", json.RawMessage(`{"kindleos/user/Books/Fantasy/Tale.epub":{"p":7}}`))
	p.orders = []folderOrder{{ID: "a1", Do: "move", Path: "kindleos/user/Books/Tale of old.epub", Name: "Tale of old.epub"}}
	round()
	if !hasFile(k, "kindleos/user/Books/Tale of old.epub") || hasFile(k, "kindleos/user/Books/Fantasy") || !strings.Contains(kvText(k, "library", "places"), "Tale of old.epub") {
		t.Errorf("moved: %s", kvText(k, "library", "places"))
	}
	// ...and when a cable moved it: known again by its size and date
	if err := os.Rename(filepath.Join(k.userRoot(), "kindleos/user/Books/Tale of old.epub"), filepath.Join(k.userRoot(), "kindleos/user/Books/By cable.epub")); err != nil {
		t.Fatal(err)
	}
	round()
	if s = p.lastSaid(); s.Files[0].State != "" || s.Files[0].Path != "kindleos/user/Books/By cable.epub" || !strings.Contains(kvText(k, "library", "places"), "By cable.epub") {
		t.Errorf("by a cable: %+v %s", s.Files, kvText(k, "library", "places"))
	}

	// a new version takes the old one's place; one that was changed here stays beside it
	p.orders = []folderOrder{p.put("b2", "kindleos/user/Pictures/Cat.png", []byte("a better cat"))}
	round()
	if read("kindleos/user/Pictures/Cat.png") != "a better cat" || hasFile(k, "kindleos/user/Pictures/Cat (2).png") {
		t.Error("the new version")
	}
	putFile(t, k, "kindleos/user/Pictures/Cat.png", "scribbled on it")
	p.orders = []folderOrder{p.put("b2", "kindleos/user/Pictures/Cat.png", []byte("the third cat"))}
	round()
	if read("kindleos/user/Pictures/Cat.png") != "the third cat" || read("kindleos/user/Pictures/Cat (changed on the Kindle).png") != "scribbled on it" {
		t.Error("what was changed on the Kindle is lost")
	}
	// a file of the user's own by that name is not written over; the very same file is taken as it is
	putFile(t, k, "kindleos/user/Documents/Plan.txt", "mine")
	putFile(t, k, "kindleos/user/Documents/Same.txt", "the same")
	p.orders = []folderOrder{p.put("c3", "kindleos/user/Documents/Plan.txt", []byte("theirs")), p.put("d4", "kindleos/user/Documents/Same.txt", []byte("the same"))}
	round()
	if read("kindleos/user/Documents/Plan.txt") != "mine" || read("kindleos/user/Documents/Plan (2).txt") != "theirs" || hasFile(k, "kindleos/user/Documents/Same (2).txt") {
		t.Error("a name that is taken")
	}

	// put aside: into the trash; not what was changed since, not what never came from there
	putFile(t, k, "kindleos/user/Documents/Same.txt", "now it is mine")
	p.orders = []folderOrder{{ID: "c3", Do: "remove"}, {ID: "d4", Do: "remove"}, {ID: "zz", Do: "remove"}}
	round()
	round()
	s = p.lastSaid()
	if hasFile(k, "kindleos/user/Documents/Plan (2).txt") || read("kindleos/user/Documents/Same.txt") != "now it is mine" || len(s.Done) != 3 || s.Done[0].Err != "" || s.Done[1].Err != "changed" || s.Done[2].Err != "" {
		t.Errorf("put aside: %+v", s.Done)
	}
	if l, _ := filepath.Glob(filepath.Join(k.userRoot(), trashDir, "*", "Plan (2).txt")); len(l) != 1 {
		t.Error("it isn't in the trash")
	}
	// the sub-folder it leaves empty goes too; one with something else in it stays, and so do KindleOS's own
	p.orders = []folderOrder{p.put("s1", "kindleos/user/Books/Row/Deep/One.txt", []byte("one")), p.put("s2", "kindleos/user/Books/Full/Two.txt", []byte("two")), p.put("s3", "kindleos/user/Music/Three.txt", []byte("three"))}
	round()
	putFile(t, k, "kindleos/user/Books/Full/Own.txt", "own")
	p.orders = []folderOrder{{ID: "s1", Do: "remove"}, {ID: "s2", Do: "remove"}, {ID: "s3", Do: "remove"}}
	round()
	if hasFile(k, "kindleos/user/Books/Row/Deep/One.txt") || hasFile(k, "kindleos/user/Books/Full/Two.txt") || hasFile(k, "kindleos/user/Music/Three.txt") {
		t.Error("they are there still")
	}
	for d, want := range map[string]bool{"Books/Row": false, "Books/Full": true, "Books": true, "Music": true} {
		if _, err := os.Stat(filepath.Join(k.userRoot(), "kindleos/user", d)); (err == nil) != want {
			t.Errorf("the folder %s: there %v, it should be %v", d, err == nil, want)
		}
	}
	// deleted here: said
	_ = os.Remove(filepath.Join(k.userRoot(), "kindleos/user/Pictures/Cat.png"))
	round()
	gone := false
	for _, x := range p.lastSaid().Files {
		gone = gone || x.ID == "b2" && x.State == "gone"
	}
	if !gone {
		t.Errorf("deleted on the Kindle: %+v", p.lastSaid().Files)
	}
}

func TestFolderWhenThingsGoWrong(t *testing.T) {
	k, p := newFolderPC(t)
	ctx := context.Background()
	body := bytes.Repeat([]byte("0123456789"), 250000)
	// the line breaks in the middle of the second piece: the next round goes on from there
	o := p.put("a1", "kindleos/user/Books/Long.epub", body)
	p.orders = []folderOrder{o}
	p.cutAt = 1000
	_ = k.Folder.Round(ctx, 0)
	if hasFile(k, o.Path) {
		t.Fatal("half a book took its name")
	}
	part := filepath.Join(k.userRoot(), filepath.FromSlash(comingDir), o.Sum[:24]+".part")
	if st, err := os.Stat(part); err != nil || st.Size() != 1000 {
		t.Fatalf("what had come is gone: %v", err)
	}
	if v := k.Folder.view(); v["error"] == "" {
		t.Error("the page doesn't say that the computer is away")
	}
	// kosd was stopped meanwhile (a pulled plug): what lies there is still good
	k.Folder = newPCFolder(k)
	p.orders = []folderOrder{o}
	from := int64(-1) // and the page says so from the beginning, not "0" while that is looked through
	p.asked = func() {
		k.Folder.mu.Lock()
		defer k.Folder.mu.Unlock()
		if from < 0 && k.Folder.now != nil {
			from = k.Folder.now.Done
		}
	}
	if err := k.Folder.Round(ctx, 0); err != nil {
		t.Fatal(err)
	}
	b, _ := os.ReadFile(filepath.Join(k.userRoot(), filepath.FromSlash(o.Path)))
	if !bytes.Equal(b, body) {
		t.Fatalf("%d bytes came", len(b))
	}
	if p.asked = nil; from != 1000 {
		t.Errorf("it goes on from 1000, the page said %d", from)
	}
	// the sum is wrong: it never takes its name, and begins anew
	o2 := p.put("b2", "kindleos/user/Books/Wrong.epub", []byte("small letters"))
	p.lie = true
	p.orders = []folderOrder{o2}
	_ = k.Folder.Round(ctx, 0)
	_ = k.Folder.Round(ctx, 0)
	if s := p.lastSaid(); hasFile(k, o2.Path) || len(s.Done) != 1 || s.Done[0].Err != "cut" {
		t.Errorf("a wrong sum: %+v", s.Done)
	}
	p.lie = false
	p.orders = []folderOrder{o2}
	_ = k.Folder.Round(ctx, 0)
	if !hasFile(k, o2.Path) {
		t.Error("the second try")
	}
	// places that are not for files
	for i, bad := range []string{"system/x.epub", "kindleos/data/notes/items.json", "kindleos/bin/kosd", "../etc/passwd", "kindleos/user/../ui/x.js", "documents", "koreader/x.epub", "kindleos/user/x.epub",
		"documents/a.sdr/x.lua", ".trash/x", "extensions/x/x.sh", "documents/KindleOS.sh", "a\\b/c.txt", "documents/x.", "KindleOS files"} {
		p.orders = []folderOrder{p.put(fmt.Sprintf("bad%d", i), bad, []byte("x"))}
		_ = k.Folder.Round(ctx, 0)
		_ = k.Folder.Round(ctx, 0)
		if s := p.lastSaid(); len(s.Done) != 1 || s.Done[0].Err != "place" {
			if bad == "kindleos/user/x.epub" {
				continue
			}
			t.Errorf("%s was taken: %+v", bad, s.Done)
		}
	}
	// a full Kindle: said with what is missing, and nothing is written
	k.Dev = &fullDevice{k.Dev, 51}
	o3 := p.put("c3", "kindleos/user/Books/Big.epub", bytes.Repeat([]byte("x"), 3<<20))
	p.orders = []folderOrder{o3}
	_ = k.Folder.Round(ctx, 0)
	_ = k.Folder.Round(ctx, 0)
	if s := p.lastSaid(); hasFile(k, o3.Path) || len(s.Done) != 1 || s.Done[0].Err != "full" || s.Done[0].Need != 2<<20 {
		t.Errorf("a full Kindle: %+v", s.Done)
	}
	k.Dev = k.Dev.(*fullDevice).Device
	// a book that is open waits
	putFile(t, k, "documents/x.txt", "x")
	k.Books.setReading(o.Path)
	p.orders = []folderOrder{p.put("a1", o.Path, []byte("PK new")), {ID: "a1", Do: "move", Path: "kindleos/user/Books/L.epub"}, {ID: "a1", Do: "remove"}}
	_ = k.Folder.Round(ctx, 0)
	_ = k.Folder.Round(ctx, 0)
	for _, d := range p.lastSaid().Done {
		if d.Err != "reading" {
			t.Errorf("under the reader's hands: %+v", d)
		}
	}
	k.Books.setReading("")
	// opened while the newer one was on its way (a large one takes a minute): it isn't changed under
	// the reader's hands either, and once closed the newer one is there without coming again
	n0, gets := 0, 0
	p.asked = func() { gets++; k.Books.setReading(o.Path) }
	before, _ := os.ReadFile(filepath.Join(k.userRoot(), filepath.FromSlash(o.Path)))
	p.orders = []folderOrder{p.put("a1", o.Path, []byte("PK newer still"))}
	_ = k.Folder.Round(ctx, 0)
	_ = k.Folder.Round(ctx, 0)
	if d := p.lastSaid().Done; len(d) != 1 || d[0].Err != "reading" {
		t.Errorf("opened while the newer one came: %+v", d)
	}
	if b, _ := os.ReadFile(filepath.Join(k.userRoot(), filepath.FromSlash(o.Path))); len(before) == 0 || !bytes.Equal(b, before) {
		t.Errorf("the open book was changed: %q, it was %q", b, before)
	}
	n0 = gets
	k.Books.setReading("")
	p.orders = []folderOrder{p.put("a1", o.Path, []byte("PK newer still"))}
	_ = k.Folder.Round(ctx, 0)
	if b, _ := os.ReadFile(filepath.Join(k.userRoot(), filepath.FromSlash(o.Path))); string(b) != "PK newer still" || gets != n0 {
		t.Errorf("closed again: %q, asked for %d more pieces", b, gets-n0)
	}
	p.asked = nil
	k.Books.setReading(o.Path)
	// closed: asked for at once, not in five minutes; another book's closing asks for nothing
	for len(k.Folder.wake) > 0 {
		<-k.Folder.wake
	}
	k.Books.setReading("documents/x.txt")
	if len(k.Folder.wake) != 1 {
		t.Error("the book was closed, and nobody asks for the newer one")
	}
	<-k.Folder.wake
	k.Books.setReading("")
	if len(k.Folder.wake) != 0 {
		t.Error("a book that isn't the computer's was closed: nothing to ask")
	}
	// switched off here: nothing is asked
	_ = k.Settings.Merge(map[string]any{"pcfolder": map[string]any{"off": true}})
	n := len(p.said)
	if err := k.Folder.Round(ctx, 0); err != nil || len(p.said) != n {
		t.Error("asked though it is off")
	}
	_ = k.Settings.Merge(map[string]any{"pcfolder": map[string]any{"off": false}})
	// an older kosbridge: no error on the page, only nothing
	p.srv.Config.Handler = http.NotFoundHandler()
	if err := k.Folder.Round(ctx, 0); err != errNoFolder {
		t.Error(err)
	}
	if v := k.Folder.view(); v["error"] != "" || v["on"] != false {
		t.Errorf("an older kosbridge: %v", v)
	}
}

type fullDevice struct {
	Device
	free int64
}

func (d *fullDevice) Status() Status { s := d.Device.Status(); s.FreeMB = d.free; return s }

// What was made on the Kindle goes to the computer, with the newest backup; what came from there doesn't go back.
func TestFolderToTheComputer(t *testing.T) {
	k, p := newFolderPC(t)
	ctx := context.Background()
	pic := bytes.Repeat([]byte("PNG "), 700000)
	putFile(t, k, "kindleos/user/Screenshots/one.png", string(pic))
	putFile(t, k, "kindleos/user/Books/mine.sdr/metadata.epub.lua", "koreader's")
	putFile(t, k, "kindleos/user/READ ME.txt", userReadMe)
	info, err := k.writeBackup("auto")
	if err != nil {
		t.Fatal(err)
	}
	p.orders = []folderOrder{p.put("a1", "kindleos/user/Documents/from there.txt", []byte("x"))}
	_ = k.Folder.Round(ctx, 0)
	p.up = []string{"kindleos/user/Screenshots/one.png", "kindleos/backups/" + info.Name, "kindleos/data/notes/items.json", "documents/not told of.txt"}
	p.got["kindleos/user/Screenshots/one.png"] = append([]byte{}, pic[:5000]...) // it had begun once
	_ = k.Folder.Round(ctx, 0)
	var names []string
	for _, m := range p.lastSaid().Mine {
		names = append(names, m.Path)
	}
	if strings.Join(names, "|") != "kindleos/user/Screenshots/one.png|kindleos/backups/"+info.Name {
		t.Errorf("the Kindle's own: %v", names)
	}
	if !bytes.Equal(p.got["kindleos/user/Screenshots/one.png"], pic) || len(p.got["kindleos/backups/"+info.Name]) == 0 || len(p.got) != 2 {
		t.Errorf("what went: %d files", len(p.got))
	}
}

// The clock: a question that waits ends when somebody asks at once.
func TestFolderAsksAtOnce(t *testing.T) {
	k, p := newFolderPC(t)
	p.hangs = 20 * time.Second
	k.Folder.ans.On = true
	ctx, stop := context.WithCancel(context.Background())
	over := make(chan struct{})
	go func() { k.Folder.Run(ctx); close(over) }()
	k.Folder.Now()
	wait := func(n int) bool {
		for end := time.Now().Add(6 * time.Second); time.Now().Before(end); time.Sleep(20 * time.Millisecond) {
			p.mu.Lock()
			l := len(p.said)
			p.mu.Unlock()
			if l >= n {
				return true
			}
		}
		return false
	}
	if !wait(1) {
		t.Fatal("it didn't ask")
	}
	stop()
	select {
	case <-over:
	case <-time.After(5 * time.Second):
		t.Error("it doesn't end with KindleOS")
	}
}

// Unlocked: asked within moments, and again soon while the Wi-Fi isn't up yet.
func TestFolderAsksWhenTheKindleWakes(t *testing.T) {
	defer func(a, b time.Duration) { folderWoke, folderRetry = a, b }(folderWoke, folderRetry)
	folderWoke, folderRetry = 50*time.Millisecond, 60*time.Millisecond
	k, p := newFolderPC(t)
	said := func() int { p.mu.Lock(); defer p.mu.Unlock(); return len(p.said) }
	until := func(what string, f func() bool) {
		t.Helper()
		for end := time.Now().Add(5 * time.Second); !f(); time.Sleep(10 * time.Millisecond) {
			if time.Now().After(end) {
				t.Fatal(what)
			}
		}
	}
	ctx, stop := context.WithCancel(context.Background())
	over := make(chan struct{})
	defer func() { stop(); <-over }()
	k.Lock.mu.Lock()
	k.Lock.locked = true
	k.Lock.mu.Unlock()
	go func() { k.Folder.Run(ctx); close(over) }()
	k.Folder.Now()
	until("asked once", func() bool { return said() == 1 })
	time.Sleep(200 * time.Millisecond)
	if n := said(); n != 1 {
		t.Fatalf("locked: %d questions", n)
	}
	// the line fails twice, as while the Wi-Fi gets up; the third try gets through
	real, fails := k.Folder.client.Transport, atomic.Int32{}
	k.Folder.client.Transport = roundTrip(func(r *http.Request) (*http.Response, error) {
		if fails.Add(1) <= 2 {
			return nil, errors.New("no network yet")
		}
		return real.RoundTrip(r)
	})
	k.Lock.handlePower("unlock")
	until("woken: it asks by itself, and again when the first tries fail", func() bool { return said() == 2 && fails.Load() == 3 })
}

type roundTrip func(*http.Request) (*http.Response, error)

func (f roundTrip) RoundTrip(r *http.Request) (*http.Response, error) { return f(r) }

// After a start of KindleOS the page says which folder it is, also while the computer sleeps; and
// what was deleted here is not counted as here.
func TestFolderKnownAfterAStart(t *testing.T) {
	k, p := newFolderPC(t)
	p.orders = []folderOrder{p.put("a1", "kindleos/user/Books/Tale.epub", []byte("a tale")), p.put("b2", "kindleos/user/Pictures/Cat.png", []byte("cat"))}
	for i := 0; i < 2; i++ {
		if err := k.Folder.Round(context.Background(), 0); err != nil {
			t.Fatal(err)
		}
	}
	if v := k.Folder.view(); v["files"] != 2 || v["folder"] != "My Kindle" {
		t.Fatalf("%v", v)
	}
	_ = os.Remove(filepath.Join(k.userRoot(), "kindleos/user/Pictures/Cat.png"))
	_ = k.Folder.Round(context.Background(), 0)
	if v := k.Folder.view(); v["files"] != 1 {
		t.Errorf("a deleted file is counted: %v", v["files"])
	}
	p.srv.Close()
	again := newPCFolder(k)
	if v := again.view(); v["folder"] != "My Kindle" || v["on"] != true || v["files"] != 2 {
		t.Errorf("after a start: %v", v)
	}
	if err := again.Round(context.Background(), 0); err == nil {
		t.Error("nobody is there")
	}
	if v := again.view(); v["folder"] != "My Kindle" || v["on"] != true || v["files"] != 1 || v["error"] == "" {
		t.Errorf("after a start, the computer asleep: %v", v)
	}
	again.Parted()
	if v := newPCFolder(k).view(); v["folder"] != "" || v["on"] != false {
		t.Errorf("disconnected: %v", v)
	}
}

// Nothing new for a while is no fault: the question stays open for folderWait, and the line must
// outlast it. (30 Dec 2026, on the Kindle: it gave up after 45 of the 50 seconds, so a quiet
// folder was "Your computer doesn't answer", and the next file came five minutes later.)
func TestFolderQuietIsNoFault(t *testing.T) {
	f := newPCFolder(&Kernel{})
	tr, ok := f.client.Transport.(*http.Transport)
	if !ok {
		t.Fatal("a line of its own")
	}
	if d := tr.ResponseHeaderTimeout; d != 0 && d < (folderWait+15)*time.Second {
		t.Errorf("the line gives up after %v, the question stays open for %d s", d, folderWait)
	}
	if f.client.Timeout != 0 {
		t.Errorf("a whole file has only %v", f.client.Timeout)
	}
}
