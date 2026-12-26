package main

// KindleOS updates itself over the Wi-Fi (item 73).
//
// It looks at the releases of the public repo once a day, when the Wi-Fi is on
// anyway, and says so when there is a newer one. It never installs by itself:
// the owner taps Update (Settings › About › Update KindleOS).
//
//   - Beside each release lies a list of its files, signed (osup/). The key it
//     is checked with is in this program; without the right signature nothing
//     is taken, and older versions are refused.
//   - The package is downloaded to the disk, its hash checked, and only the
//     files that differ are unpacked, each checked again.
//   - The shell is asked whether a page is half written, and waits for it.
//   - A backup of the data is made, then the script of swap.go puts the files in
//     place. Until then Stop works and nothing has changed.
//   - The files it replaced stay, for "Go back to the version before".
//
// The question to GitHub says nothing about this Kindle or its owner.
//
//	GET  /api/update        what is known (status)
//	POST /api/update/look   look now
//	POST /api/update/start  {version}: fetch it and put it in place
//	POST /api/update/go     from the shell: nothing is half written, begin now
//	POST /api/update/stop   while it is fetched
//	POST /api/update/back   the version before again
//	POST /api/update/seen   the owner has read what the last one brought
//
// The shell gets an "update" event whenever that status changes.

import (
	"archive/zip"
	"context"
	"crypto/sha256"
	_ "embed"
	"encoding/base64"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"log"
	"net/http"
	"os"
	"path/filepath"
	"sort"
	"strings"
	"sync"
	"time"

	"github.com/AndryTheBeast/KindleOS/kernel/osup"
)

// dataFormat goes up when a version keeps its data in a way the one before it
// can't read: going back then takes the backup from before the update along.
const dataFormat = 1

const updateRepo = "https://github.com/AndryTheBeast/KindleOS/releases"

// updatePub is the public half of the release key (base64). The private half
// is a file on the maintainer's computer, never here. -ldflags may set another
// key and another place for a trial (updateKey, updateFrom).
//
//go:embed update.pub
var updatePub string

var updateKey, updateFrom string

var (
	updateEvery = 24 * time.Hour
	updateAgain = 3 * time.Hour    // after a look that failed
	updateRoom  = int64(20)        // MB to spare
	updateLow   = 30               // % of battery
	updateHold  = 30 * time.Minute // so long it waits for a half-written page
)

type updateFound struct {
	Version string   `json:"version"`
	Date    string   `json:"date"`
	Notes   []string `json:"notes"`
	Size    int64    `json:"size"`
	At      int64    `json:"at"` // when it was first seen here
}

type updateLast struct {
	OK    bool     `json:"ok"`
	Kind  string   `json:"kind"` // update | back
	From  string   `json:"from"`
	To    string   `json:"to"`
	At    int64    `json:"at"`
	Why   string   `json:"why,omitempty"`
	Notes []string `json:"notes,omitempty"`
	Seen  bool     `json:"seen"`
}

// updateKept is config/update.json.
type updateKept struct {
	Looked int64        `json:"looked"` // ms of the last look that went well
	Tried  int64        `json:"tried"`
	Found  *updateFound `json:"found,omitempty"`
	Last   *updateLast  `json:"last,omitempty"`
	JobAt  int64        `json:"jobAt,omitempty"` // the last swap that was reported
}

type Updater struct {
	k      *Kernel
	client *http.Client

	mu          sync.Mutex
	kept        updateKept
	state       string // "" | looking | fetching | unpacking | ready | saving | swapping
	done, total int64
	err         string
	cancel      context.CancelFunc
	went        chan struct{} // closed when the shell says go
	pub         []byte
	began       time.Time
	told        int64 // numbers every status, so that a late one is known for old
}

