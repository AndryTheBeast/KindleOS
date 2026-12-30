package main

// The user's own files: everything KindleOS makes or is sent as a file lies in one folder of its
// own, kindleos/user, sorted by what it is. (Notes, tasks and the like are not files: they are in
// kindleos/data, and in the backups.) Until 30 Dec 2026 all of it went into documents/, Amazon's
// folder, among everything else.
//
// Three things follow from the folder lying inside kindleos/:
//
//   - The Library looks into it, although it looks nowhere else in there (bookfolders.go).
//   - Files keeps its hands off it, and off the program's own folders (keptPath in files.go).
//   - Who deletes kindleos/ to be rid of KindleOS would delete their books with it. So Settings has
//     "Before you remove KindleOS" (leave): the files and a fresh backup go to "KindleOS files" at the
//     top of the storage, where nothing of KindleOS's lies. "Put them back" is the way back.
//
// What is remembered of a book (its place, marks, highlights, the days it was read) is remembered
// by its path, so whatever moves a file here goes through moveFile, which takes that along.
//
//	GET  /api/user         {root, folders: [{name, path, files, bytes}], older: [...], left}
//	POST /api/user/bring   what KindleOS put into documents/ until 0.4 comes here: {moved, stayed}
//	POST /api/user/leave   {files, bytes, backup, to}
//	POST /api/user/back    {files}

import (
	"bytes"
	"encoding/json"
	"errors"
	"fmt"
	"log"
	"net/http"
	"os"
	"path/filepath"
	"strings"
)

const (
	userDir  = "kindleos/user"
	awayDir  = "KindleOS files" // where they wait while KindleOS is removed
	userNote = "READ ME.txt"
)

// The folders in it, each for a kind of file. A folder comes when something goes into it.
var userKinds = []string{"Books", "Documents", "Articles", "Pictures", "Screenshots", "Sketches", "Notes", "Calendars", "Music"}

// Where KindleOS put the same things until 0.4 (books among the others in documents/ can't be told
// from the user's own, so they are not in the list).
var olderPlaces = [][2]string{{"documents/screenshots", "Screenshots"}, {"documents/Articles", "Articles"}, {"documents/Sketches", "Sketches"}, {"documents/Notes", "Notes"}}

const userReadMe = `These files are yours: books, documents, pictures and notes that you sent to your
Kindle or made on it with KindleOS.

BEFORE YOU DELETE THE FOLDER "kindleos", take this folder out of it. On the Kindle,
Settings > Your files > Before you remove KindleOS does it for you.
`

func userPath(kind string) string { return userDir + "/" + kind }

// userFolder is where files of a kind go, made if it isn't there.
func (k *Kernel) userFolder(kind string) (string, error) {
	p := filepath.Join(k.userRoot(), filepath.FromSlash(userPath(kind)))
	if err := os.MkdirAll(p, 0o755); err != nil {
		return "", err
	}
	k.userReadMe()
	return p, nil
}

func (k *Kernel) userReadMe() {
	top := filepath.Join(k.userRoot(), filepath.FromSlash(userDir))
	if _, err := os.Stat(top); err != nil {
		return
	}
	p := filepath.Join(top, userNote)
	if b, err := os.ReadFile(p); err != nil || string(b) != userReadMe {
		_ = os.WriteFile(p, []byte(userReadMe), 0o644)
	}
}

// under says where in dir the path p is ("" is dir itself).
func under(p, dir string) (string, bool) {
	if p == dir {
		return "", true
	}
	return strings.CutPrefix(p, dir+"/")
}

// ---------------------------------------------------------------- moving a file with all that is known of it

// moveFile gives a file or a folder another path (both relative to the user storage), and what is
// remembered by the old path goes along. It never writes over anything.
func (k *Kernel) moveFile(from, to string) error {
	a, b := filepath.Join(k.userRoot(), filepath.FromSlash(from)), filepath.Join(k.userRoot(), filepath.FromSlash(to))
	if _, err := os.Lstat(b); err == nil && !strings.EqualFold(a, b) {
		return errors.New("there is already something by that name")
	}
	if err := os.MkdirAll(filepath.Dir(b), 0o755); err != nil {
		return err
	}
	st, err := os.Lstat(a)
	if err != nil {
		return err
	}
	if err := os.Rename(a, b); err != nil {
		return err
	}
	if !st.IsDir() {
		k.sidecarToo(a, b)
	}
	k.pathMoved(from, to)
	return nil
}

