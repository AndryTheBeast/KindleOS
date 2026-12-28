package main

// Known Kindles: a Kindle paired once, so the next Beam needs one tap and
// no PIN, and a shared list finds its peer again after the router hands out
// a new address.
//
// Pairing rides on a Beam with the PIN (beam.go, "Remember this Kindle"):
// signed in to the other Kindle's Receive, this Kindle sends
//
//	POST /drop/pair {id, name, key, addr} → {id, name, addr}
//
// its own id (random, made once), its name, a fresh 256-bit key and the
// address of its listener; the other answers with its own. Both keep the
// other (kv peers/list; the key in secrets). From then on either sends to
// the other's listener (the shared lists' one, port 8021, open while a list
// is shared or a Kindle is known):
//
//	POST <peer>/peer/note | file | recipe | share   as Receive's /drop/…
//	POST <peer>/peer/forget                         it forgot this Kindle
//	POST <peer>/peer/pet                            its pet comes to visit, or goes home (petfriends.go)
//	GET  <peer>/peer/hello?id=<asker>&nonce=<n>     → {proof}: HMAC(key, n)
//
// every POST with X-Peer (the sender's id), X-Peer-Key and X-Peer-Port (its
// listener's port: the receiver follows the sender to the address the call
// came from). A wrong key answers 403 and slows the next. When a known
// Kindle doesn't answer, this one asks every address of its Wi-Fi network
// for /peer/hello and keeps the one that proves it holds the key; shared
// lists with that Kindle move with it.
//
// Routes: GET /api/peers → {me: {id, name}, list}, POST /api/peers/forget {id}.

import (
	"bytes"
	"context"
	"crypto/hmac"
	"crypto/rand"
	"crypto/sha256"
	"crypto/subtle"
	"encoding/hex"
	"encoding/json"
	"errors"
	"io"
	"net"
	"net/http"
	"strconv"
	"strings"
	"sync"
	"time"
)

const peersMax = 8

type knownKindle struct {
	ID    string `json:"id"`
	Name  string `json:"name"`
	Addr  string `json:"addr"` // its listener, host:port
	Since int64  `json:"since"`
	Last  int64  `json:"last,omitempty"` // the last time something went either way
}

type Peers struct {
	k        *Kernel
	mu       sync.Mutex
	fails    int
	lastScan map[string]time.Time
	// tests: where to look, how long a wrong key waits
	candidates func(port string) []string
	failDelay  time.Duration
	scanEvery  time.Duration
}

func NewPeers(k *Kernel) *Peers {
	return &Peers{k: k, lastScan: map[string]time.Time{}, failDelay: time.Second, scanEvery: 10 * time.Minute,
		candidates: func(port string) []string {
			var out []string
			for _, h := range localHosts() {
				out = append(out, net.JoinHostPort(h, port))
			}
			return out
		}}
}

func peerSecret(id string) string { return "peer-" + id }

func peerProof(key, nonce string) string {
	m := hmac.New(sha256.New, []byte(key))
	m.Write([]byte("kindleos peer hello " + nonce))
	return hex.EncodeToString(m.Sum(nil))
}

// Me is this Kindle's own id, made once.
func (p *Peers) Me() string {
	p.mu.Lock()
	defer p.mu.Unlock()
	var id string
	_ = p.k.KV.GetInto("peers", "me", &id)
	if !shareIDRe.MatchString(id) {
		id = randomHex(16)
		raw, _ := json.Marshal(id)
		_ = p.k.KV.Put("peers", "me", raw)
	}
	return id
}

func (p *Peers) loadLocked() []*knownKindle {
	var l []*knownKindle
	_ = p.k.KV.GetInto("peers", "list", &l)
	out := l[:0]
	for _, x := range l {
		// (one without its key came with a backup from another Kindle: not known here)
		if x != nil && shareIDRe.MatchString(x.ID) && p.key(x.ID) != "" {
			out = append(out, x)
		}
	}
	return out
}

func (p *Peers) saveLocked(l []*knownKindle) {
	if l == nil {
		l = []*knownKindle{}
	}
	raw, _ := json.Marshal(l)
	_ = p.k.KV.Put("peers", "list", raw)
	p.k.Events.Publish("peers", map[string]any{"n": len(l)})
}

// List answers the known Kindles, the newest first.
func (p *Peers) List() []knownKindle {
	p.mu.Lock()
	defer p.mu.Unlock()
	out := []knownKindle{}
	for _, x := range p.loadLocked() {
		out = append(out, *x)
	}
	return out
}

