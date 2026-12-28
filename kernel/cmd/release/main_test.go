package main

import (
	"archive/zip"
	"bytes"
	"crypto/sha256"
	"encoding/base64"
	"errors"
	"fmt"
	"os"
	"os/exec"
	"path/filepath"
	"regexp"
	"strings"
	"testing"

	"github.com/AndryTheBeast/KindleOS/kernel/osup"
)

// rig is a small repo and a build that needs no compiler.
type rig struct {
	*tool
	t    *testing.T
	said strings.Builder
}

func newRig(t *testing.T) *rig {
	r := &rig{t: t}
	r.tool = &tool{repo: t.TempDir(), key: filepath.Join(t.TempDir(), "home", "release-key"), today: "2026-12-26",
		say: func(f string, a ...any) { fmt.Fprintf(&r.said, f+"\n", a...) },
		files: func(string) ([]string, error) {
			return []string{"ui/VERSION", "ui/licences.txt", "ui/js/kos.js", "store/apps/chess/app.js"}, nil
		}}
	r.put("ui/VERSION", "0.2.0-dev\n")
	r.put("ui/js/kos.js", "var KOS = {};\n  KOS.version = '0.2.0-dev';\n")
	r.put("kernel/main.go", "package main\n\n// Version is set at build time\nvar Version = \"0.2.0-dev\"\n\nfunc main() {}\n")
	r.put("ui/licences.txt", "MIT, BSD, OFL\n")
	r.put("store/apps/chess/app.js", "// chess\n")
	r.put("kernel/update.pub", "")
	r.put("CHANGELOG.md", "# What's new\n\n## 0.2.0 (26 December 2026)\n\n- **Updates** over the Wi-Fi: `Settings`\n  › About\n- Books\n\n## 0.1.0\n\n- Old\n")
	r.build = func(t *tool, version, dir string) error {
		return r.pack(dir, version, map[string]string{})
	}
	return r
}

func (r *rig) put(name, text string) {
	r.t.Helper()
	p := r.at(name)
	if err := os.MkdirAll(filepath.Dir(p), 0o755); err != nil {
		r.t.Fatal(err)
	}
	if err := os.WriteFile(p, []byte(text), 0o644); err != nil {
		r.t.Fatal(err)
	}
}

func (r *rig) get(name string) string {
	b, _ := os.ReadFile(r.at(name))
	return string(b)
}

// pack writes the zip as cmd/package does, with some of it changed.
func (r *rig) pack(dir, version string, other map[string]string) error {
	pub, err := r.pub()
	if err != nil {
		return err
	}
	in := map[string]string{
		"kindleos/bin/kosd":     "ELF " + version + " " + base64.StdEncoding.EncodeToString(pub),
		"kindleos/bin/start.sh": "#!/bin/sh\n", "kindleos/ui/VERSION": r.get("ui/VERSION"), "kindleos/ui/js/kos.js": r.get("ui/js/kos.js"),
		"kindleos/ui/index.html": "<!doctype html>", "documents/KindleOS.sh": "#!/bin/sh\n", "kindleos/README.txt": "KindleOS\n",
	}
	for n, s := range other {
		if in[n] = s; s == "" {
			delete(in, n)
		}
	}
	var b bytes.Buffer
	z := zip.NewWriter(&b)
	for n, s := range in {
		w, err := z.Create(n)
		if err != nil {
			return err
		}
		if _, err := w.Write([]byte(s)); err != nil {
			return err
		}
	}
	if err := z.Close(); err != nil {
		return err
	}
	return os.WriteFile(filepath.Join(dir, "KindleOS-"+version+".zip"), b.Bytes(), 0o644)
}

func (r *rig) must(args ...string) {
	r.t.Helper()
	if err := r.run(args); err != nil {
		r.t.Fatalf("release %v: %v", args, err)
	}
}

func (r *rig) refuses(want string, args ...string) {
	r.t.Helper()
	if err := r.run(args); err == nil || !strings.Contains(err.Error(), want) {
		r.t.Errorf("release %v: %v, want something about %q", args, err, want)
	}
}

