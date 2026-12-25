package main

// Markdown folder sync: the Kindle's notes and tasks kept in step with a
// folder of Markdown files on the computer (an Obsidian vault, say), through
// kosbridge (`kosbridge sync <folder>`; the bridge only lists, writes and puts
// aside files, the merging is done here).
//
// Notes: one .md file a note, its body as the file's text, the file's name
// (without .md) as a new note's title. The last synced text of each pair is
// remembered (kv mdsync/state), so each side's changes are told apart:
//   - changed on one side: the other follows
//   - changed on both: the Kindle's note stays, and the computer's text
//     becomes a note of its own, "<title> (from the computer)", which syncs
//     back as a file: nothing is lost
//   - deleted on one side and unchanged on the other: deleted there too (on
//     the Kindle into Recently deleted; on the computer into .kindleos-trash)
//   - deleted on one side, changed on the other: the change wins and comes back
//   - new on either side: made on the other
// Before a note's text is replaced, the note as it was goes into its history
// (kv notes/hist-<id>), like an edit on the Kindle.
//
// Tasks: one file, "KindleOS Tasks.md": "- [ ] text 📅 YYYY-MM-DD" lines (the
// Obsidian Tasks way). A changed file ticks, unticks, dates, adds and removes
// tasks (matched by their text); the Kindle's tasks then write the file again
// (the open ones, and the ones done in the last 7 days).
//
// It runs with the setting mdsync.on: every 5 minutes, 15 seconds after the
// notes or tasks change, and on POST /api/mdsync/now.
//
//   GET  /api/mdsync       {on, at, error, folder, notes, tasks, paired}
//   POST /api/mdsync/now   syncs now; {notes, tasks, made, changed, deleted, conflicts}

import (
	"encoding/json"
	"errors"
	"fmt"
	"hash/fnv"
	"net/http"
	"regexp"
	"sort"
	"strings"
	"sync"
	"time"
)

const (
	mdTasksFile = "KindleOS Tasks.md"
	mdEvery     = 5 * time.Minute
	mdAfter     = 15 * time.Second
	mdDoneDays  = 7
)

type mdPair struct {
	Path string `json:"path"`
	Hash string `json:"hash"`
}

type mdState struct {
	Notes map[string]mdPair `json:"notes"` // note id → its file and the last synced text's hash
	Tasks struct {
		Hash string   `json:"hash"` // the file as last written
		IDs  []string `json:"ids"`  // the tasks in it
	} `json:"tasks"`
	At     int64  `json:"at"`
	Error  string `json:"error"`
	Folder string `json:"folder"`
	Report string `json:"report"`
}

type mdReport struct {
	Notes     int `json:"notes"`
	Tasks     int `json:"tasks"`
	Made      int `json:"made"`
	Changed   int `json:"changed"`
	Deleted   int `json:"deleted"`
	Conflicts int `json:"conflicts"`
}

type mdSync struct {
	k     *Kernel
	mu    sync.Mutex // one sync at a time
	tmu   sync.Mutex
	timer *time.Timer
}

func mdHash(s string) string {
	h := fnv.New64a()
	h.Write([]byte(strings.ReplaceAll(s, "\r\n", "\n")))
	return fmt.Sprintf("%016x", h.Sum64())
}

var mdBadName = regexp.MustCompile(`[\\/:*?"<>|#^\[\]]+`)

// mdFileName: a note's title as a file name, unique among taken.
func mdFileName(title string, taken map[string]bool) string {
	base := strings.TrimSpace(mdBadName.ReplaceAllString(title, " "))
	base = strings.Trim(strings.Join(strings.Fields(base), " "), ". ")
	if base == "" {
		base = "Untitled"
	}
	if r := []rune(base); len(r) > 80 {
		base = strings.TrimSpace(string(r[:80]))
	}
	name := base + ".md"
	for i := 2; taken[strings.ToLower(name)] || strings.EqualFold(name, mdTasksFile); i++ {
		name = fmt.Sprintf("%s %d.md", base, i)
	}
	taken[strings.ToLower(name)] = true
	return name
}

func mdTitleOf(path string) string {
	p := path
	if i := strings.LastIndex(p, "/"); i >= 0 {
		p = p[i+1:]
	}
	return strings.TrimSuffix(strings.TrimSuffix(p, ".md"), ".MD")
}

// ---------------------------------------------------------------- tasks file

var mdTaskLine = regexp.MustCompile(`^\s*[-*]\s+\[( |x|X)\]\s+(.*?)\s*$`)
var mdDue = regexp.MustCompile(`\s*📅\s*(\d{4}-\d{2}-\d{2})\s*`)

type mdTask struct {
	Text string
	Done bool
	Due  string
}

