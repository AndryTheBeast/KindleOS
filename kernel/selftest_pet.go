package main

import (
	"encoding/json"
	"os"
	"path/filepath"
	"time"
)

// The Companion's talk with the Kindle's own model, tried where it runs: the
// sandbox has no model, so for this one tool it borrows the real kernel's, to
// read from only. The pet is the sandbox's own, never its owner's.
//
//	{lend: true|false}  the sandbox's pet has the model, or no longer
//	{say: "…"}          said to it; back come its line, whose words they are and how long it took
//	{given: n}          the sentences the lab left in the real kernel's store (selftest/lines), from
//	                    the nth on, for a few seconds; what it said is kept there (selftest/said)

const petLinesTurn = 8 * time.Second

type petTried struct {
	Say  string `json:"say"`
	Text string `json:"text"`
	By   string `json:"by,omitempty"`
	MS   int64  `json:"ms"`
	Free any    `json:"free,omitempty"` // MB of memory there is, after it
}

func (sb *sandbox) petLines(main *Kernel, args map[string]any) checkResult {
	res := checkResult{ID: "pet-lines", State: "pass"}
	if on, ok := args["lend"].(bool); ok {
		dir := ""
		if on && main.Tiny.model(".ktm") != "" {
			dir = main.tinyDir()
		}
		sb.k.Tiny.lent.Store(&dir)
		if dir == "" {
			sb.k.Tiny.Stop()
		}
		res.Data = map[string]any{"has": dir != ""}
		return res
	}
	if say, _ := args["say"].(string); say != "" {
		l, err := sb.petTry(say)
		if err != nil {
			res.State, res.Detail = "fail", err.Error()
		}
		res.Data = l
		return res
	}
	from, _ := args["given"].(float64)
	var given []string
	_ = main.KV.GetInto("selftest", "lines", &given)
	said := []petTried{}
	if from > 0 {
		_ = main.KV.GetInto("selftest", "said", &said)
	}
	n := int(from)
	for end := time.Now().Add(petLinesTurn); n < len(given) && time.Now().Before(end); n++ {
		l, err := sb.petTry(given[n])
		if err != nil {
			l.Text = "(" + err.Error() + ")"
		}
		said = append(said, l)
	}
	if len(given) > 0 {
		b, _ := json.Marshal(said)
		if err := main.KV.Put("selftest", "said", b); err != nil {
			res.State, res.Detail = "fail", err.Error()
		}
	}
	res.Data = map[string]any{"next": n, "of": len(given)}
	return res
}

// petTry says one sentence to the sandbox's pet and waits for its answer.
func (sb *sandbox) petTry(say string) (petTried, error) {
	p, at := sb.k.Pet, time.Now()
	out := petTried{Say: say}
	r, err := p.talkDo(petTalkIn{Say: say})
	if err != nil {
		return out, err
	}
	l := r["lines"].([]petLine)[1]
	for l.Wait && time.Since(at) < petThinksT+5*time.Second {
		time.Sleep(100 * time.Millisecond)
		p.mu.Lock()
		s, t, err := p.talkState()
		if err == nil && s != nil {
			for _, x := range p.talkLoad(t.Format(petDay)).Lines {
				if x.ID == l.ID {
					l = x
				}
			}
		}
		p.mu.Unlock()
	}
	out.Text, out.By, out.MS = l.Text, l.By, time.Since(at).Milliseconds()
	if free, ok := memFacts()["MemAvailable"]; ok {
		out.Free = free
	}
	return out, nil
}

// reads is the folder the models are read from: packs/ai, or in the
// self-test's sandbox the one it was lent.
func (t *tinyAI) reads() string {
	if d := t.lent.Load(); d != nil && *d != "" {
		if st, err := os.Stat(*d); err == nil && st.IsDir() {
			return filepath.Clean(*d)
		}
	}
	return t.k.tinyDir()
}
