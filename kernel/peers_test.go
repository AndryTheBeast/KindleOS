package main

import (
	"encoding/json"
	"net/http"
	"strings"
	"testing"
)

// Two Kindles pair on a Beam with the PIN; then either sends to the other
// with one tap, a shared list follows a Kindle to a new address, a wrong key
// is refused, and forgetting ends it on both.
func TestKnownKindles(t *testing.T) {
	a := shareKernel(t, "Bedroom Kindle")
	b := shareKernel(t, "Kitchen Kindle")
	a.Peers.failDelay, b.Peers.failDelay = 0, 0
	b.Drop.listenAddr = func() (string, error) { return freeAddr(t), nil }
	b.Drop.failDelay = 0
	st := b.Drop.Start()
	if !st.On {
		t.Fatal(st.Error)
	}
	t.Cleanup(func() { b.Drop.Stop("") })
	addr := strings.TrimSuffix(strings.TrimPrefix(st.URL, "http://"), "/drop")
	note := func(k *Kernel, id, title string) {
		raw, _ := json.Marshal([]map[string]any{{"id": id, "title": title, "body": "text", "tags": []any{}}})
		_ = k.KV.Put("notes", "items", raw)
	}
	titles := func(k *Kernel) string {
		var l []map[string]any
		_ = k.KV.GetInto("notes", "items", &l)
		out := ""
		for _, n := range l {
			out += str2(n, "title") + ";"
		}
		return out
	}
	note(a, "n1", "From the bedroom")

	// not known: a one-tap beam is refused; a beam with the PIN doesn't pair unasked
	if _, err := a.BeamTo("", "", "note", "n1", false, strings.Repeat("ab", 16)); err == nil || !strings.Contains(err.Error(), "isn’t known") {
		t.Fatalf("to a stranger: %v", err)
	}
	if _, err := a.Beam(addr, st.PIN, "note", "n1"); err != nil || a.Peers.Count() != 0 || b.Peers.Count() != 0 {
		t.Fatalf("a plain beam: %v, known %d %d", err, a.Peers.Count(), b.Peers.Count())
	}
	// remember: both know each other, by name
	if to, err := a.BeamTo(addr, st.PIN, "note", "n1", true, ""); err != nil || to != "Kitchen Kindle" {
		t.Fatalf("beam and remember: %q %v", to, err)
	}
	la, lb := a.Peers.List(), b.Peers.List()
	if len(la) != 1 || len(lb) != 1 || la[0].Name != "Kitchen Kindle" || lb[0].Name != "Bedroom Kindle" || la[0].ID != b.Peers.Me() || lb[0].ID != a.Peers.Me() {
		t.Fatalf("known: %+v / %+v", la, lb)
	}
	if a.Peers.key(la[0].ID) == "" || a.Peers.key(la[0].ID) != b.Peers.key(lb[0].ID) {
		t.Fatal("the pair's key isn't the same on both")
	}
	items := b.Drop.State().Items
	if len(items) == 0 || items[0].Kind != "kindle" || items[0].Name != "Bedroom Kindle" {
		t.Errorf("Receive's list: %+v", items)
	}
	// Receive closed: one tap still sends, both ways
	b.Drop.Stop("")
	if to, err := a.BeamTo("", "", "note", "n1", false, la[0].ID); err != nil || to != "Kitchen Kindle" {
		t.Fatalf("one tap: %q %v", to, err)
	}
	if got := titles(b); strings.Count(got, "From the bedroom") != 3 {
		t.Errorf("the kitchen's notes: %s", got)
	}
	note(b, "n2", "From the kitchen")
	if to, err := b.BeamTo("", "", "note", "n2", false, lb[0].ID); err != nil || to != "Bedroom Kindle" {
		t.Fatalf("one tap back: %q %v", to, err)
	}
	if got := titles(a); !strings.Contains(got, "From the kitchen") {
		t.Errorf("the bedroom's notes: %s", got)
	}
	var log []claudeLog
	_ = a.KV.GetInto("notify", "shared", &log)
	if len(log) == 0 || log[0].Title != "Kitchen Kindle sent a note" || log[0].Body != "From the kitchen" {
		t.Errorf("the notification: %+v", log)
	}

	// a wrong key, a stranger: 403, nothing saved
	before := titles(b)
	req, _ := http.NewRequest("POST", "http://"+la[0].Addr+"/peer/note", strings.NewReader(`{"text":"sneaked in"}`))
	req.Header.Set("X-Peer", a.Peers.Me())
	req.Header.Set("X-Peer-Key", strings.Repeat("0", 64))
	resp, err := http.DefaultClient.Do(req)
	if err != nil || resp.StatusCode != 403 || titles(b) != before {
		t.Fatalf("a wrong key: %v %v", resp, err)
	}
	resp.Body.Close()
	if resp, err := http.Get("http://" + la[0].Addr + "/peer/hello?id=" + strings.Repeat("cd", 16) + "&nonce=0123456789abcdef"); err != nil || resp.StatusCode != 404 {
		t.Fatalf("hello from a stranger: %v %v", resp, err)
	}

	// a shared list, started with one tap; then the kitchen moves to a new address
	putTodo(t, a, map[string]any{"id": "t1", "text": "Milk", "done": false, "list": "Groceries"})
	_ = a.KV.Put("todo", "lists", json.RawMessage(`["Personal","Groceries"]`))
	if _, err := a.BeamTo("", "", "list", "Groceries", false, la[0].ID); err != nil {
		t.Fatalf("share with one tap: %v", err)
	}
	if _, ok := todoOf(t, b)["t1"]; !ok {
		t.Fatalf("the kitchen's tasks: %v", todoOf(t, b))
	}
	moved := freeAddr(t)
	b.Share.close()
	b.Share.listenAddr = func() (string, error) { return moved, nil }
	if err := b.Share.ensureServer(); err != nil {
		t.Fatal(err)
	}
	a.Peers.candidates = func(port string) []string { return []string{freeAddr(t), moved} }
	putTodo(t, a, map[string]any{"id": "t1", "text": "Milk", "done": false, "list": "Groceries"}, map[string]any{"id": "t2", "text": "Bread", "done": false, "list": "Groceries"})
	sh := a.Share.Sync("")
	if len(sh) != 1 || sh[0].Error != "" || sh[0].Peer != moved {
		t.Fatalf("after the move: %+v", sh[0])
	}
	if _, ok := todoOf(t, b)["t2"]; !ok || a.Peers.List()[0].Addr != moved {
		t.Fatalf("the kitchen's tasks after the move: %v; known at %s", todoOf(t, b), a.Peers.List()[0].Addr)
	}

	// forget: gone on both, the other is told; one tap is refused again
	if err := a.Peers.Forget(la[0].ID, true); err != nil {
		t.Fatal(err)
	}
	if a.Peers.Count() != 0 || b.Peers.Count() != 0 || a.Peers.key(la[0].ID) != "" || b.Peers.key(lb[0].ID) != "" {
		t.Fatalf("after forgetting: %d %d", a.Peers.Count(), b.Peers.Count())
	}
	if _, err := b.BeamTo("", "", "note", "n2", false, lb[0].ID); err == nil {
		t.Fatal("one tap after forgetting went through")
	}
}
