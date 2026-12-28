package main

import (
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"
)

func TestCapLog(t *testing.T) {
	dir := t.TempDir()
	p := filepath.Join(dir, "kosd.log")
	now := time.Date(2026, 12, 27, 22, 40, 0, 0, time.UTC)

	// nothing there, and a small one: left alone
	if did, err := capLog(p, 1000, 400, now); did || err != nil {
		t.Fatalf("no file: cut %v, %v", did, err)
	}
	small := strings.Repeat("a line\n", 50)
	if err := os.WriteFile(p, []byte(small), 0o644); err != nil {
		t.Fatal(err)
	}
	if did, _ := capLog(p, 1000, 400, now); did {
		t.Fatal("a log under its limit was cut")
	}
	if b, _ := os.ReadFile(p); string(b) != small {
		t.Fatal("a log under its limit was changed")
	}

	// the shell's hand on it: opened to append before the cut, written to after
	sh, err := os.OpenFile(p, os.O_WRONLY|os.O_APPEND, 0)
	if err != nil {
		t.Fatal(err)
	}
	defer sh.Close()
	for i := 0; i < 300; i++ {
		if _, err := sh.WriteString("line " + strings.Repeat("x", i%7) + " " + itoa(i) + "\n"); err != nil {
			t.Fatal(err)
		}
	}
	did, err := capLog(p, 1000, 400, now)
	if !did || err != nil {
		t.Fatalf("a log over its limit: cut %v, %v", did, err)
	}
	b, _ := os.ReadFile(p)
	s := string(b)
	if len(s) > 400+120 {
		t.Fatalf("%d bytes kept, 400 asked for", len(s))
	}
	lines := strings.Split(strings.TrimRight(s, "\n"), "\n")
	if !strings.HasPrefix(lines[0], "(older lines were cut on 27 Dec 2026, 22:40") {
		t.Fatalf("the first line does not say what happened: %q", lines[0])
	}
	if !strings.HasPrefix(lines[1], "line ") || !strings.HasSuffix(lines[len(lines)-1], " 299") {
		t.Fatalf("not whole lines up to the newest: %q … %q", lines[1], lines[len(lines)-1])
	}
	for i := 2; i < len(lines); i++ { // none missing in between
		a, z := lines[i-1], lines[i]
		if itoa(num(a)+1) != itoa(num(z)) {
			t.Fatalf("after %q comes %q", a, z)
		}
	}
	// what the shell writes next stands at the new end, with no hole before it
	if _, err := sh.WriteString("the next line\n"); err != nil {
		t.Fatal(err)
	}
	b, _ = os.ReadFile(p)
	if !strings.HasSuffix(string(b), " 299\nthe next line\n") || strings.ContainsRune(string(b), 0) {
		t.Fatalf("the next line is not at the end, or a hole stands before it: %d bytes, ends %q", len(b), string(b[len(b)-30:]))
	}
	// and it is not cut again until it has grown over its limit again
	if did, _ := capLog(p, 1000, 400, now); did {
		t.Fatal("cut again at once")
	}

	// every log of the folder, nothing else in it
	k := &Kernel{Root: dir}
	_ = os.MkdirAll(filepath.Join(dir, "logs", "old.log"), 0o755) // a folder that calls itself a log
	big := strings.Repeat("0123456789abcdef\n", (logMax+5000)/17)
	for _, n := range []string{"kosd.log", "start.log", "notes.txt"} {
		_ = os.WriteFile(filepath.Join(dir, "logs", n), []byte(big), 0o644)
	}
	_ = os.WriteFile(filepath.Join(dir, "logs", "update.log"), []byte("short\n"), 0o644)
	if n := k.capLogs(now); n != 2 {
		t.Fatalf("%d logs cut, 2 were over", n)
	}
	for n, want := range map[string]bool{"kosd.log": true, "start.log": true, "notes.txt": false, "update.log": false} {
		st, _ := os.Stat(filepath.Join(dir, "logs", n))
		if cut := st.Size() <= logKeep+120 && st.Size() > 100; cut != want && n != "update.log" {
			t.Fatalf("%s: %d bytes", n, st.Size())
		}
	}
	if b, _ := os.ReadFile(filepath.Join(dir, "logs", "update.log")); string(b) != "short\n" {
		t.Fatal("a short log was changed")
	}
	if n := k.capLogs(now); n != 0 {
		t.Fatalf("%d logs cut the second time", n)
	}
	if n := (&Kernel{Root: filepath.Join(dir, "nowhere")}).capLogs(now); n != 0 {
		t.Fatal("a folder that is not there")
	}
}

func itoa(i int) string {
	if i == 0 {
		return "0"
	}
	s := ""
	for ; i > 0; i /= 10 {
		s = string(rune('0'+i%10)) + s
	}
	return s
}

// num is the figure a test line ends with.
func num(l string) int {
	n := 0
	for _, c := range l[strings.LastIndex(l, " ")+1:] {
		n = n*10 + int(c-'0')
	}
	return n
}
