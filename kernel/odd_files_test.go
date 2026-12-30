package main

// Odd things with files and storage (docs/BREAK-IT.md, 51 to 60): a full
// disk, power that goes in the middle of a save, data deleted or damaged over
// USB, files that are not what their names say, names no disk likes, folders
// put into themselves, and backups that are not ours.
//
// A full disk is stood in for by a folder where a save makes its new copy
// (<file>.tmp): the save fails at that point, as it does without room.

import (
	"archive/zip"
	"bytes"
	"encoding/json"
	"fmt"
	"io"
	"log"
	"net/http"
	"net/url"
	"os"
	"path/filepath"
	"regexp"
	"sort"
	"strings"
	"sync"
	"testing"
	"time"
)

// noRoom makes every save of this file fail, until the test ends.
func noRoom(t *testing.T, file string) {
	t.Helper()
	if err := os.MkdirAll(filepath.Join(file+".tmp", "full"), 0o755); err != nil {
		t.Fatal(err)
	}
}

func oddWrite(t *testing.T, p, s string) {
	t.Helper()
	if err := os.MkdirAll(filepath.Dir(p), 0o755); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(p, []byte(s), 0o644); err != nil {
		t.Fatal(err)
	}
}

func oddRead(p string) string {
	b, err := os.ReadFile(p)
	if err != nil {
		return "(" + err.Error() + ")"
	}
	return string(b)
}

// oddPlain says what is wrong with a message for somebody who reads it on
// the Kindle: it should name no path of the disk and no part of the program.
var oddRaw = regexp.MustCompile(`(?i)[A-Z]:\\|devroot|/mnt/us/|GetFileAttributes|CreateFile|MoveFile|invalid character|cannot unmarshal|unexpected end of JSON|syntax is incorrect|unexpected EOF|zip: `)

func oddMessage(body string) string {
	var e struct{ Error string }
	if json.Unmarshal([]byte(body), &e) != nil || strings.TrimSpace(e.Error) == "" {
		return "no message: " + body
	}
	if oddRaw.MatchString(e.Error) {
		return "not a message for a person: " + e.Error
	}
	return ""
}

// oddTree is every file under a folder with what is in it.
func oddTree(root string) map[string]string {
	out := map[string]string{}
	_ = filepath.WalkDir(root, func(p string, d os.DirEntry, err error) error {
		if err == nil && !d.IsDir() {
			rel, _ := filepath.Rel(root, p)
			if d.Name() != userNote { // (it comes with the user's folder)
				out[filepath.ToSlash(rel)] = oddRead(p)
			}
		}
		return nil
	})
	return out
}

func oddDiff(a, b map[string]string) string {
	var out []string
	for f, s := range a {
		if n, ok := b[f]; !ok {
			out = append(out, f+" is gone")
		} else if n != s {
			out = append(out, f+" changed")
		}
	}
	for f := range b {
		if _, ok := a[f]; !ok {
			out = append(out, f+" is new")
		}
	}
	sort.Strings(out)
	return strings.Join(out, ", ")
}

// oddAsks are questions the pages ask of every part of the kernel.
var oddAsks = []string{"/api/system", "/api/settings", "/api/notify", "/api/alarm", "/api/reading", "/api/cards", "/api/highlights",
	"/api/ha/config", "/api/dict", "/api/wiki/packs", "/api/backgrounds", "/api/peers", "/api/mdsync", "/api/news", "/api/calendar/feeds",
	"/api/backups", "/api/fs/list?path=", "/api/books", "/api/nightlight", "/api/system/battery", "/api/store/installed", "/api/applock",
	"/api/koreader", "/api/ai/model", "/api/share", "/api/drop", "/api/stock", "/api/habits/auto", "/api/lockscreen/state", "/api/kv/notes"}

// oddFast are the ones that read data files and answer at once.
var oddFast = []string{"/api/notify", "/api/alarm", "/api/reading", "/api/cards", "/api/highlights", "/api/news", "/api/calendar/feeds",
	"/api/peers", "/api/share", "/api/habits/auto", "/api/mdsync", "/api/nightlight"}

// oddSweep asks all of them; it gives the ones that broke.
func oddSweep(t *testing.T, h http.Handler, asks []string) (bad []string) {
	t.Helper()
	was := log.Writer()
	log.SetOutput(io.Discard) // thousands of questions
	defer log.SetOutput(was)
	for _, q := range asks {
		func() {
			defer func() {
				if p := recover(); p != nil {
					bad = append(bad, fmt.Sprintf("%s panics: %v", q, p))
				}
			}()
			if code, body := askKernelHere(t, h, "GET", q, ""); code >= 500 {
				bad = append(bad, fmt.Sprintf("%s: %d %.120s", q, code, body))
			}
		}()
	}
	return bad
}

