package main

// The user's folder for the Kindle ("My Kindle"): what lies in it goes to the Kindle, each kind
// to the place chosen for it; what is made on the Kindle comes into "From the Kindle" in it.
//
//	kosbridge folder DIR     use this folder (it is made when it isn't there)
//	kosbridge folder --off   stop
//	kosbridge folder         say which folder, and what is in it
//
// Here: the folder, what is in it, and what is made of it (prep). folder_kindle.go is what the
// Kindle asks, folder_view.go what the window shows and does.
//
// What makes it safe:
//
//   - A file in the folder is only read. What is made of it lies in kosbridge's own folder
//     (prepared/). The one thing that moves a file here is "Delete it here too", and it moves it
//     into .kindleos-trash.
//   - A folder that is gone (a stick that was pulled) or that is suddenly another one (its mark is
//     missing) deletes nothing on the Kindle: then nothing is done at all until it is back.
//   - What is deleted here is asked about before it goes from the Kindle, unless the user chose
//     otherwise; ten and more, when that is over half, always.
//   - A file is taken only when it was the same in two looks: not while it is being copied.
//   - Books are asked about to nobody but the local AI of this computer.

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"io/fs"
	"log"
	"os"
	"path"
	"path/filepath"
	"runtime"
	"sort"
	"strconv"
	"strings"
	"sync"
	"time"

	"github.com/AndryTheBeast/KindleOS/bridge/prep"
	"github.com/AndryTheBeast/KindleOS/kernel/bookread"
	"golang.org/x/text/unicode/norm"
)

const (
	folderMark    = ".kindleos-folder" // says that this is the folder we know
	folderFrom    = "From the Kindle"
	folderMost    = 5000
	folderBiggest = 2 << 30
	folderLog     = 200
	prepVersion   = 1 // a new one makes everything ready again
	userPlace     = "kindleos/user/"
)

// kinds of files, and the sub-folder each has.
type folderKind struct {
	ID, Name, Dir string
	Ext           []string
}

var folderKinds = []folderKind{
	{"books", "Books", "Books", []string{".epub", ".mobi", ".azw3", ".azw", ".prc", ".pdb", ".fb2", ".fbz", ".fb2.zip", ".cbz"}},
	{"documents", "Documents", "Documents", []string{".pdf", ".docx", ".rtf", ".txt", ".md", ".markdown", ".html", ".htm", ".xhtml"}},
	{"pictures", "Pictures", "Pictures", []string{".jpg", ".jpeg", ".png", ".gif", ".webp", ".bmp", ".tif", ".tiff", ".heic", ".heif", ".avif"}},
	{"calendars", "Calendars", "Calendars", []string{".ics"}},
	{"music", "Music", "Music", []string{".mp3", ".m4a", ".m4b", ".aac", ".ogg", ".flac", ".wav"}},
	{"other", "Other files", "", nil},
}

func kindByID(id string) *folderKind {
	for i := range folderKinds {
		if folderKinds[i].ID == id {
			return &folderKinds[i]
		}
	}
	return nil
}

// kindOf: by the file's ending. A PDF, a text or a Word file is a document, except in Books.
func kindOf(rel string) string {
	top, _, sub := strings.Cut(rel, "/")
	ext := bookread.FileExt(rel)
	for _, k := range folderKinds {
		for _, e := range k.Ext {
			if e != ext {
				continue
			}
			if sub && k.ID == "documents" && strings.EqualFold(top, "Books") {
				return "books"
			}
			if sub && k.ID == "books" && strings.EqualFold(top, "Documents") {
				return "documents"
			}
			return k.ID
		}
	}
	return "other"
}

type folderConfig struct { // folder.json
	Dir     string            `json:"dir"`
	ID      string            `json:"id"` // in its mark
	On      bool              `json:"on"`
	To      map[string]string `json:"to"`      // kind -> a folder on the Kindle; "-" not at all; none: the usual one
	Clean   bool              `json:"clean"`   // books are put right
	AI      bool              `json:"ai"`      // with the local AI where the rules aren't sure
	Pics    prep.Look         `json:"pics"`    //
	PicsRaw bool              `json:"picsRaw"` // pictures go as they are
	Gone    string            `json:"gone"`    // deleted here: ask, remove, keep
	Up      bool              `json:"up"`      // what is made on the Kindle comes here
	Backups bool              `json:"backups"` // and its backups
}

func newFolderConfig() folderConfig {
	return folderConfig{To: map[string]string{}, Clean: true, AI: true, Gone: "ask", Up: true, Backups: true}
}

func (c *folderConfig) place(kind string) string {
	if p := c.To[kind]; p != "" {
		return p
	}
	if kind == "other" || kind == "music" { // (KindleOS plays none yet)
		return "-"
	}
	return userPlace + kindByID(kind).Dir
}

