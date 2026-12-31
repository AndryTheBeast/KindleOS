package main

// The Companion (item 75): a pet that lives in KindleOS. It is alive between
// two looks, and nothing runs for that: whoever asks how it is gets what the
// clock says has happened meanwhile, and "next", the moment its look changes
// by itself, so that a page asks again then and never before.
//
//	GET  /api/pet?w=&h=       how it is: {pet, picture, night, next}; pet is null while there is none.
//	                          With w and h (the panel's pixels) the picture of its room comes with it: that
//	                          is a look into its room, which also pays the leaves the last days have
//	                          brought ({found: {leaves, for}}, once).
//	GET  /api/pet/kinds?w=    the animals to choose from: [{id, name, line, picture}]
//	GET  /api/pet/larder?w=   what there is to eat: {groups: [{id, name, foods: [{id, name, taste, picture}]}]};
//	                          taste is 0 until it was found out (2 loves, 1 likes, -1 doesn't like)
//	GET  /api/pet/album?w=    its pictures: {photos: [{id, at, age, days, own, weight, height, picture}], own, most}
//	GET  /api/pet/growth      its height and weight: {marks: [{d, g, mm}], height, weight, days}
//	GET  /api/pet/things?w=   the shop and its wardrobe in one,
//	GET  /api/pet/try?thing=&w=&h=   a thing seen on it or in its room before it is taken, and
//	GET  /api/pet/leaves      where its leaves came from: see petthings.go
//	POST /api/pet/do          {what, …, w, h} → as GET. what:
//	                            choose  {kind, name}   an egg of that kind arrives
//	                            stroke                 warms the egg (it hatches at the sixth), pleases the pet
//	                            tickle, lift           the other cuddles
//	                            feed    {food}         something from the larder
//	                            bath, soap, rinse, dry a bath, step by step; rub: soap or towel, whichever is due
//	                            teeth, tidy, toilet    the rest of keeping clean
//	                            play    {game}         ball | peekaboo, and its toys: blocks | kite | teddy
//	                            buy, use {thing}, off {slot}   its things (petthings.go)
//	                            sleep, wake, lamp      to bed and up again; the lamp does what is due
//	                            check, medicine, tea   when it is not well
//	                            photo, unphoto {id}    a picture for the album, and one of the owner's out of it
//	                            name    {name}         another name
//	                            goodbye {sure: true}   it moves away, with all that is its own
//	                            goodbye {sure: true, keep: true}, callback {who}   … and can be called back for 30 days (petaway.go)
//	                          What it won't do (asleep, full, not in the mood) is no error: it says so in its line.
//	POST /api/pet/clock       {add: ms} or {at: "HH:MM"}: moves the pet's own clock; {sky, snowy} pins the weather
//	                          over its garden, {feasts: false} leaves the feast days out, {reset} lets go of all
//	                          of it. For the self-test and the simulator only: a real Kindle answers 404.
//
// Its state is one value, pet/state, so a backup takes it along and a restore
// brings it back. Everything about it stays on the Kindle.

import (
	"context"
	"encoding/json"
	"errors"
	"math"
	"net/http"
	"reflect"
	"strconv"
	"strings"
	"sync"
	"time"
	"unicode"
	"unicode/utf8"
)

const (
	petWarmth   = 6                       // strokes that hatch an egg
	petHatching = 1500 * time.Millisecond // the egg shakes for so long before it opens
	petHello    = 8 * time.Second         // glad to be out
	petGlad     = 4 * time.Second         // glad after a stroke
	petNameMost = 24                      // letters of a name
	petNightAt  = 21                      // its window shows the night from this hour…
	petDayAt    = 7                       // …to this one
)

// petState is all that is kept of a pet.
type petState struct {
	Kind    string `json:"kind"`
	Name    string `json:"name"`
	Egg     int64  `json:"egg"`               // when its egg came (unix ms, as all times here)
	Warm    int    `json:"warm,omitempty"`    // how often the egg was stroked
	Hatched int64  `json:"hatched,omitempty"` // when the egg opened
	Glad    int64  `json:"glad,omitempty"`    // glad until then
	Strokes int    `json:"strokes,omitempty"` // every stroke since it is out
	Said    int    `json:"said,omitempty"`    // which of its sentences is on: another after each stroke

	// How it is (petcare.go). The five needs are true at At, and live() brings
	// them to now.
	At       int64          `json:"at,omitempty"`
	Food     float64        `json:"food,omitempty"`
	Rest     float64        `json:"rest,omitempty"`
	Clean    float64        `json:"clean,omitempty"`
	Fun      float64        `json:"fun,omitempty"`
	Close    float64        `json:"close,omitempty"`
	Bed      int64          `json:"bed,omitempty"`     // asleep since then
	Tucked   bool           `json:"tucked,omitempty"`  // put to bed: the lamp is off and the blanket over it
	Nap      bool           `json:"nap,omitempty"`     // a sleep in the day: it wakes when it is rested
	Grumpy   int64          `json:"grumpy,omitempty"`  // grumpy until then
	Touched  int64          `json:"touched,omitempty"` // when something was last done with it
	Seen     int64          `json:"seen,omitempty"`    // the last look into its room
	Missed   int            `json:"missed,omitempty"`  // days its owner was away, until it has said hello again
	Back     int64          `json:"back,omitempty"`    // glad to see them until then
	Due      int64          `json:"due,omitempty"`     // when it has to go
	Trained  int            `json:"trained,omitempty"` // times it went in time
	Mess     []string       `json:"mess,omitempty"`    // what lies about: drop | crumbs
	Meals    int            `json:"meals,omitempty"`   // since its teeth were brushed
	Teeth    int64          `json:"teeth,omitempty"`   // when they were
	Sweets   []int64        `json:"sweets,omitempty"`  // the last treats
	Tastes   map[string]int `json:"tastes,omitempty"`  // what was found out about its taste
	Sick     string         `json:"sick,omitempty"`    // tummy | cold
	SickAt   int64          `json:"sickAt,omitempty"`
	Well     int64          `json:"well,omitempty"`  // well again by itself then; sooner with care
	Found    bool           `json:"found,omitempty"` // the thermometer has said what it is
	Cure     int            `json:"cure,omitempty"`  // 1 medicine, 2 tea
	Bath     int            `json:"bath,omitempty"`  // 1 in the water, 2 rinsed, 3 in its towel
	Foam     int            `json:"foam,omitempty"`  // 0 to 3
	BathAt   int64          `json:"bathAt,omitempty"`
	Did      string         `json:"did,omitempty"` // what it is doing for a moment: eat:<food> | play:<game> | held | …
	DidUntil int64          `json:"didUntil,omitempty"`
	Say      string         `json:"say,omitempty"` // what is said about that
	SayUntil int64          `json:"sayUntil,omitempty"`
	Fat      float64        `json:"fat,omitempty"`   // how much heavier than its size asks for (-0.15 to 0.35)
	Care     map[string]int `json:"care,omitempty"`  // fed, washed, played, cuddled, read (to): what it grows up from
	Shape    string         `json:"shape,omitempty"` // what it has become (petShapes)
	Aged     string         `json:"aged,omitempty"`  // the age it was last seen at
	Album    []petPhoto     `json:"album,omitempty"`
	Photos   int            `json:"photos,omitempty"` // pictures ever taken: the next one's number
	Marks    []petMark      `json:"marks,omitempty"`
	Bday     int            `json:"bday,omitempty"`

	// Its things (petthings.go).
	Leaves int                       `json:"leaves,omitempty"` // what it has to spend
	Earned int                       `json:"earned,omitempty"` // every leaf it ever got
	Paid   map[string]map[string]int `json:"paid,omitempty"`   // day → way → leaves given for it
	Own    []string                  `json:"own,omitempty"`    // the things it has, in the order they came
	On     map[string]string         `json:"on,omitempty"`     // slot → what it wears there, or what stands there
	Toys   map[string]int            `json:"toys,omitempty"`   // game → how often it was played: its favourite is found out by playing
	Where  string                    `json:"where,omitempty"`  // where its owner sent it (petplaces.go): "" is its own room

	// What it has found, and its feast days (petcollect.go).
	Been      []string `json:"been,omitempty"`      // the places of its home it has been seen in
	Skies     []string `json:"skies,omitempty"`     // the skies it has seen over its garden
	Seasons   []string `json:"seasons,omitempty"`   // the seasons it has lived through
	Feasts    []string `json:"feasts,omitempty"`    // the feast days kept with it
	Yours     string   `json:"yours,omitempty"`     // its owner's birthday, "MM-DD", if they told it
	YoursPaid string   `json:"yoursPaid,omitempty"` // the day that birthday last brought leaves

	// Reading together (petread.go).
	Read *petReading `json:"read,omitempty"`

	// Games with turns (petgames.go): the scores, the day its riddle was
	// answered and with which answer, and where it hides.
	Games      map[string]*petScore `json:"scores,omitempty"`
	Riddle     string               `json:"riddle,omitempty"`
	RiddlePick int                  `json:"riddlePick,omitempty"`
	Hide       *petHide             `json:"hide,omitempty"`

	// Friends (petfriends.go): where it is visiting, who is visiting it, the
	// day it last went out, a postcard that is to be put with the others, and
	// how many postcards there are.
	Visit    *petVisit `json:"visit,omitempty"`
	Guest    *petGuest `json:"guest,omitempty"`
	VisitDay string    `json:"visitDay,omitempty"`
	CardDue  *petCard  `json:"cardDue,omitempty"`
	Cards    int       `json:"cards,omitempty"`

	// Its diary and what it knows about its owner (petdiary.go, petknows.go):
	// the note of the day that is going on, what was struck out, and when in
	// the day its owner looks in and reads (four parts of the day each).
	Today   *petDayNote `json:"today,omitempty"`
	DiaryN  int         `json:"diaryN,omitempty"`  // the pages its diary has (kv pet/diary), so that a look needn't read them
	TornDay string      `json:"tornDay,omitempty"` // today's page was torn out: nothing more is noted of this day
	Struck  []string    `json:"struck,omitempty"`
	LooksAt []int       `json:"looksAt,omitempty"`
	ReadsAt []int       `json:"readsAt,omitempty"`

	// Talking (pettalk.go): the day of the last talk and what was said to it
	// that day, everything ever said to it, and the last day that was a hard one.
	TalkDay string `json:"talkDay,omitempty"`
	TalkN   int    `json:"talkN,omitempty"`
	Talks   int    `json:"talks,omitempty"`
	HardDay string `json:"hardDay,omitempty"`

	found *petFound // what the look that is being answered has brought (never kept)
	home  int       // called back just now, after so many days and one (never kept): the diary says so
}