func TestReleaseIsMadeSignedAndChecked(t *testing.T) {
	r := newRig(t)
	r.must("key")
	secret, err := os.ReadFile(r.key)
	if err != nil {
		t.Fatal(err)
	}
	seed := strings.Fields(string(secret))
	if strings.Contains(r.said.String(), seed[len(seed)-1]) {
		t.Error("the private key was said out loud")
	}
	r.must("make", "0.2.0")
	if r.get("ui/VERSION") != "0.2.0\n" || !strings.Contains(r.get("ui/js/kos.js"), "KOS.version = '0.2.0';") || !strings.Contains(r.get("kernel/main.go"), "\nvar Version = \"0.2.0\"\n") {
		t.Errorf("not stamped: %q %q %q", r.get("ui/VERSION"), r.get("ui/js/kos.js"), r.get("kernel/main.go"))
	}
	pub, _ := r.pub()
	raw, sig := []byte(r.get("dist/v0.2.0/update.json")), []byte(r.get("dist/v0.2.0/update.json.sig"))
	l, err := osup.Open(raw, sig, pub)
	if err != nil {
		t.Fatal(err)
	}
	if l.Version != "0.2.0" || l.Date != "2026-12-26" || l.Data != dataFormat || len(l.Files) != 7 || strings.Join(l.Notes, "|") != "Updates over the Wi-Fi: Settings › About|Books" {
		t.Errorf("the list: %+v", l)
	}
	if got := r.get("dist/v0.2.0/notes.md"); !strings.HasPrefix(got, "- Updates over the Wi-Fi: Settings › About\n- Books\n\n**SHA-256**\n\n") || !strings.Contains(got, "- `KindleOS-0.2.0.zip`: `"+l.SHA+"`\n") {
		t.Errorf("notes.md: %q", got)
	}
	if r.get("dist/v0.2.0/licences.txt") != "MIT, BSD, OFL\n" || !strings.Contains(r.said.String(), "dist/v0.2.0/licences.txt") {
		t.Error("the licences don't lie beside the programs")
	}
	if !strings.Contains(r.said.String(), "no report.key") {
		t.Error("nothing said about the missing report.key")
	}
	if said := r.said.String(); !strings.Contains(said, "gh release create v0.2.0") || strings.Contains(said, "/notes.md\" ") {
		t.Errorf("said: %s", said)
	}
	for _, p := range []string{"ui", "store", "dist", "kernel"} {
		_ = filepath.WalkDir(r.at(p), func(p string, d os.DirEntry, err error) error {
			if err == nil && !d.IsDir() {
				if b, _ := os.ReadFile(p); bytes.Contains(b, []byte(seed[len(seed)-1])) {
					t.Errorf("the private key is in %s", p)
				}
			}
			return nil
		})
	}
	r.must("check", r.at("dist/v0.2.0"))
	r.must("make", "0.2.0") // again: the folder is made anew
	r.refuses("older than", "make", "0.1.9")
	r.refuses("doesn't come after", "next", "0.2.0")
	r.must("next", "0.3.0")
	// the pages and a kernel built by hand (the simulator's) say the same
	if r.get("ui/VERSION") != "0.3.0-dev\n" || !strings.Contains(r.get("ui/js/kos.js"), "KOS.version = '0.3.0-dev';") || !strings.Contains(r.get("kernel/main.go"), "\nvar Version = \"0.3.0-dev\"\n") {
		t.Errorf("next: %q %q %q", r.get("ui/VERSION"), r.get("ui/js/kos.js"), r.get("kernel/main.go"))
	}
}

func TestReleaseKeyIsMadeOnce(t *testing.T) {
	r := newRig(t)
	r.must("key")
	key, pub := r.key, r.get("kernel/update.pub")
	was, _ := os.ReadFile(key)
	r.refuses("already", "key")
	if now, _ := os.ReadFile(key); !bytes.Equal(was, now) || r.get("kernel/update.pub") != pub {
		t.Error("the first key was touched")
	}
}

