package main

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"sort"
	"strings"
	"sync"
	"testing"
)

// a folder of Markdown files behind a stand-in kosbridge
type fakeVault struct {
	mu      sync.Mutex
	files   map[string]string
	trashed []string
	put     func(path string) // called when a file comes: what somebody does on the Kindle meanwhile
}

func (v *fakeVault) handler() http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		v.mu.Lock()
		defer v.mu.Unlock()
		if r.Header.Get("X-Bridge-Token") != "btok" {
			w.WriteHeader(401)
			return
		}
		var in struct{ Path, Text, Head string }
		if r.Method == "POST" {
			_ = json.NewDecoder(r.Body).Decode(&in)
		}
		switch r.URL.Path {
		case "/sync/files":
			out := []map[string]any{}
			for p, t := range v.files {
				out = append(out, map[string]any{"path": p, "text": t, "mtime": 1})
			}
			_ = json.NewEncoder(w).Encode(map[string]any{"folder": "Vault", "files": out})
		case "/sync/put":
			v.files[in.Path] = in.Text
			if v.put != nil {
				v.put(in.Path)
			}
			_, _ = w.Write([]byte(`{"ok":true}`))
		case "/sync/append":
			made := false
			if old, ok := v.files[in.Path]; ok {
				v.files[in.Path] = strings.TrimRight(old, "\n") + "\n\n" + in.Text + "\n"
			} else {
				made = true
				v.files[in.Path] = in.Head + "\n\n" + in.Text + "\n"
			}
			_ = json.NewEncoder(w).Encode(map[string]any{"ok": true, "made": made})
		case "/sync/delete":
			delete(v.files, in.Path)
			v.trashed = append(v.trashed, in.Path)
			_, _ = w.Write([]byte(`{"ok":true}`))
		default:
			w.WriteHeader(404)
		}
	})
}

