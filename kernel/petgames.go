package main

import (
	"errors"
	"net/http"
	"sort"
	"strconv"
	"strings"
	"time"
)

// Games with the pet (item 75, part 7): games with turns, played on a page of
// their own in its app (ui/js/petgames.js). The game itself is the page's;
// the kernel keeps what is the pet's: whether it can play now, how strong it
// plays (by its age), the scores, what a game does to it, the leaves, the
// riddle of the day, and where it hides.
//
//	GET  /api/pet/games                           what can be played, the scores, the riddle, a game of hide and seek going on
//	POST /api/pet/games {game, result, score}     a game is over: result is the owner's, "won" | "lost" | "draw" | ""
//	POST /api/pet/games {game: "riddle", pick}    the riddle answered (0 to 2)
//	POST /api/pet/games {game: "hide", start: true, apps: [ids]}   it hides in one of them, and gives a clue
//	POST /api/pet/games {game: "hide", look: id}  that app was opened: is it there?
//	POST /api/pet/games {game: "hide", giveUp: true}
//
// It never gloats and never blames: it is glad to have played, whoever won.
// The Store's games (Chess, 2048, Sudoku) tell their results the same way
// through the SDK (kos.pet.played), and stand in the same list of scores.

type petMatch struct {
	ID     string  `json:"id"`
	Name   string  `json:"name"`
	Sub    string  `json:"sub"`
	Fun    float64 `json:"-"`
	Rest   float64 `json:"-"`
	Close  float64 `json:"-"`
	Lively bool    `json:"lively,omitempty"` // it runs: not when it is tired
	Store  bool    `json:"store,omitempty"`  // one of the Store's games, played beside its owner
	Most   int     `json:"-"`                // the highest score that can be
	Low    bool    `json:"-"`                // the best is the lowest (looks until found)
	unit   func(n int) string
}

func petCount(n int, one, many string) string {
	if n == 1 {
		return "1 " + one
	}
	return strconv.Itoa(n) + " " + many
}

var petMatches = []petMatch{
	{ID: "rps", Name: "Rock, paper, scissors", Sub: "First to three", Fun: 10, Rest: -1, Close: 3},
	{ID: "ttt", Name: "Noughts and crosses", Sub: "Three in a row", Fun: 12, Rest: -1, Close: 3},
	{ID: "pairs", Name: "Pairs", Sub: "Sixteen cards, eight pairs", Fun: 14, Rest: -2, Close: 3, Most: 8,
		unit: func(n int) string { return petCount(n, "pair", "pairs") + " of 8" }},
	{ID: "catch", Name: "Catch", Sub: "Throw the ball back the way it came", Fun: 14, Rest: -4, Close: 3, Lively: true, Most: 40,
		unit: func(n int) string { return petCount(n, "throw", "throws") + " in a row" }},
	{ID: "word", Name: "Guess the word", Sub: "Letter by letter", Fun: 12, Rest: -1, Close: 3, Most: 7,
		unit: func(n int) string { return petCount(n, "miss", "misses") + " to spare" }},
	{ID: "hide", Name: "Hide and seek", Sub: "It hides in one of your apps", Fun: 16, Rest: -3, Close: 5, Lively: true, Most: petHideLooks, Low: true,
		unit: func(n int) string { return "found at look " + strconv.Itoa(n) }},
	{ID: "fetch", Name: "Fetch", Sub: "In the garden: how far dare you throw?", Fun: 16, Rest: -6, Close: 4, Lively: true, Most: 36,
		unit: func(n int) string { return petCount(n, "step", "steps") }},
	{ID: "riddle", Name: "Riddle of the day", Sub: "One a day", Fun: 8, Close: 3},
	// beside its owner in the Store's games
	{ID: "chess", Name: "Chess", Sub: "Against it, at its age's strength", Fun: 10, Rest: -1, Close: 3, Store: true},
	{ID: "2048", Name: "2048", Sub: "It watches, and counts along", Fun: 6, Close: 2, Store: true, Most: 4000000,
		unit: func(n int) string { return strconv.Itoa(n) + " points" }},
	{ID: "sudoku", Name: "Sudoku", Sub: "It watches, and knows a hint", Fun: 6, Close: 2, Store: true},
}

