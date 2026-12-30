package main

import (
	"fmt"
	"os"
	"os/exec"
	"path/filepath"
	"runtime"
	"strings"
	"testing"
	"time"
)

// The swap script runs on the Kindle (busybox sh). Here it runs under this
// computer's sh with stand-ins: a kosd that "answers" by writing what
// /api/ping would say, and wget, killall, pidof and start.sh that use it.
type swapRig struct {
	t                 *testing.T
	base, root, stubs string
	sh                string
}

const goodKosd = "#!/bin/sh\nprintf '{\"build\":\"%s\",\"shell\":\"%s\"}' \"$(cat \"$KOS_ROOT/BUILD\")\" \"$(cat \"$KOS_ROOT/shell\" 2>/dev/null)\" > \"$KOS_ROOT/ping\"\n"

// goodStart is what bin/start.sh does for the swap: the pages come up.
const goodStart = "#!/bin/sh\necho \"start $*\" >> \"$KOS_ROOT/started\"\necho 7 > \"$KOS_ROOT/shell\"\nsh \"$KOS_ROOT/bin/kosd\"\n"

func newSwapRig(t *testing.T) *swapRig {
	t.Helper()
	if testing.Short() {
		t.Skip("runs a shell script")
	}
	sh, err := exec.LookPath("sh")
	if err != nil {
		t.Skip("no sh on this computer")
	}
	base := t.TempDir()
	r := &swapRig{t: t, base: base, root: filepath.Join(base, "kindleos"), stubs: t.TempDir(), sh: sh}
	w := func(p, body string) { r.write(filepath.Join(r.stubs, p), body) }
	w("wget", "#!/bin/sh\ncat \"$KOS_ROOT/ping\" 2>/dev/null\n")
	w("killall", "#!/bin/sh\nrm -f \"$KOS_ROOT/ping\"\n")
	w("pidof", "#!/bin/sh\nexit 1\n")
	w("nohup", "#!/bin/sh\n\"$@\"\n")
	w("sleep", "#!/bin/sh\nexit 0\n")
	w("setsid", "#!/bin/sh\n\"$@\"\n")
	// the version that is there
	r.put("bin/kosd", "#old\n"+goodKosd)
	r.put("bin/start.sh", "#old\n"+goodStart)
	r.put("ui/index.html", "old page")
	r.put("ui/VERSION", "1")
	r.put("ui/js/gone.js", "only in the old one")
	r.put("BUILD", "old\n")
	r.put("data/notes/items.json", "[1]")
	r.put("logs/kosd.log", "")
	r.write(filepath.Join(base, "documents", "KindleOS.sh"), "old launcher")
	r.write(filepath.Join(base, "documents", "book.txt"), "a book")
	return r
}

func (r *swapRig) write(p, body string) {
	r.t.Helper()
	_ = os.MkdirAll(filepath.Dir(p), 0o755)
	if err := os.WriteFile(p, []byte(body), 0o755); err != nil {
		r.t.Fatal(err)
	}
}
func (r *swapRig) put(rel, body string) {
	r.write(filepath.Join(r.root, filepath.FromSlash(rel)), body)
}
func (r *swapRig) get(rel string) string {
	b, err := os.ReadFile(filepath.Join(r.root, filepath.FromSlash(rel)))
	if err != nil {
		return "-"
	}
	return strings.TrimSpace(string(b))
}

func read(t *testing.T, p string) string {
	b, _ := os.ReadFile(p)
	return strings.TrimSpace(string(b))
}

// stage lays out a new version as startSwap does.
func (r *swapRig) stage(kosd, start string) {
	files := map[string]string{"kindleos/bin/kosd": kosd, "kindleos/bin/start.sh": start, "kindleos/ui/index.html": "new page",
		"kindleos/ui/VERSION": "2", "kindleos/ui/js/added.js": "only in the new one", "documents/KindleOS.sh": "new launcher"}
	var plan, sums strings.Builder
	for _, n := range []string{"documents/KindleOS.sh", "kindleos/bin/kosd", "kindleos/bin/start.sh", "kindleos/ui/VERSION", "kindleos/ui/index.html", "kindleos/ui/js/added.js"} {
		p := filepath.Join(r.root, "cache", "swap", "stage", filepath.FromSlash(n))
		r.write(p, files[n])
		dst := filepath.Join(r.base, filepath.FromSlash(n))
		fmt.Fprintf(&plan, "put %s\n", n)
		fmt.Fprintf(&sums, "%s  %s\n", fileSHA(p), filepath.ToSlash(dst))
	}
	plan.WriteString("del kindleos/ui/js/gone.js\nput kindleos/BUILD\n")
	r.put("cache/swap/stage/kindleos/BUILD", "new\n")
	r.put("cache/swap/plan.txt", plan.String())
	r.put("cache/swap/sums.txt", sums.String())
	r.put("cache/swap/build", "new\n")
	r.put("cache/swap/about.json", `{"version":"0.1.0"}`)
	r.put("cache/swap/state", "copying\n")
	r.put("cache/swap/run.sh", swapScript)
}