type folderItem struct {
	ID     string        `json:"id"`
	Rel    string        `json:"rel"`
	Size   int64         `json:"size"`
	Mod    int64         `json:"mod"` // ms
	Sum    string        `json:"sum"`
	Kind   string        `json:"kind"`
	At     int64         `json:"at"`    // when it was first seen
	State  string        `json:"state"` // waiting, ready, trouble, locked, unknown
	Why    string        `json:"why,omitempty"`
	How    string        `json:"how,omitempty"` // the rules it was made with
	File   string        `json:"file,omitempty"`
	Ext    string        `json:"ext,omitempty"`
	OSize  int64         `json:"osize,omitempty"` // of what goes to the Kindle
	OSum   string        `json:"osum,omitempty"`
	Title  string        `json:"title,omitempty"`
	Author string        `json:"author,omitempty"`
	Change []prep.Change `json:"change,omitempty"`
	Asked  int           `json:"asked,omitempty"`
	NoAI   bool          `json:"noai,omitempty"` // the AI was wanted and wasn't there
	Raw    bool          `json:"raw,omitempty"`  // the user: send the original
	Anyway bool          `json:"anyway,omitempty"`
	Off    bool          `json:"off,omitempty"`  // the user: not to the Kindle
	Twin   string        `json:"twin,omitempty"` // the same as that one
	Miss   int           `json:"miss,omitempty"` // looks in which it wasn't there
	Gone   int64         `json:"gone,omitempty"` // when it was deleted here
	Ask    bool          `json:"ask,omitempty"`  // it went with many others: only an answer lets it go there
	Answer string        `json:"answer,omitempty"`
}

type folderLine struct {
	At   int64  `json:"at"`
	Text string `json:"text"`
}

type folderState struct { // folder-state.json
	Items   map[string]*folderItem   `json:"items"`
	Kindles map[string]*folderKindle `json:"kindles"`
	Log     []folderLine             `json:"log"`
	Lost    []int64                  `json:"lost,omitempty"` // when files that a Kindle has were deleted here, of the last minutes
}

type fileStamp struct{ size, mod int64 }

type folderHub struct {
	mu      sync.Mutex
	cfg     folderConfig
	st      folderState
	changed chan struct{} // closed at every change
	kick    chan struct{}
	seen    map[string]fileStamp // the last look
	missing string               // "": there; gone, other
	files   int
	many    bool
	asked   time.Time // a Kindle
	looked  time.Time // the window
	doing   string    // the item that is being made ready
	say     string
	halt    context.CancelFunc
	dirty   bool
	ctx     context.Context
	stop    context.CancelFunc
	wg      sync.WaitGroup
	ai      prep.Ask
	aiOK    func() error
	scanMu  sync.Mutex
	upMu    sync.Mutex
	pace    time.Duration // between two looks while somebody is there
}

func folderConfigPath() string { return filepath.Join(dataDir(), "folder.json") }
func folderStatePath() string  { return filepath.Join(dataDir(), "folder-state.json") }
func preparedDir() string      { return filepath.Join(dataDir(), "prepared") }
func upDir() string            { return filepath.Join(dataDir(), "coming") }

func loadFolderConfig() folderConfig {
	c := newFolderConfig()
	if b, err := os.ReadFile(folderConfigPath()); err == nil {
		_ = json.Unmarshal(b, &c)
	}
	if c.To == nil {
		c.To = map[string]string{}
	}
	return c
}

func newFolderHub(ai prep.Ask, aiOK func() error) *folderHub {
	h := &folderHub{cfg: loadFolderConfig(), changed: make(chan struct{}), kick: make(chan struct{}, 1), seen: map[string]fileStamp{}, ai: ai, aiOK: aiOK, pace: 3 * time.Second}
	if ms, _ := strconv.Atoi(os.Getenv("KOSBRIDGE_FOLDER_PACE")); ms > 0 { // (the tests don't wait)
		h.pace = time.Duration(ms) * time.Millisecond
	}
	h.ctx, h.stop = context.WithCancel(context.Background())
	if b, err := os.ReadFile(folderStatePath()); err == nil {
		_ = json.Unmarshal(b, &h.st)
	}
	h.ready()
	return h
}

func (h *folderHub) ready() {
	if h.st.Items == nil {
		h.st.Items = map[string]*folderItem{}
	}
	if h.st.Kindles == nil {
		h.st.Kindles = map[string]*folderKindle{}
	}
	for id, x := range h.st.Items {
		if x == nil {
			delete(h.st.Items, id)
		}
	}
	for id, k := range h.st.Kindles {
		if k == nil {
			delete(h.st.Kindles, id)
			continue
		}
		k.ready()
	}
}

// run looks and makes ready for as long as the bridge runs.
func (h *folderHub) run() {
	h.wg.Add(3)
	go func() { defer h.wg.Done(); h.scanner() }()
	go func() { defer h.wg.Done(); h.worker() }()
	go func() {
		defer h.wg.Done()
		for {
			select {
			case <-h.ctx.Done():
				return
			case <-time.After(2 * time.Second):
				h.save()
			}
		}
	}()
}

