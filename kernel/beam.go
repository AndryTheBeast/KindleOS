package main

// Beam: send a note, a deck of flashcards, a recipe or a book to another
// KindleOS on the same Wi-Fi. The other Kindle opens Receive, which shows its
// address and a PIN; this Kindle signs in there with the PIN, as a phone
// would (drop.go), and sends the item through the same actions:
//
//   note    → /drop/note   (tagged "from Kindle")
//   deck    → /drop/file   as a tab-separated file (commas in cards survive)
//   recipe  → /drop/recipe the whole recipe
//   book    → /drop/file   the file from documents/
//
//   POST /api/beam {address, pin, kind, id, remember?}   → {ok, to: the other Kindle's name}
//   POST /api/beam {to: a known Kindle's id, kind, id}   (peers.go: one tap, no PIN)
//
// The address must be on the home network (a private address, or this
// computer's loopback in the simulator): Beam never sends anything to the
// internet. The last address is remembered (kv beam/last) by the shell.

import (
	"bytes"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"mime/multipart"
	"net"
	"net/http"
	"net/http/cookiejar"
	"net/url"
	"os"
	"path/filepath"
	"strings"
	"time"
)

// beamAddr turns "192.168.1.20", "192.168.1.20:8017" or the full address
// Receive shows into host:port, refusing anything but the home network.
func (k *Kernel) beamAddr(in string) (string, error) {
	s := strings.TrimSpace(in)
	if s == "" {
		return "", errors.New("Type the address the other Kindle shows on its Receive screen")
	}
	if !strings.Contains(s, "://") {
		s = "http://" + s
	}
	u, err := url.Parse(s)
	if err != nil || u.Hostname() == "" {
		return "", errors.New("That isn’t an address such as 192.168.1.20:8017")
	}
	ip := net.ParseIP(u.Hostname())
	if ip == nil {
		return "", errors.New("Type the numbers of the address, such as 192.168.1.20:8017")
	}
	if !(ip.IsPrivate() || (k.Sim && ip.IsLoopback())) {
		return "", errors.New("Beam only sends to a Kindle on your home network")
	}
	port := u.Port()
	if port == "" {
		port = fmt.Sprint(dropPort)
	}
	return net.JoinHostPort(ip.String(), port), nil
}

type beamClient struct {
	base string
	c    *http.Client
	// to a known Kindle (peers.go): its listener's /peer/… in place of
	// Receive's /drop/…, signed with the pair's key, no PIN
	peer func(path, ctype string, body io.Reader) (*http.Request, error)
}

func (b *beamClient) do(path, ctype string, body io.Reader, out any) error {
	var req *http.Request
	var err error
	if b.peer != nil {
		req, err = b.peer("/peer/"+strings.TrimPrefix(path, "/drop/"), ctype, body)
	} else if req, err = http.NewRequest("POST", b.base+path, body); err == nil {
		req.Header.Set("X-Drop", "1")
		req.Header.Set("X-Drop-Device", "kindleos")
		req.Header.Set("Content-Type", ctype)
	}
	if err != nil {
		return err
	}
	resp, err := b.c.Do(req)
	if err != nil {
		if b.peer != nil {
			return errBeamUnreachable
		}
		return errors.New("Can’t reach the other Kindle: is its Receive screen open, on the same Wi-Fi?")
	}
	defer resp.Body.Close()
	var r struct {
		Error string
		Name  string
	}
	data, _ := io.ReadAll(io.LimitReader(resp.Body, 1<<20))
	_ = json.Unmarshal(data, &r)
	if resp.StatusCode != 200 {
		if r.Error == "" {
			r.Error = fmt.Sprintf("The other Kindle answered %d", resp.StatusCode)
		}
		return errors.New(r.Error)
	}
	if out != nil {
		return json.Unmarshal(data, out)
	}
	return nil
}

