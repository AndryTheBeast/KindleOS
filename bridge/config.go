package main

import (
	"crypto/rand"
	"crypto/subtle"
	"encoding/json"
	"errors"
	"fmt"
	"math/big"
	"os"
	"path/filepath"
	"runtime"
	"sort"
	"sync"
	"time"
)

const (
	defaultPort  = 8018
	pairLifetime = 10 * time.Minute
	pairMaxFails = 5
)

// settingsOverride is set by --settings; see claudeSettingsPath.
var settingsOverride string

// dataDir is ~/.kindleos-bridge, or $KOSBRIDGE_HOME.
func dataDir() string {
	if d := os.Getenv("KOSBRIDGE_HOME"); d != "" {
		abs, err := filepath.Abs(expandHome(d))
		if err == nil {
			return abs
		}
		return d
	}
	return filepath.Join(homeDir(), ".kindleos-bridge")
}

func configPath() string { return filepath.Join(dataDir(), "config.json") }
func statePath() string  { return filepath.Join(dataDir(), "state.json") }
func pairPath() string   { return filepath.Join(dataDir(), "pair.json") }
func logPath() string    { return filepath.Join(dataDir(), "bridge.log") }
func chatDir() string    { return filepath.Join(dataDir(), "chat") }

// claudeSettingsPath is Claude Code's user settings file: --settings, $KOSBRIDGE_CLAUDE_SETTINGS,
// or ~/.claude/settings.json.
func claudeSettingsPath() string {
	if settingsOverride != "" {
		return expandHome(settingsOverride)
	}
	if p := os.Getenv("KOSBRIDGE_CLAUDE_SETTINGS"); p != "" {
		return expandHome(p)
	}
	return filepath.Join(homeDir(), ".claude", "settings.json")
}

// installDir is where `install` keeps its own copy of the program, so autostart survives the
// download being deleted.
func installDir() string {
	if os.Getenv("KOSBRIDGE_HOME") == "" && runtime.GOOS == "windows" {
		if la := os.Getenv("LOCALAPPDATA"); la != "" {
			return filepath.Join(la, "KindleOS")
		}
	}
	return filepath.Join(dataDir(), "bin")
}

func installedExe() string {
	name := "kosbridge"
	if runtime.GOOS == "windows" {
		name += ".exe"
	}
	return filepath.Join(installDir(), name)
}

type Device struct {
	Name   string `json:"name"`
	Paired int64  `json:"paired"`
}

type Config struct {
	Token              string            `json:"token"`
	HookToken          string            `json:"hook_token"`
	Listen             string            `json:"listen"`
	Port               int               `json:"port"`
	Hold               int               `json:"hold"`
	Claude             string            `json:"claude"`
	ChatModel          string            `json:"chat_model"`
	TaskModel          string            `json:"task_model"`
	Projects           map[string]string `json:"projects"`
	ChatTools          []string          `json:"chat_tools"`
	AllowRemoteApprove bool              `json:"allow_remote_approve"`
	NoKindleTools      bool              `json:"no_kindle_tools"` // the chat gets no KindleOS tools
	ClaudeOff          bool              `json:"claude_off"`      // the Kindle is paired, Claude isn't offered
	Devices            []Device          `json:"devices"`
}

// trialConfig changes the defaults for a trial (window.go).
var trialConfig func(*Config)

func defaultConfig() *Config {
	c := &Config{
		Listen:    "0.0.0.0",
		Port:      defaultPort,
		Hold:      600,
		Claude:    "", // "" = find it on PATH and in the usual install locations
		ChatModel: "sonnet",
		TaskModel: "sonnet",
		Projects:  map[string]string{},
		ChatTools: []string{"WebSearch", "WebFetch", "Read", "Glob", "Grep"},
		Devices:   []Device{},
	}
	if trialConfig != nil {
		trialConfig(c)
	}
	return c
}