func NewUpdater(k *Kernel) *Updater {
	u := &Updater{k: k, client: packClient(), began: time.Now(), told: time.Now().UnixMilli()}
	key := updateKey
	if key == "" {
		key = updatePub
	}
	u.setKey(key)
	if b, err := os.ReadFile(u.file()); err == nil {
		_ = json.Unmarshal(b, &u.kept)
	}
	// one that is no newer any more (it was installed, by whatever way)
	if f := u.kept.Found; f != nil && osup.Compare(f.Version, Version) <= 0 {
		u.kept.Found = nil
	}
	return u
}

func (u *Updater) setKey(s string) {
	b, err := base64.StdEncoding.DecodeString(strings.TrimSpace(s))
	if err != nil || len(b) != 32 {
		b = nil
	}
	u.pub = b
}

func (u *Updater) file() string { return filepath.Join(u.k.Root, "config", "update.json") }

func (u *Updater) keep() {
	b, _ := json.Marshal(u.kept)
	if err := writeFileAtomic(u.file(), b, 0o644); err != nil {
		log.Printf("update: %v", err)
	}
}

func (u *Updater) from() string {
	if updateFrom != "" {
		return strings.TrimRight(updateFrom, "/")
	}
	return strings.TrimRight(u.k.endpoint("releases", updateRepo), "/")
}

// isTest: a build made by hand, not a release.
func isTest(v string) bool { return strings.Contains(v, "-") }

// Status is what the page shows.
func (u *Updater) Status() map[string]any {
	k := u.k
	u.mu.Lock()
	defer u.mu.Unlock()
	u.told++
	st := u.state
	if st == "" && k.swapGoing() {
		st = "swapping"
	}
	out := map[string]any{"n": u.told, "version": Version, "build": k.build(), "test": isTest(Version), "can": len(u.pub) > 0,
		"look": k.Settings.Bool("update.look", true), "looked": u.kept.Looked, "found": u.kept.Found, "state": st,
		"done": u.done, "total": u.total, "error": u.err, "last": u.kept.Last, "prev": nil}
	if p := k.swapPrev(); p != nil && st == "" {
		out["prev"] = map[string]any{"version": p.Version, "build": p.Build, "at": p.At, "loses": p.Data < dataFormat && p.Backup != "",
			"newer": osup.Compare(p.Version, Version) > 0}
	}
	return out
}

func (u *Updater) publish() { u.k.Events.Publish("update", u.Status()) }

// set changes how far it is and tells the shell.
func (u *Updater) set(state string, done, total int64) {
	u.mu.Lock()
	u.state, u.done, u.total = state, done, total
	if state != "" {
		u.err = ""
	}
	u.mu.Unlock()
	u.publish()
}

// begin takes the updater for one thing at a time.
func (u *Updater) begin(state string) (context.Context, error) {
	u.mu.Lock()
	defer u.mu.Unlock()
	if u.state != "" || u.k.swapGoing() {
		return nil, errSwapBusy
	}
	ctx, cancel := context.WithCancel(context.Background())
	u.state, u.err, u.done, u.total, u.cancel, u.went = state, "", 0, 0, cancel, make(chan struct{})
	return ctx, nil
}

func (u *Updater) end(err error) {
	u.mu.Lock()
	u.state, u.done, u.total = "", 0, 0
	if u.cancel != nil {
		u.cancel()
		u.cancel = nil
	}
	u.err = ""
	if err != nil && !errors.Is(err, errPackStopped) {
		u.err = err.Error()
	}
	u.mu.Unlock()
	u.publish()
}

// ------------------------------------------------------------ looking

var (
	errNoKey     = errors.New("This build can’t update itself: it has no release key.")
	errNoRelease = errors.New("There is no release to download yet.")
	errBadSign   = errors.New("The update isn’t signed by KindleOS’s maker, so nothing was installed.")
	errBadList   = errors.New("The update’s list of files is damaged. Try again later.")
)

