package main

// Backup push: copy backups off the Kindle, to a WebDAV folder (Nextcloud,
// a NAS, Box, ...) or to a file in a private GitHub repository, whose history
// keeps every version.
//
// Settings (backupPush.*) hold only where to push. The password and the token
// live in the secrets store (config/secrets.json, mode 0600), which backups
// never include, the UI can't read back, and errors and logs never quote.
//
// A GitHub gist is not offered on purpose: "secret" gists are only unlisted,
// so anyone with the link could read your journal and notes.

import (
	"bytes"
	"encoding/base64"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"log"
	"net/http"
	"net/url"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"time"
)

const (
	secretWebDAV = "backup-webdav-password"
	secretGitHub = "backup-github-token"
	// repoBackupPath is the one file the repo target keeps updating.
	repoBackupPath = "kindleos/backup.json"
)

// githubAPI is the GitHub REST endpoint; tests point it at a fake server.
var githubAPI = "https://api.github.com"

// pushStatus is what the settings page shows. It lives in cache/, outside
// backups, so a restore never brings back a stale status.
type pushStatus struct {
	Target    string `json:"target"`
	LastOK    int64  `json:"lastOk,omitempty"`   // unix ms of the last good push
	LastName  string `json:"lastName,omitempty"` // backup file it pushed
	LastTry   int64  `json:"lastTry,omitempty"`
	LastError string `json:"lastError,omitempty"`
	Where     string `json:"where,omitempty"` // a readable destination
}

type backupPusher struct {
	k      *Kernel
	mu     sync.Mutex // one push at a time
	client *http.Client
}

func newBackupPusher(k *Kernel) *backupPusher {
	return &backupPusher{k: k, client: &http.Client{Timeout: 90 * time.Second}}
}

func (p *backupPusher) statusPath() string {
	return filepath.Join(p.k.Root, "cache", "backup-push.json")
}

func (p *backupPusher) status() pushStatus {
	var s pushStatus
	if raw, err := os.ReadFile(p.statusPath()); err == nil {
		_ = json.Unmarshal(raw, &s)
	}
	return s
}

func (p *backupPusher) saveStatus(s pushStatus) {
	raw, _ := json.Marshal(s)
	_ = os.MkdirAll(filepath.Dir(p.statusPath()), 0o755)
	_ = writeFileAtomic(p.statusPath(), raw, 0o644)
	p.k.Notify.Poke()
}

// pushConfig is the push setup with its secret, checked.
type pushConfig struct {
	Target string // off | webdav | github
	URL    string // webdav folder
	User   string // webdav user
	Repo   string // github owner/name
	Secret string
}

func (p *backupPusher) config() (pushConfig, error) {
	s := p.k.Settings
	c := pushConfig{
		Target: s.String("backupPush.target"),
		URL:    strings.TrimSpace(s.String("backupPush.url")),
		User:   strings.TrimSpace(s.String("backupPush.user")),
		Repo:   strings.Trim(strings.TrimSpace(s.String("backupPush.repo")), "/"),
	}
	switch c.Target {
	case "webdav":
		c.Secret, _ = p.k.Secrets.Get(secretWebDAV).(string)
		if err := checkWebDAVURL(c.URL); err != nil {
			return c, err
		}
	case "github":
		c.Secret, _ = p.k.Secrets.Get(secretGitHub).(string)
		if !validRepo(c.Repo) {
			return c, errors.New("the repository must look like owner/name")
		}
		if c.Secret == "" {
			return c, errors.New("add a GitHub token first")
		}
	default:
		return c, errors.New("backup push is off")
	}
	return c, nil
}

// checkWebDAVURL accepts http(s) folder URLs without a password in them: the
// password has its own field so it never lands in settings or backups.
func checkWebDAVURL(raw string) error {
	u, err := url.Parse(raw)
	if err != nil || (u.Scheme != "https" && u.Scheme != "http") || u.Host == "" {
		return errors.New("the WebDAV address must start with https://")
	}
	if u.User != nil {
		return errors.New("put the user and password in their own fields, not in the address")
	}
	return nil
}

