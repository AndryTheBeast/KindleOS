package main

// The folder on the computer (kosbridge's "My Kindle folder"): what lies in it comes here, each
// kind to the place chosen for it on the computer; what was made here goes there.
//
// The Kindle asks, the computer answers: nothing here listens for a computer. Each round says what
// this Kindle is and has (POST /folder/ask) and gets back what is to be done: files to fetch, to
// move, to put aside, and which of the Kindle's own files the computer has not got yet. While the
// Kindle is in use the question stays open for up to 50 seconds, so what is dropped into the folder
// comes at once; otherwise it is asked every five minutes, and not while the Kindle is locked.
//
// What makes it safe:
//
//   - This Kindle keeps its own list of what came from the computer (config/pcfolder.json: path,
//     size, date, sum). Only such a file is ever replaced, moved or put aside on the computer's
//     word, and only while it still is what came. One that was changed here stays; a new one from
//     the computer then lies beside it.
//   - Files go only into kindleos/user or a folder of the user's own (folderOK), never among
//     KindleOS's, KOReader's or Amazon's.
//   - A file comes in pieces into kindleos/user/.coming and goes on where it stopped (a pulled plug,
//     a Kindle that fell asleep). It takes its name only when it is whole and its sum is right.
//   - 50 MB stay free. What is put aside goes into Files' trash.
//   - A book that is open waits: it is neither replaced nor moved under the reader's hands.
//
//	GET  /api/folder       {paired, on, off, old, folder, full, state, now, waiting, trouble, asks, last, error, at}
//	POST /api/folder/now   asks the computer at once

import (
	"bytes"
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"hash/fnv"
	"io"
	"log"
	"net"
	"net/http"
	"net/url"
	"os"
	"path"
	"path/filepath"
	"sort"
	"strconv"
	"strings"
	"sync"
	"sync/atomic"
	"time"

	"github.com/AndryTheBeast/KindleOS/kernel/bookread"
)

const (
	folderEvery  = 5 * time.Minute
	folderWait   = 50 // seconds a question stays open while the Kindle is in use
	folderKeepMB = 50
	folderPiece  = 1 << 20
	folderUpMax  = 200 << 20
	folderMine   = 3000 // files of the Kindle's own that are told of
	folderLast   = 20
	comingDir    = userDir + "/.coming"
)

var ( // (a test is quicker)
	folderWoke  = 3 * time.Second // after waking, before the first question
	folderRetry = 8 * time.Second // and before the next, while nobody answers
)

type folderFile struct {
	ID   string `json:"i"`
	Path string `json:"p"`
	Size int64  `json:"s"`
	Mod  int64  `json:"m"` // as the storage says it, in seconds
	Sum  string `json:"h"`
	Name string `json:"n,omitempty"` // what it is called on the computer
	At   int64  `json:"at"`
}

type folderBook struct { // config/pcfolder.json
	ID    string                 `json:"id"` // this Kindle's, for the computer to tell it from another
	Files map[string]*folderFile `json:"files"`
	Last  []folderFile           `json:"last"`           // what came last, for the page
	Name  string                 `json:"name,omitempty"` // the folder's there, as the computer said it the last time
	On    bool                   `json:"on,omitempty"`
}

type folderOrder struct {
	ID   string `json:"i"`
	Do   string `json:"do"` // put | move | remove
	Path string `json:"p"`
	Size int64  `json:"s"`
	Sum  string `json:"h"`
	Name string `json:"n"`
}

type folderMineFile struct {
	Path string `json:"p"`
	Size int64  `json:"s"`
	Mod  int64  `json:"m"`
}

type folderHave struct {
	ID    string `json:"i"`
	Path  string `json:"p"`
	State string `json:"s,omitempty"` // "" as it came, "changed", "gone"
	Sum   string `json:"h,omitempty"`
}

type folderDone struct {
	ID   string `json:"i"`
	Do   string `json:"do"`
	Path string `json:"p,omitempty"`
	Err  string `json:"e,omitempty"`    // full | changed | reading | place | cut | (words)
	Need int64  `json:"need,omitempty"` // full: bytes that are missing
}

type folderSay struct {
	Kindle map[string]any   `json:"kindle"`
	Digest string           `json:"digest"` // of Files and Mine: they are left out when the computer has them
	Files  []folderHave     `json:"files,omitempty"`
	Mine   []folderMineFile `json:"mine,omitempty"`
	Whole  bool             `json:"whole"`
	Done   []folderDone     `json:"done,omitempty"`
	Wait   int              `json:"wait"`
}

type folderAnswer struct {
	On      bool          `json:"on"`
	Folder  string        `json:"folder"`
	Again   bool          `json:"again"` // it hasn't got what the digest stands for: say it whole
	Do      []folderOrder `json:"do"`
	Up      []string      `json:"up"`
	Waiting int           `json:"waiting"` // being made ready there
	Trouble int           `json:"trouble"` // files that can't come as they are
	Asks    int           `json:"asks"`    // questions that wait for the user at the computer
}

type folderNow struct {
	Name string `json:"name"`
	Done int64  `json:"done"`
	Size int64  `json:"size"`
	N    int    `json:"n"`
	Of   int    `json:"of"`
	Up   bool   `json:"up,omitempty"`
}

