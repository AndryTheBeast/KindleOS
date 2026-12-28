package main

// Its things (item 75, part 3). Leaves are what the companion gets for what
// its owner really does: looking in, looking after it, reading, a habit
// kept, a focus session, the journal, flashcards. kosd counts them at a look
// into its room, from what it keeps of those anyway (habitDays, the habits'
// own logs): nothing is watched in the background, and a day that was missed
// is paid when the owner comes back, up to a fortnight later. For leaves
// there are things: what it wears, what stands in its room, what it plays
// with. Nothing costs money, nothing is sold twice, and nothing is ever
// taken away again.
//
//	GET  /api/pet/things?w=   what there is: {leaves, season, groups: [{id, name, things: [{id, name, slot,
//	                          price, line, when, owned, on, sold, picture}]}]}
//	GET  /api/pet/leaves      where its leaves came from: {leaves, earned, days: [{day, total, from: [{id,
//	                          name, leaves}]}], ways: [{id, name, each, most}]}
//	POST /api/pet/do          buy {thing}     for its leaves; it puts the thing on, or in its room, at once
//	                          use {thing}     puts on, or into the room, something it has
//	                          off {slot}      takes off what it wears there, or puts it away

import (
	"hash/fnv"
	"sort"
	"strconv"
	"strings"
	"time"
)

// petGood is something the shop has.
type petGood struct {
	ID    string `json:"id"`
	Name  string `json:"name"`
	Slot  string `json:"slot"` // hat | glasses | neck: it wears it. wall | rug | shelf | window: it stands in its room. toy: it plays with it
	Price int    `json:"price"`
	Line  string `json:"line"`
	When  string `json:"when,omitempty"` // the season it is sold in (what was got then stays)
	Art   string `json:"-"`              // "a" or "an" before its name; none before one that is many, or some
}

var petGoods = []petGood{
	// what it wears: on its head
	{"cap", "cap", "hat", 20, "For walks in the garden.", "", "a"},
	{"party", "party hat", "hat", 15, "For a day that is one.", "", "a"},
	{"nightcap", "nightcap", "hat", 25, "For sound sleepers.", "", "a"},
	{"flower", "flower", "hat", 15, "Picked this morning.", "spring", "a"},
	{"straw", "straw hat", "hat", 25, "Shade for a small head.", "summer", "a"},
	{"beanie", "woolly hat", "hat", 20, "Warm ears.", "winter", "a"},
	{"tophat", "top hat", "hat", 60, "Very grand.", "", "a"},
	{"wizard", "wizard\u2019s hat", "hat", 80, "It knows things now.", "", "a"},
	{"crown", "crown", "hat", 120, "For the best of companions.", "", "a"},
	// before its eyes
	{"square", "square glasses", "glasses", 30, "Serious ones.", "", ""},
	{"winged", "winged glasses", "glasses", 35, "With a little flourish.", "", ""},
	{"halfmoon", "half-moon glasses", "glasses", 40, "For looking over.", "", ""},
	{"monocle", "monocle", "glasses", 50, "One eye sees it all.", "", "a"},
	// round its neck
	{"bell", "bell", "neck", 20, "You hear it coming.", "", "a"},
	{"kerchief", "kerchief", "neck", 25, "Knotted at the front.", "", "a"},
	{"key", "key", "neck", 35, "To something, surely.", "", "a"},
	{"scarf", "scarf", "neck", 25, "Knitted, with stripes.", "winter", "a"},
	{"garland", "garland of leaves", "neck", 30, "Autumn, worn.", "autumn", "a"},
	// its room: the wall
	{"stripes", "striped wallpaper", "wall", 30, "Quiet stripes.", "", ""},
	{"dots", "dotted wallpaper", "wall", 30, "A dot here, a dot there.", "", ""},
	{"checks", "checked wallpaper", "wall", 35, "Like a notebook.", "", ""},
	{"stars", "starry wallpaper", "wall", 45, "A sky indoors.", "", ""},
	{"waves", "wavy wallpaper", "wall", 40, "The sea, nearly.", "", ""},
	// the rug
	{"rugstripes", "striped rug", "rug", 25, "Stripes to lie across.", "", "a"},
	{"rugdots", "dotted rug", "rug", 30, "Soft, with dots.", "", "a"},
	{"rugstar", "star rug", "rug", 35, "Two stars to sit between.", "", "a"},
	// on the shelf
	{"cactus", "cactus", "shelf", 20, "Needs no looking after.", "", "a"},
	{"globe", "globe", "shelf", 35, "The whole world, small.", "", "a"},
	{"clock", "clock", "shelf", 45, "It ticks, quietly.", "", "a"},
	{"cup", "cup", "shelf", 60, "First prize in being here.", "", "a"},
	// at the window
	{"curtains", "curtains", "window", 30, "Drawn back, with a bow.", "", ""},
	{"box", "window box", "window", 25, "Three flowers in a row.", "spring", "a"},
	{"lights", "string of lights", "window", 35, "For the long evenings.", "winter", "a"},
	// what it plays with
	{"blocks", "blocks", "toy", 25, "A tower, and again.", "", ""},
	{"kite", "kite", "toy", 35, "Wind in a room, almost.", "", "a"},
	{"teddy", "teddy", "toy", 40, "A friend of its own.", "", "a"},
}

