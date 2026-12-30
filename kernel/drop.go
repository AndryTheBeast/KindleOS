package main

// Send to Kindle, locally: while the Receive screen is open, a phone on the
// same Wi-Fi opens http://<kindle-ip>:8017/drop, enters the PIN shown on the
// Kindle (or scans the QR code, which carries it), and sends books, notes
// and links. Books go to kindleos/user/Books, links become clean text articles in
// kindleos/user/Articles (userfiles.go).
//
// Safety:
//   - The drop server is a separate listener on the Wi-Fi address with its
//     own tiny handler: /drop and its five actions, nothing of /api. It runs
//     only while the Receive screen is open, and stops after 15 minutes
//     without use or after 5 wrong PINs.
//   - A new 6-digit PIN each time; a right PIN gives that phone a random
//     session cookie (HttpOnly, SameSite=Strict, path /drop) for this run.
//   - Actions need the cookie and an X-Drop header (no cross-site form can
//     send one) and the Host header must be the Kindle's address (no DNS
//     rebinding).
//   - Files: books and documents only, at most 200 MB each, names cleaned
//     for the Kindle's FAT storage, never overwriting a file.
//   - Links are fetched with safeTransport: nothing on this device or
//     link-local.
//
// In the simulator it listens on 127.0.0.1:8019 (8018 is kosbridge), so nothing on the network
// can reach it.

import (
	"bytes"
	"context"
	"crypto/rand"
	"crypto/subtle"
	_ "embed"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"math/big"
	"mime"
	"net"
	"net/http"
	"net/url"
	"os"
	"os/exec"
	"path"
	"path/filepath"
	"regexp"
	"strconv"
	"strings"
	"sync"
	"time"
	"unicode"
	"unicode/utf8"

	"github.com/AndryTheBeast/KindleOS/kernel/bookread"
)

//go:embed drop.html
var dropPage []byte

const (
	dropPort     = 8017
	dropSimAddr  = "127.0.0.1:8019"
	dropIdle     = 15 * time.Minute
	dropMaxFails = 5
	dropMaxFile  = 200 << 20
	dropMaxNote  = 100 << 10
	dropCookie   = "kos_drop"
)

type dropItem struct {
	Kind string `json:"kind"` // book | note | article | calendar | recipe | deck | list | kindle
	Name string `json:"name"`
	ID   string `json:"id,omitempty"`   // a recipe's id in kv cook/recipes
	Path string `json:"path,omitempty"` // relative to the user storage, like documents/x.epub
	Size int64  `json:"size,omitempty"`
	At   int64  `json:"at"`
	Info string `json:"info,omitempty"` // "6 min read · example.com"
}

type dropQR struct {
	Size int    `json:"size"`
	Path string `json:"path"` // SVG path, one unit per module
}

type dropState struct {
	On      bool       `json:"on"`
	URL     string     `json:"url,omitempty"`
	PIN     string     `json:"pin,omitempty"`
	QR      *dropQR    `json:"qr,omitempty"`
	Items   []dropItem `json:"items"`
	Until   int64      `json:"until,omitempty"`   // stops then if unused (ms)
	Phones  int        `json:"phones"`            // phones signed in
	Reason  string     `json:"reason,omitempty"`  // why it stopped
	Error   string     `json:"error,omitempty"`   // why it couldn't start
	Offline bool       `json:"offline,omitempty"` // because there's no Wi‑Fi
}

type Drop struct {
	born     time.Time
	k        *Kernel
	mu       sync.Mutex
	srv      *http.Server
	addr     string
	pin      string
	sessions map[string]bool
	fails    int
	last     time.Time
	items    []dropItem
	reason   string
	client   *http.Client
	served   *routeMux // the routes of the last listener (lastMux)
	// tests: listen somewhere else, fetch from local test servers, no wait
	listenAddr func() (string, error)
	failDelay  time.Duration
}

func NewDrop(k *Kernel) *Drop {
	d := &Drop{k: k, born: time.Now(), client: &http.Client{Timeout: 45 * time.Second, Transport: safeTransport(false)}, failDelay: time.Second}
	d.listenAddr = d.defaultAddr
	return d
}

var errOffline = errors.New("The Kindle isn’t on a Wi‑Fi network")

