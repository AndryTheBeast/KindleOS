package main

// Putting another build of KindleOS in the place of the one that runs: for an
// update (update.go), for going back to the version before, and for the lab's
// install (lab.go).
//
// kosd can't replace itself, so a script does it (swapScript, started on its
// own so that it outlives kosd). What it will do is written down first, in
// cache/swap/:
//
//	stage/      the new files, each checked by its hash
//	plan.txt    "put <file>" and "del <file>", by their place on the drive
//	sums.txt    the new files' hashes, to be looked at once they lie in place
//	state       how far it is: copying, moving, trying N, backing WHY, and at
//	            the end "ok" or "back WHY"
//	prev/       the files it replaced: they come back when the new build fails,
//	            and stay for "Go back to the version before"
//
// A power cut can come at any step. bin/start.sh looks at the state before it
// starts kosd and lets the script go on where it was (run.sh --resume), so
// what starts is always one build or the other, never half of each.
//
// The new build has to answer, and its pages have to come up ("shell" in
// /api/ping), or everything is put back.

import (
	"encoding/json"
	"errors"
	"io/fs"
	"log"
	"os"
	"os/exec"
	"path/filepath"
	"sort"
	"strings"
	"time"

	"github.com/AndryTheBeast/KindleOS/kernel/osup"
)

// swapAbout is what is known of the build that was put away (prev/about.json).
type swapAbout struct {
	Version string `json:"version"`
	Build   string `json:"build"`
	Data    int    `json:"data"`
	At      int64  `json:"at"`     // when it was replaced
	Backup  string `json:"backup"` // made just before
}

type swapJob struct {
	ID      string    `json:"id"`
	Kind    string    `json:"kind"` // lab | update | back
	Version string    `json:"version"`
	Build   string    `json:"build"`
	Notes   []string  `json:"notes,omitempty"`
	From    swapAbout `json:"from"`
	At      int64     `json:"at"`
	Files   int       `json:"files"`
}

var errSwapBusy = errors.New("KindleOS is being updated already.")

func (k *Kernel) swapDir() string   { return filepath.Join(k.Root, "cache", "swap") }
func (k *Kernel) swapStage() string { return filepath.Join(k.swapDir(), "stage") }

// place is where a file of a build lies: kindleos/… in our folder, the few
// others beside it.
func (k *Kernel) place(name string) string {
	if p, ok := strings.CutPrefix(name, "kindleos/"); ok {
		return filepath.Join(k.Root, filepath.FromSlash(p))
	}
	return filepath.Join(filepath.Dir(k.Root), filepath.FromSlash(name))
}

// swapState is how far the last swap is: the word, and what follows it.
func (k *Kernel) swapState() (word, rest string) {
	b, _ := os.ReadFile(filepath.Join(k.swapDir(), "state"))
	word, rest, _ = strings.Cut(strings.TrimSpace(string(b)), " ")
	return word, rest
}

func (k *Kernel) swapGoing() bool {
	switch w, _ := k.swapState(); w {
	case "copying", "moving", "trying", "backing":
		return true
	}
	return false
}

func (k *Kernel) swapJob() (j swapJob, ok bool) {
	b, err := os.ReadFile(filepath.Join(k.swapDir(), "job.json"))
	return j, err == nil && json.Unmarshal(b, &j) == nil && j.Kind != ""
}

// swapPrev is the version before, while its files are still there.
func (k *Kernel) swapPrev() *swapAbout {
	b, err := os.ReadFile(filepath.Join(k.swapDir(), "prev", "about.json"))
	var a swapAbout
	if err != nil || json.Unmarshal(b, &a) != nil || a.Version == "" {
		return nil
	}
	if w, _ := k.swapState(); w != "ok" {
		return nil
	}
	return &a
}

// leftOver lists the program's files that a new build no longer has. A build
// that brings nothing for a folder (the lab may be given one without the
// store) takes nothing out of it.
func (k *Kernel) leftOver(has func(name string) bool, tops map[string]bool) []string {
	var out []string
	for _, top := range []string{"bin", "store", "ui"} {
		if !tops[top] {
			continue
		}
		dir := filepath.Join(k.Root, top)
		_ = filepath.WalkDir(dir, func(p string, d fs.DirEntry, err error) error {
			if err != nil || d.IsDir() {
				return nil
			}
			rel, _ := filepath.Rel(k.Root, p)
			if n := "kindleos/" + filepath.ToSlash(rel); osup.PathOK(n) && !has(n) {
				out = append(out, n)
			}
			return nil
		})
	}
	sort.Strings(out)
	return out
}

