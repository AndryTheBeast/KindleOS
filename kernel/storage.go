package main

import (
	"bytes"
	"encoding/json"
	"errors"
	"log"
	"net/http"
	"os"
	"path/filepath"
	"runtime"
	"sort"
	"strconv"
	"strings"
	"sync"
	"time"
)

// DefaultSettings is the first-boot configuration. The UI owns the meaning of
// most keys; the kernel only reads a few (location, lockscreen, timezone).
func DefaultSettings() map[string]any {
	return map[string]any{
		"owner":      "", // asked by the setup (welcome.js)
		"deviceName": "My Kindle",
		"theme":      "paper", // paper | ink (dark)
		"contrast":   2,       // 1 (low) to 5 (high), for both themes (ui/js/tone.js)
		"font":       "sans",  // sans | serif | mono
		"textScale":  1.0,
		"bigTargets": false,                                        // Accessibility: larger tap targets
		"oneHand":    "off",                                        // Accessibility: off | left | right
		"gestures":   true,                                         // Accessibility: edge swipes (gestures.js)
		"kids":       map[string]any{"on": false, "apps": []any{}}, // Kids profile (kids.go)
		// The on-screen keyboard (ui/js/keyboard.js); off = the Kindle's own.
		"keyboard": map[string]any{
			"on":       true,
			"layout":   "qwerty", // qwerty | qwertz | azerty
			"suggest":  true,
			"autoCaps": true,
			"size":     "normal", // compact | normal | tall
			"fast":     true,     // a fast (DU) refresh of the key and the field on each press
		},
		"iconStyle":   "outline", // outline | filled
		"homeLayout":  "grid",    // grid | list | dock
		"homeColumns": 4,
		"homeCats":    []any{}, // Home's categories as the user has them (KOS.cats, shell.js)
		"clock24h":    true,
		"timezone":    "system",
		"units":       "metric",
		// where the Library looks (bookfolders.go): path -> yes or no, as the owner ticked;
		// left: the line about the books it leaves out
		"books": map[string]any{"folders": map[string]any{}, "left": true},
		// what the top bar tells of (ui/js/live.js), each kind by its name
		"live":     map[string]any{"timer": true, "cook": true, "stopwatch": true, "focus": true, "alarm": true, "event": true, "download": true, "battery": true, "ai": true, "companion": true},
		"location": map[string]any{"name": "", "lat": 0.0, "lon": 0.0, "zone": ""},
		// a desk clock on the charger (standby.go, KOS.standby)
		"standby": map[string]any{"on": false, "after": 2},
		// warmer and dimmer at night, and wind-down before bedtime (nightlight.go)
		"nightLight": map[string]any{"mode": "off", "from": "21:00", "to": "07:00", "warmth": 18, "level": 6,
			"ink": false, "windDown": false, "bedtime": "23:00", "windLevel": 2},
		"fullRefreshEvery": 12,       // screen changes before a clean whole-screen refresh
		"cleanMode":        "quiet",  // that refresh: "quiet" (REAGL, no flash) or "flash"
		"scrollMode":       "finger", // finger (drag) | pages (one screen per swipe)
		"animations":       false,
		// how often the followed sites are asked, and whether their newest articles
		// are fetched whole before they are opened (news.go)
		"news":       map[string]any{"hours": 3, "ahead": true},
		"sticky":     false, // relaunch KindleOS whenever the stock Home shows
		"freeMemory": true,  // Amazon's home screen and its programs stay stopped while KindleOS is open (stock.go)
		"wallpaper":  "none",
		// Copy backups off the Kindle (see backup_push.go). The password or
		// token lives in the secrets store, never here.
		"backupPush": map[string]any{
			"target": "off", // off | webdav | github
			"url":    "",
			"user":   "",
			"repo":   "",
			"auto":   true,
		},
		// Notifications (notify.go): the sources, minutes before an event
		// that its alert starts, waking the Kindle for it, the lock-screen banner.
		"notify": map[string]any{
			"tasks":   true,
			"events":  true,
			"timers":  true,
			"backups": true,
			"claude":  true,
			"lead":    15,
			"wake":    true,
			"lock":    true,
		},
		// Turn Wi-Fi off after idleMinutes without use (see battery.go).
		"batterySaver": map[string]any{
			"enabled":     false,
			"idleMinutes": 15,
			"restoreWifi": true,
		},
		"lockscreen": map[string]any{
			"enabled": true,
			"style":   "tab", // tab | classic | minimal | big | ink | word | picture
			// the Picture style (backgrounds.go): which picture, a clock on it or
			// not, and 16 grays ("gray") or black and white ("bw")
			"picture":      "",
			"pictureClock": false,
			"pictureMode":  "gray",
			"liveClock":    true,
			"online":       false, // new data while locked (lockonline.go)
			"wakeMinutes":  1,
			"smartWake":    true,
			"showWeather":  true,
			"showTasks":    true,
			"showEvents":   true,
			"showBattery":  true,
			"widget":       "quote", // quote | none | text | countdown | word | habits | reading | pet
			"widgetText":   "",
			"propertyText": "",    // Welcome suggests "<name>’s Kindle"
			"qr":           false, // "If found, please return to…" QR card
			"qrText":       "",
			// the Quote card shows the highlight of the day instead
			"quoteHighlights": false,
		},
		// The pet outside its room (petaround.go, ui/js/petaround.js): where it
		// may say a word, and Quiet, which keeps it to its room altogether.
		"pet": map[string]any{"quiet": false, "today": true, "focus": true, "habits": true, "journal": true, "weather": true, "find": true, "reader": true, "foot": true,
			// its card on the lock screen at the two ends of the day (petaround.go)
			"morning": true, "evening": true,
			// its quiet suggestions on its Ask page, and the kinds it may make (petsuggest.go)
			"suggest": true, "suggestKinds": map[string]any{"alarm": true, "overdue": true, "habit": true, "book": true, "journal": true, "backup": true},
			// its question of the day, and what it may look at to know its owner better (petcurious.go)
			"asks": true, "sees": map[string]any{"reading": true, "habits": true, "focus": true, "tasks": true, "calendar": true, "games": true, "notes": false, "journal": false},
			// more of it about (petlife.go): beside the clock on the lock screen, over a widget's edge on
			// Home, its little notes in the Journal
			"clock": true, "peek": true, "notes": true,
			// this Kindle's model may end a sentence for it in the talk (pettalk.go)
			"talkModel": true},
		// Highlights review: new highlights that join the review each day.
		"highlights": map[string]any{
			"newPerDay": 5,
		},
		// Calendar subscriptions (calfeeds.go): hours between fetches.
		"calendar": map[string]any{
			"feedHours": 3,
		},
		"store": map[string]any{
			"registry": "https://raw.githubusercontent.com/AndryTheBeast/KindleOS/main/store/registry.json",
		},
		"ai": map[string]any{
			"geminiModel": geminiDefault,
			// the model that makes backgrounds: "" picks one from the key's list
			"geminiImageModel": "",
			// Local AI (aiweb.go, aiknows.go): whether it may look on the web, never, ask
			// (each time, with the words shown) or auto; whose search ("": DuckDuckGo, or
			// the address of an own SearXNG); and whether it remembers what it is told
			"web": "ask", "search": "", "remember": true,
		},
		// Translate and Ask, for marked words (ask.go): the language, chosen the
		// first time, and who is asked first ("": the first that is set up)
		"reports": map[string]any{"offer": true}, // a crash is offered to be reported (report.go)
		"ask": map[string]any{
			"lang": "",
			"way":  "",
		},
		// Claude runs on the user's computer through kosbridge (see bridge/).
		"claude": map[string]any{
			"bridge": "",
		},
	}
}