type pcFolder struct {
	k    *Kernel
	mu   sync.Mutex // the list and what the page is told
	run1 sync.Mutex // one round at a time
	book *folderBook
	wake chan struct{}
	held int
	// what the page is told
	ans    folderAnswer
	state  string // "", asking, coming, going
	now    *folderNow
	err    string
	at     int64
	told   time.Time
	done   []folderDone // to be said in the next round
	digest string       // what the computer has said it has
	upBad  map[string]int64
	old    bool            // kosbridge there knows no folder yet
	full   int64           // bytes that were missing on this Kindle in the last round
	gone   map[string]bool // came once and isn't here any more (as of the last look)
	client *http.Client
	tries  atomic.Int32 // see Woke
}

// folderClient: the line to the computer. It must outlast a question that stays open because nothing
// is new, and it never goes by a proxy: the computer is in the house. No time for the whole: a book
// is tens of megabytes (each piece has its own, in fetch).
func folderClient() *http.Client {
	return &http.Client{Transport: &http.Transport{DialContext: (&net.Dialer{Timeout: 10 * time.Second, KeepAlive: 30 * time.Second}).DialContext,
		ResponseHeaderTimeout: (folderWait + 25) * time.Second, MaxIdleConns: 2, IdleConnTimeout: 60 * time.Second}}
}

func newPCFolder(k *Kernel) *pcFolder {
	return &pcFolder{k: k, wake: make(chan struct{}, 1), upBad: map[string]int64{}, client: folderClient()}
}

func (f *pcFolder) file() string { return filepath.Join(f.k.Root, "config", "pcfolder.json") }

func (f *pcFolder) load() *folderBook { // f.mu held
	if f.book == nil {
		b := &folderBook{}
		if raw, err := os.ReadFile(f.file()); err == nil {
			_ = json.Unmarshal(raw, b)
		}
		if b.Files == nil {
			b.Files = map[string]*folderFile{}
		}
		if b.ID == "" {
			b.ID = randomHex(8)
		}
		f.book = b
		f.ans.Folder, f.ans.On = b.Name, b.On // (until the first round, or while the computer sleeps)
	}
	return f.book
}

func (f *pcFolder) id() string {
	f.mu.Lock()
	defer f.mu.Unlock()
	return f.load().ID
}

func (f *pcFolder) save() { // f.mu held
	if raw, err := json.Marshal(f.book); err == nil {
		if err := writeFileAtomic(f.file(), raw, 0o600); err != nil {
			log.Printf("folder: the list of what came couldn't be written: %v", err)
		}
	}
}

// moved: something on the storage has another path now (moveFile).
func (f *pcFolder) moved(from, to string) {
	f.mu.Lock()
	defer f.mu.Unlock()
	changed := false
	for _, x := range f.load().Files {
		if rest, ok := under(x.Path, from); ok {
			x.Path = strings.TrimSuffix(to+"/"+rest, "/")
			changed = true
		}
	}
	for i := range f.book.Last {
		if rest, ok := under(f.book.Last[i].Path, from); ok {
			f.book.Last[i].Path = strings.TrimSuffix(to+"/"+rest, "/")
		}
	}
	if changed {
		f.save()
	}
}

// hold: nothing comes for a while (KindleOS is being taken off).
func (f *pcFolder) hold()    { f.mu.Lock(); f.held++; f.mu.Unlock(); f.run1.Lock() }
func (f *pcFolder) release() { f.run1.Unlock(); f.mu.Lock(); f.held--; f.mu.Unlock() }

// Now asks the computer at once.
func (f *pcFolder) Now() {
	select {
	case f.wake <- struct{}{}:
	default:
	}
}

// ---------------------------------------------------------------- where a file may go

// notForFiles: the folders at the top of the storage that are not the user's.
var notForFiles = map[string]bool{"system": true, "extensions": true, "fonts": true, "audible": true, "mkk": true, "libkh": true, "kindleos": true,
	"koreader": true, "mrpackages": true, "usbnet": true, "usbnetlite": true, "voice": true, "lost.dir": true, "system volume information": true, "linkss": true, "libs": true, "python": true}

// folderOK: a path a file from the computer may have.
func folderOK(rel string) bool {
	if rel == "" || rel != strings.Trim(path.Clean("/"+rel), "/") || strings.Contains(rel, "\\") || len(rel) > 400 {
		return false
	}
	parts := strings.Split(rel, "/")
	for _, p := range parts {
		if strings.HasPrefix(p, ".") || strings.HasSuffix(strings.ToLower(p), ".sdr") || wrongName(p) != "" {
			return false
		}
	}
	if _, ok := under(rel, userDir); ok {
		return len(parts) > 2
	}
	return len(parts) > 1 && !notForFiles[strings.ToLower(parts[0])] && !keptPath(rel)
}

