package main

// The self-test (the Self-test app) checks every function of KindleOS without
// touching the user's data. It has three parts:
//
//   - A sandbox: a second, throwaway kernel in cache/selftest/run-*, with a
//     simulated device that records what it was asked to do, on its own
//     127.0.0.1 port. It serves the real shell with the test runner added
//     (ui/js/selftest/*.js), so every app runs its real code against empty,
//     disposable data. Its own origin means its own browser storage too.
//   - Fixtures: a small local server that stands in for the outside world
//     (kosbridge, Gemini, Open-Meteo, GitHub, a WebDAV folder, a calendar feed,
//     a web article), so those functions are tested without the network,
//     without the user's accounts and without spending any usage.
//   - Device checks (selftest_device.go): the parts only the Kindle has
//     (FBInk, the front light, the RTC, fbgrab, cc.db…), run on the real
//     kernel, each leaving the device as it found it.
//
// Route coverage: every path of the sandbox counts its hits, and the runner
// fails the run if any path was never called (GET /api/selftest/coverage).

import (
	"archive/zip"
	"bytes"
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"image"
	"image/color"
	"image/png"
	"net"
	"net/http"
	"os"
	"path/filepath"
	"sort"
	"strconv"
	"strings"
	"sync"
	"sync/atomic"
	"time"

	"github.com/AndryTheBeast/KindleOS/kernel/bookread"
)

// selftestIdle stops a sandbox nobody has used for this long (the Self-test
// app was closed without stopping it, or the shell reloaded).
const selftestIdle = 20 * time.Minute

// selftestBusy: a sandbox asked for anything this recently belongs to a run
// that is still going (a test on the Kindle takes ~20 s; the app pings every 5
// min only while a test waits)
const selftestBusy = 3 * time.Minute

type selfTest struct {
	mu sync.Mutex
	sb *sandbox
}

type sandbox struct {
	k       *Kernel
	dev     *recDevice
	srv     *http.Server
	fix     *fixtures
	dir     string
	url     string
	last    atomic.Int64
	stopped atomic.Bool
	cancel  context.CancelFunc
	peerMu  sync.Mutex
	peer    *Kernel // a second Kindle for shared lists (the "peer" tool)
}

// ---------------------------------------------------------------- device log

// recDevice is the sandbox's device: the simulator, plus a log of every call,
// so checks can see that "lock" really asked the device to lock.
type recDevice struct {
	Device
	mu    sync.Mutex
	calls []string
}

func (d *recDevice) note(s string) {
	d.mu.Lock()
	d.calls = append(d.calls, s)
	if len(d.calls) > 500 {
		d.calls = d.calls[len(d.calls)-500:]
	}
	d.mu.Unlock()
}

// Calls returns the log; with clear it also empties it.
func (d *recDevice) Calls(clear bool) []string {
	d.mu.Lock()
	defer d.mu.Unlock()
	out := append([]string{}, d.calls...)
	if clear {
		d.calls = nil
	}
	return out
}

func (d *recDevice) SetFrontlight(l int) error {
	d.note("frontlight " + strconv.Itoa(l))
	return d.Device.SetFrontlight(l)
}
func (d *recDevice) SetWarmth(l int) error {
	d.note("warmth " + strconv.Itoa(l))
	return d.Device.SetWarmth(l)
}
func (d *recDevice) SetWifi(on bool) error {
	d.note("wifi " + strconv.FormatBool(on))
	return d.Device.SetWifi(on)
}
func (d *recDevice) Refresh(m RefreshMode, x, y, w, h int) error {
	if w > 0 && h > 0 {
		d.note(fmt.Sprintf("refresh %s %d,%d %dx%d", m, x, y, w, h))
		return d.Device.Refresh(m, x, y, w, h)
	}
	d.note("refresh " + string(m))
	return d.Device.Refresh(m, x, y, w, h)
}
func (d *recDevice) ShowImage(p string, flash bool) error {
	d.note("show " + strconv.FormatBool(flash))
	return d.Device.ShowImage(p, flash)
}
func (d *recDevice) Lock() error { d.note("lock"); return d.Device.Lock() }
func (d *recDevice) PreventSleep(on bool) error {
	d.note("preventSleep " + strconv.FormatBool(on))
	return d.Device.PreventSleep(on)
}
func (d *recDevice) WakeIn(s int) error {
	d.note("wakeIn " + strconv.Itoa(s))
	return d.Device.WakeIn(s)
}
func (d *recDevice) DeferSuspend(s int) error {
	d.note("deferSuspend " + strconv.Itoa(s))
	return d.Device.DeferSuspend(s)
}
func (d *recDevice) ExitToKindle() error { d.note("exit"); return d.Device.ExitToKindle() }
func (d *recDevice) Reboot() error       { d.note("reboot"); return d.Device.Reboot() }

// ---------------------------------------------------------------- sandbox

func (k *Kernel) selftestDir() string { return filepath.Join(k.Root, "cache", "selftest") }