// JSONStore is a small thread-safe JSON object persisted to one file.
type JSONStore struct {
	path   string
	mode   os.FileMode
	mu     sync.RWMutex
	saveMu sync.Mutex // serialises snapshot+write so a stale snapshot never lands last
	data   map[string]any
	like   map[string]any // the defaults: what kind each value is
	open   bool           // read, and saved once: the folder was there
}

func OpenJSONStore(path string, mode os.FileMode, defaults map[string]any) (*JSONStore, error) {
	s := &JSONStore{path: path, mode: mode, data: defaults, like: map[string]any{}}
	if b, err := json.Marshal(defaults); err == nil {
		_ = json.Unmarshal(b, &s.like)
	}
	b, err := os.ReadFile(path)
	if err == nil {
		var saved map[string]any
		if err := json.Unmarshal(b, &saved); err != nil {
			// Never refuse to boot over a damaged file: keep it for recovery
			// and carry on with the defaults.
			log.Printf("%s is damaged (%v); moved to %s.corrupt, using defaults", path, err, path)
			_ = os.Rename(path, path+".corrupt")
		} else {
			sameKind(saved, s.like, "")
			oldLook(saved)
			deepMerge(s.data, saved)
		}
	} else if !os.IsNotExist(err) {
		return nil, err
	}
	err = s.save()
	s.open = true
	if err != nil {
		log.Printf("%s: not saved at the start: %v", path, err) // a full Kindle still starts
	}
	return s, nil
}