func mdParseTasks(text string) []mdTask {
	var out []mdTask
	for _, line := range strings.Split(strings.ReplaceAll(text, "\r\n", "\n"), "\n") {
		m := mdTaskLine.FindStringSubmatch(line)
		if m == nil {
			continue
		}
		t := mdTask{Text: m[2], Done: m[1] != " "}
		if d := mdDue.FindStringSubmatch(t.Text); d != nil {
			t.Due = d[1]
			t.Text = strings.TrimSpace(mdDue.ReplaceAllString(t.Text, " "))
		}
		if t.Text != "" {
			out = append(out, t)
		}
	}
	return out
}

func str2(m map[string]any, k string) string { s, _ := m[k].(string); return s }

// mdTasksText: the file the Kindle's tasks make, and the ids in it.
func mdTasksText(items []map[string]any, now time.Time) (string, []string) {
	var b strings.Builder
	b.WriteString("# Tasks\n\nFrom KindleOS. Tick, add, date (📅 YYYY-MM-DD) or remove tasks here, and the Kindle follows.\n\n")
	since := now.AddDate(0, 0, -mdDoneDays).Format("2006-01-02")
	ids := []string{}
	write := func(done bool) {
		for _, it := range items {
			d, _ := it["done"].(bool)
			if d != done {
				continue
			}
			if done && str2(it, "doneAt") != "" && str2(it, "doneAt") < since {
				continue
			}
			text := strings.TrimSpace(strings.ReplaceAll(str2(it, "text"), "\n", " "))
			if text == "" {
				continue
			}
			box := " "
			if done {
				box = "x"
			}
			b.WriteString("- [" + box + "] " + text)
			if due := str2(it, "due"); due != "" {
				b.WriteString(" 📅 " + due)
			}
			b.WriteString("\n")
			ids = append(ids, str2(it, "id"))
		}
	}
	write(false)
	write(true)
	return b.String(), ids
}

// ---------------------------------------------------------------- the bridge

type mdFile struct {
	Path, Text string
}

func (s *mdSync) bridge(method, path string, in, out any) error {
	var body *strings.Reader
	if in != nil {
		b, _ := json.Marshal(in)
		body = strings.NewReader(string(b))
	} else {
		body = strings.NewReader("")
	}
	return s.k.DevApp.bridge(method, path, body, out)
}

// ---------------------------------------------------------------- sync

func (s *mdSync) state() *mdState {
	st := &mdState{}
	_ = s.k.KV.GetInto("mdsync", "state", st)
	if st.Notes == nil {
		st.Notes = map[string]mdPair{}
	}
	return st
}

func (s *mdSync) putKV(app, key string, v any) error {
	raw, err := json.Marshal(v)
	if err != nil {
		return err
	}
	if err := s.k.KV.Put(app, key, raw); err != nil {
		return err
	}
	s.k.Events.Publish("kv", map[string]any{"app": app, "key": key, "by": "kernel"})
	return nil
}

// toBin puts items into Recently deleted, as the apps do.
func (s *mdSync) toBin(app string, items []map[string]any, title func(map[string]any) string) {
	if len(items) == 0 {
		return
	}
	var bin []any
	_ = s.k.KV.GetInto("bin", "items", &bin)
	now := time.Now().UnixMilli()
	add := []any{}
	for _, it := range items {
		add = append(add, map[string]any{"id": newToken()[:12], "app": app, "item": it, "title": title(it), "at": now, "extra": nil})
	}
	_ = s.putKV("bin", "items", append(add, bin...))
}

// snapshot keeps a note as it was in its history (as the Notes app does).
func (s *mdSync) snapshot(n map[string]any) {
	id := str2(n, "id")
	var l []map[string]any
	_ = s.k.KV.GetInto("notes", "hist-"+id, &l)
	if len(l) > 0 {
		last := l[len(l)-1]
		if str2(last, "title") == str2(n, "title") && str2(last, "body") == str2(n, "body") {
			return
		}
	}
	at, _ := n["updated"].(float64)
	if at == 0 {
		at = float64(time.Now().UnixMilli())
	}
	l = append(l, map[string]any{"at": at, "title": str2(n, "title"), "body": str2(n, "body")})
	if len(l) > 20 {
		l = l[len(l)-20:]
	}
	_ = s.putKV("notes", "hist-"+id, l)
}