func (h *folderHub) close() {
	h.stop()
	h.wg.Wait()
	h.save()
}

func (h *folderHub) save() {
	h.mu.Lock()
	if !h.dirty {
		h.mu.Unlock()
		return
	}
	h.dirty = false
	b, err := json.Marshal(h.st)
	h.mu.Unlock()
	if err == nil {
		err = writeFileAtomic(folderStatePath(), b, 0o600)
	}
	if err != nil {
		log.Printf("folder: what is known of it couldn't be written: %v", err)
	}
}

// news: something changed; who waits hears of it. (mu held)
func (h *folderHub) news() {
	h.dirty = true
	close(h.changed)
	h.changed = make(chan struct{})
}

func (h *folderHub) note(f string, a ...any) { // mu held
	h.st.Log = append(h.st.Log, folderLine{nowMs(), fmt.Sprintf(f, a...)})
	if n := len(h.st.Log) - folderLog; n > 0 {
		h.st.Log = append([]folderLine(nil), h.st.Log[n:]...)
	}
	h.dirty = true
}

// A large deletion comes bit by bit: the folder is looked at while it goes on. So nothing leaves the
// Kindle unasked before the deleting has come to rest, and what went in the last minutes counts too.
const folderLately = 10 * time.Minute

func (h *folderHub) quiet() time.Duration { return 4 * h.pace }

// lately: how many files that a Kindle has were deleted here in the last minutes, and whether it has
// come to rest. (mu held)
func (h *folderHub) lately() (n int, calm bool) {
	now, keep := nowMs(), h.st.Lost[:0]
	calm = true
	for _, at := range h.st.Lost {
		if now-at < folderLately.Milliseconds() {
			keep = append(keep, at)
			calm = calm && now-at >= h.quiet().Milliseconds()
		}
	}
	h.st.Lost = keep
	return len(keep), calm
}

func (h *folderHub) look() { // look at the folder now
	select {
	case h.kick <- struct{}{}:
	default:
	}
}

// ---------------------------------------------------------------- choosing it

// cloudName: the folder lies in one that a cloud keeps in step.
func cloudName(dir string) string {
	low := strings.ToLower(filepath.ToSlash(dir)) + "/"
	for _, env := range []string{"OneDrive", "OneDriveConsumer", "OneDriveCommercial"} {
		if v := os.Getenv(env); v != "" && strings.HasPrefix(low, strings.ToLower(filepath.ToSlash(v))+"/") {
			return "OneDrive"
		}
	}
	for _, p := range strings.Split(low, "/") {
		switch {
		case p == "onedrive" || strings.HasPrefix(p, "onedrive - "):
			return "OneDrive"
		case p == "dropbox" || strings.HasPrefix(p, "dropbox ("):
			return "Dropbox"
		case p == "google drive" || p == "googledrive" || p == "my drive":
			return "Google Drive"
		case p == "icloud drive" || p == "iclouddrive" || p == "com~apple~clouddocs":
			return "iCloud Drive"
		}
	}
	return ""
}

func within(p, dir string) bool {
	r, err := filepath.Rel(dir, p)
	return err == nil && r != ".." && !strings.HasPrefix(r, ".."+string(filepath.Separator))
}

// folderFit: dir may be the folder.
func folderFit(dir string) error {
	if dir == "" || !filepath.IsAbs(dir) {
		return errors.New("that is no folder")
	}
	if st, err := os.Stat(dir); err == nil && !st.IsDir() {
		return errors.New("that is a file, not a folder")
	}
	if filepath.Dir(dir) == dir {
		return errors.New("that is a whole disk: make a folder on it")
	}
	if h := homeDir(); samePath(dir, h) || within(h, dir) {
		return errors.New("that is where all your own files are: make a folder in it")
	}
	if within(dir, dataDir()) || within(dataDir(), dir) {
		return errors.New("kosbridge keeps its own files there")
	}
	for _, env := range []string{"SystemRoot", "ProgramFiles", "ProgramFiles(x86)", "ProgramData"} {
		if v := os.Getenv(env); v != "" && within(dir, v) {
			return errors.New("programs live there: choose a folder of your own")
		}
	}
	if s := syncFolder(); s != "" && (within(dir, s) || within(s, dir)) {
		return errors.New("your notes are kept in step with that folder already: choose another")
	}
	return nil
}

func suggestedFolder() string {
	if d := os.Getenv("KOSBRIDGE_FOLDER"); d != "" { // (a trial keeps everything in its own place)
		return d
	}
	return filepath.Join(homeDir(), "My Kindle")
}

func readMark(dir string) string {
	var m struct{ ID string }
	if b, err := os.ReadFile(filepath.Join(dir, folderMark)); err == nil {
		_ = json.Unmarshal(b, &m)
	}
	return m.ID
}

func writeMark(dir, id string) error {
	p := filepath.Join(dir, folderMark)
	_ = os.Remove(p) // (Windows writes over no hidden file)
	b, _ := json.Marshal(map[string]string{"id": id, "what": "kosbridge knows its folder by this file: leave it here"})
	if err := os.WriteFile(p, b, 0o644); err != nil {
		return err
	}
	hideFile(p)
	return nil
}