// 51: the disk is full while something is saved. The old copy stays, and the
// answer says so.
func TestOddFullDisk(t *testing.T) {
	k := newTestKernel(t)
	h := k.Routes()
	putKV(t, k, "notes", "items", []map[string]any{{"id": "n1", "title": "Old"}})
	doc := filepath.Join(k.userRoot(), "documents", "a.txt")
	oddWrite(t, doc, "old words")
	_ = k.Settings.Set("owner", "Ada")
	settings := filepath.Join(k.Root, "config", "settings.json")
	notes := filepath.Join(k.Root, "data", "notes", "items.json")
	for _, x := range []struct{ name, method, path, body, file string }{
		{"a setting", "POST", "/api/settings", `{"owner":"Bo"}`, settings},
		{"a note", "PUT", "/api/kv/notes/items", `[{"id":"n2"}]`, notes},
		{"a file", "POST", "/api/fs/write?path=documents/a.txt", "new words", doc},
	} {
		old := oddRead(x.file)
		noRoom(t, x.file)
		code, body := askKernelHere(t, h, x.method, x.path, x.body)
		if code < 400 {
			t.Errorf("%s on a full disk: answered %d %s", x.name, code, body)
		} else if !strings.Contains(body, `"error"`) {
			t.Errorf("%s on a full disk: no message: %s", x.name, body)
		}
		if got := oddRead(x.file); got != old {
			t.Errorf("%s on a full disk: the old copy is now %.80q", x.name, got)
		}
		_ = os.RemoveAll(x.file + ".tmp")
		// with room again, it is saved
		if code, body := askKernelHere(t, h, x.method, x.path, x.body); code != 200 {
			t.Errorf("%s, with room again: %d %s", x.name, code, body)
		}
	}
	// a backup, and a restore that can't keep what there is first: nothing changes
	if code, _ := askKernelHere(t, h, "POST", "/api/backups", "{}"); code != 200 {
		t.Fatal("no backup to begin with")
	}
	name := k.listBackups()[0].Name
	good := oddRead(filepath.Join(k.backupDir(), name))
	putKV(t, k, "notes", "items", []map[string]any{{"id": "n3", "title": "Newer"}})
	if err := os.RemoveAll(k.backupDir()); err != nil {
		t.Fatal(err)
	}
	oddWrite(t, k.backupDir(), "no folder")
	if code, body := askKernelHere(t, h, "POST", "/api/backups", "{}"); code < 400 || !strings.Contains(body, `"error"`) {
		t.Errorf("a backup on a full disk: %d %s", code, body)
	}
	_ = os.Remove(k.backupDir())
	oddWrite(t, filepath.Join(k.backupDir(), name), good)
	stamp := time.Now()
	for i := 0; i < 4; i++ { // the copy a restore makes first, whichever second it is
		noRoom(t, filepath.Join(k.backupDir(), "kindleos-"+stamp.Add(time.Duration(i)*time.Second).Format("2006-01-02-150405")+"-before-restore.json"))
	}
	before := oddTree(filepath.Join(k.Root, "data"))
	set := oddRead(settings)
	if err := k.restore(name); err == nil {
		t.Error("restored without room to keep what there is")
	}
	if d := oddDiff(before, oddTree(filepath.Join(k.Root, "data"))); d != "" || oddRead(settings) != set {
		t.Errorf("a restore without room changed: %s", d)
	}
}

// 51: KindleOS starts on a full disk (that is where files are deleted again).
func TestOddStartsOnAFullDisk(t *testing.T) {
	for _, f := range []string{"settings.json", "secrets.json"} {
		root := t.TempDir()
		oddWrite(t, filepath.Join(root, "config", "settings.json"), `{"owner":"Ada"}`)
		oddWrite(t, filepath.Join(root, "config", "secrets.json"), `{}`)
		noRoom(t, filepath.Join(root, "config", f))
		k, err := NewKernel(root, true)
		if err != nil {
			t.Errorf("no room to save %s: KindleOS doesn’t start: %v", f, err)
			continue
		}
		if k.Settings.String("owner") != "Ada" {
			t.Errorf("no room to save %s: the settings are lost", f)
		}
	}
}

// 51: a note, a file and a page sent to Receive while the disk is full: the
// phone is told, and the notes there were stay.
func TestOddFullDiskReceive(t *testing.T) {
	k, base, c := dropRig(t)
	signIn(t, k, base, c)
	putKV(t, k, "notes", "items", []map[string]any{{"id": "n1", "title": "Old", "body": "words"}})
	notes := filepath.Join(k.Root, "data", "notes", "items.json")
	old := oddRead(notes)
	noRoom(t, notes)
	code, body := dropPost(t, c, base+"/drop/note", map[string]string{"text": "from the phone"}, true)
	if code < 400 || body["error"] == nil {
		t.Errorf("a note on a full disk: the phone hears %d %v", code, body)
	}
	if oddRead(notes) != old {
		t.Errorf("a note on a full disk: the notes are %.100s", oddRead(notes))
	}
}

// 52: the power goes in the middle of a save. What the last run left (a half
// new copy beside the good file) is not read, not listed, and in nobody's way.
func TestOddPowerCut(t *testing.T) {
	root := t.TempDir()
	half := `{"owner":"Bo","lockscr`
	oddWrite(t, filepath.Join(root, "config", "settings.json"), `{"owner":"Ada"}`)
	oddWrite(t, filepath.Join(root, "config", "settings.json.tmp"), half)
	oddWrite(t, filepath.Join(root, "config", "secrets.json"), `{"key":"1234567890"}`)
	oddWrite(t, filepath.Join(root, "config", "secrets.json.tmp"), "")
	oddWrite(t, filepath.Join(root, "data", "notes", "items.json"), `[{"id":"n1"}]`)
	oddWrite(t, filepath.Join(root, "data", "notes", "items.json.tmp"), `[{"id":"n1"},{"id":"n`)
	oddWrite(t, filepath.Join(root, "backups", "kindleos-2026-12-23-101010-auto.json.tmp"), `{"format":1,`)
	k, err := NewKernel(root, true)
	if err != nil {
		t.Fatal(err)
	}
	if k.Settings.String("owner") != "Ada" || k.Secrets.Get("key") != "1234567890" {
		t.Error("the settings aren’t the ones from before")
	}
	if v, _ := k.KV.Get("notes", "items"); string(v) != `[{"id":"n1"}]` {
		t.Errorf("the notes: %s", v)
	}
	if keys, _ := k.KV.Keys("notes"); len(keys) != 1 {
		t.Errorf("the half copy is listed: %v", keys)
	}
	if l := k.listBackups(); len(l) != 0 {
		t.Errorf("half a backup is offered: %v", l)
	}
	putKV(t, k, "notes", "items", []int{1})
	if v, _ := k.KV.Get("notes", "items"); string(v) != "[1]" {
		t.Errorf("the next save: %s", v)
	}

	// whoever reads while it is saved gets one whole copy or the other
	a, b := json.RawMessage(`["`+strings.Repeat("a", 200000)+`"]`), json.RawMessage(`["`+strings.Repeat("b", 90000)+`"]`)
	_ = k.KV.Put("odd", "big", a)
	done := make(chan struct{})
	var wg sync.WaitGroup
	for i := 0; i < 2; i++ {
		wg.Add(1)
		go func() {
			defer wg.Done()
			for {
				select {
				case <-done:
					return
				default:
				}
				v, err := k.KV.Get("odd", "big")
				if err == nil && !bytes.Equal(v, a) && !bytes.Equal(v, b) {
					t.Errorf("half a save was read: %d bytes, %.20s", len(v), v)
					return
				}
				time.Sleep(time.Millisecond)
			}
		}()
	}
	for i := 0; i < 20; i++ {
		v := a
		if i%2 == 0 {
			v = b
		}
		if err := k.KV.Put("odd", "big", v); err != nil {
			t.Errorf("save %d: %v", i, err)
		}
	}
	close(done)
	wg.Wait()
}