func (p *Peers) Count() int { return len(p.List()) }

func (p *Peers) find(id string) *knownKindle {
	for _, x := range p.List() {
		if x.ID == id {
			x := x
			return &x
		}
	}
	return nil
}

func (p *Peers) key(id string) string {
	v, _ := p.k.Secrets.Get(peerSecret(id)).(string)
	return v
}

// remember keeps (or renews) a known Kindle.
func (p *Peers) remember(id, name, addr, key string) error {
	if name = cleanListName(name); name == "" {
		name = "Kindle"
	}
	p.mu.Lock()
	l := p.loadLocked()
	var kk *knownKindle
	for _, x := range l {
		if x.ID == id {
			kk = x
		}
	}
	if kk == nil {
		if len(l) >= peersMax {
			p.mu.Unlock()
			return errors.New("This Kindle knows 8 Kindles already: forget one in Settings › Known Kindles")
		}
		kk = &knownKindle{ID: id, Since: time.Now().UnixMilli()}
		l = append([]*knownKindle{kk}, l...)
	}
	kk.Name, kk.Addr, kk.Last = name, addr, time.Now().UnixMilli()
	_ = p.k.Secrets.Set(peerSecret(id), key)
	p.saveLocked(l)
	p.mu.Unlock()
	return p.k.Share.ensureServer()
}

// moved: a known Kindle answers at another address now; its shared lists
// follow it.
func (p *Peers) moved(id, addr string) {
	p.mu.Lock()
	l := p.loadLocked()
	old := ""
	for _, x := range l {
		if x.ID == id {
			if x.Addr != addr {
				old, x.Addr = x.Addr, addr
			}
			x.Last = time.Now().UnixMilli()
		}
	}
	p.saveLocked(l)
	p.mu.Unlock()
	if old != "" {
		p.k.Share.repoint(old, addr)
	}
}

// Forget drops a known Kindle here and tells it (if it answers).
func (p *Peers) Forget(id string, tell bool) error {
	kk := p.find(id)
	if kk == nil {
		return errors.New("That Kindle isn’t known")
	}
	if tell {
		c := &http.Client{Timeout: 5 * time.Second}
		if req, err := p.request(kk, "/peer/forget", "application/json", strings.NewReader("{}")); err == nil {
			if resp, err := c.Do(req); err == nil {
				resp.Body.Close()
			}
		}
	}
	p.mu.Lock()
	l := p.loadLocked()
	out := l[:0]
	for _, x := range l {
		if x.ID != id {
			out = append(out, x)
		}
	}
	_ = p.k.Secrets.Set(peerSecret(id), nil)
	p.saveLocked(out)
	p.mu.Unlock()
	go p.k.Share.ensureServer()
	return nil
}

// request is a POST to a known Kindle's listener, signed as this Kindle.
func (p *Peers) request(kk *knownKindle, path, ctype string, body io.Reader) (*http.Request, error) {
	req, err := http.NewRequest("POST", "http://"+kk.Addr+path, body)
	if err != nil {
		return nil, err
	}
	req.Header.Set("Content-Type", ctype)
	req.Header.Set("X-Peer", p.Me())
	req.Header.Set("X-Peer-Key", p.key(kk.ID))
	req.Header.Set("X-Drop-Device", "kindleos")
	if mine, err := p.k.Share.listenAddr(); err == nil {
		if _, port, err := net.SplitHostPort(mine); err == nil {
			req.Header.Set("X-Peer-Port", port)
		}
	}
	return req, nil
}

