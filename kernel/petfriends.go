package main

// Friends (item 75, part 8): a visit to a Kindle this one knows.
//
// Two Kindles that were paired once (Beam, "Remember this Kindle": peers.go)
// are neighbours. The pet of one can walk over to the other for an hour: its
// room at home stands empty for that hour, at the other Kindle it is the
// guest of the pet that lives there, it brings a few leaves as a present, and
// both write a line into their diaries and keep a postcard of the two of
// them. It comes home by its own clock; nothing has to stay connected while
// it is away, and its owner can call it home earlier.
//
// What goes to the other Kindle: the pet's name, what its portrait needs
// (kind, age, what it wears) and this Kindle's name. Nothing else, and only
// to a Kindle its owner paired by hand; no server is asked. What comes back
// is the same of the pet that lives there, and is drawn only as far as this
// Kindle knows it (petWire.clean).
//
//	GET  /api/pet/friends[?w=]      → {name, list: [{id, name}], why, visiting, guest, cards}
//	POST /api/pet/friends {visit: <known Kindle's id>} | {home: true}
//	GET  /api/pet/cards?w=          → {cards: [{id, day, with, at, here, text, label, picture}]}: the two of them in one picture
//	POST <peer>/peer/pet {what: "visit", name, look, from} → {name, look, at}
//	POST <peer>/peer/pet {what: "home"}                     the guest was called home
//
// A visit is refused, with a sentence for the one who asked, when nobody
// lives there yet, when either pet is asleep, not well, in the tub, hiding,
// out itself or has a visitor already, and when the visitor has been out
// today: once a day.

import (
	"bytes"
	"encoding/json"
	"errors"
	"io"
	"math"
	"net/http"
	"strconv"
	"strings"
	"time"
)

const (
	petVisitFor  = time.Hour
	petVisitGift = 5  // the leaves a guest brings
	petCardsMost = 40 // postcards kept, the newest first
)

// petWire is a pet as another Kindle is told of it: what its portrait needs.
type petWire struct {
	Kind  string `json:"kind"`
	Age   string `json:"age"`
	Shape string `json:"shape,omitempty"`
	Hat   string `json:"hat,omitempty"`
	Specs string `json:"specs,omitempty"`
	Neck  string `json:"neck,omitempty"`
}

func petWireOf(f *petFace) petWire {
	w := petWire{Kind: f.Kind, Age: f.Age, Shape: f.Shape}
	w.Hat, w.Specs, w.Neck = petWearing(f.On, false, false)
	return w
}

func (w petWire) look(mood string) petLook {
	return petLook{Kind: w.Kind, Mood: mood, Age: w.Age, Shape: w.Shape, Hat: w.Hat, Specs: w.Specs, Neck: w.Neck}
}

// clean: what another Kindle says is drawn only as far as this one knows it.
// No kind or age that this Kindle has no drawing of, and no egg, goes out.
func (w petWire) clean() (petWire, bool) {
	if _, ok := petKindOf(w.Kind); !ok || w.Age == "egg" || !petHas(petAges, w.Age) {
		return petWire{}, false
	}
	worn := func(id, slot string) string {
		if g, ok := petGoodOf(id); ok && g.Slot == slot {
			return id
		}
		return ""
	}
	out := petWire{Kind: w.Kind, Age: w.Age, Hat: worn(w.Hat, "hat"), Specs: worn(w.Specs, "glasses"), Neck: worn(w.Neck, "neck")}
	if _, ok := petShapes[w.Shape]; ok {
		out.Shape = w.Shape
	}
	return out, true
}

// petVisit is where it is, on the Kindle it left.
type petVisit struct {
	Peer  string  `json:"peer"`
	At    string  `json:"at"`   // the other Kindle's name
	Host  string  `json:"host"` // who lives there,
	Look  petWire `json:"look"` // and how it looks
	Mine  petWire `json:"mine"` // how it looked itself when it left (its postcard)
	Since int64   `json:"since"`
	Until int64   `json:"until"`
}

// petGuest is who is here, on the Kindle it came to.
type petGuest struct {
	Peer  string  `json:"peer"`
	From  string  `json:"from"`
	Name  string  `json:"name"`
	Look  petWire `json:"look"`
	Since int64   `json:"since"`
	Until int64   `json:"until"`
}