// sidecarToo: KOReader keeps how far a book is read beside it, in <book>.sdr. Its own folder stays
// as it is (it is KOReader's, not ours); the new place gets a copy of what is noted in it.
func (k *Kernel) sidecarToo(a, b string) {
	old := strings.TrimSuffix(a, filepath.Ext(a)) + ".sdr"
	var notes []string
	ents, _ := os.ReadDir(old)
	for _, e := range ents {
		if strings.HasPrefix(e.Name(), "metadata.") && strings.HasSuffix(e.Name(), ".lua") {
			notes = append(notes, filepath.Join(old, e.Name()))
		}
	}
	dir := strings.TrimSuffix(b, filepath.Ext(b)) + ".sdr"
	for _, n := range notes {
		to := filepath.Join(dir, filepath.Base(n))
		if _, err := os.Stat(to); err == nil {
			continue
		}
		if os.MkdirAll(dir, 0o755) == nil {
			_ = copyFile(n, to)
		}
	}
}

// pathMoved: what the Library, the reader, the reading log, the pet and the computer's folder
// remember of the file (or of every file in the folder) that lay at from is now about to.
func (k *Kernel) pathMoved(from, to string) {
	if k.KV == nil || from == to {
		return
	}
	var turn func(app, key string, again int)
	turn = func(app, key string, again int) {
		raw, err := k.KV.Get(app, key)
		if err != nil || !bytes.Contains(raw, []byte(jsonInside(from))) {
			return
		}
		d := json.NewDecoder(bytes.NewReader(raw))
		d.UseNumber()
		var v any
		if d.Decode(&v) != nil {
			return
		}
		v, changed := movedIn(v, from, to)
		if !changed {
			return
		}
		out, err := json.Marshal(v)
		if err != nil {
			return
		}
		ok, err := k.KV.PutIf(app, key, raw, out)
		if !ok && err == nil && again > 0 {
			turn(app, key, again-1) // a page wrote it just now: what it wrote is turned
			return
		}
		if ok && err == nil && k.Events != nil {
			k.Events.Publish("kv", map[string]any{"app": app, "key": key, "by": "kernel"})
		}
	}
	keys, _ := k.KV.Keys("library")
	for _, key := range keys {
		turn("library", key, 5)
	}
	turn("reading", "log", 5)
	if k.Pet != nil {
		k.Pet.mu.Lock()
		turn("pet", "state", 5)
		k.Pet.mu.Unlock()
	}
	if k.Folder != nil {
		k.Folder.moved(from, to)
	}
	// the folders the Library was told of
	if ticks := k.folderTicks(); len(ticks) > 0 {
		m := map[string]any{}
		for p, on := range ticks {
			m[p] = on
		}
		if v, changed := movedIn(m, from, to); changed {
			books, _ := k.Settings.Get("books").(map[string]any)
			now := map[string]any{}
			for key, x := range books {
				now[key] = x
			}
			now["folders"] = v
			if k.Settings.Set("books", now) == nil && k.Events != nil {
				k.Events.Publish("settings", map[string]any{"books": now})
			}
		}
	}
}

// jsonInside is s as it stands between the quotes of a JSON text.
func jsonInside(s string) string {
	b, _ := json.Marshal(s)
	return string(b[1 : len(b)-1])
}

// movedIn changes every path in v that is from, or lies in it: values and the names of fields.
func movedIn(v any, from, to string) (any, bool) {
	one := func(s string) (string, bool) {
		if rest, ok := under(s, from); ok {
			if rest == "" {
				return to, true
			}
			return to + "/" + rest, true
		}
		return s, false
	}
	switch x := v.(type) {
	case string:
		s, ok := one(x)
		return s, ok
	case []any:
		changed := false
		for i := range x {
			if n, ok := movedIn(x[i], from, to); ok {
				x[i], changed = n, true
			}
		}
		return x, changed
	case map[string]any:
		changed, names := false, map[string]string{}
		for key, val := range x {
			if n, ok := movedIn(val, from, to); ok {
				x[key], changed = n, true
			}
			if n, ok := one(key); ok {
				names[key] = n
			}
		}
		for key, n := range names { // (what was kept of an earlier file by the new name is over)
			val := x[key]
			delete(x, key)
			x[n] = val
			changed = true
		}
		return x, changed
	}
	return v, false
}

