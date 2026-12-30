package main

// What the window shows of the folder, and what it does with it. Only for this computer.
//
//	GET  /admin/folder         everything the window draws
//	POST /admin/folder         {do, id, value, on}: one thing to do (act)
//	GET  /admin/folder/item    ?id=: one file, with all that was put right in it
//	GET  /admin/folder/pic     ?id=&after=1: a picture before and after
//	GET  /admin/folder/dirs    ?at=: folders to choose from
//	GET  /admin/folder/count   ?at=: what lies in a folder that may be chosen
//	POST /admin/folder/drop    ?name=: a file that was dropped on the window

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"os"
	"path"
	"path/filepath"
	"sort"
	"strings"
	"time"

	"github.com/AndryTheBeast/KindleOS/bridge/prep"
)

const folderShown = 150 // files in the window's list; how many there are is said

type folderRow struct {
	ID    string   `json:"id"`
	Name  string   `json:"name"`
	Dir   string   `json:"dir"`
	Kind  string   `json:"kind"`
	Group string   `json:"group"` // you, work, way, there, not
	Text  string   `json:"text"`
	N     int      `json:"n"` // things put right
	Size  int64    `json:"size"`
	Done  int64    `json:"done,omitempty"`
	Can   []string `json:"can"`
}

type folderPlace struct {
	ID    string `json:"id"`
	Name  string `json:"name"`
	Dir   string `json:"dir"`
	To    string `json:"to"`    // as it is
	Usual string `json:"usual"` //
	N     int    `json:"n"`
}

type folderKindleView struct {
	Name     string `json:"name"`
	Version  string `json:"version"`
	Model    string `json:"model"`
	Firmware string `json:"firmware"`
	Battery  int    `json:"battery"`
	Charging bool   `json:"charging"`
	FreeMB   int64  `json:"freeMB"`
	TotalMB  int64  `json:"totalMB"`
	Seen     int64  `json:"seen"`
	Here     bool   `json:"here"`
}

type folderView struct {
	Dir       string             `json:"dir"`
	On        bool               `json:"on"`
	Missing   string             `json:"missing"`
	Many      bool               `json:"many"`
	Cloud     string             `json:"cloud"`
	Suggested string             `json:"suggested"`
	Free      int64              `json:"free"`
	Clean     bool               `json:"clean"`
	AI        bool               `json:"ai"`
	AIWhy     string             `json:"aiWhy"` // why the local AI can't be asked
	Pics      prep.Look          `json:"pics"`
	PicsRaw   bool               `json:"picsRaw"`
	Gone      string             `json:"gone"`
	Up        bool               `json:"up"`
	Backups   bool               `json:"backups"`
	Places    []folderPlace      `json:"places"`
	Choice    []string           `json:"choice"` // the Kindle's folders
	Kindles   []folderKindleView `json:"kindles"`
	Now       *folderNow         `json:"now"`
	Counts    map[string]int     `json:"counts"`
	List      []folderRow        `json:"list"`
	Asks      []string           `json:"asks"` // deleted here, and still on the Kindle
	NAsks     int                `json:"nAsks"`
	Last      []folderRow        `json:"last"` // what came from the Kindle
	Came      int                `json:"came"`
	Log       []folderLine       `json:"log"`
}

func (h *folderHub) newest() *folderKindle { return h.kindleOf(nil) }