func (u *Updater) get(ctx context.Context, name string, limit int64) ([]byte, error) {
	ctx, cancel := context.WithTimeout(ctx, 60*time.Second)
	defer cancel()
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, u.from()+"/latest/download/"+name, nil)
	if err != nil {
		return nil, errOdd
	}
	req.Header.Set("User-Agent", "KindleOS")
	resp, err := u.client.Do(req)
	if err != nil {
		if errors.Is(ctx.Err(), context.Canceled) {
			return nil, errPackStopped
		}
		return nil, netWords(err)
	}
	defer resp.Body.Close()
	switch {
	case resp.StatusCode == http.StatusNotFound:
		return nil, errNoRelease
	case resp.StatusCode != http.StatusOK:
		return nil, saidNo{req.URL.Hostname(), resp.StatusCode}
	}
	b, err := readAnswer(resp, limit)
	if err == nil && isPage(b) {
		err = errSignIn
	}
	return b, err
}

// list fetches the newest release's list and checks who signed it.
func (u *Updater) list(ctx context.Context) (*osup.List, error) {
	if len(u.pub) == 0 {
		return nil, errNoKey
	}
	raw, err := u.get(ctx, osup.ListName, osup.MaxList)
	if err != nil {
		return nil, err
	}
	sig, err := u.get(ctx, osup.SigName, 1<<10)
	if errors.Is(err, errNoRelease) {
		return nil, errBadSign // a list nobody signed
	}
	if err != nil {
		return nil, err
	}
	l, err := osup.Open(raw, sig, u.pub)
	switch {
	case errors.Is(err, osup.ErrSignature):
		log.Printf("update: the list's signature is wrong: nothing taken from it")
		return nil, errBadSign
	case err != nil:
		log.Printf("update: %v", err)
		return nil, errBadList
	}
	return l, nil
}

// look asks for the newest release and keeps what it found.
func (u *Updater) look(ctx context.Context) (*osup.List, error) {
	now := wall().UnixMilli()
	l, err := u.list(ctx)
	u.mu.Lock()
	u.kept.Tried = now
	if errors.Is(err, errNoRelease) {
		u.kept.Looked, u.kept.Found = now, nil
	}
	if err == nil {
		u.kept.Looked = now
		if osup.Compare(l.Version, Version) > 0 {
			f := &updateFound{Version: l.Version, Date: l.Date, Notes: l.Notes, Size: l.Size, At: now}
			if old := u.kept.Found; old != nil && old.Version == f.Version {
				f.At = old.At
			}
			u.kept.Found = f
		} else {
			u.kept.Found = nil
		}
	}
	u.keep()
	u.mu.Unlock()
	u.k.Notify.Poke()
	return l, err
}

// Look is "Look now".
func (u *Updater) Look() error {
	ctx, err := u.begin("looking")
	if err != nil {
		return err
	}
	u.publish()
	_, err = u.look(ctx)
	u.end(err)
	return err
}

// Run reports how the last swap went and looks for a new release once a day.
func (u *Updater) Run() {
	u.settle(time.Second)
	time.Sleep(5 * time.Minute) // the Kindle has just started
	for {
		if u.dueAt(wall()) && u.k.Dev.Status().Online {
			if ctx, err := u.begin("looking"); err == nil {
				if _, err := u.look(ctx); err != nil {
					log.Printf("update: looked: %v", err)
				}
				u.end(nil) // nobody asked: nothing to say
			}
		}
		time.Sleep(15 * time.Minute)
	}
}

func (u *Updater) dueAt(now time.Time) bool {
	if len(u.pub) == 0 || !u.k.Settings.Bool("update.look", true) || u.k.kidsOn() {
		return false
	}
	u.mu.Lock()
	defer u.mu.Unlock()
	gone := func(ms int64, d time.Duration) bool {
		t := time.UnixMilli(ms)
		return now.Sub(t) >= d || t.Sub(now) > time.Hour // (a mark from the future: the clock was wrong)
	}
	return gone(u.kept.Looked, updateEvery) && gone(u.kept.Tried, updateAgain)
}

// ------------------------------------------------------------ installing

