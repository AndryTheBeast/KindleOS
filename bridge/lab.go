package main

// The remote test lab: Claude, on this computer, tests the real Kindle.
//
// The Kindle asks; nothing opens a port on it. With Remote testing on
// (Self-test › Remote testing), kosd long-polls the paired bridge for work,
// does it and posts the result back. Commands come only from this computer
// (`kosbridge lab …`, loopback with the hook secret). Over USB (USBNetwork)
// the same protocol runs on the USB network link: pair with the computer's
// USB address instead.
//
// From the Kindle (X-Bridge-Token):
//
//	GET  /lab/next?wait=25     the next job {id, cmd, args}, or 204. run= names the
//	                           Kindle's kosd (new at each start), had= the last
//	                           job it got: one lost on the way is handed out again
//	POST /lab/result           {id, ok, error, data, file, name}
//	GET  /lab/build            the staged build: {build, files {path: {sha, size}}}
//	GET  /lab/build/file?path= one file of it
//
// From this computer (loopback, X-Bridge-Token = the hook secret):
//
//	POST /lab/run    {cmd, args, timeout}: queue a job, wait for its result
//	POST /lab/await  {id, timeout}: wait for a result that comes later (an
//	                 install reports again after kosd restarts, as <id>.done)
//	POST /lab/stage  {path}: a release zip or an unzipped kindleos folder
//	POST /lab/pack   {path, as}: a model for the Kindle's own AI (a .ktm or
//	                 .kte file); the Kindle then fetches it in pieces with
//	GET  /lab/pack/file   (Range), into its kindleos/packs/ai and nowhere else
//	GET  /lab/status whether the Kindle is asking, and what is staged

import (
	"archive/zip"
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"os"
	"path"
	"path/filepath"
	"sort"
	"strconv"
	"strings"
	"sync"
	"time"
)

const (
	labMaxResult = 48 << 20 // a screenshot or a log, base64 in JSON
	labPresent   = 60 * time.Second
	labLate      = 32 // results nobody waited for, kept for /lab/await
)

type labJob struct {
	ID   string         `json:"id"`
	Cmd  string         `json:"cmd"`
	Args map[string]any `json:"args,omitempty"`
}

type labResult struct {
	ID    string          `json:"id"`
	OK    bool            `json:"ok"`
	Error string          `json:"error,omitempty"`
	Data  json.RawMessage `json:"data,omitempty"`
	File  []byte          `json:"file,omitempty"`
	Name  string          `json:"name,omitempty"`
}

type labFile struct {
	SHA  string `json:"sha"`
	Size int    `json:"size"`
}

type labBuild struct {
	Build  string             `json:"build"`
	From   string             `json:"from"`
	Files  map[string]labFile `json:"files"`
	bytes  map[string][]byte
	staged time.Time
}

type labHub struct {
	mu      sync.Mutex
	queue   []labJob
	out     labJob        // the last one handed out, until its result comes
	outTo   string        // the kosd it went to
	wake    chan struct{} // closed when a job is queued
	waiters map[string]chan labResult
	late    []labResult
	seen    time.Time // the Kindle's last poll
	polling int
	device  string
	build   *labBuild
	pack    *labPack // a model staged for the Kindle's own AI
	seq     int
}

func newLabHub() *labHub {
	return &labHub{wake: make(chan struct{}), waiters: map[string]chan labResult{}}
}

var labMu sync.Mutex

func (s *server) labHub() *labHub {
	labMu.Lock()
	defer labMu.Unlock()
	if s.lab == nil {
		s.lab = newLabHub()
	}
	return s.lab
}

// present: the Kindle is polling now, or polled within the last minute.
func (l *labHub) present() bool {
	l.mu.Lock()
	defer l.mu.Unlock()
	return l.polling > 0 || time.Since(l.seen) < labPresent
}

// lost puts a job back that the network swallowed: the same kosd asks again
// and doesn't know of it. (A kosd that was started anew never gets a job
// twice: it may be the one that ended it.)
func (l *labHub) lost(run, had string) {
	l.mu.Lock()
	defer l.mu.Unlock()
	if run != "" && l.out.ID != "" && run == l.outTo && had != l.out.ID {
		l.queue = append([]labJob{l.out}, l.queue...)
	}
	l.out = labJob{}
}

// next hands the Kindle the oldest job, waiting up to `wait` for one.
func (l *labHub) next(ctx context.Context, wait time.Duration, device, run string) (labJob, bool) {
	l.mu.Lock()
	l.polling++
	l.seen = time.Now()
	if device != "" {
		l.device = device
	}
	l.mu.Unlock()
	defer func() {
		l.mu.Lock()
		l.polling--
		l.seen = time.Now()
		l.mu.Unlock()
	}()
	deadline := time.NewTimer(wait)
	defer deadline.Stop()
	for {
		l.mu.Lock()
		if len(l.queue) > 0 {
			j := l.queue[0]
			l.queue = l.queue[1:]
			l.out, l.outTo = j, run
			l.mu.Unlock()
			return j, true
		}
		wake := l.wake
		l.mu.Unlock()
		select {
		case <-wake:
		case <-deadline.C:
			return labJob{}, false
		case <-ctx.Done():
			return labJob{}, false
		}
	}
}

