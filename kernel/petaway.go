package main

// Called back: a companion that was said goodbye to.
//
// It moves to a friend's garden, and for 30 days it can be called back. What
// was its own is kept beside it for that time (kv petaway/list: every key of
// the app "pet" as it was: its state, its diary, what it knows, its
// postcards), on this Kindle and nowhere else. After the 30 days it stays
// where it is: what was kept goes for good, the next time anybody looks.
// "Let it stay" does that at once, and is its owner's. One lives here at a
// time: one is called back when nobody else does. It comes home as it left,
// rested and well: nobody is blamed for the days it was away.
//
//	POST /api/pet/do {what: "goodbye", sure: true, keep: true}   it is kept
//	POST /api/pet/do {what: "callback", who: "<id>"}             it is home again
//	GET  /api/pet/away[?w=]                                      who is there
//	POST /api/pet/away {forget: "<id>"}                          it stays for good

import (
	"encoding/json"
	"errors"
	"net/http"
	"strconv"
	"time"
)

const (
	petAwayFor  = 30 * 24 * time.Hour
	petAwayMost = 12 // (the one who left first makes room: nobody says goodbye so often)
)

type petAway struct {
	ID   string                     `json:"id"`
	At   int64                      `json:"at"` // when it left
	Name string                     `json:"name"`
	Look petWire                    `json:"look"`
	Keys map[string]json.RawMessage `json:"keys"`
}

// awayList: who can still be called back, the one who left last first. One
// whose 30 days are over is dropped here.
func (p *petKeeper) awayList(t time.Time) []petAway {
	var l []petAway
	_ = p.k.KV.GetInto("petaway", "list", &l)
	out, cut := []petAway{}, t.Add(-petAwayFor).UnixMilli()
	for _, e := range l {
		if _, ok := petKindOf(e.Look.Kind); !ok || e.ID == "" || e.At <= cut || len(e.Keys["state"]) == 0 {
			continue
		}
		out = append(out, e)
	}
	if len(out) != len(l) {
		_ = p.awaySave(out)
	}
	return out
}

func (p *petKeeper) awaySave(l []petAway) error {
	if len(l) == 0 {
		return p.k.KV.DropApp("petaway")
	}
	raw, err := json.Marshal(l)
	if err != nil {
		return err
	}
	return p.k.KV.Put("petaway", "list", raw)
}

// awayKeep keeps what is the pet's own, as it is at its goodbye. (p.mu is held.)
func (p *petKeeper) awayKeep(s *petState, t time.Time) error {
	// one that is out visiting comes home first, and a visitor is not kept with it
	if v := s.Visit; v != nil {
		if kk := p.k.Peers.find(v.Peer); kk != nil {
			go func() { _ = p.k.Peers.petCall(kk, map[string]any{"what": "home"}, nil) }()
		}
	}
	s.Visit, s.Guest = nil, nil
	if err := p.save(s); err != nil {
		return err
	}
	keys, err := p.k.KV.Keys("pet")
	if err != nil {
		return err
	}
	f, _, _ := p.face(s, t)
	e := petAway{ID: strconv.FormatInt(t.UnixMilli(), 36), At: t.UnixMilli(), Name: s.Name, Look: petWireOf(f), Keys: map[string]json.RawMessage{}}
	for _, k := range keys {
		raw, err := p.k.KV.Get("pet", k)
		if err != nil {
			return err
		}
		e.Keys[k] = raw
	}
	l := p.awayList(t)
	for taken := true; taken; {
		taken = false
		for _, o := range l {
			if o.ID == e.ID {
				e.ID, taken = e.ID+"x", true
			}
		}
	}
	l = append([]petAway{e}, l...)
	if len(l) > petAwayMost {
		l = l[:petAwayMost]
	}
	return p.awaySave(l)
}