// may says why an update can't begin now, or nil.
func (u *Updater) may() error {
	k := u.k
	s := k.Dev.Status()
	if s.Battery > 0 && s.Battery < updateLow && !s.Charging && !s.Plugged {
		return fmt.Errorf("The battery is at %d%%. Put the Kindle on its charger first.", s.Battery)
	}
	if k.Alarms.Running() {
		return errors.New("An alarm is ringing. Update after it.")
	}
	now := wall()
	soon := now.Add(15 * time.Minute)
	if n := k.Alarms.NextWake(); !n.IsZero() && n.Before(soon) {
		return errors.New("An alarm rings in a few minutes. Update after it.")
	}
	var t struct {
		State string  `json:"state"`
		End   float64 `json:"end"`
	}
	if k.KV.GetInto("clock", "timer", &t) == nil && t.State == "run" {
		if e := time.UnixMilli(int64(t.End)); e.After(now) && e.Before(soon) {
			return errors.New("A timer ends in a few minutes. Update after it.")
		}
	}
	return nil
}

// Start fetches a version and puts it in place. It answers at once: the rest
// comes as events.
func (u *Updater) Start(version string) error {
	if len(u.pub) == 0 {
		return errNoKey
	}
	if err := u.may(); err != nil {
		return err
	}
	ctx, err := u.begin("fetching")
	if err != nil {
		return err
	}
	u.publish()
	go func() {
		defer func() {
			if v := recover(); v != nil {
				log.Printf("update: panic: %v", v)
				u.end(errors.New("Something went wrong. Nothing was changed."))
			}
		}()
		err := u.install(ctx, version)
		if err != nil {
			log.Printf("update: to %s: %v", version, err)
			_ = os.RemoveAll(u.k.swapStage())
			u.end(err)
			return
		}
		u.set("", 0, 0) // from here the script's state is what counts
	}()
	return nil
}

func (u *Updater) install(ctx context.Context, version string) error {
	k := u.k
	k.downloading(1) // awake until the script begins, and after it (settle)
	defer k.downloading(-1)
	l, err := u.look(ctx)
	if err != nil {
		return err
	}
	switch {
	case osup.Compare(l.Version, Version) <= 0:
		return errors.New("This Kindle has the newest version already.")
	case version != "" && l.Version != version:
		return fmt.Errorf("KindleOS %s came out meanwhile. Have a look at what’s new, then update.", l.Version)
	case l.After != "" && osup.Compare(Version, l.After) < 0:
		return fmt.Errorf("KindleOS %s can’t follow %s directly. Install it with the cable, once: see Updating in the Manual.", l.Version, Version)
	}

	// what differs, and is there room for it twice (the new and the old)?
	var put []string
	var need int64
	sums := map[string]string{}
	for n, f := range l.Files {
		if fileSHA(k.place(n)) == f.SHA {
			continue
		}
		put = append(put, n)
		sums[n] = f.SHA
		need += f.Size
	}
	sort.Strings(put)
	if mb := (l.Size+2*need)>>20 + updateRoom; !u.room(mb) {
		free, _ := diskSpace(k.Root)
		return fmt.Errorf("Not enough room: the update needs %d MB and %d MB are free.", mb, free)
	}
	if err := os.RemoveAll(k.swapStage()); err != nil {
		return errors.New("The Kindle’s disk can’t be written.")
	}
	if err := os.MkdirAll(k.swapStage(), 0o755); err != nil {
		return errors.New("The Kindle’s disk can’t be written.")
	}

	zipped := filepath.Join(k.swapDir(), "package.part")
	defer os.Remove(zipped)
	f := &packFetch{k: k, client: u.client, url: u.from() + "/download/v" + l.Version + "/" + l.Package, size: l.Size, max: l.Size,
		tooLarge: "The update is larger than its list says: nothing was installed.", what: "The update", bare: true, offline: netWords,
		progress: func(done, total int64) { u.set("fetching", done, l.Size) }}
	sum, err := f.to(ctx, zipped)
	if ctx.Err() != nil {
		return errPackStopped
	}
	if err != nil {
		return err
	}
	if sum != l.SHA {
		return errors.New("The update came damaged. Nothing was changed; try again.")
	}
	u.set("unpacking", 0, 0)
	if err := unpackUpdate(ctx, zipped, k.swapStage(), l, put); err != nil {
		return err
	}
	_ = os.Remove(zipped)
	if ctx.Err() != nil {
		return errPackStopped
	}
	if err := u.hold(ctx); err != nil {
		return err
	}
	tops, has := map[string]bool{}, func(n string) bool { _, ok := l.Files[n]; return ok }
	for n := range l.Files {
		if p := strings.Split(n, "/"); p[0] == "kindleos" {
			tops[p[1]] = true
		}
	}
	return u.swap(ctx, swapJob{Kind: "update", Version: l.Version, Build: l.Build, Notes: l.Notes}, put, k.leftOver(has, tops), sums, "")
}