// listen registers a waiter for a result id; a result that already came is
// handed over at once.
func (l *labHub) listen(id string) chan labResult {
	ch := make(chan labResult, 1)
	l.mu.Lock()
	defer l.mu.Unlock()
	for i, r := range l.late {
		if r.ID == id {
			l.late = append(l.late[:i], l.late[i+1:]...)
			ch <- r
			return ch
		}
	}
	l.waiters[id] = ch
	return ch
}

func (l *labHub) forget(id string) {
	l.mu.Lock()
	delete(l.waiters, id)
	if l.out.ID == id {
		l.out = labJob{} // nobody waits for it any more
	}
	for i, j := range l.queue {
		if j.ID == id {
			l.queue = append(l.queue[:i], l.queue[i+1:]...)
			break
		}
	}
	l.mu.Unlock()
}

func (l *labHub) deliver(r labResult) {
	l.mu.Lock()
	defer l.mu.Unlock()
	if l.out.ID == r.ID {
		l.out = labJob{}
	}
	if ch, ok := l.waiters[r.ID]; ok {
		delete(l.waiters, r.ID)
		ch <- r
		return
	}
	l.late = append(l.late, r)
	if len(l.late) > labLate {
		l.late = l.late[len(l.late)-labLate:]
	}
}

// run queues a job and waits for its result.
func (l *labHub) run(ctx context.Context, cmd string, args map[string]any, timeout time.Duration) (labResult, error) {
	if !l.present() {
		return labResult{}, errors.New("the Kindle isn't asking: turn on Self-test › Remote testing on the Kindle (and pair it with this bridge)")
	}
	l.mu.Lock()
	l.seq++
	id := fmt.Sprintf("j%d-%d", time.Now().Unix(), l.seq)
	l.mu.Unlock()
	ch := l.listen(id)
	l.mu.Lock()
	l.queue = append(l.queue, labJob{ID: id, Cmd: cmd, Args: args})
	close(l.wake)
	l.wake = make(chan struct{})
	l.mu.Unlock()
	t := time.NewTimer(timeout)
	defer t.Stop()
	select {
	case r := <-ch:
		return r, nil
	case <-t.C:
		l.forget(id)
		return labResult{ID: id}, fmt.Errorf("no answer from the Kindle within %s", timeout)
	case <-ctx.Done():
		l.forget(id)
		return labResult{ID: id}, ctx.Err()
	}
}

func (l *labHub) await(ctx context.Context, id string, timeout time.Duration) (labResult, error) {
	ch := l.listen(id)
	t := time.NewTimer(timeout)
	defer t.Stop()
	select {
	case r := <-ch:
		return r, nil
	case <-t.C:
		l.forget(id)
		return labResult{ID: id}, fmt.Errorf("nothing came back as %s within %s", id, timeout)
	case <-ctx.Done():
		l.forget(id)
		return labResult{ID: id}, ctx.Err()
	}
}

// ------------------------------------------------------------ the build

// labStageable: the files a build sends, relative to kindleos/ on the Kindle.
// The person's own folders (config, data, logs, cache, apps, backups) never.
func labStageable(rel string) bool {
	top := strings.SplitN(rel, "/", 2)[0]
	switch top {
	case "ui", "bin", "store":
		return !strings.HasSuffix(rel, "/") && path.Base(rel) != "token.js"
	}
	return false
}