// defaultAddr is the Kindle's Wi-Fi address on port 8017 (wlan0 first).
func (d *Drop) defaultAddr() (string, error) {
	if !d.k.Dev.Status().Online {
		return "", errOffline
	}
	if d.k.Sim {
		if d.k.dropAddr != "" {
			return d.k.dropAddr, nil
		}
		// two simulators at once each take a port of their own (tools/page-sweep.js)
		if a := os.Getenv("KOS_DROP_ADDR"); strings.HasPrefix(a, "127.0.0.1:") {
			return a, nil
		}
		return dropSimAddr, nil
	}
	ifs, _ := net.Interfaces()
	var found string
	for _, ifc := range ifs {
		if ifc.Flags&net.FlagUp == 0 || ifc.Flags&net.FlagLoopback != 0 {
			continue
		}
		addrs, _ := ifc.Addrs()
		for _, a := range addrs {
			ipn, ok := a.(*net.IPNet)
			if !ok || ipn.IP.To4() == nil || ipn.IP.IsLinkLocalUnicast() {
				continue
			}
			if ifc.Name == "wlan0" {
				return net.JoinHostPort(ipn.IP.String(), strconv.Itoa(dropPort)), nil
			}
			if found == "" {
				found = net.JoinHostPort(ipn.IP.String(), strconv.Itoa(dropPort))
			}
		}
	}
	if found == "" {
		return "", errOffline
	}
	return found, nil
}

func randomPIN() string {
	n, err := rand.Int(rand.Reader, big.NewInt(1000000))
	if err != nil {
		return ""
	}
	return fmt.Sprintf("%06d", n.Int64())
}

func randomHex(n int) string {
	b := make([]byte, n)
	_, _ = rand.Read(b)
	return hex.EncodeToString(b)
}

func qrFor(text string) *dropQR {
	q, err := EncodeQR(text)
	if err != nil {
		return nil
	}
	var b strings.Builder
	for y := 0; y < q.Size; y++ {
		for x := 0; x < q.Size; x++ {
			if q.Dark(x, y) {
				fmt.Fprintf(&b, "M%d %dh1v1h-1z", x, y)
			}
		}
	}
	return &dropQR{Size: q.Size, Path: b.String()}
}

func (d *Drop) url() string { return "http://" + d.addr + "/drop" }

// stateLocked builds the state; d.mu must be held.
func (d *Drop) stateLocked() dropState {
	s := dropState{On: d.srv != nil, Items: append([]dropItem{}, d.items...), Reason: d.reason}
	if s.On {
		s.URL, s.PIN, s.Phones = d.url(), d.pin, len(d.sessions)
		s.QR = qrFor(d.url() + "#pin=" + d.pin)
		s.Until = d.last.Add(dropIdle).UnixMilli()
	}
	return s
}

func (d *Drop) State() dropState {
	d.mu.Lock()
	defer d.mu.Unlock()
	return d.stateLocked()
}

func (d *Drop) publish() { d.k.Events.Publish("drop", d.State()) }

// Start opens the drop server, or keeps the one that's running.
func (d *Drop) Start() dropState {
	d.mu.Lock()
	if d.srv != nil {
		d.last = wall()
		s := d.stateLocked()
		d.mu.Unlock()
		return s
	}
	d.tidyParts()
	addr, err := d.listenAddr()
	if err != nil {
		d.mu.Unlock()
		return dropState{Items: []dropItem{}, Error: err.Error(), Offline: err == errOffline}
	}
	ln, err := net.Listen("tcp", addr)
	if err != nil {
		d.mu.Unlock()
		return dropState{Items: []dropItem{}, Error: "Couldn’t open " + addr + ": " + err.Error()}
	}
	d.addr = ln.Addr().String()
	d.pin = randomPIN()
	d.sessions = map[string]bool{}
	d.fails, d.items, d.reason = 0, nil, ""
	d.last = wall()
	srv := &http.Server{Handler: d.Handler(), ReadHeaderTimeout: 10 * time.Second, IdleTimeout: 60 * time.Second}
	d.srv = srv
	s := d.stateLocked()
	d.mu.Unlock()

	d.firewall(true)
	go func() { _ = srv.Serve(ln) }()
	go d.watch(srv)
	d.publish()
	return s
}

// Stop closes the drop server; reason says why when it wasn't asked for.
func (d *Drop) Stop(reason string) {
	d.mu.Lock()
	srv := d.srv
	d.srv, d.pin, d.sessions, d.reason = nil, "", nil, reason
	d.mu.Unlock()
	if srv != nil {
		d.firewall(false)
		ctx, cancel := context.WithTimeout(context.Background(), 2*time.Second)
		_ = srv.Shutdown(ctx)
		cancel()
		_ = srv.Close()
	}
	d.publish()
}