// 52: the power goes in the middle of an app's update, at each step of it.
// Afterwards the app is there, the old one or the new one.
func TestOddPowerCutInAnUpdate(t *testing.T) {
	man := func(v string) string {
		return `{"id":"org.odd.app","name":"Odd","version":"` + v + `","entry":"index.html"}`
	}
	for _, x := range []struct {
		name  string
		files map[string]string
		want  string
	}{
		{"while the new files are written", map[string]string{"org.odd.app/manifest.json": man("1"), "org.odd.app/index.html": "1", "org.odd.app.installing/index.html": "2"}, "1"},
		{"between the two renames", map[string]string{"org.odd.app.old/manifest.json": man("1"), "org.odd.app.old/index.html": "1",
			"org.odd.app.installing/manifest.json": man("2"), "org.odd.app.installing/index.html": "2"}, "1 or 2"},
		{"before the old one is deleted", map[string]string{"org.odd.app/manifest.json": man("2"), "org.odd.app/index.html": "2", "org.odd.app.old/manifest.json": man("1")}, "2"},
	} {
		root := t.TempDir()
		for f, s := range x.files {
			oddWrite(t, filepath.Join(root, "apps", filepath.FromSlash(f)), s)
		}
		k, err := NewKernel(root, true)
		if err != nil {
			t.Fatal(err)
		}
		l := k.Store.Installed()
		if len(l) != 1 || !strings.Contains(x.want, l[0].Version) {
			t.Errorf("the power went %s: the app was version 1, now installed: %+v", x.name, l)
			continue
		}
		if s := oddRead(filepath.Join(root, "apps", "org.odd.app", "index.html")); s != l[0].Version {
			t.Errorf("the power went %s: version %s with the page of %s", x.name, l[0].Version, s)
		}
	}
}

// oddLived fills a kernel's folder as somebody who has used it for a while.
func oddLived(t *testing.T, root string) *Kernel {
	t.Helper()
	k, err := NewKernel(root, true)
	if err != nil {
		t.Fatal(err)
	}
	_ = k.Settings.Set("owner", "Ada")
	for _, x := range []struct {
		app, key string
		v        any
	}{
		{"notes", "items", []map[string]any{{"id": "n1", "title": "A", "body": "b", "updated": 1}}},
		{"todo", "items", []map[string]any{{"id": "t1", "text": "T", "due": "2026-12-24", "list": "Home"}}},
		{"todo", "lists", []string{"Home"}},
		{"calendar", "events", []map[string]any{{"id": "e1", "title": "E", "date": "2026-12-24", "time": "09:00", "repeat": "daily"}}},
		{"calendar", "feeds", []map[string]any{{"id": "f1", "name": "F", "on": true}}},
		{"calendar", "feedEvents", []map[string]any{{"id": "x", "title": "X", "date": "2026-12-24", "feed": "f1"}}},
		{"clock", "alarms", []alarmDef{{ID: "a", Time: "07:00", On: true, Level: 5}}},
		{"clock", "timer", map[string]any{"state": "run", "end": 1, "total": 1}},
		{"habits", "items", []map[string]any{{"id": "h", "name": "H", "days": map[string]bool{"2026-12-24": true}}}},
		{"cards", "decks", []map[string]any{{"id": "d", "name": "D", "cards": []map[string]any{{"id": "c", "front": "f", "back": "b"}}}}},
		{"cards", "state", map[string]any{"c": map[string]any{"due": 1}}},
		{"journal", "entries", map[string]any{"2026-12-24": map[string]any{"text": "t"}}},
		{"reading", "log", map[string]any{"2026-12-24": map[string]any{"a.epub": 3}}},
		{"library", "places", map[string]any{"documents/a.epub": map[string]any{"pct": 3, "at": 1}}},
		{"library", "highs", map[string]any{"documents/a.epub": []map[string]any{{"id": "h", "text": "w"}}}},
		{"highlights", "cards", map[string]any{}},
		{"news", "feeds", []map[string]any{{"id": "nf", "name": "N", "url": "http://127.0.0.1:1/f"}}},
		{"news", "kept", []any{}},
		{"notify", "log", []map[string]any{{"id": "claude:1", "title": "x", "at": 1}}},
		{"notify", "read", map[string]int64{"x": 1}},
		{"notify", "dismissed", map[string]int64{"x": 1}},
		{"notify", "shared", []any{}},
		{"peers", "list", []map[string]any{{"id": "p", "name": "P", "addr": "192.168.1.9:8019"}}},
		{"peers", "me", map[string]any{"id": "me"}},
		{"share", "lists", []map[string]any{{"id": "s", "list": "Home", "peer": "192.168.1.9:8020"}}},
		{"mdsync", "state", map[string]any{}},
		{"wiki", "saved", []map[string]any{{"title": "W", "lang": "en"}}},
		{"gemini", "used", map[string]any{"day": "2026-12-24", "n": map[string]int{"m": 1}}},
		{"gemini", "limits", map[string]any{}},
		{"cook", "recipes", []map[string]any{{"id": "r", "name": "R"}}},
		{"focus", "log", []any{}},
		{"bin", "items", []any{}},
		{"system", "nightlight", map[string]any{}},
	} {
		putKV(t, k, x.app, x.key, x.v)
	}
	oddWrite(t, filepath.Join(root, "apps", "org.odd.app", "manifest.json"), `{"id":"org.odd.app","name":"Odd"}`)
	oddWrite(t, filepath.Join(k.userRoot(), "documents", "a.txt"), "words")
	if _, err := k.writeBackup("manual"); err != nil {
		t.Fatal(err)
	}
	return k
}