// The key may lie in the project, but only where git doesn't see it.
func TestReleaseKeyInTheProjectIsHiddenFromGit(t *testing.T) {
	repo, home := t.TempDir(), t.TempDir()
	if out, err := exec.Command("git", "-C", repo, "init", "-q").CombinedOutput(); err != nil {
		t.Skipf("no git here: %v %s", err, out)
	}
	if err := os.MkdirAll(filepath.Join(repo, "kernel"), 0o755); err != nil {
		t.Fatal(err)
	}
	here, there := filepath.Join(repo, "keys", "release-key"), filepath.Join(home, ".kindleos", "release-key")
	tl := &tool{repo: repo, key: keyFile(repo, home), say: func(string, ...any) {}}
	if tl.key != here {
		t.Fatalf("a new key would go to %s", tl.key)
	}
	if err := tl.run([]string{"key"}); err == nil || !strings.Contains(err.Error(), "doesn't ignore") {
		t.Fatalf("a key git can see: %v", err)
	}
	for _, p := range []string{here, filepath.Join(repo, "kernel", "update.pub")} {
		if _, err := os.Stat(p); err == nil {
			t.Fatalf("%s was made all the same", p)
		}
	}
	if err := os.WriteFile(filepath.Join(repo, ".gitignore"), []byte("/keys/\n"), 0o644); err != nil {
		t.Fatal(err)
	}
	if err := tl.run([]string{"key"}); err != nil {
		t.Fatal(err)
	}
	out, err := exec.Command("git", "-C", repo, "status", "--porcelain", "-uall").Output()
	if err != nil || strings.Contains(string(out), "release-key") || !strings.Contains(string(out), "update.pub") {
		t.Fatalf("git sees: %s %v", out, err)
	}
	// one in the home folder counts only while the project has none
	if err := os.MkdirAll(filepath.Dir(there), 0o755); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(there, []byte("x"), 0o600); err != nil {
		t.Fatal(err)
	}
	if keyFile(repo, home) != here {
		t.Error("the home folder's key is taken before the project's")
	}
	if err := os.Remove(here); err != nil {
		t.Fatal(err)
	}
	if keyFile(repo, home) != there {
		t.Error("the home folder's key isn't found")
	}
}

// The page GitHub shows: the one written for this version, filled in.
func TestReleasePage(t *testing.T) {
	r := newRig(t)
	r.must("key")
	r.put("report.key", "a key\n")
	r.put("docs/screenshots/home.png", "a picture")
	r.put("docs/releases/0.2.0.md", "**KindleOS {{version}}**\r\n<img src=\"{{files}}/docs/screenshots/home.png\">\r\n\r\n{{sha256}}\r\n")
	r.must("make", "0.2.0")
	got := r.get("dist/v0.2.0/notes.md")
	if !strings.HasPrefix(got, "**KindleOS 0.2.0**\n<img src=\"https://raw.githubusercontent.com/AndryTheBeast/KindleOS/v0.2.0/docs/screenshots/home.png\">\n\n- `") {
		t.Errorf("the page: %q", got)
	}
	ents, _ := os.ReadDir(r.at("dist/v0.2.0"))
	for _, e := range ents {
		if b, _ := os.ReadFile(r.at("dist/v0.2.0/" + e.Name())); e.Name() != "notes.md" && !strings.Contains(got, fmt.Sprintf("- `%s`: `%x`", e.Name(), sha256.Sum256(b))) {
			t.Errorf("%s has no sum, or a wrong one", e.Name())
		}
	}
	if strings.Contains(r.said.String(), "no report.key") {
		t.Error("says the report.key is missing")
	}
	for want, page := range map[string]string{
		"no place for the SHA-256": "KindleOS {{version}}\n",
		"nothing to put at":        "{{sha256}} {{support}}\n",
		"which isn't there":        "{{files}}/docs/screenshots/gone.png {{sha256}}\n",
	} {
		r.put("docs/releases/0.2.0.md", page)
		r.refuses(want, "make", "0.2.0")
	}
}

