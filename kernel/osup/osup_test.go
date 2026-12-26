package osup

import (
	"crypto/ed25519"
	"encoding/base64"
	"encoding/json"
	"strings"
	"testing"
)

func good() *List {
	sha := strings.Repeat("ab", 32)
	l := &List{Format: 1, Version: "0.2.0", Date: "2026-12-26", Notes: []string{"New things"}, Package: "KindleOS-0.2.0.zip", SHA: sha, Size: 100, Data: 1,
		Files: map[string]File{"kindleos/bin/kosd": {sha, 10}, "kindleos/bin/start.sh": {sha, 10}, "kindleos/ui/index.html": {sha, 10}, "kindleos/ui/VERSION": {sha, 6},
			"documents/KindleOS.sh": {sha, 5}, "extensions/kindleos/menu.json": {sha, 5}, "kindleos/README.txt": {sha, 5}}}
	l.Build = Build(l.Files)
	return l
}

func signed(t *testing.T, v any) (raw, sig []byte, pub ed25519.PublicKey) {
	t.Helper()
	pub, key, err := ed25519.GenerateKey(nil)
	if err != nil {
		t.Fatal(err)
	}
	raw, _ = json.Marshal(v)
	return raw, Sign(raw, key), pub
}

func TestOnlyWhatIsSigned(t *testing.T) {
	raw, sig, pub := signed(t, good())
	l, err := Open(raw, sig, pub)
	if err != nil || l.Version != "0.2.0" || len(l.Files) != 7 {
		t.Fatal(l, err)
	}
	_, other, _ := signed(t, good()) // somebody else's key
	turned := append([]byte(nil), raw...)
	turned[len(turned)/2] ^= 1
	for name, c := range map[string]struct{ raw, sig, pub []byte }{
		"another key": {raw, other, pub}, "a changed byte": {turned, sig, pub}, "one byte more": {append(append([]byte(nil), raw...), ' '), sig, pub},
		"no signature": {raw, nil, pub}, "rubbish": {raw, []byte("not base64 !"), pub}, "short": {raw, []byte(base64.StdEncoding.EncodeToString([]byte("x"))), pub},
		"an empty list": {nil, sig, pub},
	} {
		if l, err := Open(c.raw, c.sig, c.pub); l != nil || err != ErrSignature {
			t.Errorf("%s: %v %v", name, l, err)
		}
	}
	for _, pub := range [][]byte{nil, {}, pub[:31]} {
		if l, err := Open(raw, sig, pub); l != nil || err == nil {
			t.Errorf("a key of %d bytes: %v", len(pub), err)
		}
	}
	// signed, and still not a list
	for _, v := range []any{"x", 5, []int{1}, map[string]any{"files": "x"}, nil} {
		raw, sig, pub := signed(t, v)
		if l, err := Open(raw, sig, pub); l != nil || err == nil {
			t.Errorf("%v taken for a list", v)
		}
	}
}