// petFace is what a page is told about the pet.
type petFace struct {
	Kind     string `json:"kind"`
	KindName string `json:"kindName"`
	Name     string `json:"name"`
	Age      string `json:"age"`  // egg | baby | child | young | grown | wise
	Mood     string `json:"mood"` // calm | glad | asleep | wants
	Days     int    `json:"days"` // whole days since it hatched
	Egg      int64  `json:"egg"`
	Hatched  int64  `json:"hatched"`
	Warm     int    `json:"warm"`
	Warmth   int    `json:"warmth"` // strokes an egg needs
	Crack    int    `json:"crack"`
	Line     string `json:"line"`             // the sentence under its room
	Hiding   bool   `json:"hiding,omitempty"` // it hides in one of the apps (petgames.go): its room is empty
	// friends (petfriends.go): it is at another Kindle for an hour, and its room is empty; who is its guest; its postcards
	Visiting *petOut `json:"visiting,omitempty"`
	Guest    *petOut `json:"guest,omitempty"`
	Cards    int     `json:"cards,omitempty"`

	Needs     []petNeed `json:"needs,omitempty"`
	Wish      string    `json:"wish,omitempty"` // what it wants most: food | sleep | wash | play | cuddle
	Asleep    bool      `json:"asleep,omitempty"`
	Tucked    bool      `json:"tucked,omitempty"`
	Sick      string    `json:"sick,omitempty"`   // tummy | cold | unknown (not looked at yet)
	Better    bool      `json:"better,omitempty"` // something was given for it
	Bath      int       `json:"bath,omitempty"`
	Foam      int       `json:"foam,omitempty"`
	Mess      int       `json:"mess,omitempty"`
	Urgent    bool      `json:"urgent,omitempty"` // it has to go
	Doing     string    `json:"doing,omitempty"`  // eat | play | held | …
	Weight    string    `json:"weight,omitempty"`
	Height    string    `json:"height,omitempty"`
	Shape     string    `json:"shape,omitempty"`
	ShapeName string    `json:"shapeName,omitempty"`
	ShapeWhy  string    `json:"shapeWhy,omitempty"`
	Birthday  int       `json:"birthday,omitempty"` // today it is so many years old
	Feast     string    `json:"feast,omitempty"`    // today is a feast day: yours | its | days | newyear (petcollect.go)
	Yours     string    `json:"yours,omitempty"`    // its owner's birthday as it keeps it, "MM-DD"
	Pictures  int       `json:"pictures"`           // the pictures in its album
	ReadPages int       `json:"readPages"`          // pages read together
	Finds     int       `json:"finds"`              // how much its book holds,
	FindsOf   int       `json:"findsOf"`            // and how much there is to find
	Diary     int       `json:"diary,omitempty"`    // the days its diary has, today's among them
	Trained   bool      `json:"trained,omitempty"`  // it goes by itself
	Where     string    `json:"where"`              // room | kitchen | bath | garden | library: where it is now
	WhereName string    `json:"whereName"`          // "The garden"

	Leaves int               `json:"leaves"`          // what it has to spend
	On     map[string]string `json:"on,omitempty"`    // slot → the thing that is worn, or stands, there
	Games  []petGame         `json:"games,omitempty"` // what it can play: ball and peekaboo, and its toys
}

// petSpot is a place in the room's picture that can be touched, in the
// picture's own pixels.
type petSpot struct {
	ID    string `json:"id"`
	Label string `json:"label"`
	Do    string `json:"do"` // what a tap there does (a what of /api/pet/do)
	X     int    `json:"x"`
	Y     int    `json:"y"`
	W     int    `json:"w"`
	H     int    `json:"h"`
}

type petView struct {
	Pet     *petFace  `json:"pet"`
	Picture string    `json:"picture,omitempty"`
	Night   bool      `json:"night"`
	Spots   []petSpot `json:"spots,omitempty"`
	Next    int64     `json:"next"`            // ms until its look changes by itself
	Now     int64     `json:"now"`             // the pet's clock
	Found   *petFound `json:"found,omitempty"` // the leaves this look has brought
	Away    int       `json:"away,omitempty"`  // with nobody here: how many can be called back (petaway.go)
}

type petKeeper struct {
	k      *Kernel
	mu     sync.Mutex
	skew   time.Duration                             // the self-test's: years pass in a moment
	did    func(time.Time) map[string]map[string]int // the tests': what the owner did, in place of Kernel.petDid
	pinned *petSky                                   // the tests': the weather over its garden
	plain  bool                                      // the tests': no day is a feast day, so a test of something else is the same on every day of the year
	noTips bool                                      // the tests': it has no suggestion to make (petsuggest.go)
	// the charger and the battery as it feels them (petaround.go)
	powerPin *petPower // the tests'
	powerMu  sync.Mutex
	power    petPower
	powerAt  time.Time
	books    []petBook                          // the owner's books, as its library last read them (shelf)
	rep      func() (ReadingReport, readingLog) // a test's own account of the owner's reading (petread.go)
	booksAt  time.Time
	was      *petWas         // the state as load last saw it: what save compares with, for the diary
	strk     map[string]bool // what its owner struck out of what it knows, as load last saw it
	// the talk (pettalk.go): its opening line until something is said back, the
	// model at work on a sentence, and a child's talk, which is kept nowhere else
	talkOpen  *petLine
	thinkStop context.CancelFunc
	ends      func(ctx context.Context, system, user, begin string, max int) (string, error) // (the tests' stand-in for the model)
	kidsTalk  *petTalkDay
	kidsAt    time.Time
	// when it looked for news last (petlife.go); what it found is kept, this is not
	looked    time.Time
	lookedDay string
}

func newPet(k *Kernel) *petKeeper { return &petKeeper{k: k} }

// now is the pet's clock: the Kindle's, in the owner's time zone.
func (p *petKeeper) now() time.Time { return p.k.now().Add(p.skew) }

func (p *petKeeper) load() *petState {
	var s petState
	p.was, p.strk = nil, nil
	raw, err := p.k.KV.Get("pet", "state")
	if err != nil || petRead(raw, &s) != nil || s.Kind == "" {
		return nil
	}
	kind, ok := petKindOf(s.Kind)
	if !ok {
		return nil
	}
	// What a restored backup or another hand wrote is taken as far as it makes
	// sense: a name of one line and no more than its letters, counts that are
	// counts, an egg that came before it opened.
	if r := []rune(strings.Join(strings.FieldsFunc(s.Name, func(r rune) bool { return unicode.IsSpace(r) || unicode.IsControl(r) }), " ")); len(r) > petNameMost {
		s.Name = strings.TrimSpace(string(r[:petNameMost]))
	} else {
		s.Name = string(r)
	}
	if s.Name == "" {
		s.Name = strings.ToUpper(kind.Name[:1]) + kind.Name[1:]
	}
	if s.Warm < 0 {
		s.Warm = 0
	}
	if s.Hatched != 0 && s.Warm < petWarmth || s.Warm > petWarmth {
		s.Warm = petWarmth
	}
	if s.Hatched < 0 {
		s.Hatched = 0
	}
	if s.Hatched == 0 && s.Warm >= petWarmth { // warm enough, and never opened: it opens at the next stroke
		s.Warm = petWarmth - 1
	}
	if s.Egg <= 0 || s.Hatched != 0 && s.Egg > s.Hatched {
		s.Egg = s.Hatched
	}
	if s.Strokes < 0 {
		s.Strokes = 0
	}
	if s.At != 0 { // needs within what a need can be
		s.Food, s.Rest, s.Clean, s.Fun, s.Close = fall(s.Food, 0), fall(s.Rest, 0), fall(s.Clean, 0), fall(s.Fun, 0), fall(s.Close, 0)
	}
	if s.Fat < -0.15 || s.Fat > 0.35 || s.Fat != s.Fat {
		s.Fat = 0
	}
	if s.Foam < 0 || s.Foam > 3 {
		s.Foam = 0
	}
	if s.Bath < 0 || s.Bath > 3 {
		s.Bath = 0
	}
	if _, ok := petShapes[s.Shape]; !ok {
		s.Shape = ""
	}
	if s.Sick != "" && s.Sick != "tummy" && s.Sick != "cold" {
		s.Sick = ""
	}
	if s.Trained < 0 {
		s.Trained = 0
	}
	if s.Hatched == 0 { // an egg has none of this yet
		s.At, s.Bed, s.Bath, s.Sick, s.Mess, s.Due = 0, 0, 0, "", nil, 0
	}
	s.tidy()
	p.was = petWasOf(&s)
	if len(s.Struck) > 0 {
		p.strk = map[string]bool{}
		for _, k := range s.Struck {
			p.strk[k] = true
		}
	}
	return &s
}