// petCard is a postcard of a visit: the two of them, the day and the place.
type petCard struct {
	ID   int     `json:"id"`
	Day  string  `json:"day"`
	With string  `json:"with"`
	At   string  `json:"at"`             // the other Kindle's name
	Here bool    `json:"here,omitempty"` // it came here; else this one went there
	Mine petWire `json:"mine"`
	Look petWire `json:"look"`
}

// petOut is a visit as a page is told of it.
type petOut struct {
	Name    string `json:"name"`
	At      string `json:"at"`
	Back    string `json:"back"` // the hour it ends, as the clock is read here
	Until   int64  `json:"until"`
	Picture string `json:"picture,omitempty"`
	Label   string `json:"label,omitempty"`
}

// News is what happens while nobody need be looking into its room: a guest who comes, a guest who
// goes, its own way back from a friend's or from the garden. It is said from the owner's next look
// (heard), for as long as anything is said, and not from the moment it happened: for six seconds
// from then it was over before the room was seen again, on the Kindle even when the owner was two
// pages away from it (28 Dec 2026). Around the OS (Home's widget, the lock screen) it is not said.
// Something done for the pet before that look is the newer thing, and the news gives way.
func (s *petState) news(text string) { s.Say, s.SayUntil = text, 0 }
func (s *petState) newsWaits() bool  { return s.Say != "" && s.SayUntil == 0 }

// heard: its owner looks into its room now. It says whether news began to be said.
func (s *petState) heard(t time.Time) bool {
	if !s.newsWaits() {
		return false
	}
	s.SayUntil = t.Add(petSaying).UnixMilli()
	return true
}

// endVisits: the hour is over. It comes home fed and played with, with a
// postcard; a guest goes home. Called as the pet lives on (petcare.go).
func (s *petState) endVisits(t time.Time) bool {
	changed, ms := false, t.UnixMilli()
	if v := s.Visit; v != nil && ms >= v.Until {
		s.Visit = nil
		s.Food, s.Fun = math.Max(s.Food, 80), math.Max(s.Fun, 90)
		s.At = v.Until // (from then on it is at home, and its needs are its owner's again)
		if s.Due != 0 && s.Due < v.Until {
			s.Due = time.UnixMilli(v.Until).Add(20 * time.Minute).UnixMilli()
		}
		s.news("Back from " + v.Host + "\u2019s! I brought a postcard.")
		s.CardDue = &petCard{Day: time.UnixMilli(v.Since).In(t.Location()).Format(petDay), With: v.Host, At: v.At, Mine: v.Mine, Look: v.Look}
		changed = true
	}
	if g := s.Guest; g != nil && ms >= g.Until {
		s.Guest = nil
		if s.newsWaits() && strings.HasPrefix(s.Say, g.Name+" is here, and brought ") {
			// it came and went and nobody saw it: one line for both, the present too
			s.news(g.Name + " was here, and brought " + petCount(petVisitGift, "leaf", "leaves") + ".")
		} else {
			s.news(g.Name + " has gone home.")
		}
		changed = true
	}
	return changed
}

// cards are the postcards, the newest first.
func (p *petKeeper) cardList() []petCard {
	var l []petCard
	if p.k != nil && p.k.KV != nil {
		_ = p.k.KV.GetInto("pet", "cards", &l)
	}
	return l
}

// cardKeep puts a postcard that is due (petState.CardDue) with the others.
func (p *petKeeper) cardKeep(s *petState) {
	c := s.CardDue
	s.CardDue = nil
	if c == nil || p.k == nil || p.k.KV == nil {
		return
	}
	l := p.cardList()
	c.ID = 1
	for _, o := range l {
		if o.ID >= c.ID {
			c.ID = o.ID + 1
		}
	}
	l = append([]petCard{*c}, l...)
	if len(l) > petCardsMost {
		l = l[:petCardsMost]
	}
	b, _ := json.Marshal(l)
	_ = p.k.KV.Put("pet", "cards", b)
	s.Cards = len(l)
}

// visitNo is why it can't go out, or have a visitor, just now: "" when it can.
// there: said to the Kindle that asks whether its pet may come.
func visitNo(s *petState, f *petFace, there bool) string {
	switch {
	case s.Visit != nil && there:
		return s.Name + " is out visiting, too."
	case s.Visit != nil:
		return s.Name + " is out visiting already."
	case s.Guest != nil && there:
		return s.Name + " has a visitor already."
	case s.Guest != nil:
		return s.Name + " has a visitor, and stays at home for them."
	case s.Hide != nil && there:
		return s.Name + " is playing hide and seek just now."
	case s.Hide != nil:
		return s.Name + " is hiding. Find it first."
	case f.Asleep && there:
		return s.Name + " is asleep. Come by in the day."
	case f.Asleep:
		return s.Name + " is asleep."
	case s.Sick != "" && there:
		return s.Name + " is not well today."
	case s.Sick != "":
		return s.Name + " is not well, and stays in."
	case s.Bath != 0:
		return s.Name + " is in the tub."
	}
	return ""
}