// Locate looks for a known Kindle that stopped answering: every address of
// this Kindle's network is asked to prove it holds the pair's key. At most
// once in ten minutes for each Kindle.
func (p *Peers) Locate(id string) (string, bool) {
	kk := p.find(id)
	key := p.key(id)
	if kk == nil || key == "" {
		return "", false
	}
	p.mu.Lock()
	if t, ok := p.lastScan[id]; ok && time.Since(t) < p.scanEvery {
		p.mu.Unlock()
		return "", false
	}
	p.lastScan[id] = time.Now()
	p.mu.Unlock()
	_, port, err := net.SplitHostPort(kk.Addr)
	if err != nil {
		return "", false
	}
	me := p.Me()
	var bases []string
	for _, a := range p.candidates(port) {
		if a != kk.Addr {
			bases = append(bases, "http://"+a)
		}
	}
	found := findAmong(context.Background(), bases, func(ctx context.Context, c *http.Client, base string) bool {
		nb := make([]byte, 16)
		if _, err := rand.Read(nb); err != nil {
			return false
		}
		nonce := hex.EncodeToString(nb)
		req, err := http.NewRequestWithContext(ctx, "GET", base+"/peer/hello?id="+me+"&nonce="+nonce, nil)
		if err != nil {
			return false
		}
		resp, err := c.Do(req)
		if err != nil {
			return false
		}
		defer resp.Body.Close()
		var out struct{ Proof string }
		if resp.StatusCode != 200 || json.NewDecoder(io.LimitReader(resp.Body, 4096)).Decode(&out) != nil {
			return false
		}
		return hmac.Equal([]byte(out.Proof), []byte(peerProof(key, nonce)))
	})
	if found == "" {
		return "", false
	}
	addr := strings.TrimPrefix(found, "http://")
	p.moved(id, addr)
	return addr, true
}

// byAddr: the known Kindle whose listener is at addr.
func (p *Peers) byAddr(addr string) *knownKindle {
	for _, x := range p.List() {
		if x.Addr == addr {
			x := x
			return &x
		}
	}
	return nil
}

// ---------------------------------------------------------------- the listener's side

// routes adds the known Kindles' routes to the shared lists' listener.
func (p *Peers) routes(mux *http.ServeMux) {
	d := p.k.Drop
	mux.HandleFunc("/peer/hello", func(w http.ResponseWriter, r *http.Request) {
		id, nonce := r.URL.Query().Get("id"), r.URL.Query().Get("nonce")
		key := ""
		if shareIDRe.MatchString(id) && len(nonce) >= 16 && len(nonce) <= 64 {
			key = p.key(id)
		}
		if key == "" {
			dropFail(w, 404, "Not known here.")
			return
		}
		dropJSON(w, 200, map[string]any{"proof": peerProof(key, nonce)})
	})
	got := func(what string, next http.HandlerFunc) http.HandlerFunc {
		return func(w http.ResponseWriter, r *http.Request) {
			kk, ok := p.authed(w, r)
			if !ok {
				return
			}
			rec := &statusWriter{ResponseWriter: w, code: 200}
			next(rec, r)
			if rec.code == 200 {
				name := ""
				d.mu.Lock()
				if len(d.items) > 0 {
					name = d.items[0].Name
				}
				d.mu.Unlock()
				p.k.Notify.Post("beam", kk.Name+" sent "+what, name)
			}
		}
	}
	mux.HandleFunc("/peer/note", got("a note", d.noteHandler))
	mux.HandleFunc("/peer/file", got("a file", d.fileHandler))
	mux.HandleFunc("/peer/recipe", got("a recipe", d.recipeHandler))
	mux.HandleFunc("/peer/share", got("a shared list", d.shareHandler))
	// the pets of two known Kindles visit each other (petfriends.go)
	mux.HandleFunc("/peer/pet", func(w http.ResponseWriter, r *http.Request) {
		kk, ok := p.authed(w, r)
		if !ok {
			return
		}
		if p.k.Pet == nil {
			dropFail(w, 409, "Nobody is at home there yet.")
			return
		}
		p.k.Pet.peerPet(kk, w, r)
	})
	mux.HandleFunc("/peer/forget", func(w http.ResponseWriter, r *http.Request) {
		kk, ok := p.authed(w, r)
		if !ok {
			return
		}
		_ = p.Forget(kk.ID, false)
		p.k.Notify.Post("beam", kk.Name+" isn’t a known Kindle any more", "It forgot this Kindle. Beam to it with a PIN again to pair.")
		dropJSON(w, 200, map[string]any{"ok": true})
	})
}

type statusWriter struct {
	http.ResponseWriter
	code int
}

func (s *statusWriter) WriteHeader(c int) { s.code = c; s.ResponseWriter.WriteHeader(c) }

