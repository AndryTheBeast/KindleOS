package main

import (
	"encoding/json"
	"net/http/httptest"
	"os"
	"path/filepath"
	"reflect"
	"strings"
	"testing"
)

func putFile(t testing.TB, k *Kernel, rel, body string) {
	t.Helper()
	p := filepath.Join(k.userRoot(), filepath.FromSlash(rel))
	if err := os.MkdirAll(filepath.Dir(p), 0o755); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(p, []byte(body), 0o644); err != nil {
		t.Fatal(err)
	}
}

func hasFile(k *Kernel, rel string) bool {
	_, err := os.Stat(filepath.Join(k.userRoot(), filepath.FromSlash(rel)))
	return err == nil
}

func kvText(k *Kernel, app, key string) string {
	b, _ := k.KV.Get(app, key)
	return string(b)
}

// A book that is moved keeps its place, marks, highlights and the days it was read, whoever moves
// it, and however its folder is called.
func TestMovedBookKeepsItsPlace(t *testing.T) {
	k := newTestKernel(t)
	mux := newRouteMux()
	k.fsRoutes(mux)
	post := func(path string, body any) (int, string) {
		b, _ := json.Marshal(body)
		w := httptest.NewRecorder()
		mux.ServeHTTP(w, httptest.NewRequest("POST", path, strings.NewReader(string(b))))
		return w.Code, w.Body.String()
	}
	old := `documents/Old & "new"/A tale <1>.epub`
	if os.PathSeparator == '\\' {
		old = "documents/Old & new/A tale [1].epub"
	}
	other := "documents/Old & new stories/Other.epub" // (begins the same: it must not be touched)
	putFile(t, k, old, "PK")
	putFile(t, k, other, "PK")
	putFile(t, k, strings.TrimSuffix(old, ".epub")+".sdr/metadata.epub.lua", "return {}")
	putFile(t, k, strings.TrimSuffix(old, ".epub")+".sdr/other.lua", "no")
	seed := func(app, key string, v any) {
		b, _ := json.Marshal(v)
		if err := k.KV.Put(app, key, b); err != nil {
			t.Fatal(err)
		}
	}
	seed("library", "places", map[string]any{old: map[string]any{"p": 3, "pct": 41.5, "at": int64(1798761600123)}, other: map[string]any{"p": 1}})
	seed("library", "marks", map[string]any{old: []any{1, 2}})
	seed("library", "highs", map[string]any{old: map[string]any{"title": "A tale", "l": []any{map[string]any{"t": "x"}}}})
	seed("library", "pos", map[string]any{old: 0.25})
	seed("library", "lastBook", map[string]any{"path": old, "title": "A tale"})
	seed("reading", "log", map[string]any{"2026-12-28": map[string]any{old: 40.0, other: 1.0}, "2026-12-29": map[string]any{old: 41.5}})
	seed("notes", "items", []any{map[string]any{"body": old}}) // (a note that names it is the owner's text)
	_ = k.Settings.Merge(map[string]any{"books": map[string]any{"folders": map[string]any{"documents/Old & new": false}, "x": 1}})

	to := "kindleos/user/Books/A tale.epub"
	if c, b := post("/api/fs/rename", map[string]string{"from": old, "to": to}); c != 200 {
		t.Fatalf("renamed: %d %s", c, b)
	}
	if hasFile(k, old) || !hasFile(k, to) {
		t.Fatal("the file did not move")
	}
	for _, x := range [][2]string{{"library", "places"}, {"library", "marks"}, {"library", "highs"}, {"library", "pos"}, {"library", "lastBook"}, {"reading", "log"}} {
		s := kvText(k, x[0], x[1])
		if strings.Contains(s, jsonInside(old)) || !strings.Contains(s, to) {
			t.Errorf("%s/%s: %s", x[0], x[1], s)
		}
	}
	if s := kvText(k, "library", "places"); !strings.Contains(s, `"at":1798761600123`) || !strings.Contains(s, jsonInside(other)) || !strings.Contains(s, `"pct":41.5`) {
		t.Errorf("numbers or another book changed: %s", s)
	}
	if s := kvText(k, "notes", "items"); !strings.Contains(s, jsonInside(old)) {
		t.Errorf("a note was changed: %s", s)
	}
	// KOReader's own folder stays as it is, its notes lie beside the book too
	if !hasFile(k, strings.TrimSuffix(old, ".epub")+".sdr/metadata.epub.lua") || !hasFile(k, "kindleos/user/Books/A tale.sdr/metadata.epub.lua") || hasFile(k, "kindleos/user/Books/A tale.sdr/other.lua") {
		t.Error("KOReader's place did not come along")
	}
	// a whole folder, renamed: every book in it
	if c, b := post("/api/fs/rename", map[string]string{"from": "kindleos/user/Books", "to": "kindleos/user/Reads"}); c != 200 {
		t.Fatalf("folder: %d %s", c, b)
	}
	if s := kvText(k, "library", "places"); !strings.Contains(s, "kindleos/user/Reads/A tale.epub") {
		t.Errorf("a renamed folder: %s", s)
	}
	// the folder the Library was told to leave out
	if c, b := post("/api/fs/rename", map[string]string{"from": "documents/Old & new", "to": "documents/New"}); c != 200 && os.PathSeparator == '\\' {
		t.Fatalf("folder: %d %s", c, b)
	}
	if os.PathSeparator == '\\' {
		if got := k.folderTicks(); !reflect.DeepEqual(got, map[string]bool{"documents/New": false}) || k.Settings.Path("books.x") == nil {
			t.Errorf("the ticks: %v", got)
		}
	}
	// it never writes over anything
	putFile(t, k, "documents/a.txt", "a")
	putFile(t, k, "documents/b.txt", "b")
	if err := k.moveFile("documents/a.txt", "documents/b.txt"); err == nil {
		t.Error("a file was written over")
	}
}