// petCall asks a known Kindle's pet something, signed as this Kindle. A
// Kindle that moved to another address is looked for once.
func (p *Peers) petCall(kk *knownKindle, in map[string]any, out any) error {
	raw, _ := json.Marshal(in)
	try := func() (int, []byte, error) {
		req, err := p.request(kk, "/peer/pet", "application/json", bytes.NewReader(raw))
		if err != nil {
			return 0, nil, err
		}
		c := &http.Client{Timeout: 8 * time.Second}
		resp, err := c.Do(req)
		if err != nil {
			return 0, nil, errBeamUnreachable
		}
		defer resp.Body.Close()
		data, _ := io.ReadAll(io.LimitReader(resp.Body, 1<<16))
		return resp.StatusCode, data, nil
	}
	code, data, err := try()
	if err == errBeamUnreachable {
		if addr, ok := p.Locate(kk.ID); ok {
			kk.Addr = addr
			code, data, err = try()
		}
	}
	if err != nil {
		return petErr(502, "Can\u2019t reach "+kk.Name+": is it awake, and on the same Wi\u2011Fi?")
	}
	if code != 200 {
		var r struct{ Error string }
		_ = json.Unmarshal(data, &r)
		if code == 403 || r.Error == "" {
			r.Error = kk.Name + " doesn\u2019t know this Kindle any more. Beam to it with its PIN to pair again."
		}
		if code == 404 { // (a KindleOS from before pets visited each other)
			r.Error = kk.Name + " has no room for visitors yet: it needs a newer KindleOS."
		}
		return petErr(409, r.Error)
	}
	if out != nil {
		return json.Unmarshal(data, out)
	}
	return nil
}

// visitGo sends it over to a known Kindle for an hour.
func (p *petKeeper) visitGo(to string) error {
	if p.k == nil || p.k.Peers == nil {
		return petErr(409, "This Kindle knows no other Kindle yet.")
	}
	kk := p.k.Peers.find(to)
	if kk == nil {
		return petErr(404, "That Kindle isn\u2019t known any more.")
	}
	p.mu.Lock()
	s, t := p.load(), p.now()
	if s == nil || s.Hatched == 0 || s.hatching(t) {
		p.mu.Unlock()
		return petErr(409, "There is nobody to send yet.")
	}
	if p.live(s, t) {
		_ = p.save(s)
	}
	f, _, _ := p.face(s, t)
	no := visitNo(s, f, false)
	if no == "" && s.VisitDay == t.Format(petDay) {
		no = s.Name + " has been out visiting today. Tomorrow again."
	}
	if no != "" {
		p.mu.Unlock()
		return petErr(409, no)
	}
	name, mine := s.Name, petWireOf(f)
	p.mu.Unlock()

	// (the other Kindle is asked with this one's pet unlocked: it may take seconds)
	var out struct {
		Name string
		Look petWire
		At   string
	}
	if err := p.k.Peers.petCall(kk, map[string]any{"what": "visit", "name": name, "look": mine, "from": p.k.Share.deviceName()}, &out); err != nil {
		return err
	}
	host, err := petName(out.Name)
	look, ok := out.Look.clean()
	if err != nil || !ok {
		return petErr(502, kk.Name+" answered with a pet this Kindle can\u2019t draw.")
	}

	p.mu.Lock()
	defer p.mu.Unlock()
	s, t = p.load(), p.now()
	if s == nil || s.Hatched == 0 {
		return petErr(409, "There is nobody to send any more.")
	}
	p.live(s, t)
	s.Visit = &petVisit{Peer: kk.ID, At: kk.Name, Host: host, Look: look, Mine: mine, Since: t.UnixMilli(), Until: t.Add(petVisitFor).UnixMilli()}
	s.VisitDay, s.Where = t.Format(petDay), ""
	s.Say, s.SayUntil, s.Did, s.DidUntil, s.Glad = "", 0, "", 0, 0
	return p.save(s)
}

