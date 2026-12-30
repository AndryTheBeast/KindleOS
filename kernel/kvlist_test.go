package main

import (
	"encoding/json"
	"fmt"
	"strings"
	"sync"
	"testing"
	"time"
)

// thing writes "a1 b2" as [{"id":"a","v":1},{"id":"b","v":2}], and back.
func thingList(s string) json.RawMessage {
	l := []map[string]any{}
	for _, x := range strings.Fields(s) {
		l = append(l, map[string]any{"id": x[:1], "v": int(x[1] - '0')})
	}
	b, _ := json.Marshal(l)
	return b
}

func listWords(raw json.RawMessage) string {
	var l []struct {
		ID string
		V  int
	}
	if json.Unmarshal(raw, &l) != nil {
		return string(raw)
	}
	out := []string{}
	for _, x := range l {
		out = append(out, fmt.Sprintf("%s%d", x.ID, x.V))
	}
	return strings.Join(out, " ")
}

func TestMergeItems(t *testing.T) {
	for _, c := range []struct{ name, was, mine, now, want, clash string }{
		{"nothing there changed", "a1 b1", "a1 b2", "a1 b1", "a1 b2", ""},
		{"each its own", "a1 b1 c1", "a2 b1 c1", "a1 b1 c3", "a2 b1 c3", ""},
		{"both the same thing: what was done there stays", "a1 b1", "a2 b1", "a3 b1", "a3 b1", "a"},
		{"both the same change", "a1 b1", "a2 b1", "a2 b1", "a2 b1", ""},
		{"added on both sides, ours first", "a1", "n1 a1", "p1 a1", "n1 p1 a1", ""},
		{"added on both sides, ours last", "a1", "a1 n1", "a1 p1", "a1 p1 n1", ""},
		{"deleted by us", "a1 b1", "a1", "a1 b1 p1", "a1 p1", ""},
		{"deleted by us, changed there: it stays", "a1 b1", "a1", "a1 b2", "a1 b2", "b"},
		{"deleted there", "a1 b1", "a1 b1 n1", "a1", "a1 n1", ""},
		{"deleted there, changed by us: it is gone", "a1 b1", "a1 b2", "a1", "a1", "b"},
		{"put in another order there", "a1 b1 c1", "a1 b2 c1", "c1 b1 a1", "c1 b2 a1", ""},
		{"all deleted there, one added by us", "a1 b1", "n1 a1 b1", "", "n1", ""},
		{"the first ones ever, on both sides", "", "n1", "p1", "n1 p1", ""},
	} {
		got, clash := mergeItems(thingList(c.was), thingList(c.mine), thingList(c.now))
		if listWords(got) != c.want || strings.Join(clash, " ") != c.clash {
			t.Errorf("%s: %q (clash %v), it should be %q (%q)", c.name, listWords(got), clash, c.want, c.clash)
		}
	}
	// there was no list: ours; and one with things that have no id loses none of them
	if got, _ := mergeItems(json.RawMessage("null"), thingList("n1"), json.RawMessage("null")); listWords(got) != "n1" {
		t.Errorf("no list: %s", got)
	}
	if got, _ := mergeItems(thingList("a1"), thingList("a2"), json.RawMessage(`[{"v":7},{"id":"a","v":1},"odd"]`)); string(got) != `[{"v":7},{"id":"a","v":2},"odd"]` {
		t.Errorf("without ids: %s", got)
	}
}

// Many hands on one list: a page that adds and the kernel that adds, all at once. Every one is there.
func TestPutItemsLosesNothing(t *testing.T) {
	k := newTestKernel(t)
	_ = k.KV.Put("notes", "items", json.RawMessage(`[{"id":"first"}]`))
	var wg sync.WaitGroup
	for w := 0; w < 3; w++ {
		wg.Add(1)
		go func() {
			defer wg.Done()
			for i := 0; i < 6; i++ {
				was, err := k.KV.Get("notes", "items")
				if err != nil {
					t.Error(err)
					return
				}
				var l []json.RawMessage
				_ = json.Unmarshal(was, &l)
				mine, _ := json.Marshal(append([]json.RawMessage{json.RawMessage(fmt.Sprintf(`{"id":"w%d-%d"}`, w, i))}, l...))
				if clash, err := k.KV.PutItems("notes", "items", was, mine); err != nil || len(clash) > 0 {
					t.Error(clash, err)
				}
			}
		}()
	}
	wg.Wait()
	var l []struct{ ID string }
	_ = k.KV.GetInto("notes", "items", &l)
	had := map[string]bool{}
	for _, x := range l {
		had[x.ID] = true
	}
	if len(l) != 19 || len(had) != 19 {
		t.Errorf("%d things, %d of them different, it should be 19", len(l), len(had))
	}
}

// Read while it is written: the old value or the new one, never an error and never "nothing there".
// (Where a file can't be read for the moment in which it is replaced, on Windows, the Companion was gone
// for that moment: 30 Dec 2026.)
func TestReadWhileItIsWritten(t *testing.T) {
	k := newTestKernel(t)
	pad := strings.Repeat("x", 1500)
	val := func(i int) json.RawMessage { return json.RawMessage(fmt.Sprintf(`{"n":%d,"pad":"%s"}`, i, pad)) }
	if err := k.KV.Put("pet", "state", val(0)); err != nil {
		t.Fatal(err)
	}
	stop, bad := make(chan struct{}), make(chan string, 8)
	var wg sync.WaitGroup
	for w := 0; w < 8; w++ {
		wg.Add(1)
		go func() {
			defer wg.Done()
			for {
				select {
				case <-stop:
					return
				default:
				}
				raw, err := k.KV.Get("pet", "state")
				time.Sleep(time.Millisecond) // (without a pause the readers keep the file open all the time, and nobody can write)
				if err != nil || len(raw) < 1500 {
					select {
					case bad <- fmt.Sprintf("%v, %d bytes", err, len(raw)):
					default:
					}
					return
				}
			}
		}()
	}
	for i := 1; i < 250; i++ {
		if err := k.KV.Put("pet", "state", val(i)); err != nil {
			t.Errorf("writing: %v", err)
		}
	}
	close(stop)
	wg.Wait()
	close(bad)
	for s := range bad {
		t.Errorf("read while it was written: %s", s)
	}
}
