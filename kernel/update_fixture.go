package main

// The self-test's stand-in for KindleOS's releases (update.go): a release
// signed with a key made for the run, served by the sandbox's fixtures. The
// sandbox fetches and checks it as a Kindle does and then only pretends.

import (
	"archive/zip"
	"bytes"
	"crypto/ed25519"
	"encoding/base64"
	"encoding/json"
	"math/rand"
	"net/http"
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"sync"
	"time"

	"github.com/AndryTheBeast/KindleOS/kernel/osup"
)

const releaseStandInVersion = "9.9.9"

type releaseStandIn struct {
	pub  string
	raw  []byte
	sig  []byte
	pkg  []byte
	mu   sync.Mutex
	mode string // "" a new release | none | down | unsigned | slow
}

func newReleaseStandIn() *releaseStandIn {
	pub, key, _ := ed25519.GenerateKey(nil)
	r := &releaseStandIn{pub: base64.StdEncoding.EncodeToString(pub)}
	junk := make([]byte, 400<<10) // nothing a zip makes smaller, so there is something to fetch
	rnd := rand.New(rand.NewSource(73))
	for i := range junk {
		junk[i] = byte(rnd.Intn(256))
	}
	var b bytes.Buffer
	z := zip.NewWriter(&b)
	l := &osup.List{Format: osup.Format, Version: releaseStandInVersion, Date: "2026-12-26", Package: "KindleOS-" + releaseStandInVersion + ".zip", Data: dataFormat,
		Notes: []string{"KindleOS updates itself over the Wi-Fi", "The reader opens Kindle books without a lock, comics and PDF"}, Files: map[string]osup.File{}}
	for _, f := range []struct{ name, body string }{{"kindleos/bin/kosd", string(junk)}, {"kindleos/bin/start.sh", "x"}, {"kindleos/ui/index.html", "x"}, {"kindleos/ui/VERSION", releaseStandInVersion}} {
		w, _ := z.Create(f.name)
		_, _ = w.Write([]byte(f.body))
		l.Files[f.name], _ = osup.Sum(strings.NewReader(f.body))
	}
	_ = z.Close()
	sum, _ := osup.Sum(bytes.NewReader(b.Bytes()))
	l.SHA, l.Size, l.Build = sum.SHA, sum.Size, osup.Build(l.Files)
	r.raw, _ = json.Marshal(l)
	r.sig, r.pkg = osup.Sign(r.raw, key), b.Bytes()
	return r
}

func (r *releaseStandIn) set(mode string) {
	r.mu.Lock()
	r.mode = mode
	r.mu.Unlock()
}

func (r *releaseStandIn) ServeHTTP(w http.ResponseWriter, req *http.Request) {
	r.mu.Lock()
	mode := r.mode
	r.mu.Unlock()
	switch p := strings.TrimPrefix(req.URL.Path, "/releases/"); {
	case mode == "down":
		w.WriteHeader(http.StatusServiceUnavailable)
	case mode == "none":
		http.NotFound(w, req)
	case p == "latest/download/"+osup.ListName:
		_, _ = w.Write(r.raw)
	case p == "latest/download/"+osup.SigName && mode != "unsigned":
		_, _ = w.Write(r.sig)
	case p == "download/v"+releaseStandInVersion+"/KindleOS-"+releaseStandInVersion+".zip":
		w.Header().Set("Content-Length", strconv.Itoa(len(r.pkg)))
		for n := 0; n < len(r.pkg); n += 16 << 10 {
			if _, err := w.Write(r.pkg[n:min(n+16<<10, len(r.pkg))]); err != nil {
				return
			}
			if mode == "slow" {
				w.(http.Flusher).Flush()
				time.Sleep(600 * time.Millisecond) // (the Kindle takes seconds to get as far as Stop)
			}
		}
	default:
		http.NotFound(w, req)
	}
}

// updateTool puts the sandbox's updater in a state a test needs: net (as mode
// above), prev (a version before to go back to), last (how an update went:
// "failed", "back", "" none), and forgets what it had found.
func (sb *sandbox) updateTool(args map[string]any) error {
	u, k := sb.k.Update, sb.k
	mode, _ := args["net"].(string)
	sb.fix.releases.set(mode)
	dir := filepath.Join(k.swapDir(), "prev")
	_ = os.RemoveAll(k.swapDir())
	if prev, _ := args["prev"].(string); prev != "" {
		if err := os.MkdirAll(dir, 0o755); err != nil {
			return err
		}
		about, _ := json.Marshal(swapAbout{Version: prev, Build: "0123456789abcdef", Data: dataFormat, At: wall().Add(-26 * time.Hour).UnixMilli()})
		if err := os.WriteFile(filepath.Join(dir, "about.json"), about, 0o644); err != nil {
			return err
		}
		if err := os.WriteFile(filepath.Join(k.swapDir(), "state"), []byte("ok\n"), 0o644); err != nil {
			return err
		}
	}
	u.mu.Lock()
	u.kept, u.err = updateKept{}, ""
	switch last, _ := args["last"].(string); last {
	case "failed":
		u.kept.Last = &updateLast{Kind: "update", From: Version, To: releaseStandInVersion, At: wall().UnixMilli(), Why: "its pages didn’t come up"}
	case "back":
		u.kept.Last = &updateLast{OK: true, Kind: "back", From: releaseStandInVersion, To: Version, At: wall().UnixMilli()}
	}
	u.mu.Unlock()
	u.publish()
	return nil
}
