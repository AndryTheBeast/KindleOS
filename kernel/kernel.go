package main

import (
	"context"
	"crypto/rand"
	"crypto/subtle"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"log"
	"net/http"
	"os"
	"path/filepath"
	"runtime/debug"
	"strings"
	"sync"
	"sync/atomic"
	"syscall"
	"time"
)

// Kernel ties the subsystems together.
type Kernel struct {
	Root        string
	Sim         bool
	finder      bridgeFinder // looks for kosbridge when its address changes (bridgefind.go)
	findInSim   bool         // tests: "Try again" looks for it in the simulator too
	pc          pcLine       // the owner's computer: who it is, when it last answered (computer.go)
	looker      bridgeLook   // looks for a computer to pair with (bridgelook.go)
	online      lockOnline   // new data while locked (lockonline.go)
	hang        hangWatch    // the shell's last poll, to notice it hanging (hangwatch.go)
	mem         memWatch     // the page's memory (memwatch.go)
	popups      popups       // Amazon's, held back while the browser starts again (popup.go)
	Dev         Device
	Settings    *JSONStore // user preferences (theme, lockscreen, location…)
	Secrets     *JSONStore // API keys, stored with mode 0600, never sent back to the UI
	kids        kidsGate   // wrong-PIN counter of the Kids profile (kids.go)
	appLock     kidsGate   // wrong-PIN counter of App lock (applock.go)
	awakeMu     sync.Mutex // who holds the Kindle awake (standby.go)
	awake       awakeHolds
	standbyPoke chan struct{}
	cook        cookAwake         // Cooking keeps the screen on (recipe.go)
	routePaths  []string          // every path on the main listener (routes.go, for the self-test)
	routes      *routeMux         // the main listener's routes, with hit counts
	uiDir       string            // the shell's folder; a self-test sandbox serves the real one
	dropAddr    string            // the simulator's Receive address (a sandbox gets its own port)
	shareAddr   string            // the simulator's shared-lists listener (a sandbox gets its own port)
	selftest    selfTest          // the self-test sandbox and device checks (selftest.go)
	ext         map[string]string // outside services moved to local fixtures (a self-test sandbox only)

	stickyPaused atomic.Bool // the user left to the stock UI on purpose (sticky.go)
	KV           *KVStore    // per-app key/value storage
	Store        *AppStore
	Weather      *Weather
	AI           *AI
	Door         *aiDoor    // the one door to an AI, for every feature (aidoor.go)
	Tiny         *tinyAI    // the Kindle's own AI: understanding here, the rest in a helper (tinyai.go)
	Pet          *petKeeper // the Companion: what the clock made of it since the last look (pet.go)
	Events       *EventBus
	Lock         *Lockscreen
	Reading      *Reading                                                         // books in progress, streaks, time to finish
	Feeds        *Feeds                                                           // calendar subscriptions (ICS)
	News         *News                                                            // the sites followed and their articles
	Drop         *Drop                                                            // the LAN "Send to Kindle" page, while Receive is open
	Highlights   *Highlights                                                      // My Clippings.txt, review, the daily highlight
	Cards        *Flashcards                                                      // Flashcards' decks and their review
	HA           *homeAssistant                                                   // Home Assistant, for the Wall dashboard
	DevApp       *devApps                                                         // an app served live by kosbridge dev
	MdSync       *mdSync                                                          // notes and tasks with a Markdown folder, through kosbridge
	Share        *Shares                                                          // To-Do lists shared with another Kindle (share.go)
	Peers        *Peers                                                           // known Kindles: Beam without a PIN (peers.go)
	Pusher       *backupPusher                                                    // copies backups to WebDAV or a private GitHub repo
	Power        *Power                                                           // battery history and battery saver
	Notify       *Notify                                                          // the notifications list (notify.go)
	Alarms       *Alarms                                                          // Clock's alarms and their sunrise (alarm.go)
	Finger       *fingerWatch                                                     // the touch panel, for when the Kindle's own screen server goes deaf (finger.go)
	Night        *NightLight                                                      // night light and wind-down (nightlight.go)
	Lab          *Lab                                                             // remote testing from the paired computer (lab.go)
	Update       *Updater                                                         // KindleOS updates itself (update.go)
	Reports      *Reports                                                         // bugs and ideas, sent to its developer (report.go)
	swapMu       sync.Mutex                                                       // one build put in place at a time (swap.go)
	WikiPacks    *WikiPacks                                                       // offline Wikipedia packs (wikipack.go)
	wikiFlying   wikiFlights                                                      // articles being fetched (wiki.go)
	rates        ratesKeeper                                                      // exchange rates (rates.go)
	Dicts        *Dicts                                                           // dictionaries (dict.go)
	downloads    atomic.Int32                                                     // packs being downloaded (packfetch.go)
	Backgrounds  *Backgrounds                                                     // pictures for the lock screen (backgrounds.go)
	reload       reloadWatch                                                      // which shell said hello last (reload.go)
	lockPic      lockPicture                                                      // the Kindle's own lock picture, put away (lockpic.go)
	Bluetooth    *Bluetooth                                                       // headphones and speakers, through Amazon's own service (bluetooth.go)
	Stock        *Stock                                                           // Amazon's programs, stopped to free memory (stock.go)
	KO           *KOReader                                                        // books opened in KOReader (koreader.go)
	Folder       *pcFolder                                                        // the folder on the computer (pcfolder.go)
	Books        *Books                                                           // our own book reader (book.go)
	shelf        bookShelfKept                                                    // the Library's list as it was found last (bookfolders.go)
	BookMetas    *BookMetas                                                       // what the books are called (bookmeta.go)
	Web          *Web                                                             // our own browser (web.go)
	boot         bootTries                                                        // KindleOS runs well since the Kindle started (boot.go)
	eye          paceEye                                                          // the tests' own screen to look at (pace.go),
	touchFor     func(pts [][2]float64, d time.Duration, down, up paceMark) error // and their own finger
	Token        string                                                           // required on /api calls (header X-KOS-Token or ?token=)

	mu sync.Mutex
}