func TestReleaseRefuses(t *testing.T) {
	for _, c := range []struct {
		name, want string
		do         func(r *rig)
		args       []string
	}{
		{"nothing said", "usage", func(r *rig) {}, nil},
		{"no such word", "usage", func(r *rig) {}, []string{"publish", "0.2.0"}},
		{"not a version", "isn't a version", func(r *rig) {}, []string{"make", "0.2"}},
		{"a test version", "isn't a version", func(r *rig) {}, []string{"make", "0.2.0-dev"}},
		{"no key", "no release key", func(r *rig) { _ = os.Remove(r.key) }, []string{"make", "0.2.0"}},
		{"a broken key", "isn't a release key", func(r *rig) { _ = os.WriteFile(r.key, []byte("hello"), 0o600) }, []string{"make", "0.2.0"}},
		{"an empty key", "isn't a release key", func(r *rig) { _ = os.WriteFile(r.key, nil, 0o600) }, []string{"make", "0.2.0"}},
		{"no public half", "has no key in it", func(r *rig) { r.put("kernel/update.pub", "") }, []string{"make", "0.2.0"}},
		{"another's public half", "isn't the public half", func(r *rig) { r.put("kernel/update.pub", base64.StdEncoding.EncodeToString(make([]byte, 32))) }, []string{"make", "0.2.0"}},
		{"nothing new", "says nothing under", func(r *rig) { r.put("CHANGELOG.md", "## 0.1.0\n- Old\n") }, []string{"make", "0.2.0"}},
		{"a heading alone", "says nothing under", func(r *rig) { r.put("CHANGELOG.md", "## 0.2.0\n## 0.1.0\n- Old\n") }, []string{"make", "0.2.0"}},
		{"no changelog", "no CHANGELOG.md", func(r *rig) { _ = os.Remove(r.at("CHANGELOG.md")) }, []string{"make", "0.2.0"}},
		{"a file git doesn't know", "ui/js/secret.txt", func(r *rig) { r.put("ui/js/secret.txt", "x") }, []string{"make", "0.2.0"}},
		{"git doesn't answer", "git", func(r *rig) { r.files = func(string) ([]string, error) { return nil, errors.New("git ls-files: no") } }, []string{"make", "0.2.0"}},
		{"no version line", "no KOS.version", func(r *rig) { r.put("ui/js/kos.js", "var KOS;") }, []string{"make", "0.2.0"}},
		{"a kernel without its version", "kernel/main.go has no Version", func(r *rig) { r.put("kernel/main.go", "package main\n") }, []string{"make", "0.2.0"}},
		{"the build fails", "compiler", func(r *rig) { r.build = func(*tool, string, string) error { return errors.New("compiler") } }, []string{"make", "0.2.0"}},
		{"kosd without the key", "bin/kosd", func(r *rig) {
			r.build = func(_ *tool, v, dir string) error {
				return r.pack(dir, v, map[string]string{"kindleos/bin/kosd": "ELF " + v})
			}
		}, []string{"make", "0.2.0"}},
		{"kosd of another version", "version in it", func(r *rig) {
			r.build = func(_ *tool, v, dir string) error {
				pub, _ := r.pub()
				return r.pack(dir, v, map[string]string{"kindleos/bin/kosd": "ELF 0.1.0 " + base64.StdEncoding.EncodeToString(pub)})
			}
		}, []string{"make", "0.2.0"}},
		{"pages of another version", "ui/VERSION", func(r *rig) {
			r.build = func(_ *tool, v, dir string) error {
				return r.pack(dir, v, map[string]string{"kindleos/ui/VERSION": "0.1.0\n"})
			}
		}, []string{"make", "0.2.0"}},
		{"a file where none may be", "may not write", func(r *rig) {
			r.build = func(_ *tool, v, dir string) error {
				return r.pack(dir, v, map[string]string{"kindleos/data/notes.json": "[]"})
			}
		}, []string{"make", "0.2.0"}},
	} {
		t.Run(c.name, func(t *testing.T) {
			r := newRig(t)
			r.must("key")
			c.do(r)
			r.refuses(c.want, c.args...)
		})
	}
}

func TestReleaseCheckFindsWhatWasChanged(t *testing.T) {
	for _, c := range []struct {
		name string
		do   func(r *rig, dir string)
	}{
		{"the list", func(r *rig, dir string) {
			r.put("dist/v0.2.0/update.json", strings.Replace(r.get("dist/v0.2.0/update.json"), "Books", "Bucks", 1))
		}},
		{"the signature", func(r *rig, dir string) { r.put("dist/v0.2.0/update.json.sig", "AAAA") }},
		{"no signature", func(r *rig, dir string) { _ = os.Remove(filepath.Join(dir, osup.SigName)) }},
		{"the package", func(r *rig, dir string) {
			if err := r.pack(dir, "0.2.0", map[string]string{"kindleos/bin/start.sh": "#!/bin/sh\nrm\n"}); err != nil {
				r.t.Fatal(err)
			}
		}},
		{"no package", func(r *rig, dir string) { _ = os.Remove(filepath.Join(dir, "KindleOS-0.2.0.zip")) }},
		{"no list", func(r *rig, dir string) { _ = os.Remove(filepath.Join(dir, osup.ListName)) }},
	} {
		t.Run(c.name, func(t *testing.T) {
			r := newRig(t)
			r.must("key")
			r.must("make", "0.2.0")
			c.do(r, r.at("dist/v0.2.0"))
			if err := r.run([]string{"check", r.at("dist/v0.2.0")}); err == nil {
				t.Error("passed")
			}
		})
	}
}

// The list says how this version keeps its data: the number stands in kosd,
// and here once more, because a program can't import one.
func TestReleaseToolKnowsTheKernel(t *testing.T) {
	b, err := os.ReadFile("../../update.go")
	if err != nil {
		t.Fatal(err)
	}
	m := regexp.MustCompile(`(?m)^const dataFormat = (\d+)`).FindSubmatch(b)
	if m == nil || string(m[1]) != fmt.Sprint(dataFormat) {
		t.Errorf("update.go has dataFormat %s, the release tool %d", m, dataFormat)
	}
}