func petMatchOf(id string) (petMatch, bool) {
	for _, m := range petMatches {
		if m.ID == id {
			return m, true
		}
	}
	return petMatch{}, false
}

const (
	petHideLooks = 5                // so many apps may be looked into
	petHideFor   = 30 * time.Minute // then it comes out by itself
	petGameTired = 20               // under this it runs no more
)

// petScore is what is kept of one game.
type petScore struct {
	Played int   `json:"played,omitempty"`
	Won    int   `json:"won,omitempty"`  // its owner's
	Lost   int   `json:"lost,omitempty"` // (the pet's wins)
	Drawn  int   `json:"drawn,omitempty"`
	Best   int   `json:"best,omitempty"`
	BestAt int64 `json:"bestAt,omitempty"`
	Last   int64 `json:"last,omitempty"`
}

// petHide: it is hiding in an app.
type petHide struct {
	App   string   `json:"app"`
	Clue  string   `json:"clue"`
	Since int64    `json:"since"`
	Looks []string `json:"looks,omitempty"` // where it was looked for, and wasn't
}

// petLevel is how strong it plays: 0 (a baby, by chance) to 4 (wise).
func petLevel(age string) int {
	switch age {
	case "child":
		return 1
	case "young":
		return 2
	case "grown":
		return 3
	case "wise":
		return 4
	}
	return 0
}

// What it says where it hides. One clue an app; an app without one is no
// hiding place.
var petHideClues = map[string]string{
	"calculator": "I am where two and two are put together.",
	"calendar":   "I am where your days have their squares.",
	"cards":      "I am where one side asks and the other answers.",
	"clock":      "I am where the time is kept, and something rings.",
	"cook":       "I am where it smells of supper.",
	"dict":       "I am where every word has its meaning.",
	"files":      "I am where everything lies in its folder.",
	"focus":      "I am where you sit still for twenty-five minutes.",
	"habits":     "I am where a day gets its tick.",
	"highlights": "I am among the lines you marked.",
	"journal":    "I am where you write how the day was.",
	"library":    "I am between your books.",
	"news":       "I am where the headlines are.",
	"notes":      "I am where you write things down.",
	"sketch":     "I am where you draw with a finger.",
	"store":      "I am where new apps wait on the shelf.",
	"today":      "I am where the whole day stands on one page.",
	"todo":       "I am where things wait to be ticked off.",
	"wallet":     "I am where your cards and tickets are kept.",
	"weather":    "I am where the rain is known before it falls.",
	"web":        "I am where the whole wide web comes in.",
	"wiki":       "I am where a million articles are.",
}

