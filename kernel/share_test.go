package main

import (
	"bytes"
	"encoding/json"
	"net"
	"net/http"
	"strings"
	"testing"
	"time"
)

// freeAddr is a 127.0.0.1 port nobody listens on (for a share listener).
func freeAddr(t *testing.T) string {
	l, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		t.Fatal(err)
	}
	a := l.Addr().String()
	_ = l.Close()
	return a
}

func shareKernel(t *testing.T, name string) *Kernel {
	k := newTestKernel(t)
	a := freeAddr(t)
	k.Share.listenAddr = func() (string, error) { return a, nil }
	k.Share.failDelay = 0
	_ = k.Settings.Merge(map[string]any{"deviceName": name})
	t.Cleanup(k.Share.close)
	return k
}

func todoOf(t *testing.T, k *Kernel) map[string]map[string]any {
	t.Helper()
	out := map[string]map[string]any{}
	for _, it := range k.Share.todo() {
		out[str2(it, "id")] = it
	}
	return out
}

func putTodo(t *testing.T, k *Kernel, items ...map[string]any) {
	t.Helper()
	raw, err := json.Marshal(items) // (as To-Do does it: the whole list)
	if err == nil {
		err = k.KV.Put("todo", "items", raw)
	}
	if err != nil {
		t.Fatal(err)
	}
}