// freePort is a 127.0.0.1 address nothing listens on yet.
func freePort() string {
	l, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		return ""
	}
	defer l.Close()
	return l.Addr().String()
}

func (k *Kernel) startSandbox() (*sandbox, error) {
	k.stopSandbox()
	base := k.selftestDir()
	_ = os.RemoveAll(base) // runs that were never stopped (a crash, a restart)
	dir := filepath.Join(base, "run-"+strconv.FormatInt(time.Now().UnixNano(), 36))
	sk, err := NewKernel(dir, true)
	if err != nil {
		return nil, err
	}
	sk.uiDir = k.ui()
	sk.Token = newToken()
	rd := &recDevice{Device: sk.Dev}
	sk.Dev = rd

	fix, err := startFixtures(sk)
	if err != nil {
		_ = os.RemoveAll(dir)
		return nil, err
	}
	sk.ext = map[string]string{"gemini": fix.url, "meteo": fix.url, "geocode": fix.url, "github": fix.url + "/github",
		"wikipedia": fix.url + "/wikipedia", "wikifeed": fix.url, "commons": fix.url + "/commons", "wiktionary": fix.url + "/dict",
		"rates": fix.url + "/rates", "ratesecb": fix.url + "/ratesecb", "releases": fix.url + "/releases"}
	sk.Update.setKey(fix.releases.pub)
	fix.pcs.Store(1)
	sk.looker.at = func() []string { return fix.computers(fix.url) }
	// The fixtures live on 127.0.0.1, which the real kernel refuses on purpose;
	// the sandbox may reach them (only them: nothing else listens there).
	sk.Drop.client = &http.Client{Timeout: 45 * time.Second, Transport: safeTransport(true)}
	sk.Web.client = &http.Client{Timeout: 45 * time.Second, Transport: safeTransport(true)}
	sk.Web.search = fix.url + "/site/search"
	sk.Web.Clear()

	// Receive's listener for the phone checks, and the shared lists' one:
	// free ports of their own.
	sk.dropAddr, sk.shareAddr = freePort(), freePort()

	ln, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		fix.close()
		_ = os.RemoveAll(dir)
		return nil, err
	}
	ctx, cancel := context.WithCancel(context.Background())
	sb := &sandbox{k: sk, dev: rd, fix: fix, dir: dir, url: "http://" + ln.Addr().String() + "/", cancel: cancel}
	sb.last.Store(time.Now().Unix())
	if err := sb.seed(k); err != nil {
		cancel()
		_ = ln.Close()
		fix.close()
		_ = os.RemoveAll(dir)
		return nil, err
	}
	sb.srv = &http.Server{Handler: sb.handler(sk.Routes()), ReadHeaderTimeout: 10 * time.Second}
	go func() { _ = sb.srv.Serve(ln) }()

	// The power events of the simulated device go to the sandbox lockscreen,
	// as on the Kindle (Lockscreen.Run without the screen detection).
	events := make(chan string, 8)
	go sk.Dev.WatchPower(ctx, events)
	go sk.Notify.RunCtx(ctx) // the "notify" events the shell's dot and page wait for
	go sk.Alarms.RunCtx(ctx)
	go sk.Night.RunCtx(ctx)
	go sk.runStandby(ctx)
	go sk.Stock.RunCtx(ctx) // free memory, over pretend programs
	go sk.Lab.RunCtx(ctx)   // Remote testing, against the stand-in kosbridge
	go sk.Reports.RunCtx(ctx)
	go sk.Folder.Run(ctx) // the folder on the stand-in computer
	go func() {
		for {
			select {
			case <-ctx.Done():
				return
			case ev := <-events:
				sk.Lock.handlePower(ev)
			}
		}
	}()
	go func() {
		t := time.NewTicker(time.Minute)
		defer t.Stop()
		for {
			select {
			case <-ctx.Done():
				return
			case <-t.C:
				if time.Since(time.Unix(sb.last.Load(), 0)) > selftestIdle {
					k.stopSandbox()
					return
				}
			}
		}
	}()

	// a run on the Kindle takes hours: the screensaver must not stop it
	k.Awake("selftest", true)
	k.selftest.mu.Lock()
	k.selftest.sb = sb
	k.selftest.mu.Unlock()
	return sb, nil
}

func (k *Kernel) sandbox() *sandbox {
	k.selftest.mu.Lock()
	defer k.selftest.mu.Unlock()
	return k.selftest.sb
}

func (k *Kernel) stopSandbox() {
	k.selftest.mu.Lock()
	sb := k.selftest.sb
	k.selftest.sb = nil
	k.selftest.mu.Unlock()
	if sb == nil || !sb.stopped.CompareAndSwap(false, true) {
		return
	}
	k.Awake("selftest", false)
	sb.cancel()
	ctx, cancel := context.WithTimeout(context.Background(), 3*time.Second)
	_ = sb.srv.Shutdown(ctx)
	cancel()
	sb.k.Drop.Stop("selftest")
	sb.k.Share.close()
	sb.closePeer()
	sb.fix.close()
	sb.k.WikiPacks.Close()
	sb.k.Dicts.Close()
	_ = os.RemoveAll(sb.dir)
}