// stageBuild reads a release zip (kindleos/… inside) or a folder laid out
// like kindleos/ (ui/, bin/kosd …).
func stageBuild(from string) (*labBuild, error) {
	from = expandHome(from)
	files := map[string][]byte{}
	st, err := os.Stat(from)
	if err != nil {
		return nil, err
	}
	if st.IsDir() {
		root := from
		if fi, err := os.Stat(filepath.Join(from, "kindleos")); err == nil && fi.IsDir() {
			root = filepath.Join(from, "kindleos")
		}
		err = filepath.Walk(root, func(p string, fi os.FileInfo, err error) error {
			if err != nil || fi.IsDir() {
				return err
			}
			rel, _ := filepath.Rel(root, p)
			rel = filepath.ToSlash(rel)
			if !labStageable(rel) {
				return nil
			}
			b, err := os.ReadFile(p)
			files[rel] = b
			return err
		})
	} else {
		var zr *zip.ReadCloser
		zr, err = zip.OpenReader(from)
		if err == nil {
			defer zr.Close()
			for _, f := range zr.File {
				name := strings.TrimPrefix(f.Name, "/")
				if !strings.HasPrefix(name, "kindleos/") {
					continue
				}
				rel := strings.TrimPrefix(name, "kindleos/")
				if f.FileInfo().IsDir() || !labStageable(rel) || strings.Contains(rel, "..") {
					continue
				}
				rc, e := f.Open()
				if e != nil {
					return nil, e
				}
				b, e := io.ReadAll(io.LimitReader(rc, 64<<20))
				rc.Close()
				if e != nil {
					return nil, e
				}
				files[rel] = b
			}
		}
	}
	if err != nil {
		return nil, err
	}
	if _, ok := files["bin/kosd"]; !ok {
		return nil, fmt.Errorf("%s has no kindleos/bin/kosd: give the release zip from build.ps1 (or its kindleos folder)", from)
	}
	if _, ok := files["ui/index.html"]; !ok {
		return nil, fmt.Errorf("%s has no kindleos/ui/index.html", from)
	}
	b := &labBuild{From: from, Files: map[string]labFile{}, bytes: files, staged: time.Now()}
	names := make([]string, 0, len(files))
	for n := range files {
		names = append(names, n)
	}
	sort.Strings(names)
	all := sha256.New()
	for _, n := range names {
		sum := sha256.Sum256(files[n])
		h := hex.EncodeToString(sum[:])
		b.Files[n] = labFile{SHA: h, Size: len(files[n])}
		fmt.Fprintf(all, "%s %s\n", n, h)
	}
	b.Build = hex.EncodeToString(all.Sum(nil))[:16]
	return b, nil
}

// ------------------------------------------------------------ HTTP

func (s *server) labLocal(w http.ResponseWriter, r *http.Request) bool {
	if !isLoopback(r) || proxied(r) || !tokenOK(r.Header.Get("X-Bridge-Token"), s.cfg.HookToken) {
		fail(w, http.StatusForbidden, "only from this computer")
		return false
	}
	return true
}

func (s *server) labNext(w http.ResponseWriter, r *http.Request) {
	wait, _ := strconv.Atoi(r.URL.Query().Get("wait"))
	if wait <= 0 || wait > 50 {
		wait = 25
	}
	q := r.URL.Query()
	s.labHub().lost(q.Get("run"), q.Get("had"))
	j, ok := s.labHub().next(r.Context(), time.Duration(wait)*time.Second, q.Get("device"), q.Get("run"))
	if !ok {
		w.Header().Set("Cache-Control", "no-store")
		w.WriteHeader(http.StatusNoContent)
		return
	}
	writeJSON(w, 200, j)
}

func (s *server) labResultHTTP(w http.ResponseWriter, r *http.Request) {
	var res labResult
	if err := json.NewDecoder(http.MaxBytesReader(w, r.Body, labMaxResult)).Decode(&res); err != nil || res.ID == "" {
		fail(w, http.StatusBadRequest, "bad result")
		return
	}
	s.labHub().deliver(res)
	writeJSON(w, 200, map[string]bool{"ok": true})
}

func (s *server) labBuildHTTP(w http.ResponseWriter, r *http.Request) {
	l := s.labHub()
	l.mu.Lock()
	b := l.build
	l.mu.Unlock()
	if b == nil {
		fail(w, http.StatusNotFound, "no build staged: run `kosbridge lab install <zip>`")
		return
	}
	writeJSON(w, 200, b)
}

func (s *server) labBuildFile(w http.ResponseWriter, r *http.Request) {
	l := s.labHub()
	l.mu.Lock()
	b := l.build
	l.mu.Unlock()
	p := r.URL.Query().Get("path")
	if b == nil || b.bytes[p] == nil {
		fail(w, http.StatusNotFound, "no such file in the staged build")
		return
	}
	w.Header().Set("Content-Type", "application/octet-stream")
	w.Header().Set("Content-Length", strconv.Itoa(len(b.bytes[p])))
	_, _ = w.Write(b.bytes[p])
}

func (s *server) labRun(w http.ResponseWriter, r *http.Request) {
	if !s.labLocal(w, r) {
		return
	}
	var in struct {
		Cmd     string         `json:"cmd"`
		Args    map[string]any `json:"args"`
		Timeout int            `json:"timeout"`
	}
	if !readJSON(w, r, &in) {
		return
	}
	if in.Cmd == "" {
		fail(w, http.StatusBadRequest, "which command?")
		return
	}
	t := time.Duration(in.Timeout) * time.Second
	if t <= 0 {
		t = 60 * time.Second
	}
	res, err := s.labHub().run(r.Context(), in.Cmd, in.Args, t)
	if err != nil {
		fail(w, http.StatusGatewayTimeout, err.Error())
		return
	}
	writeJSON(w, 200, res)
}