// row says one file in plain words, and what can be done with it. (mu held)
func (h *folderHub) row(x *folderItem, k *folderKindle, targets map[string]string) folderRow {
	dir, name := path.Split(x.Rel)
	r := folderRow{ID: x.ID, Name: name, Dir: strings.Trim(dir, "/"), Kind: x.Kind, Size: x.Size, N: len(x.Change), Can: []string{}}
	var has *kindleHas
	var e *kindleErr
	if k != nil {
		has, e = k.Have[x.ID], k.Err[x.ID]
	}
	can := func(l ...string) { r.Can = append(r.Can, l...) }
	made := x.File != "" // something was made of it: the original could go instead
	switch {
	case x.Twin != "":
		r.Group, r.Text = "not", "The same file as another one"
		if t := h.st.Items[x.Twin]; t != nil {
			r.Text = "The same as " + t.Rel + ": it goes only once"
		}
		return r
	case x.Off:
		r.Group, r.Text = "not", "Not sent, as you chose"
		can("on")
		return r
	case h.cfg.place(x.Kind) == "-" && !x.Anyway:
		r.Group, r.Text = "not", kindByID(x.Kind).Name+" aren’t sent"
		switch x.Kind {
		case "music":
			r.Text = "Music isn’t sent: KindleOS plays none yet"
		case "other":
			r.Text = "KindleOS doesn’t open this kind of file"
			can("anyway")
		}
		return r
	case x.ID == h.doing:
		r.Group, r.Text = "work", h.say+"…"
		can("off")
		return r
	case x.State == "waiting" || x.How != h.how(x):
		r.Group, r.Text = "work", "Waits to be made ready"
		can("off")
		return r
	case x.State == "locked":
		r.Group, r.Text = "you", x.Why
		can("again", "off")
		return r
	case x.State == "unknown":
		r.Group, r.Text = "you", x.Why
		can("anyway", "off")
		return r
	case x.State == "trouble":
		r.Group, r.Text = "you", strings.ToUpper(x.Why[:1])+x.Why[1:]
		can("again")
		if x.Size > 0 && x.Size <= folderBiggest && x.Kind != "pictures" {
			can("anyway")
		}
		can("off")
		return r
	}
	if made || x.Raw {
		can("raw")
	}
	switch {
	case k == nil:
		r.Group, r.Text = "way", "Ready. It goes as soon as your Kindle asks"
	case has != nil && has.State == "gone":
		r.Group, r.Text = "not", "Deleted on the Kindle"
		can("send", "trash")
	case has != nil && has.State == "changed" && has.Sum == x.OSum:
		r.Group, r.Text = "there", "On the Kindle, and changed there"
		can("off")
	case e.holds(x, k) || e != nil && e.What != "cut" && (e.Sum == "" || e.Sum == x.OSum):
		r.Group, r.Text = "you", kindleTrouble(e)
		if e.What == "reading" {
			r.Group = "way"
		}
		can("send", "off")
	case has != nil && has.Path == k.Open && (has.Sum != x.OSum || has.Want != targets[x.ID]):
		r.Group, r.Text = "way", kindleTrouble(&kindleErr{What: "reading"})
		can("off")
	case k.now != nil && k.now.Item == x.ID:
		r.Group, r.Text, r.Done = "way", "On its way", k.now.Done
	case has == nil:
		r.Group, r.Text = "way", "Ready. It goes when the Kindle next asks"
		can("off")
	case has.Sum != x.OSum:
		r.Group, r.Text = "way", "The new one goes when the Kindle next asks"
		can("off")
	case has.Want != targets[x.ID]:
		r.Group, r.Text = "way", "It is moved when the Kindle next asks"
		can("off")
	default:
		r.Group, r.Text = "there", "On the Kindle, in "+placeWord(path.Dir(has.Path))
		can("send", "off")
	}
	if len(x.Change) > 0 && r.Group == "there" {
		r.Text += " · " + things(len(x.Change)) + " put right"
	}
	return r
}

func things(n int) string {
	if n == 1 {
		return "1 thing"
	}
	return fmt.Sprintf("%d things", n)
}

// placeWord: a folder of the Kindle's as a person calls it.
func placeWord(p string) string {
	if rest, ok := strings.CutPrefix(p, userPlace); ok {
		return rest
	}
	return p
}

