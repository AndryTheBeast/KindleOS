package main

import (
	"errors"
	"image"
	"image/png"
	"net/http"
	"os"
	"os/exec"
	"path/filepath"
	"strconv"
	"time"

	"golang.org/x/image/font"
)

// Screenshots: the quick-settings tile saves the screen as a PNG in
// the user's own folder (userfiles.go), where Files shows them.
//
// On the Kindle kosd reads the framebuffer itself (fbgrab_linux.go); fbgrab
// (kindleos/bin, then the system's) is the fallback. The simulator has no
// framebuffer, so it writes a labelled placeholder image instead.

const screenshotDir = userDir + "/Screenshots"

// fbgrabPath finds fbgrab: our own copy first, then the system's.
func fbgrabPath(root string) string {
	for _, p := range []string{filepath.Join(root, "bin", "fbgrab"), "/usr/sbin/fbgrab", "/usr/bin/fbgrab"} {
		if st, err := os.Stat(p); err == nil && !st.IsDir() {
			return p
		}
	}
	if p, err := exec.LookPath("fbgrab"); err == nil {
		return p
	}
	return ""
}

// screenshotName is "2026-12-15 09-41-05.png" (the folder already says what
// it is, and a short name fits a Files row); a second shot in the same
// second gets " (2)".
func screenshotName(dir string, t time.Time) string {
	base := t.Format("2006-01-02 15-04-05")
	name := base + ".png"
	for i := 2; ; i++ {
		if _, err := os.Stat(filepath.Join(dir, name)); os.IsNotExist(err) {
			return name
		}
		name = base + " (" + strconv.Itoa(i) + ").png"
	}
}

func (k *Kernel) takeScreenshot() (string, error) {
	dir := filepath.Join(k.userRoot(), filepath.FromSlash(screenshotDir))
	if err := os.MkdirAll(dir, 0o755); err != nil {
		return "", err
	}
	k.userReadMe()
	name := screenshotName(dir, k.now())
	if err := k.grabScreen(filepath.Join(dir, name)); err != nil {
		return "", err
	}
	return screenshotDir + "/" + name, nil
}

// grabScreen saves what the panel shows as a PNG (the simulator draws a
// stand-in). The remote test lab uses it too.
func (k *Kernel) grabScreen(path string) error {
	if k.Sim {
		return k.simScreenshot(path)
	}
	// our own read of the framebuffer first (FW 5.17 has no fbgrab)
	ferr := grabFramebuffer("/dev/fb0", path)
	if ferr == nil {
		return nil
	}
	_ = os.Remove(path)
	fb := fbgrabPath(k.Root)
	if fb == "" {
		return errors.New("couldn't read the screen (" + ferr.Error() + "), and there is no fbgrab to fall back on")
	}
	if out, err := exec.Command(fb, path).CombinedOutput(); err != nil {
		_ = os.Remove(path)
		return errors.New("couldn't read the screen (" + ferr.Error() + "); fbgrab failed too: " + string(out))
	}
	return nil
}

// now is the kernel's wall clock in the user's time zone (when one is set).
func (k *Kernel) now() time.Time {
	t := time.Now()
	if loc := k.Location(); loc != nil {
		t = t.In(loc)
	}
	return t
}

// simScreenshot draws a stand-in at the Kindle's resolution in the "Tab"
// style: a black title tab on a rule, and a note saying what it is.
func (k *Kernel) simScreenshot(path string) error {
	const W, H = 1072, 1448
	c := &canvas{img: image.NewGray(image.Rect(0, 0, W, H)), fonts: k.Lock.fonts, faces: map[string]font.Face{}}
	c.rect(0, 0, W, H, 255)
	c.rect(0, 0, 420, 104, 0)
	c.roundTR(420, 0, 30, 255)
	c.rect(0, 100, W, 4, 0)
	c.text("Screenshot", 44, 70, "bold", 46, 255, "l")
	c.text("Simulator screenshot", W/2, H/2-40, "bold", 56, 0, "c")
	c.text(k.now().Format("Monday 2 January 2006, 15:04:05"), W/2, H/2+30, "regular", 34, 68, "c")
	c.text("On the Kindle this is the real screen, saved with fbgrab.", W/2, H/2+90, "regular", 30, 68, "c")
	f, err := os.Create(path)
	if err != nil {
		return err
	}
	if err := png.Encode(f, c.img); err != nil {
		f.Close()
		return err
	}
	return f.Close()
}

func (k *Kernel) screenshotRoutes(mux *routeMux) {
	mux.HandleFunc("/api/system/screenshot", func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodPost {
			writeErr(w, 405, errors.New("use POST"))
			return
		}
		p, err := k.takeScreenshot()
		if err != nil {
			writeErr(w, 500, err)
			return
		}
		writeJSON(w, map[string]any{"ok": true, "path": p, "name": filepath.Base(p), "sim": k.Sim})
	})
}