// The program's own folders are kept from Files; what is in the user's folder isn't.
func TestKeptInKindleOS(t *testing.T) {
	for p, want := range map[string]bool{
		"kindleos/user": true, "kindleos/bin": true, "kindleos/bin/kosd": true, "kindleos/data/notes/items.json": true, "kindleos/config": true, "KindleOS/UI/js": true,
		"kindleos/user/Books": false, "kindleos/user/Books/a.epub": false, "kindleos/user/../data": true, "kindleos/logs": true, "kindleos/logs/kosd.log": false,
		"kindleos/backups": true, "kindleos/backups/kindleos-2026-12-30-000000-auto.json": false, "kindleos2/x": false,
	} {
		if keptPath(p) != want {
			t.Errorf("keptPath(%q) = %v", p, !want)
		}
	}
}

func TestUserFolder(t *testing.T) {
	k := newTestKernel(t)
	putFile(t, k, "documents/screenshots/2026-12-01 10-00-00.png", "one")
	putFile(t, k, "documents/screenshots/2026-12-02 10-00-00.png", "two")
	putFile(t, k, "documents/Articles/The Garden.txt", "a garden")
	putFile(t, k, "documents/Articles/deep/er/Pond.txt", "a pond")
	putFile(t, k, "documents/Articles/The Garden.sdr/metadata.txt.lua", "koreader")
	putFile(t, k, "documents/mine.epub", "PK")
	putFile(t, k, "kindleos/user/Articles/The Garden.txt", "another one")
	look := k.userLook()
	if l := look["older"].([]userFolderInfo); len(l) != 2 || l[0].Files != 2 || l[0].Bytes != 6 || l[1].Files != 2 {
		t.Fatalf("what lies in the old places: %+v", l)
	}
	moved, stayed := k.bringOlder()
	if moved != 4 || stayed != 0 {
		t.Errorf("%d moved, %d stayed", moved, stayed)
	}
	for _, p := range []string{"kindleos/user/Screenshots/2026-12-01 10-00-00.png", "kindleos/user/Articles/The Garden.txt", "kindleos/user/Articles/The Garden (2).txt",
		"kindleos/user/Articles/deep/er/Pond.txt", "kindleos/user/READ ME.txt", "documents/mine.epub", "documents/Articles/The Garden.sdr/metadata.txt.lua"} {
		if !hasFile(k, p) {
			t.Errorf("%s isn't there", p)
		}
	}
	if hasFile(k, "documents/screenshots") || hasFile(k, "documents/Articles/deep") {
		t.Error("empty folders stayed")
	}
	if m, _ := k.bringOlder(); m != 0 {
		t.Errorf("a second time: %d", m)
	}
	// the Library finds what is in it, and nothing else of kindleos/
	putFile(t, k, "kindleos/user/Books/Tale.epub", "PK")
	putFile(t, k, "kindleos/ui/manual.epub", "PK")
	l, folders := k.findBooks()
	var paths []string
	for _, e := range l {
		paths = append(paths, e.Path)
	}
	s := strings.Join(paths, "|")
	if !strings.Contains(s, "kindleos/user/Books/Tale.epub") || !strings.Contains(s, "documents/mine.epub") || strings.Contains(s, "kindleos/ui") || strings.Contains(s, "READ ME") {
		t.Errorf("the Library: %s", s)
	}
	found := false
	for _, f := range folders {
		found = found || f.Path == userDir && f.On
	}
	if !found {
		t.Errorf("the folder isn't in the Library's list: %+v", folders)
	}
	// a short article stays in the simple text page, wherever it lies
	e := FileEntry{Path: "kindleos/user/Articles/x.txt", Size: 1 << 20}
	if e.told("txt", false); e.Opens {
		t.Error("an article opens as a book")
	}

	// before KindleOS is removed: everything out, with a backup; and back
	_ = k.KV.Put("library", "places", json.RawMessage(`{"kindleos/user/Books/Tale.epub":{"p":2}}`))
	_ = k.KV.Put("notes", "items", json.RawMessage(`[{"id":"n1","title":"Keep me"}]`))
	out, err := k.leave()
	if err != nil {
		t.Fatal(err)
	}
	if out["files"] != 6 || !hasFile(k, "KindleOS files/Books/Tale.epub") || !hasFile(k, "KindleOS files/Screenshots/2026-12-02 10-00-00.png") || hasFile(k, "kindleos/user/Books") {
		t.Errorf("left: %v", out)
	}
	b, _ := os.ReadFile(filepath.Join(k.userRoot(), "KindleOS files", "Backup", out["backup"].(string)))
	if !strings.Contains(string(b), "Keep me") {
		t.Error("the backup beside them doesn't hold the notes")
	}
	if s := kvText(k, "library", "places"); !strings.Contains(s, "KindleOS files/Books/Tale.epub") {
		t.Errorf("its place: %s", s)
	}
	if n, _ := k.countFiles(userDir); n != 0 {
		t.Errorf("%d files are still in %s", n, userDir)
	}
	if n, err := k.comeBack(); err != nil || n != 6 || !hasFile(k, "kindleos/user/Books/Tale.epub") || !strings.Contains(kvText(k, "library", "places"), userDir+"/Books/Tale.epub") {
		t.Errorf("back: %d %v", n, err)
	}
	if n, err := k.comeBack(); err != nil || n != 0 {
		t.Errorf("back a second time: %d %v", n, err)
	}
}

