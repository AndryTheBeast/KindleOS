package main

// Shared lists: a To-Do list kept in step between two Kindles with KindleOS
// on the same Wi-Fi.
//
// Sharing starts like a Beam (beam.go, kind "list"): the other Kindle opens
// Receive, you type its address and PIN, and this Kindle sends its drop
// server POST /drop/share {share, key, list, device, addr}: a random id for
// the share, a random 256-bit key, the list's name, this Kindle's name and
// the address of its share listener. The other Kindle keeps the share (the key
// in secrets), joins or makes a list of that name and answers with its own
// listener's address. From then on either Kindle syncs with the other:
//
//	POST <peer>/share/sync   X-Share-Key: <key>   {share, device, addr, items}
//	                         → {device, items}: the merged list
//	POST <peer>/share/stop   X-Share-Key: <key>   {share}
//
// The share listener (port 8021, the Wi-Fi address only) is a separate tiny
// server with just those two routes, open only while a list is shared; every
// call needs the share's key, compared in constant time, and a wrong one
// slows the next. Nothing of /api is reachable through it.
//
// Merging: for each item of the list, both Kindles remember a mark: the
// item's hash (without its list name, which may differ) and when it last
// changed, or a tombstone for a deleted one (kept 30 days, so a deletion
// isn't undone by the other Kindle's older copy). A sync sends every mark
// with its item; each item ends as the side with the later change has it
// (equal times: the larger hash, so both sides pick the same). Marks are
// stamped when the kernel sees a change: right after the To-Do app saves
// (the kv route calls Soon), before each sync, and every two minutes. A task
// the other Kindle deleted goes to Recently deleted here, so it can be put
// back; moving a task to another list takes it out of the shared one.
//
// Routes: GET /api/share, POST /api/share/sync {id?}, POST /api/share/stop {id}.

import (
	"bytes"
	"context"
	"crypto/sha256"
	"crypto/subtle"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net"
	"net/http"
	"os/exec"
	"regexp"
	"sort"
	"strconv"
	"strings"
	"sync"
	"time"
	"unicode/utf8"
)

const (
	sharePort    = 8021
	shareSimAddr = "127.0.0.1:8021"
	shareKeep    = 30 * 24 * time.Hour // how long a deletion is remembered
	shareEvery   = 2 * time.Minute
	shareMaxBody = 4 << 20
	shareMaxList = 2000 // items in one shared list
)

var shareIDRe = regexp.MustCompile(`^[0-9a-f]{32}$`)

type shareMark struct {
	H   string `json:"h,omitempty"` // the item's hash; "" for a deleted one
	At  int64  `json:"at"`          // when it last changed (ms)
	Del bool   `json:"del,omitempty"`
}

type listShare struct {
	ID     string               `json:"id"`
	List   string               `json:"list"`   // the list's name on this Kindle
	Peer   string               `json:"peer"`   // the other Kindle's share listener, host:port
	Device string               `json:"device"` // the other Kindle's name
	Since  int64                `json:"since"`
	Synced int64                `json:"synced"` // the last good sync (ms)
	Error  string               `json:"error"`  // the last sync's error, "" when it went well
	Marks  map[string]shareMark `json:"marks"`
}

// shareEntry is one item on the wire: its mark and, unless deleted, the item.
type shareEntry struct {
	ID   string         `json:"id"`
	At   int64          `json:"at"`
	Del  bool           `json:"del,omitempty"`
	Item map[string]any `json:"item,omitempty"`
}

type shareMsg struct {
	Share  string       `json:"share"`
	Device string       `json:"device"`
	Addr   string       `json:"addr"`
	Items  []shareEntry `json:"items"`
}

type Shares struct {
	k          *Kernel
	mu         sync.Mutex // the shares and To-Do's items while they are read, merged and written
	srvMu      sync.Mutex
	srv        *http.Server
	addr       string // where the listener listens
	fails      int    // wrong keys in a row
	soonMu     sync.Mutex
	soon       *time.Timer
	client     *http.Client
	listenAddr func() (string, error)
	failDelay  time.Duration
}

func NewShares(k *Kernel) *Shares {
	s := &Shares{k: k, client: &http.Client{Timeout: 20 * time.Second}, failDelay: time.Second}
	s.listenAddr = s.defaultAddr
	return s
}

