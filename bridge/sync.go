package main

// kosbridge sync: a folder of Markdown files on this computer (an Obsidian
// vault, say) kept in step with the Kindle's notes and tasks.
//
//   kosbridge sync <folder>   sync with this folder (kept until changed)
//   kosbridge sync --off      stop
//   kosbridge sync            say which folder
//
// The Kindle does the syncing (kernel/mdsync.go); the bridge only lists,
// writes and puts aside files in the folder, for the paired Kindle:
//
//   GET  /sync/files            {folder, files: [{path, text, mtime}]}: every .md file
//   POST /sync/put {path,text}  writes a file (a .md path inside the folder)
//   POST /sync/delete {path}    moves a file into .kindleos-trash/ in the folder
//   POST /sync/append {path, text, head}  adds text at the end of a file (a
//                               blank line between); a new file starts with
//                               head. {ok, made}. A highlight sent from the
//                               Kindle lands this way.
//
// Hidden files and folders (.obsidian, .git, .trash, .kindleos-trash) are
// left alone.

import (
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"os"
	"path/filepath"
	"strings"
	"time"
)

const (
	syncMaxFiles = 2000
	syncMaxFile  = 512 << 10
	syncMaxTotal = 24 << 20
	syncTrash    = ".kindleos-trash"
)

func syncPath() string { return filepath.Join(dataDir(), "sync.json") }

func syncFolder() string {
	var s struct{ Folder string }
	b, err := os.ReadFile(syncPath())
	if err != nil || json.Unmarshal(b, &s) != nil {
		return ""
	}
	return s.Folder
}

type syncFile struct {
	Path  string `json:"path"`
	Text  string `json:"text"`
	Mtime int64  `json:"mtime"`
}

func listSyncFiles(folder string) ([]syncFile, error) {
	out := []syncFile{}
	total := 0
	err := filepath.Walk(folder, func(p string, fi os.FileInfo, err error) error {
		if err != nil {
			return err
		}
		name := fi.Name()
		if p != folder && strings.HasPrefix(name, ".") {
			if fi.IsDir() {
				return filepath.SkipDir
			}
			return nil
		}
		if fi.IsDir() || !fi.Mode().IsRegular() || !strings.EqualFold(filepath.Ext(name), ".md") || fi.Size() > syncMaxFile {
			return nil
		}
		if len(out) >= syncMaxFiles {
			return fmt.Errorf("more than %d Markdown files", syncMaxFiles)
		}
		b, err := os.ReadFile(p)
		if err != nil {
			return err
		}
		total += len(b)
		if total > syncMaxTotal {
			return fmt.Errorf("the Markdown files are over %d MB", syncMaxTotal>>20)
		}
		rel, _ := filepath.Rel(folder, p)
		out = append(out, syncFile{Path: filepath.ToSlash(rel), Text: string(b), Mtime: fi.ModTime().UnixMilli()})
		return nil
	})
	return out, err
}

// syncTarget: where a path from the Kindle lands, refusing anything outside
// the folder, hidden, or not Markdown.
func syncTarget(folder, rel string) (string, error) {
	rel = filepath.ToSlash(strings.TrimSpace(rel))
	if rel == "" || strings.HasPrefix(rel, "/") || filepath.IsAbs(rel) || !strings.EqualFold(filepath.Ext(rel), ".md") {
		return "", errors.New("not a Markdown path in the folder")
	}
	for _, part := range strings.Split(rel, "/") {
		if part == "" || part == "." || part == ".." || strings.HasPrefix(part, ".") || strings.ContainsAny(part, `\:*?"<>|`) {
			return "", errors.New("not a Markdown path in the folder")
		}
	}
	p := filepath.Join(folder, filepath.FromSlash(rel))
	if r, err := filepath.Rel(folder, p); err != nil || strings.HasPrefix(r, "..") {
		return "", errors.New("not a Markdown path in the folder")
	}
	return p, nil
}

func (s *server) syncNeedsFolder(w http.ResponseWriter) string {
	f := syncFolder()
	if f == "" || !isDir(f) {
		fail(w, http.StatusNotFound, "no folder to sync: run `kosbridge sync <folder>` on the computer")
		return ""
	}
	return f
}

func (s *server) syncFiles(w http.ResponseWriter, r *http.Request) {
	f := s.syncNeedsFolder(w)
	if f == "" {
		return
	}
	files, err := listSyncFiles(f)
	if err != nil {
		fail(w, http.StatusUnprocessableEntity, err.Error())
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"folder": filepath.Base(f), "files": files})
}