// petRead reads a kept state as far as it can be read: value by value. One of
// the wrong kind (text where a number belongs) is left out, in a list or a
// table that one entry, and the rest is the pet. A state that reads as it
// stands, as every one kosd wrote does, is read in one go.
func petRead(raw []byte, s *petState) error {
	*s = petState{}
	if json.Unmarshal(raw, s) == nil {
		return nil
	}
	*s = petState{}
	var fields map[string]json.RawMessage
	if err := json.Unmarshal(raw, &fields); err != nil {
		return err
	}
	v := reflect.ValueOf(s).Elem()
	for i := 0; i < v.NumField(); i++ {
		name, _, _ := strings.Cut(v.Type().Field(i).Tag.Get("json"), ",")
		r, ok := fields[name]
		if !ok || name == "" {
			continue
		}
		f := v.Field(i)
		whole := reflect.New(f.Type())
		if json.Unmarshal(r, whole.Interface()) == nil {
			f.Set(whole.Elem())
			continue
		}
		switch f.Kind() {
		case reflect.Slice:
			var items []json.RawMessage
			if json.Unmarshal(r, &items) != nil {
				continue
			}
			out := reflect.MakeSlice(f.Type(), 0, len(items))
			for _, it := range items {
				if e := reflect.New(f.Type().Elem()); json.Unmarshal(it, e.Interface()) == nil {
					out = reflect.Append(out, e.Elem())
				}
			}
			f.Set(out)
		case reflect.Map:
			var items map[string]json.RawMessage
			if json.Unmarshal(r, &items) != nil {
				continue
			}
			out := reflect.MakeMap(f.Type())
			for key, it := range items {
				if e := reflect.New(f.Type().Elem()); json.Unmarshal(it, e.Interface()) == nil {
					out.SetMapIndex(reflect.ValueOf(key), e.Elem())
				}
			}
			f.Set(out)
		}
	}
	return nil
}

// tidy leaves in its lists and tables only what they can hold: on the floor
// what can lie there, in its album pictures of an age it can have been (each
// with a number of its own), on its chart one mark a day in their order, of
// its tastes those of things in the larder, each as this pet takes it.
func (s *petState) tidy() {
	keep := s.Mess[:0:0]
	for _, m := range s.Mess {
		if m == "drop" || m == "crumbs" {
			keep = append(keep, m)
		}
	}
	if len(keep) > petMessMost {
		keep = keep[:petMessMost]
	}
	s.Mess = keep
	// (the list says which foods were tried; what it makes of each is its own
	// and is not taken from the list: the larder never says "No thanks" under
	// something it then eats)
	for id := range s.Tastes {
		if _, ok := petFoodOf(id); !ok {
			delete(s.Tastes, id)
			continue
		}
		s.Tastes[id] = petTaste(s, id)
	}
	for what, n := range s.Care {
		if n < 0 || what != "fed" && what != "washed" && what != "played" && what != "cuddled" && what != "read" {
			delete(s.Care, what)
		}
	}
	if len(s.Sweets) > 8 {
		s.Sweets = s.Sweets[len(s.Sweets)-8:]
	}
	age := func(a string) int {
		for i, v := range petAges[1:] {
			if v == a {
				return i + 1
			}
		}
		return 0
	}
	if s.Photos < 0 {
		s.Photos = 0
	}
	album, seen, own, oldest := s.Album[:0:0], map[int]bool{}, 0, 0
	for _, ph := range s.Album {
		if age(ph.Age) == 0 || ph.Grams <= 0 || ph.MM <= 0 || ph.Days < 0 || ph.Own && own >= petOwnPhotos {
			continue
		}
		if ph.ID <= 0 || seen[ph.ID] { // a number of its own: the next one free
			for s.Photos++; seen[s.Photos]; s.Photos++ {
			}
			ph.ID = s.Photos
		}
		if ph.Mood != "glad" && ph.Mood != "asleep" {
			ph.Mood = "calm"
		}
		if _, ok := petShapes[ph.Shape]; !ok {
			ph.Shape = ""
		}
		if ph.Own {
			own++
		} else if age(ph.Age) > oldest {
			oldest = age(ph.Age)
		}
		seen[ph.ID] = true
		if ph.ID > s.Photos {
			s.Photos = ph.ID
		}
		album = append(album, ph)
	}
	s.Album = album
	if age(s.Aged) == 0 && s.Aged != "" || age(s.Aged) < oldest { // the age it was last seen at: no younger than its pictures say
		s.Aged = ""
		if oldest > 0 {
			s.Aged = petAges[oldest]
		}
	}
	marks := s.Marks[:0:0]
	for _, m := range s.Marks {
		if m.Day < 0 || m.Grams <= 0 || m.MM <= 0 || len(marks) > 0 && m.Day <= marks[len(marks)-1].Day {
			continue
		}
		marks = append(marks, m)
	}
	for len(marks) > petMarksMost { // (as mark does: the first one stays)
		marks = append(marks[:1], marks[2:]...)
	}
	s.Marks = marks
	if what, _, _ := strings.Cut(s.Did, ":"); !petDoings[what] {
		s.Did, s.DidUntil = "", 0
	}
	if utf8.RuneCountInString(s.Say) > 120 {
		s.Say, s.SayUntil = "", 0
	}
	s.tidyThings()
	if s.Read != nil {
		s.Read.tidy(time.Time{})
	}
	if _, err := time.Parse(petDay, s.TornDay); err != nil {
		s.TornDay = ""
	}
	if s.DiaryN < 0 || s.DiaryN > petDiaryMost {
		s.DiaryN = 0
	}
	if s.Today != nil {
		if _, err := time.Parse(petDay, s.Today.Day); err != nil {
			s.Today = nil
		} else if len(s.Today.Got) > petDiaryGot {
			s.Today.Got = s.Today.Got[:petDiaryGot]
		}
	}
	struck := s.Struck[:0:0]
	for _, k := range petKnowKinds {
		if petHas(s.Struck, k.ID) {
			struck = append(struck, k.ID)
		}
	}
	s.Struck = struck
	for _, l := range []*[]int{&s.LooksAt, &s.ReadsAt} {
		if len(*l) > 4 {
			*l = (*l)[:4]
		}
		for i, v := range *l {
			if v < 0 {
				(*l)[i] = 0
			}
		}
	}
}

// petDoings is what a pet can be seen doing for a moment.
var petDoings = map[string]bool{"eat": true, "play": true, "held": true, "toilet": true, "brush": true, "tickle": true, "tea": true, "medicine": true, "thermometer": true}

// save keeps the state, and before that reads into the day's note what this
// save changes (petdiary.go) and when in the day it was (petknows.go).
func (p *petKeeper) save(s *petState) error {
	t := p.now()
	p.diaryNote(s, p.was, t)
	p.noticed(s, p.was, t)
	p.cardKeep(s) // (a postcard that came with it: with the others, petfriends.go)
	b, _ := json.Marshal(s)
	if err := p.k.KV.Put("pet", "state", b); err != nil {
		return err
	}
	p.was = petWasOf(s)
	p.strk = nil
	if len(s.Struck) > 0 {
		p.strk = map[string]bool{}
		for _, k := range s.Struck {
			p.strk[k] = true
		}
	}
	return nil
}

// petName is a name as it is kept: one line, no more than petNameMost letters.
func petName(s string) (string, error) {
	s = strings.Join(strings.FieldsFunc(s, func(r rune) bool { return unicode.IsSpace(r) || unicode.IsControl(r) }), " ")
	switch n := utf8.RuneCountInString(s); {
	case n == 0:
		return "", errors.New("Give it a name first.")
	case n > petNameMost:
		return "", errors.New("A name has " + strconv.Itoa(petNameMost) + " letters at most.")
	}
	return s, nil
}

// petAge is how old a pet of so many days is called.
func petAge(days int) string {
	switch {
	case days < 3:
		return "baby"
	case days < 10:
		return "child"
	case days < 30:
		return "young"
	case days < 120:
		return "grown"
	}
	return "wise"
}

func petNight(t time.Time) bool { return t.Hour() >= petNightAt || t.Hour() < petDayAt }

// untilSky is how long the window keeps the sky it shows.
func petUntilSky(t time.Time) time.Duration {
	at := petNightAt
	if petNight(t) {
		at = petDayAt
	}
	next := time.Date(t.Year(), t.Month(), t.Day(), at, 0, 0, 0, t.Location())
	if !next.After(t) {
		next = next.AddDate(0, 0, 1)
	}
	return next.Sub(t)
}

var (
	petCalm = []string{"%s looks at you.", "%s is here, and listens.", "%s hums a little.", "%s waits to see what you do next."}
	petLate = []string{"It is night, and %s is still up with you.", "%s blinks at the dark window.", "%s yawns. Bedtime?"}
	// (the window is its own room's: nothing is said of it in a kitchen, a bathroom, a garden or a library)
	petLateAway = []string{"It is night, and %s is still up with you.", "%s yawns. Bedtime?"}
	petNice     = []string{"%s likes that.", "%s leans into your hand.", "That was nice: %s is glad."}
	petWish     = map[string][]string{
		"food":   {"%s is hungry.", "%s’s tummy rumbles."},
		"sleep":  {"%s can hardly keep its eyes open.", "%s is very tired."},
		"wash":   {"%s would like a wash.", "%s feels dusty."},
		"play":   {"%s is bored. A game?", "%s would like to play."},
		"cuddle": {"%s wants to be near you.", "%s would like a cuddle."},
	}
)