func TestListCheck(t *testing.T) {
	if err := good().Check(); err != nil {
		t.Fatal(err)
	}
	sha := strings.Repeat("ab", 32)
	for name, spoil := range map[string]func(l *List){
		"another format":  func(l *List) { l.Format = 2 },
		"no version":      func(l *List) { l.Version = "" },
		"odd version":     func(l *List) { l.Version = "0.2.0/../../x" },
		"odd after":       func(l *List) { l.After = "last" },
		"no date":         func(l *List) { l.Date = "yesterday" },
		"package a path":  func(l *List) { l.Package = "../KindleOS-1.zip" },
		"no hash":         func(l *List) { l.SHA = "" },
		"capital hash":    func(l *List) { l.SHA = strings.ToUpper(sha) },
		"no size":         func(l *List) { l.Size = 0 },
		"below nothing":   func(l *List) { l.Size = -1 },
		"too large":       func(l *List) { l.Size = MaxSize + 1 },
		"no data format":  func(l *List) { l.Data = 0 },
		"an empty note":   func(l *List) { l.Notes = []string{" "} },
		"a novel":         func(l *List) { l.Notes = []string{strings.Repeat("x", 601)} },
		"too many notes":  func(l *List) { l.Notes = make([]string, 61) },
		"no files":        func(l *List) { l.Files = nil },
		"no kosd":         func(l *List) { delete(l.Files, "kindleos/bin/kosd") },
		"an empty kosd":   func(l *List) { l.Files["kindleos/bin/kosd"] = File{sha, 0} },
		"no page":         func(l *List) { delete(l.Files, "kindleos/ui/index.html") },
		"the user's data": func(l *List) { l.Files["kindleos/data/x.json"] = File{sha, 1} },
		"one twice":       func(l *List) { l.Files["kindleos/ui/Index.html"] = File{sha, 1} },
		"file below zero": func(l *List) { l.Files["kindleos/ui/a.js"] = File{sha, -1} },
		"file no hash":    func(l *List) { l.Files["kindleos/ui/a.js"] = File{"", 1} },
		"it all too much": func(l *List) { l.Files["kindleos/ui/a.js"] = File{sha, maxWhole} },
	} {
		l := good()
		spoil(l)
		if strings.HasPrefix(name, "one") || strings.HasPrefix(name, "no ") {
			l.Build = Build(l.Files)
		}
		if l.Check() == nil {
			t.Errorf("%s passes", name)
		}
	}
	l := good()
	l.Build = "0000000000000000"
	if l.Check() == nil {
		t.Error("a build that isn’t these files passes")
	}
}

func TestPathOK(t *testing.T) {
	for name, ok := range map[string]bool{
		"kindleos/ui/index.html": true, "kindleos/bin/kosd": true, "kindleos/store/apps/x/app.js": true, "kindleos/ui/js/apps/a-b_c.d.js": true,
		"kindleos/README.txt": true, "documents/KindleOS.sh": true, "extensions/kindleos/menu.json": true,
		"kindleos/ui/token.js": false, "kindleos/ui/js/token.js": false, "kindleos/config/settings.json": false, "kindleos/data/x": false, "kindleos/BUILD": false,
		"kindleos/apps/x/app.js": false, "kindleos/ui": false, "kindleos/ui/": false, "kindleos/ui/../config/x": false, "kindleos/ui/./x": false, "kindleos//ui/x": false,
		"/kindleos/ui/x": false, "../kindleos/ui/x": false, "documents/My book.azw3": false, "documents/kindleos.sh": false, "extensions/other/x": false,
		"extensions/kindleos/a/b": false, "koreader/reader.lua": false, "kindleos\\ui\\x": false, "kindleos/ui/a\nb": false, "kindleos/ui/$(x)": false, "kindleos/ui/a'b": false,
		"kindleos/ui/-x": false, "kindleos/ui/.x": false, "kindleos/ui/x.": false, "kindleos/ui/x ": false, "": false, ".": false, "kindleos/ui/" + strings.Repeat("a", 200): false,
	} {
		if PathOK(name) != ok {
			t.Errorf("%q: %v", name, !ok)
		}
	}
}

func TestCompare(t *testing.T) {
	row := []string{"0.1.0-dev", "0.1.0", "0.1.1", "0.2.0-dev", "0.2.0-rc", "0.2.0", "0.10.0", "1.0.0", "1.0.10"}
	for i, a := range row {
		for j, b := range row {
			want := 0
			if i < j {
				want = -1
			} else if i > j {
				want = 1
			}
			if got := Compare(a, b); got != want {
				t.Errorf("%s and %s: %d", a, b, got)
			}
		}
	}
	if Compare("", "0.1.0") != -1 || Compare("x", "0.0.0") != 0 || Compare("1", "1.0.0") != 0 {
		t.Error("odd versions")
	}
}

func TestSum(t *testing.T) {
	f, err := Sum(strings.NewReader("abc"))
	if err != nil || f.Size != 3 || f.SHA != "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad" {
		t.Fatal(f, err)
	}
}

func FuzzOpen(f *testing.F) {
	raw, _ := json.Marshal(good())
	f.Add(raw)
	f.Fuzz(func(t *testing.T, raw []byte) {
		var l List
		if json.Unmarshal(raw, &l) == nil && l.Check() == nil {
			for n := range l.Files {
				if !PathOK(n) {
					t.Fatal(n)
				}
			}
		}
	})
}