// places: the folders a kind of file can be sent to, for the choice at the computer.
func (f *pcFolder) places() []string {
	out := []string{}
	add := func(rel string) {
		if folderOK(rel + "/x") {
			out = append(out, rel)
		}
	}
	for _, kind := range userKinds {
		add(userPath(kind))
	}
	top, _ := os.ReadDir(f.k.userRoot())
	for _, d := range top {
		if !d.IsDir() || hiddenDir(d.Name()) || !folderOK(d.Name()+"/x") || d.Name() == awayDir {
			continue
		}
		add(d.Name())
		subs, _ := os.ReadDir(filepath.Join(f.k.userRoot(), d.Name()))
		n := 0
		for _, s := range subs {
			if s.IsDir() && !hiddenDir(s.Name()) && n < 40 {
				add(d.Name() + "/" + s.Name())
				n++
			}
		}
		if len(out) > 200 {
			break
		}
	}
	return out
}

// ---------------------------------------------------------------- what this Kindle has

func (f *pcFolder) abs(rel string) string {
	return filepath.Join(f.k.userRoot(), filepath.FromSlash(rel))
}

// look: the files that came, as they are now, and the Kindle's own. One that was moved by a cable
// is found again by its size and date, so its reading place goes along here too.
func (f *pcFolder) look() (have []folderHave, mine []folderMineFile) {
	f.mu.Lock()
	b := f.load()
	list := make([]folderFile, 0, len(b.Files))
	for _, x := range b.Files {
		list = append(list, *x)
	}
	f.mu.Unlock()
	sort.Slice(list, func(i, j int) bool { return list[i].ID < list[j].ID })
	came, gone := map[string]bool{}, map[string]bool{}
	for _, x := range list {
		came[x.Path] = true
	}
	top := f.abs(userDir)
	_ = filepath.WalkDir(top, func(p string, d os.DirEntry, err error) error {
		if err != nil {
			return nil
		}
		if p != top && hiddenDir(d.Name()) {
			if d.IsDir() {
				return filepath.SkipDir
			}
			return nil
		}
		if d.IsDir() || !d.Type().IsRegular() {
			return nil
		}
		r, _ := filepath.Rel(f.k.userRoot(), p)
		r = filepath.ToSlash(r)
		if came[r] || r == userDir+"/"+userNote || len(mine) >= folderMine {
			return nil
		}
		if info, err := d.Info(); err == nil && info.Size() > 0 && info.Size() <= folderUpMax {
			mine = append(mine, folderMineFile{r, info.Size(), info.ModTime().Unix()})
		}
		return nil
	})
	for _, x := range list {
		h := folderHave{ID: x.ID, Path: x.Path, Sum: x.Sum}
		st, err := os.Stat(f.abs(x.Path))
		switch {
		case err == nil && st.Size() == x.Size && st.ModTime().Unix() == x.Mod:
		case err == nil:
			h.State = "changed"
		default:
			h.State = "gone"
			for i, m := range mine {
				if m.Size == x.Size && m.Mod == x.Mod && strings.EqualFold(path.Ext(m.Path), path.Ext(x.Path)) {
					f.k.pathMoved(x.Path, m.Path) // (the list too: moved)
					h.State, h.Path = "", m.Path
					mine = append(mine[:i], mine[i+1:]...)
					break
				}
			}
		}
		if h.State == "gone" {
			gone[x.ID] = true
		}
		have = append(have, h)
	}
	f.mu.Lock()
	f.gone = gone
	f.mu.Unlock()
	// the newest backup of everything that is no file
	if ents, err := os.ReadDir(f.k.backupDir()); err == nil {
		var best os.FileInfo
		for _, e := range ents {
			if info, err := e.Info(); err == nil && strings.HasPrefix(e.Name(), "kindleos-") && strings.HasSuffix(e.Name(), ".json") && (best == nil || info.ModTime().After(best.ModTime())) {
				best = info
			}
		}
		if best != nil {
			mine = append(mine, folderMineFile{backupPath + best.Name(), best.Size(), best.ModTime().Unix()})
		}
	}
	return have, mine
}

const backupPath = "kindleos/backups/"

func digestOf(have []folderHave, mine []folderMineFile) string {
	h := fnv.New64a()
	b, _ := json.Marshal([]any{have, mine})
	h.Write(b)
	return strconv.FormatUint(h.Sum64(), 16)
}

// ---------------------------------------------------------------- the computer

func (f *pcFolder) ask(ctx context.Context, method, p string, body io.Reader, size int64, rng string) (*http.Response, error) {
	base := f.k.bridgeURL()
	tok, _ := f.k.Secrets.Get(bridgeSecret).(string)
	if base == "" || tok == "" {
		return nil, errNoPC
	}
	req, err := http.NewRequestWithContext(ctx, method, base+p, body)
	if err != nil {
		return nil, err
	}
	req.Header.Set("X-Bridge-Token", tok)
	req.Header.Set("X-Kindle-Id", f.id())
	if rng != "" {
		req.Header.Set("Range", rng)
	}
	if size >= 0 {
		req.ContentLength = size
	}
	resp, err := f.client.Do(req)
	if err != nil {
		if ctx.Err() == nil {
			f.k.bridgeFailed()
		}
		return nil, errPCAway
	}
	f.k.bridgeOK()
	if resp.StatusCode == 200 || resp.StatusCode == 206 {
		return resp, nil
	}
	defer resp.Body.Close()
	if resp.StatusCode == 401 || resp.StatusCode == 403 {
		return nil, f.k.pcRefused(tok)
	}
	if resp.StatusCode == 404 {
		return nil, errNoFolder
	}
	var e struct{ Error string }
	_ = json.NewDecoder(io.LimitReader(resp.Body, 1<<16)).Decode(&e)
	if e.Error == "" {
		e.Error = bridgeSaid(resp.StatusCode)
	}
	return nil, errors.New(e.Error)
}

