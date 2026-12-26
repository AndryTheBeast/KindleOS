// pack makes the downloads of kosbridge, one file for each system:
//
//	kosbridge-windows.exe           opens its window with a double click
//	kosbridge-macos.zip             kosbridge.app, for Apple's and Intel's chips
//	kosbridge-linux-amd64.tar.gz    the program, with the right to run
//	kosbridge-linux-arm64.tar.gz
//
// Usage, from bridge/:  go run ./cmd/pack -version 0.2.0 -out ../dist [-only windows]
package main

import (
	"archive/tar"
	"archive/zip"
	"bytes"
	"compress/gzip"
	"encoding/binary"
	"errors"
	"flag"
	"fmt"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"sync"
	"time"
)

// Files are what pack makes, in the order people look for them.
var Files = []string{"kosbridge-windows.exe", "kosbridge-macos.zip", "kosbridge-linux-amd64.tar.gz", "kosbridge-linux-arm64.tar.gz"}

func main() {
	version := flag.String("version", "", "the version, as 0.2.0")
	out := flag.String("out", "../dist", "where the files go")
	only := flag.String("only", "", "windows, macos or linux")
	flag.Parse()
	if *version == "" {
		fmt.Fprintln(os.Stderr, "pack: -version is missing")
		os.Exit(2)
	}
	if err := pack(".", *version, *out, *only); err != nil {
		fmt.Fprintln(os.Stderr, "pack: "+err.Error())
		os.Exit(1)
	}
}

func pack(src, version, out, only string) error {
	if err := os.MkdirAll(out, 0o755); err != nil {
		return err
	}
	tmp, err := os.MkdirTemp("", "kosbridge-pack-")
	if err != nil {
		return err
	}
	defer os.RemoveAll(tmp)
	icons := map[int][]byte{}
	for _, n := range []int{16, 32, 48, 128, 256, 512} {
		if icons[n], err = os.ReadFile(filepath.Join(src, "icon", fmt.Sprintf("%d.png", n))); err != nil {
			return err
		}
	}
	// (Go takes a .syso of the right name into the program; only while it is built)
	syso := filepath.Join(src, "rsrc_windows_amd64.syso")
	if only == "" || only == "windows" {
		if err := os.WriteFile(syso, resources(version, icons), 0o644); err != nil {
			return err
		}
		defer os.Remove(syso)
	}
	build := func(goos, goarch, name string) ([]byte, error) {
		ld := "-s -w -X main.Version=" + version
		if goos == "windows" {
			ld += " -H windowsgui"
		}
		p := filepath.Join(tmp, name)
		cmd := exec.Command("go", "build", "-trimpath", "-ldflags", ld, "-o", p, ".")
		cmd.Dir = src
		cmd.Env = append(os.Environ(), "GOOS="+goos, "GOARCH="+goarch, "CGO_ENABLED=0")
		if b, err := cmd.CombinedOutput(); err != nil {
			return nil, fmt.Errorf("%s/%s: %v\n%s", goos, goarch, err, b)
		}
		return os.ReadFile(p)
	}
	jobs := map[string]func() ([]byte, error){
		"kosbridge-windows.exe": func() ([]byte, error) { return build("windows", "amd64", "w.exe") },
		"kosbridge-macos.zip": func() ([]byte, error) {
			arm, err := build("darwin", "arm64", "m-arm")
			if err != nil {
				return nil, err
			}
			intel, err := build("darwin", "amd64", "m-intel")
			if err != nil {
				return nil, err
			}
			return macApp(universal(intel, arm), version, icons)
		},
	}
	for _, arch := range []string{"amd64", "arm64"} {
		jobs["kosbridge-linux-"+arch+".tar.gz"] = func() ([]byte, error) {
			b, err := build("linux", arch, "l-"+arch)
			if err != nil {
				return nil, err
			}
			return tarball(b)
		}
	}
	errs := make([]error, len(Files))
	var wg sync.WaitGroup
	for i, name := range Files {
		if only != "" && !strings.HasPrefix(name, "kosbridge-"+only) {
			continue
		}
		wg.Add(1)
		go func() {
			defer wg.Done()
			b, err := jobs[name]()
			if err == nil {
				err = os.WriteFile(filepath.Join(out, name), b, 0o755)
			}
			errs[i] = err
		}()
	}
	wg.Wait()
	for _, err := range errs {
		if err != nil {
			return err
		}
	}
	return nil
}