// Receive and the screenshot put what they make into the user's folder.
func TestNewThingsGoToTheUserFolder(t *testing.T) {
	k := newTestKernel(t)
	rel, err := k.takeScreenshot()
	if err != nil || !strings.HasPrefix(rel, "kindleos/user/Screenshots/") || !hasFile(k, rel) || !hasFile(k, "kindleos/user/READ ME.txt") {
		t.Errorf("%s %v", rel, err)
	}
	// a calendar file: shown, read again when it changes, gone with its file
	ics := "BEGIN:VCALENDAR\r\nVERSION:2.0\r\nBEGIN:VEVENT\r\nUID:1\r\nSUMMARY:Bins\r\nDTSTART;VALUE=DATE:" + k.now().AddDate(0, 0, 3).Format("20060102") + "\r\nEND:VEVENT\r\nEND:VCALENDAR\r\n"
	putFile(t, k, "kindleos/user/Calendars/Waste.ics", ics)
	if err := k.Feeds.File("kindleos/user/Calendars/Waste.ics"); err != nil {
		t.Fatal(err)
	}
	l := k.Feeds.list()
	if len(l) != 1 || l[0].Name != "Waste" || l[0].Count != 1 || !strings.Contains(kvText(k, "calendar", "feedEvents"), "Bins") {
		t.Fatalf("%+v", l)
	}
	putFile(t, k, "kindleos/user/Calendars/Waste.ics", strings.Replace(ics, "Bins", "Paper", 1))
	if l = k.Feeds.Refresh(true); len(l) != 1 || l[0].Error != "" || !strings.Contains(kvText(k, "calendar", "feedEvents"), "Paper") {
		t.Errorf("read again: %+v", l)
	}
	if err := k.Feeds.File("kindleos/user/READ ME.txt"); err == nil {
		t.Error("a text was taken for a calendar")
	}
	k.Feeds.FileGone("kindleos/user/Calendars/Waste.ics")
	if len(k.Feeds.list()) != 0 || strings.Contains(kvText(k, "calendar", "feedEvents"), "Paper") {
		t.Error("the calendar stayed without its file")
	}
}

// The numbers on the way out are the same before and after, a file beside the folders is counted
// too, and the backup that stays outside is no file that waits.
func TestUserCountsOnTheWayOut(t *testing.T) {
	k := newTestKernel(t)
	put := func(rel string) {
		p := filepath.Join(k.userRoot(), filepath.FromSlash(rel))
		_ = os.MkdirAll(filepath.Dir(p), 0o755)
		if err := os.WriteFile(p, []byte(rel), 0o644); err != nil {
			t.Fatal(err)
		}
	}
	put("kindleos/user/Books/A.epub")
	put("kindleos/user/Loose.txt")
	count := func() (n int) {
		for _, f := range k.userLook()["folders"].([]userFolderInfo) {
			n += f.Files
		}
		return n
	}
	if count() != 2 {
		t.Errorf("%d files", count())
	}
	if _, err := k.leave(); err != nil {
		t.Fatal(err)
	}
	if left := k.userLook()["left"]; left != 2 || count() != 0 {
		t.Errorf("outside %v, inside %d", left, count())
	}
	if n, err := k.comeBack(); err != nil || n != 2 {
		t.Errorf("%d %v", n, err)
	}
	if left := k.userLook()["left"]; left != 0 || count() != 2 {
		t.Errorf("after coming back: outside %v, inside %d", left, count())
	}
}
