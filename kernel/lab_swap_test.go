package main

import (
	"os"
	"os/exec"
	"path/filepath"
	"runtime"
	"strings"
	"testing"
)

// The swap script runs on the Kindle (busybox sh). Here it runs under this
// computer's sh with stand-ins: a kosd that "answers" by writing what
// /api/ping would say, and wget, killall, pidof and start.sh that use it.
func runSwap(t *testing.T, newKosd string) (root string, out string) {
	t.Helper()
	sh, err := exec.LookPath("sh")
	if err != nil {
		t.Skip("no sh on this computer")
	}
	root = t.TempDir()
	stubs := t.TempDir()
	w := func(p, body string, mode os.FileMode) {
		_ = os.MkdirAll(filepath.Dir(p), 0o755)
		if err := os.WriteFile(p, []byte(body), mode); err != nil {
			t.Fatal(err)
		}
	}
	ping := filepath.ToSlash(filepath.Join(root, "ping"))
	// a working kosd answers with the build in BUILD
	good := "#!/bin/sh\necho \"{\\\"ok\\\":true,\\\"build\\\":\\\"$(cat \"$ROOT_DIR/BUILD\" 2>/dev/null)\\\"}\" > " + ping + "\n"
	w(filepath.Join(stubs, "wget"), "#!/bin/sh\ncat "+ping+" 2>/dev/null\n", 0o755)
	w(filepath.Join(stubs, "killall"), "#!/bin/sh\nrm -f "+ping+"\n", 0o755)
	w(filepath.Join(stubs, "pidof"), "#!/bin/sh\nexit 1\n", 0o755)
	w(filepath.Join(stubs, "nohup"), "#!/bin/sh\n\"$@\"\n", 0o755)
	w(filepath.Join(root, "bin", "kosd"), "#old\n"+good, 0o755)
	w(filepath.Join(root, "bin", "start.sh"), "#!/bin/sh\necho reinstalled >> "+filepath.ToSlash(filepath.Join(root, "reinstalled"))+"\n", 0o755)
	w(filepath.Join(root, "ui", "index.html"), "old page", 0o644)
	w(filepath.Join(root, "BUILD"), "old\n", 0o644)
	_ = os.MkdirAll(filepath.Join(root, "logs"), 0o755)
	// the staged build: a new kosd, a changed page and a new file
	w(filepath.Join(root, "cache", "lab-stage", "bin", "kosd"), newKosd, 0o755)
	w(filepath.Join(root, "cache", "lab-stage", "ui", "index.html"), "new page", 0o644)
	w(filepath.Join(root, "cache", "lab-stage", "ui", "js", "added.js"), "var a;", 0o644)
	w(filepath.Join(root, "cache", "lab-stage", "BUILD"), "new\n", 0o644)
	w(filepath.Join(root, "cache", "lab-files.txt"), "bin/kosd\nui/index.html\nui/js/added.js\n", 0o644)
	w(filepath.Join(root, "cache", "lab-swap.sh"), labSwapScript, 0o755)
	sep := ":"
	if runtime.GOOS == "windows" {
		sep = ";"
	}
	cmd := exec.Command(sh, filepath.ToSlash(filepath.Join(root, "cache", "lab-swap.sh")), filepath.ToSlash(root), "new")
	cmd.Env = append(os.Environ(), "PATH="+stubs+sep+os.Getenv("PATH"), "LAB_WAIT=2", "ROOT_DIR="+filepath.ToSlash(root))
	b, _ := cmd.CombinedOutput()
	return root, string(b)
}

func read(t *testing.T, p string) string {
	b, _ := os.ReadFile(p)
	return strings.TrimSpace(string(b))
}

func TestLabSwapInstallsAndRestarts(t *testing.T) {
	if testing.Short() {
		t.Skip("runs a shell script")
	}
	good := "#!/bin/sh\necho \"{\\\"ok\\\":true,\\\"build\\\":\\\"$(cat \"$ROOT_DIR/BUILD\")\\\"}\" > \"$ROOT_DIR/ping\"\n"
	root, out := runSwap(t, "#new\n"+good)
	if s := read(t, filepath.Join(root, "cache", "lab-install.state")); s != "ok" {
		t.Fatalf("verdict %q\n%s", s, out)
	}
	if read(t, filepath.Join(root, "ui", "index.html")) != "new page" || read(t, filepath.Join(root, "ui", "js", "added.js")) != "var a;" ||
		read(t, filepath.Join(root, "BUILD")) != "new" || !strings.HasPrefix(read(t, filepath.Join(root, "bin", "kosd")), "#new") {
		t.Fatalf("not installed\n%s", out)
	}
	if read(t, filepath.Join(root, "reinstalled")) != "reinstalled" {
		t.Fatal("the shell wasn't put into mesquite again after a ui change")
	}
	if _, err := os.Stat(filepath.Join(root, "cache", "lab-stage")); err == nil {
		t.Fatal("the stage was left behind")
	}
}

func TestLabSwapRollsBack(t *testing.T) {
	if testing.Short() {
		t.Skip("runs a shell script")
	}
	root, out := runSwap(t, "#broken\nexit 1\n")
	if s := read(t, filepath.Join(root, "cache", "lab-install.state")); !strings.HasPrefix(s, "rolled back") {
		t.Fatalf("verdict %q\n%s", s, out)
	}
	if read(t, filepath.Join(root, "ui", "index.html")) != "old page" || read(t, filepath.Join(root, "BUILD")) != "old" ||
		!strings.HasPrefix(read(t, filepath.Join(root, "bin", "kosd")), "#old") {
		t.Fatalf("not put back\n%s", out)
	}
	if _, err := os.Stat(filepath.Join(root, "ui", "js", "added.js")); err == nil {
		t.Fatal("a file the build added stayed")
	}
	// the old kosd runs again
	if !strings.Contains(read(t, filepath.Join(root, "ping")), `"build":"old"`) {
		t.Fatalf("the old kosd isn't running\n%s", out)
	}
}
