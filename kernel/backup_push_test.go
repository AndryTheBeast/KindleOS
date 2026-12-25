package main

import (
	"bytes"
	"encoding/base64"
	"encoding/json"
	"io"
	"log"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"testing"
)

const (
	testPassword = "pa55-word-NEVER-LEAK"
	testToken    = "github_pat_NEVER_LEAK_1234567890"
)

// fakeDAV is a tiny WebDAV folder: MKCOL and PUT with basic auth.
type fakeDAV struct {
	mu    sync.Mutex
	files map[string][]byte
	dirs  map[string]bool
	calls []string
}

func (d *fakeDAV) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	d.mu.Lock()
	defer d.mu.Unlock()
	d.calls = append(d.calls, r.Method+" "+r.URL.Path)
	if u, p, ok := r.BasicAuth(); !ok || u != "ann" || p != testPassword {
		w.WriteHeader(401)
		return
	}
	switch r.Method {
	case "MKCOL":
		if d.dirs[r.URL.Path] {
			w.WriteHeader(405)
			return
		}
		d.dirs[r.URL.Path] = true
		w.WriteHeader(201)
	case "PUT":
		dir := r.URL.Path[:strings.LastIndex(r.URL.Path, "/")+1]
		if !d.dirs[dir] {
			w.WriteHeader(409)
			return
		}
		b, _ := io.ReadAll(r.Body)
		d.files[r.URL.Path] = b
		w.WriteHeader(201)
	default:
		w.WriteHeader(405)
	}
}

// captureLog collects everything the kernel logs during a test.
func captureLog(t *testing.T) *bytes.Buffer {
	var buf bytes.Buffer
	log.SetOutput(&buf)
	t.Cleanup(func() { log.SetOutput(os.Stderr) })
	return &buf
}

// assertNoSecret fails when a secret appears anywhere it must not.
func assertNoSecret(t *testing.T, where string, b []byte) {
	t.Helper()
	for _, s := range []string{testPassword, testToken} {
		if bytes.Contains(b, []byte(s)) {
			t.Fatalf("a secret leaked into %s", where)
		}
	}
}

func setupPush(t *testing.T, settings map[string]any) *Kernel {
	t.Helper()
	k := newTestKernel(t)
	_ = k.Settings.Merge(map[string]any{"backupPush": settings})
	_ = k.Secrets.Set(secretWebDAV, testPassword)
	_ = k.Secrets.Set(secretGitHub, testToken)
	_ = k.KV.Put("notes", "items", json.RawMessage(`[{"id":"n1","text":"dear diary"}]`))
	return k
}

func TestPushWebDAV(t *testing.T) {
	logs := captureLog(t)
	dav := &fakeDAV{files: map[string][]byte{}, dirs: map[string]bool{"/": true}}
	srv := httptest.NewServer(dav)
	defer srv.Close()
	k := setupPush(t, map[string]any{"target": "webdav", "url": srv.URL + "/kindle/", "user": "ann"})
	info, err := k.writeBackup("manual")
	if err != nil {
		t.Fatal(err)
	}
	st, err := k.Pusher.push("")
	if err != nil {
		t.Fatalf("push: %v", err)
	}
	got := dav.files["/kindle/"+info.Name]
	if !bytes.Contains(got, []byte("dear diary")) {
		t.Fatalf("pushed file missing or wrong (%d bytes); calls %v", len(got), dav.calls)
	}
	if st.LastName != info.Name || st.LastError != "" || st.LastOK == 0 {
		t.Fatalf("status %+v", st)
	}
	// a second push into the existing folder (MKCOL answers 405) still works
	if _, err := k.Pusher.push(""); err != nil {
		t.Fatalf("second push: %v", err)
	}

	// wrong password: a plain sentence, and nothing secret anywhere
	_ = k.Secrets.Set(secretWebDAV, testPassword+"x")
	_, err = k.Pusher.push("")
	if err == nil || !strings.Contains(err.Error(), "refused the user or password") {
		t.Fatalf("want an auth error, got %v", err)
	}
	status, _ := os.ReadFile(k.Pusher.statusPath())
	backup, _ := os.ReadFile(filepath.Join(k.backupDir(), info.Name))
	settings, _ := json.Marshal(k.Settings.All())
	assertNoSecret(t, "the status file", status)
	assertNoSecret(t, "the backup", backup)
	assertNoSecret(t, "settings", settings)
	assertNoSecret(t, "the log", logs.Bytes())
	assertNoSecret(t, "the pushed file", got)
}

func TestPushWebDAVRejectsPasswordInURL(t *testing.T) {
	k := setupPush(t, map[string]any{"target": "webdav", "url": "https://ann:" + testPassword + "@dav.example/kindle"})
	if _, err := k.writeBackup("manual"); err != nil {
		t.Fatal(err)
	}
	_, err := k.Pusher.push("")
	if err == nil || !strings.Contains(err.Error(), "own fields") {
		t.Fatalf("want a refusal, got %v", err)
	}
	for _, u := range []string{"ftp://x/y", "dav.example/kindle", ""} {
		if checkWebDAVURL(u) == nil {
			t.Fatalf("%q should be refused", u)
		}
	}
}

// fakeGitHub serves the three calls the repo target makes.
type fakeGitHub struct {
	private bool
	file    []byte
	sha     string
	commits int
	auth    []string
}