// loadConfig reads config.json (keys it lacks keep their defaults), creating it if create is set.
// Missing tokens are generated and saved.
func loadConfig(create bool) (*Config, error) {
	c := defaultConfig()
	b, err := os.ReadFile(configPath())
	switch {
	case err == nil:
		if err := json.Unmarshal(b, c); err != nil {
			return nil, fmt.Errorf("%s: %w", configPath(), err)
		}
	case errors.Is(err, os.ErrNotExist):
		if !create {
			return nil, fmt.Errorf("no configuration at %s (run `kosbridge install` first)", configPath())
		}
	default:
		return nil, err
	}
	changed := err != nil
	if c.Token == "" {
		c.Token, changed = randomToken(24), true
	}
	if c.HookToken == "" {
		c.HookToken, changed = randomToken(24), true
	}
	if c.Port <= 0 || c.Port > 65535 {
		c.Port = defaultPort
	}
	if c.Hold <= 0 {
		c.Hold = 600
	}
	if c.Projects == nil {
		c.Projects = map[string]string{}
	}
	if changed {
		if err := c.save(); err != nil {
			return nil, err
		}
	}
	return c, nil
}

func (c *Config) save() error { // (whoever changes c holds the hub's lock, if there is a hub)
	if err := os.MkdirAll(dataDir(), 0o700); err != nil {
		return err
	}
	return writeJSONFile(configPath(), c, 0o600)
}

// projectNames lists the configured projects, sorted.
func (c *Config) projectNames() []string {
	names := make([]string, 0, len(c.Projects))
	for n := range c.Projects {
		names = append(names, n)
	}
	sort.Strings(names)
	return names
}

// projectDirs returns the project folders that exist.
func (c *Config) projectDirs() []string {
	var dirs []string
	for _, n := range c.projectNames() {
		if p := expandHome(c.Projects[n]); isDir(p) {
			dirs = append(dirs, p)
		}
	}
	return dirs
}

// ---------------------------------------------------------------- pairing codes

// A pairing code lives in pair.json so that `kosbridge pair` works whether or not the server is
// running (the server re-reads the file on every POST /pair).
type pairing struct {
	Code     string `json:"code"`
	Expires  int64  `json:"expires"`
	Failures int    `json:"failures"`
}

var pairMu sync.Mutex

func newPairCode() (string, time.Time, error) {
	n, err := rand.Int(rand.Reader, big.NewInt(1000000))
	if err != nil {
		return "", time.Time{}, err
	}
	code := fmt.Sprintf("%06d", n.Int64())
	exp := time.Now().Add(pairLifetime)
	pairMu.Lock()
	defer pairMu.Unlock()
	if err := os.MkdirAll(dataDir(), 0o700); err != nil {
		return "", time.Time{}, err
	}
	return code, exp, writeJSONFile(pairPath(), pairing{Code: code, Expires: exp.UnixMilli()}, 0o600)
}

// pairCodeWaits: a pairing code can be used just now.
func pairCodeWaits() bool {
	pairMu.Lock()
	defer pairMu.Unlock()
	b, err := os.ReadFile(pairPath())
	var p pairing
	return err == nil && json.Unmarshal(b, &p) == nil && p.Code != "" && nowMs() <= p.Expires
}

// checkPairCode reports whether code is the current pairing code; a matching code is used up,
// and a code is thrown away after pairMaxFails wrong guesses.
func checkPairCode(code string) bool {
	pairMu.Lock()
	defer pairMu.Unlock()
	b, err := os.ReadFile(pairPath())
	if err != nil {
		return false
	}
	var p pairing
	if json.Unmarshal(b, &p) != nil || p.Code == "" || nowMs() > p.Expires {
		_ = os.Remove(pairPath())
		return false
	}
	if len(code) == len(p.Code) && subtle.ConstantTimeCompare([]byte(code), []byte(p.Code)) == 1 {
		_ = os.Remove(pairPath())
		return true
	}
	p.Failures++
	if p.Failures >= pairMaxFails {
		_ = os.Remove(pairPath())
	} else {
		_ = writeJSONFile(pairPath(), p, 0o600)
	}
	return false
}