// The riddles: old ones that everybody may tell. The first answer is the
// right one; the page shows the three in an order of the day.
var petRiddles = [][4]string{
	{"I have hands, but I cannot clap. What am I?", "A clock", "A glove", "A tree"},
	{"The more you take, the more you leave behind. What are they?", "Footsteps", "Coins", "Breaths"},
	{"I have keys, but I open no door. What am I?", "A piano", "A map", "A jailer"},
	{"What has a neck but no head?", "A bottle", "A pillow", "A spoon"},
	{"What gets wetter the more it dries?", "A towel", "The sun", "A stone"},
	{"I speak without a mouth and answer without ears. What am I?", "An echo", "A letter", "A shadow"},
	{"What has one eye but cannot see?", "A needle", "A spoon", "A cloud"},
	{"What has teeth but cannot bite?", "A comb", "A spoon", "A pillow"},
	{"What runs but never walks?", "A river", "A mountain", "A chair"},
	{"What goes up and never comes down?", "Your age", "A kite", "The tide"},
	{"What has a spine but no bones?", "A book", "A snail", "A cloud"},
	{"What can you catch but not throw?", "A cold", "A ball", "A stick"},
	{"What has a thumb and four fingers but is not alive?", "A glove", "A fork", "A starfish"},
	{"What is full of holes but still holds water?", "A sponge", "A net", "A ladder"},
	{"What begins with T, ends with T and has T in it?", "A teapot", "A tent", "A trumpet"},
	{"What has legs but cannot walk?", "A table", "A snake", "A river"},
	{"What comes down but never goes up?", "Rain", "Smoke", "A balloon"},
	{"I am tall when I am young and short when I am old. What am I?", "A candle", "A tree", "A mountain"},
	{"What travels around the world and stays in a corner?", "A stamp", "A spider", "A compass"},
	{"What has cities but no houses, and rivers but no water?", "A map", "A dream", "A desert"},
	{"What must be broken before you can use it?", "An egg", "A window", "A promise"},
	{"What is always in front of you but cannot be seen?", "The future", "The wall", "Your shadow"},
	{"What gets bigger the more you take away from it?", "A hole", "A cake", "A candle"},
	{"What has a head and a tail but no body?", "A coin", "A snake", "A kite"},
	{"Which building has the most stories?", "A library", "A tower", "A castle"},
	{"What kind of room has no doors and no windows?", "A mushroom", "A cellar", "A tent"},
	{"What flies without wings?", "Time", "A bat", "A bee"},
	{"The more of me there is, the less you see. What am I?", "Darkness", "Glass", "Light"},
	{"What belongs to you, but others use it more than you do?", "Your name", "Your shoes", "Your bed"},
	{"What can fill a room but takes up no space?", "Light", "Water", "Sand"},
	{"What is black when you get it, red when you use it and grey when you throw it away?", "Coal", "A pencil", "An apple"},
	{"What has a bed but never sleeps?", "A river", "A cat", "A baby"},
	{"What goes through towns and over hills but never moves?", "A road", "The wind", "A train"},
	{"What has a bark but no bite?", "A tree", "A puppy", "A seal"},
	{"What kind of coat is put on wet?", "A coat of paint", "A raincoat", "A fur coat"},
	{"What is yours to keep only after you have given it?", "Your word", "A gift", "A coin"},
	{"What has ears but cannot hear?", "A field of corn", "A rabbit", "A drum"},
	{"What has a bottom at the top?", "A leg", "A hill", "A cup"},
	{"What is easy to lift but hard to throw far?", "A feather", "A stone", "A ball"},
	{"What goes round the house and never comes in?", "The wall", "The cat", "The wind"},
}

// riddleOf is the day's riddle: which one, its three answers in the day's
// order, and which of them is right. One for each day, none twice before all
// were asked (a stride through the list that reaches every one).
func riddleOf(t time.Time) (n int, text string, options []string, right int) {
	day := int(time.Date(t.Year(), t.Month(), t.Day(), 0, 0, 0, 0, time.UTC).Unix() / 86400)
	n = (day * 7) % len(petRiddles) // (7 and 40 have nothing in common: every one comes)
	r := petRiddles[n]
	order := [][3]int{{0, 1, 2}, {1, 0, 2}, {2, 1, 0}, {0, 2, 1}, {1, 2, 0}, {2, 0, 1}}[day%6]
	options = make([]string, 3)
	for at, which := range order {
		options[at] = r[1+which]
		if which == 0 {
			right = at
		}
	}
	return n, r[0], options, right
}

// What it says when a game is over. Glad to have played, whoever won.
var (
	petWonSay   = []string{"You win! %s claps.", "Well played, says %s.", "%s bows: that one was yours."}
	petLostSay  = []string{"%s wins this one, and is glad you played.", "%s got that one. Again?", "This one goes to %s. A close thing."}
	petDrawSay  = []string{"A draw. %s shakes your hand.", "Nobody wins, and %s liked it all the same."}
	petAloneSay = []string{"%s liked that.", "That was fun, says %s."}
)