// choose makes dir the folder. A folder that was one before keeps what is known of it.
func (h *folderHub) choose(dir string) error {
	dir = filepath.Clean(expandHome(strings.TrimSpace(dir)))
	if err := folderFit(dir); err != nil {
		return err
	}
	empty := true
	if ents, err := os.ReadDir(dir); err == nil {
		for _, e := range ents {
			empty = empty && strings.HasPrefix(e.Name(), ".")
		}
	}
	if err := os.MkdirAll(dir, 0o755); err != nil {
		return fmt.Errorf("the folder can’t be made: %w", err)
	}
	id := readMark(dir)
	if id == "" {
		id = randomToken(8)
		if err := writeMark(dir, id); err != nil {
			return fmt.Errorf("nothing can be written in that folder: %w", err)
		}
	}
	if empty {
		for _, k := range folderKinds {
			if k.Dir != "" && h.cfg.place(k.ID) != "-" {
				_ = os.Mkdir(filepath.Join(dir, k.Dir), 0o755)
			}
		}
	}
	h.mu.Lock()
	if h.halt != nil {
		h.halt()
	}
	if h.cfg.ID != id { // another folder: what the last one held stays on the Kindle
		h.st.Items = map[string]*folderItem{}
		for _, k := range h.st.Kindles {
			k.Have, k.Err, k.Digest = map[string]*kindleHas{}, map[string]*kindleErr{}, ""
		}
	}
	first := h.cfg.Dir == ""
	h.cfg.Dir, h.cfg.ID, h.cfg.On = dir, id, true
	if first && cloudName(dir) != "" {
		h.cfg.Backups = false // (a backup holds everything: not into a cloud unasked)
	}
	h.seen, h.missing = map[string]fileStamp{}, ""
	h.note("The folder is %s", dir)
	err := h.saveConfig()
	h.news()
	h.mu.Unlock()
	h.look()
	return err
}

func (h *folderHub) saveConfig() error { return writeJSONFile(folderConfigPath(), h.cfg, 0o600) }

// ---------------------------------------------------------------- looking

var passBy = map[string]bool{"thumbs.db": true, "desktop.ini": true, "icon\r": true}
var halfDone = map[string]bool{".tmp": true, ".part": true, ".partial": true, ".crdownload": true, ".download": true, ".opdownload": true}

func skipFile(name string) bool {
	low := strings.ToLower(name)
	return strings.HasPrefix(name, ".") || strings.HasPrefix(name, "~$") || strings.HasPrefix(name, "~") && strings.HasSuffix(low, ".tmp") || passBy[low] || halfDone[filepath.Ext(low)]
}

// walkFolder: every file that counts, by its path in the folder.
func walkFolder(dir string, most int) (map[string]fileStamp, bool, error) {
	out, many := map[string]fileStamp{}, false
	err := filepath.WalkDir(dir, func(p string, d fs.DirEntry, err error) error {
		if err != nil {
			if p == dir {
				return err
			}
			return nil
		}
		if p == dir {
			return nil
		}
		if d.IsDir() {
			if strings.HasPrefix(d.Name(), ".") || filepath.Dir(p) == dir && d.Name() == folderFrom || strings.EqualFold(filepath.Ext(d.Name()), ".sdr") {
				return filepath.SkipDir
			}
			return nil
		}
		if !d.Type().IsRegular() || skipFile(d.Name()) {
			return nil
		}
		info, err := d.Info()
		if err != nil || hiddenFile(info) {
			return nil
		}
		if len(out) >= most {
			many = true
			return filepath.SkipAll
		}
		r, _ := filepath.Rel(dir, p)
		out[filepath.ToSlash(r)] = fileStamp{info.Size(), info.ModTime().UnixMilli()}
		return nil
	})
	return out, many, err
}

func fileSum(p string) (string, error) {
	f, err := os.Open(p)
	if err != nil {
		return "", err
	}
	defer f.Close()
	h := sha256.New()
	if _, err := io.Copy(h, f); err != nil {
		return "", err
	}
	return hex.EncodeToString(h.Sum(nil)), nil
}

func (h *folderHub) scanner() {
	for {
		h.scan()
		h.mu.Lock()
		pause := 5 * time.Minute // nobody is there: a disk may sleep
		if time.Since(h.asked) < 90*time.Second || time.Since(h.looked) < 15*time.Second {
			pause = h.pace
		}
		h.mu.Unlock()
		select {
		case <-h.ctx.Done():
			return
		case <-time.After(pause):
		case <-h.kick:
		}
	}
}

// here: the folder is there, and is the one we know.
func (h *folderHub) here(dir, id string, items int) string {
	if !isDir(dir) {
		return "gone"
	}
	if readMark(dir) != id && items > 0 {
		return "other"
	}
	return ""
}