func (h *folderHub) view() *folderView {
	why := ""
	if h.aiOK != nil {
		if err := h.aiOK(); err != nil {
			why = err.Error()
		}
	}
	h.mu.Lock()
	defer h.mu.Unlock()
	woke := time.Since(h.looked) > 15*time.Second
	h.looked = time.Now()
	c := h.cfg
	v := &folderView{Dir: c.Dir, On: c.On, Missing: h.missing, Many: h.many, Suggested: suggestedFolder(), Clean: c.Clean, AI: c.AI, AIWhy: why, Pics: c.Pics, PicsRaw: c.PicsRaw,
		Gone: c.Gone, Up: c.Up, Backups: c.Backups, Places: []folderPlace{}, Choice: []string{}, Kindles: []folderKindleView{}, Counts: map[string]int{}, List: []folderRow{}, Asks: []string{}, Last: []folderRow{}, Log: []folderLine{}}
	if c.Dir == "" {
		return v
	}
	if woke && c.On {
		h.look()
	}
	v.Cloud, v.Free = cloudName(c.Dir), diskFree(c.Dir)/(100<<20)*(100<<20) // (not a new state for every megabyte)
	k := h.newest()
	per := map[string]int{}
	targets := h.targets()
	rank := map[string]int{"you": 0, "work": 1, "way": 2, "there": 3, "not": 4}
	var rows []folderRow
	at := map[string]int64{}
	for _, x := range h.sorted() {
		if x.Gone != 0 {
			continue
		}
		per[x.Kind]++
		r := h.row(x, k, targets)
		v.Counts[r.Group]++
		at[r.ID] = x.At
		rows = append(rows, r)
	}
	sort.SliceStable(rows, func(i, j int) bool {
		if a, b := rank[rows[i].Group], rank[rows[j].Group]; a != b {
			return a < b
		}
		return at[rows[i].ID] > at[rows[j].ID]
	})
	v.List = append(v.List, rows[:min(len(rows), folderShown)]...)
	for _, t := range folderKinds {
		usual := "-"
		if t.Dir != "" && t.ID != "music" {
			usual = userPlace + t.Dir
		}
		v.Places = append(v.Places, folderPlace{t.ID, t.Name, t.Dir, c.place(t.ID), usual, per[t.ID]})
	}
	var ks []*folderKindle
	for _, x := range h.st.Kindles {
		ks = append(ks, x)
	}
	sort.Slice(ks, func(i, j int) bool { return ks[i].Seen > ks[j].Seen })
	for _, x := range ks {
		v.Kindles = append(v.Kindles, folderKindleView{Name: orWord(x.Name, "Kindle"), Version: x.Version, Model: x.Model, Firmware: x.Firmware, Battery: x.Battery, Charging: x.Charging,
			FreeMB: x.FreeMB, TotalMB: x.TotalMB, Seen: x.Seen / 60000 * 60000, Here: nowMs()-x.Seen < 90000})
	}
	if k != nil {
		v.Choice = append(v.Choice, k.Places...)
		v.Now = k.now
		for _, x := range h.goneAsk(k) {
			v.NAsks++
			if len(v.Asks) < 12 {
				v.Asks = append(v.Asks, x.Rel)
			}
		}
		type came struct {
			p string
			g *kindleGave
		}
		var l []came
		for p, g := range k.Gave {
			l = append(l, came{p, g})
		}
		sort.Slice(l, func(i, j int) bool { return l[i].g.At > l[j].g.At || l[i].g.At == l[j].g.At && l[i].p < l[j].p })
		v.Came = len(l)
		for _, x := range l[:min(len(l), 8)] {
			dir, name := path.Split(x.g.File)
			v.Last = append(v.Last, folderRow{Name: name, Dir: strings.TrimPrefix(strings.Trim(dir, "/"), folderFrom+"/"), Size: x.g.Size, Can: []string{}})
		}
	}
	for i := len(h.st.Log) - 1; i >= 0 && len(v.Log) < 40; i-- {
		v.Log = append(v.Log, h.st.Log[i])
	}
	return v
}

type folderDo struct {
	Do    string `json:"do"`
	ID    string `json:"id"`
	Value string `json:"value"`
	On    bool   `json:"on"`
	N     int    `json:"n"`
}

