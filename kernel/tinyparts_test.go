package main

import (
	"bytes"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"testing"
	"time"
)

// A branch on GitHub takes no file of 100 MB, and a speaking model is larger:
// its list names parts, and the Kindle joins them. The server here also does
// what a bad line does: it drops in the middle of a part, gives a part only
// whole, has one part no more, gives two in each other's place, or one that
// is shorter than the list says.
func TestTinyParts(t *testing.T) {
	k := tinyKernel(t, false)
	in := &tinyStandIn{}
	in.make()
	file := in.files["made-up-talk.ktm"]
	n := len(file)
	cuts := [][2]int{{0, n / 3}, {n / 3, 2 * n / 3}, {2 * n / 3, n}}
	sum := func(b []byte) string { h := sha256.Sum256(b); return hex.EncodeToString(h[:]) }

	type part = map[string]any
	parts := func() []part {
		var out []part
		for i, c := range cuts {
			out = append(out, part{"size": c[1] - c[0], "download": fmt.Sprintf("talk.ktm.%d", i+1)})
		}
		return out
	}
	model := func(id string, size int, sha string, p []part) map[string]any {
		return map[string]any{"id": id, "kind": "talk", "name": id, "size": size, "sha256": sha, "parts": p}
	}
	list := []map[string]any{model("whole", n, sum(file), parts())}
	var mu sync.Mutex
	how, asked := "", []string{}
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		mu.Lock()
		defer mu.Unlock()
		name := r.URL.Path[strings.LastIndexByte(r.URL.Path, '/')+1:]
		if name == "models.json" {
			_ = json.NewEncoder(w).Encode(map[string]any{"models": list})
			return
		}
		asked = append(asked, name+" "+r.Header.Get("Range"))
		var i int
		if c, _ := fmt.Sscanf(name, "talk.ktm.%d", &i); c != 1 || i < 1 || i > 3 || how == "third gone" && i == 3 {
			http.NotFound(w, r)
			return
		}
		b := file[cuts[i-1][0]:cuts[i-1][1]]
		if how == "short" && i == 2 {
			b = b[:len(b)-7]
		}
		if (how == "drops" || how == "drops, only whole") && i == 2 && len(asked) == 2 { // half of the second, and the line is gone
			w.Header().Set("Content-Length", fmt.Sprint(len(b)))
			_, _ = w.Write(b[:len(b)/2])
			w.(http.Flusher).Flush()
			panic(http.ErrAbortHandler)
		}
		if how == "drops, only whole" {
			r.Header.Del("Range")
		}
		http.ServeContent(w, r, name, time.Time{}, bytes.NewReader(b))
	}))
	defer srv.Close()
	_ = k.Settings.Merge(map[string]any{"ai": map[string]any{"catalog": srv.URL + "/models.json"}})

	// get asks for one and waits for its end: the file as it came, or the words of the failure
	get := func(id, as string) ([]byte, string) {
		t.Helper()
		mu.Lock()
		how, asked = as, []string{}
		mu.Unlock()
		_ = os.Remove(filepath.Join(k.tinyDir(), id+".ktm"))
		if _, err := k.Tiny.offers(true); err != nil {
			t.Fatal(err)
		}
		if _, err := k.Tiny.get(id); err != nil {
			t.Fatalf("%s: %v", as, err)
		}
		last := int64(0)
		for end := time.Now().Add(60 * time.Second); time.Now().Before(end); time.Sleep(5 * time.Millisecond) {
			jobs := k.Tiny.jobList()
			if len(jobs) == 0 {
				b, err := os.ReadFile(filepath.Join(k.tinyDir(), id+".ktm"))
				if err != nil {
					t.Fatalf("%s: it ended and there is no file: %v", as, err)
				}
				return b, ""
			}
			if jobs[0].State == "failed" {
				k.Tiny.stopGet(id)
				return nil, jobs[0].Error
			}
			if jobs[0].Total != int64(n) || jobs[0].Done > int64(n) {
				t.Errorf("%s: it says %d of %d, and the whole has %d", as, jobs[0].Done, jobs[0].Total, n)
			}
			if as == "" && jobs[0].Done < last {
				t.Errorf("it went back from %d to %d", last, jobs[0].Done)
			}
			last = jobs[0].Done
		}
		t.Fatalf("%s: it never ended", as)
		return nil, ""
	}
	nothingLeft := func(what string) {
		t.Helper()
		if left, _ := os.ReadDir(k.tinyDir()); len(left) != 0 {
			t.Errorf("%s: packs/ai holds %v", what, left)
		}
	}

	// the parts, in their order, are the file
	if b, bad := get("whole", ""); !bytes.Equal(b, file) {
		t.Errorf("the parts joined: %d of %d bytes, %q", len(b), n, bad)
	}
	if strings.Join(asked, "|") != "talk.ktm.1 |talk.ktm.2 |talk.ktm.3 " {
		t.Errorf("asked for: %q", asked)
	}
	// the line drops in the middle of the second: it goes on there, and the first is not fetched again
	if b, bad := get("whole", "drops"); !bytes.Equal(b, file) {
		t.Errorf("after a drop: %d of %d bytes, %q", len(b), n, bad)
	}
	if len(asked) != 4 || !strings.HasPrefix(asked[2], "talk.ktm.2 bytes=") || strings.HasSuffix(asked[2], "bytes=0-") {
		t.Errorf("after a drop it asked for %q", asked)
	}
	// and with a server that gives a part only whole: that part anew, what stands before it stays
	if b, bad := get("whole", "drops, only whole"); !bytes.Equal(b, file) {
		t.Errorf("a part anew: %d of %d bytes, %q", len(b), n, bad)
	}
	if len(asked) != 4 {
		t.Errorf("a part anew: it asked for %q", asked)
	}
	_ = os.Remove(filepath.Join(k.tinyDir(), "whole.ktm"))
	// what goes wrong leaves nothing behind
	if _, bad := get("whole", "third gone"); !strings.Contains(bad, "404") {
		t.Errorf("a part that is gone: %q", bad)
	}
	nothingLeft("a part that is gone")
	if _, bad := get("whole", "short"); !strings.Contains(bad, "damaged on the way") {
		t.Errorf("a part that is too short: %q", bad)
	}
	if len(asked) != 2 {
		t.Errorf("after a short part it went on: %q", asked)
	}
	nothingLeft("a part that is too short")

	// a list with parts that make no whole
	turned, short, many := parts(), parts(), []part{}
	turned[0], turned[1] = turned[1], turned[0]
	short[2]["size"] = 5
	for i := 0; i < 65; i++ {
		many = append(many, part{"size": 1, "download": "talk.ktm.1"})
	}
	ours, none, naught := parts(), parts(), parts()
	ours[1]["download"] = "file:///etc/passwd"
	none[1]["download"] = ""
	naught[0]["size"], naught[1]["size"] = 0, 2*n/3
	mu.Lock()
	list = append(list, model("turned", n, sum(file), turned), model("short", n, sum(file), short), model("many", 65, sum(file), many),
		model("ours", n, sum(file), ours), model("none", n, sum(file), none), model("naught", n, sum(file), naught))
	mu.Unlock()
	offers, err := k.Tiny.offers(true)
	names := []string{}
	for _, o := range offers {
		names = append(names, o.ID)
	}
	if err != nil || strings.Join(names, " ") != "whole turned" {
		t.Errorf("the list: %v, %v", names, err)
	}
	// (two parts in each other's place: only the whole's checksum can tell)
	if _, bad := get("turned", ""); !strings.Contains(bad, "damaged on the way") {
		t.Errorf("two parts turned round: %q", bad)
	}
	nothingLeft("two parts turned round")
}