// Get reads one value of the first level ("theme", "lockscreen"); Path reads
// further in. What they give is the caller's own: a map still in use here was
// written by the next save while somebody read it, which ends the program.
func (s *JSONStore) Get(key string) any {
	s.mu.RLock()
	defer s.mu.RUnlock()
	return ownCopy(s.data[key])
}

// ownCopy is a value of JSON with its maps and lists made anew.
func ownCopy(v any) any {
	switch x := v.(type) {
	case map[string]any:
		m := make(map[string]any, len(x))
		for k, e := range x {
			m[k] = ownCopy(e)
		}
		return m
	case []any:
		l := make([]any, len(x))
		for i, e := range x {
			l[i] = ownCopy(e)
		}
		return l
	}
	return v
}

// Path reads a nested value such as "lockscreen.liveClock".
func (s *JSONStore) Path(path string) any {
	s.mu.RLock()
	defer s.mu.RUnlock()
	var cur any = s.data
	for _, p := range strings.Split(path, ".") {
		m, ok := cur.(map[string]any)
		if !ok {
			return nil
		}
		cur = m[p]
	}
	return ownCopy(cur)
}

func (s *JSONStore) Bool(path string, def bool) bool {
	if v, ok := s.Path(path).(bool); ok {
		return v
	}
	return def
}

func (s *JSONStore) String(path string) string {
	v, _ := s.Path(path).(string)
	return v
}

// Float reads a number: float64 from JSON, or an int from DefaultSettings
// (before the first save the defaults are still Go values).
func (s *JSONStore) Float(path string) float64 {
	switch v := s.Path(path).(type) {
	case float64:
		return v
	case int:
		return float64(v)
	case int64:
		return float64(v)
	}
	return 0
}

func (s *JSONStore) All() map[string]any {
	s.mu.RLock()
	defer s.mu.RUnlock()
	b, _ := json.Marshal(s.data)
	var cp map[string]any
	_ = json.Unmarshal(b, &cp)
	return cp
}

func (s *JSONStore) Merge(patch map[string]any) error {
	sameKind(patch, s.like, "")
	oldLook(patch)
	s.mu.Lock()
	deepMerge(s.data, patch)
	s.mu.Unlock()
	return s.save()
}

// mergeUnsaved changes the values in memory only: for the self-test's
// lock-styles check, which changes them 102 times (each save to the Kindle's
// flash took about as long as the drawing itself)
func (s *JSONStore) mergeUnsaved(patch map[string]any) {
	s.mu.Lock()
	deepMerge(s.data, patch)
	s.mu.Unlock()
}

func (s *JSONStore) Set(key string, v any) error {
	s.mu.Lock()
	if v == nil {
		delete(s.data, key)
	} else {
		s.data[key] = v
	}
	s.mu.Unlock()
	return s.save()
}

func (s *JSONStore) save() error {
	// Two quick changes used to race: each took its snapshot, then both wrote
	// the same temp file in either order, so the older snapshot could win.
	s.saveMu.Lock()
	defer s.saveMu.Unlock()
	if s.open && folderAway(filepath.Dir(filepath.Dir(s.path))) {
		return errAway
	}
	s.mu.RLock()
	b, err := json.MarshalIndent(s.data, "", "  ")
	s.mu.RUnlock()
	if err != nil {
		return err
	}
	return writeFileAtomic(s.path, b, s.mode)
}