func shareSecret(id string) string { return "share-" + id }

// defaultAddr is the Kindle's Wi-Fi address on port 8021 (the simulator:
// 127.0.0.1, its own port in a self-test sandbox).
func (s *Shares) defaultAddr() (string, error) {
	if s.k.Sim {
		if !s.k.Dev.Status().Online {
			return "", errOffline
		}
		if s.k.shareAddr != "" {
			return s.k.shareAddr, nil
		}
		return shareSimAddr, nil
	}
	a, err := s.k.Drop.defaultAddr()
	if err != nil {
		return "", err
	}
	host, _, _ := net.SplitHostPort(a)
	return net.JoinHostPort(host, strconv.Itoa(sharePort)), nil
}

// ---------------------------------------------------------------- storage

func (s *Shares) load() []*listShare {
	var l []*listShare
	_ = s.k.KV.GetInto("share", "lists", &l)
	out := l[:0]
	for _, sh := range l {
		if sh != nil && shareIDRe.MatchString(sh.ID) {
			if sh.Marks == nil {
				sh.Marks = map[string]shareMark{}
			}
			out = append(out, sh)
		}
	}
	return out
}

func (s *Shares) save(l []*listShare) {
	raw, _ := json.Marshal(l)
	_ = s.k.KV.Put("share", "lists", raw)
	s.k.Events.Publish("share", map[string]any{"n": len(l)})
}

func findShare(l []*listShare, id string) *listShare {
	for _, sh := range l {
		if sh.ID == id {
			return sh
		}
	}
	return nil
}

func (s *Shares) key(id string) string {
	v, _ := s.k.Secrets.Get(shareSecret(id)).(string)
	return v
}

func (s *Shares) todo() []map[string]any {
	var items []map[string]any
	_ = s.k.KV.GetInto("todo", "items", &items)
	return items
}

// items is To-Do's tasks for a sync of sh. When their file can't be read
// nothing is synced: an empty list would say that every task was deleted. When
// it is gone (damaged and set aside, deleted over USB) what is known of the
// list is forgotten, and the other Kindle's tasks bring it back.
func (s *Shares) items(sh *listShare) (items []map[string]any, was json.RawMessage, err error) {
	if was, err = s.k.KV.Get("todo", "items"); err != nil {
		return nil, nil, errors.New("This Kindle’s tasks can’t be read just now")
	}
	if err := json.Unmarshal(was, &items); err != nil {
		return nil, nil, errors.New("This Kindle’s tasks can’t be read")
	}
	if items == nil {
		sh.Marks = map[string]shareMark{}
	}
	return items, was, nil
}

// failed keeps why a sync went wrong, and nothing else of it: the marks of
// tasks that couldn't be saved would say next time that they were deleted here.
func (s *Shares) failed(id string, err error) {
	l := s.load()
	if sh := findShare(l, id); sh != nil {
		sh.Error = err.Error()
		s.save(l)
	}
}

// putTodo writes To-Do's tasks: was is what items() read. What To-Do wrote since then stays
// (kvlist.go); the next sync takes it along.
func (s *Shares) putTodo(was json.RawMessage, items []map[string]any) error {
	if items == nil {
		items = []map[string]any{}
	}
	raw, err := json.Marshal(items)
	if err != nil {
		return err
	}
	if _, err := s.k.KV.PutItems("todo", "items", was, raw); err != nil {
		return err
	}
	s.k.Events.Publish("kv", map[string]any{"app": "todo", "key": "items", "by": "kernel"})
	return nil
}

// addList puts a list's name in To-Do's lists when it isn't there.
func (s *Shares) addList(name string) {
	var lists []string
	_ = s.k.KV.GetInto("todo", "lists", &lists)
	if len(lists) == 0 {
		lists = []string{"Personal", "Work"} // To-Do's own default
	}
	for _, l := range lists {
		if l == name {
			return
		}
	}
	raw, _ := json.Marshal(append(lists, name))
	_ = s.k.KV.Put("todo", "lists", raw)
	s.k.Events.Publish("kv", map[string]any{"app": "todo", "key": "lists", "by": "kernel"})
}

func (s *Shares) deviceName() string {
	if n := strings.TrimSpace(s.k.Settings.String("deviceName")); n != "" {
		return n
	}
	return "Kindle"
}