// One for it: "A cap for Pip!", "Curtains for Pip!".
func (g petGood) one() string {
	if g.Art != "" {
		return strings.ToUpper(g.Art[:1]) + g.Art[1:] + " " + g.Name
	}
	return strings.ToUpper(g.Name[:1]) + g.Name[1:]
}

// petGame is something it plays: two games it always knows, and its toys.
type petGame struct {
	ID     string  `json:"id"`
	Name   string  `json:"name"`
	Sub    string  `json:"sub"` // what kind of game it is, for the list of them
	Line   string  `json:"-"`
	Fun    float64 `json:"-"`
	Rest   float64 `json:"-"`
	Food   float64 `json:"-"`
	Close  float64 `json:"-"`
	Lively bool    `json:"-"`             // it runs: not when it is tired, and it keeps it slim
	Toy    bool    `json:"-"`             // one of its things
	Fav    bool    `json:"fav,omitempty"` // found out to be its favourite
}

var petGames = []petGame{
	{ID: "ball", Name: "Ball", Sub: "A run after it: fun, and tiring", Line: "%s runs after the ball!", Fun: 30, Rest: -8, Food: -4, Close: 5, Lively: true},
	{ID: "peekaboo", Name: "Peekaboo", Sub: "A quiet game", Line: "Peekaboo! %s laughs.", Fun: 18, Rest: -2, Close: 8},
	{ID: "blocks", Name: "Blocks", Sub: "A tower to build, and to topple", Line: "%s builds a tower. Down it comes!", Fun: 22, Rest: -3, Close: 4, Toy: true},
	{ID: "kite", Name: "Kite", Sub: "A run with the wind: fun, and tiring", Line: "%s runs with the kite!", Fun: 28, Rest: -7, Food: -3, Close: 5, Lively: true, Toy: true},
	{ID: "teddy", Name: "Teddy", Sub: "A hug: quiet, and close", Line: "%s hugs its teddy.", Fun: 14, Rest: -1, Close: 14, Toy: true},
}

const petFavFun = 10 // so much more fun is its favourite game
const petOutFun = 5  // and a game that runs, out in the garden

func petGameOf(id string) (petGame, bool) {
	for _, g := range petGames {
		if g.ID == id {
			return g, true
		}
	}
	return petGame{}, false
}

// petFavGame is the game this pet likes best: its own from the egg on, as its
// taste is. It may be one it has no toy for yet.
func petFavGame(s *petState) string {
	best, at := "", uint32(0)
	for _, g := range petGames {
		h := fnv.New32a()
		h.Write([]byte(s.Kind + "|" + strconv.FormatInt(s.Egg, 10) + "|game|" + g.ID))
		if n := h.Sum32(); best == "" || n < at {
			best, at = g.ID, n
		}
	}
	return best
}

// games are those it can play now; its favourite is marked once it was played.
func (s *petState) games() []petGame {
	if s.Hatched == 0 {
		return nil
	}
	fav := petFavGame(s)
	var out []petGame
	for _, g := range petGames {
		if g.Toy && !petHas(s.Own, g.ID) {
			continue
		}
		g.Fav = g.ID == fav && s.Toys[g.ID] > 0
		out = append(out, g)
	}
	return out
}

