package main

// Backups: one JSON file with every setting and every app's data (notes, tasks,
// events, habits, journal, ...). Secrets such as API keys are left out on purpose,
// so a backup can be copied around without leaking them. Backups live in
// <root>/backups, which is on the Kindle's USB drive.

import (
	"encoding/json"
	"errors"
	"fmt"
	"log"
	"net/http"
	"os"
	"path/filepath"
	"sort"
	"strings"
	"time"
)

const (
	backupFormat   = 1
	autoBackupKeep = 7
)

type backupFile struct {
	Format   int                                   `json:"format"`
	Version  string                                `json:"version"`
	Created  int64                                 `json:"created"` // unix ms
	Device   string                                `json:"device"`
	Kind     string                                `json:"kind"` // manual | auto | before-restore
	Settings map[string]any                        `json:"settings"`
	Data     map[string]map[string]json.RawMessage `json:"data"`
}

type backupInfo struct {
	Name    string `json:"name"`
	Kind    string `json:"kind"`
	Created int64  `json:"created"`
	Size    int64  `json:"size"`
	Apps    int    `json:"apps"`
	Items   int    `json:"items"`
}

func (k *Kernel) backupDir() string { return filepath.Join(k.Root, "backups") }

// snapshot gathers settings and every app's data.
func (k *Kernel) snapshot(kind string) (*backupFile, error) {
	b := &backupFile{
		Format: backupFormat, Version: Version, Created: time.Now().UnixMilli(), Kind: kind,
		Settings: k.Settings.All(), Data: map[string]map[string]json.RawMessage{},
	}
	b.Device, _ = b.Settings["deviceName"].(string)
	apps, err := os.ReadDir(k.KV.dir)
	if err != nil && !os.IsNotExist(err) {
		return nil, err
	}
	for _, a := range apps {
		if !a.IsDir() || !validID(a.Name()) {
			continue
		}
		keys, err := k.KV.Keys(a.Name())
		if err != nil {
			return nil, err
		}
		for _, key := range keys {
			if a.Name() == "calendar" && key == "feedEvents" {
				continue // rebuilt from the feeds' cached copies (calfeeds.go)
			}
			v, err := k.KV.Get(a.Name(), key)
			if err != nil || !json.Valid(v) {
				continue // skip a damaged value rather than fail the whole backup
			}
			if b.Data[a.Name()] == nil {
				b.Data[a.Name()] = map[string]json.RawMessage{}
			}
			b.Data[a.Name()][key] = v
		}
	}
	return b, nil
}

// writeBackup saves a snapshot and returns its info. Automatic backups beyond the
// last autoBackupKeep are removed, and those from before an update beyond the
// last two; manual ones are never removed automatically.
func (k *Kernel) writeBackup(kind string) (*backupInfo, error) {
	b, err := k.snapshot(kind)
	if err != nil {
		return nil, err
	}
	raw, err := json.MarshalIndent(b, "", " ")
	if err != nil {
		return nil, err
	}
	if err := os.MkdirAll(k.backupDir(), 0o755); err != nil {
		return nil, err
	}
	// two backups in the same second (a double tap) each keep their own file
	stamp := time.Now().Format("2006-01-02-150405")
	name := fmt.Sprintf("kindleos-%s-%s.json", stamp, kind)
	for n := 2; ; n++ {
		if _, err := os.Stat(filepath.Join(k.backupDir(), name)); os.IsNotExist(err) {
			break
		}
		name = fmt.Sprintf("kindleos-%s-%s-%d.json", stamp, kind, n)
	}
	if err := writeFileAtomic(filepath.Join(k.backupDir(), name), raw, 0o644); err != nil {
		return nil, err
	}
	switch kind {
	case "auto":
		k.pruneBackups(kind, autoBackupKeep)
	case "update":
		k.pruneBackups(kind, 2) // of the update that runs, and of the one before
	}
	info := infoOf(name, b, int64(len(raw)))
	return &info, nil
}

func infoOf(name string, b *backupFile, size int64) backupInfo {
	items := 0
	for _, keys := range b.Data {
		items += len(keys)
	}
	return backupInfo{Name: name, Kind: b.Kind, Created: b.Created, Size: size, Apps: len(b.Data), Items: items}
}

func (k *Kernel) readBackup(name string) (*backupFile, int64, error) {
	if !validBackupName(name) {
		return nil, 0, errors.New("invalid backup name")
	}
	raw, err := os.ReadFile(filepath.Join(k.backupDir(), name))
	if err != nil {
		return nil, 0, err
	}
	var b backupFile
	if err := json.Unmarshal(raw, &b); err != nil {
		return nil, 0, errors.New("this backup file is damaged")
	}
	if b.Format < 1 || b.Format > backupFormat {
		return nil, 0, errors.New("this backup was made by a newer KindleOS")
	}
	return &b, int64(len(raw)), nil
}

func validBackupName(n string) bool {
	base := strings.TrimSuffix(n, ".json")
	if base == n || base == "" || !validID(base) {
		return false
	}
	c := base[0] // must start with a letter or digit: no hidden or dot-only names
	return c >= 'a' && c <= 'z' || c >= 'A' && c <= 'Z' || c >= '0' && c <= '9'
}