// ---------------------------------------------------------------- merging

// listOf is a task's list, as To-Do reads it ("Personal" when it has none).
func listOf(it map[string]any) string {
	if l := str2(it, "list"); l != "" {
		return l
	}
	return "Personal"
}

func itemHash(it map[string]any) string {
	c := make(map[string]any, len(it))
	for k, v := range it {
		if k != "list" {
			c[k] = v
		}
	}
	raw, _ := json.Marshal(c) // map keys come out sorted: the same on both Kindles
	sum := sha256.Sum256(raw)
	return hex.EncodeToString(sum[:8])
}

// scan stamps what changed in the list since the marks were last brought up
// to date: new and edited tasks, and tombstones for the ones gone.
func (sh *listShare) scan(items []map[string]any, now int64) bool {
	changed, seen := false, map[string]bool{}
	for _, it := range items {
		id := str2(it, "id")
		if id == "" || listOf(it) != sh.List {
			continue
		}
		seen[id] = true
		h := itemHash(it)
		if m, ok := sh.Marks[id]; !ok || m.Del || m.H != h {
			at := now
			if ok && m.At >= at {
				at = m.At + 1 // a change always outranks the one before it
			}
			sh.Marks[id] = shareMark{H: h, At: at}
			changed = true
		}
	}
	for id, m := range sh.Marks {
		switch {
		case !m.Del && !seen[id]:
			at := now
			if m.At >= at {
				at = m.At + 1
			}
			sh.Marks[id] = shareMark{At: at, Del: true}
			changed = true
		case m.Del && now-m.At > shareKeep.Milliseconds():
			delete(sh.Marks, id)
			changed = true
		}
	}
	return changed
}

// entries is the list as it goes on the wire.
func (sh *listShare) entries(items []map[string]any) []shareEntry {
	byID := map[string]map[string]any{}
	for _, it := range items {
		if listOf(it) == sh.List {
			byID[str2(it, "id")] = it
		}
	}
	out := []shareEntry{}
	for id, m := range sh.Marks {
		if m.Del {
			out = append(out, shareEntry{ID: id, At: m.At, Del: true})
		} else if it := byID[id]; it != nil {
			out = append(out, shareEntry{ID: id, At: m.At, Item: it})
		}
	}
	sort.Slice(out, func(i, j int) bool { return out[i].ID < out[j].ID })
	return out
}

// wins says whether entry a beats mark b (both sides decide the same way).
func wins(a shareEntry, ah string, b shareMark) bool {
	if a.At != b.At {
		return a.At > b.At
	}
	return ah > b.H
}

// merge takes in the other Kindle's entries: the items where its change is
// the later one replace (or delete) this Kindle's. It returns the new items,
// whether they changed, and the tasks the other Kindle deleted.
func (sh *listShare) merge(items []map[string]any, in []shareEntry) ([]map[string]any, bool, []map[string]any) {
	changed := false
	var removed []map[string]any
	for _, e := range in {
		if e.ID == "" || len(e.ID) > 80 || (!e.Del && e.Item == nil) {
			continue
		}
		h := ""
		if !e.Del {
			e.Item["id"] = e.ID
			e.Item["list"] = sh.List
			if _, ok := e.Item["text"].(string); !ok {
				continue // not a task
			}
			h = itemHash(e.Item)
		}
		m, known := sh.Marks[e.ID]
		if known && !wins(e, h, m) {
			continue
		}
		if known && m.Del == e.Del && m.H == h {
			sh.Marks[e.ID] = shareMark{H: h, At: e.At, Del: e.Del} // the same item: only the time
			continue
		}
		at := -1
		for i, it := range items {
			if str2(it, "id") == e.ID {
				at = i
				break
			}
		}
		switch {
		case e.Del:
			if at >= 0 && listOf(items[at]) == sh.List {
				removed = append(removed, items[at])
				items = append(items[:at:at], items[at+1:]...)
				changed = true
			}
		case at >= 0:
			items[at] = e.Item
			changed = true
		default:
			if len(items) < 20000 {
				items = append(items, e.Item)
				changed = true
			}
		}
		sh.Marks[e.ID] = shareMark{H: h, At: e.At, Del: e.Del}
	}
	return items, changed, removed
}