// handler serves the sandbox: the shell page with the runner, its token, and
// everything else from the sandbox kernel.
func (sb *sandbox) handler(inner http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		sb.last.Store(time.Now().Unix())
		switch r.URL.Path {
		case "/", "/index.html":
			page, err := sb.page()
			if err != nil {
				http.Error(w, err.Error(), 500)
				return
			}
			w.Header().Set("Content-Type", "text/html; charset=utf-8")
			w.Header().Set("Cache-Control", "no-store")
			_, _ = w.Write(page)
		case "/token.js":
			w.Header().Set("Content-Type", "application/javascript")
			w.Header().Set("Cache-Control", "no-store")
			_, _ = fmt.Fprintf(w, "window.KOS_TOKEN = %q;\n", sb.k.Token)
		default:
			inner.ServeHTTP(w, r)
		}
	})
}

// runnerScripts lists ui/js/selftest/*.js in order (the names start with a
// number for that).
func runnerScripts(uiDir string) []string {
	m, _ := filepath.Glob(filepath.Join(uiDir, "js", "selftest", "*.js"))
	sort.Strings(m)
	out := make([]string, 0, len(m))
	for _, p := range m {
		out = append(out, "js/selftest/"+filepath.Base(p))
	}
	return out
}

// page is index.html with the runner loaded before the shell boots.
func (sb *sandbox) page() ([]byte, error) {
	b, err := os.ReadFile(filepath.Join(sb.k.ui(), "index.html"))
	if err != nil {
		return nil, err
	}
	return injectRunner(b, runnerScripts(sb.k.ui()), sb.fix.url, filepath.Base(sb.dir))
}

// run is this run's own name. A sandbox stands at a free port of its own, and what the
// browser kept for an earlier run at the same port was taken for this one's: a run began
// at the place an old one had stopped, left out 36 tests, and its report had the old
// one's 36 results in their place, all passed (on the Kindle, 31 Dec 2026). So before
// anything else is loaded, what isn't this run's own is thrown away.
func injectRunner(index []byte, scripts []string, fixtures, run string) ([]byte, error) {
	s := string(index)
	head := strings.Index(s, "<head>")
	if head < 0 {
		return nil, errors.New("index.html has no head")
	}
	head += len("<head>")
	first := "\n<script>window.KOS_SELFTEST = {fixtures: " + strconv.Quote(fixtures) + ", run: " + strconv.Quote(run) + ", bad: [], " +
		`fresh: function (store, run) { if (String(store.getItem('kos.selftest.state')).indexOf('"run":"' + run + '"') < 0) store.clear(); }}; ` +
		"try { KOS_SELFTEST.fresh(window.localStorage, KOS_SELFTEST.run); } catch (e) {}</script>\n"
	s = s[:head] + first + s[head:]
	at := strings.Index(s, "<script>KOS.shell.boot()")
	if at < 0 {
		return nil, errors.New("index.html has no boot script")
	}
	var b strings.Builder
	// (a file the Kindle's browser refuses would only be missing: the runner says it)
	b.WriteString("<script>window.onerror = function (m, u, l) { if (/selftest\\//.test(u || '')) KOS_SELFTEST.bad.push(String(u).replace(/^.*\\//, '').replace(/\\?.*/, '') + ':' + l + ' ' + m); };</script>\n")
	for _, p := range scripts {
		b.WriteString(`<script src="` + p + `"></script>` + "\n")
	}
	return []byte(s[:at] + b.String() + s[at:]), nil
}

// ---------------------------------------------------------------- seeding

// seed gives the sandbox what the checks need on its "Kindle": books, a text
// to read, pictures, and the Store apps as a local registry.
func (sb *sandbox) seed(main *Kernel) error {
	us := sb.k.userRoot()
	put := func(rel string, b []byte) error {
		p := filepath.Join(us, filepath.FromSlash(rel))
		if err := os.MkdirAll(filepath.Dir(p), 0o755); err != nil {
			return err
		}
		return os.WriteFile(p, b, 0o644)
	}
	var story strings.Builder
	story.WriteString("Self-test Story\n\n")
	for i := 1; i <= 120; i++ {
		fmt.Fprintf(&story, "Paragraph %d. The self-test reads this text to check paging, the text size and the saved place.\n\n", i)
	}
	pic := func(shade uint8) []byte {
		img := image.NewGray(image.Rect(0, 0, 60, 40))
		for i := range img.Pix {
			img.Pix[i] = shade
		}
		img.Set(5, 5, color.Gray{Y: 0})
		var buf bytes.Buffer
		_ = png.Encode(&buf, img)
		return buf.Bytes()
	}
	files := map[string][]byte{
		"documents/Self-test Book.epub":                     selftestBook(),
		"documents/.selftest/Plain.epub":                    plainBook(), // hidden: in no list of books
		"documents/.selftest/Story.epub":                    storyBook(), // … a story with people in it (selftest_story.go)
		"documents/Self-test Story.txt":                     []byte(story.String()),
		"documents/Self-test Guide.pdf":                     []byte("%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\n2 0 obj<</Type/Pages/Kids[]/Count 0>>endobj\n3 0 obj<</Filter/ShopLock/V 1>>endobj\ntrailer<</Root 1 0 R/Encrypt 3 0 R>>\n"), // locked by a shop
		"kindleos/user/Screenshots/Self-test picture 1.png": pic(200),
		"kindleos/user/Screenshots/Self-test picture 2.png": pic(120),
		"documents/Self-test folder/notes.md":               []byte("# Notes\n\nA text file for the viewer.\n"),
		"documents/Self-test folder/data.json":              []byte(`{"self":"test","n":[1,2,3]}`),
	}
	for rel, b := range files {
		if err := put(rel, b); err != nil {
			return err
		}
	}
	return sb.seedStore(main)
}