// petSlots are the places a thing can be, in the order the pages show them.
var petSlots = []struct{ ID, Name string }{{"hat", "On its head"}, {"glasses", "Before its eyes"}, {"neck", "Round its neck"},
	{"wall", "The wall"}, {"rug", "The rug"}, {"shelf", "On the shelf"}, {"window", "At the window"}, {"toy", "To play with"}}

func petGoodOf(id string) (petGood, bool) {
	for _, g := range petGoods {
		if g.ID == id {
			return g, true
		}
	}
	return petGood{}, false
}

func petSlotOf(id string) (string, bool) {
	for _, s := range petSlots {
		if s.ID == id {
			return s.Name, true
		}
	}
	return "", false
}

// petWorn says whether a thing of that slot is worn (and not put in the room).
func petWorn(slot string) bool { return slot == "hat" || slot == "glasses" || slot == "neck" }

// petSeason is the season at the owner's place: the north's unless their
// latitude says south.
func petSeason(t time.Time, south bool) string {
	n := (int(t.Month())%12 + 12) / 3 % 4 // Dec to Feb 0, Mar to May 1, …
	if south {
		n = (n + 2) % 4
	}
	return []string{"winter", "spring", "summer", "autumn"}[n]
}

func (p *petKeeper) season(t time.Time) string {
	return petSeason(t, p.k.Settings != nil && p.k.Settings.Float("location.lat") < 0)
}

// petWay is something leaves are given for: so many each time, and at most
// so many a day.
type petWay struct {
	ID   string `json:"id"`
	Name string `json:"name"`
	Each int    `json:"each"`
	Most int    `json:"most"`
	Word string `json:"-"` // in its line: "8 new leaves: reading and looking in."
}

var petWays = []petWay{
	{"visit", "Looking in", 2, 2, "looking in"},
	{"care", "Looking after it", 1, 6, "care"},
	{"reading", "Reading", 6, 6, "reading"},
	{"habits", "A habit kept", 2, 8, "habits"},
	{"focus", "A focus session", 4, 4, "focus"},
	{"journal", "The journal", 3, 3, "the journal"},
	{"cards", "Flashcards", 3, 3, "flashcards"},
	{"quiz", "A chapter quiz", 3, 3, "a quiz"},      // paid as it is done (petread.go)
	{"games", "A game together", 1, 3, "games"},     // paid as it is over (petgames.go)
	{"feast", "A feast day", 20, 20, "a feast day"}, // a birthday, a hundredth day, New Year's Day (petcollect.go)
}

const (
	petPayDays  = habitAutoDays // a day is paid up to so many days later
	petPaidKept = 60            // days of the list of where they came from
	petLeavesTo = 99999
	petDay      = "2006-01-02"
)

func petWayOf(id string) (petWay, bool) {
	for _, w := range petWays {
		if w.ID == id {
			return w, true
		}
	}
	return petWay{}, false
}

// petFound is what a look into its room has just brought: so many leaves,
// and what for.
type petFound struct {
	Leaves int      `json:"leaves"`
	For    []string `json:"for"`
}

// line says it in the pet's line: what for, the two that brought most.
func (f *petFound) line() string {
	out := strconv.Itoa(f.Leaves) + " new leaves"
	if f.Leaves == 1 {
		out = "1 new leaf"
	}
	switch {
	case len(f.For) == 1:
		out += ": " + f.For[0]
	case len(f.For) == 2:
		out += ": " + f.For[0] + " and " + f.For[1]
	case len(f.For) > 2:
		out += ": " + f.For[0] + ", " + f.For[1] + " and more"
	}
	return out + "."
}