func NewKernel(root string, sim bool) (*Kernel, error) {
	for _, d := range []string{"ui", "apps", "data", "config", "cache", "logs"} {
		if err := os.MkdirAll(filepath.Join(root, d), 0o755); err != nil {
			return nil, err
		}
	}
	k := &Kernel{Root: root, Sim: sim, Events: NewEventBus()}
	if sim {
		k.Dev = NewSimDevice()
	} else {
		k.Dev = NewKindleDevice(root)
	}
	var err error
	if k.Settings, err = OpenJSONStore(filepath.Join(root, "config", "settings.json"), 0o644, DefaultSettings()); err != nil {
		return nil, err
	}
	if k.Secrets, err = OpenJSONStore(filepath.Join(root, "config", "secrets.json"), 0o600, map[string]any{}); err != nil {
		return nil, err
	}
	k.KV = NewKVStore(filepath.Join(root, "data"))
	k.Store = NewAppStore(k)
	k.Weather = NewWeather(k)
	k.AI = NewAI(k)
	k.Door = newAIDoor(k, k.AI)
	k.Tiny = newTinyAI(k)
	k.Pet = newPet(k)
	k.AI.modernise()
	k.Lock = NewLockscreen(k)
	k.Finger = newFingerWatch(k)
	k.Pusher = newBackupPusher(k)
	k.Reading = NewReading(k)
	k.Highlights = NewHighlights(k)
	k.Cards = &Flashcards{k: k}
	k.HA = newHomeAssistant(k)
	k.DevApp = &devApps{k: k}
	k.MdSync = &mdSync{k: k}
	k.Folder = newPCFolder(k)
	k.Share = NewShares(k)
	k.Peers = NewPeers(k)
	k.Drop = NewDrop(k)
	k.Feeds = NewFeeds(k)
	k.News = NewNews(k)
	k.Power = NewPower(k)
	k.Notify = NewNotify(k)
	k.Alarms = NewAlarms(k)
	k.Night = NewNightLight(k)
	k.Lab = NewLab(k)
	k.Update = NewUpdater(k)
	k.Reports = NewReports(k)
	k.WikiPacks = NewWikiPacks(k)
	k.Dicts = NewDicts(k)
	k.Backgrounds = NewBackgrounds(k)
	k.Stock = NewStock(k)
	k.Bluetooth = newBluetooth(k)
	k.KO = NewKOReader(k)
	k.Books = NewBooks(k)
	k.BookMetas = NewBookMetas(k)
	k.Web = NewWeb(k)
	k.standbyPoke = make(chan struct{}, 1)
	if !sim {
		// The token is created once and kept, so start.sh can hand it to the
		// shell (ui/token.js) even after kosd restarts.
		if b, err := os.ReadFile(filepath.Join(root, "config", "token")); err == nil && len(strings.TrimSpace(string(b))) >= 32 {
			k.Token = strings.TrimSpace(string(b))
		} else {
			k.Token = newToken()
		}
		// Only pages on the Kindle's own disk can read this file, so web pages
		// opened in the browser can't drive the kernel.
		js := []byte("window.KOS_TOKEN=\"" + k.Token + "\";\n")
		_ = os.WriteFile(filepath.Join(root, "config", "token"), []byte(k.Token), 0o600)
		for _, dir := range []string{filepath.Join(root, "ui"), "/var/local/mesquite/kindleos"} {
			if st, err := os.Stat(dir); err == nil && st.IsDir() {
				_ = os.WriteFile(filepath.Join(dir, "token.js"), js, 0o644)
			}
		}
	}
	return k, nil
}