// hold waits until the shell says that nothing is half written: the pages are
// loaded anew in a moment.
func (u *Updater) hold(ctx context.Context) error {
	u.mu.Lock()
	went := u.went
	u.mu.Unlock()
	u.set("ready", 0, 0)
	select {
	case <-went:
		return nil
	case <-ctx.Done():
		return errPackStopped
	case <-time.After(updateHold):
		return errors.New("A page with something unsaved was open for too long. Save it, then update again.")
	}
}

// Go is the shell's yes. (Two pages may say it, or one twice.)
func (u *Updater) Go() error {
	u.mu.Lock()
	defer u.mu.Unlock()
	if u.state != "ready" {
		return errors.New("There is no update to begin.")
	}
	select {
	case <-u.went:
	default:
		close(u.went)
	}
	return nil
}

func (u *Updater) room(mb int64) bool {
	free, total := diskSpace(u.k.Root)
	return total == 0 || free >= mb
}

// swap: the last things before the script begins. From here there is no Stop.
// data is a backup to put back with it ("": the data stays as it is).
func (u *Updater) swap(ctx context.Context, job swapJob, put, del []string, sums map[string]string, data string) error {
	k := u.k
	u.set("saving", 0, 0)
	b, err := k.writeBackup("update")
	if err != nil {
		return errors.New("The backup before the update couldn’t be made, so nothing was changed.")
	}
	job.From.Backup = b.Name
	if err := u.may(); err != nil { // (an alarm may be near by now)
		return err
	}
	u.mu.Lock()
	if ctx.Err() != nil {
		u.mu.Unlock()
		return errPackStopped
	}
	u.state, u.cancel = "swapping", nil
	u.mu.Unlock()
	u.publish()
	if k.Sim {
		return u.pretend(job)
	}
	if data != "" {
		if err := k.restore(data); err != nil {
			log.Printf("update: data of before: %v", err)
			_ = k.restore(b.Name)
			return errors.New("The data from before the update couldn’t be put back, so nothing was changed.")
		}
	}
	if err := k.startSwap(job, put, del, sums); err != nil {
		if data != "" {
			_ = k.restore(b.Name)
		}
		if errors.Is(err, errSwapBusy) {
			return err
		}
		log.Printf("update: %v", err)
		return errors.New("The update couldn’t begin. Nothing was changed.")
	}
	return nil
}

// unpackUpdate takes the files that differ out of the package, each checked.
func unpackUpdate(ctx context.Context, from, stage string, l *osup.List, put []string) error {
	damaged := errors.New("The update came damaged. Nothing was changed; try again.")
	zr, err := zip.OpenReader(from)
	if err != nil {
		return damaged
	}
	defer zr.Close()
	in := map[string]*zip.File{}
	for _, f := range zr.File {
		in[f.Name] = f
	}
	for _, n := range put {
		if ctx.Err() != nil {
			return errPackStopped
		}
		f := in[n]
		if f == nil {
			return damaged
		}
		rc, err := f.Open()
		if err != nil {
			return damaged
		}
		dst := filepath.Join(stage, filepath.FromSlash(n))
		err = os.MkdirAll(filepath.Dir(dst), 0o755)
		var out *os.File
		if err == nil {
			out, err = os.Create(dst)
		}
		if err != nil {
			rc.Close()
			return errors.New("The Kindle’s disk is full, or can’t be written.")
		}
		h := sha256.New()
		size, rerr := io.Copy(io.MultiWriter(out, h), io.LimitReader(rc, l.Files[n].Size+1))
		serr := out.Sync()
		cerr := out.Close()
		rc.Close()
		if size != l.Files[n].Size || hex.EncodeToString(h.Sum(nil)) != l.Files[n].SHA {
			return damaged
		}
		if rerr != nil || serr != nil || cerr != nil {
			return errors.New("The Kindle’s disk is full, or can’t be written.")
		}
	}
	return nil
}