// petDid counts what the owner did on each of the last days, by the ways
// leaves are given for (not the pet's own two, visit and care).
func (k *Kernel) petDid(now time.Time) map[string]map[string]int {
	out := map[string]map[string]int{}
	for _, src := range []string{"reading", "journal", "focus", "cards"} {
		out[src] = map[string]int{}
		for d := range k.habitDays(src, now) {
			out[src][d] = 1
		}
	}
	kept := map[string]int{}
	var items []map[string]any
	if k.KV != nil {
		_ = k.KV.GetInto("habits", "items", &items)
	}
	from, to := now.AddDate(0, 0, -petPayDays+1).Format(petDay), now.Format(petDay)
	for _, it := range items {
		lg, _ := it["log"].(map[string]any)
		for d, v := range lg {
			if d < from || d > to {
				continue
			}
			switch x := v.(type) {
			case bool:
				if x {
					kept[d]++
				}
			case float64:
				if x > 0 {
					kept[d]++
				}
			}
		}
	}
	out["habits"] = kept
	return out
}

// pay gives the leaves of one way for one day, as far as they were not given
// yet, and says how many that were.
func (s *petState) pay(day string, w petWay, times int) int {
	due := times * w.Each
	if due > w.Most {
		due = w.Most
	}
	had := s.Paid[day][w.ID]
	if due <= had {
		return 0
	}
	if s.Paid == nil {
		s.Paid = map[string]map[string]int{}
	}
	if s.Paid[day] == nil {
		s.Paid[day] = map[string]int{}
	}
	s.Paid[day][w.ID] = due
	gain := due - had
	if s.Leaves += gain; s.Leaves > petLeavesTo {
		s.Leaves = petLeavesTo
	}
	s.Earned += gain
	return gain
}

// earn is called at a look into its room: it pays what the last days brought
// and were not paid for yet, never a day before it was out of its egg. What
// it found is kept for this one answer (s.found).
func (p *petKeeper) earn(s *petState, t time.Time) bool {
	s.found = nil
	if s.Hatched == 0 || s.hatching(t) {
		return false
	}
	did := p.did
	if did == nil {
		did = p.k.petDid
	}
	counts, today := did(t), t.Format(petDay)
	first := time.UnixMilli(s.Hatched).In(t.Location()).Format(petDay)
	found := &petFound{}
	what := map[string]int{}
	for n := petPayDays - 1; n >= 0; n-- {
		day := t.AddDate(0, 0, -n).Format(petDay)
		if day < first {
			continue
		}
		for _, w := range petWays {
			times := counts[w.ID][day]
			if w.ID == "visit" && day == today {
				times = 1
			}
			if w.ID == "care" || w.ID == "quiz" { // paid as it is done (cared, quizDone)
				continue
			}
			if w.ID == "feast" {
				if times = 0; !p.plain && s.feastPays(t.AddDate(0, 0, -n)) {
					times = 1
				}
			}
			if g := s.pay(day, w, times); g > 0 {
				found.Leaves += g
				what[w.ID] += g
				if w.ID == "feast" {
					s.feastPaid(t.AddDate(0, 0, -n))
				}
			}
		}
	}
	for day := range s.Paid { // the list is not kept for ever
		if day < t.AddDate(0, 0, -petPaidKept).Format(petDay) {
			delete(s.Paid, day)
		}
	}
	if found.Leaves == 0 {
		return false
	}
	for _, w := range petWays {
		if what[w.ID] > 0 {
			found.For = append(found.For, w.Word)
		}
	}
	word := map[string]int{}
	for _, w := range petWays {
		word[w.Word] = what[w.ID]
	}
	sort.SliceStable(found.For, func(i, j int) bool { return word[found.For[i]] > word[found.For[j]] })
	s.found = found
	return true
}

// cared pays for something done for it that it took: a leaf each, six a day.
func (s *petState) cared(t time.Time) {
	if w, ok := petWayOf("care"); ok {
		s.pay(t.Format(petDay), w, s.Paid[t.Format(petDay)]["care"]/w.Each+1)
	}
}