func (r *swapRig) cmd(script string, args ...string) *exec.Cmd {
	sep := ":"
	if runtime.GOOS == "windows" {
		sep = ";"
	}
	cmd := exec.Command(r.sh, append([]string{filepath.ToSlash(filepath.Join(r.root, filepath.FromSlash(script)))}, args...)...)
	wait := "2"
	if len(args) > 1 && args[1] == "--resume" {
		wait = "12" // its watcher has to outlast the start.sh that comes after it
	}
	cmd.Env = append(os.Environ(), "PATH="+r.stubs+sep+os.Getenv("PATH"), "KOS_WAIT="+wait, "KOS_ROOT="+filepath.ToSlash(r.root),
		"KOS_SWAPLOCK="+filepath.ToSlash(filepath.Join(r.base, "lock")))
	return cmd
}

func (r *swapRig) run(more ...string) (string, error) {
	b, err := r.cmd("cache/swap/run.sh", append([]string{filepath.ToSlash(r.root)}, more...)...).CombinedOutput()
	return string(b), err
}

func (r *swapRig) done() bool {
	st := r.get("cache/swap/state")
	return st == "ok" || strings.HasPrefix(st, "back ")
}

// settled waits for the watcher that --resume left running to be through (as
// start.sh asks whether one lives before it starts another).
func (r *swapRig) settled() {
	r.t.Helper()
	w := filepath.Join(r.base, "lock.watch")
	// (thirty of these run at once, each starts programs by the dozen, and Windows is slow at that: under load
	// 40 s ran out while the files were still being moved back, 30 Dec 2026)
	for end := time.Now().Add(180 * time.Second); time.Now().Before(end); time.Sleep(50 * time.Millisecond) {
		if _, err := os.Stat(w); err != nil && r.done() {
			time.Sleep(100 * time.Millisecond) // its last lines
			return
		}
	}
	r.t.Fatalf("the watcher never ended: %q", r.get("cache/swap/state"))
}

// is says which version lies there ("" for a mix of both), files outside the
// program looked at too.
func (r *swapRig) is() string {
	r.t.Helper()
	if r.get("data/notes/items.json") != "[1]" || r.get("../documents/book.txt") != "a book" {
		r.t.Fatal("the owner's files were touched")
	}
	old := []string{"old page", "1", "only in the old one", "-", "old", "old launcher"}
	now := []string{"new page", "2", "-", "only in the new one", "new", "new launcher"}
	var got []string
	for _, f := range []string{"ui/index.html", "ui/VERSION", "ui/js/gone.js", "ui/js/added.js", "BUILD", "../documents/KindleOS.sh"} {
		got = append(got, r.get(f))
	}
	kosd := strings.SplitN(r.get("bin/kosd"), "\n", 2)[0]
	start := strings.SplitN(r.get("bin/start.sh"), "\n", 2)[0]
	switch j := strings.Join(got, "|"); {
	case j == strings.Join(old, "|") && kosd == "#old" && start == "#old":
		return "old"
	case j == strings.Join(now, "|") && kosd != "#old" && start != "#old":
		return "new"
	}
	r.t.Logf("%q %s %s", got, kosd, start)
	return ""
}

func TestSwapPutsInPlace(t *testing.T) {
	t.Parallel()
	r := newSwapRig(t)
	r.stage("#new\n"+goodKosd, "#new\n"+goodStart)
	out, _ := r.run()
	if r.get("cache/swap/state") != "ok" || r.is() != "new" {
		t.Fatalf("state %q\n%s", r.get("cache/swap/state"), out)
	}
	if r.get("started") != "start --reinstall" {
		t.Fatalf("the shell wasn’t put in place anew: %q", r.get("started"))
	}
	if r.get("cache/swap/stage/kindleos/BUILD") != "-" {
		t.Fatal("the stage was left behind")
	}
	// what it replaced stays, for Go back
	if !strings.HasPrefix(r.get("cache/swap/prev/files/kindleos/bin/kosd"), "#old") || r.get("cache/swap/prev/files/kindleos/ui/js/gone.js") != "only in the old one" ||
		r.get("cache/swap/prev/new.txt") != "kindleos/ui/js/added.js" || !strings.Contains(r.get("cache/swap/prev/about.json"), "0.1.0") {
		t.Fatalf("the version before isn’t kept whole\n%s", out)
	}
}