// endpoint is the base URL of an outside service: the real one, or a local
// fixture inside a self-test sandbox.
func (k *Kernel) endpoint(name, def string) string {
	if u := k.ext[name]; u != "" {
		return u
	}
	return def
}

// ui is the folder the shell is served from.
func (k *Kernel) ui() string {
	if k.uiDir != "" {
		return k.uiDir
	}
	return filepath.Join(k.Root, "ui")
}

func newToken() string {
	b := make([]byte, 18)
	_, _ = rand.Read(b)
	return hex.EncodeToString(b)
}

// Start launches background workers (power events, battery polling). Each
// runs under keep: a panic in one is logged and that worker starts again,
// instead of taking kosd (and every screen with it) down. On the device a nil
// map in the reading log did exactly that, 3 minutes after every start
// (2026-12-17).
func (k *Kernel) Start() {
	go keep("library", k.forgetOtherBook)
	go keep("lockscreen", k.Lock.Run)
	go keep("reading", k.Reading.Run)
	go keep("calendar feeds", k.Feeds.Run)
	go keep("news", k.News.Run)
	go keep("status", k.pollSystem)
	go keep("stay on top", k.runSticky)
	go keep("auto backup", k.runAutoBackup)
	go keep("battery saver", k.Power.Run)
	go keep("notifications", k.Notify.Run)
	go keep("live apps", k.DevApp.Run)
	go keep("markdown sync", k.MdSync.Run)
	go keep("computer's folder", func() { k.Folder.Run(context.Background()) })
	go keep("shared lists", k.Share.Run)
	go keep("alarms", k.Alarms.Run)
	go keep("night light", k.Night.Run)
	go keep("lab", k.Lab.Run)
	go keep("updates", k.Update.Run)
	go keep("reports", k.Reports.Run)
	go keep("free memory", k.Stock.Run)
	go keep("what can wait", k.Door.waitLoop) // questions kept for the computer, and the morning line
	go k.KO.Adopt()
	go keep("boot count", k.bootWatch)
	if !k.Sim {
		go keep("full screen", k.runFullScreen) // the Kindle's bar paused while KindleOS is open
		go k.popupsStart()
		go keep("crash watch", k.runCrashWatch) // KindleOS back after its browser crashes
		go keep("hang watch", k.runHangWatch)   // ...and after it hangs
		go keep("page memory", k.runMemWatch)   // ...and before it fills the Kindle's memory
		go keep("the glass", k.Finger.Run)      // ...and touches, when the screen server takes none
	}
	go keep("standby", func() { k.runStandby(context.Background()) })
}