func petSay(list []string, n int, name string) string {
	return strings.Replace(list[((n%len(list))+len(list))%len(list)], "%s", name, 1)
}

// hatching: its egg has opened and it is on its way out. (A clock set back to
// before that leaves it out of its egg: it is new then, not unborn.)
func (s *petState) hatching(t time.Time) bool {
	born := time.UnixMilli(s.Hatched)
	return s.Hatched != 0 && !t.Before(born) && t.Before(born.Add(petHatching))
}

// face is the pet as the clock makes it at t.
func (p *petKeeper) face(s *petState, t time.Time) (*petFace, petScene, time.Duration) {
	kind, _ := petKindOf(s.Kind)
	f := &petFace{Kind: s.Kind, KindName: kind.Name, Name: s.Name, Egg: s.Egg, Hatched: s.Hatched, Warm: s.Warm, Warmth: petWarmth, Mood: "calm"}
	f.Where, f.WhereName = petWheres[0].ID, petWheres[0].Name // an egg lies in its own room
	sc := petScene{Night: petNight(t)}
	ms := t.UnixMilli()
	next := petUntilSky(t)
	sooner := func(d time.Duration) {
		if d > 0 && d < next {
			next = d
		}
	}
	out := time.UnixMilli(s.Hatched).Add(petHatching)
	if s.Hatched == 0 || s.hatching(t) { // still in its egg
		f.Age, f.Crack = "egg", s.Warm/2
		switch {
		case s.Hatched != 0:
			f.Crack, f.Line = 3, "Here it comes!"
			sooner(out.Sub(t))
		case s.Warm == 0:
			f.Line = "An egg. Keep it warm: stroke it."
		case s.Warm < 2:
			f.Line = "It is getting warm."
		case s.Warm < 4:
			f.Line = "A crack! Go on."
		default:
			f.Line = "Something moves in there."
		}
		return f, sc, next
	}
	born := time.UnixMilli(s.Hatched)
	f.Days = int(t.Sub(born) / (24 * time.Hour))
	if f.Days < 0 { // the clock was set back: it is not younger than new
		f.Days = 0
	}
	f.Age = petAge(f.Days)
	until := func(at int64) { sooner(time.UnixMilli(at).Sub(t)) }
	// the day it changes its age is a change of its look too, and so is midnight (its birthday)
	sooner(born.Add(time.Duration(f.Days+1) * 24 * time.Hour).Sub(t))
	sooner(time.Date(t.Year(), t.Month(), t.Day()+1, 0, 0, 0, 0, t.Location()).Sub(t))

	// how it is
	f.Needs, f.Wish = s.needs(), s.wish()
	mm, g := s.size(t)
	f.Height, f.Weight = petCm(mm), petGrams(g)
	if sh, ok := petShapes[s.Shape]; ok && f.Age != "baby" && f.Age != "child" {
		f.Shape, f.ShapeName, f.ShapeWhy = s.Shape, sh[0], sh[1]
	}
	f.Asleep, f.Tucked, f.Bath, f.Foam, f.Mess, f.Trained = s.Bed != 0, s.Bed != 0 && s.Tucked, s.Bath, s.Foam, len(s.Mess), s.Trained >= petTrained
	if s.Sick != "" {
		f.Sick, f.Better = s.Sick, s.Cure != 0
		if !s.Found && s.Cure == 0 {
			f.Sick = "unknown"
		}
		until(s.Well)
	}
	sc.Mess, sc.LampOff = s.Mess, f.Tucked
	sc.Dusty = s.Clean < petWantsAt && s.Bath == 0
	from, to := p.bedtime(t)
	bedtime := inSpan(minuteOf(t), from, to)
	sooner(s.untilStep())
	if s.Bed != 0 {
		sooner(s.wakesAt(t, from, to).Sub(t))
	} else {
		at, _ := s.dozesAt(t, from, to)
		sooner(at.Sub(t))
		sooner(nextAt(t.Add(time.Second), from).Sub(t)) // its bedtime: it yawns
	}
	if s.Due != 0 {
		switch {
		case ms < s.Due:
			until(s.Due)
		case s.Bed == 0 && s.Trained < petTrained:
			f.Urgent = true
			until(time.UnixMilli(s.Due).Add(petHold).UnixMilli())
		}
	}
	if s.Bath != 0 {
		until(time.UnixMilli(s.BathAt).Add(petBathMost).UnixMilli())
	}
	feasts := p.feastsOf(s, t) // (petcollect.go)
	if len(feasts) > 0 {
		f.Feast = feasts[0]
	}
	if petHas(feasts, "its") {
		f.Birthday = t.Year() - born.Year()
	}
	doing, arg := "", ""
	if s.Did != "" && ms < s.DidUntil && s.DidUntil-ms <= int64(petDoing/time.Millisecond) {
		doing, arg, _ = strings.Cut(s.Did, ":")
		until(s.DidUntil)
	}
	f.Doing = doing
	hello := out.Add(petHello)
	name := s.Name
	// where it is: what is to be seen there, and what it says there in a quiet moment
	f.Where = s.place(doing)
	if pl, ok := petWhereOf(f.Where); ok {
		f.WhereName = pl.Name
	}
	switch f.Where {
	case "room":
	default:
		sc.Place = f.Where
		p.furnish(&sc, t)
	}
	there := p.lineIn(s.Said, sc, name)
	switch {
	case s.Bath != 0:
		f.Mood, sc.Tub, sc.Foam = "bath", s.Bath, s.Foam
		switch {
		case s.Bath == 3:
			f.Line = "A little more rubbing."
		case s.Bath == 2:
			f.Line = "Rinsed. Now the towel."
		case s.Foam == 0:
			f.Line = "Into the tub! Now the soap."
		case s.Foam == 1:
			f.Line = "More foam!"
		case s.Foam == 2:
			f.Line = "Almost a cloud."
		default:
			f.Line = "All foam. Now rinse it off."
		}
	case doing == "eat":
		f.Mood, sc.Prop = "eating", arg
	case doing == "play":
		f.Mood, sc.Prop = "playing", arg
	case doing == "held":
		f.Mood, sc.Held = "held", true
	case doing == "toilet" || doing == "brush" || doing == "tickle":
		f.Mood = "glad"
		if doing == "toilet" {
			sc.Prop = "potty"
		} else if doing == "brush" {
			sc.Prop = "brush"
		}
	case doing == "tea" || doing == "medicine" || doing == "thermometer":
		sc.Prop = doing
		if s.Sick != "" {
			f.Mood = "sick"
		}
	case !t.Before(out) && t.Before(hello) && s.Strokes == 0 && s.Touched <= s.Hatched:
		f.Mood, f.Line = "glad", "Hello, "+name+"!"
		sooner(hello.Sub(t))
	case ms < s.Glad && s.Glad-ms <= int64(petGlad/time.Millisecond): // (not for years, should the clock fall back)
		f.Mood, f.Line = "glad", petSay(petNice, s.Said, name)
		until(s.Glad)
	case s.Bed != 0:
		f.Mood, sc.Blanket = "asleep", s.Tucked
		switch {
		case s.Tucked:
			f.Line = name + " is asleep. Sleep well."
		case s.Nap:
			f.Line = name + " is having a nap."
		default:
			f.Line = name + " fell asleep on the rug."
		}
	case s.Missed > 0 && ms < s.Back:
		f.Mood = "glad"
		if s.Missed >= 7 {
			f.Line = name + " is so glad that you are here."
		} else {
			f.Line = "You are back! " + name + " is glad to see you."
		}
		until(s.Back)
	case s.Sick != "":
		f.Mood = "sick"
		switch {
		case s.Cure != 0:
			f.Line = name + " is getting better."
		case !s.Found:
			f.Line = name + " doesn’t feel well."
		case s.Sick == "cold":
			f.Line = name + " has a cold."
		default:
			f.Line = name + " has a tummy ache."
		}
	case f.Urgent:
		f.Mood, f.Line = "needs", name+" has to go!"
	case ms < s.Grumpy && s.Grumpy-ms <= int64(petGrump/time.Millisecond):
		f.Mood, f.Line = "grumpy", name+" was woken too early, and is grumpy."
		until(s.Grumpy)
	case f.Wish == "sleep":
		f.Mood, f.Line = "sleepy", petSay(petWish["sleep"], s.Said, name)
	case f.Wish != "":
		f.Mood, f.Line = "wants", petSay(petWish[f.Wish], s.Said, name)
		if g := s.ownGame(); f.Wish == "play" && g != "" && s.Said%2 == 0 { // (fond of what you two play most)
			f.Line = name + " would like to play " + g + " with you."
		}
	case bedtime && there != "":
		f.Mood, f.Line = "sleepy", petSay(petLateAway, s.Said/2, name)
		if s.Said%2 == 1 { // it still looks about, where it is
			f.Line = p.lineIn(s.Said/2, sc, name)
		}
	case bedtime:
		f.Mood, f.Line = "sleepy", petSay(petLate, s.Said, name)
	case petNight(t) && there == "":
		f.Line = petSay(petLate, s.Said, name)
	case s.found != nil: // this look has brought leaves: said once, in a quiet moment
		f.Line = s.found.line()
	case f.Feast != "": // a feast day: it says so whenever it wants nothing (what it needs comes first, also today)
		f.Mood, f.Line = "glad", p.feastLine(s, feasts, t)
	case len(s.Mess) > 0 && s.Said%2 == 0:
		f.Line = "Something lies on the floor."
	case s.Said%2 == 0 && p.newsFor(s, t) != "": // something is new today (petlife.go): said every other time
		f.Line = p.newsFor(s, t)
	case s.Said%3 == 1 && p.powerLine(s.Said/3, name) != "": // the charger is in, or the battery is low: said now and then
		f.Line = p.powerLine(s.Said/3, name)
	case there != "":
		f.Line = there
	default:
		f.Line = petSay(petCalm, s.Said, name)
	}
	if f.Wish != "" && f.Mood != "wants" && f.Mood != "sleepy" {
		f.Wish = "" // something else shows
	}
	if (petHas(feasts, "its") || petHas(feasts, "yours")) && sc.Prop == "" && s.Bath == 0 && s.Bed == 0 {
		sc.Prop = "birthday" // a cake on both birthdays
	}
	if s.Say != "" && ms < s.SayUntil && s.SayUntil-ms <= int64(petSaying/time.Millisecond) {
		f.Line = s.Say
		until(s.SayUntil)
	}
	// its things: what it wears, what stands in its room, what it can play
	f.Leaves, f.Games = s.Leaves, s.games()
	f.Yours, f.Pictures = s.Yours, len(s.Album)
	_, f.Finds, f.FindsOf = s.collected(t)
	if f.Diary = s.DiaryN; s.Today != nil && s.Today.Day == t.Format(petDay) {
		f.Diary++
	}
	if s.Read != nil {
		f.ReadPages = s.Read.Pages
	}
	if len(s.On) > 0 {
		f.On = map[string]string{}
		for slot, id := range s.On {
			f.On[slot] = id
		}
	}
	sc.Wall, sc.Rug, sc.Shelf, sc.Window = s.On["wall"], s.On["rug"], s.On["shelf"], s.On["window"]
	// hide and seek: it is in one of the apps, and its room stands empty (petgames.go)
	if s.Hide != nil && f.Age != "egg" {
		f.Hiding, sc.Away = true, true
		f.Mood, f.Wish, f.Doing = "calm", "", ""
		sc.Prop, sc.Held, sc.Place = "", false, ""
		f.Where, f.WhereName = petWheres[0].ID, petWheres[0].Name
		// (its clue alone, as it calls it from where it is: with its name and "is hiding in one
		// of your apps" before it the line stood on three at a large text, one more than the
		// room has for it. That it hides is said by its empty room and the page's title)
		f.Line = "“" + s.Hide.Clue + "”"
		sooner(time.UnixMilli(s.Hide.Since).Add(petHideFor).Sub(t))
	}
	// friends (petfriends.go): at another Kindle its room stands empty; a guest is said in its line
	f.Cards = s.Cards
	hour := func(ms int64) string {
		c := time.UnixMilli(ms).In(t.Location())
		return p.clockWord(c.Hour()*60 + c.Minute())
	}
	if v := s.Visit; v != nil && f.Age != "egg" {
		f.Visiting, sc.Away = &petOut{Name: v.Host, At: v.At, Back: hour(v.Until), Until: v.Until}, true
		f.Mood, f.Wish, f.Doing = "calm", "", ""
		sc.Prop, sc.Held, sc.Place = "", false, ""
		f.Where, f.WhereName = petWheres[0].ID, petWheres[0].Name
		f.Line = "At " + v.Host + "’s until " + f.Visiting.Back + "."
		sooner(time.UnixMilli(v.Until).Sub(t))
	}
	if g := s.Guest; g != nil && f.Age != "egg" {
		f.Guest = &petOut{Name: g.Name, At: g.From, Back: hour(g.Until), Until: g.Until}
		if s.Say == "" || s.SayUntil <= t.UnixMilli() {
			if !f.Asleep && f.Mood != "sick" && f.Mood != "needs" && f.Doing == "" {
				f.Line = g.Name + " is here until " + f.Guest.Back + "."
			}
		}
		sooner(time.UnixMilli(g.Until).Sub(t))
	}
	return f, sc, next
}