func TestShareLists(t *testing.T) {
	// the other Kindle, its Receive screen open
	b := shareKernel(t, "Kitchen Kindle")
	b.Drop.listenAddr = func() (string, error) { return "127.0.0.1:0", nil }
	b.Drop.failDelay = 0
	st := b.Drop.Start()
	t.Cleanup(func() { b.Drop.Stop("") })
	bAddr := strings.TrimPrefix(strings.TrimSuffix(st.URL, "/drop"), "http://")
	putTodo(t, b,
		map[string]any{"id": "b1", "text": "Eggs", "done": false, "list": "Groceries", "created": 1},
		map[string]any{"id": "b2", "text": "Call the bank", "done": false, "list": "Personal", "created": 2})

	a := shareKernel(t, "Bedroom Kindle")
	h := a.Routes()
	putTodo(t, a,
		map[string]any{"id": "a1", "text": "Milk", "done": false, "list": "Groceries", "created": 3},
		map[string]any{"id": "a2", "text": "Bread", "done": false, "list": "Groceries", "created": 4},
		map[string]any{"id": "a3", "text": "Report", "done": false, "list": "Work", "created": 5})
	_ = a.KV.Put("todo", "lists", json.RawMessage(`["Personal","Work","Groceries"]`))

	beam := func(list string) (int, map[string]any) {
		raw, _ := json.Marshal(map[string]string{"address": bAddr, "pin": b.Drop.State().PIN, "kind": "list", "id": list})
		return kidsCall(t, h, a.Token, "POST", "/api/beam", string(raw))
	}
	if c, out := beam("Nope"); c != 400 || !strings.Contains(mustJSON(out), "isn’t there") {
		t.Fatalf("no such list: %d %v", c, out)
	}

	// share Groceries: B joins its own Groceries list, and both have the union
	if c, out := beam("Groceries"); c != 200 || out["to"] != "Kitchen Kindle" {
		t.Fatalf("share: %d %v", c, out)
	}
	if c, out := beam("Groceries"); c != 400 || !strings.Contains(mustJSON(out), "already shared with Kitchen Kindle") {
		t.Fatalf("twice: %d %v", c, out)
	}
	ta, tb := todoOf(t, a), todoOf(t, b)
	for _, id := range []string{"a1", "a2", "b1"} {
		if ta[id] == nil || tb[id] == nil || listOf(ta[id]) != "Groceries" || listOf(tb[id]) != "Groceries" {
			t.Fatalf("after the first sync, %s: A %v B %v", id, ta[id], tb[id])
		}
	}
	if ta["b2"] != nil || tb["a3"] != nil {
		t.Fatal("a list that isn't shared went across")
	}
	if it := b.Drop.State().Items; len(it) == 0 || it[0].Kind != "list" || it[0].Info != "Shared with Bedroom Kindle" {
		t.Fatalf("Receive's list: %+v", it)
	}
	_, out := kidsCall(t, h, a.Token, "GET", "/api/share", "")
	shares := out["shares"].([]any)
	sv := shares[0].(map[string]any)
	if len(shares) != 1 || sv["list"] != "Groceries" || sv["device"] != "Kitchen Kindle" || sv["synced"].(float64) == 0 || sv["error"] != "" {
		t.Fatalf("A's shares: %v", out)
	}
	if strings.Contains(mustJSON(out), a.Share.key(sv["id"].(string))) {
		t.Fatal("the key was sent back")
	}
	id := sv["id"].(string)

	// edits both ways; the later change of the same task wins; a deletion
	// goes across (into Recently deleted) and isn't undone by the older copy
	time.Sleep(5 * time.Millisecond)
	items := a.Share.todo()
	for _, it := range items {
		if it["id"] == "a1" {
			it["done"] = true
		}
		if it["id"] == "b1" {
			it["text"] = "Eggs (A)"
		}
	}
	putTodo(t, a, items...)
	time.Sleep(5 * time.Millisecond)
	items = b.Share.todo()
	keep := []map[string]any{}
	for _, it := range items {
		switch it["id"] {
		case "b1":
			it["text"] = "Eggs (B, later)"
		case "a2":
			continue // deleted on B
		}
		keep = append(keep, it)
	}
	keep = append(keep, map[string]any{"id": "b3", "text": "Butter", "done": false, "list": "Groceries", "created": 6})
	putTodo(t, b, keep...)

	a.Share.Sync("")
	ta, tb = todoOf(t, a), todoOf(t, b)
	if ta["a1"]["done"] != true || tb["a1"]["done"] != true {
		t.Errorf("a tick: A %v B %v", ta["a1"], tb["a1"])
	}
	if ta["b1"]["text"] != "Eggs (B, later)" || tb["b1"]["text"] != "Eggs (B, later)" {
		t.Errorf("the later edit: A %v B %v", ta["b1"], tb["b1"])
	}
	if ta["a2"] != nil || tb["a2"] != nil {
		t.Errorf("the deletion: A %v B %v", ta["a2"], tb["a2"])
	}
	if ta["b3"] == nil {
		t.Error("B's new task didn't come")
	}
	var bin []map[string]any
	_ = a.KV.GetInto("bin", "items", &bin)
	if len(bin) != 1 || bin[0]["title"] != "Bread" || bin[0]["app"] != "todo" {
		t.Errorf("Recently deleted: %v", bin)
	}
	// B syncs too (to A's listener): nothing changes, the marks agree
	b.Share.Sync("")
	if mustJSON(todoOf(t, b)) != mustJSON(tb) || mustJSON(todoOf(t, a)) != mustJSON(ta) {
		t.Error("a sync with nothing new changed something")
	}
	if l := b.Share.load(); len(l) != 1 || l[0].Error != "" || l[0].Synced == 0 {
		t.Fatalf("B's share: %+v", l[0])
	}

	// moving a task to another list takes it out of the shared one
	items = a.Share.todo()
	for _, it := range items {
		if it["id"] == "b3" {
			it["list"] = "Personal"
		}
	}
	putTodo(t, a, items...)
	a.Share.Sync(id)
	if todoOf(t, b)["b3"] != nil || listOf(todoOf(t, a)["b3"]) != "Personal" {
		t.Errorf("moved out: A %v B %v", todoOf(t, a)["b3"], todoOf(t, b)["b3"])
	}

	// the listener: a wrong key, an unknown share, not a POST
	post := func(path, key, body string) int {
		req, _ := http.NewRequest("POST", "http://"+b.Share.addr+path, bytes.NewReader([]byte(body)))
		req.Header.Set("X-Share-Key", key)
		resp, err := http.DefaultClient.Do(req)
		if err != nil {
			t.Fatal(err)
		}
		resp.Body.Close()
		return resp.StatusCode
	}
	if c := post("/share/sync", "nope", `{"share":"`+id+`","items":[]}`); c != 403 {
		t.Errorf("wrong key: %d", c)
	}
	if c := post("/share/sync", b.Share.key(id), `{"share":"00000000000000000000000000000000","items":[]}`); c != 403 {
		t.Errorf("unknown share: %d", c)
	}
	if c := post("/api/settings", b.Share.key(id), `{}`); c != 404 {
		t.Errorf("the API through the share listener: %d", c)
	}
	if r, err := http.Get("http://" + b.Share.addr + "/share/sync"); err != nil || r.StatusCode != 405 {
		t.Errorf("GET: %v %v", r, err)
	}

	// B can't be reached: the error stays on the share, the tasks stay
	bListen := b.Share.addr
	b.Share.close()
	a.Share.Sync(id)
	if l := a.Share.load(); !strings.Contains(l[0].Error, "Can’t reach Kitchen Kindle") {
		t.Errorf("unreachable: %+v", l[0])
	}
	_ = b.Share.ensureServer()
	if b.Share.addr != bListen {
		t.Fatalf("B's listener moved: %s %s", b.Share.addr, bListen)
	}

	// A stops sharing: B is told and says so in Notifications; both keep the tasks
	if c, out := kidsCall(t, h, a.Token, "POST", "/api/share/stop", `{"id":"`+id+`"}`); c != 200 || len(out["shares"].([]any)) != 0 {
		t.Fatalf("stop: %d %v", c, out)
	}
	if len(b.Share.load()) != 0 || a.Share.key(id) != "" || b.Share.key(id) != "" {
		t.Fatal("a share or a key is left")
	}
	if todoOf(t, a)["a1"] == nil || todoOf(t, b)["a1"] == nil {
		t.Fatal("the tasks went with the share")
	}
	items2, _, _ := b.Notify.List()
	found := false
	for _, n := range items2 {
		if n.Kind == "share" && strings.Contains(n.Title, "Groceries") && strings.Contains(n.Body, "Bedroom Kindle stopped sharing it") {
			found = true
		}
	}
	if !found {
		t.Errorf("B's notification: %+v", items2)
	}
	time.Sleep(50 * time.Millisecond)
	if a.Share.srv != nil || b.Share.srv != nil {
		t.Error("a listener stays open with nothing shared")
	}
	if c, _ := kidsCall(t, h, a.Token, "POST", "/api/share/stop", `{"id":"`+id+`"}`); c != 400 {
		t.Errorf("stop again: %d", c)
	}

	// the Kids profile neither shares nor stops
	_ = a.Settings.Merge(map[string]any{"kids": map[string]any{"on": true}})
	for _, p := range []string{"/api/share/sync", "/api/share/stop", "/api/beam"} {
		if c, _ := kidsCall(t, h, a.Token, "POST", p, `{"id":"x"}`); c != 403 {
			t.Errorf("kids %s: %d", p, c)
		}
	}
}