// playable says why no game can be played now ("" when one can), and why no
// lively one.
func (s *petState) playable(t time.Time) (all, lively string) {
	switch {
	case s.Hatched == 0 || s.hatching(t):
		return s.Name + " is still in its egg.", ""
	case s.Bed != 0:
		return s.Name + " is asleep.", ""
	case s.Bath != 0:
		return s.Name + " is in the tub.", ""
	case s.Sick != "":
		return s.Name + " doesn’t feel like playing.", ""
	}
	if s.Rest < petGameTired {
		lively = s.Name + " is too tired to run. A quiet game?"
	}
	return "", lively
}

// endHide lets it come out when it has hidden long enough (live() calls it).
func (s *petState) endHide(t time.Time) bool {
	if s.Hide == nil || t.Sub(time.UnixMilli(s.Hide.Since)) < petHideFor {
		return false
	}
	s.Hide = nil
	return true
}

type petGameIn struct {
	Game   string   `json:"game"`
	Result string   `json:"result"`
	Score  int      `json:"score"`
	Pick   *int     `json:"pick"`
	Start  bool     `json:"start"`
	Apps   []string `json:"apps"`
	Look   string   `json:"look"`
	GiveUp bool     `json:"giveUp"`
}

// gamesView is what the games' page shows.
func (p *petKeeper) gamesView() (map[string]any, error) {
	p.mu.Lock()
	defer p.mu.Unlock()
	s, t := p.load(), p.now()
	if s == nil {
		return nil, petErr(409, "There is no companion yet.")
	}
	if p.live(s, t) {
		_ = p.save(s)
	}
	return p.gamesOf(s, t), nil
}

func (p *petKeeper) gamesOf(s *petState, t time.Time) map[string]any {
	f, _, _ := p.face(s, t)
	all, lively := s.playable(t)
	type row struct {
		petMatch
		petScore
		BestWord string `json:"bestWord,omitempty"`
	}
	var games, store []row
	for _, m := range petMatches {
		r := row{petMatch: m}
		if sc := s.Games[m.ID]; sc != nil {
			r.petScore = *sc
			if sc.Best > 0 && m.unit != nil {
				r.BestWord = m.unit(sc.Best)
			}
		}
		if m.Store {
			if r.Played > 0 { // (a game of the Store's is listed once it was played with it)
				store = append(store, r)
			}
			continue
		}
		games = append(games, r)
	}
	day := t.Format(petDay)
	out := map[string]any{"name": s.Name, "kind": s.Kind, "age": f.Age, "level": petLevel(f.Age), "can": all, "lively": lively,
		"games": games, "store": store, "where": s.place("")}
	if w, ok := petWayOf("games"); ok {
		out["leaves"] = map[string]int{"today": s.Paid[day]["games"], "most": w.Most, "each": w.Each}
	}
	_, text, options, right := riddleOf(t)
	rd := map[string]any{"text": text, "options": options, "picked": -1}
	if s.Riddle == day {
		rd["picked"], rd["right"] = s.RiddlePick, right
	}
	out["riddle"] = rd
	if s.Hide != nil {
		out["hiding"] = map[string]any{"clue": s.Hide.Clue, "looks": len(s.Hide.Looks), "most": petHideLooks, "looked": s.Hide.Looks}
	}
	return out
}