func (p *petKeeper) view(w, h int) petView {
	p.mu.Lock()
	defer p.mu.Unlock()
	s, t := p.load(), p.now()
	if s != nil {
		keep := p.live(s, t)
		if w > 0 && h > 0 { // a look into its room
			if s.heard(t) { // news that waited for it (petfriends.go)
				keep = true
			}
			if p.visit(s, t) {
				keep = true
			}
			if p.earn(s, t) {
				keep = true
			}
			if p.readingNews(s, t) {
				keep = true
			}
			if _, sc, _ := p.face(s, t); p.notes(s, sc, t) { // what this look shows for the first time, for its book
				keep = true
			}
		}
		if keep {
			p.save(s)
		}
	}
	return p.viewOf(s, t, w, h)
}

// visit notes a look into its room: who was away for a day or more is greeted
// when it is up, and the day's height and weight go on its chart. It says
// whether something was noted. (Not at every look: once an hour is enough to
// know how long its owner was away.)
func (p *petKeeper) visit(s *petState, t time.Time) bool {
	if s.Hatched == 0 || s.hatching(t) {
		return false
	}
	ms, keep := t.UnixMilli(), false
	if s.Seen != 0 && ms-s.Seen >= int64(petAwayFrom/time.Millisecond) {
		s.Missed, s.Back, keep = int((ms-s.Seen)/int64(24*time.Hour/time.Millisecond)), 0, true
	}
	if s.Missed > 0 && s.Bed == 0 && s.Bath == 0 {
		switch {
		case s.Back == 0:
			s.Back, keep = t.Add(petHello).UnixMilli(), true
		case ms >= s.Back:
			s.Missed, s.Back, keep = 0, 0, true
		}
	}
	if s.Seen == 0 || ms-s.Seen >= int64(time.Hour/time.Millisecond) {
		s.Seen, keep = ms, true
	}
	if s.mark(t) {
		keep = true
	}
	return keep
}

func (p *petKeeper) viewOf(s *petState, t time.Time, w, h int) petView {
	v := petView{Night: petNight(t), Now: t.UnixMilli()}
	if s == nil {
		v.Next = int64(petUntilSky(t) / time.Millisecond)
		v.Away = len(p.awayList(t))
		return v
	}
	f, sc, next := p.face(s, t)
	v.Pet, v.Next, v.Found = f, int64(next/time.Millisecond)+1, s.found
	if w > 0 && h > 0 {
		l := petLook{Kind: f.Kind, Mood: f.Mood, Age: f.Age, Crack: f.Crack, Wish: f.Wish, Shape: f.Shape, Dusty: sc.Dusty}
		l.Hat, l.Specs, l.Neck = petWearing(f.On, f.Asleep, sc.Tub != 0)
		v.Picture, v.Spots = petRoom(w, h, l, sc, petLabel(f)), petSpots(w, h, f, sc)
	}
	return v
}

// petLabel says a picture in words, for who can't see it (and for the tests).
func petLabel(f *petFace) string {
	if f.Age == "egg" {
		return "The egg of " + f.Name + ", the " + f.KindName
	}
	how := f.Mood
	switch f.Mood {
	case "bath":
		how = "in the tub"
	case "held":
		how = "in your hands"
	case "needs":
		how = "in a hurry"
	case "wants":
		how = "wishing for something"
	}
	if f.Where != "" && f.Where != "room" && f.Mood != "bath" {
		how += ", in " + strings.ToLower(f.WhereName)
	}
	return f.Name + ", the " + f.KindName + ", is " + how
}

type petAsk struct {
	What  string `json:"what"`
	Kind  string `json:"kind"`
	Name  string `json:"name"`
	Food  string `json:"food"`
	Game  string `json:"game"`
	Thing string `json:"thing"`
	Slot  string `json:"slot"`
	Where string `json:"where"`
	Day   string `json:"day"`
	ID    int    `json:"id"`
	Sure  bool   `json:"sure"`
	Keep  bool   `json:"keep"` // a goodbye after which it can be called back (petaway.go)
	Who   string `json:"who"`  // whom to call back
	W     int    `json:"w"`
	H     int    `json:"h"`
}

type petError struct {
	code int
	msg  string
}

func (e *petError) Error() string { return e.msg }

func petErr(code int, msg string) error { return &petError{code, msg} }

// petCare are the things that can only be done with a pet that is out of its egg.
var petCare = map[string]bool{"go": true, "tickle": true, "lift": true, "feed": true, "bath": true, "soap": true, "rinse": true, "dry": true, "rub": true,
	"teeth": true, "tidy": true, "toilet": true, "play": true, "sleep": true, "wake": true, "lamp": true, "check": true, "medicine": true,
	"tea": true, "photo": true, "unphoto": true, "buy": true, "use": true, "off": true, "yours": true}

// petOwners is what only the Kindle's owner does: in the Kids profile a child
// looks after the pet, plays with it and dresses it, and can't send it away,
// call it otherwise, throw a picture of it away or tell a birthday. (The page
// offers none of it there; this is the kernel's own no.)
var petOwners = map[string]bool{"goodbye": true, "name": true, "unphoto": true, "yours": true}

const petOwnersOnly = "That is for the Kindle’s owner: leave the Kids profile first."