// ---------------------------------------------------------------- the page "Your files"

type userFolderInfo struct {
	Name  string `json:"name"`
	Path  string `json:"path"`
	Files int    `json:"files"`
	Bytes int64  `json:"bytes"`
}

// countFiles: the files in a folder and all below, hidden ones left out.
func (k *Kernel) countFiles(rel string) (n int, size int64) {
	root := filepath.Join(k.userRoot(), filepath.FromSlash(rel))
	_ = filepath.WalkDir(root, func(p string, d os.DirEntry, err error) error {
		if err != nil {
			return nil
		}
		if p != root && hiddenDir(d.Name()) {
			if d.IsDir() {
				return filepath.SkipDir
			}
			return nil
		}
		if d.Name() == userNote && rel == userDir && filepath.Dir(p) == root {
			return nil
		}
		if info, err := d.Info(); err == nil && info.Mode().IsRegular() {
			n++
			size += info.Size()
		}
		return nil
	})
	return n, size
}

func (k *Kernel) userLook() map[string]any {
	folders := []userFolderInfo{}
	known := map[string]bool{}
	for _, kind := range userKinds {
		n, size := k.countFiles(userPath(kind))
		known[strings.ToLower(kind)] = true
		folders = append(folders, userFolderInfo{kind, userPath(kind), n, size})
	}
	ents, _ := os.ReadDir(filepath.Join(k.userRoot(), filepath.FromSlash(userDir)))
	for _, e := range ents { // the user's own beside them
		if e.IsDir() && !strings.HasPrefix(e.Name(), ".") && !known[strings.ToLower(e.Name())] {
			n, size := k.countFiles(userPath(e.Name()))
			folders = append(folders, userFolderInfo{e.Name(), userPath(e.Name()), n, size})
		}
	}
	loose := userFolderInfo{Name: "In no folder", Path: userDir}
	for _, e := range ents { // (put there by the cable)
		if info, err := e.Info(); err == nil && info.Mode().IsRegular() && e.Name() != userNote && !strings.HasPrefix(e.Name(), ".") {
			loose.Files++
			loose.Bytes += info.Size()
		}
	}
	if loose.Files > 0 {
		folders = append(folders, loose)
	}
	older := []userFolderInfo{}
	for _, o := range olderPlaces {
		if n, size := k.countFiles(o[0]); n > 0 {
			older = append(older, userFolderInfo{o[1], o[0], n, size})
		}
	}
	left, _ := k.countFiles(awayDir)
	spare, _ := k.countFiles(awayDir + "/Backup") // (stays there when the files come back)
	left -= spare
	return map[string]any{"root": userDir, "folders": folders, "older": older, "left": left, "away": awayDir, "boot": k.bootState()["on"]}
}

// moveAll moves every file of a folder into another, keeping the folders within. A name that is
// taken gets " (2)"; the folder it leaves empty goes too.
func (k *Kernel) moveAll(from, to string) (moved, stayed int) {
	root := filepath.Join(k.userRoot(), filepath.FromSlash(from))
	var files, dirs []string
	_ = filepath.WalkDir(root, func(p string, d os.DirEntry, err error) error {
		if err != nil {
			return nil
		}
		if d.IsDir() {
			if strings.HasSuffix(strings.ToLower(d.Name()), ".sdr") { // KOReader's, or Amazon's: not ours to move
				return filepath.SkipDir
			}
			dirs = append(dirs, p)
			return nil
		}
		if d.Type().IsRegular() && !strings.HasPrefix(d.Name(), ".kos-") {
			files = append(files, p)
		}
		return nil
	})
	for _, p := range files {
		r, err := filepath.Rel(root, p)
		if err != nil {
			stayed++
			continue
		}
		dir := filepath.Join(k.userRoot(), filepath.FromSlash(to), filepath.Dir(r))
		if err := os.MkdirAll(dir, 0o755); err != nil {
			stayed++
			continue
		}
		dst, err := filepath.Rel(k.userRoot(), uniquePath(dir, filepath.Base(p)))
		if err == nil {
			err = k.moveFile(from+"/"+filepath.ToSlash(r), filepath.ToSlash(dst))
		}
		if err != nil {
			log.Printf("user files: %s stays where it is: %v", filepath.Base(p), err)
			stayed++
			continue
		}
		moved++
	}
	for i := len(dirs) - 1; i >= 0; i-- { // (only what is empty goes)
		_ = os.Remove(dirs[i])
	}
	return moved, stayed
}