func (b *beamClient) file(name string, data io.Reader) error {
	var buf bytes.Buffer
	mw := multipart.NewWriter(&buf)
	fw, err := mw.CreateFormFile("file", name)
	if err != nil {
		return err
	}
	if _, err := io.Copy(fw, data); err != nil {
		return err
	}
	_ = mw.Close()
	return b.do("/drop/file", mw.FormDataContentType(), &buf, nil)
}

func beamCell(s string) string {
	return strings.TrimSpace(strings.NewReplacer("\t", " ", "\r\n", " ", "\n", " ", "\r", " ").Replace(s))
}

var errBeamUnreachable = errors.New("unreachable")

// Beam sends one item with the PIN of the other Kindle's Receive; it
// answers the other Kindle's name.
func (k *Kernel) Beam(address, pin, kind, id string) (string, error) {
	return k.BeamTo(address, pin, kind, id, false, "")
}

// BeamTo: as Beam; remember pairs the two Kindles after a good send
// (peers.go), and to (a known Kindle's id) sends without address or PIN.
func (k *Kernel) BeamTo(address, pin, kind, id string, remember bool, to string) (string, error) {
	jar, _ := cookiejar.New(nil)
	b := &beamClient{c: &http.Client{Timeout: 10 * time.Minute, Jar: jar}}
	var known *knownKindle
	if to != "" {
		if known = k.Peers.find(to); known == nil {
			return "", errors.New("That Kindle isn’t known any more: beam with its address and PIN")
		}
		b.peer = func(path, ctype string, body io.Reader) (*http.Request, error) {
			return k.Peers.request(known, path, ctype, body)
		}
	} else {
		addr, err := k.beamAddr(address)
		if err != nil {
			return "", err
		}
		b.base = "http://" + addr
	}

	// what to send, found before signing in (a missing item needs no PIN try)
	var send func() error
	switch kind {
	case "note":
		var notes []map[string]any
		_ = k.KV.GetInto("notes", "items", &notes)
		var n map[string]any
		for _, x := range notes {
			if str2(x, "id") == id {
				n = x
			}
		}
		if n == nil {
			return "", errors.New("That note isn’t there any more.")
		}
		title, body := strings.TrimSpace(str2(n, "title")), str2(n, "body")
		text := body
		if title != "" && !strings.HasPrefix(strings.TrimSpace(body), title) {
			text = title + "\n\n" + body
		}
		if strings.TrimSpace(text) == "" {
			return "", errors.New("The note is empty")
		}
		send = func() error {
			raw, _ := json.Marshal(map[string]string{"text": text})
			return b.do("/drop/note", "application/json", bytes.NewReader(raw), nil)
		}
	case "highlight":
		// a highlight lands as a note: the book, the passage, where it's from
		c := k.Highlights.Find(id)
		if c == nil {
			return "", errors.New("That highlight isn’t there any more.")
		}
		text := c.Book + "\n\n" + clipNoteText(*c)
		send = func() error {
			raw, _ := json.Marshal(map[string]string{"text": text})
			return b.do("/drop/note", "application/json", bytes.NewReader(raw), nil)
		}
	case "list":
		// a To-Do list, shared: both Kindles keep it in step (share.go)
		name := strings.TrimSpace(id)
		if !k.Share.hasList(name) {
			return "", errors.New("That list isn’t there any more.")
		}
		for _, sh := range k.Share.load() {
			if sh.List == name {
				return "", fmt.Errorf("“%s” is already shared with %s", name, sh.Device)
			}
		}
		mine, err := k.Share.listenAddr()
		if err != nil {
			return "", err
		}
		shareID, key := randomHex(16), randomHex(32)
		send = func() error {
			var out struct{ Addr, Device string }
			raw, _ := json.Marshal(map[string]string{"share": shareID, "key": key, "list": name, "device": k.Share.deviceName(), "addr": mine})
			if err := b.do("/drop/share", "application/json", bytes.NewReader(raw), &out); err != nil {
				return err
			}
			peer, ok := k.Share.peerAddr(out.Addr)
			if !ok {
				return errors.New("The other Kindle answered an address that isn’t on your home network")
			}
			device := cleanListName(out.Device)
			if device == "" {
				device = "the other Kindle"
			}
			k.Share.Start(shareID, key, name, peer, device)
			k.Share.syncOne(shareID) // the first sync; an error stays on the share, as later ones do
			return nil
		}
	case "deck":
		var dk *deck
		for _, d := range k.Cards.decks() {
			if d.ID == id {
				d := d
				dk = &d
			}
		}
		if dk == nil {
			return "", errors.New("That deck isn’t there any more.")
		}
		if len(dk.Cards) == 0 {
			return "", errors.New("The deck has no cards")
		}
		var sb strings.Builder
		for _, c := range dk.Cards {
			sb.WriteString(beamCell(c.Front) + "\t" + beamCell(c.Back) + "\n")
		}
		name := cleanName(dk.Name)
		if name == "" {
			name = "Deck"
		}
		send = func() error { return b.file(name+".tsv", strings.NewReader(sb.String())) }
	case "recipe":
		var list []Recipe
		_ = k.KV.GetInto("cook", "recipes", &list)
		var r *Recipe
		for i := range list {
			if list[i].ID == id {
				r = &list[i]
			}
		}
		if r == nil {
			return "", errors.New("That recipe isn’t there any more.")
		}
		send = func() error {
			raw, _ := json.Marshal(r)
			return b.do("/drop/recipe", "application/json", bytes.NewReader(raw), nil)
		}
	case "book":
		docs := filepath.Join(k.userRoot(), "documents")
		p, err := safeJoin(docs, strings.TrimPrefix(filepath.ToSlash(id), "documents/"))
		if err != nil {
			return "", errors.New("That book isn’t in documents")
		}
		fi, err := os.Stat(p)
		if err != nil || fi.IsDir() {
			return "", errors.New("That book isn’t there any more.")
		}
		if !bookExt[strings.ToLower(filepath.Ext(p))] {
			return "", errors.New("Only books can be beamed: " + bookTypes)
		}
		if fi.Size() > dropMaxFile {
			return "", errors.New("Books can be 200 MB at most")
		}
		send = func() error {
			f, err := os.Open(p)
			if err != nil {
				return err
			}
			defer f.Close()
			return b.file(filepath.Base(p), f)
		}
	default:
		return "", errors.New("Beam sends notes, highlights, lists, decks, recipes and books")
	}

	if known != nil {
		err := send()
		if err == errBeamUnreachable {
			// it may have a new address: look for it once, then try again
			if addr, ok := k.Peers.Locate(known.ID); ok {
				known.Addr = addr
				err = send()
			}
		}
		if err == errBeamUnreachable {
			return "", fmt.Errorf("Can’t reach %s: is it awake, on the same Wi-Fi?", known.Name)
		}
		if err != nil {
			return "", err
		}
		k.Peers.moved(known.ID, known.Addr)
		return known.Name, nil
	}
	var who struct{ Name string }
	raw, _ := json.Marshal(map[string]string{"pin": pin})
	if err := b.do("/drop/pin", "application/json", bytes.NewReader(raw), &who); err != nil {
		return "", err
	}
	if err := send(); err != nil {
		return "", err
	}
	if remember {
		if err := k.Peers.pairWith(b); err != nil {
			return "", fmt.Errorf("Sent, but %s wasn’t remembered: %v", who.Name, err)
		}
	}
	return who.Name, nil
}

func (k *Kernel) beamRoutes(mux *routeMux) {
	mux.HandleFunc("/api/beam", func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodPost {
			writeErr(w, 405, errors.New("POST only"))
			return
		}
		var in struct {
			Address, Pin, Kind, ID, To string
			Remember                   bool
		}
		if err := readJSON(r, &in); err != nil {
			writeErr(w, 400, err)
			return
		}
		to, err := k.BeamTo(in.Address, in.Pin, in.Kind, in.ID, in.Remember, in.To)
		if err != nil {
			writeErr(w, 400, err)
			return
		}
		writeJSON(w, map[string]any{"ok": true, "to": to})
	})
}