// keepPause is how long keep waits before starting a worker that panicked.
var keepPause = 30 * time.Second

// keep runs fn; if it panics, the panic and its stack go to kosd.log and fn
// starts again after keepPause. A worker that returns normally is done.
func keep(name string, fn func()) {
	for {
		crashed := func() (crashed bool) {
			defer func() {
				if v := recover(); v != nil {
					log.Printf("%s: panic: %v (restarting in %s)\n%s", name, v, keepPause, debug.Stack())
					crashed = true
				}
			}()
			fn()
			return false
		}()
		if !crashed {
			return
		}
		time.Sleep(keepPause)
	}
}

// pollSystem pushes battery/Wi-Fi changes to the UI as events, so the status
// bar only redraws when something actually changed (fewer E-Ink refreshes).
func (k *Kernel) pollSystem() {
	var last string
	for {
		last = k.publishStatus(last)
		// every 30 s, or as soon as the cable goes in or out: that is a read of
		// a few small files, where the status itself asks several programs
		if waitPower(powerKey, 30*time.Second, 2*time.Second) {
			time.Sleep(1500 * time.Millisecond) // powerd hears of it a moment later
		}
	}
}

// powerKey: the state of the Kindle's power supplies ("" in the simulator).
func powerKey() string {
	b, _ := json.Marshal(powerSupplyFacts())
	return string(b)
}

// waitPower waits for total, looking at key every step, and returns early
// (true) when it changed.
func waitPower(key func() string, total, step time.Duration) bool {
	was := key()
	for end := time.Now().Add(total); time.Now().Before(end); {
		time.Sleep(step)
		if key() != was {
			return true
		}
	}
	return false
}

// statusSettles is when statusSoon looks again (a test shortens it).
var statusSettles = []time.Duration{2 * time.Second, 4 * time.Second, 8 * time.Second}

// statusSoon: a change somebody asked for (Wi-Fi off or on) is announced at
// once, and again while the Kindle settles (joining a network takes its
// seconds), instead of at pollSystem's next half-minute look: the bar and
// Settings › Wi-Fi showed the old state until then, the switch still "on"
// over a Wi-Fi that was off (26 Dec 2026).
func (k *Kernel) statusSoon() {
	s := k.Dev.Status()
	k.Events.Publish("system", s)
	last, _ := json.Marshal(s)
	go func() {
		for _, d := range statusSettles {
			time.Sleep(d)
			s := k.Dev.Status()
			if b, _ := json.Marshal(s); string(b) != string(last) {
				k.Events.Publish("system", s)
				last = b
			}
		}
	}()
}

// publishStatus sends the device status as a "system" event if it changed
// since last (the JSON it returns).
func (k *Kernel) publishStatus(last string) string {
	s := k.Dev.Status()
	b, _ := json.Marshal(s)
	if string(b) != last {
		k.Events.Publish("system", s)
	}
	k.ratesSeen(s.Online)
	return string(b)
}