// scan looks at the folder once.
func (h *folderHub) scan() {
	h.scanMu.Lock()
	defer h.scanMu.Unlock()
	h.mu.Lock()
	cfg, items := h.cfg, len(h.st.Items)
	h.mu.Unlock()
	if !cfg.On || cfg.Dir == "" {
		return
	}
	missing := h.here(cfg.Dir, cfg.ID, items)
	var files map[string]fileStamp
	var many bool
	if missing != "gone" {
		var err error
		if files, many, err = walkFolder(cfg.Dir, folderMost); err != nil {
			missing = "gone"
		}
	}
	if missing == "other" { // the mark is gone; most of the files aren't: it is ours
		h.mu.Lock()
		n, all := 0, 0
		for _, x := range h.st.Items {
			if x.Gone == 0 {
				all++
				if _, ok := files[x.Rel]; ok {
					n++
				}
			}
		}
		h.mu.Unlock()
		if all == 0 || n*2 >= all && n > 0 {
			missing = ""
		}
	}
	if missing == "" && readMark(cfg.Dir) != cfg.ID {
		_ = writeMark(cfg.Dir, cfg.ID)
	}
	h.mu.Lock()
	if h.cfg.Dir != cfg.Dir { // another was chosen meanwhile
		h.mu.Unlock()
		return
	}
	if missing != h.missing || many != h.many {
		h.missing, h.many = missing, many
		h.news()
	}
	if missing != "" {
		h.mu.Unlock()
		return
	}
	by := map[string]*folderItem{}
	for _, x := range h.st.Items {
		if x.Gone == 0 {
			by[x.Rel] = x
		}
	}
	type job struct {
		rel string
		st  fileStamp
		sum string
	}
	var jobs []*job
	settling := 0
	for rel, st := range files {
		if x := by[rel]; x != nil && x.Size == st.size && x.Mod == st.mod {
			if x.Miss != 0 {
				x.Miss = 0
			}
			continue
		}
		if h.seen[rel] != st { // new, or still growing: the next look tells
			settling++
			continue
		}
		jobs = append(jobs, &job{rel: rel, st: st})
	}
	if h.files != len(files) {
		h.files = len(files)
		h.news()
	}
	h.seen = files
	h.mu.Unlock()

	sort.Slice(jobs, func(i, j int) bool { return jobs[i].rel < jobs[j].rel })
	for _, j := range jobs {
		if h.ctx.Err() != nil {
			return
		}
		p := filepath.Join(cfg.Dir, filepath.FromSlash(j.rel))
		sum, err := fileSum(p)
		if info, e := os.Stat(p); err != nil || e != nil || (fileStamp{info.Size(), info.ModTime().UnixMilli()}) != j.st {
			settling++ // (it is being written)
			continue
		}
		j.sum = sum
		h.mu.Lock()
		if h.cfg.ID == cfg.ID {
			h.take(j.rel, j.st, sum, files)
		}
		h.mu.Unlock()
	}
	h.mu.Lock()
	if h.cfg.ID == cfg.ID {
		h.lost(files)
	}
	h.mu.Unlock()
	if settling > 0 { // look again soon
		time.AfterFunc(h.pace/2, h.look)
	}
}

// take: a file that is new, or not what it was. (mu held)
func (h *folderHub) take(rel string, st fileStamp, sum string, files map[string]fileStamp) {
	var same, moved, twin *folderItem
	for _, x := range h.sorted() {
		_, there := files[x.Rel]
		switch {
		case x.Rel == rel && (x.Gone == 0 || same == nil):
			same = x
		case x.Sum == sum && !there && x.Twin == "" && moved == nil:
			moved = x
		case x.Sum == sum && there && x.Twin == "" && twin == nil:
			twin = x
		}
	}
	defer h.news()
	x := same
	if x == nil && moved != nil { // it only has another name, or lies elsewhere
		h.note("%s is now %s", moved.Rel, rel)
		moved.Rel, x = rel, moved
	}
	if x != nil {
		x.Size, x.Mod, x.Miss, x.Gone, x.Ask, x.Answer = st.size, st.mod, 0, 0, false, ""
		if x.Sum != sum {
			x.Sum, x.State, x.How, x.Twin = sum, "waiting", "", ""
			for _, y := range h.st.Items { // what was the same as this one no longer is
				if y.Twin == x.ID {
					y.Twin, y.State, y.How = "", "waiting", ""
				}
			}
			for _, k := range h.st.Kindles {
				delete(k.Err, x.ID)
			}
		}
		if k := kindOf(rel); k != x.Kind {
			x.Kind = k
		}
		return
	}
	x = &folderItem{ID: h.newID(rel), Rel: rel, Size: st.size, Mod: st.mod, Sum: sum, Kind: kindOf(rel), At: nowMs(), State: "waiting"}
	for h.latest() >= x.At { // (the order they came in is the order names are given in)
		x.At = h.latest() + 1
	}
	if twin != nil {
		x.Twin = twin.ID
	}
	h.st.Items[x.ID] = x
}