// firewall opens the drop port on wlan0 while receiving runs: the stock
// firmware drops incoming connections (KOReader does the same for its
// servers). Only on the Kindle; failures are ignored (no iptables, no rule).
func (d *Drop) firewall(open bool) {
	if d.k.Sim {
		return
	}
	rule := []string{"INPUT", "-i", "wlan0", "-p", "tcp", "--dport", strconv.Itoa(dropPort), "-j", "ACCEPT"}
	// remove any copy first, so rules never pile up
	for exec.Command("iptables", append([]string{"-D"}, rule...)...).Run() == nil {
	}
	if open {
		_ = exec.Command("iptables", append([]string{"-I"}, rule...)...).Run()
	}
}

func (d *Drop) watch(srv *http.Server) {
	for {
		time.Sleep(20 * time.Second)
		d.mu.Lock()
		running, idle := d.srv == srv, time.Since(d.last) > dropIdle
		d.mu.Unlock()
		if !running {
			return
		}
		if idle {
			d.Stop("Stopped after 15 minutes without use.")
			return
		}
	}
}

func (d *Drop) touch() {
	d.mu.Lock()
	d.last = wall()
	d.mu.Unlock()
}

func (d *Drop) add(it dropItem) {
	it.At = time.Now().UnixMilli()
	d.mu.Lock()
	d.items = append([]dropItem{it}, d.items...)
	d.last = wall()
	d.mu.Unlock()
	d.publish()
}

// ---- the LAN handler

func dropJSON(w http.ResponseWriter, code int, v any) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.WriteHeader(code)
	_ = json.NewEncoder(w).Encode(v)
}

func dropFail(w http.ResponseWriter, code int, msg string) {
	dropJSON(w, code, map[string]string{"error": msg})
}

// Handler serves the phone: the page, the PIN and the three actions.
func (d *Drop) Handler() http.Handler {
	mux := d.mux()
	mux.carry(d.served)
	d.served = mux // Start calls this with d.mu held
	return d.wrap(mux)
}

// lastMux is the phone listener's last route table (the self-test's coverage).
func (d *Drop) lastMux() *routeMux {
	d.mu.Lock()
	defer d.mu.Unlock()
	return d.served
}

// mux holds the listener's routes (also listed by the self-test's coverage).
func (d *Drop) mux() *routeMux {
	mux := newRouteMux()
	mux.HandleFunc("/", func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path == "/" {
			http.Redirect(w, r, "/drop", http.StatusFound)
			return
		}
		http.NotFound(w, r)
	})
	mux.HandleFunc("/drop", func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodGet {
			dropFail(w, 405, "GET only")
			return
		}
		w.Header().Set("Content-Type", "text/html; charset=utf-8")
		_, _ = w.Write(dropPage)
	})
	mux.HandleFunc("/drop/pin", d.pinHandler)
	mux.HandleFunc("/drop/file", d.auth(d.fileHandler))
	mux.HandleFunc("/drop/note", d.auth(d.noteHandler))
	mux.HandleFunc("/drop/link", d.auth(d.linkHandler))
	mux.HandleFunc("/drop/recipe", d.auth(d.recipeHandler))
	mux.HandleFunc("/drop/share", d.auth(d.shareHandler))
	mux.HandleFunc("/drop/pair", d.auth(d.pairHandler))
	return mux
}

func (d *Drop) wrap(mux *routeMux) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		h := w.Header()
		h.Set("Cache-Control", "no-store")
		h.Set("X-Content-Type-Options", "nosniff")
		h.Set("X-Frame-Options", "DENY")
		h.Set("Referrer-Policy", "no-referrer")
		h.Set("Content-Security-Policy", "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; connect-src 'self'; img-src data:; form-action 'none'; frame-ancestors 'none'; base-uri 'none'")
		d.mu.Lock()
		addr, on := d.addr, d.srv != nil
		d.mu.Unlock()
		if !on {
			dropFail(w, 410, "Receiving has stopped. Start it again on the Kindle.")
			return
		}
		if r.Host != addr { // a name that points here is not the Kindle's address
			dropFail(w, 421, "Open the address shown on the Kindle.")
			return
		}
		mux.ServeHTTP(w, r)
	})
}