func (k *Kernel) Routes() http.Handler {
	mux := newRouteMux()

	// Static: the shell and installed apps.
	if k.Sim {
		// The simulator needs no token; answer the shell's <script src="token.js">
		// with an empty one instead of a 404.
		mux.HandleFunc("/token.js", func(w http.ResponseWriter, r *http.Request) {
			w.Header().Set("Content-Type", "application/javascript")
			_, _ = w.Write([]byte("window.KOS_TOKEN = '';\n"))
		})
	}
	mux.HandleFunc("/api/manual", k.manualRoute)
	k.KO.routes(mux)
	k.Books.routes(mux)
	k.Web.routes(mux)
	k.News.routes(mux)
	mux.Handle("/", noCache(http.FileServer(http.Dir(k.ui()))))
	mux.Handle("/apps/", noCache(http.StripPrefix("/apps/", http.FileServer(http.Dir(filepath.Join(k.Root, "apps"))))))

	mux.HandleFunc("/api/ping", func(w http.ResponseWriter, r *http.Request) {
		writeJSON(w, map[string]any{"ok": true, "version": Version, "build": k.build(), "sim": k.Sim, "time": time.Now().Unix(),
			"shell": k.reload.last()})
	})
	k.systemRoutes(mux)
	k.dataRoutes(mux)
	k.backupRoutes(mux)
	k.Store.Routes(mux)
	k.Weather.Routes(mux)
	k.AI.Routes(mux)
	k.askRoutes(mux, k.AI)
	k.Door.routes(mux)
	k.Tiny.routes(mux)
	k.Pet.routes(mux)
	k.Reports.routes(mux)
	k.claudeRoutes(mux)
	k.computerRoutes(mux)
	k.fsRoutes(mux)
	k.netRoutes(mux)
	k.Lock.Routes(mux)
	k.backupPushRoutes(mux)
	k.readingRoutes(mux)
	k.highlightRoutes(mux)
	k.highlightSendRoutes(mux)
	k.dropRoutes(mux)
	k.feedRoutes(mux)
	k.chessRoutes(mux)
	k.stickyRoutes(mux)
	k.fingerRoutes(mux)
	k.reloadRoutes(mux)
	k.memRoutes(mux)
	k.stockRoutes(mux)
	k.bootRoutes(mux)
	k.powerRoutes(mux)
	k.screenshotRoutes(mux)
	k.kidsRoutes(mux)
	k.appLockRoutes(mux)
	k.alarmRoutes(mux)
	k.nightRoutes(mux)
	k.standbyRoutes(mux)
	k.walletRoutes(mux)
	k.cookRoutes(mux)
	k.wikiRoutes(mux)
	k.ratesRoutes(mux)
	k.wikiPackRoutes(mux)
	k.dictRoutes(mux)
	k.Backgrounds.Routes(mux)
	k.cardRoutes(mux)
	k.habitRoutes(mux)
	k.haRoutes(mux)
	k.devRoutes(mux)
	k.labRoutes(mux)
	k.updateRoutes(mux)
	k.mdsyncRoutes(mux)
	k.Folder.routes(mux)
	k.userRoutes(mux)
	k.beamRoutes(mux)
	k.peerRoutes(mux)
	k.shareRoutes(mux)
	k.wifiShareRoutes(mux)
	k.bluetoothRoutes(mux)
	k.simBluetoothRoutes(mux)
	k.notifyRoutes(mux)
	mux.HandleFunc("/api/events", func(w http.ResponseWriter, r *http.Request) {
		k.shellPolled()
		k.Events.Handle(w, r)
	})

	k.selftestRoutes(mux)
	k.routePaths = mux.Paths()
	k.routes = mux
	return logRequests(k.guard(mux))
}

// guard adds CORS for the file:// shell and checks the session token.
func (k *Kernel) guard(h http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if o := r.Header.Get("Origin"); o != "" {
			w.Header().Set("Access-Control-Allow-Origin", o)
			w.Header().Set("Access-Control-Allow-Headers", "Content-Type, X-KOS-Token")
			w.Header().Set("Access-Control-Allow-Methods", "GET, POST, PUT, DELETE, OPTIONS")
		}
		if r.Method == http.MethodOptions {
			w.WriteHeader(204)
			return
		}
		if k.Token != "" && strings.HasPrefix(r.URL.Path, "/api/") && r.URL.Path != "/api/ping" {
			t := r.Header.Get("X-KOS-Token")
			if t == "" {
				t = r.URL.Query().Get("token")
			}
			if subtle.ConstantTimeCompare([]byte(t), []byte(k.Token)) != 1 {
				writeErr(w, 401, errors.New("missing or wrong KindleOS token"))
				return
			}
		}
		if kidsBlocked(r) && k.kidsOn() {
			writeErr(w, 403, errors.New("not available in the Kids profile"))
			return
		}
		h.ServeHTTP(w, r)
	})
}

// ---- HTTP helpers ----

func writeJSON(w http.ResponseWriter, v any) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.Header().Set("Cache-Control", "no-store")
	_ = json.NewEncoder(w).Encode(v)
}