func (h *folderHub) latest() (at int64) {
	for _, x := range h.st.Items {
		at = max(at, x.At)
	}
	return
}

// newID: the same file of the same folder has the same, also when our list was lost.
func (h *folderHub) newID(rel string) string {
	for n := 0; ; n++ {
		s := sha256.Sum256([]byte(fmt.Sprint(h.cfg.ID, "\x00", rel, "\x00", n)))
		id := hex.EncodeToString(s[:8])
		if h.st.Items[id] == nil {
			return id
		}
	}
}

func (h *folderHub) sorted() []*folderItem {
	l := make([]*folderItem, 0, len(h.st.Items))
	for _, x := range h.st.Items {
		l = append(l, x)
	}
	sort.Slice(l, func(i, j int) bool {
		if l[i].At != l[j].At {
			return l[i].At < l[j].At
		}
		return l[i].ID < l[j].ID
	})
	return l
}

// lost: files that were there and aren't, in two looks. (mu held)
func (h *folderHub) lost(files map[string]fileStamp) {
	if h.many { // (not all of it was seen)
		return
	}
	changed, wiped := false, false
	for _, x := range h.sorted() {
		if x.Gone != 0 {
			continue
		}
		if _, ok := files[x.Rel]; ok {
			continue
		}
		if x.Miss++; x.Miss < 2 {
			time.AfterFunc(h.pace/2, h.look)
			continue
		}
		changed = true
		if x.Twin != "" {
			delete(h.st.Items, x.ID)
			continue
		}
		var heir *folderItem
		for _, y := range h.sorted() {
			if _, ok := files[y.Rel]; ok && y.Twin == x.ID {
				heir = y
				break
			}
		}
		if heir != nil { // its double takes its place
			x.Rel, x.Size, x.Mod, x.Miss, x.Kind = heir.Rel, heir.Size, heir.Mod, 0, heir.Kind
			delete(h.st.Items, heir.ID)
			continue
		}
		x.Gone = nowMs()
		if h.has(x.ID) {
			h.note("%s was deleted here", x.Rel)
			h.st.Lost = append(h.st.Lost, x.Gone)
			wiped = true
		}
	}
	if changed {
		h.news()
	}
	if wiped { // (what may go unasked goes once it is quiet: the Kindle's question is answered then)
		time.AfterFunc(h.quiet()+h.quiet()/10, func() {
			h.mu.Lock()
			h.news()
			h.mu.Unlock()
		})
	}
	h.sweep()
}

// has: a Kindle has it.
func (h *folderHub) has(id string) bool {
	for _, k := range h.st.Kindles {
		if x := k.Have[id]; x != nil && x.State != "gone" {
			return true
		}
	}
	return false
}

// sweep drops what is neither here nor on a Kindle, and what was made of it. (mu held)
func (h *folderHub) sweep() {
	for id, x := range h.st.Items {
		if x.Gone != 0 && !h.has(id) {
			delete(h.st.Items, id)
			for _, k := range h.st.Kindles {
				delete(k.Have, id)
				delete(k.Err, id)
			}
			if x.File != "" {
				_ = os.Remove(filepath.Join(preparedDir(), x.File))
			}
			h.dirty = true
		}
	}
}

// tidy takes away what was made of files nobody knows any more.
func (h *folderHub) tidy() {
	h.mu.Lock()
	keep := map[string]bool{}
	for _, x := range h.st.Items {
		keep[x.File] = true
	}
	h.mu.Unlock()
	for _, dir := range []string{preparedDir(), upDir()} {
		l, _ := os.ReadDir(dir)
		for _, e := range l {
			if info, err := e.Info(); err == nil && !keep[e.Name()] && time.Since(info.ModTime()) > 24*time.Hour {
				_ = os.Remove(filepath.Join(dir, e.Name()))
			}
		}
	}
}

// ---------------------------------------------------------------- making ready

// how: the rules one file is made ready by. When they change, it is made ready again.
func (h *folderHub) how(x *folderItem) string {
	c := h.cfg
	switch {
	case x.Raw || x.Anyway:
		return "as it is"
	case x.Kind == "books" || x.Kind == "documents":
		return fmt.Sprint(prepVersion, "book", c.Clean, c.Clean && c.AI)
	case x.Kind == "pictures" && c.PicsRaw:
		return "as it is, picture"
	case x.Kind == "pictures":
		return fmt.Sprint(prepVersion, c.Pics)
	}
	return x.Kind
}