// The merge on its own: ties, tombstones that outlive an old copy, a task
// that comes back after a later edit, and old tombstones forgotten.
func TestShareMerge(t *testing.T) {
	sh := &listShare{List: "G", Marks: map[string]shareMark{}}
	items := []map[string]any{{"id": "1", "text": "One", "list": "G"}}
	if !sh.scan(items, 1000) || sh.Marks["1"].At != 1000 {
		t.Fatalf("scan: %+v", sh.Marks)
	}
	if sh.scan(items, 2000) {
		t.Fatal("nothing changed, yet the scan stamped")
	}
	// deleted here at 3000; the other side's copy from 1000 doesn't bring it back
	sh.scan(nil, 3000)
	out, changed, _ := sh.merge(nil, []shareEntry{{ID: "1", At: 1000, Item: map[string]any{"text": "One"}}})
	if changed || len(out) != 0 || !sh.Marks["1"].Del {
		t.Fatalf("an old copy undid a deletion: %v %+v", out, sh.Marks["1"])
	}
	// but an edit made after the deletion does
	out, changed, _ = sh.merge(nil, []shareEntry{{ID: "1", At: 4000, Item: map[string]any{"text": "One, edited"}}})
	if !changed || len(out) != 1 || out[0]["text"] != "One, edited" || out[0]["list"] != "G" {
		t.Fatalf("a later edit: %v", out)
	}
	// the same time on both sides: both pick the larger hash
	x := &listShare{List: "G", Marks: map[string]shareMark{}}
	y := &listShare{List: "G", Marks: map[string]shareMark{}}
	xi := []map[string]any{{"id": "2", "text": "X", "list": "G"}}
	yi := []map[string]any{{"id": "2", "text": "Y", "list": "G"}}
	x.scan(xi, 5000)
	y.scan(yi, 5000)
	xe, ye := x.entries(xi), y.entries(yi)
	xo, _, _ := x.merge(xi, ye)
	yo, _, _ := y.merge(yi, xe)
	if xo[0]["text"] != yo[0]["text"] {
		t.Fatalf("a tie ended differently: %v %v", xo, yo)
	}
	// not a task, no id: left out
	out, changed, _ = sh.merge(out, []shareEntry{{ID: "3", At: 9000, Item: map[string]any{"title": "x"}}, {ID: "", At: 9000, Item: map[string]any{"text": "y"}}, {ID: "4", At: 9000}})
	if changed || len(out) != 1 {
		t.Fatalf("junk merged: %v", out)
	}
	// tombstones go after 30 days
	sh.scan(nil, 10000)
	sh.scan(nil, 10000+shareKeep.Milliseconds()+1)
	if len(sh.Marks) != 0 {
		t.Fatalf("old tombstones kept: %+v", sh.Marks)
	}
	if cleanListName("  Shop\tping\n list ") != "Shop ping list" || len([]rune(cleanListName(strings.Repeat("é", 90)))) != 60 {
		t.Fatal("cleanListName")
	}
}