func (k *Kernel) listBackups() []backupInfo {
	out := []backupInfo{}
	ents, err := os.ReadDir(k.backupDir())
	if err != nil {
		return out
	}
	for _, e := range ents {
		if e.IsDir() || !validBackupName(e.Name()) {
			continue
		}
		b, size, err := k.readBackup(e.Name())
		if err != nil {
			continue
		}
		out = append(out, infoOf(e.Name(), b, size))
	}
	sort.Slice(out, func(i, j int) bool { return out[i].Created > out[j].Created })
	return out
}

func (k *Kernel) pruneBackups(kind string, keep int) {
	n := 0
	for _, b := range k.listBackups() { // newest first
		if b.Kind != kind {
			continue
		}
		if n++; n > keep {
			_ = os.Remove(filepath.Join(k.backupDir(), b.Name))
		}
	}
}

// restore replaces the settings and, for every app in the backup, that app's
// data. Apps the backup doesn't mention are left alone. A "before-restore"
// backup is taken first, so a restore can always be undone.
func (k *Kernel) restore(name string) error {
	b, _, err := k.readBackup(name)
	if err != nil {
		return err
	}
	// Everything is looked at first: a backup that isn't right changes nothing.
	if len(b.Settings) == 0 && len(b.Data) == 0 {
		return errors.New("there is nothing in that backup")
	}
	for app, keys := range b.Data {
		if !validID(app) {
			return errors.New("that backup is damaged: nothing was changed")
		}
		for key, v := range keys {
			if !validID(key) || !json.Valid(v) {
				return errors.New("that backup is damaged: nothing was changed")
			}
		}
	}
	if _, err := k.writeBackup("before-restore"); err != nil {
		return fmt.Errorf("couldn't save the current state first: %w", err)
	}
	if len(b.Settings) > 0 {
		// what an older backup doesn't know is as in a new KindleOS, inside
		// the groups too
		settings := DefaultSettings()
		sameKind(b.Settings, k.Settings.like, "")
		deepMerge(settings, b.Settings)
		k.Settings.mu.Lock()
		k.Settings.data = settings
		k.Settings.mu.Unlock()
		if err := k.Settings.save(); err != nil {
			return err
		}
	}
	for app, keys := range b.Data {
		// first what comes, then away with what isn't in it: with no room
		// left, what was there stays
		for key, v := range keys {
			if err := k.KV.Put(app, key, v); err != nil {
				return fmt.Errorf("not everything came back: %w", err)
			}
		}
		old, _ := k.KV.Keys(app)
		for _, key := range old {
			if _, ok := keys[key]; !ok {
				_ = k.KV.Delete(app, key)
			}
		}
	}
	k.Events.Publish("settings", k.Settings.All())
	go k.Feeds.Refresh(false) // the restore dropped the feeds' events: rebuild them
	return nil
}

// runAutoBackup takes a daily backup while the "autoBackup" setting is on
// (it is on by default). It checks every hour, so a Kindle that sleeps a lot
// still gets one soon after it wakes.
func (k *Kernel) runAutoBackup() {
	time.Sleep(2 * time.Minute) // let the boot settle
	for {
		k.autoBackupOnce()
		time.Sleep(time.Hour)
	}
}

// autoBackupOnce makes the daily backup if it's due, then pushes the newest
// backup if it hasn't gone out (also retrying a push that failed, e.g. with
// Wi-Fi off). It reports whether it made a backup.
func (k *Kernel) autoBackupOnce() bool {
	made := false
	if k.Settings.Bool("autoBackup", true) {
		var last int64
		for _, b := range k.listBackups() {
			if b.Kind == "auto" {
				last = b.Created
				break
			}
		}
		if ageOf(time.UnixMilli(last)) > 24*time.Hour {
			if _, err := k.writeBackup("auto"); err != nil {
				log.Printf("auto backup: %v", err)
			} else {
				made = true
			}
		}
	}
	k.Pusher.pushIfDue()
	return made
}

func (k *Kernel) backupRoutes(mux *routeMux) {
	// GET → list; POST → back up now
	mux.HandleFunc("/api/backups", func(w http.ResponseWriter, r *http.Request) {
		switch r.Method {
		case http.MethodGet:
			writeJSON(w, map[string]any{"backups": k.listBackups(), "folder": k.backupDir()})
		case http.MethodPost:
			info, err := k.writeBackup("manual")
			if err != nil {
				writeErr(w, 500, err)
				return
			}
			writeJSON(w, info)
		default:
			writeErr(w, 405, errors.New("method not allowed"))
		}
	})
	// POST /api/backups/restore {name}
	mux.HandleFunc("/api/backups/restore", func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodPost {
			writeErr(w, 405, errors.New("POST only"))
			return
		}
		var in struct{ Name string }
		if err := readJSON(r, &in); err != nil {
			writeErr(w, 400, err)
			return
		}
		if err := k.restore(in.Name); err != nil {
			writeErr(w, 400, err)
			return
		}
		writeJSON(w, map[string]bool{"ok": true})
	})
	// DELETE /api/backups/<name>
	mux.HandleFunc("/api/backups/", func(w http.ResponseWriter, r *http.Request) {
		name := strings.TrimPrefix(r.URL.Path, "/api/backups/")
		if r.Method != http.MethodDelete {
			writeErr(w, 405, errors.New("DELETE only"))
			return
		}
		if !validBackupName(name) {
			writeErr(w, 400, errors.New("invalid backup name"))
			return
		}
		if err := os.Remove(filepath.Join(k.backupDir(), name)); err != nil && !os.IsNotExist(err) {
			writeErr(w, 500, err)
			return
		}
		writeJSON(w, map[string]bool{"ok": true})
	})
}