// plainBook is a badly made one: the whole book in one file, its titles lines
// of plain text; "The Storm" is known as a title only by the contents.
func plainBook() []byte {
	var buf, b, toc bytes.Buffer
	zw := zip.NewWriter(&buf)
	put := func(name, s string) {
		w, _ := zw.Create(name)
		_, _ = w.Write([]byte(s))
	}
	b.WriteString("<html><body>")
	for i, title := range []string{"Chapter One", "The Storm", "Epilogue"} {
		fmt.Fprintf(&b, `<p id="t%d">%s</p>`, i, title)
		fmt.Fprintf(&toc, `<navPoint><navLabel><text>%s</text></navLabel><content src="all.html#t%d"/></navPoint>`, title, i)
		for p := 0; p < 9+i; p++ {
			b.WriteString("<p>" + strings.Repeat("Chapter by chapter the harbour filled, and nobody on the wall could say when it had begun. ", 2+(p*7+i)%4) + "</p>")
		}
	}
	b.WriteString("</body></html>")
	put("all.html", b.String())
	put("toc.ncx", `<?xml version="1.0"?><ncx xmlns="http://www.daisy.org/z3986/2005/ncx/"><navMap>`+toc.String()+`</navMap></ncx>`)
	put("META-INF/container.xml", `<?xml version="1.0"?><container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container"><rootfiles><rootfile full-path="book.opf" media-type="application/oebps-package+xml"/></rootfiles></container>`)
	put("book.opf", `<?xml version="1.0"?><package xmlns="http://www.idpf.org/2007/opf" version="2.0"><metadata xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:title>Selftest Plain</dc:title></metadata><manifest><item id="a" href="all.html" media-type="application/xhtml+xml"/><item id="ncx" href="toc.ncx" media-type="application/x-dtbncx+xml"/></manifest><spine toc="ncx"><itemref idref="a"/></spine></package>`)
	_ = zw.Close()
	return buf.Bytes()
}

func minimalEPUB(title string) []byte {
	var buf bytes.Buffer
	zw := zip.NewWriter(&buf)
	w, _ := zw.CreateHeader(&zip.FileHeader{Name: "mimetype", Method: zip.Store})
	_, _ = w.Write([]byte("application/epub+zip"))
	w, _ = zw.Create("META-INF/container.xml")
	_, _ = w.Write([]byte(`<?xml version="1.0"?><container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container"><rootfiles><rootfile full-path="book.opf" media-type="application/oebps-package+xml"/></rootfiles></container>`))
	w, _ = zw.Create("book.opf")
	_, _ = w.Write([]byte(`<?xml version="1.0"?><package xmlns="http://www.idpf.org/2007/opf" version="2.0"><metadata xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:title>` + title + `</dc:title><dc:creator>KindleOS</dc:creator></metadata><manifest><item id="a" href="a.xhtml" media-type="application/xhtml+xml"/></manifest><spine><itemref idref="a"/></spine></package>`))
	w, _ = zw.Create("a.xhtml")
	_, _ = w.Write([]byte(`<html xmlns="http://www.w3.org/1999/xhtml"><head><title/></head><body><h1>` + title + `</h1><p>A book of one page.</p></body></html>`))
	_ = zw.Close()
	return buf.Bytes()
}