// A new version that doesn't start, one whose pages don't come up, and one that
// came damaged: the old one is back and runs.
func TestSwapGoesBack(t *testing.T) {
	t.Parallel()
	for name, c := range map[string]struct{ kosd, start, why string }{
		"doesn’t start": {"#new\nexit 1\n", "#new\n" + goodStart, "back the new version didn’t start"},
		"no pages":      {"#new\n" + goodKosd, "#new\nexit 0\n", "back its pages didn’t come up"},
		"start.sh gone": {"#new\n" + goodKosd, "#new\nif then\n", "back its pages didn’t come up"},
	} {
		t.Run(name, func(t *testing.T) {
			t.Parallel()
			r := newSwapRig(t)
			r.stage(c.kosd, c.start)
			out, _ := r.run()
			if r.get("cache/swap/state") != c.why || r.is() != "old" {
				t.Fatalf("state %q\n%s", r.get("cache/swap/state"), out)
			}
			if !strings.Contains(r.get("ping"), `"build":"old","shell":"7"`) {
				t.Fatalf("the old version doesn’t run: %s\n%s", r.get("ping"), out)
			}
			if r.get("cache/swap/prev/about.json") != "-" {
				t.Fatal("Go back would offer a version that isn’t one")
			}
		})
	}
	t.Run("damaged", func(t *testing.T) {
		t.Parallel()
		r := newSwapRig(t)
		r.stage("#new\n"+goodKosd, "#new\n"+goodStart)
		r.put("cache/swap/stage/kindleos/ui/index.html", "new pag")
		out, _ := r.run()
		if r.get("cache/swap/state") != "back a file didn’t arrive whole" || r.is() != "old" {
			t.Fatalf("state %q\n%s", r.get("cache/swap/state"), out)
		}
	})
}

// The power goes at each of the script's steps. Whoever opens KindleOS next
// (start.sh runs --resume first) gets one version or the other, whole.
func TestSwapPowerCut(t *testing.T) {
	t.Parallel()
	parts := strings.Split(swapScript, "#:")
	if len(parts) < 8 {
		t.Fatal("the script has lost its marks")
	}
	for _, bad := range []bool{false, true} {
		for at := 1; at < len(parts); at++ {
			for _, nth := range []int{1, 3} { // the first time it comes by there, and inside a loop the third
				if nth > 1 && !strings.HasPrefix(strings.TrimSpace(parts[at]), "done") {
					continue
				}
				t.Run(fmt.Sprintf("bad=%v step %d time %d", bad, at, nth), func(t *testing.T) {
					t.Parallel()
					r := newSwapRig(t)
					kosd := "#new\n" + goodKosd
					if bad {
						kosd = "#new\nexit 1\n"
					}
					r.stage(kosd, "#new\n"+goodStart)
					cut := strings.Join(parts[:at], "#:") + fmt.Sprintf("n=$(cat \"$D/n\" 2>/dev/null); echo $((${n:-0}+1)) > \"$D/n\"; [ \"${n:-0}\" = %d ] && kill -9 $$\n", nth-1) + strings.Join(parts[at:], "#:")
					r.put("cache/swap/run.sh", cut)
					out, _ := r.run()
					r.put("cache/swap/run.sh", swapScript)
					_ = os.Remove(filepath.Join(r.root, "ping")) // everything that ran is gone
					_ = os.RemoveAll(filepath.Join(r.base, "lock"))
					for opened := 0; opened < 3 && !r.done(); opened++ {
						more, err := r.run("--resume")
						out += "\n-- resume\n" + more
						if err == nil { // what start.sh does next: the shell again, and kosd
							cmd := r.cmd("bin/start.sh", "--reinstall")
							_ = cmd.Run()
							r.settled()
						}
					}
					st, is := r.get("cache/swap/state"), r.is()
					if st == "ok" && is != "new" || strings.HasPrefix(st, "back ") && is != "old" || st != "ok" && !strings.HasPrefix(st, "back ") {
						t.Fatalf("state %q with the %q version\n%s", st, is, out)
					}
					if bad && is != "old" {
						t.Fatalf("a version that doesn’t start was kept\n%s", out)
					}
				})
			}
		}
	}
}