// over keeps a game that is done. say is what it says about who won; tail,
// what it adds about a best ("7 throws in a row.", "A new best: 9 throws in a
// row."), or nothing.
func (s *petState) over(m petMatch, result string, score int, t time.Time) (say, tail string, leaves int, best bool) {
	if s.Games == nil {
		s.Games = map[string]*petScore{}
	}
	sc := s.Games[m.ID]
	if sc == nil {
		sc = &petScore{}
		s.Games[m.ID] = sc
	}
	if sc.Played < 1<<20 {
		sc.Played++
	}
	sc.Last = t.UnixMilli()
	n := sc.Played + s.Said
	switch result {
	case "won":
		sc.Won++
		say = petSay(petWonSay, n, s.Name)
	case "lost":
		sc.Lost++
		say = petSay(petLostSay, n, s.Name)
	case "draw":
		sc.Drawn++
		say = petSay(petDrawSay, n, s.Name)
	default:
		say = petSay(petAloneSay, n, s.Name)
	}
	if m.unit != nil && score > 0 && (sc.Best == 0 || (!m.Low && score > sc.Best) || (m.Low && score < sc.Best)) {
		first := sc.Best == 0
		sc.Best, sc.BestAt = score, t.UnixMilli()
		best = true
		u := m.unit(score)
		if first {
			tail = " " + strings.ToUpper(u[:1]) + u[1:] + "."
		} else {
			tail = " A new best: " + u + "."
		}
	}
	s.Fun, s.Rest, s.Close = fall(s.Fun, m.Fun), fall(s.Rest, m.Rest), fall(s.Close, m.Close)
	s.Grumpy = 0
	if w, ok := petWayOf("games"); ok {
		day := t.Format(petDay)
		leaves = s.pay(day, w, s.Paid[day]["games"]/w.Each+1)
	}
	return say, tail, leaves, best
}

func (p *petKeeper) gameDo(in petGameIn) (map[string]any, error) {
	p.mu.Lock()
	defer p.mu.Unlock()
	s, t := p.load(), p.now()
	if s == nil {
		return nil, petErr(409, "There is no companion yet.")
	}
	p.live(s, t)
	m, ok := petMatchOf(in.Game)
	if !ok {
		return nil, petErr(400, "The companion doesn’t know the game “"+in.Game+"”.")
	}
	all, lively := s.playable(t)
	if all != "" {
		return nil, petErr(409, all)
	}
	out := map[string]any{}
	day := t.Format(petDay)
	switch {
	case m.ID == "riddle":
		_, _, options, right := riddleOf(t)
		if in.Pick == nil || *in.Pick < 0 || *in.Pick >= len(options) {
			return nil, petErr(400, "That is none of the three answers.")
		}
		if s.Riddle == day {
			return nil, petErr(409, "Today’s riddle is answered. Tomorrow there is another.")
		}
		s.Riddle, s.RiddlePick = day, *in.Pick
		res, say := "lost", "It was “"+strings.ToLower(options[right][:1])+options[right][1:]+"”. A good guess, says "+s.Name+"."
		if *in.Pick == right {
			res, say = "won", "Right! "+s.Name+" knew you would know."
		}
		_, _, out["leaves"], _ = s.over(m, res, 0, t)
		out["say"], out["right"], out["picked"] = say, right, *in.Pick
	case m.ID == "hide" && in.Start:
		if lively != "" {
			return nil, petErr(409, lively)
		}
		// (only where it has a clue to give, each once; which of them, nobody can tell beforehand)
		var apps []string
		for _, a := range in.Apps {
			if _, ok := petHideClues[a]; ok && !petHas(apps, a) && p.k.mayOpen(a) {
				apps = append(apps, a)
			}
		}
		if len(apps) < 3 {
			return nil, petErr(409, "There are too few apps to hide in.")
		}
		sort.Strings(apps)
		app := apps[int(uint64(p.k.now().UnixNano()/1000)%uint64(len(apps)))]
		s.Hide = &petHide{App: app, Clue: petHideClues[app], Since: t.UnixMilli()}
		out["clue"], out["looks"], out["most"] = s.Hide.Clue, 0, petHideLooks
	case m.ID == "hide":
		if s.Hide == nil {
			return nil, petErr(409, s.Name+" is not hiding.")
		}
		switch {
		case in.GiveUp:
			out["say"], out["app"], out["over"] = "Here I am! I was in "+petHideName(p.k, s.Hide.App)+".", s.Hide.App, true
			_, _, out["leaves"], _ = s.over(m, "lost", 0, t)
			s.Hide = nil
		case in.Look == s.Hide.App:
			_, tail, leaves, best := s.over(m, "won", len(s.Hide.Looks)+1, t)
			out["found"], out["over"], out["app"], out["leaves"], out["best"] = true, true, s.Hide.App, leaves, best
			out["say"] = "You found " + s.Name + "!" + tail
			s.Hide = nil
		case in.Look == "" || in.Look == "pet" || petHas(s.Hide.Looks, in.Look):
			out["found"], out["looks"], out["most"] = false, len(s.Hide.Looks), petHideLooks // (no look at all, or one it had already)
		default:
			s.Hide.Looks = append(s.Hide.Looks, in.Look)
			out["found"], out["looks"], out["most"] = false, len(s.Hide.Looks), petHideLooks
			out["say"] = s.Name + " isn’t here."
			if len(s.Hide.Looks) >= petHideLooks { // looked everywhere it may be looked: it comes out
				out["say"], out["app"], out["over"] = "Not here either. Here I am! I was in "+petHideName(p.k, s.Hide.App)+".", s.Hide.App, true
				_, _, out["leaves"], _ = s.over(m, "lost", 0, t)
				s.Hide = nil
			}
		}
	default:
		if m.Lively && lively != "" {
			return nil, petErr(409, lively)
		}
		if in.Result != "" && in.Result != "won" && in.Result != "lost" && in.Result != "draw" {
			return nil, petErr(400, "A game is won, lost or drawn.")
		}
		if in.Score < 0 || in.Score > m.Most {
			return nil, petErr(400, "That is no score of this game.")
		}
		say, tail, leaves, best := s.over(m, in.Result, in.Score, t)
		out["say"], out["leaves"], out["best"] = say+tail, leaves, best
	}
	s.Touched, s.Seen = t.UnixMilli(), t.UnixMilli()
	if err := p.save(s); err != nil {
		return nil, err
	}
	if sc := s.Games[m.ID]; sc != nil {
		out["score"] = *sc
		if sc.Best > 0 && m.unit != nil {
			out["bestWord"] = m.unit(sc.Best)
		}
	}
	p.k.Events.Publish("pet", map[string]any{"games": m.ID})
	return out, nil
}

