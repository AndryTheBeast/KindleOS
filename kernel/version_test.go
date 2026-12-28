package main

import (
	"os"
	"regexp"
	"strings"
	"testing"
)

// The pages, the tree's own VERSION and a kernel built by hand say one
// version. (After "release next 0.3.0" the simulator's kernel went on as
// 0.2.0-dev under pages of 0.3.0-dev, and a report written there named the
// old one: seen in the whole self-test, 2026-12-26.)
func TestOneVersionInTheTree(t *testing.T) {
	file, err := os.ReadFile("../ui/VERSION")
	if err != nil {
		t.Fatal(err)
	}
	tree := strings.TrimSpace(string(file))
	if !regexp.MustCompile(`^\d+\.\d+\.\d+(-dev)?$`).MatchString(tree) {
		t.Fatalf("ui/VERSION says %q", tree)
	}
	js, err := os.ReadFile("../ui/js/kos.js")
	if err != nil {
		t.Fatal(err)
	}
	if m := regexp.MustCompile(`KOS\.version = '([^']*)';`).FindSubmatch(js); m == nil || string(m[1]) != tree {
		t.Errorf("ui/js/kos.js says %q, ui/VERSION %q", m, tree)
	}
	src, err := os.ReadFile("main.go")
	if err != nil {
		t.Fatal(err)
	}
	if m := regexp.MustCompile(`(?m)^var Version = "([^"]*)"$`).FindSubmatch(src); m == nil || string(m[1]) != tree {
		t.Errorf("kernel/main.go says %q, ui/VERSION %q: go run ./cmd/release next writes all three", m, tree)
	}
}