var errNoFolder = errors.New("kosbridge on the computer is older than this: it knows no folder")

// Round says what is here, does what comes back, and says what was done in the next.
func (f *pcFolder) Round(ctx context.Context, wait int) error {
	f.run1.Lock()
	defer f.run1.Unlock()
	if !f.k.bridgePaired() {
		return errNoPC
	}
	if f.k.Settings.Bool("pcfolder.off", false) || folderAway(f.k.Root) {
		return nil
	}
	if wait == 0 {
		f.tell("asking", nil)
	}
	have, mine := f.look()
	ans, err := f.say(ctx, have, mine, wait)
	if err != nil {
		f.mu.Lock()
		if ctx.Err() == nil {
			f.err = err.Error()
			f.old = err == errNoFolder
			if f.old {
				f.err = ""
				f.answered(folderAnswer{})
			}
		}
		f.mu.Unlock()
		f.tell("", nil)
		return err
	}
	f.mu.Lock()
	f.err, f.old, f.at = "", false, f.k.now().UnixMilli()
	f.answered(*ans)
	f.mu.Unlock()
	if !ans.On {
		f.tell("", nil)
		return nil
	}
	f.work(ctx, ans, mine)
	f.tell("", nil)
	return nil
}

// answered keeps what the computer said; its folder's name also for the next start.
func (f *pcFolder) answered(a folderAnswer) { // f.mu held
	b := f.load()
	f.ans = a
	if b.Name != a.Folder || b.On != a.On {
		b.Name, b.On = a.Folder, a.On
		f.save()
	}
}

// Parted: this Kindle was disconnected from its computer. What came stays, and is known again if
// it is connected to the same one later.
func (f *pcFolder) Parted() {
	f.mu.Lock()
	f.err, f.old, f.at, f.digest, f.full = "", false, 0, "", 0
	f.answered(folderAnswer{})
	f.mu.Unlock()
	f.k.Events.Publish("folder", f.view())
}

func (f *pcFolder) say(ctx context.Context, have []folderHave, mine []folderMineFile, wait int) (*folderAnswer, error) {
	st := f.k.Dev.Status()
	name := f.k.Settings.String("deviceName")
	f.mu.Lock()
	id, done := f.load().ID, f.done
	digest := digestOf(have, mine)
	whole := digest != f.digest
	f.mu.Unlock()
	for try := 0; try < 2; try++ {
		in := folderSay{Digest: digest, Whole: whole, Done: done, Wait: wait,
			Kindle: map[string]any{"id": id, "name": name, "model": st.Model, "firmware": st.Firmware, "version": Version,
				"battery": st.Battery, "charging": st.Charging, "freeMB": st.FreeMB, "totalMB": st.TotalMB, "places": f.places(), "open": f.openBook()}}
		if whole {
			in.Files, in.Mine = have, mine
		}
		raw, _ := json.Marshal(in)
		cx, stop := context.WithTimeout(ctx, time.Duration(wait+30)*time.Second)
		resp, err := f.ask(cx, "POST", "/folder/ask", bytes.NewReader(raw), int64(len(raw)), "")
		if err != nil {
			stop()
			return nil, err
		}
		var ans folderAnswer
		err = json.NewDecoder(io.LimitReader(resp.Body, 8<<20)).Decode(&ans)
		resp.Body.Close()
		stop()
		if err != nil {
			return nil, errPCAway
		}
		if ans.Again {
			whole = true
			continue
		}
		f.mu.Lock()
		f.digest = digest
		f.done = f.done[len(done):]
		f.mu.Unlock()
		return &ans, nil
	}
	return nil, errors.New("the computer asks for the same over and over")
}