// petHideName is the app's name as its owner knows it.
func petHideName(k *Kernel, id string) string {
	names := map[string]string{"calculator": "the Calculator", "calendar": "the Calendar", "cards": "Flashcards", "clock": "the Clock", "cook": "Cooking",
		"dict": "the Dictionary", "files": "Files", "focus": "Focus", "habits": "Habits", "highlights": "Highlights", "journal": "the Journal",
		"library": "the Library", "news": "News", "notes": "Notes", "sketch": "Sketch", "store": "the Store", "today": "Today", "todo": "To-Do",
		"wallet": "the Wallet", "weather": "Weather", "web": "the Browser", "wiki": "Wikipedia"}
	if n, ok := names[id]; ok {
		return n
	}
	return id
}

func (p *petKeeper) gameRoutes(mux *routeMux) {
	fail := func(w http.ResponseWriter, err error) {
		var pe *petError
		if errors.As(err, &pe) {
			writeErr(w, pe.code, err)
			return
		}
		writeErr(w, 500, err)
	}
	mux.HandleFunc("/api/pet/games", func(w http.ResponseWriter, r *http.Request) {
		switch r.Method {
		case http.MethodGet:
			out, err := p.gamesView()
			if err != nil {
				fail(w, err)
				return
			}
			writeJSON(w, out)
		case http.MethodPost:
			var in petGameIn
			if err := readJSON(r, &in); err != nil {
				writeErr(w, 400, err)
				return
			}
			out, err := p.gameDo(in)
			if err != nil {
				fail(w, err)
				return
			}
			writeJSON(w, out)
		default:
			writeErr(w, 405, errors.New("GET or POST"))
		}
	})
}
