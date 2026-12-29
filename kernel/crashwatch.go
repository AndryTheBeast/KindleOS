package main

import (
	"context"
	"io"
	"log"
	"os"
	"os/exec"
	"strings"
	"time"
)

// KindleOS runs in the Kindle's own browser (mesquite). On the first device
// pass it crashed twice in long self-test runs: a segmentation fault inside
// mesquite (exit 139, 2026-12-18 12:41), after which the Kindle showed its
// own Home with "Application Error". kosd kept running. crashWatch starts
// KindleOS again when mesquite ends abnormally, at most crashMax times in
// crashSpan, so a crash that repeats at once can't loop. Amazon's dialog
// goes with the switch in popup.go (before, it stayed until it was tapped).

const (
	crashMax  = 3
	crashSpan = 10 * time.Minute
)

var crashWait = time.Second

var crashEvents = []string{"lipc-wait-event", "-m", "com.lab126.appmgrd", "processExited"}

func (k *Kernel) runCrashWatch() {
	killStrays(crashEvents...)
	var recent []time.Time
	for {
		cmd := exec.CommandContext(context.Background(), crashEvents[0], crashEvents[1:]...)
		dieWithParent(cmd)
		out, err := cmd.StdoutPipe()
		if err != nil || cmd.Start() != nil {
			time.Sleep(30 * time.Second)
			continue
		}
		buf := make([]byte, 512)
		var line strings.Builder
		for {
			n, err := out.Read(buf)
			for _, c := range buf[:n] {
				if c != '\n' {
					line.WriteByte(c)
					continue
				}
				recent = k.crashLine(line.String(), recent)
				line.Reset()
			}
			if err != nil {
				break
			}
		}
		_ = cmd.Wait()
		time.Sleep(3 * time.Second)
	}
}

// crashLine takes one line of appmgrd's: a program ended. If it was KindleOS,
// by a crash, it starts again, at most crashMax times within crashSpan.
func (k *Kernel) crashLine(line string, recent []time.Time) []time.Time {
	if !strings.Contains(line, AppID) {
		return recent
	}
	time.Sleep(crashWait) // appmgrd logs the exit code with the event
	tail, _ := tailBytes(sysRoot+"/var/log/messages", 64<<10)
	ours := k.endedByUs(time.Now())
	if !ours && !crashedIn(tail, time.Now()) {
		return recent
	}
	if k.Stock.scripted(time.Now()) {
		// an update's script ended the browser and opens KindleOS itself: both
		// at once left Amazon's Home in front (2026-12-23)
		log.Printf("kosd: the Kindle's browser was ended by an update; its script opens KindleOS")
		return recent
	}
	if !ours {
		k.Reports.Crash("the Kindle’s browser crashed")
	} else {
		k.Reports.Crash("its browser didn’t answer, or had taken too much memory, and was ended")
	}
	recent = crashRecent(recent, time.Now())
	if k.KO.Open() {
		log.Printf("kosd: the Kindle's browser crashed under KOReader; it starts again when KOReader closes")
	} else if len(recent) > crashMax {
		log.Printf("kosd: KindleOS crashed again (%d times in %s); not starting it again", len(recent), crashSpan)
	} else {
		if ours {
			log.Printf("kosd: the page's browser has ended; starting it again")
		} else {
			log.Printf("kosd: the Kindle's browser crashed under KindleOS; starting it again")
			k.holdPopups() // Amazon's "Application Error" is there by now: away with it
			time.Sleep(2 * crashWait)
		}
		k.Stock.Coming(time.Now())
		openKindleOS()
	}
	return recent
}

// crashRecent adds now and keeps the crashes within crashSpan.
func crashRecent(recent []time.Time, now time.Time) []time.Time {
	keep := recent[:0]
	for _, t := range recent {
		if now.Sub(t) < crashSpan {
			keep = append(keep, t)
		}
	}
	return append(keep, now)
}

// crashedIn: the system log's last exit of KindleOS was abnormal and recent.
// appmgrd writes it as
// "261218:124148 appmgrd[1683]: I appmgr:SIGCHILD:exited_app=com.andrythebeast.kindleos,pid=20657,exitcode=139,abnormal_exit=1:"
func crashedIn(tail string, now time.Time) bool {
	lines := strings.Split(tail, "\n")
	for i := len(lines) - 1; i >= 0; i-- {
		ln := lines[i]
		if !strings.Contains(ln, "exited_app="+AppID+",") {
			continue
		}
		if !strings.Contains(ln, "abnormal_exit=1") {
			return false
		}
		at, err := time.ParseInLocation("060102:150405", strings.SplitN(ln, " ", 2)[0], now.Location())
		return err == nil && now.Sub(at) < 30*time.Second && now.Sub(at) > -30*time.Second
	}
	return false
}

// tailBytes is the last n bytes of a file.
func tailBytes(p string, n int64) (string, error) {
	f, err := os.Open(p)
	if err != nil {
		return "", err
	}
	defer f.Close()
	if st, err := f.Stat(); err == nil && st.Size() > n {
		_, _ = f.Seek(st.Size()-n, io.SeekStart)
	}
	b, err := io.ReadAll(f)
	return string(b), err
}