// Stop ends the download. Once files are being replaced it is too late.
func (u *Updater) Stop() error {
	u.mu.Lock()
	defer u.mu.Unlock()
	if u.cancel == nil {
		return errors.New("There is nothing to stop.")
	}
	u.cancel()
	return nil
}

// Back puts the version before in place again.
func (u *Updater) Back() error {
	k := u.k
	p := k.swapPrev()
	if p == nil {
		return errors.New("The version before isn’t kept on this Kindle any more.")
	}
	if err := u.may(); err != nil {
		return err
	}
	ctx, err := u.begin("saving")
	if err != nil {
		return err
	}
	u.publish()
	err = u.back(ctx, p)
	if err != nil {
		_ = os.RemoveAll(k.swapStage())
		u.end(err)
		return err
	}
	u.set("", 0, 0)
	return nil
}

func (u *Updater) back(ctx context.Context, p *swapAbout) error {
	k := u.k
	if k.Sim {
		return u.swap(ctx, swapJob{Kind: "back", Version: p.Version, Build: p.Build}, nil, nil, nil, "")
	}
	stage, files := k.swapStage(), filepath.Join(k.swapDir(), "prev", "files")
	_ = os.RemoveAll(stage)
	var put, del []string
	sums := map[string]string{}
	err := filepath.Walk(files, func(f string, fi os.FileInfo, err error) error {
		if err != nil || fi.IsDir() {
			return err
		}
		rel, _ := filepath.Rel(files, f)
		n := filepath.ToSlash(rel)
		if n == "kindleos/BUILD" {
			return nil
		}
		dst := filepath.Join(stage, rel)
		if err := os.MkdirAll(filepath.Dir(dst), 0o755); err != nil {
			return err
		}
		if err := copyFile(f, dst); err != nil {
			return err
		}
		put = append(put, n)
		sums[n] = fileSHA(f)
		if sums[n] == "" || sums[n] != fileSHA(dst) {
			return errors.New("a copy went wrong")
		}
		return nil
	})
	if err != nil || len(put) == 0 {
		log.Printf("update: back: %v", err)
		return errors.New("The version before couldn’t be read. Nothing was changed.")
	}
	b, _ := os.ReadFile(filepath.Join(k.swapDir(), "prev", "new.txt"))
	for _, n := range strings.Split(string(b), "\n") {
		if osup.PathOK(n) {
			del = append(del, n)
		}
	}
	job := swapJob{Kind: "back", Version: p.Version, Build: p.Build}
	data := ""
	if p.Data < dataFormat {
		data = p.Backup
	}
	return u.swap(ctx, job, put, del, sums, data)
}

func copyFile(from, to string) error {
	in, err := os.Open(from)
	if err != nil {
		return err
	}
	defer in.Close()
	out, err := os.Create(to)
	if err != nil {
		return err
	}
	if _, err := io.Copy(out, in); err != nil {
		out.Close()
		return err
	}
	if err := out.Sync(); err != nil {
		out.Close()
		return err
	}
	return out.Close()
}