func (f *pcFolder) work(ctx context.Context, ans *folderAnswer, mine []folderMineFile) {
	if len(ans.Do)+len(ans.Up) == 0 {
		return
	}
	f.k.downloading(1)
	defer f.k.downloading(-1)
	puts, n := 0, 0
	for _, o := range ans.Do {
		if o.Do == "put" {
			puts++
		}
	}
	var came []folderOrder
	f.mu.Lock()
	f.full = 0
	f.mu.Unlock()
	for _, o := range ans.Do {
		if ctx.Err() != nil {
			return
		}
		d := folderDone{ID: o.ID, Do: o.Do}
		var err error
		switch o.Do {
		case "put":
			n++
			d.Path, d.Need, err = f.put(ctx, o, &folderNow{Name: o.Name, Size: o.Size, N: n, Of: puts})
			if err == nil {
				came = append(came, folderOrder{Name: o.Name, Path: d.Path})
			}
		case "move":
			d.Path, err = f.move(o)
		case "remove":
			err = f.remove(o)
		default:
			err = errors.New("this KindleOS doesn’t know how to do that")
		}
		if err != nil {
			d.Err = err.Error()
			if ctx.Err() != nil {
				return
			}
			log.Printf("folder: %s: %s", o.Do, d.Err)
		}
		f.mu.Lock()
		f.full = max(f.full, d.Need)
		f.done = append(f.done, d)
		f.mu.Unlock()
		if err == errPCAway {
			f.mu.Lock()
			f.done = f.done[:len(f.done)-1] // (nobody is to blame: the next round goes on)
			f.err = err.Error()
			f.mu.Unlock()
			break
		}
	}
	if len(came) > 0 {
		f.k.shelf.forget()
		f.cameNotice(came)
	}
	byPath := map[string]folderMineFile{}
	for _, m := range mine {
		byPath[m.Path] = m
	}
	for i, p := range ans.Up {
		m, ok := byPath[p]
		if !ok || ctx.Err() != nil || f.upBad[p] == m.Mod {
			continue
		}
		if err := f.up(ctx, m, &folderNow{Name: path.Base(p), Size: m.Size, N: i + 1, Of: len(ans.Up), Up: true}); err == errPCAway {
			return
		} else if err != nil {
			f.upBad[p] = m.Mod // (as it is now it won't go: not over and over)
			log.Printf("folder: a file of the Kindle's couldn't go to the computer: %v", err)
		}
	}
}

func (f *pcFolder) cameNotice(came []folderOrder) {
	f.k.Events.Publish("folderCame", map[string]any{"files": len(came), "name": came[len(came)-1].Name})
	if !f.k.Settings.Bool("notify.folder", true) || f.k.Notify == nil {
		return
	}
	names := make([]string, 0, len(came))
	for _, o := range came { // (as the Library and the page say it: a text has become a book)
		x := path.Base(o.Path)
		if e := bookread.FileExt(x); e != "" && len(e) < len(x) {
			x = x[:len(x)-len(e)]
		}
		names = append(names, x)
	}
	f.k.Notify.Gather("folder", names, func(all []string) (string, string) {
		switch len(all) {
		case 1:
			return "From your computer", all[0]
		case 2:
			return "2 files from your computer", all[0] + ", " + all[1]
		}
		return fmt.Sprintf("%d files from your computer", len(all)), fmt.Sprintf("%s, %s and %d more", all[0], all[1], len(all)-2)
	})
}

// ---------------------------------------------------------------- one file comes

var errReading = errors.New("reading")

// openBook: the book that lies open in the reader. It is left alone until it is closed.
func (f *pcFolder) openBook() string {
	if f.k.Books == nil {
		return ""
	}
	return f.k.Books.Reading()
}

// has: did the file at rel come from the computer?
func (f *pcFolder) has(rel string) bool {
	f.mu.Lock()
	defer f.mu.Unlock()
	for _, x := range f.load().Files {
		if x.Path == rel {
			return true
		}
	}
	return false
}

func (f *pcFolder) open(rel string) bool { return f.openBook() == rel }

func (f *pcFolder) known(id string) *folderFile {
	f.mu.Lock()
	defer f.mu.Unlock()
	if x := f.load().Files[id]; x != nil {
		y := *x
		return &y
	}
	return nil
}

// asCame: the file still is what came from the computer.
func (f *pcFolder) asCame(x *folderFile) (there, same bool) {
	st, err := os.Stat(f.abs(x.Path))
	return err == nil, err == nil && st.Size() == x.Size && st.ModTime().Unix() == x.Mod
}

func (f *pcFolder) put(ctx context.Context, o folderOrder, now *folderNow) (rel string, need int64, err error) {
	if !folderOK(o.Path) || !fileIDOK(o.ID) || len(o.Sum) != 64 || o.Size < 0 {
		return "", 0, errors.New("place")
	}
	was := f.known(o.ID)
	if was != nil && f.open(was.Path) || f.open(o.Path) {
		return "", 0, errReading
	}
	st := f.k.Dev.Status()
	free := (st.FreeMB - folderKeepMB) << 20 // (under 50 MB: nothing more fits)
	if err := os.MkdirAll(f.abs(comingDir), 0o755); err != nil {
		return "", 0, err
	}
	part := filepath.Join(f.abs(comingDir), o.Sum[:24]+".part")
	var at int64
	if st, err := os.Stat(part); err == nil {
		at = st.Size()
	}
	if at > o.Size {
		at = 0
	}
	if st.TotalMB > 0 && o.Size-at > free {
		return "", o.Size - at - free, errors.New("full")
	}
	now.Done = at // (what lies there already is looked through first: 14 s for 150 MB on the Kindle)
	f.tell("coming", now)
	if err := f.fetch(ctx, o, part, at, now); err != nil {
		return "", 0, err
	}
	// opened while it was on its way (a large one takes a minute): it lies ready until the book is closed
	if was != nil && f.open(was.Path) || f.open(o.Path) {
		return "", 0, errReading
	}
	// its place: the one it had, unless it is to have another
	target := f.abs(o.Path)
	if err := os.MkdirAll(filepath.Dir(target), 0o755); err != nil {
		return "", 0, err
	}
	mineNow := ""
	if was != nil {
		there, same := f.asCame(was)
		switch {
		case !there:
		case same && was.Path == o.Path:
			mineNow = was.Path
		case same: // it goes to another place: the old one moves there first, with all that is known of it
			if to, err := f.free(o.Path); err == nil && f.k.moveFile(was.Path, to) == nil {
				mineNow = to
				target = f.abs(to)
			}
		default: // changed on the Kindle: that one stays, by another name
			aside := beside(f.abs(was.Path), " (changed on the Kindle)")
			if err := os.Rename(f.abs(was.Path), aside); err != nil {
				return "", 0, err
			}
		}
	}
	if mineNow == "" {
		if st, err := os.Stat(target); err == nil {
			if st.Size() == o.Size && sumOf(target) == o.Sum { // it is here already, whoever brought it
				_ = os.Remove(part)
				return f.took(o, target)
			}
			target = uniquePath(filepath.Dir(target), filepath.Base(target))
		}
	}
	if err := os.Rename(part, target); err != nil {
		return "", 0, err
	}
	return f.took(o, target)
}

