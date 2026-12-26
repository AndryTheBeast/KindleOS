// Package osup is the list that lies beside each KindleOS release: which
// version it is, what's new, and the size and SHA-256 of every file. kosd
// installs only what a list signed with the release key says (kernel/update.go),
// and the release tool writes and signs it (kernel/cmd/release).
//
// The signature is over the list's bytes as they are, in a file of its own
// (update.json.sig, base64). kosd runs as root, so a hash that lies beside a
// file proves nothing: whoever can change the one can change the other.
package osup

import (
	"crypto/ed25519"
	"crypto/sha256"
	"encoding/base64"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"path"
	"regexp"
	"sort"
	"strconv"
	"strings"
)

const (
	Format   = 1
	ListName = "update.json"
	SigName  = "update.json.sig"
	MaxList  = 2 << 20  // the list itself
	MaxSize  = 80 << 20 // a package
	MaxFiles = 5000
	maxWhole = 300 << 20 // all of it unpacked
)

type File struct {
	SHA  string `json:"sha"`
	Size int64  `json:"size"`
}

type List struct {
	Format  int      `json:"format"`
	Version string   `json:"version"`
	Date    string   `json:"date"`
	Notes   []string `json:"notes"`
	Package string   `json:"package"` // the zip's name, beside the list
	SHA     string   `json:"sha"`
	Size    int64    `json:"size"`
	After   string   `json:"after,omitempty"` // the oldest version it may follow
	Data    int      `json:"data"`            // how it keeps its data (kosd's dataFormat)
	Build   string   `json:"build"`
	// every file of the package by its place on the Kindle's drive:
	// kindleos/…, extensions/kindleos/…, documents/KindleOS.sh
	Files map[string]File `json:"files"`
}

var (
	ErrSignature = errors.New("the signature is wrong")
	ErrList      = errors.New("the list is damaged")
)

var (
	isVersion = regexp.MustCompile(`^\d{1,4}\.\d{1,4}\.\d{1,4}(-[0-9A-Za-z.]{1,20})?$`)
	isSHA     = regexp.MustCompile(`^[0-9a-f]{64}$`)
	isDate    = regexp.MustCompile(`^\d{4}-\d{2}-\d{2}$`)
	isPackage = regexp.MustCompile(`^KindleOS-[0-9A-Za-z.-]{1,40}\.zip$`)
	isPart    = regexp.MustCompile(`^[0-9A-Za-z_@+][0-9A-Za-z._@+ -]*$`)
)

// PathOK: a place an update may write or take away. Nothing else outside
// kindleos/ is ever touched, and in it only the program, never the owner's
// things (data, config, apps, backups, packs) or the shell's key.
func PathOK(name string) bool {
	if len(name) > 200 || path.Clean(name) != name || strings.HasPrefix(name, "/") {
		return false
	}
	parts := strings.Split(name, "/")
	for _, p := range parts {
		if !isPart.MatchString(p) || strings.HasSuffix(p, " ") || strings.HasSuffix(p, ".") {
			return false
		}
	}
	switch {
	case name == "documents/KindleOS.sh", name == "kindleos/README.txt":
		return true
	case strings.HasPrefix(name, "extensions/kindleos/"):
		return len(parts) == 3
	case strings.HasPrefix(name, "kindleos/"):
		return len(parts) > 2 && (parts[1] == "ui" || parts[1] == "bin" || parts[1] == "store") && parts[len(parts)-1] != "token.js"
	}
	return false
}

// Open checks the signature and then the list itself.
func Open(raw, sig, pub []byte) (*List, error) {
	if len(pub) != ed25519.PublicKeySize {
		return nil, errors.New("there is no release key in this build")
	}
	s, err := base64.StdEncoding.DecodeString(strings.TrimSpace(string(sig)))
	if err != nil || len(s) != ed25519.SignatureSize || !ed25519.Verify(pub, raw, s) {
		return nil, ErrSignature
	}
	var l List
	if json.Unmarshal(raw, &l) != nil {
		return nil, ErrList
	}
	if err := l.Check(); err != nil {
		return nil, err
	}
	return &l, nil
}