// 53: KindleOS's own files deleted over USB, one folder or file after
// another: it starts, and works with what is left.
func TestOddDataDeleted(t *testing.T) {
	home := t.TempDir()
	oddLived(t, home)
	var gone []string
	_ = filepath.WalkDir(home, func(p string, d os.DirEntry, err error) error {
		rel, _ := filepath.Rel(home, p)
		if rel == "." || strings.HasPrefix(rel, "devroot"+string(filepath.Separator)) {
			return nil
		}
		// (a file alone in its folder is tried with the folder)
		if in, _ := os.ReadDir(filepath.Dir(p)); len(in) > 1 || d.IsDir() {
			gone = append(gone, rel)
		}
		return nil
	})
	if len(gone) < 30 {
		t.Fatalf("only %d files to delete", len(gone))
	}
	away := filepath.Join(t.TempDir(), "away")
	for _, g := range gone {
		if err := renameRetry(filepath.Join(home, g), away); err != nil {
			t.Fatal(err)
		}
		k, err := NewKernel(home, true)
		if err != nil {
			t.Errorf("without %s: it doesn’t start: %v", g, err)
		} else {
			asks := oddFast
			if !strings.HasPrefix(g, "data"+string(filepath.Separator)) {
				asks = oddAsks
			}
			if bad := oddSweep(t, k.Routes(), asks); len(bad) > 0 {
				t.Errorf("without %s: %s", g, strings.Join(bad, "; "))
			}
			if g != "config" && !strings.HasSuffix(g, "settings.json") && k.Settings.String("owner") != "Ada" {
				t.Errorf("without %s: the settings are gone too", g)
			}
			if v, _ := k.KV.Get("notes", "items"); !strings.HasPrefix(g, "data") && !strings.Contains(string(v), "n1") {
				t.Errorf("without %s: the notes are gone too", g)
			}
		}
		_ = os.RemoveAll(filepath.Join(home, g))
		if err := renameRetry(away, filepath.Join(home, g)); err != nil {
			t.Fatal(err)
		}
	}
	// and while it runs: everything at once, then something is saved
	k, err := NewKernel(home, true)
	if err != nil {
		t.Fatal(err)
	}
	h := k.Routes()
	for _, d := range []string{"data", "config", "backups", "apps", "cache", "devroot"} {
		_ = os.RemoveAll(filepath.Join(home, d))
	}
	if bad := oddSweep(t, h, oddAsks); len(bad) > 0 {
		t.Errorf("all of it gone while it runs: %s", strings.Join(bad, "; "))
	}
	for _, x := range [][3]string{{"POST", "/api/settings", `{"owner":"Bo"}`}, {"PUT", "/api/kv/notes/items", `[]`}, {"POST", "/api/backups", `{}`}, {"POST", "/api/fs/write?path=documents/b.txt", "b"}} {
		if code, body := askKernelHere(t, h, x[0], x[1], x[2]); code != 200 {
			t.Errorf("all of it gone, then %s: %d %s", x[1], code, body)
		}
	}
}

// 54: rubbish in a data file: nothing breaks, in any part of the kernel.
func TestOddRubbishInData(t *testing.T) {
	rubbish := map[string]string{"empty": "", "cut": `[{"id":"n1","ti`, "null": "null", "a number": "5", "text": `"x"`, "a list": "[]", "a list of null": "[null]",
		"an object": "{}", "other types": `[{"id":5,"text":{},"due":7,"title":[],"date":3,"days":"x","cards":5,"on":"yes","time":{}}]`,
		"objects of null": `{"a":null,"list":null,"2026-12-24":null}`, "bytes": "\x00\xff\xfe\x01PK\x03\x04", "zeros": strings.Repeat("\x00", 4096), "long": "[" + strings.Repeat("[", 5000)}
	home := t.TempDir()
	oddLived(t, home)
	files := oddTree(home)
	asks := append([]string{"/api/lockscreen/preview.png?w=300", "/api/cards/review", "/api/highlights/review"}, oddAsks...)
	for name, s := range rubbish {
		root := t.TempDir()
		var data []string
		for f, was := range files {
			if strings.HasPrefix(f, "data/") {
				data = append(data, f)
				was = s
			}
			oddWrite(t, filepath.Join(root, filepath.FromSlash(f)), was)
		}
		k, err := NewKernel(root, true)
		if err != nil {
			t.Errorf("%s in every data file: it doesn’t start: %v", name, err)
			continue
		}
		h := k.Routes()
		// everything damaged at once
		if bad := oddSweep(t, h, asks); len(bad) > 0 {
			t.Errorf("%s in every data file: %s", name, strings.Join(bad, "; "))
		}
		func() {
			defer func() {
				if p := recover(); p != nil {
					t.Errorf("%s in every data file: a worker panics: %v", name, p)
				}
			}()
			k.Notify.check()
			k.Alarms.step()
			k.Reading.Report()
			k.Feeds.Rebuild()
			k.Share.Sync("")
			k.News.Refresh(false)
			k.HabitsAuto()
			k.autoBackupOnce()
		}()
		if alone := "cut, a list of null, other types, objects of null"; !strings.Contains(alone, name) {
			continue
		}
		// and one file alone
		for _, f := range data {
			oddWrite(t, filepath.Join(root, filepath.FromSlash(f)), files[f])
		}
		for _, f := range data {
			oddWrite(t, filepath.Join(root, filepath.FromSlash(f)), s)
			if bad := oddSweep(t, h, oddFast); len(bad) > 0 {
				t.Errorf("%s in %s: %s", name, f, strings.Join(bad, "; "))
			}
			oddWrite(t, filepath.Join(root, filepath.FromSlash(f)), files[f])
		}
	}
}

// 54: the damaged file is set aside, not handed to a page and not written
// over by the next save: there may be a year of notes in it.
func TestOddRubbishSetAside(t *testing.T) {
	k := newTestKernel(t)
	h := k.Routes()
	hurt := `[{"id":"n1","title":"A year of notes","body":"wor`
	p := filepath.Join(k.Root, "data", "notes", "items.json")
	oddWrite(t, p, hurt)
	code, body := askKernelHere(t, h, "GET", "/api/kv/notes/items", "")
	if !json.Valid([]byte(body)) {
		t.Errorf("a damaged file is handed to the page as it is: %d %q", code, body)
	}
	putKV(t, k, "notes", "items", []map[string]any{{"id": "n2", "title": "New"}})
	kept := false
	for _, s := range oddTree(k.Root) {
		kept = kept || s == hurt
	}
	if !kept {
		t.Error("the damaged file is gone for good after the next save")
	}
	if keys, _ := k.KV.Keys("notes"); len(keys) != 1 {
		t.Errorf("the notes’ keys: %v", keys)
	}
}