func (g *fakeGitHub) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	g.auth = append(g.auth, r.Header.Get("Authorization"))
	if r.Header.Get("Authorization") != "Bearer "+testToken {
		w.WriteHeader(401)
		_, _ = w.Write([]byte(`{"message":"Bad credentials"}`))
		return
	}
	switch {
	case r.Method == "GET" && r.URL.Path == "/repos/ann/kindle-backups":
		_ = json.NewEncoder(w).Encode(map[string]any{"private": g.private})
	case r.URL.Path == "/repos/ann/kindle-backups/contents/"+repoBackupPath && r.Method == "GET":
		if g.file == nil {
			w.WriteHeader(404)
			_, _ = w.Write([]byte(`{"message":"Not Found"}`))
			return
		}
		_ = json.NewEncoder(w).Encode(map[string]any{"sha": g.sha})
	case r.URL.Path == "/repos/ann/kindle-backups/contents/"+repoBackupPath && r.Method == "PUT":
		var in struct{ Message, Content, SHA string }
		_ = json.NewDecoder(r.Body).Decode(&in)
		if g.file != nil && in.SHA != g.sha {
			w.WriteHeader(409)
			_, _ = w.Write([]byte(`{"message":"sha does not match"}`))
			return
		}
		g.file, _ = base64.StdEncoding.DecodeString(in.Content)
		g.commits++
		g.sha = strings.Repeat("a", 39) + string(rune('0'+g.commits))
		w.WriteHeader(201)
		_, _ = w.Write([]byte(`{}`))
	default:
		w.WriteHeader(404)
	}
}

func TestPushGitHub(t *testing.T) {
	logs := captureLog(t)
	gh := &fakeGitHub{private: true}
	srv := httptest.NewServer(gh)
	defer srv.Close()
	old := githubAPI
	githubAPI = srv.URL
	defer func() { githubAPI = old }()

	k := setupPush(t, map[string]any{"target": "github", "repo": "ann/kindle-backups"})
	if _, err := k.writeBackup("manual"); err != nil {
		t.Fatal(err)
	}
	if _, err := k.Pusher.push(""); err != nil {
		t.Fatalf("first push: %v", err)
	}
	if !bytes.Contains(gh.file, []byte("dear diary")) || gh.commits != 1 {
		t.Fatalf("file not created (commits %d)", gh.commits)
	}
	// the second push updates the same file (needs the sha)
	if _, err := k.Pusher.push(""); err != nil || gh.commits != 2 {
		t.Fatalf("update: %v, commits %d", err, gh.commits)
	}

	// a public repository is refused before anything is written
	gh.private = false
	if _, err := k.Pusher.push(""); err == nil || !strings.Contains(err.Error(), "public") || gh.commits != 2 {
		t.Fatalf("public repo: %v, commits %d", err, gh.commits)
	}
	gh.private = true

	// a bad token: a plain sentence, no secret in status or logs
	_ = k.Secrets.Set(secretGitHub, testToken+"x")
	if _, err := k.Pusher.push(""); err == nil || !strings.Contains(err.Error(), "refused the token") {
		t.Fatalf("want token error, got %v", err)
	}
	status, _ := os.ReadFile(k.Pusher.statusPath())
	assertNoSecret(t, "the status file", status)
	assertNoSecret(t, "the log", logs.Bytes())
	assertNoSecret(t, "the pushed file", gh.file)

	for _, r := range []string{"ann", "ann/b/c", "../x/y", "ann/"} {
		if validRepo(r) {
			t.Fatalf("%q should not be a valid repo", r)
		}
	}
}

func TestPushIfDue(t *testing.T) {
	dav := &fakeDAV{files: map[string][]byte{}, dirs: map[string]bool{"/": true}}
	srv := httptest.NewServer(dav)
	defer srv.Close()
	k := setupPush(t, map[string]any{"target": "webdav", "url": srv.URL + "/k", "user": "ann"})

	k.Pusher.pushIfDue() // no backup yet: nothing to do
	if len(dav.calls) != 0 {
		t.Fatalf("pushed with no backup: %v", dav.calls)
	}
	info, _ := k.writeBackup("auto")
	k.Pusher.pushIfDue()
	if dav.files["/k/"+info.Name] == nil {
		t.Fatal("auto push didn't happen")
	}
	n := len(dav.calls)
	k.Pusher.pushIfDue() // already pushed: no traffic
	if len(dav.calls) != n {
		t.Fatal("pushed the same backup twice")
	}
	_ = k.Settings.Merge(map[string]any{"backupPush": map[string]any{"auto": false}})
	_, _ = k.writeBackup("manual")
	k.Pusher.pushIfDue()
	if len(dav.calls) != n {
		t.Fatal("pushed with auto push off")
	}
}

// Secrets never enter a backup, whatever they are called.
func TestBackupHasNoSecrets(t *testing.T) {
	k := setupPush(t, map[string]any{"target": "github", "repo": "ann/x"})
	info, err := k.writeBackup("manual")
	if err != nil {
		t.Fatal(err)
	}
	raw, _ := os.ReadFile(filepath.Join(k.backupDir(), info.Name))
	assertNoSecret(t, "the backup", raw)
}