// visitHome calls it home before the hour is over. The other Kindle is told,
// and needn't answer.
func (p *petKeeper) visitHome() error {
	p.mu.Lock()
	s, t := p.load(), p.now()
	if s == nil || s.Visit == nil {
		p.mu.Unlock()
		return petErr(409, "It is at home.")
	}
	peer := s.Visit.Peer
	s.Visit.Until = t.UnixMilli()
	p.live(s, t)
	err := p.save(s)
	p.mu.Unlock()
	if kk := p.k.Peers.find(peer); kk != nil {
		go func() { _ = p.k.Peers.petCall(kk, map[string]any{"what": "home"}, nil) }()
	}
	return err
}

// guestCome: a known Kindle's pet is at the door.
func (p *petKeeper) guestCome(kk *knownKindle, name string, look petWire) (map[string]any, error) {
	name, err := petName(name)
	look, ok := look.clean()
	if err != nil || !ok {
		return nil, petErr(400, "That is no pet this Kindle can draw.")
	}
	p.mu.Lock()
	defer p.mu.Unlock()
	s, t := p.load(), p.now()
	if s == nil || s.Hatched == 0 || s.hatching(t) {
		return nil, petErr(409, "Nobody is at home there yet.")
	}
	p.live(s, t)
	f, _, _ := p.face(s, t)
	if no := visitNo(s, f, true); no != "" {
		return nil, petErr(409, no)
	}
	mine := petWireOf(f)
	s.Guest = &petGuest{Peer: kk.ID, From: kk.Name, Name: name, Look: look, Since: t.UnixMilli(), Until: t.Add(petVisitFor).UnixMilli()}
	s.Leaves += petVisitGift
	s.Fun, s.Close = math.Min(100, s.Fun+15), math.Min(100, s.Close+5)
	s.news(name + " is here, and brought " + petCount(petVisitGift, "leaf", "leaves") + "!")
	s.CardDue = &petCard{Day: t.Format(petDay), With: name, At: kk.Name, Here: true, Mine: mine, Look: look}
	if err := p.save(s); err != nil {
		return nil, err
	}
	if p.k.Notify != nil {
		p.k.Notify.Post("pet", name+" is visiting "+s.Name, "From "+kk.Name+", for an hour")
	}
	p.door()
	return map[string]any{"name": s.Name, "look": mine, "at": p.k.Share.deviceName()}, nil
}

// guestHome: the guest was called home early.
func (p *petKeeper) guestHome(kk *knownKindle) {
	p.mu.Lock()
	defer p.mu.Unlock()
	s, t := p.load(), p.now()
	if s == nil || s.Guest == nil || s.Guest.Peer != kk.ID {
		return
	}
	s.Guest.Until = t.UnixMilli()
	p.live(s, t)
	_ = p.save(s)
	p.door()
}

// door: somebody came or went through it by another Kindle's doing. A room that is being looked at
// looks again (pet.js), and says who: its own next look might be an hour away.
func (p *petKeeper) door() {
	if p.k != nil && p.k.Events != nil {
		p.k.Events.Publish("pet", map[string]any{"door": true})
	}
}

// friends is the page: who can be visited, why not just now, who is where.
func (p *petKeeper) friends(w int) map[string]any {
	list := []map[string]string{}
	if p.k != nil && p.k.Peers != nil {
		for _, kk := range p.k.Peers.List() {
			list = append(list, map[string]string{"id": kk.ID, "name": kk.Name})
		}
	}
	out := map[string]any{"list": list, "hour": int(petVisitFor / time.Minute), "gift": petVisitGift}
	p.mu.Lock()
	defer p.mu.Unlock()
	s, t := p.load(), p.now()
	if s == nil || s.Hatched == 0 || s.hatching(t) {
		out["why"] = "There is nobody to send yet."
		return out
	}
	if p.live(s, t) {
		_ = p.save(s)
	}
	f, _, _ := p.face(s, t)
	out["name"], out["cards"] = s.Name, s.Cards
	why := visitNo(s, f, false)
	if why == "" && s.VisitDay == t.Format(petDay) {
		why = s.Name + " has been out visiting today. Tomorrow again."
	}
	if s.Visit == nil && s.Guest == nil { // (who is out or has a visitor is told above the list, not as a reason)
		out["why"] = why
	}
	if v := f.Visiting; v != nil {
		o := *v
		if w > 0 {
			o.Label = v.Name + ", who lives on " + v.At
			o.Picture = petPortrait(w, s.Visit.Look.look("glad"), o.Label)
		}
		out["visiting"] = o
	}
	if g := f.Guest; g != nil {
		o := *g
		if w > 0 {
			o.Label = g.Name + ", from " + g.At
			o.Picture = petPortrait(w, s.Guest.Look.look("glad"), o.Label)
		}
		out["guest"] = o
	}
	return out
}