func (s *server) labAwait(w http.ResponseWriter, r *http.Request) {
	if !s.labLocal(w, r) {
		return
	}
	var in struct {
		ID      string `json:"id"`
		Timeout int    `json:"timeout"`
	}
	if !readJSON(w, r, &in) {
		return
	}
	t := time.Duration(in.Timeout) * time.Second
	if t <= 0 {
		t = 120 * time.Second
	}
	res, err := s.labHub().await(r.Context(), in.ID, t)
	if err != nil {
		fail(w, http.StatusGatewayTimeout, err.Error())
		return
	}
	writeJSON(w, 200, res)
}

func (s *server) labStage(w http.ResponseWriter, r *http.Request) {
	if !s.labLocal(w, r) {
		return
	}
	var in struct{ Path string }
	if !readJSON(w, r, &in) {
		return
	}
	b, err := stageBuild(in.Path)
	if err != nil {
		fail(w, http.StatusUnprocessableEntity, err.Error())
		return
	}
	l := s.labHub()
	l.mu.Lock()
	l.build = b
	l.mu.Unlock()
	writeJSON(w, 200, map[string]any{"build": b.Build, "files": len(b.Files)})
}

// labPack is a model file staged for the Kindle: where it lies here, and
// what the Kindle checks it against.
type labPack struct {
	Name string `json:"name"`
	SHA  string `json:"sha"`
	Size int64  `json:"size"`
	path string
}

// packName: a model's name on the Kindle: letters, figures, dots and
// dashes, ending in .ktm (it speaks) or .kte (it finds by meaning).
func packName(n string) bool {
	if len(n) < 5 || len(n) > 64 || n[0] == '.' || !strings.HasSuffix(n, ".ktm") && !strings.HasSuffix(n, ".kte") {
		return false
	}
	for _, c := range n {
		if !(c >= 'a' && c <= 'z' || c >= 'A' && c <= 'Z' || c >= '0' && c <= '9' || c == '.' || c == '-' || c == '_') {
			return false
		}
	}
	return true
}

func (s *server) labPackStage(w http.ResponseWriter, r *http.Request) {
	if !s.labLocal(w, r) {
		return
	}
	var in struct{ Path, As string }
	if !readJSON(w, r, &in) {
		return
	}
	name := in.As
	if name == "" {
		name = filepath.Base(in.Path)
	}
	if !packName(name) {
		fail(w, http.StatusUnprocessableEntity, "a model for the Kindle is a .ktm or .kte file with a plain name (letters, figures, dots, dashes)")
		return
	}
	f, err := os.Open(in.Path)
	if err != nil {
		fail(w, http.StatusUnprocessableEntity, err.Error())
		return
	}
	defer f.Close()
	st, err := f.Stat()
	if err != nil || st.IsDir() || st.Size() == 0 || st.Size() > 1<<30 {
		fail(w, http.StatusUnprocessableEntity, "that is no model file (empty, a folder, or more than 1 GB)")
		return
	}
	h := sha256.New()
	if _, err := io.Copy(h, f); err != nil {
		fail(w, http.StatusUnprocessableEntity, err.Error())
		return
	}
	pk := &labPack{Name: name, SHA: hex.EncodeToString(h.Sum(nil)), Size: st.Size(), path: in.Path}
	l := s.labHub()
	l.mu.Lock()
	l.pack = pk
	l.mu.Unlock()
	writeJSON(w, 200, pk)
}

func (s *server) labPackFile(w http.ResponseWriter, r *http.Request) {
	l := s.labHub()
	l.mu.Lock()
	pk := l.pack
	l.mu.Unlock()
	if pk == nil {
		fail(w, http.StatusNotFound, "no model is staged: kosbridge lab pack <file>")
		return
	}
	f, err := os.Open(pk.path)
	if err != nil {
		fail(w, http.StatusNotFound, "the staged model is gone from the computer")
		return
	}
	defer f.Close()
	st, _ := f.Stat()
	if st == nil || st.Size() != pk.Size {
		fail(w, http.StatusConflict, "the staged model changed on the computer: stage it again")
		return
	}
	w.Header().Set("Content-Type", "application/octet-stream")
	http.ServeContent(w, r, "", time.Time{}, f) // (answers a Range with that part alone)
}

func (s *server) labStatus(w http.ResponseWriter, r *http.Request) {
	if !s.labLocal(w, r) {
		return
	}
	l := s.labHub()
	present := l.present()
	l.mu.Lock()
	defer l.mu.Unlock()
	out := map[string]any{"present": present, "device": l.device, "queued": len(l.queue)}
	if !l.seen.IsZero() {
		out["seen"] = l.seen.UnixMilli()
	}
	if l.build != nil {
		out["build"] = map[string]any{"build": l.build.Build, "from": l.build.From, "files": len(l.build.Files)}
	}
	writeJSON(w, 200, out)
}