// authed finds the sender among the known Kindles by its id and key; it
// follows it to the address the call came from.
func (p *Peers) authed(w http.ResponseWriter, r *http.Request) (*knownKindle, bool) {
	if r.Method != http.MethodPost {
		dropFail(w, 405, "POST only")
		return nil, false
	}
	id := r.Header.Get("X-Peer")
	key := ""
	if shareIDRe.MatchString(id) {
		key = p.key(id)
	}
	kk := p.find(id)
	ok := kk != nil && key != "" && subtle.ConstantTimeCompare([]byte(key), []byte(r.Header.Get("X-Peer-Key"))) == 1
	p.mu.Lock()
	if ok {
		p.fails = 0
	} else {
		p.fails++
	}
	slow := p.fails > 3
	p.mu.Unlock()
	if !ok {
		if slow {
			time.Sleep(p.failDelay)
		}
		dropFail(w, 403, "This Kindle doesn’t know that one: beam with the PIN to pair again.")
		return nil, false
	}
	addr := kk.Addr
	if host, _, err := net.SplitHostPort(r.RemoteAddr); err == nil {
		if n, err := strconv.Atoi(r.Header.Get("X-Peer-Port")); err == nil && n > 0 && n < 65536 {
			if a, ok := p.k.Share.peerAddr(net.JoinHostPort(host, strconv.Itoa(n))); ok {
				addr = a
			}
		}
	}
	p.moved(id, addr)
	kk.Addr = addr
	return kk, true
}

// pairHandler: /drop/pair on Receive, signed in with the PIN.
func (d *Drop) pairHandler(w http.ResponseWriter, r *http.Request) {
	var in struct{ ID, Name, Key, Addr string }
	if err := json.NewDecoder(io.LimitReader(r.Body, 8<<10)).Decode(&in); err != nil || !shareIDRe.MatchString(in.ID) || !shareKeyRe.MatchString(in.Key) {
		dropFail(w, 400, "That isn’t a Kindle asking to be remembered.")
		return
	}
	p := d.k.Peers
	if in.ID == p.Me() {
		// a Kindle beaming to itself has nothing to remember
		dropJSON(w, 200, map[string]any{"ok": true, "id": in.ID})
		return
	}
	peer, ok := d.k.Share.peerAddr(in.Addr)
	if !ok {
		dropFail(w, 400, "That Kindle’s address isn’t on your home network.")
		return
	}
	mine, err := d.k.Share.listenAddr()
	if err != nil {
		dropFail(w, 400, err.Error())
		return
	}
	if err := p.remember(in.ID, in.Name, peer, in.Key); err != nil {
		dropFail(w, 400, err.Error())
		return
	}
	name := cleanListName(in.Name)
	if name == "" {
		name = "Kindle"
	}
	d.add(dropItem{Kind: "kindle", Name: name, Info: "A known Kindle now: it sends without a PIN"})
	dropJSON(w, 200, map[string]any{"ok": true, "id": p.Me(), "name": d.k.Share.deviceName(), "addr": mine})
}

// pairWith asks the Kindle b is signed in to (its Receive) to remember this
// one, and remembers it.
func (p *Peers) pairWith(b *beamClient) error {
	mine, err := p.k.Share.listenAddr()
	if err != nil {
		return err
	}
	key := randomHex(32)
	var out struct{ ID, Name, Addr string }
	raw, _ := json.Marshal(map[string]string{"id": p.Me(), "name": p.k.Share.deviceName(), "key": key, "addr": mine})
	if err := b.do("/drop/pair", "application/json", bytes.NewReader(raw), &out); err != nil {
		return err
	}
	if out.ID == p.Me() {
		return nil
	}
	addr, ok := p.k.Share.peerAddr(out.Addr)
	if !ok || !shareIDRe.MatchString(out.ID) {
		return errors.New("The other Kindle’s answer can’t be used to remember it")
	}
	return p.remember(out.ID, out.Name, addr, key)
}

func (k *Kernel) peerRoutes(mux *routeMux) {
	mux.HandleFunc("/api/peers", func(w http.ResponseWriter, r *http.Request) {
		writeJSON(w, map[string]any{"me": map[string]string{"id": k.Peers.Me(), "name": k.Share.deviceName()}, "list": k.Peers.List()})
	})
	mux.HandleFunc("/api/peers/forget", func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodPost {
			writeErr(w, 405, errors.New("POST only"))
			return
		}
		var in struct{ ID string }
		if err := readJSON(r, &in); err != nil {
			writeErr(w, 400, err)
			return
		}
		if err := k.Peers.Forget(in.ID, true); err != nil {
			writeErr(w, 400, err)
			return
		}
		writeJSON(w, map[string]any{"ok": true, "list": k.Peers.List()})
	})
}