func (h *folderHub) worker() {
	h.tidy()
	for {
		h.mu.Lock()
		ch := h.changed
		var x *folderItem
		if h.cfg.On && h.missing == "" {
			for _, y := range h.sorted() {
				if y.Gone != 0 || y.Twin != "" || y.Off || h.cfg.place(y.Kind) == "-" && !y.Anyway {
					continue
				}
				if y.State == "waiting" || y.How != h.how(y) {
					x = y
					break
				}
			}
		}
		if x == nil {
			h.mu.Unlock()
			select {
			case <-h.ctx.Done():
				return
			case <-ch:
			}
			continue
		}
		in, cfg, how := *x, h.cfg, h.how(x)
		ctx, stop := context.WithCancel(h.ctx)
		h.doing, h.say, h.halt = x.ID, "Reading", stop
		h.news()
		h.mu.Unlock()
		h.make(ctx, in, cfg, how)
		stop()
		h.mu.Lock()
		h.doing, h.say, h.halt = "", "", nil
		h.news()
		h.mu.Unlock()
		if h.ctx.Err() != nil {
			return
		}
	}
}

func (h *folderHub) saying(s string) {
	h.mu.Lock()
	defer h.mu.Unlock()
	if h.say != s {
		h.say = s
		h.news()
	}
}

func (h *folderHub) make(ctx context.Context, in folderItem, cfg folderConfig, how string) {
	p := filepath.Join(cfg.Dir, filepath.FromSlash(in.Rel))
	var r *prep.Result
	var err error
	noAI := false
	state := "ready"
	func() {
		defer func() { // a file that brings the reader down brings nothing else down
			if e := recover(); e != nil {
				log.Printf("folder: %v", e)
				err = errors.New("this file can’t be read")
			}
		}()
		switch {
		case in.Size > folderBiggest:
			err = errors.New("it is larger than 2 GB")
		case in.Size == 0:
			err = errors.New("there is nothing in this file")
		case in.Raw || in.Anyway || in.Kind == "music" || in.Kind == "pictures" && cfg.PicsRaw:
			r = &prep.Result{Ext: bookread.FileExt(in.Rel)}
		case in.Kind == "books" || in.Kind == "documents":
			ask := h.ai
			if cfg.Clean && cfg.AI && (h.aiOK == nil || h.aiOK() != nil) {
				ask = nil
			}
			asked := prep.Ask(nil)
			if ask != nil {
				asked = func(ctx context.Context, system, text string, schema json.RawMessage, max int) (string, error) {
					s, err := ask(ctx, system, text, schema, max)
					if err != nil {
						noAI = true
					}
					return s, err
				}
			}
			r, err = prep.Book(ctx, p, preparedDir(), prep.Rules{Clean: cfg.Clean, AI: cfg.AI}, asked, h.saying)
			if ask == nil && r != nil && r.Unsure > 0 && cfg.Clean && cfg.AI {
				noAI = true
			}
		case in.Kind == "pictures":
			h.saying("Making it ready for E-Ink")
			r, err = prep.Picture(p, preparedDir(), cfg.Pics)
		case in.Kind == "calendars":
			b := make([]byte, 512)
			if f, e := os.Open(p); e == nil {
				n, _ := f.Read(b)
				f.Close()
				if !strings.Contains(strings.ToUpper(string(b[:n])), "BEGIN:VCALENDAR") {
					err = errors.New("this is no calendar file")
				}
			} else {
				err = e
			}
			r = &prep.Result{Ext: ".ics"}
		default:
			state = "unknown"
			err = fmt.Errorf("KindleOS opens no %s files", strings.ToUpper(strings.TrimPrefix(orWord(bookread.FileExt(in.Rel), "such"), ".")))
		}
	}()
	if errors.Is(err, context.Canceled) || ctx.Err() != nil {
		if r != nil && r.Path != "" {
			_ = os.Remove(r.Path)
		}
		return
	}
	if errors.Is(err, prep.ErrLocked) {
		state = "locked"
	} else if err != nil && state != "unknown" {
		state = "trouble"
	}
	out, size, sum := "", in.Size, in.Sum
	if err == nil && r.Path != "" {
		if sum, err = fileSum(r.Path); err == nil {
			if st, e := os.Stat(r.Path); e == nil {
				size = st.Size()
			}
			out = in.ID + "-" + sum[:10] + r.Ext
			to := filepath.Join(preparedDir(), out)
			_ = os.Remove(to)
			err = os.Rename(r.Path, to)
		}
		if err != nil {
			state = "trouble"
		}
	}
	h.mu.Lock()
	defer h.mu.Unlock()
	x := h.st.Items[in.ID]
	if x == nil || x.Sum != in.Sum { // it has become another file meanwhile
		if out != "" {
			_ = os.Remove(filepath.Join(preparedDir(), out))
		}
		return
	}
	if x.File != "" && x.File != out {
		_ = os.Remove(filepath.Join(preparedDir(), x.File))
	}
	x.How, x.State, x.Why, x.File, x.NoAI = how, state, "", out, noAI
	x.Change, x.Title, x.Author, x.Asked = nil, "", "", 0
	if err != nil {
		x.Why = err.Error()
		if state == "locked" {
			x.Why = "It carries the shop’s lock, which only the shop’s own reader opens"
		}
		h.note("%s stays here: %s", path.Base(x.Rel), lowerFirst(x.Why))
		h.dirty = true
		return
	}
	x.OSize, x.OSum, x.Ext = size, sum, r.Ext
	x.Title, x.Author, x.Change, x.Asked = r.Title, r.Author, r.Changes, r.Asked
	if len(r.Changes) > 0 {
		h.note("%s: %s", path.Base(x.Rel), lowerFirst(r.Changes[0].What)+andMore(len(r.Changes)-1))
	}
}

