package main

import (
	"bytes"
	"encoding/json"
	"errors"
	"reflect"
)

// Lists that a page and the kernel both write: notes, tasks, habits, recipes, alarms, Recently
// deleted. Each is one value, a list of things with an "id". The kernel reads it, changes something
// (a note from the phone, a habit that ticks itself, the Markdown folder, a shared list) and writes it
// back; a page may have written in between, and with the Markdown folder "in between" is as long as
// the computer takes. Until 30 December 2026 the kernel's list then stood in the page's place, and
// what had just been typed was gone.

// PutItems writes such a list back: was is what was read, mine what became of it. When something else
// stands there by now, the two are brought together thing by thing; what was changed there wins over a
// change of ours, and nothing that was added on either side is lost. It gives the ids whose change of
// ours didn't take (somebody else had changed or deleted the same thing meanwhile).
func (s *KVStore) PutItems(app, key string, was, mine json.RawMessage) ([]string, error) {
	for i := 0; i < 50; i++ {
		now, err := s.Get(app, key)
		if err != nil {
			return nil, err
		}
		out, clash := mine, []string(nil)
		if !bytes.Equal(now, was) {
			out, clash = mergeItems(was, mine, now)
		}
		if ok, err := s.PutIf(app, key, now, out); ok || err != nil {
			return clash, err
		}
	}
	return nil, errors.New("the list is being written all the time")
}

// listThing is one of them: its id ("" when it has none) and the thing itself.
type listThing struct {
	id  string
	raw json.RawMessage
}

func listThings(raw json.RawMessage) ([]listThing, bool) {
	var l []json.RawMessage
	if json.Unmarshal(raw, &l) != nil {
		return nil, false
	}
	out := make([]listThing, len(l))
	for i, r := range l {
		var x struct{ ID any }
		_ = json.Unmarshal(r, &x)
		if x.ID != nil {
			b, _ := json.Marshal(x.ID)
			out[i].id = string(bytes.Trim(b, `"`))
		}
		out[i].raw = r
	}
	return out, l != nil
}

func sameThing(a, b json.RawMessage) bool {
	if bytes.Equal(a, b) {
		return true
	}
	var x, y any
	return json.Unmarshal(a, &x) == nil && json.Unmarshal(b, &y) == nil && reflect.DeepEqual(x, y)
}

// mergeItems: now is what stands there, mine is what we made of was.
func mergeItems(was, mine, now json.RawMessage) (json.RawMessage, []string) {
	nl, ok := listThings(now)
	if !ok {
		return mine, nil // there is no list to keep anything of
	}
	wl, _ := listThings(was)
	ml, _ := listThings(mine)
	before, ours, there := map[string]json.RawMessage{}, map[string]json.RawMessage{}, map[string]bool{}
	for _, x := range wl {
		before[x.id] = x.raw
	}
	for _, x := range ml {
		ours[x.id] = x.raw
	}
	out, clash := []json.RawMessage{}, []string{}
	for _, x := range nl {
		there[x.id] = true
		b, had := before[x.id]
		m, have := ours[x.id]
		if x.id == "" || !had || have && sameThing(m, b) {
			out = append(out, x.raw) // nothing of ours in it
			continue
		}
		if !sameThing(x.raw, b) { // changed on both sides, or deleted by us and changed there
			out = append(out, x.raw)
			if !have || !sameThing(m, x.raw) {
				clash = append(clash, x.id)
			}
			continue
		}
		if have {
			out = append(out, m)
		}
	}
	// what we added keeps its end of the list
	first, last, known := []json.RawMessage{}, []json.RawMessage{}, false
	for _, x := range ml {
		b, had := before[x.id]
		if had {
			known = true
			if !there[x.id] && !sameThing(x.raw, b) { // changed by us, deleted there
				clash = append(clash, x.id)
			}
			continue
		}
		if x.id == "" || there[x.id] {
			continue
		}
		if known {
			last = append(last, x.raw)
		} else {
			first = append(first, x.raw)
		}
	}
	raw, err := json.Marshal(append(append(first, out...), last...))
	if err != nil {
		return now, clash
	}
	return raw, clash
}