// do is everything that is done to the pet.
func (p *petKeeper) do(in petAsk) (petView, error) {
	p.mu.Lock()
	defer p.mu.Unlock()
	if petOwners[in.What] && p.k != nil && p.k.Settings != nil && p.k.kidsOn() {
		return petView{}, petErr(403, petOwnersOnly)
	}
	s, t := p.load(), p.now()
	if in.What == "callback" {
		return p.callBack(s, t, in)
	}
	if s == nil && in.What != "choose" {
		return petView{}, petErr(409, "There is no companion yet.")
	}
	if s != nil {
		p.live(s, t)
	}
	ms := t.UnixMilli()
	if petCare[in.What] {
		if s.Hatched == 0 || s.hatching(t) {
			return petView{}, petErr(409, s.Name+" is still in its egg.")
		}
		// (it hides in one of the apps: nothing is done for somebody who isn't there)
		if s.Hide != nil {
			return petView{}, petErr(409, s.Name+" is hiding. Find it first, or call it out.")
		}
		// (nor for one that is at a friend's: petfriends.go)
		if v := s.Visit; v != nil {
			c := time.UnixMilli(v.Until).In(t.Location())
			return petView{}, petErr(409, s.Name+" is at "+v.Host+"’s until "+p.clockWord(c.Hour()*60+c.Minute())+".")
		}
		s.Say, s.SayUntil, s.Did, s.DidUntil, s.Glad = "", 0, "", 0, 0 // one thing at a time
	}
	say := func(text string) {
		s.Say, s.SayUntil = strings.Replace(text, "%s", s.Name, 1), t.Add(petSaying).UnixMilli()
	}
	doing := func(what string) { s.Did, s.DidUntil = what, t.Add(petDoing).UnixMilli() }
	did := func(what string) {
		if s.Care == nil {
			s.Care = map[string]int{}
		}
		s.Care[what]++
		s.cared(t) // a leaf for looking after it
	}
	// what it won't do while it sleeps or sits in the tub
	busy := func() bool {
		switch {
		case s.Bed != 0:
			say("%s is asleep.")
		case s.Bath != 0:
			say("%s is in the tub.")
		default:
			return false
		}
		return true
	}
	switch in.What {
	case "yours": // its owner's birthday, told or taken back (petcollect.go)
		line, err := s.setYours(strings.TrimSpace(in.Day))
		if err != nil {
			return petView{}, err
		}
		say(line)
	case "choose":
		if s != nil {
			return petView{}, petErr(409, s.Name+" is your companion already.")
		}
		if _, ok := petKindOf(in.Kind); !ok {
			return petView{}, petErr(400, "Choose one of the animals first.")
		}
		name, err := petName(in.Name)
		if err != nil {
			return petView{}, petErr(400, err.Error())
		}
		s = &petState{Kind: in.Kind, Name: name, Egg: ms}
	case "stroke":
		switch {
		case s.Hatched == 0:
			if s.Warm++; s.Warm >= petWarmth {
				s.Hatched, s.Touched = ms, ms
			}
		case s.hatching(t):
			// it is on its way out: nothing hurries it
		case s.Bath != 0:
			p.rub(s, t, say, did)
		case s.Bed != 0:
			s.Strokes++
			s.Close = fall(s.Close, 2)
			say("%s smiles in its sleep.")
		default:
			s.Say, s.SayUntil, s.Did, s.DidUntil = "", 0, "", 0
			s.Strokes++
			s.Said++
			s.Glad = t.Add(petGlad).UnixMilli()
			s.Close, s.Fun = fall(s.Close, 6), fall(s.Fun, 2)
			did("cuddled")
		}
	case "tickle":
		switch {
		case s.Bed != 0:
			say("%s wriggles in its sleep.")
		case s.Bath != 0:
			say("%s is in the tub.")
		case ms < s.Grumpy:
			say("%s is not in the mood.")
		default:
			s.Fun, s.Close = fall(s.Fun, 10), fall(s.Close, 6)
			did("cuddled")
			doing("tickle")
			say("%s giggles.")
		}
	case "lift":
		if !busy() {
			s.Close = fall(s.Close, 10)
			did("cuddled")
			doing("held")
			say("Up you go, %s!")
		}
	case "feed":
		food, ok := petFoodOf(in.Food)
		if !ok {
			return petView{}, petErr(400, "The larder has no “"+in.Food+"”.")
		}
		if busy() {
			break
		}
		taste := petTaste(s, food.ID)
		first := s.Tastes[food.ID] == 0
		know := func() {
			if s.Tastes == nil {
				s.Tastes = map[string]int{}
			}
			s.Tastes[food.ID] = taste
		}
		switch {
		case s.Sick == "tummy" && food.Group == "treat":
			say("No sweets with a tummy ache.")
		case s.Food >= 98 && food.Group != "treat":
			say("%s is full.")
		case taste < 0 && s.Food >= 40:
			know()
			if first {
				say("Now you know: %s doesn’t like " + food.Many + ".")
			} else {
				say("%s turns away: it doesn’t like " + food.Many + ".")
			}
		default:
			know()
			s.Food = fall(s.Food, food.Fill)
			s.Fat = math.Min(0.35, s.Fat+food.Fat)
			s.Meals++
			did("fed")
			doing("eat:" + food.ID)
			if s.Due == 0 {
				s.Due = t.Add(petDigest).UnixMilli()
			}
			if food.Crumbs && len(s.Mess) < petMessMost && !petHas(s.Mess, "crumbs") {
				s.Mess = append(s.Mess, "crumbs")
			}
			switch {
			case taste == 2 && first:
				say("Now you know: %s loves " + food.Many + "!")
			case taste == 2:
				say("%s loves " + food.Many + "!")
			case taste < 0:
				say("%s eats the " + food.Name + ", but would rather have something else.")
			default:
				say("%s eats the " + food.Name + ".")
			}
			if taste == 2 {
				s.Fun, s.Close = fall(s.Fun, 8), fall(s.Close, 3)
			}
			if food.Group == "treat" {
				s.Sweets = append(s.Sweets, ms)
				if len(s.Sweets) > 3 && s.Sick == "" {
					s.Sick, s.SickAt, s.Well, s.Found, s.Cure = "tummy", ms, t.Add(12*time.Hour).UnixMilli(), false, 0
					say("One sweet too many: %s has a tummy ache.")
				}
			}
		}
	case "bath":
		switch {
		case s.Bath != 0:
			say("%s is in the tub already.")
		case s.Bed != 0:
			say("%s is asleep.")
		case s.Sick == "cold":
			say("Not with a cold: %s stays dry today.")
		default:
			s.Bath, s.Foam, s.BathAt = 1, 0, ms
		}
	case "rub":
		if s.Bath == 0 {
			say("%s is not in the tub.")
			break
		}
		p.rub(s, t, say, did)
	case "soap":
		switch {
		case s.Bath == 0:
			say("%s is not in the tub.")
		case s.Bath >= 2:
			say("The foam is rinsed off already.")
		case s.Foam >= 3:
			s.BathAt = ms
			say("More won’t fit. Now rinse it off.")
		default:
			s.Foam++
			s.BathAt = ms
		}
	case "rinse":
		switch {
		case s.Bath == 0:
			say("%s is not in the tub.")
		case s.Bath >= 2:
			say("Rinsed already. Now the towel.")
		case s.Foam == 0:
			s.BathAt = ms
			say("No foam yet: the soap first.")
		default:
			s.Bath, s.BathAt = 2, ms
		}
	case "dry":
		switch {
		case s.Bath == 0:
			say("%s is not in the tub.")
		case s.Bath == 1 && s.Foam > 0:
			s.BathAt = ms
			say("First rinse the foam off.")
		case s.Bath == 1: // only wet
			s.leaveTub(t, true)
			say("Dry again.")
		case s.Bath == 2:
			s.Bath, s.BathAt = 3, ms
		default:
			full := s.Foam == 3
			s.leaveTub(t, true)
			did("washed")
			s.Glad = t.Add(petGlad).UnixMilli()
			if full {
				say("All clean and fluffy!")
			} else {
				say("Clean again.")
			}
		}
	case "teeth":
		switch {
		case busy():
		case s.Meals == 0 && s.Teeth != 0 && ms-s.Teeth < int64(12*time.Hour/time.Millisecond):
			say("They shine already.")
		default:
			s.Clean = fall(s.Clean, 8)
			s.Meals, s.Teeth = 0, ms
			did("washed")
			doing("brush")
			say("Brushed. %s shows its teeth.")
		}
	case "tidy":
		if len(s.Mess) == 0 {
			say("Nothing lies about.")
			break
		}
		s.Mess = nil
		s.Clean = fall(s.Clean, 4)
		say("All tidy again.")
	case "toilet":
		switch {
		case busy():
		case s.Due != 0 && ms >= s.Due:
			s.Due = 0
			s.Trained++
			doing("toilet")
			if s.Trained == petTrained {
				say("Well done! From now on %s goes by itself.")
			} else {
				say("Well done, %s!")
			}
		case s.Due != 0 && s.Due-ms <= int64(time.Hour/time.Millisecond):
			s.Due = 0
			doing("toilet")
			say("%s went, to be on the safe side.")
		default:
			say("%s doesn’t have to go.")
		}
	case "play":
		g, ok := petGameOf(in.Game)
		if !ok {
			return petView{}, petErr(400, "The companion doesn’t know the game “"+in.Game+"”.")
		}
		if g.Toy && !petHas(s.Own, g.ID) {
			return petView{}, petErr(409, s.Name+" has no "+strings.ToLower(g.Name)+" yet.")
		}
		switch {
		case busy():
		case s.Sick != "":
			say("%s doesn’t feel like playing.")
		case g.Lively && s.Rest < 20:
			say("%s is too tired to play.")
		case g.Lively && s.place("") == "library":
			say("Shh. Not in the library, says %s.")
		default:
			fav := petFavGame(s) == g.ID
			fun := g.Fun
			if fav {
				fun += petFavFun
			}
			if g.Lively && s.place("") == "garden" { // there is room to run out there
				fun += petOutFun
			}
			s.Fun, s.Rest, s.Food, s.Close = fall(s.Fun, fun), fall(s.Rest, g.Rest), fall(s.Food, g.Food), fall(s.Close, g.Close)
			if g.Lively {
				s.Fat = math.Max(-0.15, s.Fat-0.02)
			}
			s.Grumpy = 0
			if s.Toys == nil {
				s.Toys = map[string]int{}
			}
			if s.Toys[g.ID] < 1<<20 {
				s.Toys[g.ID]++
			}
			did("played")
			doing("play:" + g.ID)
			say(g.Line)
			if fav && s.Toys[g.ID] == 1 { // found out
				say(g.Line + " Its favourite game!")
			}
		}
	case "go":
		pl, ok := petWhereOf(in.Where)
		if !ok {
			return petView{}, petErr(400, "There is no such place.")
		}
		switch {
		case busy():
		case s.Sick != "" && pl.ID == "garden":
			say("%s is not well, and stays in.")
		case s.place("") == pl.ID:
			say("%s is there already.")
		default:
			s.Where = pl.ID
			if pl.ID == "room" {
				s.Where = ""
			}
			p.books = nil // who walks into the library finds the shelves as they are now
			say(pl.Go)
		}
	case "sleep", "wake", "lamp":
		from, to := p.bedtime(t)
		night := inSpan(minuteOf(t), from, to)
		what := in.What
		if what == "lamp" { // the lamp does what is due
			switch {
			case s.Bed == 0:
				what = "sleep"
			case !s.Tucked:
				what = "sleep" // tucks it in
			default:
				what = "wake"
			}
		}
		switch {
		case s.Bath != 0:
			say("%s is in the tub.")
		case what == "sleep" && s.Bed != 0 && s.Tucked:
			say("%s is asleep already.")
		case what == "sleep" && s.Bed != 0:
			s.Tucked = true
			say("Lamp off. Sleep well, %s.")
		case what == "sleep" && !night && s.Rest >= 80:
			say("%s isn’t tired.")
		case what == "sleep":
			s.Bed, s.Tucked, s.Nap, s.Where = ms, true, !night, "" // (its bed is in its room)
			if night {
				say("Good night, %s.")
			} else {
				say("A little nap for %s.")
			}
		case s.Bed == 0:
			say("%s is up already.")
		default:
			early := !s.Nap && night || s.Nap && s.Rest < 80
			// put to bed by its owner a moment ago, it was not asleep yet: a slip of
			// the finger on the lamp is no waking, and nothing to be grumpy about
			awake := s.Tucked && ms-s.Bed < int64(petSettle/time.Millisecond)
			s.Bed, s.Tucked, s.Nap = 0, false, false
			if s.Due != 0 && s.Due < t.Add(10*time.Minute).UnixMilli() {
				s.Due = t.Add(10 * time.Minute).UnixMilli()
			}
			switch {
			case awake:
				say("%s hadn’t fallen asleep yet.")
			case early:
				s.Grumpy = t.Add(petGrump).UnixMilli()
				s.Fun = fall(s.Fun, -10)
				say("%s was fast asleep. It is grumpy now.")
			default:
				say("Good morning, %s!")
			}
		}
	case "check":
		if busy() {
			break
		}
		doing("thermometer")
		switch s.Sick {
		case "cold":
			s.Found = true
			say("The thermometer says: %s has a cold.")
		case "tummy":
			s.Found = true
			say("No fever: it is %s’s tummy. Too many sweets.")
		default:
			say("The thermometer says: %s is well.")
		}
	case "medicine":
		switch {
		case busy():
		case s.Sick == "":
			say("%s is well and needs none.")
		case s.Sick == "tummy":
			s.Found = true
			say("Medicine doesn’t help a tummy ache. Tea does.")
		case s.Cure&1 != 0:
			say("One spoon a day is enough.")
		default:
			s.Cure |= 1
			s.Found = true
			s.heal(t)
			doing("medicine")
			say("%s swallows it bravely.")
		}
	case "tea":
		if busy() {
			break
		}
		doing("tea")
		if s.Sick == "" {
			s.Close = fall(s.Close, 2)
			say("%s sips its tea.")
			break
		}
		s.Cure |= 2
		s.heal(t)
		say("Warm tea. That helps.")
	case "buy", "use", "off":
		if err := p.thing(s, t, in, say); err != nil {
			return petView{}, err
		}
	case "photo":
		own := 0
		for _, ph := range s.Album {
			if ph.Own {
				own++
			}
		}
		if own >= petOwnPhotos {
			return petView{}, petErr(409, "The album is full: take one of your pictures out first.")
		}
		f, _, _ := p.face(s, t)
		mm, g := s.size(t)
		mood := f.Mood
		if mood != "glad" && mood != "asleep" {
			mood = "calm"
		}
		s.Photos++
		ph := petPhoto{ID: s.Photos, At: ms, Age: f.Age, Mood: mood, Shape: f.Shape, Days: f.Days, Grams: g, MM: mm, Own: true}
		ph.Hat, ph.Specs, ph.Neck = petWearing(s.On, f.Asleep, false) // (as it was seen that day)
		s.Album = append(s.Album, ph)
		say("Click! That one is in the album.")
	case "unphoto":
		at := -1
		for i, ph := range s.Album {
			if ph.ID == in.ID {
				at = i
			}
		}
		switch {
		case at < 0:
			return petView{}, petErr(404, "The album has no such picture.")
		case !s.Album[at].Own:
			return petView{}, petErr(409, "The pictures of its ages stay in the album.")
		}
		s.Album = append(s.Album[:at], s.Album[at+1:]...)
	case "name":
		name, err := petName(in.Name)
		if err != nil {
			return petView{}, petErr(400, err.Error())
		}
		s.Name = name
	case "goodbye":
		if !in.Sure {
			return petView{}, petErr(400, "A goodbye has to be meant.")
		}
		if in.Keep { // (to a friend's garden, from where it can be called back: petaway.go)
			if err := p.awayKeep(s, t); err != nil {
				return petView{}, err
			}
		}
		if err := p.k.KV.DropApp("pet"); err != nil {
			return petView{}, err
		}
		p.k.Events.Publish("pet", map[string]any{"pet": nil})
		return p.viewOf(nil, t, in.W, in.H), nil
	default:
		return petView{}, petErr(400, "The companion doesn’t know “"+in.What+"”.")
	}
	if s.Hatched != 0 && !s.hatching(t) {
		if in.What != "name" && in.What != "photo" && in.What != "unphoto" {
			s.Touched = ms
		}
		p.live(s, t) // (one that has just come out gets its needs)
		p.visit(s, t)
		s.Seen = ms
		if in.W > 0 && in.H > 0 { // done from its room: what is seen there now goes into its book (the kitchen it eats in)
			s.heard(t) // (called home from a friend's: its "Back from…" is said to who called)
			_, sc, _ := p.face(s, t)
			p.notes(s, sc, t)
		}
	}
	if err := p.save(s); err != nil {
		return petView{}, err
	}
	v := p.viewOf(s, t, in.W, in.H)
	p.k.Events.Publish("pet", map[string]any{"pet": v.Pet})
	return v, nil
}