// tidyThings leaves of its things only what can be: things the shop knows,
// each once; worn and put only what is its own, each in its own place; leaves
// that are none of a debt; days and ways the list can have.
func (s *petState) tidyThings() {
	if pl, ok := petWhereOf(s.Where); !ok || pl.ID == "room" {
		s.Where = "" // its own room, or a place that is none
	}
	s.tidyFinds() // what its book holds, and its owner's birthday (petcollect.go)
	own, seen := s.Own[:0:0], map[string]bool{}
	for _, id := range s.Own {
		if _, ok := petGoodOf(id); ok && !seen[id] {
			seen[id] = true
			own = append(own, id)
		}
	}
	s.Own = own
	for slot, id := range s.On {
		g, ok := petGoodOf(id)
		if !ok || g.Slot != slot || g.Slot == "toy" || !seen[id] {
			delete(s.On, slot)
		}
	}
	if s.Leaves < 0 {
		s.Leaves = 0
	}
	if s.Leaves > petLeavesTo {
		s.Leaves = petLeavesTo
	}
	if s.Earned < s.Leaves {
		s.Earned = s.Leaves
	}
	for id, n := range s.Toys {
		if _, ok := petGameOf(id); !ok || n <= 0 {
			delete(s.Toys, id)
		}
	}
	worn := func(id *string, slot string) {
		if g, ok := petGoodOf(*id); !ok || g.Slot != slot {
			*id = ""
		}
	}
	for i := range s.Album {
		worn(&s.Album[i].Hat, "hat")
		worn(&s.Album[i].Specs, "glasses")
		worn(&s.Album[i].Neck, "neck")
	}
	for day, ways := range s.Paid {
		if _, err := time.Parse(petDay, day); err != nil || ways == nil {
			delete(s.Paid, day)
			continue
		}
		for id, n := range ways {
			if w, ok := petWayOf(id); !ok || n <= 0 || n > w.Most {
				delete(ways, id)
			}
		}
		if len(ways) == 0 {
			delete(s.Paid, day)
		}
	}
}

// buy, use and off: what is done with its things. Each says what happened in
// the pet's line; what makes no sense is an error with a sentence.
func (p *petKeeper) thing(s *petState, t time.Time, in petAsk, say func(string)) error {
	if in.What == "off" {
		if _, ok := petSlotOf(in.Slot); !ok || in.Slot == "toy" {
			return petErr(400, "There is no such place for a thing.")
		}
		id, on := s.On[in.Slot]
		if !on {
			return petErr(409, "Nothing is there.")
		}
		delete(s.On, in.Slot)
		g, _ := petGoodOf(id)
		if petWorn(in.Slot) {
			say("%s has taken off the " + g.Name + ".")
		} else {
			say("%s has put the " + g.Name + " away.")
		}
		return nil
	}
	g, ok := petGoodOf(in.Thing)
	if !ok {
		return petErr(400, "The shop has no such thing.")
	}
	has := petHas(s.Own, g.ID)
	put := func() {
		if s.On == nil {
			s.On = map[string]string{}
		}
		s.On[g.Slot] = g.ID
	}
	switch in.What {
	case "buy":
		if has {
			return petErr(409, s.Name+" has the "+g.Name+" already.")
		}
		if g.When != "" && g.When != p.season(t) {
			return petErr(409, "The shop has the "+g.Name+" only in "+g.When+".")
		}
		if s.Leaves < g.Price {
			return petErr(409, "That takes "+petLeaves(g.Price)+", and "+s.Name+" has "+strconv.Itoa(s.Leaves)+".")
		}
		s.Leaves -= g.Price
		s.Own = append(s.Own, g.ID)
		if g.Slot != "toy" {
			put()
		}
		say(g.one() + " for %s!")
	case "use":
		if !has {
			return petErr(409, s.Name+" has no "+g.Name+" yet.")
		}
		if g.Slot == "toy" {
			return petErr(400, "That is a toy: it is under Play.")
		}
		put()
		if petWorn(g.Slot) {
			say("%s wears the " + g.Name + ".")
		} else {
			say("%s\u2019s room has the " + g.Name + " now.")
		}
	}
	return nil
}

func petLeaves(n int) string {
	if n == 1 {
		return "1 leaf"
	}
	return strconv.Itoa(n) + " leaves"
}