func (d *Drop) pinHandler(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost || r.Header.Get("X-Drop") != "1" {
		dropFail(w, 400, "Bad request")
		return
	}
	var in struct{ PIN string }
	if err := json.NewDecoder(io.LimitReader(r.Body, 1024)).Decode(&in); err != nil {
		dropFail(w, 400, "Bad request")
		return
	}
	pin := strings.Map(func(r rune) rune {
		if r >= '0' && r <= '9' {
			return r
		}
		return -1
	}, in.PIN)
	d.mu.Lock()
	ok := d.pin != "" && subtle.ConstantTimeCompare([]byte(pin), []byte(d.pin)) == 1
	var token string
	left := 0
	if ok {
		token = randomHex(32)
		d.sessions[token] = true
		d.last = wall()
	} else {
		d.fails++
		left = dropMaxFails - d.fails
	}
	name := d.k.Settings.String("deviceName")
	d.mu.Unlock()

	if !ok {
		time.Sleep(d.failDelay) // no fast guessing
		if left <= 0 {
			go d.Stop("Stopped after 5 wrong PINs.")
			dropFail(w, 403, "Too many wrong PINs. Start receiving again on the Kindle for a new one.")
			return
		}
		tries := "tries"
		if left == 1 {
			tries = "try"
		}
		dropFail(w, 403, fmt.Sprintf("That’s not the PIN on the Kindle. %d %s left.", left, tries))
		return
	}
	http.SetCookie(w, &http.Cookie{Name: dropCookie, Value: token, Path: "/drop", HttpOnly: true, SameSite: http.SameSiteStrictMode})
	if name == "" {
		name = "Kindle"
	}
	dropJSON(w, 200, map[string]any{"ok": true, "name": name})
	d.publish()
}

// auth lets signed-in phones through, with the X-Drop header.
func (d *Drop) auth(next http.HandlerFunc) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodPost {
			dropFail(w, 405, "POST only")
			return
		}
		c, err := r.Cookie(dropCookie)
		d.mu.Lock()
		ok := err == nil && d.sessions[c.Value]
		d.mu.Unlock()
		if !ok || r.Header.Get("X-Drop") != "1" {
			dropFail(w, 401, "Enter the PIN shown on the Kindle.")
			return
		}
		d.touch()
		next(w, r)
	}
}

// ---- files

// cleanName makes a file name safe for the Kindle's FAT storage: no folders,
// no characters FAT refuses, no leading dot, at most 120 bytes.
func cleanName(name string) string {
	name = strings.ReplaceAll(name, "\\", "/")
	name = path.Base(name)
	name = strings.Map(func(r rune) rune {
		switch {
		case unicode.IsSpace(r): // tabs and newlines too
			return ' '
		case r < 32 || r == 127, strings.ContainsRune(`<>:"/\|?*`, r):
			return -1
		}
		return r
	}, name)
	name = strings.Join(strings.Fields(name), " ")
	name = strings.TrimLeft(name, ". ")
	ext := filepath.Ext(name)
	base := strings.TrimRight(strings.TrimSuffix(name, ext), ". ")
	if len(ext) > 10 {
		base, ext = name, ""
	}
	for len(base)+len(ext) > 120 {
		_, size := utf8.DecodeLastRuneInString(base)
		base = base[:len(base)-size]
	}
	base = strings.TrimRight(base, ". ")
	if base == "" {
		base = "Untitled"
	}
	return base + ext
}

// uniquePath returns dir/name, or "name (2).ext" and so on if it's taken.
func uniquePath(dir, name string) string {
	ext := filepath.Ext(name)
	base := strings.TrimSuffix(name, ext)
	p := filepath.Join(dir, name)
	for i := 2; ; i++ {
		if _, err := os.Stat(p); os.IsNotExist(err) {
			return p
		}
		p = filepath.Join(dir, fmt.Sprintf("%s (%d)%s", base, i, ext))
	}
}

// save writes r to dir/name (made unique) through a temporary file.
func (d *Drop) save(dir, name string, r io.Reader) (string, int64, error) {
	if err := os.MkdirAll(dir, 0o755); err != nil {
		return "", 0, err
	}
	if st := d.k.Dev.Status(); st.TotalMB > 0 && st.FreeMB < 50 {
		return "", 0, errors.New("The Kindle is almost full")
	}
	tmp, err := os.CreateTemp(dir, ".kos-drop-*.part")
	if err != nil {
		return "", 0, err
	}
	n, err := io.Copy(tmp, io.LimitReader(r, dropMaxFile+1))
	cerr := tmp.Close()
	if err == nil {
		err = cerr
	}
	switch {
	case err == nil && n > dropMaxFile:
		err = errors.New("Files can be 200 MB at most")
	case errors.Is(err, io.ErrUnexpectedEOF):
		err = errCutOff
	case err == nil:
		err = wrongBook(tmp.Name(), name, n)
	}
	if err != nil {
		_ = os.Remove(tmp.Name())
		return "", 0, err
	}
	d.mu.Lock() // pick the name and rename together, so two uploads never collide
	dst := uniquePath(dir, name)
	err = os.Rename(tmp.Name(), dst)
	d.mu.Unlock()
	if err != nil {
		_ = os.Remove(tmp.Name())
		return "", 0, err
	}
	return dst, n, nil
}

