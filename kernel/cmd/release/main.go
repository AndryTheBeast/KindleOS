// release makes a KindleOS release: the package, its signed list (osup/) and
// the computer's programs, all in dist/v<version>/, looked at once more as a
// Kindle would. It publishes nothing: it prints the command that does.
//
//	go run ./cmd/release key             once: the key every release is signed with
//	go run ./cmd/release make 0.2.0      stamps the version, builds, signs, checks
//	go run ./cmd/release next 0.3.0      afterwards: the tree goes on as 0.3.0-dev
//	go run ./cmd/release check DIR       looks at a finished folder again
//
// The private key is keys/release-key at the top of the project (or in
// ~/.kindleos/, or where KINDLEOS_RELEASE_KEY says). Git ignores that folder, and
// no key is made where git would take it along. Its public half is
// kernel/update.pub, which every kosd carries. Whoever has the private key can
// put any program on every Kindle with KindleOS: keep a copy in a safe place,
// and nowhere else. Lost, no Kindle takes an update any more without a cable.
//
// Usage: from kernel/.
package main

import (
	"archive/zip"
	"bytes"
	"crypto/ed25519"
	"encoding/base64"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"os"
	"os/exec"
	"path/filepath"
	"regexp"
	"sort"
	"strings"
	"sync"
	"time"

	"github.com/AndryTheBeast/KindleOS/kernel/osup"
	"github.com/AndryTheBeast/KindleOS/kernel/reportkey"
)

const dataFormat = 1 // as in update.go (TestReleaseToolKnowsTheKernel)

type tool struct {
	repo string // the repo's root
	key  string // the private key's file
	say  func(string, ...any)
	// the builds, apart so that a test needs no compiler
	build func(t *tool, version, dir string) error
	files func(repo string) ([]string, error) // what git knows of ui/ and store/
	today string
}

func main() {
	home, _ := os.UserHomeDir()
	t := &tool{repo: "..", key: keyFile("..", home), say: func(f string, a ...any) { fmt.Printf(f+"\n", a...) },
		build: buildAll, files: tracked, today: time.Now().Format("2006-01-02")}
	if k := os.Getenv("KINDLEOS_RELEASE_KEY"); k != "" {
		t.key = k
	}
	if err := t.run(os.Args[1:]); err != nil {
		fmt.Fprintln(os.Stderr, "release:", err)
		os.Exit(1)
	}
}

// keyFile: in the project's own keys folder, or in the home folder if only there.
func keyFile(repo, home string) string {
	here, there := filepath.Join(repo, "keys", "release-key"), filepath.Join(home, ".kindleos", "release-key")
	if _, err := os.Stat(here); err != nil {
		if _, err := os.Stat(there); err == nil {
			return there
		}
	}
	return here
}

// hidden: a key inside the project must be one git leaves alone.
func (t *tool) hidden() error {
	repo, err1 := filepath.Abs(t.repo)
	key, err2 := filepath.Abs(t.key)
	if err1 != nil || err2 != nil {
		return errors.Join(err1, err2)
	}
	if rel, err := filepath.Rel(repo, key); err != nil || rel == ".." || strings.HasPrefix(rel, ".."+string(filepath.Separator)) {
		return nil // somewhere else
	}
	if err := exec.Command("git", "-C", repo, "check-ignore", "-q", key).Run(); err != nil {
		return fmt.Errorf("git doesn't ignore %s: the private key could end up in the repo. Nothing was made.", t.key)
	}
	return nil
}

func (t *tool) run(args []string) error {
	switch {
	case len(args) == 1 && args[0] == "key":
		return t.makeKey()
	case len(args) == 2 && args[0] == "make":
		return t.make(args[1])
	case len(args) == 2 && args[0] == "next":
		if !isRelease.MatchString(args[1]) {
			return fmt.Errorf("%q isn't a version such as 0.3.0", args[1])
		}
		if have := t.version(); osup.Compare(args[1], have) <= 0 {
			return fmt.Errorf("%s doesn't come after %s", args[1], have)
		}
		return t.stamp(args[1] + "-dev")
	case len(args) == 2 && args[0] == "check":
		l, err := t.check(args[1])
		if err == nil {
			t.say("%s: KindleOS %s, %d files, signed and whole.", args[1], l.Version, len(l.Files))
		}
		return err
	}
	return errors.New("usage: release key | make 0.2.0 | next 0.3.0 | check DIR   (see the top of cmd/release/main.go)")
}

var isRelease = regexp.MustCompile(`^\d{1,4}\.\d{1,4}\.\d{1,4}$`)