// free is rel, or rel with a number when that name is taken.
func (f *pcFolder) free(rel string) (string, error) {
	p := f.abs(rel)
	if err := os.MkdirAll(filepath.Dir(p), 0o755); err != nil {
		return "", err
	}
	r, err := filepath.Rel(f.k.userRoot(), uniquePath(filepath.Dir(p), filepath.Base(p)))
	return filepath.ToSlash(r), err
}

func beside(p, word string) string {
	ext := filepath.Ext(p)
	return uniquePath(filepath.Dir(p), strings.TrimSuffix(filepath.Base(p), ext)+word+ext)
}

// took notes a file that has come.
func (f *pcFolder) took(o folderOrder, target string) (string, int64, error) {
	st, err := os.Stat(target)
	if err != nil {
		return "", 0, err
	}
	r, err := filepath.Rel(f.k.userRoot(), target)
	if err != nil {
		return "", 0, err
	}
	rel := filepath.ToSlash(r)
	x := folderFile{ID: o.ID, Path: rel, Size: st.Size(), Mod: st.ModTime().Unix(), Sum: o.Sum, Name: o.Name, At: f.k.now().UnixMilli()}
	f.mu.Lock()
	b := f.load()
	b.Files[o.ID] = &x
	delete(f.gone, o.ID)
	b.Last = append([]folderFile{x}, b.Last...)
	for i := 1; i < len(b.Last); i++ {
		if b.Last[i].ID == x.ID {
			b.Last = append(b.Last[:i], b.Last[i+1:]...)
			i--
		}
	}
	if len(b.Last) > folderLast {
		b.Last = b.Last[:folderLast]
	}
	f.save()
	f.mu.Unlock()
	f.k.userReadMe()
	if strings.EqualFold(path.Ext(rel), ".ics") && f.k.Feeds != nil {
		if err := f.k.Feeds.File(rel); err != nil {
			log.Printf("folder: a calendar couldn't be read: %v", err)
		}
	}
	return rel, 0, nil
}

func fileIDOK(id string) bool {
	return len(id) > 0 && len(id) <= 64 && strings.IndexFunc(id, func(r rune) bool { return !(r >= '0' && r <= '9' || r >= 'a' && r <= 'z') }) < 0
}

func sumOf(p string) string {
	fl, err := os.Open(p)
	if err != nil {
		return ""
	}
	defer fl.Close()
	h := sha256.New()
	if _, err := io.Copy(h, fl); err != nil {
		return ""
	}
	return hex.EncodeToString(h.Sum(nil))
}

// fetch brings the file into part, from where it stopped the last time, and checks its sum.
func (f *pcFolder) fetch(ctx context.Context, o folderOrder, part string, at int64, now *folderNow) error {
	out, err := os.OpenFile(part, os.O_CREATE|os.O_RDWR, 0o644)
	if err != nil {
		return err
	}
	defer out.Close()
	h := sha256.New()
	if at > 0 {
		if n, err := io.Copy(h, io.LimitReader(out, at)); err != nil || n != at {
			at = 0
			h.Reset()
		}
	}
	if err := out.Truncate(at); err != nil {
		return err
	}
	if _, err := out.Seek(at, io.SeekStart); err != nil {
		return err
	}
	for at < o.Size {
		n, err := f.piece(ctx, o, out, h, at, now)
		at += n
		if err != nil {
			_ = out.Sync()
			return err
		}
		if n == 0 {
			return errPCAway
		}
	}
	if err := out.Sync(); err != nil { // (before it takes its name: a plug may be pulled)
		return err
	}
	if hex.EncodeToString(h.Sum(nil)) != o.Sum {
		_ = out.Truncate(0)
		return errors.New("cut")
	}
	return nil
}