// selftestBook is the book the reader's tests read (40-reader.js): nine
// chapters of real paragraphs, one of them long enough to be cut in pieces,
// with a picture, a table, a list, notes and links between them.
func selftestBook() []byte {
	var buf bytes.Buffer
	zw := zip.NewWriter(&buf)
	put := func(name, s string) {
		w, _ := zw.Create(name)
		_, _ = w.Write([]byte(s))
	}
	words := strings.Fields("the harbour was quiet before the first boat came in and somebody had left a lantern burning on the wall so that the water under it moved like slow gold while the old captain counted the steps to the bridge and back again without a word to anyone")
	seed := 7
	next := func(n int) int { seed = (seed*1103515245 + 12345) & 0x7fffffff; return (seed >> 8) % n }
	para := func() string {
		var b strings.Builder
		for s := 0; s < 1+next(5); s++ {
			for i, n := 0, 7+next(16); i < n; i++ {
				w := words[next(len(words))]
				if i == 0 {
					w = strings.ToUpper(w[:1]) + w[1:]
				} else {
					b.WriteByte(' ')
				}
				if i == 3 && s == 0 {
					w = "<em>" + w + "</em>"
				}
				b.WriteString(w)
			}
			b.WriteString(". ")
		}
		return "<p>" + b.String() + "</p>"
	}
	var items, refs, toc strings.Builder
	const chapters = 9
	for c := 1; c <= chapters; c++ {
		var b strings.Builder
		fmt.Fprintf(&b, `<html xmlns="http://www.w3.org/1999/xhtml"><head><title/><link rel="stylesheet" href="book.css"/></head><body><h1 id="top">Chapter %d</h1>`, c)
		n := 14
		if c == 5 {
			n = 700 // more than one piece
		}
		for p := 0; p < n; p++ {
			b.WriteString(para())
			switch {
			case c == 1 && p == 0:
				b.WriteString(`<p>The word lighthouse has a note<a href="notes.xhtml#n1"><sup>1</sup></a>, and <a href="c3.xhtml#mid">the middle of chapter 3</a> is a tap away. A longer story<a href="notes.xhtml#n2">[2]</a> is told elsewhere.</p>`)
			case c == 2 && p == 4:
				b.WriteString(`<div class="fig"><img src="pic.png" alt="A pattern"/></div>`)
			case c == 2 && p == 7:
				b.WriteString(`<ul><li>One thing</li><li>Another thing</li></ul><table><tr><th>Boat</th><th>In</th></tr><tr><td>Aurora</td><td>6:10</td></tr></table>`)
			case c == 3 && p == 7:
				b.WriteString(`<h2 id="mid">The middle</h2>`)
			case c == 5 && p == n-2:
				b.WriteString(`<h2 id="late">Late in the long one</h2>`)
			}
		}
		b.WriteString("</body></html>")
		put(fmt.Sprintf("c%d.xhtml", c), b.String())
		fmt.Fprintf(&items, `<item id="c%d" href="c%d.xhtml" media-type="application/xhtml+xml"/>`, c, c)
		fmt.Fprintf(&refs, `<itemref idref="c%d"/>`, c)
		fmt.Fprintf(&toc, `<li><a href="c%d.xhtml">Chapter %d</a>`, c, c)
		if c == 3 {
			toc.WriteString(`<ol><li><a href="c3.xhtml#mid">The middle</a></li></ol>`)
		}
		if c == 5 {
			toc.WriteString(`<ol><li><a href="c5.xhtml#late">Late in the long one</a></li></ol>`)
		}
		toc.WriteString("</li>")
	}
	put("notes.xhtml", `<html><body><h1>Notes</h1><p id="n1">1. A lighthouse is a tower with a light. <a href="c1.xhtml">Back</a></p><p id="n2">2. `+strings.Repeat("The keeper lit the lamp every evening and put it out every morning, whatever the weather. ", 30)+`</p></body></html>`)
	put("book.css", ".fig { text-align: center }")
	if pic, err := bookread.Gray16PNG(selftestShot(2)); err == nil {
		put("pic.png", string(pic))
	}
	put("nav.xhtml", `<html xmlns:epub="http://www.idpf.org/2007/ops"><body><nav epub:type="toc"><ol>`+toc.String()+`<li><a href="notes.xhtml">Notes</a></li></ol></nav></body></html>`)
	put("META-INF/container.xml", `<?xml version="1.0"?><container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container"><rootfiles><rootfile full-path="book.opf" media-type="application/oebps-package+xml"/></rootfiles></container>`)
	put("book.opf", `<?xml version="1.0"?><package xmlns="http://www.idpf.org/2007/opf" version="3.0"><metadata xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:title>Self-test Book</dc:title><dc:creator>KindleOS</dc:creator><dc:language>en</dc:language></metadata><manifest><item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/><item id="css" href="book.css" media-type="text/css"/>`+items.String()+`<item id="notes" href="notes.xhtml" media-type="application/xhtml+xml"/></manifest><spine>`+refs.String()+`<itemref idref="notes"/></spine></package>`)
	_ = zw.Close()
	return buf.Bytes()
}

// The test app: a tiny store app that uses every SDK call, so the frame
// protocol is checked even on a Kindle with no Store apps installed.
const selftestAppID = "com.kindleos.selftest"