// oldLook: until 29 Dec 2026 High contrast was a third theme beside Paper and Ink; it is the
// fifth step of the contrast now. Kept settings, a backup, the lab and a Store app may say so.
func oldLook(patch map[string]any) {
	if patch["theme"] == "contrast" {
		patch["theme"], patch["contrast"] = "paper", 5.0
	}
}

// The smallest and largest a number may be, as Settings offers it.
var settingLimits = map[string][2]float64{"textScale": {0.8, 1.4}, "homeColumns": {3, 6}, "contrast": {1, 5}}

// sameKind takes out of src every value of another kind than the default's (a
// word where a number belongs, a list where a page of settings does), and
// brings a number back into its limits. A file changed by hand, or written by
// another version, with "textScale": 99 left Home and Settings empty, so only
// editing the file helped (24 Dec 2026). null stays: it means "as at first".
func sameKind(src, like map[string]any, at string) {
	for k, v := range src {
		def, known := like[k]
		if lim, ok := settingLimits[at+k]; ok {
			if n, ok := v.(float64); ok {
				src[k] = min(max(n, lim[0]), lim[1])
			}
		}
		if !known || def == nil || v == nil {
			continue
		}
		if kindOf(v) != kindOf(def) {
			log.Printf("setting %s: %.60v is not what belongs there; left out", at+k, v)
			delete(src, k)
			continue
		}
		if sm, ok := v.(map[string]any); ok {
			sameKind(sm, def.(map[string]any), at+k+".")
		}
	}
}

func kindOf(v any) string {
	switch v.(type) {
	case map[string]any:
		return "object"
	case string:
		return "text"
	case bool:
		return "switch"
	case float64, float32, int, int64:
		return "number"
	}
	return "list" // []any, []string
}

func deepMerge(dst, src map[string]any) {
	for k, v := range src {
		if sm, ok := v.(map[string]any); ok {
			if dm, ok := dst[k].(map[string]any); ok {
				deepMerge(dm, sm)
				continue
			}
		}
		if v == nil {
			delete(dst, k)
		} else {
			// (a copy: src goes out as an event as well, and pages read it while
			// the next change is written into dst)
			dst[k] = ownCopy(v)
		}
	}
}

// writeFileAtomic avoids half-written files if the Kindle dies mid-write.
func writeFileAtomic(path string, b []byte, mode os.FileMode) error {
	t0 := time.Now()
	defer func() { // (a page gives up after 30 s: the log says then what it waited for)
		if d := time.Since(t0); d > 3*time.Second {
			log.Printf("slow storage: %s (%d bytes) took %.1f s to write", filepath.Base(path), len(b), d.Seconds())
		}
	}()
	if err := os.MkdirAll(filepath.Dir(path), 0o755); err != nil {
		return err
	}
	tmp := path + ".tmp"
	f, err := os.OpenFile(tmp, os.O_WRONLY|os.O_CREATE|os.O_TRUNC, mode)
	if err != nil {
		return err
	}
	if _, err := f.Write(b); err != nil {
		f.Close()
		return err
	}
	// flush to the flash before the rename, so a power cut can't leave an
	// empty file behind
	if err := f.Sync(); err != nil {
		f.Close()
		return err
	}
	if err := f.Close(); err != nil {
		return err
	}
	// On Windows (the simulator) a rename fails while another reader has the
	// file open, which a kv read without the lock may do; try a little longer.
	// On the Kindle (Linux) the first rename always works.
	err = os.Rename(tmp, path)
	for i := 0; err != nil && i < 20 && runtime.GOOS == "windows"; i++ {
		time.Sleep(10 * time.Millisecond)
		err = os.Rename(tmp, path)
	}
	return err
}

// KVStore gives every app its own folder of JSON values: data/<app>/<key>.json
type KVStore struct {
	dir string
	mu  sync.Mutex
	ok  map[string]string // files read whole before: their size and time
}

func NewKVStore(dir string) *KVStore { return &KVStore{dir: dir, ok: map[string]string{}} }

// errAway: KindleOS's own folder isn't there. The Kindle is connected to a
// computer as a drive, or its storage came loose: nothing is empty, and
// nothing may be written, because it would land beside the real one.
var errAway = errors.New("the Kindle’s storage is away (is it connected to a computer?)")