// wrongBook looks at the beginning of what came as a book: an empty file, a
// sign-in page or another thing by a book's name isn't put in the Library.
func wrongBook(p, name string, n int64) error {
	ext := bookread.FileExt(name)
	if ext == ".txt" || !bookExt[ext] {
		return nil
	}
	if n == 0 {
		return errors.New("That file is empty")
	}
	f, err := os.Open(p)
	if err != nil {
		return err
	}
	defer f.Close()
	head := make([]byte, 1024)
	k, _ := io.ReadFull(f, head)
	head = head[:k]
	var ok bool
	switch ext {
	case ".epub", ".cbz", ".docx", ".fbz", ".fb2.zip":
		ok = bytes.HasPrefix(head, []byte("PK"))
	case ".rtf":
		ok = bytes.HasPrefix(head, []byte("{\\rtf"))
	case ".pdf": // some begin with a few bytes of something else
		ok = bytes.Contains(head, []byte("%PDF"))
	default: // Amazon's own: what they hold is the Kindle's to judge
		ok = !isPage(head)
	}
	if !ok {
		return errors.New("That isn’t the book: something else came by its name")
	}
	return nil
}

// tidyParts takes away what a Receive that was cut short (kosd ended, the
// power went) left half written. Only what is older than this kosd: another
// Kindle's book may be on its way.
func (d *Drop) tidyParts() {
	for _, dir := range []string{"documents", "documents/Articles", "documents/Music", userPath("Books"), userPath("Articles"), userPath("Music")} {
		l, _ := filepath.Glob(filepath.Join(d.k.userRoot(), dir, ".kos-drop-*.part"))
		for _, p := range l {
			if st, err := os.Stat(p); err == nil && st.ModTime().Before(d.born) {
				_ = os.Remove(p)
			}
		}
	}
}

func (d *Drop) rel(p string) string {
	r, err := filepath.Rel(d.k.userRoot(), p)
	if err != nil {
		return ""
	}
	return filepath.ToSlash(r)
}

func sizeText(n int64) string {
	switch {
	case n < 1<<10:
		return fmt.Sprintf("%d B", n) // as the Library writes sizes
	case n < 1<<20:
		return fmt.Sprintf("%d KB", (n+512)>>10)
	}
	return fmt.Sprintf("%.1f MB", float64(n)/(1<<20)) // Library: 1 decimal too
}

var bookTypes = "EPUB, MOBI, AZW3, PDF or TXT"

func (d *Drop) fileHandler(w http.ResponseWriter, r *http.Request) {
	r.Body = http.MaxBytesReader(w, r.Body, dropMaxFile+(1<<20))
	mr, err := r.MultipartReader()
	if err != nil {
		dropFail(w, 400, "Choose a file to send.")
		return
	}
	docs, err := d.k.userFolder("Books")
	if err != nil {
		dropFail(w, 500, "The Kindle’s storage can’t be written to just now.")
		return
	}
	var saved []dropItem
	for {
		part, err := mr.NextPart()
		if err == io.EOF {
			break
		}
		if err != nil {
			dropFail(w, 400, "The upload didn’t finish. Try again.")
			return
		}
		if part.FormName() != "file" || part.FileName() == "" {
			continue
		}
		name := cleanName(part.FileName())
		if e := strings.ToLower(filepath.Ext(name)); e == ".csv" || e == ".tsv" {
			// a deck of flashcards
			data, err := io.ReadAll(io.LimitReader(part, cardsMaxFile+1))
			if err != nil || len(data) > cardsMaxFile {
				dropFail(w, 400, "“"+name+"” is too big for a deck of cards.")
				return
			}
			dk, err := d.k.Cards.AddDeck(deckName(name), ParseCards(data))
			if err != nil {
				dropFail(w, 400, "“"+name+"”: "+err.Error())
				return
			}
			it := dropItem{Kind: "deck", Name: dk.Name, ID: dk.ID, Info: cardsWord(len(dk.Cards))}
			d.add(it)
			saved = append(saved, it)
			continue
		}
		if !bookExt[bookread.FileExt(name)] {
			dropFail(w, 415, "“"+name+"” isn’t a book. Send "+bookTypes+" files, or a CSV of flashcards.")
			return
		}
		dst, n, err := d.save(docs, name, part)
		if err != nil {
			var tooBig *http.MaxBytesError
			if errors.As(err, &tooBig) {
				err = errors.New("Files can be 200 MB at most")
			}
			dropFail(w, 400, err.Error())
			return
		}
		it := dropItem{Kind: "book", Name: filepath.Base(dst), Path: d.rel(dst), Size: n, Info: sizeText(n)}
		d.add(it)
		saved = append(saved, it)
	}
	if len(saved) == 0 {
		dropFail(w, 400, "Choose a file to send.")
		return
	}
	dropJSON(w, 200, map[string]any{"saved": saved})
}