var selftestAppFiles = map[string]string{
	"manifest.json": `{"id":"com.kindleos.selftest","name":"Self-test app","kind":"app","version":"1.0.1","author":"KindleOS","entry":"index.html","icon":"check","category":"tools","description":"Checks the store app SDK.","permissions":["storage","network"]}`,
	"index.html": `<!DOCTYPE html><html><head><meta charset="utf-8"><title>Self-test app</title>
<script src="/sdk/kos-sdk.js"></script></head><body><p id="out">waiting</p>
<input id="kf" type="text" placeholder="Type here">
<script>
var log = [];
// the keyboard types here through the SDK: count what the app hears
window.kf = { input: 0, enter: 0 };
document.getElementById('kf').addEventListener('input', function () { window.kf.input++; });
document.getElementById('kf').addEventListener('keydown', function (e) { if (e.keyCode === 13) window.kf.enter++; });
function done(k, v) { log.push(k + '=' + v); document.getElementById('out').innerHTML = log.join('<br>'); }
KOS.ready(function (info) {
  done('ready', info.appId);
  done('scale', KOS.textScale());
  KOS.setTitle('Self-test app ✓');
  KOS.storage.put('probe', {n: 7}, function (e) {
    KOS.storage.get('probe', function (e2, v) {
      done('storage', v && v.n === 7 ? 'ok' : 'bad');
      KOS.storage.del('probe', function () {
        KOS.storage.get('probe', function (e3, v3) { done('del', v3 === 'gone' ? 'ok' : 'bad'); }, 'gone');
      });
    });
  });
  KOS.system(function (e, s) { done('system', s && typeof s.battery === 'number' ? 'ok' : 'bad'); });
  KOS.weather(function (e, w) { done('weather', e ? 'err' : 'ok'); });
  KOS.chess({moves: ['e2e4']}, function (e, r) { done('chess', r && r.turn === 'b' ? 'ok' : 'bad'); });
  KOS.fetch('http://127.0.0.1/', function (e) { done('fetchLocal', e ? 'refused' : 'allowed'); });
  done('esc', KOS.esc('<a&"') === '&lt;a&amp;&quot;' ? 'ok' : 'bad');
  window.addEventListener('resize', function () { done('resize', KOS.textScale()); });
});
window.selftestCall = function (what) {
  if (what === 'toast') KOS.toast('Hello from the test app');
  if (what === 'flash') KOS.flash();
  if (what === 'back') KOS.back();
  if (what === 'home') KOS.home();
};
</script></body></html>`,
}

func zipFiles(files map[string][]byte) []byte {
	var buf bytes.Buffer
	zw := zip.NewWriter(&buf)
	names := make([]string, 0, len(files))
	for n := range files {
		names = append(names, n)
	}
	sort.Strings(names)
	for _, n := range names {
		w, _ := zw.Create(n)
		_, _ = w.Write(files[n])
	}
	_ = zw.Close()
	return buf.Bytes()
}

func dirFiles(dir string) (map[string][]byte, error) {
	out := map[string][]byte{}
	err := filepath.Walk(dir, func(p string, fi os.FileInfo, err error) error {
		if err != nil || fi.IsDir() {
			return err
		}
		rel, _ := filepath.Rel(dir, p)
		b, err := os.ReadFile(p)
		if err != nil {
			return err
		}
		out[filepath.ToSlash(rel)] = b
		return nil
	})
	return out, err
}

// writeFileMk writes a file and the folders it is in.
func writeFileMk(p string, b []byte) error {
	if err := os.MkdirAll(filepath.Dir(p), 0o755); err != nil {
		return err
	}
	return os.WriteFile(p, b, 0o644)
}

func fileURL(p string) string {
	p = filepath.ToSlash(p)
	if !strings.HasPrefix(p, "/") {
		return "file://" + p // C:/… on Windows
	}
	return "file://" + p
}

// selftestShot is a stand-in picture of an app, as tall for its width as the
// screen but half its size.
func selftestShot(n int) *image.Gray {
	g := image.NewGray(image.Rect(0, 0, bookread.ShotW/2, bookread.ShotH/2))
	for i := range g.Pix {
		x, y := i%g.Stride, i/g.Stride
		switch {
		case x < 6 || y < 6 || x >= bookread.ShotW/2-6 || y >= bookread.ShotH/2-6:
			g.Pix[i] = 0
		case y > 100+n*150 && y < 200+n*150:
			g.Pix[i] = 119
		default:
			g.Pix[i] = 255
		}
	}
	return g
}