func validRepo(r string) bool {
	parts := strings.Split(r, "/")
	return len(parts) == 2 && validID(parts[0]) && validID(parts[1])
}

func (c pushConfig) where() string {
	if c.Target == "github" {
		return "github.com/" + c.Repo + " › " + repoBackupPath
	}
	return c.URL
}

// latestBackup is the newest backup's name, or "".
func (k *Kernel) latestBackup() string {
	if l := k.listBackups(); len(l) > 0 {
		return l[0].Name
	}
	return ""
}

// push uploads one backup (the newest when name is "") and records the result.
func (p *backupPusher) push(name string) (pushStatus, error) {
	p.mu.Lock()
	defer p.mu.Unlock()
	st := p.status()
	st.LastTry = time.Now().UnixMilli()
	c, err := p.config()
	st.Target = c.Target
	if err == nil {
		st.Where = c.where()
		if name == "" {
			name = p.k.latestBackup()
		}
		var raw []byte
		if name == "" {
			err = errors.New("there is no backup yet")
		} else if !validBackupName(name) {
			err = errors.New("invalid backup name")
		} else if raw, err = os.ReadFile(filepath.Join(p.k.backupDir(), name)); err == nil {
			if c.Target == "webdav" {
				err = p.pushWebDAV(c, name, raw)
			} else {
				err = p.pushGitHub(c, name, raw)
			}
		}
	}
	if err != nil {
		st.LastError = scrub(err.Error(), c.Secret)
		p.saveStatus(st)
		log.Printf("backup push: %s", st.LastError)
		return st, errors.New(st.LastError)
	}
	st.LastOK, st.LastName, st.LastError = time.Now().UnixMilli(), name, ""
	p.saveStatus(st)
	return st, nil
}

// scrub removes the secret from a message, should a server ever echo it.
func scrub(msg, secret string) string {
	if secret != "" {
		msg = strings.ReplaceAll(msg, secret, "••••")
	}
	return msg
}

// ---- WebDAV: MKCOL the folder (fine if it exists), then PUT the file.

func (p *backupPusher) pushWebDAV(c pushConfig, name string, raw []byte) error {
	base := strings.TrimRight(c.URL, "/") + "/"
	do := func(method, target string, body []byte) (*http.Response, error) {
		req, err := http.NewRequest(method, target, bytes.NewReader(body))
		if err != nil {
			return nil, err
		}
		if c.User != "" || c.Secret != "" {
			req.SetBasicAuth(c.User, c.Secret)
		}
		if body != nil {
			req.Header.Set("Content-Type", "application/json")
		}
		resp, err := p.client.Do(req)
		if err != nil {
			return nil, netErr(err)
		}
		said, _ := io.ReadAll(io.LimitReader(resp.Body, 1<<16))
		resp.Body.Close()
		if method == "PUT" && resp.StatusCode < 300 && isPage(said) {
			return nil, errSignIn // a hotel says 200 too, and the backup is nowhere
		}
		return resp, nil
	}
	resp, err := do("MKCOL", base, nil)
	if err != nil {
		return err
	}
	// 201 created; 405 already exists; some servers answer 301/409 here and
	// still accept the PUT, so only an auth failure stops us now.
	if resp.StatusCode == 401 || resp.StatusCode == 403 {
		return errors.New("the server refused the user or password")
	}
	resp, err = do("PUT", base+url.PathEscape(name), raw)
	if err != nil {
		return err
	}
	switch {
	case resp.StatusCode == 401 || resp.StatusCode == 403:
		return errors.New("the server refused the user or password")
	case resp.StatusCode == 404 || resp.StatusCode == 409:
		return errors.New("the folder doesn't exist on the server")
	case resp.StatusCode == 507:
		return errors.New("the server is full")
	case resp.StatusCode < 200 || resp.StatusCode > 299:
		return saidNo{"The server", resp.StatusCode}
	}
	return nil
}

// netErr turns a transport error into a short sentence without the URL.
func netErr(err error) error {
	var ue *url.Error
	if errors.As(err, &ue) {
		if ue.Timeout() {
			return errors.New("the server didn't answer in time")
		}
		return fmt.Errorf("couldn't reach the server (%v)", ue.Err)
	}
	return err
}