// startSwap writes the plan and lets the script begin. The files to put lie in
// swapStage() under their names; sums are their hashes.
func (k *Kernel) startSwap(job swapJob, put, del []string, sums map[string]string) error {
	k.swapMu.Lock()
	defer k.swapMu.Unlock()
	if k.swapGoing() {
		return errSwapBusy
	}
	dir := k.swapDir()
	if err := os.MkdirAll(k.swapStage(), 0o755); err != nil {
		return err
	}
	job.At, job.Files = time.Now().UnixMilli(), len(put)
	job.From.Version, job.From.Build, job.From.Data, job.From.At = Version, k.build(), dataFormat, job.At
	var plan, list strings.Builder
	for _, n := range put {
		plan.WriteString("put " + n + "\n")
		if sums[n] != "" {
			list.WriteString(sums[n] + "  " + filepath.ToSlash(k.place(n)) + "\n")
		}
	}
	for _, n := range del {
		plan.WriteString("del " + n + "\n")
	}
	plan.WriteString("put kindleos/BUILD\n")
	about, _ := json.Marshal(job.From)
	rec, _ := json.Marshal(job)
	files := []struct{ name, body string }{
		{"stage/kindleos/BUILD", job.Build + "\n"}, {"plan.txt", plan.String()}, {"sums.txt", list.String()},
		{"build", job.Build + "\n"}, {"about.json", string(about)}, {"job.json", string(rec)}, {"run.sh", swapScript},
		{"state", "copying\n"}, // last: from here on start.sh knows of it
	}
	for _, f := range files {
		p := filepath.Join(dir, filepath.FromSlash(f.name))
		if err := os.MkdirAll(filepath.Dir(p), 0o755); err != nil {
			return err
		}
		if err := writeFileAtomic(p, []byte(f.body), 0o755); err != nil {
			return err
		}
	}
	sh := "sh"
	if _, err := os.Stat("/bin/sh"); err == nil {
		sh = "/bin/sh" // not through PATH: kosd may have been started without one
	}
	logf := filepath.Join(k.Root, "logs", "update.log")
	cmd := exec.Command(sh, "-c", `(setsid sh "$1" "$2" || sh "$1" "$2") >> "$3" 2>&1 < /dev/null &`, "sh", filepath.Join(dir, "run.sh"), k.Root, logf)
	if err := cmd.Run(); err != nil {
		_ = writeFileAtomic(filepath.Join(dir, "state"), []byte("back it couldn’t begin\n"), 0o644)
		return err
	}
	log.Printf("swap: %s to %s (%s), %d files, %d to go", job.Kind, job.Version, job.Build, len(put), len(del))
	return nil
}

