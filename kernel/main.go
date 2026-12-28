// netedns0=0: Go adds an EDNS0 record to every DNS question, and the router
// of the first Kindle tested answered such questions with
// that record echoed back and no address: "no such host" for api.github.com
// and api.open-meteo.com while the Kindle's own apps and the PC were fine
// (found with "kosbridge lab dns", 2026-12-17). Plain questions work everywhere.
//
//go:debug netedns0=0

// kosd — the KindleOS kernel daemon.
//
// kosd is a single static binary that runs on the Kindle (linux/arm) and
// gives the KindleOS shell everything a web page cannot do on its own:
// device state (battery, Wi-Fi, frontlight), screen refresh control, app
// storage, the app store, weather, AI providers, files, and the lockscreen.
//
// It listens on 127.0.0.1 only. The shell (ui/) and installed apps are
// served from the same origin, so they call /api/* directly.
//
// On a PC it runs in simulator mode (-sim), so the whole OS can be developed
// in a desktop browser.
package main

import (
	"flag"
	"fmt"
	"log"
	"net"
	"net/http"
	"os"
	"os/signal"
	"path/filepath"
	"runtime"
	"syscall"
	"time"

	_ "time/tzdata" // the Kindle has no full zoneinfo; embed it for the clock app
)

// Version is set at build time with -ldflags "-X main.Version=..."; a kernel
// built by hand (the simulator's) says this one, which cmd/release keeps the
// same as ui/VERSION.
var Version = "0.3.0-dev"

func main() {
	// `kosd wikipack …` makes an offline Wikipedia pack on a computer
	// (wikipack_build.go) and never starts the kernel
	if len(os.Args) > 1 && os.Args[1] == "wikipack" {
		if err := wikiPackMain(os.Args[2:]); err != nil {
			log.Fatal(err)
		}
		return
	}
	// `kosd dictpack …` and `kosd dictlist …` do the same for dictionaries
	if len(os.Args) > 1 && (os.Args[1] == "dictpack" || os.Args[1] == "dictlist") {
		do := dictPackMain
		if os.Args[1] == "dictlist" {
			do = dictListMain
		}
		if err := do(os.Args[2:]); err != nil {
			log.Fatal(err)
		}
		return
	}
	// `kosd -ai …` is the Kindle's own AI: a program of its own that the
	// kernel starts when it is asked, and that goes a minute later (tinyai.go)
	if len(os.Args) > 1 && os.Args[1] == "-ai" {
		tinyHelperMain(os.Args[2:])
		return
	}
	root := flag.String("root", defaultRoot(), "KindleOS install folder (holds ui/, apps/, data/, config/)")
	addr := flag.String("addr", "127.0.0.1:8017", "address to listen on")
	sim := flag.Bool("sim", !onKindle(), "simulator mode: fake device, no lipc/fbink")
	ask := flag.String("ask", "", "ask the kosd that runs for something (reload), and end")
	stamp := flag.String("stamp", "", "with -ask reload: the new shell's stamp")
	flag.Parse()
	if *ask != "" {
		if err := askKernel(*root, *addr, *ask, *stamp); err != nil {
			fmt.Fprintln(os.Stderr, "kosd:", err)
			os.Exit(1)
		}
		return
	}
	if !*sim {
		// started from the Library, kosd gets no PATH at all (found on the
		// device, 2026-12-17): lipc-get-prop, sqlite3, iptables and even sh
		// were "not found", so the battery read 0 % and Wi‑Fi off
		os.Setenv("PATH", systemPath(os.Getenv("PATH")))
		ownGroup()
	}

	abs, err := filepath.Abs(*root)
	if err != nil {
		log.Fatal(err)
	}
	// The door first: a second kosd finds it taken, and ends before it has
	// written the key, taken the alarms or drawn a lock picture.
	ln, err := net.Listen("tcp", *addr)
	if err != nil {
		fmt.Fprintln(os.Stderr, err)
		os.Exit(1)
	}
	k, err := NewKernel(abs, *sim)
	if err != nil {
		log.Fatal(err)
	}
	k.Start()
	if !*sim {
		// stopped (KUAL Stop, an update): give the Kindle its status bar back
		stop := make(chan os.Signal, 1)
		signal.Notify(stop, syscall.SIGTERM, syscall.SIGINT, syscall.SIGHUP)
		go func() {
			sig := <-stop
			restoreStatusBar()
			k.releasePopups()
			k.lockPicSet(false) // and its own lock picture
			log.Printf("kosd: %v, stopping", sig)
			os.Exit(0)
		}()
		time.AfterFunc(20*time.Second, clearLipcd) // it may have hung since long before
	}

	srv := &http.Server{
		Handler:           k.Routes(),
		ReadHeaderTimeout: 10 * time.Second,
	}
	mode := "kindle"
	if *sim {
		mode = "simulator"
	}
	log.Printf("kosd %s (%s, %s/%s) serving %s on http://%s", Version, mode, runtime.GOOS, runtime.GOARCH, abs, *addr)
	if err := srv.Serve(ln); err != nil {
		fmt.Fprintln(os.Stderr, err)
		os.Exit(1)
	}
}

func defaultRoot() string {
	if onKindle() {
		return "/mnt/us/kindleos"
	}
	return "."
}

// onKindle reports whether we are on a Kindle: the lipc tools only exist there.
func onKindle() bool {
	_, err := os.Stat("/usr/bin/lipc-get-prop")
	return err == nil
}