func TestMarkdownSync(t *testing.T) {
	k := newTestKernel(t)
	h := k.Routes()
	v := &fakeVault{files: map[string]string{
		"Groceries.md":       "- milk",
		"Projects/Kindle.md": "# Kindle\nideas",
		mdTasksFile:          "- [ ] Water the plants 📅 2026-12-20\n- [x] Call mum\n",
	}}
	br := httptest.NewServer(v.handler())
	defer br.Close()

	notes := func() map[string]map[string]any {
		var l []map[string]any
		_ = k.KV.GetInto("notes", "items", &l)
		out := map[string]map[string]any{}
		for _, n := range l {
			out[str2(n, "title")] = n
		}
		return out
	}
	tasks := func() map[string]map[string]any {
		var l []map[string]any
		_ = k.KV.GetInto("todo", "items", &l)
		out := map[string]map[string]any{}
		for _, n := range l {
			out[str2(n, "text")] = n
		}
		return out
	}
	putNotes := func(m map[string]map[string]any) {
		l := []map[string]any{}
		keys := []string{}
		for k := range m {
			keys = append(keys, k)
		}
		sort.Strings(keys)
		for _, key := range keys {
			l = append(l, m[key])
		}
		raw, _ := json.Marshal(l)
		_ = k.KV.Put("notes", "items", raw)
	}
	sync := func(what string) mdReport {
		t.Helper()
		rep, err := k.MdSync.Sync()
		if err != nil {
			t.Fatalf("%s: %v", what, err)
		}
		return rep
	}

	if _, err := k.MdSync.Sync(); err == nil || !strings.Contains(err.Error(), "Settings › Your computer") {
		t.Fatalf("not paired: %v", err)
	}
	_ = k.Settings.Merge(map[string]any{"claude": map[string]any{"bridge": br.URL}})
	_ = k.Secrets.Set(bridgeSecret, "btok")
	raw, _ := json.Marshal([]map[string]any{{"id": "n1", "title": "From the Kindle", "body": "written here", "tags": []any{}, "created": 1, "updated": 1}})
	_ = k.KV.Put("notes", "items", raw)
	raw, _ = json.Marshal([]map[string]any{{"id": "t1", "text": "Kindle task", "done": false, "due": "", "priority": 0, "created": 1}})
	_ = k.KV.Put("todo", "items", raw)

	// 1: both sides meet
	rep := sync("first")
	n := notes()
	if len(n) != 3 || str2(n["Groceries"], "body") != "- milk" || str2(n["Kindle"], "body") != "# Kindle\nideas" {
		t.Fatalf("notes from the folder: %v", n)
	}
	if v.files["From the Kindle.md"] != "written here" {
		t.Fatalf("a file from the note: %v", v.files)
	}
	tk := tasks()
	if len(tk) != 3 || tk["Water the plants"]["due"] != "2026-12-20" || tk["Call mum"]["done"] != true || tk["Kindle task"] == nil {
		t.Fatalf("tasks: %v", tk)
	}
	if !strings.Contains(v.files[mdTasksFile], "- [ ] Kindle task\n") || !strings.Contains(v.files[mdTasksFile], "- [ ] Water the plants 📅 2026-12-20") ||
		!strings.Contains(v.files[mdTasksFile], "- [x] Call mum") {
		t.Fatalf("the tasks file: %q", v.files[mdTasksFile])
	}
	if rep.Notes != 3 || rep.Tasks != 3 {
		t.Errorf("report: %+v", rep)
	}
	if rep := sync("again"); rep.Made+rep.Changed+rep.Deleted+rep.Conflicts != 0 {
		t.Fatalf("a second sync changed something: %+v", rep)
	}

	// 2: changed on one side each
	v.mu.Lock()
	v.files["Groceries.md"] = "- milk\n- eggs"
	v.mu.Unlock()
	n = notes()
	n["From the Kindle"]["body"] = "written here, then more"
	putNotes(n)
	rep = sync("one side each")
	if str2(notes()["Groceries"], "body") != "- milk\n- eggs" || v.files["From the Kindle.md"] != "written here, then more" || rep.Changed != 2 {
		t.Fatalf("follow: %+v %v", rep, v.files)
	}
	var hist []map[string]any
	_ = k.KV.GetInto("notes", "hist-"+str2(notes()["Groceries"], "id"), &hist)
	if len(hist) != 1 || str2(hist[0], "body") != "- milk" {
		t.Errorf("the note's history: %v", hist)
	}

	// 3: changed on both: a copy, nothing lost
	v.mu.Lock()
	v.files["Groceries.md"] = "computer list"
	v.mu.Unlock()
	n = notes()
	n["Groceries"]["body"] = "kindle list"
	putNotes(n)
	rep = sync("both")
	n = notes()
	if rep.Conflicts != 1 || str2(n["Groceries"], "body") != "kindle list" || str2(n["Groceries (from the computer)"], "body") != "computer list" || v.files["Groceries.md"] != "kindle list" {
		t.Fatalf("conflict: %+v %v %v", rep, n, v.files)
	}
	sync("the copy goes over")
	if v.files["Groceries (from the computer).md"] != "computer list" {
		t.Fatalf("the copy's file: %v", v.files)
	}

	// 4: deleted on one side each
	v.mu.Lock()
	delete(v.files, "Projects/Kindle.md")
	v.mu.Unlock()
	n = notes()
	delete(n, "From the Kindle")
	putNotes(n)
	rep = sync("deleted")
	n = notes()
	if n["Kindle"] != nil || rep.Deleted != 2 {
		t.Fatalf("deleted on the computer: %+v %v", rep, n)
	}
	if _, ok := v.files["From the Kindle.md"]; ok || len(v.trashed) != 1 {
		t.Fatalf("deleted on the Kindle: %v %v", v.files, v.trashed)
	}
	var bin []map[string]any
	_ = k.KV.GetInto("bin", "items", &bin)
	if len(bin) != 1 || bin[0]["app"] != "notes" || bin[0]["title"] != "Kindle" {
		t.Fatalf("Recently deleted: %v", bin)
	}

	// 5: the tasks file: tick, untick, add, remove
	v.mu.Lock()
	f := v.files[mdTasksFile]
	f = strings.Replace(f, "- [ ] Kindle task", "- [x] Kindle task", 1)
	f = strings.Replace(f, "- [x] Call mum\n", "", 1)
	f += "- [ ] Buy stamps 📅 2026-12-24\n"
	v.files[mdTasksFile] = f
	v.mu.Unlock()
	sync("tasks")
	tk = tasks()
	if tk["Kindle task"]["done"] != true || str2(tk["Kindle task"], "doneAt") == "" || tk["Call mum"] != nil || tk["Buy stamps"]["due"] != "2026-12-24" {
		t.Fatalf("tasks from the file: %v", tk)
	}
	_ = k.KV.GetInto("bin", "items", &bin)
	if bin[0]["app"] != "todo" || bin[0]["title"] != "Call mum" {
		t.Errorf("a removed task in Recently deleted: %v", bin[0])
	}
	if !strings.Contains(v.files[mdTasksFile], "- [x] Kindle task") || strings.Contains(v.files[mdTasksFile], "Call mum") {
		t.Errorf("the file written again: %q", v.files[mdTasksFile])
	}

	// the routes; the Kids profile can't sync
	c, st := kidsCall(t, h, k.Token, "GET", "/api/mdsync", "")
	if c != 200 || st["folder"] != "Vault" || st["paired"] != true || st["error"] != "" {
		t.Fatalf("status: %d %v", c, st)
	}
	if c, out := kidsCall(t, h, k.Token, "POST", "/api/mdsync/now", "{}"); c != 200 || out["notes"] == nil {
		t.Fatalf("now: %d %v", c, out)
	}
	_ = k.Settings.Merge(map[string]any{"kids": map[string]any{"on": true}})
	if c, _ := kidsCall(t, h, k.Token, "POST", "/api/mdsync/now", "{}"); c != 403 {
		t.Errorf("kids: %d", c)
	}
}