// callBack: one that was said goodbye to comes home (petaway.go), if nobody
// else lives here.
func (p *petKeeper) callBack(here *petState, t time.Time, in petAsk) (petView, error) {
	if here != nil {
		return petView{}, petErr(409, here.Name+" lives here now, and there is room for one.")
	}
	s, err := p.awayBack(in.Who, t)
	if err != nil {
		return petView{}, err
	}
	if s.Hatched != 0 && !s.hatching(t) {
		p.live(s, t)
		p.visit(s, t)
	}
	if in.W > 0 && in.H > 0 { // called back from its own page: it says so there and then
		s.heard(t)
	}
	if err := p.save(s); err != nil {
		return petView{}, err
	}
	v := p.viewOf(s, t, in.W, in.H)
	p.k.Events.Publish("pet", map[string]any{"pet": v.Pet})
	return v, nil
}

// rub is a rub in the tub: with the soap while there is foam to make, with
// the towel once it is rinsed.
func (p *petKeeper) rub(s *petState, t time.Time, say func(string), did func(string)) {
	ms := t.UnixMilli()
	switch {
	case s.Bath == 1 && s.Foam < 3:
		s.Foam++
		s.BathAt = ms
	case s.Bath == 1:
		s.BathAt = ms
		say("More won’t fit. Now rinse it off.")
	case s.Bath == 2:
		s.Bath, s.BathAt = 3, ms
	default:
		full := s.Foam == 3
		s.leaveTub(t, true)
		did("washed")
		s.Glad = t.Add(petGlad).UnixMilli()
		if full {
			say("All clean and fluffy!")
		} else {
			say("Clean again.")
		}
	}
}

// heal brings the day it is well again nearer: by what was given for it.
func (s *petState) heal(t time.Time) {
	d := 48 * time.Hour
	switch {
	case s.Sick == "tummy" && s.Cure&2 != 0:
		d = time.Hour
	case s.Sick == "cold" && s.Cure == 3:
		d = 2 * time.Hour
	case s.Sick == "cold" && s.Cure == 1:
		d = 12 * time.Hour
	case s.Sick == "cold" && s.Cure == 2:
		d = 24 * time.Hour
	}
	if w := t.Add(d).UnixMilli(); s.Well == 0 || w < s.Well {
		s.Well = w
	}
}

func petHas(list []string, v string) bool {
	for _, x := range list {
		if x == v {
			return true
		}
	}
	return false
}