// act is one thing the user chose in the window.
func (h *folderHub) act(in folderDo) error {
	switch in.Do {
	case "choose":
		return h.choose(in.Value)
	case "make": // a folder in the one that is being looked at
		name := strings.TrimSpace(in.ID)
		if name == "" || kindleName(name, 100) != name || strings.ContainsAny(name, `/\`) {
			return errors.New("a folder can’t have that name")
		}
		if !filepath.IsAbs(in.Value) || !isDir(in.Value) {
			return errors.New("that is no folder")
		}
		return os.Mkdir(filepath.Join(in.Value, name), 0o755)
	}
	h.mu.Lock()
	defer h.mu.Unlock()
	defer h.news()
	c := &h.cfg
	switch in.Do {
	case "on", "off":
		if c.Dir == "" {
			return errors.New("choose a folder first")
		}
		c.On = in.Do == "on"
		if !c.On && h.halt != nil {
			h.halt()
		}
		h.look()
		return h.saveConfig()
	case "leave": // no folder any more: all files stay where they are
		if h.halt != nil {
			h.halt()
		}
		was := c.Dir
		h.cfg = newFolderConfig()
		h.st = folderState{}
		h.ready()
		h.files, h.missing, h.seen = 0, "", map[string]fileStamp{}
		_ = os.RemoveAll(preparedDir())
		_ = os.Remove(filepath.Join(was, folderMark))
		return h.saveConfig()
	case "to":
		t := kindByID(in.ID)
		if t == nil {
			return errors.New("there is no such kind of file")
		}
		if in.Value != "" && in.Value != "-" {
			ok := strings.HasPrefix(in.Value, userPlace)
			for _, k := range h.st.Kindles {
				for _, p := range k.Places {
					ok = ok || p == in.Value
				}
			}
			if !ok || path.Clean(in.Value) != in.Value {
				return errors.New("the Kindle has no such folder")
			}
		}
		c.To[in.ID] = in.Value
		for _, k := range h.st.Kindles { // (a place that was refused may do now)
			for id, e := range k.Err {
				if e.What == "place" {
					delete(k.Err, id)
				}
			}
		}
		return h.saveConfig()
	case "rule":
		switch in.ID {
		case "clean":
			c.Clean = in.On
		case "ai":
			c.AI = in.On
		case "up":
			c.Up = in.On
		case "backups":
			c.Backups = in.On
		case "picsRaw":
			c.PicsRaw = in.On
		case "fill":
			c.Pics.Fill = in.On
		case "turn":
			c.Pics.Turn = in.On
		case "tone":
			c.Pics.Tone = max(-2, min(2, in.N))
		case "gone":
			if in.Value != "ask" && in.Value != "remove" && in.Value != "keep" {
				return errors.New("there is no such choice")
			}
			c.Gone = in.Value
		default:
			return errors.New("there is no such rule")
		}
		return h.saveConfig()
	case "gone": // the answer for all that were deleted here
		if in.Value != "remove" && in.Value != "keep" {
			return errors.New("remove or keep?")
		}
		if k := h.newest(); k != nil {
			for _, x := range h.goneAsk(k) {
				x.Answer = in.Value
			}
		}
		h.st.Lost = nil // answered: from here on it counts anew
		return nil
	}
	x := h.st.Items[in.ID]
	if x == nil {
		return errors.New("that file isn’t in the folder any more")
	}
	forget := func() {
		for _, k := range h.st.Kindles {
			delete(k.Err, x.ID)
		}
	}
	switch in.Do {
	case "again":
		x.State, x.How, x.Anyway = "waiting", "", false
		forget()
	case "raw":
		x.Raw, x.How = in.On, ""
		forget()
	case "anyway":
		x.Anyway, x.How = true, ""
		forget()
	case "item": // to the Kindle, or not
		if x.Off = !in.On; x.Off {
			if h.doing == x.ID && h.halt != nil {
				h.halt()
			}
			break
		}
		x.How = ""
		for _, k := range h.st.Kindles { // (it had been taken away there on our word)
			if o := k.Have[x.ID]; o != nil && o.State == "gone" {
				delete(k.Have, x.ID)
			}
		}
		forget()
	case "send":
		for _, k := range h.st.Kindles {
			delete(k.Have, x.ID)
		}
		forget()
	case "trash":
		from := filepath.Join(c.Dir, filepath.FromSlash(x.Rel))
		bin := filepath.Join(c.Dir, syncTrash)
		if err := os.MkdirAll(bin, 0o755); err != nil {
			return err
		}
		to := filepath.Join(bin, path.Base(x.Rel))
		for n := 2; exists(to); n++ {
			ext := filepath.Ext(x.Rel)
			to = filepath.Join(bin, fmt.Sprintf("%s (%d)%s", strings.TrimSuffix(path.Base(x.Rel), ext), n, ext))
		}
		if err := os.Rename(from, to); err != nil {
			return err
		}
		h.note("%s went into %s in the folder", path.Base(x.Rel), syncTrash)
		x.Gone, x.Answer = nowMs(), "keep"
		h.sweep()
	default:
		return errors.New("there is no such thing to do")
	}
	return nil
}

// ---------------------------------------------------------------- over the wire

// folder is the hub, made on first use.
func (s *server) folder() *folderHub {
	s.folderOnce.Do(func() {
		s.folders = newFolderHub(s.prepAsk, func() error { _, _, _, err := s.aiHub().ready(); return err })
		s.folders.run()
	})
	return s.folders
}

// prepAsk puts a question about a book to the local AI. The Kindle's own questions go first.
func (s *server) prepAsk(ctx context.Context, system, text string, schema json.RawMessage, most int) (string, error) {
	h := s.aiHub()
	for i := 0; i < 180; i++ {
		h.mu.Lock()
		busy := h.working || len(h.queue) > 0
		h.mu.Unlock()
		if !busy {
			break
		}
		select {
		case <-ctx.Done():
			return "", ctx.Err()
		case <-time.After(time.Second):
		}
	}
	zero := 0.0
	j, err := h.ask(aiReq{System: system, Text: text, Max: most, Temperature: &zero, Schema: schema})
	if err != nil {
		return "", err
	}
	t := time.NewTicker(200 * time.Millisecond)
	defer t.Stop()
	end := time.After(4 * time.Minute)
	for {
		j.mu.Lock()
		done, said, bad := j.done, j.text.String(), j.err
		j.mu.Unlock()
		if done {
			if bad != "" {
				return "", errors.New(bad)
			}
			return said, nil
		}
		select {
		case <-ctx.Done():
			j.halt()
			return "", ctx.Err()
		case <-end:
			j.halt()
			return "", errors.New("the local AI took too long")
		case <-t.C:
		}
	}
}

func (s *server) folderAdmin(w http.ResponseWriter, r *http.Request) {
	if !here(w, r) {
		return
	}
	h := s.folder()
	if r.Method == http.MethodGet {
		writeJSON(w, 200, h.view())
		return
	}
	var in folderDo
	if !readJSON(w, r, &in) {
		return
	}
	if err := h.act(in); err != nil {
		fail(w, http.StatusConflict, err.Error())
		return
	}
	writeJSON(w, 200, map[string]bool{"ok": true})
}

func (s *server) folderItemHTTP(w http.ResponseWriter, r *http.Request) {
	if !here(w, r) {
		return
	}
	h := s.folder()
	h.mu.Lock()
	defer h.mu.Unlock()
	x := h.st.Items[r.URL.Query().Get("id")]
	if x == nil || x.Gone != 0 {
		fail(w, 404, "that file isn’t in the folder any more")
		return
	}
	k := h.newest()
	targets := h.targets()
	to := targets[x.ID]
	if k != nil && k.Have[x.ID] != nil && k.Have[x.ID].State != "gone" {
		to = k.Have[x.ID].Path
	}
	ch := x.Change
	if ch == nil {
		ch = []prep.Change{}
	}
	writeJSON(w, 200, map[string]any{"row": h.row(x, k, targets), "title": x.Title, "author": x.Author, "to": placeWord(to), "changes": ch, "asked": x.Asked, "noai": x.NoAI, "raw": x.Raw || x.Anyway,
		"made": x.File != "", "size": x.Size, "osize": x.OSize, "ext": x.Ext, "pic": x.Kind == "pictures" && x.State == "ready"})
}

func (s *server) folderPic(w http.ResponseWriter, r *http.Request) {
	if !here(w, r) {
		return
	}
	h := s.folder()
	h.mu.Lock()
	x, look := h.st.Items[r.URL.Query().Get("id")], h.cfg.Pics
	p := ""
	if x != nil && x.Kind == "pictures" {
		p = filepath.Join(h.cfg.Dir, filepath.FromSlash(x.Rel))
	}
	h.mu.Unlock()
	if p == "" {
		fail(w, 404, "no such picture")
		return
	}
	b, err := prep.Preview(p, look, 420, r.URL.Query().Get("after") != "")
	if err != nil {
		fail(w, http.StatusUnprocessableEntity, err.Error())
		return
	}
	w.Header().Set("Content-Type", "image/png")
	w.Header().Set("Cache-Control", "no-store")
	_, _ = w.Write(b)
}

func (s *server) folderDirs(w http.ResponseWriter, r *http.Request) {
	if !here(w, r) {
		return
	}
	at := r.URL.Query().Get("at")
	if at == "" || !filepath.IsAbs(at) || !isDir(at) {
		at = filepath.Dir(suggestedFolder())
	}
	at = filepath.Clean(at)
	l, err := os.ReadDir(at)
	if err != nil {
		fail(w, http.StatusUnprocessableEntity, "that folder can’t be opened")
		return
	}
	dirs := []string{}
	for _, d := range l {
		if !d.IsDir() || strings.HasPrefix(d.Name(), ".") || strings.HasPrefix(d.Name(), "$") {
			continue
		}
		if info, err := d.Info(); err != nil || hiddenFile(info) {
			continue
		}
		if dirs = append(dirs, d.Name()); len(dirs) >= 500 {
			break
		}
	}
	sort.Slice(dirs, func(i, j int) bool { return strings.ToLower(dirs[i]) < strings.ToLower(dirs[j]) })
	up := filepath.Dir(at)
	if up == at {
		up = ""
	}
	why := ""
	if err := folderFit(at); err != nil {
		why = err.Error()
	}
	writeJSON(w, 200, map[string]any{"at": at, "up": up, "dirs": dirs, "disks": disks(), "home": homeDir(), "why": why, "cloud": cloudName(at), "sep": string(filepath.Separator)})
}

func (s *server) folderCount(w http.ResponseWriter, r *http.Request) {
	if !here(w, r) {
		return
	}
	at := r.URL.Query().Get("at")
	if err := folderFit(at); err != nil {
		fail(w, http.StatusConflict, err.Error())
		return
	}
	n, bytes := map[string]int{}, int64(0)
	files, many := map[string]fileStamp{}, false
	if isDir(at) {
		files, many, _ = walkFolder(at, folderMost)
	}
	for rel, st := range files {
		n[kindOf(rel)]++
		bytes += st.size
	}
	writeJSON(w, 200, map[string]any{"there": isDir(at), "n": n, "all": len(files), "bytes": bytes, "many": many, "cloud": cloudName(at)})
}

// folderDrop: a file from anywhere on the computer, dropped on the window: a copy goes into the
// folder, to its kind.
func (s *server) folderDrop(w http.ResponseWriter, r *http.Request) {
	if !here(w, r) {
		return
	}
	h := s.folder()
	h.mu.Lock()
	dir, on, away := h.cfg.Dir, h.cfg.On, h.missing != ""
	h.mu.Unlock()
	name := filepath.Base(filepath.FromSlash(strings.ReplaceAll(r.URL.Query().Get("name"), "\\", "/")))
	if dir == "" || !on || away || !isDir(dir) {
		fail(w, http.StatusConflict, "there is no folder to put it in")
		return
	}
	if name == "." || name == "" || skipFile(name) {
		fail(w, http.StatusBadRequest, "a file of that name isn’t taken")
		return
	}
	name = kindleName(name, 200)
	sub := filepath.Join(dir, kindByID(kindOf(name)).Dir)
	if err := os.MkdirAll(sub, 0o755); err != nil {
		fail(w, http.StatusInternalServerError, err.Error())
		return
	}
	tmp, err := os.CreateTemp(sub, ".coming-*.part")
	if err != nil {
		fail(w, http.StatusInternalServerError, err.Error())
		return
	}
	n, err := io.Copy(tmp, http.MaxBytesReader(w, r.Body, folderBiggest))
	if e := tmp.Close(); err == nil {
		err = e
	}
	if err == nil && r.ContentLength >= 0 && n != r.ContentLength {
		err = errors.New("it didn’t arrive whole")
	}
	to := filepath.Join(sub, name)
	if err == nil {
		sum, _ := fileSum(tmp.Name())
		ext := filepath.Ext(name)
		for i := 2; exists(to); i++ {
			if s, _ := fileSum(to); s == sum { // it is there already
				_ = os.Remove(tmp.Name())
				writeJSON(w, 200, map[string]any{"ok": true, "there": true})
				return
			}
			to = filepath.Join(sub, fmt.Sprintf("%s (%d)%s", strings.TrimSuffix(name, ext), i, ext))
		}
		err = os.Rename(tmp.Name(), to)
	}
	if err != nil {
		_ = os.Remove(tmp.Name())
		fail(w, http.StatusUnprocessableEntity, err.Error())
		return
	}
	h.look()
	writeJSON(w, 200, map[string]any{"ok": true})
}

// folderTell has the bridge that runs do it; without one it is done here.
func folderTell(body map[string]any, without func(*folderHub) error) error {
	cfg, err := loadConfig(false)
	if err == nil && serverInfo(cfg) != nil {
		return adminPost(cfg, "/admin/folder", body, 30*time.Second)
	}
	if err := os.MkdirAll(dataDir(), 0o700); err != nil {
		return err
	}
	h := newFolderHub(nil, nil)
	defer h.close()
	return without(h)
}