// swapScript: run.sh ROOT does it, run.sh ROOT --resume goes on after a power
// cut (from bin/start.sh, before kosd: it answers 0 when the shell has to be
// put in place anew), run.sh ROOT --watch looks after what --resume put there.
// It is a copy beside the plan, so it is never among the files it replaces.
// The "#:" marks are where TestSwapPowerCut cuts the power.
const swapScript = `#!/bin/sh
export PATH="/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin${PATH:+:$PATH}"
ROOT="$1"; BASE="$(dirname "$ROOT")"; D="$ROOT/cache/swap"
STAGE="$D/stage"; PREV="$D/prev"; PLAN="$D/plan.txt"
LOCK="${KOS_SWAPLOCK:-/tmp/kindleos-swap}"
read -r BUILD < "$D/build"
say() { echo "--- $(date) swap: $1"; }
state() { sync; printf '%s\n' "$1" > "$D/state.new" && mv -f "$D/state.new" "$D/state"; sync; }
at() { case "$1" in kindleos/*) P="$ROOT/${1#kindleos/}" ;; *) P="$BASE/$1" ;; esac; }
pages() { grep -q ' kindleos/ui/' "$PLAN"; }

stop_kosd() {
  killall kosd 2>/dev/null
  i=0; while pidof kosd >/dev/null 2>&1 && [ $i -lt 20 ]; do sleep 1; i=$((i+1)); done
  killall -9 kosd 2>/dev/null
}
start_kosd() { cd "$ROOT" && nohup "$ROOT/bin/kosd" -root "$ROOT" >> "$ROOT/logs/kosd.log" 2>&1 & }
ping_says() { # PATTERN SECONDS
  i=0
  while [ $i -lt "$2" ]; do
    if wget -q -O - http://127.0.0.1:8017/api/ping 2>/dev/null | grep -q "$1"; then return 0; fi
    sleep 1; i=$((i+1))
  done
  return 1
}
answers() { ping_says "\"build\":\"$BUILD\"" "${KOS_WAIT:-$1}"; }
shell_up() { ping_says '"shell":"[^"]' "${KOS_WAIT:-$1}"; }

copy_old() {
  rm -rf "$PREV"; mkdir -p "$PREV/files" || return 1; : > "$PREV/new.txt"
  while read -r op f; do
    [ -n "$f" ] || continue
    at "$f"
    if [ -e "$P" ]; then
      mkdir -p "$PREV/files/$(dirname "$f")" && cp -p "$P" "$PREV/files/$f" || return 1
    elif [ "$op" = put ]; then echo "$f" >> "$PREV/new.txt"; fi
    #:
  done < "$PLAN"
  cp "$D/about.json" "$PREV/about.json"
}
move() {
  while read -r op f; do
    [ -n "$f" ] || continue
    at "$f"
    if [ "$op" = del ]; then rm -f "$P"
    elif [ -e "$STAGE/$f" ]; then mkdir -p "$(dirname "$P")"; mv -f "$STAGE/$f" "$P"; fi # else it was moved before the power went
    #:
  done < "$PLAN"
  chmod +x "$ROOT/bin/kosd" "$ROOT"/bin/*.sh 2>/dev/null
  sync
}
whole() { # do all new files lie there as they should?
  while read -r op f; do [ "$op" = put ] || continue; at "$f"; [ -e "$P" ] || return 1; done < "$PLAN"
  # (only where this Kindle's sha256sum can check a list at all)
  sha256sum "$PLAN" > "$D/self.txt" 2>/dev/null && sha256sum -c "$D/self.txt" >/dev/null 2>&1 || return 0
  [ ! -s "$D/sums.txt" ] || sha256sum -c "$D/sums.txt" >/dev/null 2>&1
}
back() { # WHY: the old files again; what is there already is not in prev any more
  say "going back: $1"
  state "backing $1"
  stop_kosd
  #:
  if [ -d "$PREV/files" ]; then
    (cd "$PREV/files" && find . -type f) > "$D/back.txt"
    while read -r f; do
      f="${f#./}"; at "$f"; mkdir -p "$(dirname "$P")"; mv -f "$PREV/files/$f" "$P"
      #:
    done < "$D/back.txt"
  fi
  if [ -f "$PREV/new.txt" ]; then
    while read -r f; do [ -n "$f" ] || continue; at "$f"; rm -f "$P"; done < "$PREV/new.txt"
  fi
  chmod +x "$ROOT/bin/kosd" "$ROOT"/bin/*.sh 2>/dev/null
  #:
  state "back $1"
  rm -rf "$STAGE" "$PREV"
}
open_again() { start_kosd; if pages; then KOS_SWAP=1 sh "$ROOT/bin/start.sh" --reinstall; fi; }
good() { state ok; rm -rf "$STAGE"; say "ok: $BUILD"; }

if [ "$2" = --resume ]; then
  read -r S N < "$D/state"
  say "the power went while $S $N"
  case "$S" in
    copying) state "back the power went before anything was changed"; rm -rf "$STAGE" "$PREV"; exit 1 ;;
    moving)
      stop_kosd # (none runs after a power cut; one may if only this script was ended)
      move
      if whole; then state "trying 1"; else back "the power went and a file was damaged"; exit 0; fi ;;
    trying)
      if [ "${N:-1}" -ge 2 ]; then back "it didn’t start well"; exit 0; fi
      state "trying 2" ;;
    backing) back "$N"; exit 0 ;;
    *) exit 1 ;;
  esac
  #:
  (setsid sh "$0" "$ROOT" --watch || sh "$0" "$ROOT" --watch) >> "$ROOT/logs/update.log" 2>&1 < /dev/null &
  exit 0
fi

# start.sh waits while files are moved (LOCK). Once the new build is on trial it
# doesn't: whoever opens KindleOS then helps it to come up.
trap 'rm -rf "$LOCK" "$LOCK.watch"' EXIT
watching() { echo $$ > "$LOCK.watch"; rm -rf "$LOCK"; }
if [ "$2" = --watch ]; then
  watching
  if ! answers 180; then why="the new version didn’t start"
  elif pages && ! shell_up 240; then why="its pages didn’t come up"
  else good; exit 0; fi
  back "$why"; open_again; exit 0
fi

rm -rf "$LOCK"; mkdir -p "$LOCK" && echo $$ > "$LOCK/pid"
say "to ${BUILD:-the same build}"
sleep "${KOS_PAUSE:-3}" # who asked for it hears of it first
#:
if ! copy_old; then state "back there was no room for the old files"; rm -rf "$STAGE" "$PREV"; exit 1; fi
state moving
#:
stop_kosd
move
if ! whole; then back "a file didn’t arrive whole"; open_again; exit 1; fi
state "trying 1"
#:
start_kosd
if ! answers 60; then back "the new version didn’t start"; open_again; exit 1; fi
#:
if pages; then
  KOS_SWAP=1 sh "$ROOT/bin/start.sh" --reinstall
  watching
  if ! shell_up 120; then back "its pages didn’t come up"; open_again; exit 1; fi
fi
#:
good
`