// awayBack brings one home: what was kept is its own again. (p.mu is held,
// and nobody lives here.)
func (p *petKeeper) awayBack(who string, t time.Time) (*petState, error) {
	l, i := p.awayList(t), -1
	for j := range l {
		if l[j].ID == who || who == "" && j == 0 {
			i = j
			break
		}
	}
	if i < 0 {
		return nil, petErr(404, "It is not in a friend’s garden any more.")
	}
	e := l[i]
	for k, raw := range e.Keys {
		if err := p.k.KV.Put("pet", k, raw); err != nil {
			_ = p.k.KV.DropApp("pet")
			return nil, err
		}
	}
	s := p.load()
	if s == nil {
		_ = p.k.KV.DropApp("pet")
		return nil, petErr(500, e.Name+" can’t come back: what was kept of it can’t be read.")
	}
	rest := append([]petAway{}, l[:i]...)
	if err := p.awaySave(append(rest, l[i+1:]...)); err != nil {
		_ = p.k.KV.DropApp("pet")
		return nil, err
	}
	if s.Hatched == 0 { // (an egg is as warm as it was)
		return s, nil
	}
	// It was looked after where it was: it comes home rested and well, to its
	// own room, and its needs begin again now.
	ms := t.UnixMilli()
	s.At, s.Seen, s.Touched = ms, ms, ms
	for _, n := range []*float64{&s.Food, &s.Rest, &s.Clean, &s.Fun, &s.Close} {
		if *n < 80 {
			*n = 80
		}
	}
	s.Bed, s.Tucked, s.Nap, s.Grumpy, s.Missed, s.Back, s.Due = 0, false, false, 0, 0, 0, 0
	s.Sick, s.SickAt, s.Well, s.Found, s.Cure = "", 0, 0, false, 0
	s.Bath, s.Foam, s.BathAt, s.Did, s.DidUntil, s.Glad = 0, 0, 0, "", 0, 0
	s.Mess, s.Where, s.Hide, s.Visit, s.Guest = nil, "", nil, nil, nil
	s.news("I am back! The garden was nice, but this is home.") // (called back from Settings too: said when its room is looked into)
	s.home = 1 + int((ms-e.At)/int64(24*time.Hour/time.Millisecond))
	if s.home < 1 {
		s.home = 1
	}
	return s, nil
}

func (p *petKeeper) awayForget(who string) error {
	p.mu.Lock()
	defer p.mu.Unlock()
	l := p.awayList(p.now())
	for i := range l {
		if l[i].ID == who {
			rest := append([]petAway{}, l[:i]...)
			return p.awaySave(append(rest, l[i+1:]...))
		}
	}
	return petErr(404, "It is not in a friend’s garden any more.")
}

type petAwayOut struct {
	ID      string `json:"id"`
	Name    string `json:"name"`
	Kind    string `json:"kind"`  // "the fox"
	Since   int64  `json:"since"` // when it left
	Days    int    `json:"days"`  // days left to call it back (1 on its last day)
	Picture string `json:"picture,omitempty"`
	Label   string `json:"label,omitempty"`
}

// away answers who is in a friend's garden, with a picture of each when a
// width is given, and who lives here now (nobody is called back then).
func (p *petKeeper) away(w int) map[string]any {
	p.mu.Lock()
	defer p.mu.Unlock()
	t := p.now()
	out := []petAwayOut{}
	for _, e := range p.awayList(t) {
		kind, _ := petKindOf(e.Look.Kind)
		left := time.UnixMilli(e.At).Add(petAwayFor).Sub(t)
		o := petAwayOut{ID: e.ID, Name: e.Name, Kind: "the " + kind.Name, Since: e.At, Days: int((left + 24*time.Hour - 1) / (24 * time.Hour))}
		if o.Days < 1 {
			o.Days = 1
		}
		if o.Days > int(petAwayFor/(24*time.Hour)) {
			o.Days = int(petAwayFor / (24 * time.Hour))
		}
		if e.Look.Age == "egg" {
			o.Kind = "an egg, " + o.Kind
		}
		if w > 0 {
			o.Label = e.Name + ", " + o.Kind
			o.Picture = petPortrait(w, e.Look.look("calm"), o.Label)
		}
		out = append(out, o)
	}
	res := map[string]any{"list": out, "days": int(petAwayFor / (24 * time.Hour)), "here": ""}
	if s := p.load(); s != nil {
		res["here"] = s.Name
	}
	return res
}

func (p *petKeeper) awayRoutes(mux *routeMux) {
	mux.HandleFunc("/api/pet/away", func(w http.ResponseWriter, r *http.Request) {
		if r.Method == http.MethodPost {
			var in struct {
				Forget string `json:"forget"`
			}
			if err := readJSON(r, &in); err != nil {
				writeErr(w, 400, err)
				return
			}
			if p.k.kidsOn() { // (to let one go for good is its owner's, as the goodbye was)
				petFail(w, petErr(403, petOwnersOnly))
				return
			}
			if err := p.awayForget(in.Forget); err != nil {
				petFail(w, err)
				return
			}
		} else if r.Method != http.MethodGet {
			writeErr(w, 405, errors.New("GET or POST"))
			return
		}
		n, _ := strconv.Atoi(r.URL.Query().Get("w"))
		writeJSON(w, p.away(n))
	})
}