// 54: rubbish in the settings, of every kind: it starts, and what is right
// in them stays.
func TestOddRubbishInSettings(t *testing.T) {
	for _, s := range []string{"", "null", "[]", "5", "{", "\x00\x00\x00", `{"owner":"Ada","lockscreen":5,"notify":"x","store":[1],"weather":null,"kids":"on","appLock":7,"timezone":3,"homeWidgetIds":"x","nightLight":[],"news":1,"calendar":true,"standby":"y","clock24h":"maybe","textScale":"big"}`} {
		root := t.TempDir()
		oddWrite(t, filepath.Join(root, "config", "settings.json"), s)
		oddWrite(t, filepath.Join(root, "config", "secrets.json"), s)
		k, err := NewKernel(root, true)
		if err != nil {
			t.Errorf("settings %.20q: it doesn’t start: %v", s, err)
			continue
		}
		if bad := oddSweep(t, k.Routes(), append([]string{"/api/lockscreen/preview.png?w=300"}, oddAsks...)); len(bad) > 0 {
			t.Errorf("settings %.20q: %s", s, strings.Join(bad, "; "))
		}
		if strings.Contains(s, "Ada") && k.Settings.String("owner") != "Ada" {
			t.Errorf("settings %.20q: the name in them is gone", s)
		}
		if err := k.Settings.Set("owner", "Bo"); err != nil {
			t.Errorf("settings %.20q: the next save: %v", s, err)
		}
		k2, err := NewKernel(root, true)
		if err != nil || k2.Settings.String("owner") != "Bo" {
			t.Errorf("settings %.20q: a save after it isn’t kept (%v)", s, err)
		}
	}
}

func oddEpub(t *testing.T, title string, text string) []byte {
	t.Helper()
	var b bytes.Buffer
	z := zip.NewWriter(&b)
	for _, f := range [][2]string{
		{"mimetype", "application/epub+zip"},
		{"META-INF/container.xml", `<container><rootfiles><rootfile full-path="c.opf"/></rootfiles></container>`},
		{"c.opf", `<package><metadata><title>` + title + `</title></metadata><manifest><item id="a" href="a.xhtml" media-type="application/xhtml+xml"/></manifest><spine><itemref idref="a"/></spine></package>`},
		{"a.xhtml", `<html><body><h1>` + title + `</h1><p>` + text + `</p></body></html>`},
	} {
		w, err := z.Create(f[0])
		if err != nil {
			t.Fatal(err)
		}
		_, _ = io.WriteString(w, f[1])
	}
	if err := z.Close(); err != nil {
		t.Fatal(err)
	}
	return b.Bytes()
}

// 55: books, pictures and texts of 0 bytes, of 500 MB, cut short, or with the
// wrong ending: a message, soon, and the list of books holds.
func TestOddFilesThatArent(t *testing.T) {
	k := newTestKernel(t)
	h := k.Routes()
	docs := filepath.Join(k.userRoot(), "documents")
	good := oddEpub(t, "Good", "words")
	for name, s := range map[string]string{
		"nothing.epub": "", "nothing.mobi": "", "nothing.azw3": "", "nothing.pdf": "", "nothing.txt": "", "nothing.png": "",
		"cut.epub": string(good[:len(good)*2/3]), "picture.epub": "\x89PNG\r\n\x1a\n0000", "text.epub": "just some words",
		"book.mobi": string(good), "book.txt": string(good), "zip.epub": "PK\x05\x06" + strings.Repeat("\x00", 18), "good.epub": string(good),
	} {
		oddWrite(t, filepath.Join(docs, name), s)
	}
	big, err := os.Create(filepath.Join(docs, "big.epub"))
	if err != nil {
		t.Fatal(err)
	}
	err = big.Truncate(500 << 20)
	_ = big.Close()
	if err != nil {
		t.Skipf("no room for 500 MB: %v", err)
	}
	start := time.Now()
	for _, name := range []string{"nothing.epub", "cut.epub", "picture.epub", "text.epub", "zip.epub", "big.epub", "book.mobi", "book.txt", "nothing.pdf", "missing.epub", "."} {
		for _, q := range []string{"/api/book?path=", "/api/book/part?n=0&path=", "/api/book/search?q=a&path=", "/api/book/image?f=x.png&path="} {
			code, body := askKernelHere(t, h, "GET", q+url.QueryEscape("documents/"+name), "")
			if code < 400 || code >= 500 {
				t.Errorf("%s%s: %d %.80s", q, name, code, body)
			} else if m := oddMessage(body); m != "" {
				t.Errorf("%s%s: %s", q, name, m)
			}
		}
	}
	code, body := askKernelHere(t, h, "GET", "/api/books", "")
	var l []FileEntry
	if json.Unmarshal([]byte(body), &l) != nil || code != 200 {
		t.Fatalf("the list of books: %d %.100s", code, body)
	}
	n := 0
	for _, e := range l {
		if e.Name == "good.epub" && e.Title != "Good" {
			t.Errorf("the good book is called %q", e.Title)
		}
		n++
	}
	if n != 13 {
		t.Errorf("%d books of 13 are listed", n)
	}
	if d := time.Since(start); d > 6*time.Second {
		t.Errorf("it took %v", d)
	}
}

// 56: a book deleted, renamed or changed over USB while it is read: a
// message, the new one when there is one, and the list is right again.
func TestOddFileGoesWhileRead(t *testing.T) {
	k := newTestKernel(t)
	h := k.Routes()
	docs := filepath.Join(k.userRoot(), "documents")
	p := filepath.Join(docs, "a.epub")
	oddWrite(t, p, string(oddEpub(t, "First", "one")))
	ask := func(q string) (int, string) { return askKernelHere(t, h, "GET", q+"path=documents/a.epub", "") }
	if code, body := ask("/api/book?"); code != 200 || !strings.Contains(body, "First") {
		t.Fatalf("%d %s", code, body)
	}
	// another book by the same name
	time.Sleep(20 * time.Millisecond)
	oddWrite(t, p, string(oddEpub(t, "Second", "two and more")))
	if code, body := ask("/api/book/part?n=0&"); code != 200 || !strings.Contains(body, "two and more") {
		t.Errorf("another book by the same name: %d %s", code, body)
	}
	if err := os.Rename(p, filepath.Join(docs, "b.epub")); err != nil {
		t.Fatalf("a book being read can’t be renamed: %v", err)
	}
	for _, q := range []string{"/api/book?", "/api/book/part?n=0&", "/api/book/search?q=two&", "/api/book/image?f=x&"} {
		code, body := ask(q)
		if code < 400 || code >= 500 {
			t.Errorf("%s renamed: %d %s", q, code, body)
		} else if m := oddMessage(body); m != "" {
			t.Errorf("%s renamed: %s", q, m)
		}
	}
	_, body := askKernelHere(t, h, "GET", "/api/books", "")
	if strings.Contains(body, "a.epub") || !strings.Contains(body, "b.epub") {
		t.Errorf("the list after it: %s", body)
	}
	_ = os.Remove(filepath.Join(docs, "b.epub"))
	if _, body := askKernelHere(t, h, "GET", "/api/books", ""); strings.Contains(body, "b.epub") {
		t.Errorf("the list after it is deleted: %s", body)
	}
	// Files: what was listed is gone when it is opened, renamed or deleted
	for _, x := range [][3]string{{"GET", "/api/fs/read?path=documents/gone.txt", ""}, {"GET", "/api/fs/list?path=documents/gone", ""},
		{"POST", "/api/fs/rename", `{"from":"documents/gone.txt","to":"documents/x.txt"}`}, {"POST", "/api/fs/delete", `{"path":"documents/gone.txt"}`}} {
		code, body := askKernelHere(t, h, x[0], x[1], x[2])
		if code < 400 {
			t.Errorf("%s of a file that is gone: %d %s", x[1], code, body)
		} else if m := oddMessage(body); m != "" {
			t.Errorf("%s of a file that is gone: %s", x[1], m)
		}
	}
}