func writeErr(w http.ResponseWriter, code int, err error) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.WriteHeader(code)
	m := map[string]any{"error": inWords(err)}
	var no saidNo
	if errors.As(err, &no) {
		m["refused"] = no.status
	}
	_ = json.NewEncoder(w).Encode(m)
}

// saidNo: a server was reached and gave an error's number. In words, since
// "answered 429" tells nobody anything; and writeErr passes the number on as
// "refused", so that a page does not show this as being offline.
type saidNo struct {
	who    string
	status int
}

func (e saidNo) Error() string {
	switch {
	case e.status == http.StatusTooManyRequests:
		return e.who + " has had too many questions for now. Try again in a few minutes."
	case e.status == http.StatusUnauthorized || e.status == http.StatusForbidden:
		return fmt.Sprintf("%s answered with error %d: it doesn’t let this Kindle in.", e.who, e.status)
	case e.status == http.StatusNotFound || e.status == http.StatusGone:
		return fmt.Sprintf("%s answered with error %d: there is no such page.", e.who, e.status)
	}
	return fmt.Sprintf("%s answered with error %d. Try again later.", e.who, e.status)
}

// wall is now by the clock on the wall and nothing else. Between two plain
// time.Now() Go counts with a clock that stands still while the Kindle sleeps:
// a forecast fetched at 23:00 was "minutes old" at 7:00, and a wake-up that had
// come still lay ahead. Moments that are kept while it may sleep are taken here.
func wall() time.Time { return time.Now().Round(0) }

// ageOf is how long ago t was, by the clock on the wall. A mark from the future
// (the clock was ahead when it was made) counts as very old: or nothing would
// be fetched or backed up again until that day comes.
func ageOf(t time.Time) time.Duration {
	d := wall().Sub(t.Round(0))
	if d < -time.Hour {
		return 100 * 365 * 24 * time.Hour
	}
	return d
}

// inWords says what went wrong with a file as a person would: the system's own
// line ("mkdir /mnt/us/…: file name too long") with its whole path stood in a
// dialog (24 Dec 2026).
func inWords(err error) string {
	var pe *os.PathError
	var le *os.LinkError
	var own, why error
	switch {
	case errors.As(err, &pe):
		own, why = pe, pe.Err
	case errors.As(err, &le):
		own, why = le, le.Err
	default:
		return err.Error()
	}
	say := why.Error()
	switch {
	case errors.Is(why, os.ErrNotExist):
		say = "it isn’t there any more"
	case errors.Is(why, os.ErrExist):
		say = "there is one with that name already"
	case errors.Is(why, os.ErrPermission), errors.Is(why, syscall.EROFS):
		say = "the Kindle doesn’t allow it"
	case errors.Is(why, syscall.ENOSPC):
		say = "the Kindle is full"
	case errors.Is(why, syscall.ENAMETOOLONG):
		say = "that name is too long"
	}
	return strings.Replace(err.Error(), own.Error(), say, 1)
}

func readJSON(r *http.Request, v any) error {
	b, err := io.ReadAll(io.LimitReader(r.Body, 8<<20+1))
	if err != nil {
		return err
	}
	if len(b) > 8<<20 {
		return errors.New("that is too much to keep in one place (8 MB at most)")
	}
	if len(b) == 0 {
		return errors.New("empty body")
	}
	return json.Unmarshal(b, v)
}

func noCache(h http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Cache-Control", "no-cache")
		h.ServeHTTP(w, r)
	})
}

func logRequests(h http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if strings.HasPrefix(r.URL.Path, "/api/") && r.URL.Path != "/api/events" {
			log.Printf("%s %s", r.Method, r.URL.Path)
		}
		h.ServeHTTP(w, r)
	})
}

// validID accepts app ids like "com.andry.sudoku" or "notes".
func validID(id string) bool {
	if id == "" || len(id) > 80 {
		return false
	}
	for _, c := range id {
		if !(c >= 'a' && c <= 'z' || c >= 'A' && c <= 'Z' || c >= '0' && c <= '9' || c == '.' || c == '-' || c == '_') {
			return false
		}
	}
	return !strings.Contains(id, "..") && id != "."
}