// larder is what there is to eat, group by group, with what is known of its
// taste: nothing until a food was tried.
func (p *petKeeper) larder(w int) map[string]any {
	p.mu.Lock()
	defer p.mu.Unlock()
	s := p.load()
	type food struct {
		petFood
		Taste   int    `json:"taste"`
		Picture string `json:"picture,omitempty"`
	}
	type group struct {
		ID    string `json:"id"`
		Name  string `json:"name"`
		Foods []food `json:"foods"`
	}
	out := []group{}
	for _, g := range petGroups {
		gr := group{ID: g.ID, Name: g.Name, Foods: []food{}}
		for _, f := range petFoods {
			if f.Group != g.ID {
				continue
			}
			o := food{petFood: f}
			if s != nil {
				o.Taste = s.Tastes[f.ID]
			}
			if w > 0 {
				o.Picture = petFoodPicture(w, f.ID, f.Name)
			}
			gr.Foods = append(gr.Foods, o)
		}
		out = append(out, gr)
	}
	return map[string]any{"groups": out}
}

// album is its pictures, the oldest first: one of each age, and the owner's.
func (p *petKeeper) album(w int) map[string]any {
	p.mu.Lock()
	defer p.mu.Unlock()
	s, t := p.load(), p.now()
	type photo struct {
		petPhoto
		Weight  string `json:"weight"`
		Height  string `json:"height"`
		Label   string `json:"label"`
		Picture string `json:"picture,omitempty"`
	}
	out, own := []photo{}, 0
	if s != nil {
		if p.live(s, t) {
			p.save(s)
		}
		kind, _ := petKindOf(s.Kind)
		for _, ph := range s.Album {
			o := photo{petPhoto: ph, Weight: petGrams(ph.Grams), Height: petCm(ph.MM), Label: s.Name + ", the " + kind.Name + ", as a " + ph.Age + " one"}
			if ph.Age == "baby" || ph.Age == "child" {
				o.Label = s.Name + ", the " + kind.Name + ", as a " + ph.Age
			}
			if ph.Own {
				own++
			}
			if w > 0 {
				o.Picture = petPortrait(w, petLook{Kind: s.Kind, Mood: ph.Mood, Age: ph.Age, Shape: ph.Shape, Hat: ph.Hat, Specs: ph.Specs, Neck: ph.Neck}, o.Label)
			}
			out = append(out, o)
		}
	}
	return map[string]any{"photos": out, "own": own, "most": petOwnPhotos}
}

// growth is its height and weight day by day, for the chart.
func (p *petKeeper) growth() map[string]any {
	p.mu.Lock()
	defer p.mu.Unlock()
	s, t := p.load(), p.now()
	if s == nil || s.Hatched == 0 || s.hatching(t) {
		return map[string]any{"marks": []petMark{}}
	}
	if p.live(s, t) {
		p.save(s)
	}
	mm, g := s.size(t)
	marks := s.Marks
	if marks == nil {
		marks = []petMark{}
	}
	days := int(t.Sub(time.UnixMilli(s.Hatched)) / (24 * time.Hour))
	if days < 0 {
		days = 0
	}
	return map[string]any{"marks": marks, "height": petCm(mm), "weight": petGrams(g), "mm": mm, "g": g, "days": days}
}

// clock moves the pet's clock: by so many ms, or on to the next "HH:MM"; reset
// puts it back on the Kindle's own first.
func (p *petKeeper) clock(add int64, at string, reset bool) (time.Time, error) {
	p.mu.Lock()
	defer p.mu.Unlock()
	if reset {
		p.skew = 0
	}
	if at != "" {
		hm, err := time.Parse("15:04", at)
		if err != nil {
			return time.Time{}, errors.New("at is HH:MM")
		}
		t := p.now()
		to := time.Date(t.Year(), t.Month(), t.Day(), hm.Hour(), hm.Minute(), 0, 0, t.Location())
		if !to.After(t) {
			to = to.AddDate(0, 0, 1)
		}
		p.skew += to.Sub(t)
	}
	p.skew += time.Duration(add) * time.Millisecond
	return p.now(), nil
}

func (p *petKeeper) routes(mux *routeMux) {
	p.aroundRoutes(mux)
	p.tipRoutes(mux)
	p.gameRoutes(mux)
	p.readRoutes(mux)
	p.diaryRoutes(mux)
	p.knowsRoutes(mux)
	p.sayRoutes(mux)
	p.talkRoutes(mux)
	p.lifeRoutes(mux)
	p.friendRoutes(mux)
	p.awayRoutes(mux)
	size := func(r *http.Request) (int, int) {
		w, _ := strconv.Atoi(r.URL.Query().Get("w"))
		h, _ := strconv.Atoi(r.URL.Query().Get("h"))
		return w, h
	}
	mux.HandleFunc("/api/pet", func(w http.ResponseWriter, r *http.Request) {
		pw, ph := size(r)
		writeJSON(w, p.view(pw, ph))
	})
	mux.HandleFunc("/api/pet/kinds", func(w http.ResponseWriter, r *http.Request) {
		pw, _ := size(r)
		type one struct {
			petKind
			Picture string `json:"picture,omitempty"`
		}
		out := make([]one, 0, len(petKinds))
		for _, k := range petKinds {
			o := one{petKind: k}
			if pw > 0 {
				o.Picture = petPortrait(pw, petLook{Kind: k.ID, Mood: "calm", Age: "grown"}, "The "+k.Name)
			}
			out = append(out, o)
		}
		writeJSON(w, out)
	})
	mux.HandleFunc("/api/pet/larder", func(w http.ResponseWriter, r *http.Request) {
		pw, _ := size(r)
		writeJSON(w, p.larder(pw))
	})
	mux.HandleFunc("/api/pet/album", func(w http.ResponseWriter, r *http.Request) {
		pw, _ := size(r)
		writeJSON(w, p.album(pw))
	})
	mux.HandleFunc("/api/pet/growth", func(w http.ResponseWriter, r *http.Request) {
		writeJSON(w, p.growth())
	})
	mux.HandleFunc("/api/pet/things", func(w http.ResponseWriter, r *http.Request) {
		pw, _ := size(r)
		writeJSON(w, p.things(pw))
	})
	mux.HandleFunc("/api/pet/leaves", func(w http.ResponseWriter, r *http.Request) {
		writeJSON(w, p.leaves())
	})
	mux.HandleFunc("/api/pet/try", func(w http.ResponseWriter, r *http.Request) {
		pw, ph := size(r)
		out, err := p.try(r.URL.Query().Get("thing"), pw, ph)
		if err != nil {
			code := 500
			var pe *petError
			if errors.As(err, &pe) {
				code = pe.code
			}
			writeErr(w, code, err)
			return
		}
		writeJSON(w, out)
	})
	mux.HandleFunc("/api/pet/collection", func(w http.ResponseWriter, r *http.Request) {
		out, err := p.collection()
		if err != nil {
			code := 500
			var pe *petError
			if errors.As(err, &pe) {
				code = pe.code
			}
			writeErr(w, code, err)
			return
		}
		writeJSON(w, out)
	})
	mux.HandleFunc("/api/pet/places", func(w http.ResponseWriter, r *http.Request) {
		out, err := p.places()
		if err != nil {
			code := 500
			var pe *petError
			if errors.As(err, &pe) {
				code = pe.code
			}
			writeErr(w, code, err)
			return
		}
		writeJSON(w, out)
	})
	mux.HandleFunc("/api/pet/do", func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodPost {
			writeErr(w, 405, errors.New("POST only"))
			return
		}
		var in petAsk
		if err := readJSON(r, &in); err != nil {
			writeErr(w, 400, err)
			return
		}
		v, err := p.do(in)
		if err != nil {
			code := 500
			var pe *petError
			if errors.As(err, &pe) {
				code = pe.code
			}
			writeErr(w, code, err)
			return
		}
		writeJSON(w, v)
	})
	mux.HandleFunc("/api/pet/clock", func(w http.ResponseWriter, r *http.Request) {
		if !p.k.Sim && p.k.ext == nil { // a real Kindle's pet lives by the real clock
			http.NotFound(w, r)
			return
		}
		var in struct {
			Add   int64  `json:"add"`
			At    string `json:"at"`
			Reset bool   `json:"reset"`
			// the weather over its garden, pinned for a test: clear | cloud | fog |
			// rain | snow | storm, "none" for a Kindle that knows no weather; and
			// whether snow lies. A reset lets go of it.
			Sky   string `json:"sky"`
			Snowy bool   `json:"snowy"`
			// false: no day is a feast day until a reset, so a test of something
			// else is the same on New Year's Day and on its hundredth day
			Feasts *bool `json:"feasts"`
			// false: it has no suggestion to make until a reset (petsuggest.go),
			// so a test of something else finds its Ask page the same every day
			Tips *bool `json:"tips"`
			// the charger and the battery as it feels them, pinned for a test:
			// plugged | low | fine | none. A reset lets go of them.
			Power string `json:"power"`
		}
		if r.Method != http.MethodPost {
			writeErr(w, 405, errors.New("POST only"))
			return
		}
		if err := readJSON(r, &in); err != nil {
			writeErr(w, 400, err)
			return
		}
		t, err := p.clock(in.Add, in.At, in.Reset)
		if err != nil {
			writeErr(w, 400, err)
			return
		}
		if err := p.pin(in.Sky, in.Snowy, in.Reset); err != nil {
			writeErr(w, 400, err)
			return
		}
		p.feastDays(in.Feasts, in.Reset)
		p.tipsMode(in.Tips, in.Reset)
		if err := p.pinPower(in.Power, in.Reset); err != nil {
			writeErr(w, 400, err)
			return
		}
		writeJSON(w, map[string]any{"now": t.UnixMilli(), "time": t.Format("2006-01-02 15:04")})
	})
}