func (t *tool) at(p string) string { return filepath.Join(t.repo, filepath.FromSlash(p)) }

func (t *tool) version() string {
	b, _ := os.ReadFile(t.at("ui/VERSION"))
	return strings.TrimSpace(string(b))
}

// ------------------------------------------------------------ the key

func (t *tool) makeKey() error {
	if _, err := os.Stat(t.key); err == nil {
		return fmt.Errorf("there is a key already: %s\nA second one would shut out every Kindle that has the first. Nothing was changed.", t.key)
	}
	if err := t.hidden(); err != nil {
		return err
	}
	pub, key, err := ed25519.GenerateKey(nil)
	if err != nil {
		return err
	}
	if err := os.MkdirAll(filepath.Dir(t.key), 0o700); err != nil {
		return err
	}
	text := "KindleOS release key. PRIVATE: whoever has it can put any program on every Kindle with KindleOS.\n" + base64.StdEncoding.EncodeToString(key.Seed()) + "\n"
	f, err := os.OpenFile(t.key, os.O_WRONLY|os.O_CREATE|os.O_EXCL, 0o600)
	if err != nil {
		return err
	}
	if _, err := f.WriteString(text); err != nil {
		f.Close()
		return err
	}
	if err := f.Close(); err != nil {
		return err
	}
	if err := os.WriteFile(t.at("kernel/update.pub"), []byte(base64.StdEncoding.EncodeToString(pub)+"\n"), 0o644); err != nil {
		return err
	}
	t.say("The private key is in %s\nKeep a copy of that file in a safe place (a password manager, a USB stick), and show it to nobody.", t.key)
	t.say("The public half is in kernel/update.pub: it belongs into the repo.")
	return nil
}

func (t *tool) readKey() (ed25519.PrivateKey, error) {
	b, err := os.ReadFile(t.key)
	if err != nil {
		return nil, fmt.Errorf("no release key at %s. Make it once with: go run ./cmd/release key", t.key)
	}
	var seed []byte
	if words := strings.Fields(string(b)); len(words) > 0 {
		seed, _ = base64.StdEncoding.DecodeString(words[len(words)-1])
	}
	if len(seed) != ed25519.SeedSize {
		return nil, fmt.Errorf("%s isn't a release key", t.key)
	}
	return ed25519.NewKeyFromSeed(seed), nil
}

func (t *tool) pub() ([]byte, error) {
	b, _ := os.ReadFile(t.at("kernel/update.pub"))
	pub, err := base64.StdEncoding.DecodeString(strings.TrimSpace(string(b)))
	if err != nil || len(pub) != ed25519.PublicKeySize {
		return nil, errors.New("kernel/update.pub has no key in it")
	}
	return pub, nil
}

// ------------------------------------------------------------ what's new

// notes are the points under the version's heading in CHANGELOG.md, as they
// are shown on the Kindle.
func (t *tool) notes(version string) ([]string, error) {
	b, err := os.ReadFile(t.at("CHANGELOG.md"))
	if err != nil {
		return nil, errors.New("there is no CHANGELOG.md")
	}
	var out []string
	in, found := false, false
	for _, ln := range strings.Split(strings.ReplaceAll(string(b), "\r\n", "\n"), "\n") {
		if strings.HasPrefix(ln, "## ") {
			in = strings.Fields(ln)[1] == version
			found = found || in
			continue
		}
		switch s := strings.TrimSpace(ln); {
		case !in || s == "":
		case strings.HasPrefix(ln, "- "):
			out = append(out, plain(s[2:]))
		case len(out) > 0 && strings.HasPrefix(ln, "  "): // a point goes on
			out[len(out)-1] += " " + plain(s)
		}
	}
	if !found || len(out) == 0 {
		return nil, fmt.Errorf("CHANGELOG.md says nothing under \"## %s\": write what's new, one line with \"- \" for each", version)
	}
	return out, nil
}

var marks = strings.NewReplacer("**", "", "`", "")

func plain(s string) string { return strings.TrimSpace(marks.Replace(s)) }

// ------------------------------------------------------------ the version