func (k *Kernel) bringOlder() (moved, stayed int) {
	for _, o := range olderPlaces {
		if n, _ := k.countFiles(o[0]); n == 0 {
			continue
		}
		m, s := k.moveAll(o[0], userPath(o[1]))
		moved, stayed = moved+m, stayed+s
	}
	if moved > 0 {
		k.userReadMe()
	}
	return moved, stayed
}

// leave: KindleOS is about to be removed. What is the user's leaves its folder, with a fresh backup
// of everything that is no file.
func (k *Kernel) leave() (map[string]any, error) {
	if k.Folder != nil {
		k.Folder.hold() // nothing comes from the computer meanwhile
		defer k.Folder.release()
	}
	info, err := k.writeBackup("manual")
	if err != nil {
		return nil, fmt.Errorf("the backup couldn’t be written, so nothing was moved: %w", err)
	}
	dir := filepath.Join(k.userRoot(), awayDir, "Backup")
	if err := os.MkdirAll(dir, 0o755); err != nil {
		return nil, err
	}
	if err := copyFile(filepath.Join(k.backupDir(), info.Name), filepath.Join(dir, info.Name)); err != nil {
		return nil, fmt.Errorf("the backup couldn’t be copied, so nothing was moved: %w", err)
	}
	_ = os.Remove(filepath.Join(k.userRoot(), filepath.FromSlash(userDir), userNote))
	moved, stayed := k.moveAll(userDir, awayDir)
	if stayed > 0 {
		k.userReadMe()
		return nil, fmt.Errorf("%d of the files couldn’t be moved: they are still in %s", stayed, userDir)
	}
	return map[string]any{"files": moved, "backup": info.Name, "to": awayDir}, nil
}

// comeBack: the files return from where leave put them. The backup stays there, a copy more.
func (k *Kernel) comeBack() (int, error) {
	top, moved, stayed := filepath.Join(k.userRoot(), awayDir), 0, 0
	ents, err := os.ReadDir(top)
	if err != nil {
		return 0, errors.New("there is no folder “" + awayDir + "” on the Kindle")
	}
	for _, e := range ents {
		if e.Name() == "Backup" {
			continue
		}
		if e.IsDir() {
			m, s := k.moveAll(awayDir+"/"+e.Name(), userPath(e.Name()))
			moved, stayed = moved+m, stayed+s
		} else if e.Type().IsRegular() && e.Name() != userNote {
			dst := uniquePath(filepath.Join(k.userRoot(), filepath.FromSlash(userDir)), e.Name())
			if rel, err := filepath.Rel(k.userRoot(), dst); err == nil && k.moveFile(awayDir+"/"+e.Name(), filepath.ToSlash(rel)) == nil {
				moved++
			} else {
				stayed++
			}
		}
	}
	k.userReadMe()
	if stayed > 0 {
		return moved, fmt.Errorf("%d of the files couldn’t be moved: they are still in %s", stayed, awayDir)
	}
	return moved, nil
}

func (k *Kernel) userRoutes(mux *routeMux) {
	post := func(path string, fn func() (any, error)) {
		mux.HandleFunc(path, func(w http.ResponseWriter, r *http.Request) {
			if r.Method != http.MethodPost {
				writeErr(w, 405, errors.New("POST only"))
				return
			}
			out, err := fn()
			if err != nil {
				writeErr(w, 500, err)
				return
			}
			writeJSON(w, out)
		})
	}
	mux.HandleFunc("/api/user", func(w http.ResponseWriter, r *http.Request) { writeJSON(w, k.userLook()) })
	post("/api/user/bring", func() (any, error) {
		moved, stayed := k.bringOlder()
		return map[string]int{"moved": moved, "stayed": stayed}, nil
	})
	post("/api/user/leave", func() (any, error) { return k.leave() })
	post("/api/user/back", func() (any, error) {
		n, err := k.comeBack()
		return map[string]int{"files": n}, err
	})
}