// 57: names no disk likes, in every place that makes a file: refused plainly,
// or kept as they are; and nothing outside the Kindle's folder is touched.
func TestOddNames(t *testing.T) {
	names := []string{"a:b.txt", "a*b.txt", "a?b.txt", `a"b.txt`, "a<b>.txt", "a|b.txt", `a\b.txt`, ".hidden.txt", "..", ".", " ", "  space  .txt", "dot.", "a\nb.txt", "a\tb.txt",
		"\x00.txt", "con", "nul.txt", strings.Repeat("n", 251) + ".txt", strings.Repeat("n", 300) + ".txt", strings.Repeat("ω", 200) + ".txt", "Ærø ελ 日本 🙂.txt", "%2e%2e%2f.txt", "../../../out.txt", "-rf", "~", "$HOME", "{}"}
	k := newTestKernel(t)
	h := k.Routes()
	root := k.userRoot()
	outside := oddTree(filepath.Join(k.Root, "config"))
	list := func(dir string) map[string]bool {
		_, body := askKernelHere(t, h, "GET", "/api/fs/list?hidden=1&path="+url.QueryEscape(dir), "")
		var l []FileEntry
		_ = json.Unmarshal([]byte(body), &l)
		m := map[string]bool{}
		for _, e := range l {
			m[e.Name] = true
		}
		return m
	}
	type way struct {
		name string
		do   func(dir, n string) (int, string)
	}
	for _, w := range []way{
		{"New text file", func(dir, n string) (int, string) {
			return askKernelHere(t, h, "POST", "/api/fs/write?path="+url.QueryEscape(dir+"/"+n), "words")
		}},
		{"New folder", func(dir, n string) (int, string) {
			return askKernelHere(t, h, "POST", "/api/fs/mkdir?path="+url.QueryEscape(dir+"/"+n), "{}")
		}},
		{"Rename", func(dir, n string) (int, string) {
			oddWrite(t, filepath.Join(root, dir, "from.txt"), "words")
			b, _ := json.Marshal(map[string]string{"from": dir + "/from.txt", "to": dir + "/" + n})
			return askKernelHere(t, h, "POST", "/api/fs/rename", string(b))
		}},
	} {
		dir := "documents/" + strings.ReplaceAll(w.name, " ", "")
		if err := os.MkdirAll(filepath.Join(root, dir), 0o755); err != nil {
			t.Fatal(err)
		}
		for _, n := range names {
			had := list(dir)
			code, body := w.do(dir, n)
			now := list(dir)
			show := n
			if len(show) > 24 {
				show = fmt.Sprintf("%.20s… (%d bytes)", n, len(n))
			}
			if code == 200 {
				if !now[n] && n != "." && n != ".." && !strings.ContainsAny(n, `/\`) {
					var got []string
					for x := range now {
						if !had[x] {
							got = append(got, x)
						}
					}
					t.Errorf("%s %q: “ok”, but there is no such name (new: %q)", w.name, show, got)
				}
				_ = os.RemoveAll(filepath.Join(root, dir))
				_ = os.MkdirAll(filepath.Join(root, dir), 0o755)
				continue
			}
			if code >= 500 {
				t.Errorf("%s %q: %d %.160s", w.name, show, code, body)
			} else if m := oddMessage(body); m != "" {
				t.Errorf("%s %q: %d, %.160s", w.name, show, code, m)
			}
			if w.name == "Rename" && !now["from.txt"] {
				t.Errorf("Rename %q: refused, and the file is gone", show)
			}
		}
	}
	if d := oddDiff(outside, oddTree(filepath.Join(k.Root, "config"))); d != "" {
		t.Errorf("outside the Kindle’s folder: %s", d)
	}
	for f := range oddTree(k.Root) {
		if strings.HasSuffix(f, "out.txt") && !strings.HasPrefix(f, "devroot/us/") {
			t.Errorf("a file outside: %s", f)
		}
	}
	// two names that differ only in capitals: one disk takes them for one
	// file, another for two; the first one's words are never lost
	oddWrite(t, filepath.Join(root, "documents", "Case.txt"), "first")
	oddWrite(t, filepath.Join(root, "documents", "other.txt"), "second")
	code, body := askKernelHere(t, h, "POST", "/api/fs/rename", `{"from":"documents/other.txt","to":"documents/CASE.txt"}`)
	if oddRead(filepath.Join(root, "documents", "Case.txt")) != "first" {
		t.Errorf("a file renamed to another one’s name in capitals: %d %s, and the first one is gone", code, body)
	}
	if code, body := askKernelHere(t, h, "POST", "/api/fs/rename", `{"from":"documents/Case.txt","to":"documents/CASE.txt"}`); code != 200 || !list("documents")["CASE.txt"] {
		t.Errorf("only the capitals of a name changed: %d %s", code, body)
	}
}

// 57: the names a phone sends to Receive: always a name the disk takes, never
// another folder.
func TestOddNamesReceived(t *testing.T) {
	k, base, c := dropRig(t)
	signIn(t, k, base, c)
	for i, n := range []string{"a:b*c?.txt", `x"<>|.txt`, "../../out.txt", `..\..\out.txt`, ".htaccess.txt", strings.Repeat("n", 300) + ".txt", strings.Repeat("ω", 200) + ".txt", " .txt", "con.txt", "a\nb.txt", "Ærø 日本 🙂.txt"} {
		before := oddTree(k.userRoot())
		words := fmt.Sprintf("words %d", i)
		code, body := upload(t, c, base, n, []byte(words))
		var got []string
		for f, s := range oddTree(k.userRoot()) {
			if _, had := before[f]; !had {
				if s != words || !strings.HasPrefix(f, "kindleos/user/Books/") || strings.HasPrefix(filepath.Base(f), ".") {
					t.Errorf("%q: %s with %q", n, f, s)
				}
				got = append(got, f)
			}
		}
		if code == 200 && len(got) != 1 {
			t.Errorf("%.30q: %d %s, and the files are %v", n, code, body, got)
		}
		if code >= 500 {
			t.Errorf("%.30q: %d %s", n, code, body)
		}
	}
	for f := range oddTree(k.Root) {
		if strings.HasSuffix(f, "out.txt") && !strings.HasPrefix(f, "devroot/us/kindleos/user/Books/") {
			t.Errorf("a file outside: %s", f)
		}
	}
}

// 58: a folder moved into itself, the folder being shown deleted, one 30
// folders deep, and two of the same name deleted one after the other.
func TestOddFolders(t *testing.T) {
	k := newTestKernel(t)
	h := k.Routes()
	root := k.userRoot()
	oddWrite(t, filepath.Join(root, "documents", "a", "in", "x.txt"), "words")
	before := oddTree(root)
	for _, to := range []string{"documents/a/b", "documents/a/in/a", "documents/a/in"} {
		code, body := askKernelHere(t, h, "POST", "/api/fs/rename", `{"from":"documents/a","to":"`+to+`"}`)
		if code < 400 {
			t.Errorf("a folder into itself (%s): %d %s", to, code, body)
		} else if m := oddMessage(body); m != "" || code >= 500 {
			t.Errorf("a folder into itself (%s): %d %s", to, code, m)
		}
	}
	if d := oddDiff(before, oddTree(root)); d != "" {
		t.Errorf("after the moves that can’t be: %s", d)
	}
	// 30 deep, with a book at the bottom
	deep := "documents/deep"
	for i := 0; i < 30; i++ {
		deep += fmt.Sprintf("/level %d", i)
	}
	if code, body := askKernelHere(t, h, "POST", "/api/fs/mkdir?path="+url.QueryEscape(deep), "{}"); code != 200 {
		t.Fatalf("30 folders deep: %d %s", code, body)
	}
	oddWrite(t, filepath.Join(root, filepath.FromSlash(deep), "low.txt"), "words")
	if _, body := askKernelHere(t, h, "GET", "/api/books", ""); !strings.Contains(body, "low.txt") {
		t.Error("a book 30 folders deep isn’t in the Library")
	}
	if code, body := askKernelHere(t, h, "GET", "/api/fs/list?path="+url.QueryEscape(deep), ""); code != 200 || !strings.Contains(body, "low.txt") {
		t.Errorf("30 folders deep: %d %s", code, body)
	}
	if code, body := askKernelHere(t, h, "POST", "/api/fs/delete", `{"path":"documents/deep"}`); code != 200 {
		t.Errorf("deleting it: %d %s", code, body)
	}
	// the folder that is shown is deleted: going on in it says so
	for _, q := range []string{"/api/fs/list?path=documents/deep", "/api/fs/list?path=" + url.QueryEscape(deep)} {
		if code, body := askKernelHere(t, h, "GET", q, ""); code != 404 {
			t.Errorf("a folder that was deleted: %d %.80s", code, body)
		}
	}
	// two files of the same name, deleted within the same second: both are
	// in the trash, as Files says ("you can restore it from there")
	for i := 0; i < 6; i++ {
		d := fmt.Sprintf("documents/d%d", i)
		oddWrite(t, filepath.Join(root, d, "same.txt"), fmt.Sprintf("words %d", i))
	}
	for i := 0; i < 6; i++ {
		if code, body := askKernelHere(t, h, "POST", "/api/fs/delete", fmt.Sprintf(`{"path":"documents/d%d/same.txt"}`, i)); code != 200 {
			t.Errorf("deleting same.txt %d: %d %s", i, code, body)
		}
	}
	kept := map[string]bool{}
	for f, s := range oddTree(filepath.Join(root, ".trash")) {
		if strings.Contains(f, "same") {
			kept[s] = true
		}
	}
	if len(kept) != 6 {
		t.Errorf("6 files of the same name deleted one after the other: %d of them are in the trash", len(kept))
	}
}

// 59: a backup that is damaged, too new, somebody else's or full of odd names
// is refused before anything is changed.
func TestOddBackups(t *testing.T) {
	k := oddLived(t, t.TempDir())
	h := k.Routes()
	good := oddRead(filepath.Join(k.backupDir(), k.listBackups()[0].Name))
	putKV(t, k, "calendar", "feeds", []any{}) // (a restore looks for their news, which writes)
	putKV(t, k, "calendar", "feedEvents", []any{})
	state := func() map[string]string {
		m := oddTree(filepath.Join(k.Root, "data"))
		for f := range m {
			if strings.HasSuffix(f, ".tmp") {
				delete(m, f)
			}
		}
		m["settings"] = oddRead(filepath.Join(k.Root, "config", "settings.json"))
		return m
	}
	before := state()
	for name, s := range map[string]string{
		"empty": "", "cut": good[:len(good)/2], "null": "null", "a-list": "[1,2]", "text": `"hello"`, "somebody-elses": `{"name":"another program","version":3,"items":[]}`,
		"too-new": strings.Replace(good, `"format": 1`, `"format": 99`, 1), "nothing-in-it": `{"format":1}`, "settings-are-text": `{"format":1,"settings":"x","data":{}}`,
		"data-is-a-list": `{"format":1,"settings":{},"data":[]}`, "app-outside": `{"format":1,"settings":{"owner":"Eve"},"data":{"../config":{"settings":{}}}}`,
		"app-dots": `{"format":1,"settings":{"owner":"Eve"},"data":{"..":{"x":1}}}`, "key-outside": `{"format":1,"settings":{"owner":"Eve"},"data":{"notes":{"../../config/token":"x"}}}`,
		"key-empty": `{"format":1,"settings":{"owner":"Eve"},"data":{"todo":{"":[]}}}`,
	} {
		file := "odd-" + name + ".json"
		oddWrite(t, filepath.Join(k.backupDir(), file), s)
		code, body := askKernelHere(t, h, "POST", "/api/backups/restore", `{"name":"`+file+`"}`)
		if d := oddDiff(before, state()); d != "" {
			t.Errorf("%s: answered %d %.100s, and it changed: %s", name, code, body, d)
			// back to how it was, for the next one
			_ = os.RemoveAll(filepath.Join(k.Root, "data"))
			for f, was := range before {
				if f != "settings" {
					oddWrite(t, filepath.Join(k.Root, "data", filepath.FromSlash(f)), was)
				}
			}
			var set map[string]any
			_ = json.Unmarshal([]byte(before["settings"]), &set)
			k.Settings.mu.Lock()
			k.Settings.data = set
			k.Settings.mu.Unlock()
			_ = k.Settings.save()
			before = state()
		} else if code < 400 {
			t.Errorf("%s: answered %d %.100s", name, code, body)
		} else if m := oddMessage(body); m != "" {
			t.Errorf("%s: %s", name, m)
		}
		_ = os.Remove(filepath.Join(k.backupDir(), file))
	}
	// an old one, from before there were as many settings: what it doesn't
	// know is as in a new KindleOS, inside the groups too
	oddWrite(t, filepath.Join(k.backupDir(), "odd-old.json"), `{"format":1,"kind":"manual","created":1,"settings":{"owner":"Cy","lockscreen":{"style":"ink"},"notify":{"lead":30}},"data":{"notes":{"items":[]}}}`)
	if code, body := askKernelHere(t, h, "POST", "/api/backups/restore", `{"name":"odd-old.json"}`); code != 200 {
		t.Fatalf("an old backup: %d %s", code, body)
	}
	if k.Settings.String("lockscreen.style") != "ink" || k.Settings.String("owner") != "Cy" {
		t.Error("an old backup: its settings aren’t there")
	}
	for _, group := range []string{"lockscreen", "notify"} {
		def, _ := DefaultSettings()[group].(map[string]any)
		var lost []string
		for key := range def {
			if k.Settings.Path(group+"."+key) == nil && def[key] != nil {
				lost = append(lost, key)
			}
		}
		sort.Strings(lost)
		if len(lost) > 0 {
			t.Errorf("an old backup: until KindleOS starts again, %s is without %s", group, strings.Join(lost, ", "))
		}
	}
	if bad := oddSweep(t, h, oddAsks); len(bad) > 0 {
		t.Errorf("after an old backup: %s", strings.Join(bad, "; "))
	}
}

// 59: an app whose zip wants out of its folder, or is no zip.
func TestOddZips(t *testing.T) {
	k := newTestKernel(t)
	man := `{"id":"org.odd.app","name":"Odd","version":"1"}`
	mk := func(names ...string) []byte {
		var b bytes.Buffer
		z := zip.NewWriter(&b)
		for _, n := range append([]string{"manifest.json", "index.html"}, names...) {
			w, err := z.Create(n)
			if err != nil {
				t.Fatal(err)
			}
			s := "x"
			if n == "manifest.json" {
				s = man
			}
			_, _ = io.WriteString(w, s)
		}
		_ = z.Close()
		return b.Bytes()
	}
	whole := mk("a/b.js")
	for name, b := range map[string][]byte{
		"../": mk("../out.js"), "../../": mk("a/../../out.js"), "/": mk("/out.js"), `..\`: mk(`..\out.js`), "c:": mk("C:/out.js"), "deep": mk("a/../../../config/out.js"),
		"config": mk("../../config/token"), "no zip": []byte("<html>a hotel’s page</html>"), "nothing": nil, "cut": whole[:len(whole)/2], "a file and a folder": mk("a", "a/out.js"),
	} {
		before := oddTree(k.Root)
		files, err := unzip(b, "")
		if err == nil {
			_, err = k.Store.installFiles("org.odd.app", files, "store")
		}
		after := oddTree(k.Root)
		for f := range after {
			if _, had := before[f]; !had && !strings.HasPrefix(f, "apps/org.odd.app/") {
				t.Errorf("%s: %v; it left %s", name, err, f)
			}
		}
		if err == nil && name != "c:" {
			t.Errorf("%s: installed", name)
		}
		_ = os.RemoveAll(filepath.Join(k.Root, "apps"))
	}
}

// 60: the Kindle is opened on a computer while KindleOS runs, and its folder
// is away for a while. It says that it can't read, never that there is
// nothing (a page would save its empty list over the notes), and goes on.
func TestOddFolderAway(t *testing.T) {
	root := filepath.Join(t.TempDir(), "kindleos")
	k := oddLived(t, root)
	h := k.Routes()
	was := oddTree(root)
	away := root + "-away"
	if err := renameRetry(root, away); err != nil {
		t.Skipf("this system holds the folder: %v", err)
	}
	if bad := oddSweep(t, h, []string{"/api/system", "/api/notify", "/api/alarm", "/api/reading", "/api/settings", "/api/books", "/api/store/installed", "/api/backups"}); len(bad) > 0 {
		t.Errorf("the folder is away: %s", strings.Join(bad, "; "))
	}
	if code, body := askKernelHere(t, h, "GET", "/api/kv/notes/items", ""); code == 200 {
		t.Errorf("the folder is away, and the notes are: %s", body)
	}
	saved, _ := askKernelHere(t, h, "PUT", "/api/kv/notes/items", `[]`)
	k.Notify.check()
	k.autoBackupOnce()
	// the folder is back: what the kernel made in its place meanwhile is under it
	if err := os.RemoveAll(root); err != nil {
		t.Fatal(err)
	}
	if err := renameRetry(away, root); err != nil {
		t.Fatal(err)
	}
	if saved == 200 {
		t.Error("the folder is away, and a save of the notes is answered “ok”")
	}
	if d := oddDiff(was, oddTree(root)); d != "" {
		t.Errorf("the folder is back: %s", d)
	}
	if code, body := askKernelHere(t, h, "PUT", "/api/kv/notes/items", `[{"id":"n1"},{"id":"n2"}]`); code != 200 {
		t.Errorf("the folder is back, and a save: %d %s", code, body)
	}
}