func (s *KVStore) away() bool { return folderAway(filepath.Dir(s.dir)) }

// folderAway: none of KindleOS's own folders is there (one alone may have been
// deleted over USB: it is made again).
func folderAway(root string) bool {
	for _, d := range []string{"config", "data", "ui", "bin"} {
		if _, err := os.Stat(filepath.Join(root, d)); !os.IsNotExist(err) {
			return false
		}
	}
	return true
}

// whole: is it JSON from end to end? One a power cut left half written is put
// beside it (.corrupt), or the next save would end it for good. A file that
// was whole is not read through again until it changes.
func (s *KVStore) whole(f string, b []byte) bool {
	fi, err := os.Stat(f)
	if err != nil {
		return json.Valid(b)
	}
	stamp := fi.ModTime().String() + "/" + strconv.Itoa(len(b))
	s.mu.Lock()
	defer s.mu.Unlock()
	if s.ok[f] == stamp {
		return true
	}
	if json.Valid(b) {
		s.ok[f] = stamp
		return true
	}
	to := f + ".corrupt"
	if _, err := os.Stat(to); err == nil {
		to = f + "." + time.Now().Format("20060102-150405") + ".corrupt"
	}
	log.Printf("%s is damaged; moved to %s", f, to)
	_ = os.Rename(f, to)
	return false
}

func (s *KVStore) file(app, key string) (string, error) {
	if !validID(app) || !validID(key) {
		return "", errors.New("invalid app or key name")
	}
	return filepath.Join(s.dir, app, key+".json"), nil
}

func (s *KVStore) Get(app, key string) (json.RawMessage, error) {
	f, err := s.file(app, key)
	if err != nil {
		return nil, err
	}
	b, err := os.ReadFile(f)
	if err != nil { // being written just now (Windows doesn't let one read in that moment): once more, after it
		s.mu.Lock()
		b, err = os.ReadFile(f)
		s.mu.Unlock()
	}
	if os.IsNotExist(err) {
		if s.away() {
			return nil, errAway
		}
		return json.RawMessage("null"), nil
	}
	if err == nil && !s.whole(f, b) {
		return json.RawMessage("null"), nil
	}
	return b, err
}

// GetInto decodes a value (used by the lockscreen to read tasks/events).
func (s *KVStore) GetInto(app, key string, v any) error {
	b, err := s.Get(app, key)
	if err != nil {
		return err
	}
	return json.Unmarshal(b, v)
}