// apply writes the merged items and keeps the deleted ones in Recently deleted.
func (s *Shares) apply(was json.RawMessage, items []map[string]any, changed bool, removed []map[string]any) error {
	if !changed {
		return nil
	}
	if err := s.putTodo(was, items); err != nil {
		return err
	}
	s.k.MdSync.toBin("todo", removed, func(it map[string]any) string { return str2(it, "text") })
	return nil
}

// ---------------------------------------------------------------- syncing

// unreachable: the other Kindle didn't answer at its address.
type unreachable string

func (u unreachable) Error() string { return string(u) }

// repoint moves every share with the Kindle at old to its new address.
func (s *Shares) repoint(old, addr string) {
	s.mu.Lock()
	defer s.mu.Unlock()
	l := s.load()
	changed := false
	for _, sh := range l {
		if sh.Peer == old {
			sh.Peer, changed = addr, true
		}
	}
	if changed {
		s.save(l)
	}
}

// errShareGone: the other Kindle no longer has the share (it stopped sharing).
var errShareGone = errors.New("the share is gone")

func (s *Shares) call(sh *listShare, path string, body any, out any) error {
	raw, _ := json.Marshal(body)
	req, err := http.NewRequest("POST", "http://"+sh.Peer+path, bytes.NewReader(raw))
	if err != nil {
		return err
	}
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("X-Share-Key", s.key(sh.ID))
	c := s.client
	if path == "/share/stop" {
		c = &http.Client{Timeout: 5 * time.Second, Transport: s.client.Transport}
	}
	resp, err := c.Do(req)
	if err != nil {
		return unreachable(fmt.Sprintf("Can’t reach %s: is it awake, on Wi‑Fi?", sh.Device))
	}
	defer resp.Body.Close()
	data, _ := io.ReadAll(io.LimitReader(resp.Body, shareMaxBody))
	if resp.StatusCode == http.StatusForbidden {
		return errShareGone
	}
	if resp.StatusCode != 200 {
		var e struct{ Error string }
		_ = json.Unmarshal(data, &e)
		if e.Error == "" {
			e.Error = fmt.Sprintf("%s answered %d", sh.Device, resp.StatusCode)
		}
		return errors.New(e.Error)
	}
	if out != nil {
		return json.Unmarshal(data, out)
	}
	return nil
}

// Sync syncs one share (id) or all of them (""); it answers the shares as
// they are after it.
func (s *Shares) Sync(id string) []*listShare {
	for _, sh := range s.load() {
		if id == "" || sh.ID == id {
			s.syncOne(sh.ID)
		}
	}
	return s.load()
}

func (s *Shares) syncOne(id string) {
	// what to send, under the lock; the call itself without it
	s.mu.Lock()
	l := s.load()
	sh := findShare(l, id)
	if sh == nil {
		s.mu.Unlock()
		return
	}
	items, was, err := s.items(sh)
	if err != nil {
		s.failed(id, err)
		s.mu.Unlock()
		return
	}
	if sh.scan(items, time.Now().UnixMilli()) {
		s.save(l)
	}
	addr, _ := s.listenAddr()
	msg := shareMsg{Share: sh.ID, Device: s.deviceName(), Addr: addr, Items: sh.entries(items)}
	peer := *sh
	s.mu.Unlock()

	var out shareMsg
	err = s.call(&peer, "/share/sync", msg, &out)
	if _, gone := err.(unreachable); gone {
		// a known Kindle (peers.go) may have a new address: look for it
		if kk := s.k.Peers.byAddr(peer.Peer); kk != nil {
			if addr, ok := s.k.Peers.Locate(kk.ID); ok {
				peer.Peer = addr
				err = s.call(&peer, "/share/sync", msg, &out)
			}
		}
	}

	s.mu.Lock()
	defer s.mu.Unlock()
	l = s.load()
	if sh = findShare(l, id); sh == nil {
		return // stopped meanwhile
	}
	if err == errShareGone {
		s.end(l, sh, sh.Device+" stopped sharing this list")
		return
	}
	if err == nil {
		if items, was, err = s.items(sh); err != nil {
			s.failed(id, err)
			return
		}
		sh.scan(items, time.Now().UnixMilli()) // anything changed while the call was out
		merged, changed, removed := sh.merge(items, out.Items)
		if err = s.apply(was, merged, changed, removed); err != nil {
			s.failed(id, err)
			return
		}
		if n := strings.TrimSpace(out.Device); n != "" && utf8.RuneCountInString(n) <= 60 {
			sh.Device = n
		}
	}
	if err != nil {
		sh.Error = err.Error()
	} else {
		sh.Error, sh.Synced = "", time.Now().UnixMilli()
	}
	s.save(l)
}