func tarball(program []byte) ([]byte, error) {
	var b bytes.Buffer
	z := gzip.NewWriter(&b)
	t := tar.NewWriter(z)
	if err := t.WriteHeader(&tar.Header{Name: "kosbridge", Mode: 0o755, Size: int64(len(program)), ModTime: time.Now(), Typeflag: tar.TypeReg}); err != nil {
		return nil, err
	}
	if _, err := t.Write(program); err != nil {
		return nil, err
	}
	if err := errors.Join(t.Close(), z.Close()); err != nil {
		return nil, err
	}
	return b.Bytes(), nil // (only now is all of it there)
}

// ------------------------------------------------------------ macOS

// universal joins the programs for Intel and Apple into one file (Apple's
// "fat" format: a list, then each on a border of 16 KB).
func universal(intel, arm []byte) []byte {
	const border = 1 << 14
	var b bytes.Buffer
	at := uint32(border)
	put := func(v ...uint32) { _ = binary.Write(&b, binary.BigEndian, v) }
	put(0xCAFEBABE, 2)
	put(0x01000007, 3, at, uint32(len(intel)), 14)
	at += (uint32(len(intel)) + border - 1) / border * border
	put(0x0100000C, 0, at, uint32(len(arm)), 14)
	b.Write(make([]byte, border-b.Len()))
	b.Write(intel)
	b.Write(make([]byte, int(at)-b.Len()))
	b.Write(arm)
	return b.Bytes()
}

func macIcon(icons map[int][]byte) []byte {
	var b bytes.Buffer
	for _, k := range []struct {
		name string
		size int
	}{{"icp4", 16}, {"icp5", 32}, {"ic07", 128}, {"ic08", 256}, {"ic09", 512}} {
		b.WriteString(k.name)
		_ = binary.Write(&b, binary.BigEndian, uint32(len(icons[k.size])+8))
		b.Write(icons[k.size])
	}
	head := append([]byte("icns"), 0, 0, 0, 0)
	binary.BigEndian.PutUint32(head[4:], uint32(b.Len()+8))
	return append(head, b.Bytes()...)
}

func macApp(program []byte, version string, icons map[int][]byte) ([]byte, error) {
	plain, _, _ := strings.Cut(version, "-")
	plist := `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>CFBundleName</key><string>kosbridge</string>
  <key>CFBundleDisplayName</key><string>KindleOS bridge</string>
  <key>CFBundleIdentifier</key><string>com.andrythebeast.kosbridge</string>
  <key>CFBundleExecutable</key><string>kosbridge</string>
  <key>CFBundleIconFile</key><string>kosbridge</string>
  <key>CFBundlePackageType</key><string>APPL</string>
  <key>CFBundleShortVersionString</key><string>` + plain + `</string>
  <key>CFBundleVersion</key><string>` + plain + `</string>
  <key>LSMinimumSystemVersion</key><string>11.0</string>
  <key>LSUIElement</key><true/>
  <key>NSLocalNetworkUsageDescription</key><string>Your Kindle reaches this computer over your own Wi-Fi.</string>
</dict>
</plist>
`
	var b bytes.Buffer
	z := zip.NewWriter(&b)
	for _, f := range []struct {
		name string
		data []byte
		mode os.FileMode
	}{
		{"kosbridge.app/Contents/Info.plist", []byte(plist), 0o644},
		{"kosbridge.app/Contents/PkgInfo", []byte("APPL????"), 0o644},
		{"kosbridge.app/Contents/Resources/kosbridge.icns", macIcon(icons), 0o644},
		{"kosbridge.app/Contents/MacOS/kosbridge", program, 0o755},
	} {
		h := &zip.FileHeader{Name: f.name, Method: zip.Deflate, Modified: time.Now()}
		h.SetMode(f.mode)
		w, err := z.CreateHeader(h)
		if err != nil {
			return nil, err
		}
		if _, err := w.Write(f.data); err != nil {
			return nil, err
		}
	}
	if err := z.Close(); err != nil {
		return nil, err
	}
	return b.Bytes(), nil
}