// Sync runs one sync.
func (s *mdSync) Sync() (mdReport, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	rep := mdReport{}
	st := s.state()
	var remote struct {
		Folder string
		Files  []mdFile
	}
	err := s.bridge("GET", "/sync/files", nil, &remote)
	if err != nil {
		st.Error, st.At = err.Error(), time.Now().UnixMilli()
		_ = s.putKV("mdsync", "state", st)
		return rep, err
	}
	files := map[string]string{} // path → text
	lower := map[string]string{} // lower-case path → path
	for _, f := range remote.Files {
		files[f.Path] = f.Text
		lower[strings.ToLower(f.Path)] = f.Path
	}
	now := time.Now()
	nowMs := float64(now.UnixMilli())

	// ------------------------------------------------------------ notes
	var notes []map[string]any
	_ = s.k.KV.GetInto("notes", "items", &notes)
	byID := map[string]map[string]any{}
	for _, n := range notes {
		byID[str2(n, "id")] = n
	}
	notesChanged := false
	var gone []map[string]any
	paired := map[string]bool{} // paths that belong to a note
	var errs []string
	put := func(path, text string) bool {
		if err := s.bridge("POST", "/sync/put", map[string]string{"path": path, "text": text}, nil); err != nil {
			errs = append(errs, path+": "+err.Error())
			return false
		}
		files[path] = text
		lower[strings.ToLower(path)] = path
		return true
	}
	newNote := func(title, body string) map[string]any {
		n := map[string]any{"id": newToken()[:12], "title": title, "body": body, "pinned": false, "tags": []any{}, "created": nowMs, "updated": nowMs}
		notes = append(notes, n)
		byID[str2(n, "id")] = n
		notesChanged = true
		return n
	}

	ids := make([]string, 0, len(st.Notes))
	for id := range st.Notes {
		ids = append(ids, id)
	}
	sort.Strings(ids)
	for _, id := range ids {
		pair := st.Notes[id]
		n := byID[id]
		text, there := files[pair.Path]
		switch {
		case n == nil && !there: // gone on both sides
			delete(st.Notes, id)
		case n == nil: // deleted on the Kindle
			if mdHash(text) == pair.Hash {
				if err := s.bridge("POST", "/sync/delete", map[string]string{"path": pair.Path}, nil); err != nil {
					errs = append(errs, pair.Path+": "+err.Error())
					continue
				}
				delete(files, pair.Path)
				delete(st.Notes, id)
				rep.Deleted++
			} else { // changed on the computer: it comes back
				back := newNote(mdTitleOf(pair.Path), text)
				delete(st.Notes, id)
				st.Notes[str2(back, "id")] = mdPair{Path: pair.Path, Hash: mdHash(text)}
				paired[pair.Path] = true
				rep.Made++
			}
		case !there: // deleted on the computer
			if mdHash(str2(n, "body")) == pair.Hash {
				gone = append(gone, n)
				delete(byID, id)
				delete(st.Notes, id)
				rep.Deleted++
			} else { // changed on the Kindle: the file comes back
				if put(pair.Path, str2(n, "body")) {
					st.Notes[id] = mdPair{Path: pair.Path, Hash: mdHash(str2(n, "body"))}
					paired[pair.Path] = true
					rep.Made++
				}
			}
		default:
			paired[pair.Path] = true
			body := str2(n, "body")
			kin, cin := mdHash(body) != pair.Hash, mdHash(text) != pair.Hash
			switch {
			case kin && cin && mdHash(body) != mdHash(text): // both: a copy for the computer's
				newNote(str2(n, "title")+" (from the computer)", text)
				if put(pair.Path, body) {
					st.Notes[id] = mdPair{Path: pair.Path, Hash: mdHash(body)}
				}
				rep.Conflicts++
			case kin:
				if put(pair.Path, body) {
					st.Notes[id] = mdPair{Path: pair.Path, Hash: mdHash(body)}
					rep.Changed++
				}
			case cin:
				s.snapshot(n)
				n["body"] = text
				n["updated"] = nowMs
				notesChanged = true
				st.Notes[id] = mdPair{Path: pair.Path, Hash: mdHash(text)}
				rep.Changed++
			}
		}
	}
	if len(gone) > 0 {
		keep := notes[:0]
		for _, n := range notes {
			if byID[str2(n, "id")] != nil {
				keep = append(keep, n)
			}
		}
		notes = keep
		notesChanged = true
		s.toBin("notes", gone, func(n map[string]any) string { return str2(n, "title") })
	}
	// new files: new notes
	paths := make([]string, 0, len(files))
	for p := range files {
		paths = append(paths, p)
	}
	sort.Strings(paths)
	for _, p := range paths {
		if paired[p] || strings.EqualFold(p, mdTasksFile) {
			continue
		}
		n := newNote(mdTitleOf(p), files[p])
		st.Notes[str2(n, "id")] = mdPair{Path: p, Hash: mdHash(files[p])}
		paired[p] = true
		rep.Made++
	}
	// new notes: new files
	taken := map[string]bool{}
	for p := range files {
		taken[strings.ToLower(p)] = true
	}
	for _, n := range notes {
		id := str2(n, "id")
		if _, ok := st.Notes[id]; ok {
			continue
		}
		p := mdFileName(str2(n, "title"), taken)
		if put(p, str2(n, "body")) {
			st.Notes[id] = mdPair{Path: p, Hash: mdHash(str2(n, "body"))}
			rep.Made++
		}
	}
	if notesChanged {
		if err := s.putKV("notes", "items", notes); err != nil {
			errs = append(errs, "notes: "+err.Error())
		}
	}
	rep.Notes = len(st.Notes)

	// ------------------------------------------------------------ tasks
	var items []map[string]any
	_ = s.k.KV.GetInto("todo", "items", &items)
	tasksChanged := false
	if text, ok := files[lower[strings.ToLower(mdTasksFile)]]; ok && mdHash(text) != st.Tasks.Hash {
		today := now.Format("2006-01-02")
		parsed := mdParseTasks(text)
		inFile := map[string]bool{}
		byText := map[string]map[string]any{}
		for _, it := range items {
			k := strings.TrimSpace(str2(it, "text"))
			if _, dup := byText[k]; !dup {
				byText[k] = it
			}
		}
		for _, t := range parsed {
			it := byText[t.Text]
			if it == nil {
				it = map[string]any{"id": newToken()[:12], "text": t.Text, "done": false, "due": "", "priority": 0, "created": nowMs}
				items = append(items, it)
				byText[t.Text] = it
				tasksChanged = true
				rep.Made++
			}
			inFile[str2(it, "id")] = true
			if d, _ := it["done"].(bool); d != t.Done {
				it["done"] = t.Done
				if t.Done {
					it["doneAt"] = today
				} else {
					delete(it, "doneAt")
				}
				tasksChanged = true
				rep.Changed++
			}
			if t.Due != "" && str2(it, "due") != t.Due {
				it["due"] = t.Due
				tasksChanged = true
			}
		}
		// in the file last time, gone from it now: removed on the computer
		var removed []map[string]any
		was := map[string]bool{}
		for _, id := range st.Tasks.IDs {
			was[id] = true
		}
		keep := items[:0]
		for _, it := range items {
			if was[str2(it, "id")] && !inFile[str2(it, "id")] {
				removed = append(removed, it)
				continue
			}
			keep = append(keep, it)
		}
		items = keep
		if len(removed) > 0 {
			tasksChanged = true
			rep.Deleted += len(removed)
			s.toBin("todo", removed, func(t map[string]any) string { return str2(t, "text") })
		}
	}
	if tasksChanged {
		if err := s.putKV("todo", "items", items); err != nil {
			errs = append(errs, "tasks: "+err.Error())
		}
	}
	text, tids := mdTasksText(items, now)
	if cur, ok := files[lower[strings.ToLower(mdTasksFile)]]; !ok || cur != text {
		path := mdTasksFile
		if p, ok := lower[strings.ToLower(mdTasksFile)]; ok {
			path = p
		}
		_ = put(path, text)
	}
	st.Tasks.Hash, st.Tasks.IDs = mdHash(text), tids
	rep.Tasks = len(tids)

	st.At, st.Folder = time.Now().UnixMilli(), remote.Folder
	st.Error = strings.Join(errs, "; ")
	b, _ := json.Marshal(rep)
	st.Report = string(b)
	_ = s.putKV("mdsync", "state", st)
	if len(errs) > 0 {
		return rep, errors.New(st.Error)
	}
	return rep, nil
}