// end forgets a share (the list stays, as an ordinary list) and says why
// in Notifications when the other Kindle ended it.
func (s *Shares) end(l []*listShare, sh *listShare, why string) {
	out := l[:0]
	for _, x := range l {
		if x.ID != sh.ID {
			out = append(out, x)
		}
	}
	_ = s.k.Secrets.Set(shareSecret(sh.ID), nil)
	s.save(out)
	if why != "" {
		s.k.Notify.Post("share", "“"+sh.List+"” isn’t shared any more", why+". Its tasks stay here.")
	}
	go s.ensureServer()
}

// Soon syncs every share a few seconds after To-Do saved (the kv route).
func (s *Shares) Soon() {
	if len(s.load()) == 0 {
		return
	}
	s.soonMu.Lock()
	defer s.soonMu.Unlock()
	if s.soon != nil {
		s.soon.Stop()
	}
	s.soon = time.AfterFunc(3*time.Second, func() { s.Sync("") })
}

// Run keeps the listener open while a list is shared, and syncs now and then.
func (s *Shares) Run() {
	for {
		s.ensureServer()
		if len(s.load()) > 0 && s.k.Dev.Status().Online {
			s.Sync("")
		}
		time.Sleep(shareEvery)
	}
}

// ---------------------------------------------------------------- starting and stopping

// Start makes a share for a list on this Kindle: Beam calls it once the
// other Kindle took it (it answered its own address and name).
func (s *Shares) Start(id, key, list, peer, device string) {
	s.mu.Lock()
	l := s.load()
	if sh := findShare(l, id); sh == nil {
		l = append(l, &listShare{ID: id, List: list, Peer: peer, Device: device, Since: time.Now().UnixMilli(), Marks: map[string]shareMark{}})
	}
	_ = s.k.Secrets.Set(shareSecret(id), key)
	s.save(l)
	s.mu.Unlock()
	s.ensureServer()
}

// accept takes a share another Kindle offers through Receive (/drop/share).
func (s *Shares) accept(id, key, list, peer, device string) (string, error) {
	addr, err := s.listenAddr()
	if err != nil {
		return "", err
	}
	s.mu.Lock()
	l := s.load()
	keep := l[:0]
	for _, sh := range l {
		if sh.List == list && sh.ID != id {
			// the same Kindle sharing it again (it stopped while this one
			// was away) replaces the old share; anyone else is refused
			if sameHost(sh.Peer, peer) {
				_ = s.k.Secrets.Set(shareSecret(sh.ID), nil)
				continue
			}
			s.mu.Unlock()
			return "", fmt.Errorf("This Kindle already shares a list called “%s” with %s", list, sh.Device)
		}
		keep = append(keep, sh)
	}
	l = keep
	sh := findShare(l, id)
	if sh == nil {
		sh = &listShare{ID: id, List: list, Since: time.Now().UnixMilli(), Marks: map[string]shareMark{}}
		l = append(l, sh)
	}
	sh.Peer, sh.Device = peer, device
	_ = s.k.Secrets.Set(shareSecret(id), key)
	s.save(l)
	s.mu.Unlock()
	s.addList(list)
	if err := s.ensureServer(); err != nil {
		return "", err
	}
	return addr, nil
}

// Stop ends a share on this Kindle and tells the other one (if it can).
func (s *Shares) Stop(id string) error {
	s.mu.Lock()
	l := s.load()
	sh := findShare(l, id)
	if sh == nil {
		s.mu.Unlock()
		return errors.New("That list isn’t shared")
	}
	peer := *sh
	s.mu.Unlock()
	_ = s.call(&peer, "/share/stop", map[string]string{"share": id}, nil) // best effort: it may be asleep
	s.mu.Lock()
	defer s.mu.Unlock()
	l = s.load()
	if sh = findShare(l, id); sh != nil {
		s.end(l, sh, "")
	}
	return nil
}