// What is typed on the Kindle while the folder is brought in step (that is as long as the computer takes)
// stays; and notes that can't be read just now are not deleted ones.
func TestMarkdownSyncWhileSomebodyWrites(t *testing.T) {
	k := newTestKernel(t)
	k.Routes()
	v := &fakeVault{files: map[string]string{}}
	br := httptest.NewServer(v.handler())
	defer br.Close()
	_ = k.Settings.Merge(map[string]any{"claude": map[string]any{"bridge": br.URL}})
	_ = k.Secrets.Set(bridgeSecret, "btok")
	list := func(app string) []map[string]any {
		var l []map[string]any
		if err := k.KV.GetInto(app, "items", &l); err != nil {
			t.Fatal(err)
		}
		return l
	}
	put := func(app string, l []map[string]any) {
		b, _ := json.Marshal(l)
		if err := k.KV.Put(app, "items", b); err != nil {
			t.Fatal(err)
		}
	}
	body := func(app, id, field string) string {
		for _, n := range list(app) {
			if str2(n, "id") == id {
				return str2(n, field)
			}
		}
		return "(gone)"
	}
	file := func(p string) string {
		v.mu.Lock()
		defer v.mu.Unlock()
		if s, ok := v.files[p]; ok {
			return s
		}
		return "(no file)"
	}
	sync := func() {
		t.Helper()
		if _, err := k.MdSync.Sync(); err != nil {
			t.Fatal(err)
		}
	}
	put("notes", []map[string]any{{"id": "a", "title": "A", "body": "a one"}, {"id": "b", "title": "B", "body": "b one"}, {"id": "c", "title": "C", "body": "c one"}})
	put("todo", []map[string]any{{"id": "t1", "text": "Milk", "done": false}, {"id": "t2", "text": "Bread", "done": false}})
	sync()
	if file("A.md") != "a one" || file("C.md") != "c one" {
		t.Fatalf("the first time: %v", v.files)
	}
	// changed on the computer: A, C and a task; on the Kindle: B. And while B goes to the computer somebody
	// writes a new note, goes on with C and adds a task
	v.mu.Lock()
	v.files["A.md"], v.files["C.md"] = "a two, from the computer", "c two, from the computer"
	v.files[mdTasksFile] = strings.Replace(v.files[mdTasksFile], "- [ ] Milk", "- [x] Milk", 1)
	v.mu.Unlock()
	l := list("notes")
	l[1]["body"] = "b two"
	put("notes", l)
	once := false
	v.put = func(p string) {
		if p != "B.md" || once {
			return
		}
		once = true
		l := list("notes")
		l[2]["body"] = "c two, by hand"
		put("notes", append([]map[string]any{{"id": "new", "title": "New", "body": "typed meanwhile"}}, l...))
		put("todo", append(list("todo"), map[string]any{"id": "t3", "text": "Salt", "done": false}))
	}
	sync()
	if !once {
		t.Fatal("nobody wrote anything")
	}
	if body("notes", "new", "body") != "typed meanwhile" || body("notes", "c", "body") != "c two, by hand" || body("notes", "b", "body") != "b two" {
		t.Errorf("what was typed meanwhile is gone: %v", list("notes"))
	}
	if body("notes", "a", "body") != "a two, from the computer" {
		t.Errorf("the computer's change: %s", body("notes", "a", "body"))
	}
	if body("todo", "t3", "text") != "Salt" {
		t.Errorf("the task added meanwhile: %v", list("todo"))
	}
	// the next time both sides of C are there, and what was new has its file
	sync()
	both := map[string]bool{}
	for _, n := range list("notes") {
		both[str2(n, "body")] = true
	}
	if !both["c two, by hand"] || !both["c two, from the computer"] || file("New.md") != "typed meanwhile" || file("C.md") != "c two, by hand" {
		t.Errorf("both sides of C: %v, %v", list("notes"), v.files)
	}
	if s := file(mdTasksFile); !strings.Contains(s, "Salt") || !strings.Contains(s, "- [x] Milk") {
		t.Errorf("the tasks' file: %s", s)
	}
	// the notes can't be read for a moment: nothing is put away on the computer, and it says so
	v.put = nil
	n, had := len(list("notes")), len(v.files)
	f := filepath.Join(k.Root, "data", "notes", "items.json")
	_ = os.Remove(f)
	if err := os.Mkdir(f, 0o755); err != nil {
		t.Fatal(err)
	}
	if _, err := k.MdSync.Sync(); err == nil || !strings.Contains(err.Error(), "can’t be read") {
		t.Errorf("not read, and it said %v", err)
	}
	_ = os.Remove(f)
	if len(v.trashed) > 0 || len(v.files) != had {
		t.Fatalf("put away on the computer: %v", v.trashed)
	}
	// ... and when their file is gone altogether, the computer's bring them back
	sync()
	if len(v.trashed) > 0 || len(list("notes")) != n {
		t.Errorf("%d notes back of %d, put away %v", len(list("notes")), n, v.trashed)
	}
	// all of them deleted on purpose is an empty list, and that counts
	put("notes", []map[string]any{})
	sync()
	if len(v.trashed) != n {
		t.Errorf("%d of %d put away after all were deleted here", len(v.trashed), n)
	}
}

func TestMdFileName(t *testing.T) {
	taken := map[string]bool{"groceries.md": true}
	for _, c := range [][2]string{{"Groceries", "Groceries 2.md"}, {"a/b: c?", "a b c.md"}, {"", "Untitled.md"}, {"KindleOS Tasks", "KindleOS Tasks 2.md"}, {"  ..dots.. ", "dots.md"}} {
		if got := mdFileName(c[0], taken); got != c[1] {
			t.Errorf("%q: %q, want %q", c[0], got, c[1])
		}
	}
}