// piece brings up to 1 MB. While a book is being read there is a rest after each, so that the
// page that is turned meanwhile isn't kept waiting.
func (f *pcFolder) piece(ctx context.Context, o folderOrder, out io.Writer, h io.Writer, at int64, now *folderNow) (int64, error) {
	cx, stop := context.WithTimeout(ctx, 90*time.Second)
	defer stop()
	end := min(at+folderPiece, o.Size) - 1
	resp, err := f.ask(cx, "GET", "/folder/get?i="+url.QueryEscape(o.ID)+"&h="+o.Sum, nil, -1, fmt.Sprintf("bytes=%d-%d", at, end))
	if err != nil {
		return 0, err
	}
	defer resp.Body.Close()
	if resp.StatusCode == 200 && (at > 0 || end < o.Size-1) {
		return 0, errors.New("the computer doesn’t send it in pieces")
	}
	n, err := io.Copy(io.MultiWriter(out, h), io.LimitReader(resp.Body, end-at+1))
	now.Done = at + n
	f.tell("coming", now)
	if err != nil {
		var full *os.PathError
		if errors.As(err, &full) {
			return n, errors.New("full")
		}
		return n, errPCAway
	}
	if f.reads() {
		select {
		case <-time.After(400 * time.Millisecond):
		case <-ctx.Done():
		}
	}
	return n, nil
}

// reads: a book lies open.
func (f *pcFolder) reads() bool { return f.openBook() != "" }

// ---------------------------------------------------------------- moved and put aside

func (f *pcFolder) move(o folderOrder) (string, error) {
	x := f.known(o.ID)
	if x == nil || !folderOK(o.Path) {
		return "", errors.New("place")
	}
	there, _ := f.asCame(x)
	if !there {
		return "", errors.New("gone")
	}
	if x.Path == o.Path {
		return x.Path, nil
	}
	if f.open(x.Path) {
		return "", errReading
	}
	to, err := f.free(o.Path)
	if err != nil {
		return "", err
	}
	if strings.EqualFold(x.Path, o.Path) { // only its capitals
		to = o.Path
	}
	from := x.Path
	if err := f.k.moveFile(from, to); err != nil {
		return "", err
	}
	f.mu.Lock()
	if y := f.load().Files[o.ID]; y != nil && o.Name != "" {
		y.Name = o.Name
		f.save()
	}
	f.mu.Unlock()
	if strings.EqualFold(path.Ext(to), ".ics") && f.k.Feeds != nil {
		f.k.Feeds.FileGone(from)
		_ = f.k.Feeds.File(to)
	}
	f.leftEmpty(from)
	return to, nil
}

// leftEmpty takes away the sub-folders of KindleOS's own that a file left empty by going (os.Remove
// takes none that holds anything).
func (f *pcFolder) leftEmpty(from string) {
	for d := path.Dir(from); strings.HasPrefix(d, userDir+"/") && strings.Count(d, "/") > 2; d = path.Dir(d) {
		if os.Remove(f.abs(d)) != nil {
			break
		}
	}
}

func (f *pcFolder) remove(o folderOrder) error {
	x := f.known(o.ID)
	if x == nil {
		return nil
	}
	there, same := f.asCame(x)
	if there && !same {
		return errors.New("changed")
	}
	if there {
		if f.open(x.Path) {
			return errReading
		}
		if err := f.k.toTrash(x.Path); err != nil {
			return err
		}
		f.leftEmpty(x.Path)
		if strings.EqualFold(path.Ext(x.Path), ".ics") && f.k.Feeds != nil {
			f.k.Feeds.FileGone(x.Path)
		}
		f.k.shelf.forget()
	}
	f.forget(o.ID)
	return nil
}

func (f *pcFolder) forget(id string) {
	f.mu.Lock()
	defer f.mu.Unlock()
	b := f.load()
	delete(b.Files, id)
	for i := 0; i < len(b.Last); i++ {
		if b.Last[i].ID == id {
			b.Last = append(b.Last[:i], b.Last[i+1:]...)
			i--
		}
	}
	f.save()
}

// ---------------------------------------------------------------- one file goes

func (f *pcFolder) up(ctx context.Context, m folderMineFile, now *folderNow) error {
	p := f.abs(m.Path)
	if name, ok := strings.CutPrefix(m.Path, backupPath); ok {
		p = filepath.Join(f.k.backupDir(), name)
	}
	fl, err := os.Open(p)
	if err != nil {
		return err
	}
	defer fl.Close()
	h := sha256.New()
	if _, err := io.Copy(h, fl); err != nil {
		return err
	}
	q := fmt.Sprintf("/folder/up?p=%s&s=%d&m=%d&h=%s", url.QueryEscape(m.Path), m.Size, m.Mod, hex.EncodeToString(h.Sum(nil)))
	f.tell("going", now)
	resp, err := f.ask(ctx, "GET", q, nil, -1, "")
	if err != nil {
		return err
	}
	var have struct{ Have int64 }
	_ = json.NewDecoder(io.LimitReader(resp.Body, 4096)).Decode(&have)
	resp.Body.Close()
	at := have.Have
	if at < 0 || at > m.Size {
		return errors.New("the computer lost count")
	}
	for at < m.Size {
		n := min(int64(folderPiece), m.Size-at)
		cx, stop := context.WithTimeout(ctx, 90*time.Second)
		resp, err := f.ask(cx, "POST", q+"&at="+strconv.FormatInt(at, 10), io.NewSectionReader(fl, at, n), n, "")
		if err != nil {
			stop()
			return err
		}
		_, _ = io.Copy(io.Discard, io.LimitReader(resp.Body, 4096))
		resp.Body.Close()
		stop()
		at += n
		now.Done = at
		f.tell("going", now)
	}
	return nil
}