// Check says what is wrong with a list, before it is signed and after.
func (l *List) Check() error {
	switch {
	case l.Format != Format:
		return fmt.Errorf("the list is of a kind this version doesn’t know (%d)", l.Format)
	case !isVersion.MatchString(l.Version), l.After != "" && !isVersion.MatchString(l.After), !isDate.MatchString(l.Date),
		!isPackage.MatchString(l.Package), !isSHA.MatchString(l.SHA), l.Size <= 0, l.Size > MaxSize,
		l.Data < 1, len(l.Notes) > 60, len(l.Files) == 0, len(l.Files) > MaxFiles:
		return ErrList
	}
	for _, n := range l.Notes {
		if strings.TrimSpace(n) == "" || len(n) > 600 {
			return ErrList
		}
	}
	var whole int64
	low := map[string]bool{} // the Kindle's drive knows no capitals
	for name, f := range l.Files {
		if !PathOK(name) {
			return fmt.Errorf("the list has a file it may not write: %q", name)
		}
		if !isSHA.MatchString(f.SHA) || f.Size < 0 {
			return ErrList
		}
		if low[strings.ToLower(name)] {
			return fmt.Errorf("the list has a file twice: %q", name)
		}
		low[strings.ToLower(name)] = true
		if whole += f.Size; whole > maxWhole {
			return ErrList
		}
	}
	for _, need := range []string{"kindleos/bin/kosd", "kindleos/bin/start.sh", "kindleos/ui/index.html", "kindleos/ui/VERSION"} {
		if l.Files[need].Size == 0 {
			return fmt.Errorf("the list has no %s", need)
		}
	}
	if l.Build != Build(l.Files) {
		return ErrList
	}
	return nil
}

// Build is the short name of a build: the same for the same program, however
// it came to the Kindle (kosbridge reckons it like this too, bridge/lab.go).
func Build(files map[string]File) string {
	var names []string
	for n := range files {
		if p := strings.TrimPrefix(n, "kindleos/"); p != n && strings.Contains(p, "/") {
			names = append(names, p)
		}
	}
	sort.Strings(names)
	h := sha256.New()
	for _, n := range names {
		fmt.Fprintf(h, "%s %s\n", n, files["kindleos/"+n].SHA)
	}
	return hex.EncodeToString(h.Sum(nil))[:16]
}

// Sum reads r to its end: its SHA-256 and its size.
func Sum(r io.Reader) (File, error) {
	h := sha256.New()
	n, err := io.Copy(h, r)
	return File{SHA: hex.EncodeToString(h.Sum(nil)), Size: n}, err
}

// Compare: is version a older (-1) or newer (1) than b? A test build
// ("0.2.0-dev") comes before its release.
func Compare(a, b string) int {
	na, ra, _ := strings.Cut(a, "-")
	nb, rb, _ := strings.Cut(b, "-")
	pa, pb := strings.Split(na, "."), strings.Split(nb, ".")
	for i := 0; i < 3; i++ {
		var x, y int
		if i < len(pa) {
			x, _ = strconv.Atoi(pa[i])
		}
		if i < len(pb) {
			y, _ = strconv.Atoi(pb[i])
		}
		if x != y {
			if x < y {
				return -1
			}
			return 1
		}
	}
	switch {
	case ra == rb:
		return 0
	case ra == "":
		return 1
	case rb == "":
		return -1
	}
	return strings.Compare(ra, rb)
}

// Sign gives the signature's file.
func Sign(raw []byte, key ed25519.PrivateKey) []byte {
	return []byte(base64.StdEncoding.EncodeToString(ed25519.Sign(key, raw)) + "\n")
}