// stamp writes the version where the pages keep it, and where a kernel
// built by hand takes it from (kosd and kosbridge of a release get theirs
// when they are built). The simulator's kernel is built by hand: after
// "next 0.3.0" it went on saying 0.2.0-dev under pages that said 0.3.0-dev,
// and so did a report written there (seen 2026-12-26).
func (t *tool) stamp(version string) error {
	for _, w := range []struct {
		file string
		at   *regexp.Regexp
		to   string
		none string
	}{
		{"ui/js/kos.js", regexp.MustCompile(`KOS\.version = '[^']*';`), "KOS.version = '" + version + "';", "ui/js/kos.js has no KOS.version to write"},
		{"kernel/main.go", regexp.MustCompile(`(?m)^var Version = "[^"]*"$`), `var Version = "` + version + `"`, "kernel/main.go has no Version to write"},
	} {
		b, err := os.ReadFile(t.at(w.file))
		if err != nil {
			return err
		}
		if len(w.at.FindAll(b, -1)) != 1 {
			return errors.New(w.none)
		}
		if err := os.WriteFile(t.at(w.file), w.at.ReplaceAll(b, []byte(w.to)), 0o644); err != nil {
			return err
		}
	}
	if err := os.WriteFile(t.at("ui/VERSION"), []byte(version+"\n"), 0o644); err != nil {
		return err
	}
	t.say("The tree is KindleOS %s now (ui/VERSION, ui/js/kos.js, kernel/main.go).", version)
	return nil
}

// ------------------------------------------------------------ making it

func (t *tool) make(version string) error {
	if !isRelease.MatchString(version) {
		return fmt.Errorf("%q isn't a version such as 0.2.0", version)
	}
	if have := t.version(); osup.Compare(version, have) < 0 {
		return fmt.Errorf("%s is older than the tree (%s)", version, have)
	}
	key, err := t.readKey()
	if err != nil {
		return err
	}
	pub, err := t.pub()
	if err != nil {
		return err
	}
	if !bytes.Equal(pub, key.Public().(ed25519.PublicKey)) {
		return errors.New("kernel/update.pub isn't the public half of your key: no Kindle would take this release")
	}
	notes, err := t.notes(version)
	if err != nil {
		return err
	}
	if err := t.strangers(); err != nil {
		return err
	}
	if err := t.stamp(version); err != nil {
		return err
	}
	dir := t.at("dist/v" + version)
	if err := os.RemoveAll(dir); err != nil {
		return err
	}
	if err := os.MkdirAll(dir, 0o755); err != nil {
		return err
	}
	if err := t.build(t, version, dir); err != nil {
		return err
	}
	if err := t.sign(version, dir, notes, key); err != nil {
		return err
	}
	l, err := t.check(dir)
	if err != nil {
		return fmt.Errorf("what was made isn't right: %w", err)
	}
	// what the programs contain has its licences beside them
	lic, err := os.ReadFile(t.at("ui/licences.txt"))
	if err != nil {
		return err
	}
	if err := os.WriteFile(filepath.Join(dir, "licences.txt"), lic, 0o644); err != nil {
		return err
	}
	var files, names []string
	ents, err := os.ReadDir(dir)
	if err != nil {
		return err
	}
	for _, e := range ents {
		files = append(files, e.Name())
		names = append(names, `"dist/v`+version+"/"+e.Name()+`"`)
	}
	body, err := t.page(version, dir, notes, files)
	if err != nil {
		return err
	}
	if err := os.WriteFile(filepath.Join(dir, "notes.md"), []byte(body), 0o644); err != nil {
		return err
	}
	if b, err := os.ReadFile(t.at("report.key")); err != nil || len(bytes.TrimSpace(b)) == 0 {
		t.say("NOTE: there is no report.key, so Settings › Support can't send anything from this build.")
	}
	t.say("KindleOS %s is in dist/v%s: %d files for the Kindle, %.1f MB, signed.", version, version, len(l.Files), float64(l.Size)/(1<<20))
	t.say("Commit the version first, look once more for private things, then publish it with:\n\ngh release create v%s %s --title \"KindleOS %s\" --notes-file dist/v%s/notes.md\n", version, strings.Join(names, " "), version, version)
	t.say("After it: go run ./cmd/release next <the next version>")
	return nil
}