// cleanListName is a list's (or a Kindle's) name as it may be kept: one
// line, no control characters, 60 letters at most.
func cleanListName(s string) string {
	s = strings.Join(strings.Fields(strings.Map(func(r rune) rune {
		if r < 32 || r == 127 {
			return ' '
		}
		return r
	}, s)), " ")
	if r := []rune(s); len(r) > 60 {
		s = strings.TrimSpace(string(r[:60]))
	}
	return s
}

// hasList says whether To-Do has a list of that name.
func (s *Shares) hasList(name string) bool {
	var lists []string
	_ = s.k.KV.GetInto("todo", "lists", &lists)
	if len(lists) == 0 {
		lists = []string{"Personal", "Work"}
	}
	for _, l := range lists {
		if l == name {
			return true
		}
	}
	for _, it := range s.todo() {
		if listOf(it) == name {
			return true
		}
	}
	return false
}

// peerAddr checks an address another Kindle gives for itself: a private one
// with a port (loopback only in the simulator).
func (s *Shares) peerAddr(a string) (string, bool) {
	host, port, err := net.SplitHostPort(strings.TrimSpace(a))
	ip := net.ParseIP(host)
	if err != nil || ip == nil || port == "" {
		return "", false
	}
	if !(ip.IsPrivate() || (s.k.Sim && ip.IsLoopback())) {
		return "", false
	}
	return net.JoinHostPort(ip.String(), port), true
}

func sameHost(a, b string) bool {
	ha, _, _ := net.SplitHostPort(a)
	hb, _, _ := net.SplitHostPort(b)
	return ha != "" && ha == hb
}

// ---------------------------------------------------------------- the listener

// ensureServer opens the share listener while a list is shared (on the
// current Wi-Fi address) and closes it when none is.
func (s *Shares) ensureServer() error {
	want := len(s.load()) > 0 || s.k.Peers.Count() > 0
	addr := ""
	var err error
	if want {
		addr, err = s.listenAddr()
	}
	s.srvMu.Lock()
	defer s.srvMu.Unlock()
	if s.srv != nil && (!want || err != nil || addr != s.addr) {
		ctx, cancel := context.WithTimeout(context.Background(), 2*time.Second)
		_ = s.srv.Shutdown(ctx)
		cancel()
		s.srv, s.addr = nil, ""
		s.firewall(false)
	}
	if !want || err != nil {
		return err
	}
	if s.srv != nil {
		return nil
	}
	ln, err := net.Listen("tcp", addr)
	if err != nil {
		return fmt.Errorf("Couldn’t open %s for the shared lists: %v", addr, err)
	}
	s.addr = ln.Addr().String()
	s.srv = &http.Server{Handler: s.handler(), ReadHeaderTimeout: 10 * time.Second, IdleTimeout: 60 * time.Second}
	s.firewall(true)
	go func(srv *http.Server) { _ = srv.Serve(ln) }(s.srv)
	return nil
}

func (s *Shares) close() {
	s.srvMu.Lock()
	defer s.srvMu.Unlock()
	if s.srv != nil {
		_ = s.srv.Close()
		s.srv = nil
		s.firewall(false)
	}
}

func (s *Shares) firewall(open bool) {
	if s.k.Sim {
		return
	}
	rule := []string{"INPUT", "-i", "wlan0", "-p", "tcp", "--dport", strconv.Itoa(sharePort), "-j", "ACCEPT"}
	for exec.Command("iptables", append([]string{"-D"}, rule...)...).Run() == nil {
	}
	if open {
		_ = exec.Command("iptables", append([]string{"-I"}, rule...)...).Run()
	}
}

func (s *Shares) handler() http.Handler {
	mux := http.NewServeMux()
	mux.HandleFunc("/share/sync", s.serveSync)
	mux.HandleFunc("/share/stop", s.serveStop)
	s.k.Peers.routes(mux)
	return mux
}

