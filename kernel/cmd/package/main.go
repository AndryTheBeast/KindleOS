// package builds the installable KindleOS zip. Unzip it onto the root of the
// Kindle's USB drive:
//
//	kindleos/            kernel (bin/kosd), scripts, the shell (ui/)
//	extensions/kindleos  KUAL menu
//	documents/KindleOS.sh  Library launcher (scriptlet with a cover)
//
// Usage (from kernel/): go run ./cmd/package -kosd kosd-arm -out ../dist/KindleOS.zip
package main

import (
	"archive/zip"
	"encoding/base64"
	"flag"
	"fmt"
	"io/fs"
	"os"
	"path/filepath"
	"strings"
	"time"
)

func main() {
	repo := flag.String("repo", "..", "KindleOS repository root")
	kosd := flag.String("kosd", "kosd-arm", "linux/arm kosd binary")
	out := flag.String("out", "../dist/KindleOS.zip", "zip to write")
	flag.Parse()

	version := strings.TrimSpace(read(filepath.Join(*repo, "ui", "VERSION")))
	if err := os.MkdirAll(filepath.Dir(*out), 0o755); err != nil {
		fail(err)
	}
	f, err := os.Create(*out)
	if err != nil {
		fail(err)
	}
	defer f.Close()
	z := zip.NewWriter(f)

	add := func(name string, data []byte, mode os.FileMode) {
		h := &zip.FileHeader{Name: name, Method: zip.Deflate, Modified: time.Now()}
		h.SetMode(mode)
		w, err := z.CreateHeader(h)
		if err != nil {
			fail(err)
		}
		if _, err := w.Write(data); err != nil {
			fail(err)
		}
	}
	// Shell scripts must have LF line endings or busybox sh fails.
	script := func(b []byte) []byte { return []byte(strings.ReplaceAll(string(b), "\r\n", "\n")) }

	add("kindleos/bin/kosd", readB(*kosd), 0o755)
	for _, s := range []string{"start.sh", "stop.sh", "autostart.sh", "boot.sh", "stock.sh"} {
		add("kindleos/bin/"+s, script(readB(filepath.Join(*repo, "device", "kindleos", "bin", s))), 0o755)
	}
	for _, s := range []string{"config.xml", "menu.json"} {
		add("extensions/kindleos/"+s, readB(filepath.Join(*repo, "device", "extensions", "kindleos", s)), 0o644)
	}

	// The shell
	uiDir := filepath.Join(*repo, "ui")
	n := 0
	_ = filepath.WalkDir(uiDir, func(p string, d fs.DirEntry, err error) error {
		if err != nil || d.IsDir() {
			return err
		}
		rel, _ := filepath.Rel(uiDir, p)
		rel = filepath.ToSlash(rel)
		if rel == "token.js" {
			return nil // generated on the device
		}
		add("kindleos/ui/"+rel, readB(p), 0o644)
		n++
		return nil
	})

	// The first-party Store apps' sources, read only by the Self-test: its
	// sandbox Store offers them, so every Store app suite runs on the Kindle
	// as in the simulator, whatever the user has installed. The real Store
	// still installs from its registry online.
	storeDir := filepath.Join(*repo, "store")
	add("kindleos/store/registry.json", readB(filepath.Join(storeDir, "registry.json")), 0o644)
	// Their pages' pictures too: our own apps' pages have them without Wi‑Fi
	// (storeshots.go, localShot).
	for _, sub := range []string{"apps", "shots"} {
		_ = filepath.WalkDir(filepath.Join(storeDir, sub), func(p string, d fs.DirEntry, err error) error {
			if err != nil || d.IsDir() {
				return err
			}
			rel, _ := filepath.Rel(storeDir, p)
			add("kindleos/store/"+filepath.ToSlash(rel), readB(p), 0o644)
			return nil
		})
	}

	// Library launcher with the cover as its icon.
	cover := base64.StdEncoding.EncodeToString(readB(filepath.Join(uiDir, "img", "cover.png")))
	scriptlet := "#!/bin/sh\n" +
		"# Name: KindleOS\n" +
		"# Author: AndryTheBeast\n" +
		"# Icon: data:image/png;base64," + cover + "\n" +
		"# DontUseFBInk\n" +
		// No version here: the Kindle's Library looks at a file anew when it
		// changes, and an update would then change this one each time.
		"# Opens KindleOS on top of the Kindle UI.\n" +
		"[ -x /mnt/us/kindleos/bin/start.sh ] || chmod +x /mnt/us/kindleos/bin/*.sh /mnt/us/kindleos/bin/kosd\n" +
		"/mnt/us/kindleos/bin/start.sh\n"
	add("documents/KindleOS.sh", []byte(scriptlet), 0o755)

	add("kindleos/README.txt", []byte("KindleOS "+version+"\nhttps://github.com/AndryTheBeast/KindleOS\n\n"+
		"Open it from your Library (KindleOS) or from KUAL > KindleOS > Open KindleOS.\n"), 0o644)

	if err := z.Close(); err != nil {
		fail(err)
	}
	st, _ := f.Stat()
	fmt.Printf("%s: KindleOS %s, %d shell files, %.1f MB\n", *out, version, n, float64(st.Size())/1e6)
}

func read(p string) string { return string(readB(p)) }

func readB(p string) []byte {
	b, err := os.ReadFile(p)
	if err != nil {
		fail(err)
	}
	return b
}

func fail(err error) {
	fmt.Fprintln(os.Stderr, "package:", err)
	os.Exit(1)
}