// page is what GitHub shows with the release: docs/releases/<version>.md with
// its {{version}}, {{files}} (where its pictures lie) and {{sha256}} filled in,
// or the plain points where nobody wrote one.
func (t *tool) page(version, dir string, notes, files []string) (string, error) {
	var sums strings.Builder
	for _, n := range files {
		f, err := os.Open(filepath.Join(dir, n))
		if err != nil {
			return "", err
		}
		sum, err := osup.Sum(f)
		f.Close()
		if err != nil {
			return "", err
		}
		fmt.Fprintf(&sums, "- `%s`: `%s`\n", n, sum.SHA)
	}
	b, err := os.ReadFile(t.at("docs/releases/" + version + ".md"))
	if errors.Is(err, os.ErrNotExist) {
		return "- " + strings.Join(notes, "\n- ") + "\n\n**SHA-256**\n\n" + sums.String(), nil
	}
	if err != nil {
		return "", err
	}
	s := strings.ReplaceAll(string(b), "\r\n", "\n")
	if !strings.Contains(s, "{{sha256}}") {
		return "", fmt.Errorf("docs/releases/%s.md has no place for the SHA-256 sums ({{sha256}})", version)
	}
	s = strings.NewReplacer("{{version}}", version, "{{files}}", "https://raw.githubusercontent.com/AndryTheBeast/KindleOS/v"+version,
		"{{sha256}}", strings.TrimRight(sums.String(), "\n")).Replace(s)
	if i := strings.Index(s, "{{"); i >= 0 {
		return "", fmt.Errorf("docs/releases/%s.md: nothing to put at %.30q", version, s[i:])
	}
	for _, m := range regexp.MustCompile(`/v`+regexp.QuoteMeta(version)+`/(docs/[\w./-]+)`).FindAllStringSubmatch(s, -1) {
		if _, err := os.Stat(t.at(m[1])); err != nil {
			return "", fmt.Errorf("docs/releases/%s.md shows %s, which isn't there", version, m[1])
		}
	}
	return s, nil
}

// strangers: a file that git doesn't know would go to everybody unseen.
func (t *tool) strangers() error {
	known, err := t.files(t.repo)
	if err != nil {
		return err
	}
	has := map[string]bool{}
	for _, n := range known {
		has[n] = true
	}
	var odd []string
	for _, top := range []string{"ui", "store/apps", "store/shots"} {
		_ = filepath.WalkDir(t.at(top), func(p string, d os.DirEntry, err error) error {
			if err != nil || d.IsDir() {
				return nil
			}
			rel, _ := filepath.Rel(t.repo, p)
			if rel = filepath.ToSlash(rel); rel != "ui/token.js" && !has[rel] {
				odd = append(odd, rel)
			}
			return nil
		})
	}
	if len(odd) > 0 {
		sort.Strings(odd)
		return fmt.Errorf("git doesn't know these files, and they would be in the package:\n  %s", strings.Join(odd, "\n  "))
	}
	return nil
}

func tracked(repo string) ([]string, error) {
	b, err := exec.Command("git", "-C", repo, "ls-files", "-z", "--", "ui", "store").Output()
	if err != nil {
		return nil, fmt.Errorf("git ls-files: %w", err)
	}
	return strings.Split(strings.TrimRight(string(b), "\x00"), "\x00"), nil
}

// sign writes the list of what is in the package, and its signature.
func (t *tool) sign(version, dir string, notes []string, key ed25519.PrivateKey) error {
	name := "KindleOS-" + version + ".zip"
	f, err := os.Open(filepath.Join(dir, name))
	if err != nil {
		return err
	}
	defer f.Close()
	sum, err := osup.Sum(f)
	if err != nil {
		return err
	}
	l := &osup.List{Format: osup.Format, Version: version, Date: t.today, Notes: notes, Package: name, SHA: sum.SHA, Size: sum.Size, Data: dataFormat, Files: map[string]osup.File{}}
	zr, err := zip.OpenReader(filepath.Join(dir, name))
	if err != nil {
		return err
	}
	defer zr.Close()
	for _, z := range zr.File {
		if l.Files[z.Name], err = sumOf(z); err != nil {
			return err
		}
	}
	l.Build = osup.Build(l.Files)
	if err := l.Check(); err != nil {
		return err
	}
	raw, err := json.MarshalIndent(l, "", " ")
	if err != nil {
		return err
	}
	raw = append(raw, '\n')
	if err := os.WriteFile(filepath.Join(dir, osup.ListName), raw, 0o644); err != nil {
		return err
	}
	return os.WriteFile(filepath.Join(dir, osup.SigName), osup.Sign(raw, key), 0o644)
}

func sumOf(z *zip.File) (osup.File, error) {
	r, err := z.Open()
	if err != nil {
		return osup.File{}, err
	}
	defer r.Close()
	return osup.Sum(r)
}