// petPair is two pets side by side, w pixels wide (and 0.55 times as high): a
// postcard's picture. Each stands in its own box of 400 x 440, as in its
// portrait, the two boxes next to each other; the ink of both together lies
// in the middle of the frame, on whole pixels.
func petPair(w int, a, b petLook, label string) string {
	w = petSize(w, 80, 2400)
	h := (w*11 + 10) / 20
	s := float64(w) / 800
	dx, dy := 0.0, 0.0
	ax0, ay0, _, ay1, okA := petInkBox(a)
	_, by0, bx1, by1, okB := petInkBox(b)
	if okA && okB {
		dx = math.Round((float64(w) - (ax0+400+bx1)*s) / 2)
		dy = math.Round((float64(h) - (math.Min(ay0, by0)+math.Max(ay1, by1))*s) / 2)
	}
	var p petInk
	p.at(dx, dy, s, func() { p.inBox(a) })
	p.at(dx+400*s, dy, s, func() { p.inBox(b) })
	return petSVG(w, h, label, p.defs(), p.b.String())
}

// cards is the postcards with their pictures: the two of them side by side.
func (p *petKeeper) cards(w int) map[string]any {
	p.mu.Lock()
	s := p.load()
	name := ""
	if s != nil {
		name = s.Name
	}
	l := p.cardList()
	p.mu.Unlock()
	type card struct {
		petCard
		Text    string `json:"text"`
		Label   string `json:"label"`
		Picture string `json:"picture,omitempty"`
	}
	out := []card{}
	for _, c := range l {
		o := card{petCard: c, Text: "With " + c.With + ", at " + petQuoted(c.At), Label: name + " and " + c.With}
		if c.Here {
			o.Text = c.With + " came over from " + petQuoted(c.At)
		}
		if w > 0 {
			// (the one who lives here stands at the left, on both Kindles' cards its own)
			o.Picture = petPair(w, c.Mine.look("calm"), c.Look.look("calm"), o.Label)
		}
		out = append(out, o)
	}
	return map[string]any{"name": name, "cards": out, "most": petCardsMost}
}

func (p *petKeeper) friendRoutes(mux *routeMux) {
	width := func(r *http.Request) int { w, _ := strconv.Atoi(r.URL.Query().Get("w")); return w }
	mux.HandleFunc("/api/pet/friends", func(w http.ResponseWriter, r *http.Request) {
		if r.Method == http.MethodPost {
			var in struct {
				Visit string `json:"visit"`
				Home  bool   `json:"home"`
			}
			if err := readJSON(r, &in); err != nil {
				writeErr(w, 400, err)
				return
			}
			var err error
			switch {
			case in.Home:
				err = p.visitHome()
			case strings.TrimSpace(in.Visit) != "":
				err = p.visitGo(strings.TrimSpace(in.Visit))
			default:
				err = petErr(400, "Whom to visit?")
			}
			if err != nil {
				petFail(w, err)
				return
			}
		} else if r.Method != http.MethodGet {
			writeErr(w, 405, errors.New("GET or POST"))
			return
		}
		writeJSON(w, p.friends(width(r)))
	})
	mux.HandleFunc("/api/pet/cards", func(w http.ResponseWriter, r *http.Request) { writeJSON(w, p.cards(width(r))) })
}

// peerPet is the other Kindle's door: /peer/pet on the known Kindles' listener.
func (p *petKeeper) peerPet(kk *knownKindle, w http.ResponseWriter, r *http.Request) {
	var in struct {
		What string  `json:"what"`
		Name string  `json:"name"`
		Look petWire `json:"look"`
	}
	if err := json.NewDecoder(io.LimitReader(r.Body, 1<<14)).Decode(&in); err != nil {
		dropFail(w, 400, "Not understood.")
		return
	}
	switch in.What {
	case "visit":
		out, err := p.guestCome(kk, in.Name, in.Look)
		if err != nil {
			code := 409
			var pe *petError
			if errors.As(err, &pe) {
				code = pe.code
			}
			dropFail(w, code, err.Error())
			return
		}
		dropJSON(w, 200, out)
	case "home":
		p.guestHome(kk)
		dropJSON(w, 200, map[string]any{"ok": true})
	default:
		dropFail(w, 400, "Not understood.")
	}
}