// things is the shop and the wardrobe in one: every thing there is, place by
// place, with what is its own, what is on, and what is sold today.
func (p *petKeeper) things(w int) map[string]any {
	p.mu.Lock()
	defer p.mu.Unlock()
	s, t := p.load(), p.now()
	type thing struct {
		petGood
		Owned   bool   `json:"owned"`
		On      bool   `json:"on"`
		Sold    bool   `json:"sold"` // the shop has it today
		Picture string `json:"picture,omitempty"`
	}
	type group struct {
		ID     string  `json:"id"`
		Name   string  `json:"name"`
		Things []thing `json:"things"`
	}
	season := p.season(t)
	out := []group{}
	for _, sl := range petSlots {
		gr := group{ID: sl.ID, Name: sl.Name, Things: []thing{}}
		for _, g := range petGoods {
			if g.Slot != sl.ID {
				continue
			}
			o := thing{petGood: g, Sold: g.When == "" || g.When == season}
			if s != nil {
				o.Owned, o.On = petHas(s.Own, g.ID), s.On[g.Slot] == g.ID
			}
			if w > 0 {
				o.Picture = petGoodPicture(w, g.ID, g.Name)
			}
			gr.Things = append(gr.Things, o)
		}
		out = append(out, gr)
	}
	leaves, owned := 0, 0
	if s != nil {
		leaves, owned = s.Leaves, len(s.Own)
	}
	return map[string]any{"leaves": leaves, "season": season, "groups": out, "owned": owned, "all": len(petGoods)}
}

// try is how a thing would look: on it, for what is worn; in its room, for
// what belongs there; in a game, for a toy. Nothing is got or changed by it:
// the shop lets a thing be seen on one's own companion before it is taken.
func (p *petKeeper) try(id string, w, h int) (map[string]any, error) {
	p.mu.Lock()
	defer p.mu.Unlock()
	s, t := p.load(), p.now()
	g, ok := petGoodOf(id)
	switch {
	case s == nil:
		return nil, petErr(409, "There is no companion yet.")
	case !ok:
		return nil, petErr(400, "The shop has no such thing.")
	}
	p.live(s, t) // (not kept: a look at a thing is no look at it)
	f, sc, _ := p.face(s, t)
	if f.Age == "egg" {
		return nil, petErr(409, s.Name+" is still in its egg.")
	}
	on := map[string]string{}
	for slot, thing := range s.On {
		on[slot] = thing
	}
	if g.Slot != "toy" {
		on[g.Slot] = id
	}
	l := petLook{Kind: f.Kind, Mood: "calm", Age: f.Age, Shape: f.Shape}
	l.Hat, l.Specs, l.Neck = petWearing(on, false, false)
	label := s.Name + " with the " + g.Name
	out := map[string]any{"thing": id, "room": !petWorn(g.Slot), "label": label}
	if w <= 0 {
		return out, nil
	}
	if petWorn(g.Slot) {
		out["picture"] = petPortrait(w, l, label)
		return out, nil
	}
	// its room as it is by day or by night, lit and tidy, with the thing in it
	room := petScene{Night: sc.Night, Wall: on["wall"], Rug: on["rug"], Shelf: on["shelf"], Window: on["window"]}
	if g.Slot == "toy" {
		room.Prop, l.Mood = id, "playing"
	} else {
		label = s.Name + "’s room with the " + g.Name
		out["label"] = label
	}
	if h <= 0 {
		h = w * 4 / 5
	}
	out["picture"] = petRoom(w, h, l, room, label)
	return out, nil
}

// leaves is the list of where its leaves came from, the newest day first.
func (p *petKeeper) leaves() map[string]any {
	p.mu.Lock()
	defer p.mu.Unlock()
	s := p.load()
	type from struct {
		ID     string `json:"id"`
		Name   string `json:"name"`
		Leaves int    `json:"leaves"`
	}
	type day struct {
		Day   string `json:"day"`
		Total int    `json:"total"`
		From  []from `json:"from"`
	}
	days := []day{}
	out := map[string]any{"leaves": 0, "earned": 0, "days": days, "ways": petWays}
	if s == nil {
		return out
	}
	today := p.now().Format(petDay)
	for d, ways := range s.Paid {
		if d > today { // (a clock that was set back: a day that is yet to come stands in no list)
			continue
		}
		o := day{Day: d, From: []from{}}
		for _, w := range petWays {
			if n := ways[w.ID]; n > 0 {
				o.From = append(o.From, from{w.ID, w.Name, n})
				o.Total += n
			}
		}
		if o.Total > 0 {
			days = append(days, o)
		}
	}
	sort.Slice(days, func(i, j int) bool { return days[i].Day > days[j].Day })
	out["leaves"], out["earned"], out["days"] = s.Leaves, s.Earned, days
	return out
}