func orWord(s, or string) string {
	if s == "" {
		return or
	}
	return s
}

func andMore(n int) string {
	switch {
	case n <= 0:
		return ""
	case n == 1:
		return ", and one thing more"
	}
	return fmt.Sprintf(", and %d things more", n)
}

func lowerFirst(s string) string {
	if len(s) > 1 && s[0] >= 'A' && s[0] <= 'Z' && (s[1] < 'A' || s[1] > 'Z') {
		return strings.ToLower(s[:1]) + s[1:]
	}
	return s
}

// ---------------------------------------------------------------- where it goes

var badOnKindle = strings.NewReplacer("\\", "_", ":", "_", "*", "_", "?", "_", "\"", "'", "<", "(", ">", ")", "|", "_")

// kindleName is a name the Kindle's storage can hold.
func kindleName(s string, most int) string {
	s = badOnKindle.Replace(norm.NFC.String(s))
	s = strings.Map(func(r rune) rune {
		if r < 32 || r == 127 {
			return '_'
		}
		return r
	}, s)
	ext := path.Ext(s)
	if len(ext) > 10 {
		ext = ""
	}
	base := strings.TrimSuffix(s, ext)
	for len(base) > most-len(ext) {
		r := []rune(base)
		base = string(r[:len(r)-1])
	}
	base = strings.TrimRight(strings.TrimSpace(base), ".")
	if strings.HasPrefix(base, ".") || base == "" {
		base = "_" + strings.TrimLeft(base, ".")
	}
	switch strings.ToUpper(base) {
	case "CON", "PRN", "AUX", "NUL", "COM1", "COM2", "COM3", "COM4", "LPT1", "LPT2", "LPT3":
		base += "_"
	}
	return strings.TrimRight(base+ext, " .")
}

// wants: where a file is to lie on the Kindle, without the number that keeps two apart.
func (h *folderHub) wants(x *folderItem) string {
	place := h.cfg.place(x.Kind)
	if place == "-" {
		if !x.Anyway {
			return ""
		}
		place = userPlace + "Documents"
	}
	dir, name := path.Split(x.Rel)
	parts := strings.Split(strings.Trim(dir, "/"), "/")
	if len(parts) > 0 && parts[0] != "" {
		for _, k := range folderKinds {
			if k.Dir != "" && strings.EqualFold(k.Dir, parts[0]) {
				parts = parts[1:]
				break
			}
		}
	}
	ext := bookread.FileExt(name)
	if x.Ext != "" && x.Ext != ext {
		name = name[:len(name)-len(ext)] + x.Ext
	}
	out := place
	for _, p := range parts {
		if p != "" && len(out) < 220 {
			out += "/" + strings.TrimSuffix(kindleName(p, 60), ".sdr")
		}
	}
	return out + "/" + kindleName(name, 150)
}

// targets: every file's place. Two that would have the same get a number, the later one.
func (h *folderHub) targets() map[string]string {
	out, used := map[string]string{}, map[string]bool{}
	for _, x := range h.sorted() {
		if x.Gone != 0 || x.Twin != "" || x.State != "ready" {
			continue
		}
		p := h.wants(x)
		if p == "" {
			continue
		}
		ext := bookread.FileExt(p)
		q := p
		for n := 2; used[strings.ToLower(q)]; n++ {
			q = fmt.Sprintf("%s (%d)%s", p[:len(p)-len(ext)], n, ext)
		}
		used[strings.ToLower(q)] = true
		out[x.ID] = q
	}
	return out
}

// ---------------------------------------------------------------- the command

func cmdFolder(arg string, out io.Writer) error {
	c := loadFolderConfig()
	switch arg {
	case "":
		if c.Dir == "" {
			fmt.Fprintf(out, "no folder yet: kosbridge folder %s\n", quoteArg(suggestedFolder()))
			return nil
		}
		on := ""
		if !c.On {
			on = " (switched off)"
		}
		fmt.Fprintf(out, "the folder for the Kindle is %s%s\n", c.Dir, on)
		return nil
	case "--off":
		return folderTell(map[string]any{"do": "off"}, func(h *folderHub) error { h.cfg.On = false; return h.saveConfig() })
	}
	dir, err := filepath.Abs(expandHome(arg))
	if err != nil {
		return err
	}
	if err := folderTell(map[string]any{"do": "choose", "value": dir}, func(h *folderHub) error { return h.choose(dir) }); err != nil {
		return err
	}
	fmt.Fprintf(out, "the folder for the Kindle is %s\n", dir)
	return nil
}

func quoteArg(s string) string {
	if strings.Contains(s, " ") || runtime.GOOS == "windows" {
		return `"` + s + `"`
	}
	return s
}