// ---- notes

func noteID() string {
	return strconv.FormatInt(time.Now().UnixMilli(), 36) + randomHex(3)
}

func (d *Drop) noteHandler(w http.ResponseWriter, r *http.Request) {
	var in struct{ Text string }
	if err := json.NewDecoder(io.LimitReader(r.Body, dropMaxNote)).Decode(&in); err != nil {
		dropFail(w, 400, "Notes can be 100 KB at most.")
		return
	}
	text := strings.TrimSpace(strings.ReplaceAll(in.Text, "\r\n", "\n"))
	if text == "" {
		dropFail(w, 400, "Write something first.")
		return
	}
	title := strings.TrimSpace(strings.SplitN(text, "\n", 2)[0])
	if utf8.RuneCountInString(title) > 60 {
		title = string([]rune(title)[:59]) + "…"
	}
	now := time.Now().UnixMilli()
	tag := "from phone"
	if r.Header.Get("X-Drop-Device") == "kindleos" { // beamed from another KindleOS (beam.go)
		tag = "from Kindle"
	}
	note, _ := json.Marshal(map[string]any{"id": noteID(), "title": title, "body": text, "pinned": false,
		"tags": []string{tag}, "created": now, "updated": now})

	d.mu.Lock() // one writer at a time on the notes list
	var items []json.RawMessage
	raw, err := d.k.KV.Get("notes", "items")
	if err == nil && string(raw) != "null" {
		err = json.Unmarshal(raw, &items)
	}
	if err == nil {
		items = append([]json.RawMessage{note}, items...)
		var out []byte
		if out, err = json.Marshal(items); err == nil {
			_, err = d.k.KV.PutItems("notes", "items", raw, out) // (a page may be saving a note just now)
		}
	}
	d.mu.Unlock()
	if err != nil {
		dropFail(w, 500, "Couldn’t save the note.")
		return
	}
	d.k.Events.Publish("kv", map[string]any{"app": "notes", "key": "items", "by": "kernel"})
	d.add(dropItem{Kind: "note", Name: title, Info: fmt.Sprintf("%d words", len(strings.Fields(text)))})
	dropJSON(w, 200, map[string]any{"ok": true, "title": title})
}

// ---- a To-Do list another KindleOS shares with this one (share.go)

var shareKeyRe = regexp.MustCompile(`^[0-9a-f]{64}$`)

func (d *Drop) shareHandler(w http.ResponseWriter, r *http.Request) {
	var in struct{ Share, Key, List, Device, Addr string }
	if err := json.NewDecoder(io.LimitReader(r.Body, 8<<10)).Decode(&in); err != nil || !shareIDRe.MatchString(in.Share) || !shareKeyRe.MatchString(in.Key) {
		dropFail(w, 400, "That isn’t a shared list.")
		return
	}
	list := cleanListName(in.List)
	if list == "" {
		dropFail(w, 400, "The list needs a name.")
		return
	}
	device := cleanListName(in.Device)
	if device == "" {
		device = "another Kindle"
	}
	peer, ok := d.k.Share.peerAddr(in.Addr)
	if !ok {
		dropFail(w, 400, "That Kindle’s address isn’t on your home network.")
		return
	}
	addr, err := d.k.Share.accept(in.Share, in.Key, list, peer, device)
	if err != nil {
		dropFail(w, 400, err.Error())
		return
	}
	d.add(dropItem{Kind: "list", Name: list, Info: "Shared with " + device})
	dropJSON(w, 200, map[string]any{"ok": true, "addr": addr, "device": d.k.Share.deviceName()})
}