func (s *KVStore) Put(app, key string, v json.RawMessage) error {
	f, err := s.file(app, key)
	if err != nil {
		return err
	}
	if !json.Valid(v) {
		return errors.New("value is not valid JSON")
	}
	if s.away() {
		return errAway
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	return writeFileAtomic(f, v, 0o644)
}

// PutIf writes v only while the value is still what was read before (was). For whoever reads, judges
// and writes back while a page may write the same key: false says that somebody else was first.
func (s *KVStore) PutIf(app, key string, was, v json.RawMessage) (bool, error) {
	f, err := s.file(app, key)
	if err != nil {
		return false, err
	}
	if !json.Valid(v) {
		return false, errors.New("value is not valid JSON")
	}
	if s.away() {
		return false, errAway
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	b, err := os.ReadFile(f)
	if os.IsNotExist(err) {
		b, err = []byte("null"), nil // (as Get says it)
	}
	if err != nil || !bytes.Equal(b, was) {
		return false, err
	}
	return true, writeFileAtomic(f, v, 0o644)
}

func (s *KVStore) Delete(app, key string) error {
	f, err := s.file(app, key)
	if err != nil {
		return err
	}
	err = os.Remove(f)
	if os.IsNotExist(err) {
		return nil
	}
	return err
}

func (s *KVStore) Keys(app string) ([]string, error) {
	if !validID(app) {
		return nil, errors.New("invalid app name")
	}
	ents, err := os.ReadDir(filepath.Join(s.dir, app))
	if os.IsNotExist(err) {
		return []string{}, nil
	}
	keys := []string{}
	for _, e := range ents {
		if n := e.Name(); strings.HasSuffix(n, ".json") {
			keys = append(keys, strings.TrimSuffix(n, ".json"))
		}
	}
	sort.Strings(keys)
	return keys, err
}

func (s *KVStore) DropApp(app string) error {
	if !validID(app) {
		return errors.New("invalid app name")
	}
	return os.RemoveAll(filepath.Join(s.dir, app))
}

func (k *Kernel) dataRoutes(mux *routeMux) {
	mux.HandleFunc("/api/settings", func(w http.ResponseWriter, r *http.Request) {
		switch r.Method {
		case http.MethodGet:
			writeJSON(w, k.Settings.All())
		case http.MethodPost, http.MethodPut:
			var patch map[string]any
			if err := readJSON(r, &patch); err != nil {
				writeErr(w, 400, err)
				return
			}
			if _, ok := patch["kids"]; ok && k.kidsOn() {
				writeErr(w, 403, errors.New("the Kids profile is changed with its PIN"))
				return
			}
			// App lock is changed with its PIN only (/api/applock): a patch
			// (a whole settings object put back, say) can't touch it
			delete(patch, "appLock")
			if err := k.Settings.Merge(patch); err != nil {
				writeErr(w, 500, err)
				return
			}
			// the shell that saved it skips its own (?from=, its page's id):
			// with its saves queued, an older one's echo put an old value back
			if from := r.URL.Query().Get("from"); from != "" {
				ev := make(map[string]any, len(patch)+1)
				for key, v := range patch {
					ev[key] = v
				}
				ev["_from"] = from
				k.Events.Publish("settings", ev)
			} else {
				k.Events.Publish("settings", patch)
			}
			k.Notify.Poke()
			if _, ok := patch["nightLight"]; ok {
				k.Night.Poke()
			}
			if _, ok := patch["location"]; ok {
				k.Night.Poke()
			}
			if _, ok := patch["standby"]; ok {
				k.pokeStandby()
			}
			if _, ok := patch["timezone"]; ok && k.Feeds != nil {
				go k.Feeds.Rebuild() // subscribed events move to the new zone
			}
			writeJSON(w, k.Settings.All())
		default:
			writeErr(w, 405, errors.New("method not allowed"))
		}
	})
	mux.HandleFunc("/api/settings/reset", func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodPost {
			writeErr(w, 405, errors.New("POST only"))
			return
		}
		// App lock stays: it is changed with its PIN only
		lock := k.Settings.Get("appLock")
		k.Settings.mu.Lock()
		k.Settings.data = DefaultSettings()
		if lock != nil {
			k.Settings.data["appLock"] = lock
		}
		k.Settings.mu.Unlock()
		_ = k.Settings.save()
		writeJSON(w, k.Settings.All())
	})

	// Secrets can be written and checked, never read back by the UI.
	mux.HandleFunc("/api/secrets/", func(w http.ResponseWriter, r *http.Request) {
		name := strings.TrimPrefix(r.URL.Path, "/api/secrets/")
		if !validID(name) {
			writeErr(w, 400, errors.New("invalid secret name"))
			return
		}
		switch r.Method {
		case http.MethodGet:
			v, _ := k.Secrets.Get(name).(string)
			writeJSON(w, map[string]any{"set": v != "", "hint": hint(v)})
		case http.MethodPut, http.MethodPost:
			var in struct{ Value string }
			if err := readJSON(r, &in); err != nil {
				writeErr(w, 400, err)
				return
			}
			var v any = strings.TrimSpace(in.Value)
			if in.Value == "" {
				v = nil
			}
			if err := k.Secrets.Set(name, v); err != nil {
				writeErr(w, 500, err)
				return
			}
			writeJSON(w, map[string]any{"set": v != nil})
		case http.MethodDelete:
			_ = k.Secrets.Set(name, nil)
			writeJSON(w, map[string]any{"set": false})
		}
	})

	// /api/kv/<app>            GET → list keys
	// /api/kv/<app>/<key>      GET | PUT | DELETE
	mux.HandleFunc("/api/kv/", func(w http.ResponseWriter, r *http.Request) {
		parts := strings.SplitN(strings.TrimPrefix(r.URL.Path, "/api/kv/"), "/", 2)
		app := parts[0]
		if len(parts) == 1 || parts[1] == "" {
			keys, err := k.KV.Keys(app)
			if err != nil {
				writeErr(w, 400, err)
				return
			}
			writeJSON(w, keys)
			return
		}
		key := parts[1]
		switch r.Method {
		case http.MethodGet:
			v, err := k.KV.Get(app, key)
			if err != nil {
				writeErr(w, 400, err)
				return
			}
			w.Header().Set("Content-Type", "application/json")
			w.Header().Set("Cache-Control", "no-store")
			_, _ = w.Write(v)
		case http.MethodPut, http.MethodPost:
			var raw json.RawMessage
			if err := readJSON(r, &raw); err != nil {
				writeErr(w, 400, err)
				return
			}
			if err := k.KV.Put(app, key, raw); err != nil {
				writeErr(w, 400, err)
				return
			}
			k.Events.Publish("kv", map[string]string{"app": app, "key": key})
			if habitSourceKeys[app+"/"+key] {
				k.HabitsAuto() // a habit that ticks itself (habits_auto.go)
			}
			if (app == "notes" && key == "items") || (app == "todo" && key == "items") {
				k.MdSync.Soon() // the Markdown folder follows (mdsync.go)
			}
			if app == "todo" && key == "items" {
				k.Share.Soon() // and a list shared with another Kindle (share.go)
			}
			if notifyApps[app] {
				k.Notify.Poke()
			}
			if app == "clock" && key == "alarms" {
				k.Alarms.Poke()
			}
			writeJSON(w, map[string]bool{"ok": true})
		case http.MethodDelete:
			if err := k.KV.Delete(app, key); err != nil {
				writeErr(w, 400, err)
				return
			}
			if notifyApps[app] {
				k.Notify.Poke()
			}
			writeJSON(w, map[string]bool{"ok": true})
		}
	})
}

func hint(v string) string {
	if len(v) < 8 {
		return ""
	}
	return v[:4] + "…" + v[len(v)-4:]
}

// ---- Event bus: long-polling, because the Kindle browser may lack EventSource.

type Event struct {
	ID   int64  `json:"id"`
	Type string `json:"type"`
	Data any    `json:"data"`
	At   int64  `json:"at"`
}

type EventBus struct {
	mu     sync.Mutex
	cond   *sync.Cond
	next   int64
	recent []Event
}

// The numbers go on from the time, so they only grow, across a restart of
// kosd too: a shell that asks the new one for what came after the old one's
// last event gets what is new. Counted from 1 again it waited 25 s for a
// number that was long gone, and never heard what happened meanwhile.
func NewEventBus() *EventBus {
	b := &EventBus{next: time.Now().UnixMilli()}
	b.cond = sync.NewCond(&b.mu)
	return b
}

func (b *EventBus) Publish(typ string, data any) {
	b.mu.Lock()
	b.recent = append(b.recent, Event{ID: b.next, Type: typ, Data: data, At: time.Now().Unix()})
	b.next++
	if len(b.recent) > 100 {
		b.recent = b.recent[len(b.recent)-100:]
	}
	b.mu.Unlock()
	b.cond.Broadcast()
}

// Handle: GET /api/events?since=N waits up to 25 s for events newer than N.
func (b *EventBus) Handle(w http.ResponseWriter, r *http.Request) {
	var since int64
	if v := r.URL.Query().Get("since"); v != "" {
		_ = json.Unmarshal([]byte(v), &since)
	}
	deadline := time.Now().Add(25 * time.Second)
	timer := time.AfterFunc(25*time.Second, func() { b.cond.Broadcast() })
	defer timer.Stop()

	b.mu.Lock()
	if since == 0 {
		cur := b.next - 1
		b.mu.Unlock()
		writeJSON(w, map[string]any{"last": cur, "events": []Event{}})
		return
	}
	if since >= b.next {
		// The clock went back and kosd started anew: the page asks for what
		// comes after a number it won't reach for a long time. All there is is
		// new to it.
		since = b.next - 1 - int64(len(b.recent))
	}
	for {
		out := []Event{}
		for _, e := range b.recent {
			if e.ID > since {
				out = append(out, e)
			}
		}
		if len(out) > 0 || time.Now().After(deadline) || r.Context().Err() != nil {
			last := b.next - 1
			b.mu.Unlock()
			writeJSON(w, map[string]any{"last": last, "events": out})
			return
		}
		b.cond.Wait()
	}
}