// seedStore writes a local registry for the sandbox Store: the test app (an
// older version is preinstalled, so Updates has something to do) and every
// first-party Store app found on this machine, packed as zips. The apps come
// from the source tree (store/apps, in the simulator) or from the apps the
// user installed (apps/, on the Kindle), read only.
func (sb *sandbox) seedStore(main *Kernel) error {
	stDir := filepath.Join(sb.dir, "selftest-store")
	if err := os.MkdirAll(stDir, 0o755); err != nil {
		return err
	}
	type entry = map[string]any
	var official struct {
		Categories []entry `json:"categories"`
		Apps       []entry `json:"apps"`
	}
	if b, err := os.ReadFile(filepath.Join(main.Root, "store", "registry.json")); err == nil {
		_ = json.Unmarshal(b, &official)
	}
	meta := map[string]entry{}
	for _, a := range official.Apps {
		if id, _ := a["id"].(string); id != "" {
			meta[id] = a
		}
	}
	cats := official.Categories
	if len(cats) == 0 {
		cats = []entry{{"id": "games", "name": "Games", "icon": "game"}, {"id": "tools", "name": "Tools", "icon": "calculator"},
			{"id": "reading", "name": "Reading", "icon": "book"}}
	}
	apps := []entry{}
	add := func(id string, files map[string][]byte) error {
		var m map[string]any
		if err := json.Unmarshal(files["manifest.json"], &m); err != nil || m["id"] != id {
			return nil // not a valid app folder: skip it
		}
		z := filepath.Join(stDir, id+".zip")
		if err := os.WriteFile(z, zipFiles(files), 0o644); err != nil {
			return err
		}
		e := entry{}
		for _, k := range []string{"name", "kind", "category", "version", "author", "icon"} {
			if v, ok := m[k]; ok {
				e[k] = v
			}
		}
		e["summary"], _ = m["description"].(string)
		if o, ok := meta[id]; ok {
			for k, v := range o {
				if k != "repo" && k != "path" && k != "ref" {
					e[k] = v
				}
			}
			// its page's pictures, beside this registry as beside the real one
			pics, _ := dirFiles(filepath.Join(main.Root, "store", "shots", id))
			for n, b := range pics {
				if err := writeFileMk(filepath.Join(stDir, "shots", id, n), b); err != nil {
					return err
				}
			}
			e["version"] = m["version"] // what the zip really holds
		}
		e["id"] = id
		e["download"] = fileURL(z)
		e["size"] = len(files)
		if _, ok := e["changelog"]; !ok {
			e["changelog"] = []entry{{"version": e["version"], "date": time.Now().Format("2006-01-02"), "notes": []string{"Packed for the self-test"}}}
		}
		apps = append(apps, e)
		return nil
	}
	// the test app, 1.0.1 in the Store and 1.0.0 already installed
	tf := map[string][]byte{}
	for n, s := range selftestAppFiles {
		tf[n] = []byte(s)
	}
	if err := add(selftestAppID, tf); err != nil {
		return err
	}
	apps[0]["featured"] = true
	apps[0]["minOS"] = "0.1.0"
	apps[0]["changelog"] = []entry{
		{"version": "1.0.1", "date": time.Now().Format("2006-01-02"), "notes": []string{"Checks every SDK call"}},
		{"version": "1.0.0", "date": time.Now().AddDate(0, 0, -7).Format("2006-01-02"), "notes": []string{"First release"}},
	}
	// its page: three pictures (white with a black frame and a gray band, each
	// lower than the last) and one that isn't there
	shots := []entry{}
	for i, c := range []string{"The first picture", "The second picture", "", "Not there"} {
		f := fmt.Sprintf("shots/%s/%d.png", selftestAppID, i+1)
		shots = append(shots, entry{"file": f, "caption": c})
		if i == 3 {
			continue
		}
		b, err := bookread.Gray16PNG(selftestShot(i))
		if err != nil {
			return err
		}
		if err := writeFileMk(filepath.Join(stDir, f), b); err != nil {
			return err
		}
	}
	apps[0]["screenshots"] = shots
	apps[0]["features"] = []string{"Every SDK call in one page", "Works without Wi‑Fi"}
	apps[0]["functions"] = []entry{
		{"title": "Save and read", "text": "Keeps a value and reads it back."},
		{"title": "Ask", "text": "Shows a question and says what you answered."},
	}
	old := filepath.Join(sb.k.Root, "apps", selftestAppID)
	if err := os.MkdirAll(old, 0o755); err != nil {
		return err
	}
	for n, s := range selftestAppFiles {
		if n == "manifest.json" {
			s = strings.Replace(s, `"version":"1.0.1"`, `"version":"1.0.0"`, 1)
		}
		if err := os.WriteFile(filepath.Join(old, n), []byte(s), 0o644); err != nil {
			return err
		}
	}
	// a second category so the Categories tab has a choice: the test app is a tool
	ids := map[string]bool{}
	for _, src := range []string{filepath.Join(main.Root, "store", "apps"), filepath.Join(main.Root, "apps")} {
		ents, _ := os.ReadDir(src)
		for _, de := range ents {
			id := de.Name()
			if !de.IsDir() || ids[id] || id == selftestAppID || !validID(id) || strings.Contains(id, ".installing") || strings.HasSuffix(id, ".old") {
				continue
			}
			files, err := dirFiles(filepath.Join(src, id))
			if err != nil {
				continue
			}
			ids[id] = true
			if err := add(id, files); err != nil {
				return err
			}
		}
	}
	// an offline Wikipedia pack, downloaded from the stand-in over HTTP
	if sb.fix != nil {
		pack, pm := wikiStandInPack()
		sum := sha256.Sum256(pack)
		apps = append(apps, wikiPackStoreEntry(pm, int64(len(pack)), hex.EncodeToString(sum[:]), sb.fix.url+"/wikipack/"+pm.ID+".zip", "English"))
	}
	reg := map[string]any{"version": 1, "name": "Self-test Store", "categories": cats, "apps": apps}
	b, _ := json.MarshalIndent(reg, "", " ")
	rp := filepath.Join(stDir, "registry.json")
	if err := os.WriteFile(rp, b, 0o644); err != nil {
		return err
	}
	sb.k.Settings.Merge(map[string]any{"store": map[string]any{"registry": fileURL(rp), "sources": []any{}}})
	// (Amazon's programs run in the sandbox's pretend Kindle until a test stops them: Settings
	// › Memory turns the choice on, and looks at what a Kindle is like with it, as it is from the start)
	sb.k.Settings.Merge(map[string]any{"freeMemory": false})
	// the tests in another look (tools/sim-parallel.js, SIM_LOOK), the simulator only
	if look := map[string]any{}; sb.k.Sim && json.Unmarshal([]byte(os.Getenv("SIM_LOOK")), &look) == nil {
		sb.k.Settings.Merge(look)
	}
	// and the stand-in's list of dictionaries
	if sb.fix != nil {
		sb.k.Settings.Merge(map[string]any{"dict": map[string]any{"catalog": sb.fix.url + "/dict/dictionaries.json"}})
		// and of the Kindle's own models (selftest_ai.go)
		sb.k.Settings.Merge(map[string]any{"ai": map[string]any{"catalog": sb.fix.url + "/models/models.json"}})
	}
	return nil
}