// Soon syncs a little after a change (notes or tasks written).
func (s *mdSync) Soon() {
	if !s.k.Settings.Bool("mdsync.on", false) {
		return
	}
	s.tmu.Lock()
	defer s.tmu.Unlock()
	if s.timer != nil {
		s.timer.Stop()
	}
	s.timer = time.AfterFunc(mdAfter, func() { _, _ = s.Sync() })
}

func (s *mdSync) Run() {
	for {
		time.Sleep(mdEvery)
		if s.k.Settings.Bool("mdsync.on", false) {
			_, _ = s.Sync()
		}
	}
}

func (k *Kernel) mdsyncRoutes(mux *routeMux) {
	s := k.MdSync
	mux.HandleFunc("/api/mdsync", func(w http.ResponseWriter, r *http.Request) {
		st := s.state()
		tok, _ := k.Secrets.Get(bridgeSecret).(string)
		var rep mdReport
		_ = json.Unmarshal([]byte(st.Report), &rep)
		writeJSON(w, map[string]any{"on": k.Settings.Bool("mdsync.on", false), "at": st.At, "error": st.Error, "folder": st.Folder,
			"notes": len(st.Notes), "tasks": len(st.Tasks.IDs), "last": rep, "paired": tok != "" && k.bridgeURL() != ""})
	})
	mux.HandleFunc("/api/mdsync/now", func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodPost {
			writeErr(w, 405, errors.New("POST only"))
			return
		}
		rep, err := s.Sync()
		if err != nil {
			writeErr(w, 502, err)
			return
		}
		writeJSON(w, rep)
	})
}