// pretend: the simulator fetches and checks everything and replaces nothing.
func (u *Updater) pretend(job swapJob) error {
	k := u.k
	_ = os.RemoveAll(k.swapStage())
	time.Sleep(updatePretend)
	u.mu.Lock()
	u.kept.Last = &updateLast{OK: true, Kind: job.Kind, From: Version, To: job.Version, At: wall().UnixMilli(), Notes: job.Notes}
	u.kept.Found = nil
	u.keep()
	u.mu.Unlock()
	k.Notify.Poke()
	return nil
}

var updatePretend = 1500 * time.Millisecond

// ------------------------------------------------------------ afterwards

// settle waits until the script has its verdict (this may be the new kosd, or
// the old one put back) and keeps it for the owner. The Kindle stays awake
// meanwhile: asleep, the new build could never answer in time.
func (u *Updater) settle(step time.Duration) {
	k := u.k
	if k.Sim && !k.swapGoing() {
		return
	}
	held := false
	for k.swapGoing() {
		if !held {
			held = true
			k.Awake("update", true)
		}
		// the script itself was ended (no power cut, so nobody goes on): this
		// build runs and its page is there, which is all it was waiting for
		if w, _ := k.swapState(); w == "trying" && time.Since(u.began) > 12*time.Minute && k.reload.last() != "" {
			_ = writeFileAtomic(filepath.Join(k.swapDir(), "state"), []byte("ok\n"), 0o644)
		}
		time.Sleep(step)
	}
	if held {
		k.Awake("update", false)
	}
	j, ok := k.swapJob()
	if !ok || j.Kind == "lab" {
		return
	}
	u.mu.Lock()
	if u.kept.JobAt == j.At {
		u.mu.Unlock()
		return
	}
	w, why := k.swapState()
	u.kept.JobAt = j.At
	u.kept.Last = &updateLast{OK: w == "ok", Kind: j.Kind, From: j.From.Version, To: j.Version, At: wall().UnixMilli(), Why: why, Notes: j.Notes}
	if w == "ok" {
		u.kept.Found = nil
	}
	u.keep()
	u.mu.Unlock()
	log.Printf("update: %s from %s to %s: %s %s", j.Kind, j.From.Version, j.Version, w, why)
	k.Notify.Poke()
	u.publish()
}

// notice is the one line in the notifications while a newer version is out.
func (u *Updater) notice() *notice {
	u.mu.Lock()
	defer u.mu.Unlock()
	f := u.kept.Found
	if f == nil || !u.k.Settings.Bool("update.look", true) {
		return nil
	}
	return &notice{ID: "update:" + f.Version, Kind: "update", Title: "KindleOS " + f.Version + " is out", Body: "Settings › About › Update KindleOS",
		At: f.At, App: "settings", Params: map[string]any{"section": "update", "only": true}}
}

// ------------------------------------------------------------ routes

func (k *Kernel) updateRoutes(mux *routeMux) {
	u := k.Update
	mux.HandleFunc("/api/update", func(w http.ResponseWriter, r *http.Request) { writeJSON(w, u.Status()) })
	do := func(path string, fn func(r *http.Request) error) {
		mux.HandleFunc(path, func(w http.ResponseWriter, r *http.Request) {
			if r.Method != http.MethodPost {
				writeErr(w, 405, errors.New("POST only"))
				return
			}
			if err := fn(r); err != nil {
				writeErr(w, 409, err)
				return
			}
			writeJSON(w, u.Status())
		})
	}
	do("/api/update/look", func(*http.Request) error { return u.Look() })
	do("/api/update/start", func(r *http.Request) error {
		var in struct{ Version string }
		_ = readJSON(r, &in)
		return u.Start(in.Version)
	})
	do("/api/update/go", func(*http.Request) error { return u.Go() })
	do("/api/update/stop", func(*http.Request) error { return u.Stop() })
	do("/api/update/back", func(*http.Request) error { return u.Back() })
	do("/api/update/seen", func(*http.Request) error {
		u.mu.Lock()
		defer u.mu.Unlock()
		if u.kept.Last != nil {
			u.kept.Last.Seen = true
			u.keep()
		}
		return nil
	})
}