// ---------------------------------------------------------------- routes

func (k *Kernel) selftestRoutes(mux *routeMux) {
	mux.HandleFunc("/api/selftest/start", func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodPost {
			writeErr(w, 405, errors.New("POST only"))
			return
		}
		if k.ext != nil {
			writeErr(w, 400, errors.New("a sandbox can't start another sandbox"))
			return
		}
		// A run that's still going keeps its sandbox: a second start used to
		// wipe it and give the first run a fresh one halfway through (the lab
		// started a run over a running one on the Kindle). A sandbox nothing
		// asked for in 3 minutes is left over (a reload), and replaced.
		if sb := k.sandbox(); sb != nil {
			if ago := time.Since(time.Unix(sb.last.Load(), 0)); ago < selftestBusy {
				writeErr(w, 409, fmt.Errorf("a self-test is already running (busy %d s ago): wait for it or stop it", int(ago.Seconds())))
				return
			}
		}
		sb, err := k.startSandbox()
		if err != nil {
			writeErr(w, 500, err)
			return
		}
		k.selftestAwake() // from the first second, not the next tick
		writeJSON(w, map[string]any{"ok": true, "url": sb.url, "fixtures": sb.fix.url, "sim": k.Sim, "version": Version,
			"storeApps": sb.storeApps()})
	})
	mux.HandleFunc("/api/selftest/stop", func(w http.ResponseWriter, r *http.Request) {
		k.stopSandbox()
		k.selftestAwake()
		writeJSON(w, map[string]any{"ok": true})
	})
	// The sandbox's routes and how often each was called; also the phone
	// listener's routes (Receive) and the fixtures' log.
	mux.HandleFunc("/api/selftest/coverage", func(w http.ResponseWriter, r *http.Request) {
		sb := k.sandbox()
		if sb == nil {
			writeErr(w, 409, errors.New("no self-test is running"))
			return
		}
		sb.last.Store(time.Now().Unix())
		out := map[string]any{"routes": sb.k.routePaths, "hits": sb.k.routes.Hits()}
		if m := sb.k.Drop.lastMux(); m != nil {
			out["dropRoutes"] = m.Paths()
			out["dropHits"] = m.Hits()
		} else {
			out["dropRoutes"] = (&Drop{}).mux().Paths()
			out["dropHits"] = map[string]int{}
		}
		writeJSON(w, out)
	})
	mux.HandleFunc("/api/selftest/kernel", func(w http.ResponseWriter, r *http.Request) {
		writeJSON(w, kernelCheckList())
	})
	// POST /api/selftest/kernel/<id>: one check against the sandbox kernel.
	mux.HandleFunc("/api/selftest/kernel/", func(w http.ResponseWriter, r *http.Request) {
		sb := k.sandbox()
		if sb == nil {
			writeErr(w, 409, errors.New("no self-test is running"))
			return
		}
		sb.last.Store(time.Now().Unix())
		id := strings.TrimPrefix(r.URL.Path, "/api/selftest/kernel/")
		var args map[string]any
		_ = readJSON(r, &args)
		writeJSON(w, sb.runKernelCheck(k, id, args))
	})
	mux.HandleFunc("/api/selftest/device", func(w http.ResponseWriter, r *http.Request) {
		writeJSON(w, k.deviceCheckList())
	})
	mux.HandleFunc("/api/selftest/device/", func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodPost {
			writeErr(w, 405, errors.New("POST only"))
			return
		}
		id := strings.TrimPrefix(r.URL.Path, "/api/selftest/device/")
		var args map[string]any
		_ = readJSON(r, &args)
		writeJSON(w, k.runDeviceCheck(id, args))
	})
}

// storeApps lists what the sandbox Store offers (the runner checks each one).
func (sb *sandbox) storeApps() []string {
	c, err := sb.k.Store.Catalog(true)
	if err != nil {
		return []string{}
	}
	out := []string{}
	for _, a := range c.Apps {
		out = append(out, a.ID)
	}
	return out
}