// ---------------------------------------------------------------- the page and the clock

// tell: what is going on, for the page; more than twice a second only when it is something else.
func (f *pcFolder) tell(state string, now *folderNow) {
	f.mu.Lock()
	was := f.state
	f.state = state
	f.now = nil
	if now != nil {
		n := *now
		f.now = &n
	}
	quiet := was == state && time.Since(f.told) < 700*time.Millisecond || state == "" && was == ""
	if !quiet {
		f.told = time.Now()
	}
	f.mu.Unlock()
	if !quiet {
		f.k.Events.Publish("folder", f.view())
	}
}

func (f *pcFolder) view() map[string]any {
	paired := f.k.bridgePaired()
	f.mu.Lock()
	defer f.mu.Unlock()
	b := f.load()
	last := []folderFile{} // (one that was deleted since is no row to tap)
	for _, x := range b.Last {
		if _, err := os.Stat(f.abs(x.Path)); err == nil {
			last = append(last, x)
		}
	}
	here := len(b.Files)
	for id := range f.gone {
		if b.Files[id] != nil {
			here--
		}
	}
	return map[string]any{"paired": paired, "on": f.ans.On, "old": f.old, "off": f.k.Settings.Bool("pcfolder.off", false), "folder": f.ans.Folder, "state": f.state, "now": f.now,
		"waiting": f.ans.Waiting, "trouble": f.ans.Trouble, "asks": f.ans.Asks, "full": f.full, "last": last, "files": here, "error": f.err, "at": f.at}
}

// Woke: the Kindle is in somebody's hands again. What was put into the folder meanwhile comes now, not
// with the next look in up to five minutes (seen on the Kindle, 30 Dec 2026). The screen is drawn
// first; and after a sleep the Wi-Fi needs a moment, so a look that fails is made again soon.
func (f *pcFolder) Woke() {
	if f.k.bridgePaired() {
		f.tries.Store(3)
		time.AfterFunc(folderWoke, f.Now)
	}
}

// Run asks for as long as KindleOS is open.
func (f *pcFolder) Run(ctx context.Context) {
	f.tidy()
	pause := 30 * time.Second
	for {
		asked := false
		select {
		case <-ctx.Done():
			return
		case <-f.wake:
			asked = true
		case <-time.After(pause):
		}
		pause = folderEvery
		if !f.k.bridgePaired() || !asked && f.k.Lock.isLocked() && !f.k.Dev.Status().Plugged {
			continue
		}
		wait := 0
		f.mu.Lock()
		if f.ans.On && !asked && !f.k.Lock.isLocked() {
			wait = folderWait
		}
		f.mu.Unlock()
		began := time.Now()
		cx, stop := context.WithCancel(ctx)
		over := make(chan struct{})
		if wait > 0 { // an open question ends when somebody asks at once, or the Kindle is locked
			go func() {
				t := time.NewTicker(2 * time.Second)
				defer t.Stop()
				for {
					select {
					case <-over:
						return
					case <-f.wake:
						f.Now()
						if f.quietNow() {
							stop()
							return
						}
						time.Sleep(200 * time.Millisecond)
					case <-t.C:
						if f.k.Lock.isLocked() && f.quietNow() {
							stop()
							return
						}
					}
				}
			}()
		}
		err := f.Round(cx, wait)
		close(over)
		stop()
		f.mu.Lock()
		on := f.ans.On
		more := len(f.done) > 0
		if err == nil {
			f.tries.Store(0)
		}
		f.mu.Unlock()
		switch {
		case err == errPCAway && f.tries.Add(-1) >= 0:
			pause = folderRetry
		case err != nil: // away, or no folder there
		case more:
			pause = time.Second // say what was done
		case on && !f.k.Lock.isLocked():
			pause = 2 * time.Second
			if wait > 0 && time.Since(began) < 5*time.Second { // (it answers at once: not over and over)
				pause = 20 * time.Second
			}
		}
	}
}

// quietNow: a question is open, and nothing is on its way.
func (f *pcFolder) quietNow() bool {
	f.mu.Lock()
	defer f.mu.Unlock()
	return f.state == "" || f.state == "asking"
}

// tidy takes away the pieces of files that stopped coming more than a week ago.
func (f *pcFolder) tidy() {
	l, _ := os.ReadDir(f.abs(comingDir))
	for _, e := range l {
		if info, err := e.Info(); err == nil && ageOf(info.ModTime()) > 7*24*time.Hour {
			_ = os.Remove(filepath.Join(f.abs(comingDir), e.Name()))
		}
	}
}

func (f *pcFolder) routes(mux *routeMux) {
	mux.HandleFunc("/api/folder", func(w http.ResponseWriter, r *http.Request) { writeJSON(w, f.view()) })
	mux.HandleFunc("/api/folder/now", func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodPost {
			writeErr(w, 405, errors.New("POST only"))
			return
		}
		if !f.k.bridgePaired() {
			writeErr(w, 409, errNoPC)
			return
		}
		f.Now()
		writeJSON(w, map[string]bool{"ok": true})
	})
}