// check goes through a finished folder as a Kindle does: signature, list,
// package, every file in it; and that the version is the same everywhere.
func (t *tool) check(dir string) (*osup.List, error) {
	pub, err := t.pub()
	if err != nil {
		return nil, err
	}
	raw, err := os.ReadFile(filepath.Join(dir, osup.ListName))
	if err != nil {
		return nil, err
	}
	sig, err := os.ReadFile(filepath.Join(dir, osup.SigName))
	if err != nil {
		return nil, err
	}
	l, err := osup.Open(raw, sig, pub)
	if err != nil {
		return nil, err
	}
	f, err := os.Open(filepath.Join(dir, l.Package))
	if err != nil {
		return nil, err
	}
	defer f.Close()
	if sum, err := osup.Sum(f); err != nil || sum.SHA != l.SHA || sum.Size != l.Size {
		return nil, fmt.Errorf("%s isn't the package the list speaks of", l.Package)
	}
	zr, err := zip.OpenReader(filepath.Join(dir, l.Package))
	if err != nil {
		return nil, err
	}
	defer zr.Close()
	seen := map[string][]byte{}
	for _, z := range zr.File {
		want, ok := l.Files[z.Name]
		if !ok {
			return nil, fmt.Errorf("%s is in the package and not in the list", z.Name)
		}
		if sum, err := sumOf(z); err != nil || sum != want {
			return nil, fmt.Errorf("%s isn't what the list says", z.Name)
		}
		seen[z.Name] = nil
		switch z.Name {
		case "kindleos/bin/kosd", "kindleos/ui/VERSION", "kindleos/ui/js/kos.js":
			r, err := z.Open()
			if err != nil {
				return nil, err
			}
			b, err := io.ReadAll(r)
			r.Close()
			if err != nil {
				return nil, err
			}
			seen[z.Name] = b
		}
	}
	for n := range l.Files {
		if _, ok := seen[n]; !ok {
			return nil, fmt.Errorf("%s is in the list and not in the package", n)
		}
	}
	for n, want := range map[string]string{"kindleos/ui/VERSION": l.Version + "\n", "kindleos/ui/js/kos.js": "KOS.version = '" + l.Version + "';", "kindleos/bin/kosd": base64.StdEncoding.EncodeToString(pub)} {
		if !bytes.Contains(seen[n], []byte(want)) {
			return nil, fmt.Errorf("%s doesn't have the version or the key it should (%s)", n, strings.TrimSpace(want))
		}
	}
	if !bytes.Contains(seen["kindleos/bin/kosd"], []byte(l.Version)) {
		return nil, errors.New("kosd doesn't have the version in it")
	}
	return l, nil
}

// ------------------------------------------------------------ building

// computers are kosbridge's files, one for each system (bridge/cmd/pack makes
// them, and says the same names).
var computers = []string{"kosbridge-windows.exe", "kosbridge-macos.zip", "kosbridge-linux-amd64.tar.gz", "kosbridge-linux-arm64.tar.gz"}

func buildAll(t *tool, version, dir string) error {
	abs, err := filepath.Abs(dir)
	if err != nil {
		return err
	}
	goBuild := func(in, out, goos, goarch string, more ...string) error {
		cmd := exec.Command("go", "build", "-trimpath", "-ldflags", "-s -w -X main.Version="+version+" -X main.reportKey="+reportkey.File(t.at("report.key")), "-o", out, ".")
		cmd.Dir = t.at(in)
		cmd.Env = append(append(os.Environ(), "GOOS="+goos, "GOARCH="+goarch, "CGO_ENABLED=0"), more...)
		if b, err := cmd.CombinedOutput(); err != nil {
			return fmt.Errorf("%s for %s/%s: %w\n%s", in, goos, goarch, err, b)
		}
		return nil
	}
	tmp, err := os.MkdirTemp("", "kindleos-release-")
	if err != nil {
		return err
	}
	defer os.RemoveAll(tmp)
	t.say("Building kosd, and kosbridge for the computer…")
	kosd := filepath.Join(tmp, "kosd")
	jobs := []func() error{
		func() error { return goBuild("kernel", kosd, "linux", "arm", "GOARM=7") },
		func() error {
			cmd := exec.Command("go", "run", "./cmd/pack", "-version", version, "-out", abs)
			cmd.Dir = t.at("bridge")
			if b, err := cmd.CombinedOutput(); err != nil {
				return fmt.Errorf("kosbridge: %w\n%s", err, b)
			}
			return nil
		},
	}
	errs := make([]error, len(jobs))
	var wg sync.WaitGroup
	for i, j := range jobs {
		wg.Add(1)
		go func() {
			defer wg.Done()
			errs[i] = j()
		}()
	}
	wg.Wait()
	if err := errors.Join(errs...); err != nil {
		return err
	}
	cmd := exec.Command("go", "run", "./cmd/package", "-kosd", kosd, "-out", filepath.Join(abs, "KindleOS-"+version+".zip"))
	cmd.Dir = t.at("kernel")
	b, err := cmd.CombinedOutput()
	if err != nil {
		return fmt.Errorf("package: %w\n%s", err, b)
	}
	t.say("%s", strings.TrimSpace(string(b)))
	return nil
}