// ---- recipes, beamed whole from another KindleOS (beam.go)

func (d *Drop) recipeHandler(w http.ResponseWriter, r *http.Request) {
	var in Recipe
	if err := json.NewDecoder(io.LimitReader(r.Body, dropMaxNote*2)).Decode(&in); err != nil {
		dropFail(w, 400, "That isn’t a recipe.")
		return
	}
	clip := func(l []string) []string {
		out := []string{}
		for _, x := range l {
			if x = strings.TrimSpace(x); x != "" && len(out) < 200 {
				if utf8.RuneCountInString(x) > 2000 {
					x = string([]rune(x)[:2000])
				}
				out = append(out, x)
			}
		}
		return out
	}
	rec := &Recipe{Title: strings.TrimSpace(in.Title), Serves: in.Serves, Minutes: in.Minutes,
		Ingredients: clip(in.Ingredients), Steps: clip(in.Steps), Source: in.Source, Site: in.Site}
	if rec.Title == "" || (len(rec.Ingredients) == 0 && len(rec.Steps) == 0) {
		dropFail(w, 400, "That recipe is empty.")
		return
	}
	if utf8.RuneCountInString(rec.Title) > 200 {
		rec.Title = string([]rune(rec.Title)[:200])
	}
	if err := d.k.saveRecipe(rec); err != nil {
		dropFail(w, 500, "Couldn’t save the recipe.")
		return
	}
	it := dropItem{Kind: "recipe", Name: rec.Title, ID: rec.ID, Info: fmt.Sprintf("%d steps", len(rec.Steps))}
	d.add(it)
	dropJSON(w, 200, map[string]any{"ok": true, "title": rec.Title})
}

// ---- links

var bookMIME = map[string]string{
	"application/pdf":                ".pdf",
	"application/epub+zip":           ".epub",
	"application/x-mobipocket-ebook": ".mobi",
	"application/vnd.amazon.ebook":   ".azw",
}