// authed reads the message and finds its share by id and key; it answers 403
// (the same for an unknown share and a wrong key) and slows down after misses.
func (s *Shares) authed(w http.ResponseWriter, r *http.Request) (*shareMsg, bool) {
	if r.Method != http.MethodPost {
		dropFail(w, 405, "POST only")
		return nil, false
	}
	var msg shareMsg
	if err := json.NewDecoder(io.LimitReader(r.Body, shareMaxBody)).Decode(&msg); err != nil {
		dropFail(w, 400, "That isn’t a shared list.")
		return nil, false
	}
	key := s.key(msg.Share)
	got := r.Header.Get("X-Share-Key")
	ok := shareIDRe.MatchString(msg.Share) && key != "" && subtle.ConstantTimeCompare([]byte(key), []byte(got)) == 1
	s.srvMu.Lock()
	if ok {
		s.fails = 0
	} else {
		s.fails++
	}
	slow := s.fails > 3
	s.srvMu.Unlock()
	if !ok {
		if slow {
			time.Sleep(s.failDelay)
		}
		dropFail(w, 403, "This list isn’t shared with this Kindle.")
		return nil, false
	}
	return &msg, true
}

func (s *Shares) serveSync(w http.ResponseWriter, r *http.Request) {
	msg, ok := s.authed(w, r)
	if !ok {
		return
	}
	if len(msg.Items) > shareMaxList+shareMaxList/2 {
		dropFail(w, 400, "That list is too long to share.")
		return
	}
	s.mu.Lock()
	l := s.load()
	sh := findShare(l, msg.Share)
	if sh == nil {
		s.mu.Unlock()
		dropFail(w, 403, "This list isn’t shared with this Kindle.")
		return
	}
	items, was, err := s.items(sh)
	if err != nil {
		s.mu.Unlock()
		dropFail(w, 500, "The list can’t be read there just now.")
		return
	}
	now := time.Now().UnixMilli()
	sh.scan(items, now)
	merged, changed, removed := sh.merge(items, msg.Items)
	if err := s.apply(was, merged, changed, removed); err != nil {
		s.failed(sh.ID, err)
		s.mu.Unlock()
		dropFail(w, 500, "Couldn’t save the list.")
		return
	}
	if a, ok := s.peerAddr(msg.Addr); ok {
		sh.Peer = a // it moved to another address: follow it
	}
	if n := strings.TrimSpace(msg.Device); n != "" && utf8.RuneCountInString(n) <= 60 {
		sh.Device = n
	}
	sh.Error, sh.Synced = "", now
	out := shareMsg{Share: sh.ID, Device: s.deviceName(), Items: sh.entries(merged)}
	s.save(l)
	s.mu.Unlock()
	dropJSON(w, 200, out)
}

func (s *Shares) serveStop(w http.ResponseWriter, r *http.Request) {
	msg, ok := s.authed(w, r)
	if !ok {
		return
	}
	s.mu.Lock()
	l := s.load()
	if sh := findShare(l, msg.Share); sh != nil {
		s.end(l, sh, sh.Device+" stopped sharing it")
	}
	s.mu.Unlock()
	dropJSON(w, 200, map[string]bool{"ok": true})
}

// ---------------------------------------------------------------- routes

type shareView struct {
	ID     string `json:"id"`
	List   string `json:"list"`
	Device string `json:"device"`
	Since  int64  `json:"since"`
	Synced int64  `json:"synced"`
	Error  string `json:"error"`
}

func viewShares(l []*listShare) []shareView {
	out := []shareView{}
	for _, sh := range l {
		out = append(out, shareView{sh.ID, sh.List, sh.Device, sh.Since, sh.Synced, sh.Error})
	}
	return out
}

func (k *Kernel) shareRoutes(mux *routeMux) {
	s := k.Share
	mux.HandleFunc("/api/share", func(w http.ResponseWriter, r *http.Request) {
		writeJSON(w, map[string]any{"shares": viewShares(s.load())})
	})
	mux.HandleFunc("/api/share/sync", func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodPost {
			writeErr(w, 405, errors.New("POST only"))
			return
		}
		var in struct{ ID string }
		_ = readJSON(r, &in)
		writeJSON(w, map[string]any{"shares": viewShares(s.Sync(in.ID))})
	})
	mux.HandleFunc("/api/share/stop", func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodPost {
			writeErr(w, 405, errors.New("POST only"))
			return
		}
		var in struct{ ID string }
		if err := readJSON(r, &in); err != nil || in.ID == "" {
			writeErr(w, 400, errors.New("which list?"))
			return
		}
		if err := s.Stop(in.ID); err != nil {
			writeErr(w, 400, err)
			return
		}
		writeJSON(w, map[string]any{"ok": true, "shares": viewShares(s.load())})
	})
}