func (s *server) syncPut(w http.ResponseWriter, r *http.Request) {
	f := s.syncNeedsFolder(w)
	if f == "" {
		return
	}
	var in struct{ Path, Text string }
	if !readJSON(w, r, &in) {
		return
	}
	p, err := syncTarget(f, in.Path)
	if err == nil && len(in.Text) > syncMaxFile {
		err = errors.New("the note is too long")
	}
	if err == nil {
		err = os.MkdirAll(filepath.Dir(p), 0o755)
	}
	if err == nil {
		err = writeFileAtomic(p, []byte(in.Text), 0o644)
	}
	if err != nil {
		fail(w, http.StatusBadRequest, err.Error())
		return
	}
	writeJSON(w, http.StatusOK, map[string]bool{"ok": true})
}

func (s *server) syncAppend(w http.ResponseWriter, r *http.Request) {
	f := s.syncNeedsFolder(w)
	if f == "" {
		return
	}
	var in struct{ Path, Text, Head string }
	if !readJSON(w, r, &in) {
		return
	}
	p, err := syncTarget(f, in.Path)
	text := strings.TrimSpace(strings.ReplaceAll(in.Text, "\r\n", "\n"))
	if err == nil && text == "" {
		err = errors.New("nothing to add")
	}
	old, rerr := os.ReadFile(p)
	made := rerr != nil
	if err == nil && rerr != nil && !os.IsNotExist(rerr) {
		err = rerr
	}
	var out string
	if made {
		out = strings.TrimSpace(in.Head)
		if out != "" {
			out += "\n\n"
		}
		out += text + "\n"
	} else {
		// one blank line between, whatever the file ended with
		out = strings.TrimRight(string(old), " \t\r\n") + "\n\n" + text + "\n"
	}
	if err == nil && len(out) > syncMaxFile {
		err = errors.New("the file is too long: start a new one")
	}
	if err == nil {
		err = os.MkdirAll(filepath.Dir(p), 0o755)
	}
	if err == nil {
		err = writeFileAtomic(p, []byte(out), 0o644)
	}
	if err != nil {
		fail(w, http.StatusBadRequest, err.Error())
		return
	}
	writeJSON(w, http.StatusOK, map[string]bool{"ok": true, "made": made})
}

func (s *server) syncDelete(w http.ResponseWriter, r *http.Request) {
	f := s.syncNeedsFolder(w)
	if f == "" {
		return
	}
	var in struct{ Path string }
	if !readJSON(w, r, &in) {
		return
	}
	p, err := syncTarget(f, in.Path)
	if err != nil {
		fail(w, http.StatusBadRequest, err.Error())
		return
	}
	if !exists(p) {
		writeJSON(w, http.StatusOK, map[string]bool{"ok": true})
		return
	}
	// put aside, never deleted: a copy stays in .kindleos-trash/
	dst := filepath.Join(f, syncTrash, time.Now().Format("2006-01-02 150405"), filepath.FromSlash(filepath.ToSlash(in.Path)))
	if err := os.MkdirAll(filepath.Dir(dst), 0o755); err == nil {
		err = os.Rename(p, dst)
	}
	if err != nil {
		fail(w, http.StatusInternalServerError, err.Error())
		return
	}
	writeJSON(w, http.StatusOK, map[string]bool{"ok": true})
}

func cmdSync(arg string, off bool) error {
	switch {
	case off:
		_ = os.Remove(syncPath())
		fmt.Println("Not syncing a folder any more. The files stay as they are.")
		return nil
	case arg == "":
		if f := syncFolder(); f != "" {
			fmt.Println("Syncing with " + f)
		} else {
			fmt.Println("Not syncing a folder. kosbridge sync <folder> starts.")
		}
		return nil
	}
	abs, err := filepath.Abs(expandHome(arg))
	if err != nil {
		return err
	}
	if !isDir(abs) {
		return fmt.Errorf("%s is not a folder", abs)
	}
	files, err := listSyncFiles(abs)
	if err != nil {
		return err
	}
	if err := os.MkdirAll(dataDir(), 0o700); err != nil {
		return err
	}
	if err := writeJSONFile(syncPath(), map[string]string{"folder": abs}, 0o600); err != nil {
		return err
	}
	fmt.Printf("Syncing with %s (%d Markdown files now).\n", abs, len(files))
	fmt.Println("On the Kindle: Settings › Markdown folder, Sync on. Notes and the tasks in “KindleOS Tasks.md” go both ways.")
	fmt.Println("Nothing is ever deleted here: a file put aside goes into " + syncTrash + "/ in the folder.")
	return nil
}