func (d *Drop) linkHandler(w http.ResponseWriter, r *http.Request) {
	var in struct{ URL string }
	if err := json.NewDecoder(io.LimitReader(r.Body, 8<<10)).Decode(&in); err != nil {
		dropFail(w, 400, "Bad request")
		return
	}
	raw := strings.TrimSpace(in.URL)
	if strings.HasPrefix(strings.ToLower(raw), "webcal") {
		d.subscribe(w, raw)
		return
	}
	if !strings.Contains(raw, "://") {
		raw = "https://" + raw
	}
	u, err := url.Parse(raw)
	if err != nil || (u.Scheme != "http" && u.Scheme != "https") || u.Host == "" {
		dropFail(w, 400, "That isn’t a web address.")
		return
	}
	req, _ := http.NewRequest(http.MethodGet, u.String(), nil)
	req.Header.Set("User-Agent", "Mozilla/5.0 (KindleOS "+Version+"; reader)")
	req.Header.Set("Accept", "text/html,application/xhtml+xml,application/pdf,application/epub+zip,*/*;q=0.5")
	resp, err := d.client.Do(req)
	if isLocalErr(err) {
		dropFail(w, 400, "That address is on this Kindle or a local link; it can’t be fetched.")
		return
	}
	if err != nil {
		dropFail(w, 502, "Couldn’t reach "+u.Hostname()+". Is the Kindle online?")
		return
	}
	defer resp.Body.Close()
	if resp.StatusCode >= 400 {
		dropFail(w, 502, saidNo{u.Hostname(), resp.StatusCode}.Error())
		return
	}
	final := resp.Request.URL // after redirects
	ct, params, _ := mime.ParseMediaType(resp.Header.Get("Content-Type"))
	if ct == "text/calendar" || strings.EqualFold(path.Ext(final.Path), ".ics") {
		resp.Body.Close()
		d.subscribe(w, u.String()) // a calendar: subscribe to it (the address, not the redirect)
		return
	}
	docs, err := d.k.userFolder("Books")
	if err != nil {
		dropFail(w, 500, "The Kindle’s storage can’t be written to just now.")
		return
	}

	// a book or a PDF: saved as it is
	ext := bookMIME[ct]
	if e := strings.ToLower(path.Ext(final.Path)); ext == "" && bookExt[e] && e != ".txt" {
		ext = e
	}
	if ext != "" {
		name := ""
		if _, p, err := mime.ParseMediaType(resp.Header.Get("Content-Disposition")); err == nil {
			name = p["filename"]
		}
		if name == "" {
			name, _ = url.PathUnescape(path.Base(final.Path))
		}
		name = cleanName(name)
		if !strings.EqualFold(filepath.Ext(name), ext) {
			name += ext
		}
		dst, n, err := d.save(docs, name, resp.Body)
		if err != nil {
			dropFail(w, 400, err.Error())
			return
		}
		it := dropItem{Kind: "book", Name: filepath.Base(dst), Path: d.rel(dst), Size: n, Info: sizeText(n) + " · " + final.Hostname()}
		d.add(it)
		dropJSON(w, 200, map[string]any{"saved": []dropItem{it}})
		return
	}

	var art *bookread.Article
	switch {
	case ct == "text/html" || ct == "application/xhtml+xml":
		page, err := readAnswer(resp, 8<<20)
		if err != nil {
			dropFail(w, 502, err.Error())
			return
		}
		// a recipe page: kept in Cooking, not as an article (recipe.go)
		if rec, err := ExtractRecipe(page, final); err == nil {
			if err := d.k.saveRecipe(rec); err != nil {
				dropFail(w, 500, err.Error())
				return
			}
			it := dropItem{Kind: "recipe", Name: rec.Title, ID: rec.ID, Info: fmt.Sprintf("%d steps · %s", len(rec.Steps), rec.Site)}
			d.add(it)
			dropJSON(w, 200, map[string]any{"saved": []dropItem{it}})
			return
		}
		art, err = bookread.ExtractArticle(bytes.NewReader(page), resp.Header.Get("Content-Type"), final)
		if err != nil {
			dropFail(w, 422, "Couldn’t find an article on that page.")
			return
		}
	case ct == "text/plain":
		b, err := readAnswer(resp, 4<<20)
		if err != nil {
			dropFail(w, 502, err.Error())
			return
		}
		title, _ := url.PathUnescape(strings.TrimSuffix(path.Base(final.Path), path.Ext(final.Path)))
		art = &bookread.Article{Title: title, Site: strings.TrimPrefix(final.Hostname(), "www."), URL: final.String()}
		if params["charset"] == "" || strings.EqualFold(params["charset"], "utf-8") {
			for _, p := range strings.Split(strings.ReplaceAll(string(b), "\r\n", "\n"), "\n\n") {
				if p = strings.TrimSpace(p); p != "" {
					art.Blocks = append(art.Blocks, p)
				}
			}
		}
		if len(art.Blocks) == 0 {
			dropFail(w, 422, "That text file is empty or not UTF‑8.")
			return
		}
	default:
		dropFail(w, 415, "That link isn’t a web page or a book.")
		return
	}
	mins := (art.Words() + 229) / 230
	dst, _, err := d.save(filepath.Join(filepath.Dir(docs), "Articles"), cleanName(art.Title)+".txt", strings.NewReader(art.Text()))
	if err != nil {
		dropFail(w, 500, err.Error())
		return
	}
	it := dropItem{Kind: "article", Name: art.Title, Path: d.rel(dst), Info: fmt.Sprintf("%d min read · %s", mins, art.Site)}
	d.add(it)
	dropJSON(w, 200, map[string]any{"saved": []dropItem{it}})
}

// subscribe adds a calendar link as a Calendar subscription.
func (d *Drop) subscribe(w http.ResponseWriter, raw string) {
	fd, err := d.k.Feeds.Add(raw, "")
	if err != nil {
		dropFail(w, 400, err.Error())
		return
	}
	n := fmt.Sprintf("%d upcoming events", fd.Count)
	if fd.Count == 1 {
		n = "1 upcoming event"
	}
	it := dropItem{Kind: "calendar", Name: fd.Name, Info: "Subscribed · " + n}
	d.add(it)
	dropJSON(w, 200, map[string]any{"saved": []dropItem{it}})
}

// ---- the Kindle's side

func (k *Kernel) dropRoutes(mux *routeMux) {
	mux.HandleFunc("/api/drop", func(w http.ResponseWriter, r *http.Request) {
		writeJSON(w, k.Drop.State())
	})
	mux.HandleFunc("/api/drop/start", func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodPost {
			writeErr(w, 405, errors.New("POST only"))
			return
		}
		writeJSON(w, k.Drop.Start())
	})
	mux.HandleFunc("/api/drop/stop", func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodPost {
			writeErr(w, 405, errors.New("POST only"))
			return
		}
		k.Drop.Stop("")
		writeJSON(w, k.Drop.State())
	})
}
