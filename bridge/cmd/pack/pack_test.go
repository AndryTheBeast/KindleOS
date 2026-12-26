package main

import (
	"archive/tar"
	"archive/zip"
	"bytes"
	"compress/gzip"
	"debug/macho"
	"debug/pe"
	"encoding/binary"
	"io"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"testing"
)

func icons(t *testing.T) map[int][]byte {
	out := map[int][]byte{}
	for _, n := range []string{"16", "32", "48", "128", "256", "512"} {
		b, err := os.ReadFile("../../icon/" + n + ".png")
		if err != nil {
			t.Fatal(err)
		}
		size := int(binary.BigEndian.Uint32(b[16:]))
		out[size] = b
	}
	if len(out) != 6 {
		t.Fatal("a picture has another size than its name says")
	}
	return out
}

// The program for Windows, built whole: a window's program, with its icon,
// name and version, and nothing left behind in the source folder.
func TestWindowsProgram(t *testing.T) {
	if testing.Short() {
		t.Skip("builds a program")
	}
	dir := t.TempDir()
	if err := pack("../..", "1.2.3-dev", dir, "windows"); err != nil {
		t.Fatal(err)
	}
	if left, _ := filepath.Glob("../../*.syso"); len(left) != 0 {
		t.Fatal("left behind:", left)
	}
	f, err := pe.Open(filepath.Join(dir, Files[0]))
	if err != nil {
		t.Fatal(err)
	}
	defer f.Close()
	if h := f.OptionalHeader.(*pe.OptionalHeader64); h.Subsystem != 2 {
		t.Fatal("it would open a black box:", h.Subsystem)
	}
	r, err := f.Section(".rsrc").Data()
	if err != nil {
		t.Fatal(err)
	}
	for _, want := range []string{"\x89PNG", "FileDescription", "KindleOS bridge", "1.2.3-dev", "asInvoker"} {
		if !bytes.Contains(r, []byte(want)) && !bytes.Contains(r, wideBytes(want)) {
			t.Errorf("no %q in it", want)
		}
	}
	if e, _ := os.ReadDir(dir); len(e) != 1 {
		t.Fatal("-only windows made more:", e)
	}
}

func wideBytes(s string) []byte {
	var b bytes.Buffer
	le(&b, wide(s))
	return b.Bytes()[:b.Len()-2]
}

func TestMacApp(t *testing.T) {
	dir := t.TempDir()
	build := func(arch string) []byte {
		p := filepath.Join(dir, arch)
		cmd := exec.Command("go", "build", "-o", p, ".")
		cmd.Env = append(os.Environ(), "GOOS=darwin", "GOARCH="+arch, "CGO_ENABLED=0")
		if b, err := cmd.CombinedOutput(); err != nil {
			t.Fatalf("%v %s", err, b)
		}
		b, _ := os.ReadFile(p)
		return b
	}
	intel, arm := build("amd64"), build("arm64")
	b, err := macApp(universal(intel, arm), "1.2.3", icons(t))
	if err != nil {
		t.Fatal(err)
	}
	z, err := zip.NewReader(bytes.NewReader(b), int64(len(b)))
	if err != nil {
		t.Fatal(err)
	}
	seen := map[string][]byte{}
	for _, f := range z.File {
		r, _ := f.Open()
		seen[f.Name], _ = io.ReadAll(r)
		if strings.HasSuffix(f.Name, "MacOS/kosbridge") != (f.Mode()&0o111 != 0) {
			t.Errorf("%s has the mode %v", f.Name, f.Mode())
		}
	}
	fat, err := macho.NewFatFile(bytes.NewReader(seen["kosbridge.app/Contents/MacOS/kosbridge"]))
	if err != nil {
		t.Fatal(err)
	}
	if len(fat.Arches) != 2 || fat.Arches[0].Cpu != macho.CpuAmd64 || fat.Arches[1].Cpu != macho.CpuArm64 {
		t.Fatalf("%+v", fat.Arches)
	}
	for i, want := range [][]byte{intel, arm} {
		a := fat.Arches[i]
		if a.Offset%(1<<14) != 0 || int(a.Size) != len(want) {
			t.Errorf("part %d lies at %d, %d bytes", i, a.Offset, a.Size)
		}
	}
	if !strings.Contains(string(seen["kosbridge.app/Contents/Info.plist"]), "<string>1.2.3</string>") {
		t.Error("no version in Info.plist")
	}
	ic := seen["kosbridge.app/Contents/Resources/kosbridge.icns"]
	if string(ic[:4]) != "icns" || int(binary.BigEndian.Uint32(ic[4:])) != len(ic) {
		t.Fatal("the icon's length is wrong")
	}
	for at, n := 8, 0; ; n++ {
		if at == len(ic) {
			if n != 5 {
				t.Fatal("pictures:", n)
			}
			break
		}
		size := int(binary.BigEndian.Uint32(ic[at+4:]))
		if string(ic[at+9:at+12]) != "PNG" {
			t.Fatal("not a picture at", at)
		}
		at += size
	}
}

func TestTarball(t *testing.T) {
	b, err := tarball([]byte("program"))
	if err != nil {
		t.Fatal(err)
	}
	z, err := gzip.NewReader(bytes.NewReader(b))
	if err != nil {
		t.Fatal(err)
	}
	r := tar.NewReader(z)
	h, err := r.Next()
	if err != nil || h.Name != "kosbridge" || h.Mode != 0o755 {
		t.Fatalf("%v %+v", err, h)
	}
	if got, _ := io.ReadAll(r); string(got) != "program" {
		t.Fatal(string(got))
	}
}