// ---- GitHub: one file in a private repository, updated with each push.

func (p *backupPusher) github(c pushConfig, method, path string, in, out any) (int, error) {
	var body io.Reader
	if in != nil {
		raw, _ := json.Marshal(in)
		body = bytes.NewReader(raw)
	}
	req, err := http.NewRequest(method, p.k.endpoint("github", githubAPI)+path, body)
	if err != nil {
		return 0, err
	}
	req.Header.Set("Authorization", "Bearer "+c.Secret)
	req.Header.Set("Accept", "application/vnd.github+json")
	req.Header.Set("X-GitHub-Api-Version", "2022-11-28")
	resp, err := p.client.Do(req)
	if err != nil {
		return 0, netErr(err)
	}
	defer resp.Body.Close()
	raw, _ := io.ReadAll(io.LimitReader(resp.Body, 4<<20))
	if resp.StatusCode >= 300 {
		var e struct{ Message string }
		_ = json.Unmarshal(raw, &e)
		switch resp.StatusCode {
		case 401:
			return resp.StatusCode, errors.New("GitHub refused the token")
		case 403:
			return resp.StatusCode, errors.New("the token can't write to this repository (it needs Contents: read and write)")
		case 404:
			return resp.StatusCode, errors.New("GitHub can't find the repository, or the token can't see it")
		}
		if e.Message != "" {
			return resp.StatusCode, fmt.Errorf("GitHub: %s", e.Message)
		}
		return resp.StatusCode, saidNo{"GitHub", resp.StatusCode}
	}
	if out != nil {
		_ = json.Unmarshal(raw, out)
	}
	return resp.StatusCode, nil
}

func (p *backupPusher) pushGitHub(c pushConfig, name string, raw []byte) error {
	var repo struct {
		Private bool `json:"private"`
	}
	if _, err := p.github(c, "GET", "/repos/"+c.Repo, nil, &repo); err != nil {
		return err
	}
	if !repo.Private {
		return errors.New("the repository is public: backups only go to a private one")
	}
	var cur struct {
		SHA string `json:"sha"`
	}
	code, err := p.github(c, "GET", "/repos/"+c.Repo+"/contents/"+repoBackupPath, nil, &cur)
	if err != nil && code != 404 {
		return err
	}
	in := map[string]any{
		"message": "KindleOS backup " + strings.TrimSuffix(name, ".json"),
		"content": base64.StdEncoding.EncodeToString(raw),
	}
	if cur.SHA != "" {
		in["sha"] = cur.SHA
	}
	_, err = p.github(c, "PUT", "/repos/"+c.Repo+"/contents/"+repoBackupPath, in, nil)
	return err
}

// pushIfDue pushes the newest backup when auto push is on and it hasn't gone
// out yet. Called hourly, so a failed push (no Wi-Fi) is retried.
func (p *backupPusher) pushIfDue() {
	s := p.k.Settings
	if t := s.String("backupPush.target"); (t != "webdav" && t != "github") || !s.Bool("backupPush.auto", true) {
		return
	}
	latest := p.k.latestBackup()
	if latest == "" || latest == p.status().LastName {
		return
	}
	_, _ = p.push(latest)
}

func (k *Kernel) backupPushRoutes(mux *routeMux) {
	// GET → status; POST {name?} → push now (the newest backup by default)
	mux.HandleFunc("/api/backups/push", func(w http.ResponseWriter, r *http.Request) {
		switch r.Method {
		case http.MethodGet:
			writeJSON(w, k.Pusher.status())
		case http.MethodPost:
			var in struct{ Name string }
			_ = readJSON(r, &in)
			st, err := k.Pusher.push(in.Name)
			if err != nil {
				writeJSON(w, map[string]any{"ok": false, "error": err.Error(), "status": st})
				return
			}
			writeJSON(w, map[string]any{"ok": true, "status": st})
		default:
			writeErr(w, 405, errors.New("method not allowed"))
		}
	})
}
