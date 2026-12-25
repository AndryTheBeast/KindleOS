package main

import (
	"bytes"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"os"
	"regexp"
)

// Claude Code's settings.json is edited keeping its key order and every value the bridge doesn't
// own exactly as it was. A hook is the bridge's when it is an http hook to 127.0.0.1:<port>/hook
// carrying an X-Bridge-Token header.

type kv struct {
	K string
	V json.RawMessage
}

// decodeObject reads a JSON object keeping its key order.
func decodeObject(b []byte) ([]kv, error) {
	dec := json.NewDecoder(bytes.NewReader(b))
	t, err := dec.Token()
	if err != nil {
		return nil, err
	}
	if d, ok := t.(json.Delim); !ok || d != '{' {
		return nil, errors.New("not a JSON object")
	}
	var out []kv
	for dec.More() {
		t, err := dec.Token()
		if err != nil {
			return nil, err
		}
		k, _ := t.(string)
		var v json.RawMessage
		if err := dec.Decode(&v); err != nil {
			return nil, err
		}
		out = append(out, kv{k, v})
	}
	if _, err := dec.Token(); err != nil {
		return nil, err
	}
	if _, err := dec.Token(); err != io.EOF {
		return nil, errors.New("trailing data after the JSON object")
	}
	return out, nil
}

func encodeObject(o []kv) json.RawMessage {
	var b bytes.Buffer
	b.WriteByte('{')
	for i, e := range o {
		if i > 0 {
			b.WriteByte(',')
		}
		k, _ := json.Marshal(e.K)
		b.Write(k)
		b.WriteByte(':')
		b.Write(e.V)
	}
	b.WriteByte('}')
	return b.Bytes()
}

func getKey(o []kv, k string) (json.RawMessage, int) {
	for i, e := range o {
		if e.K == k {
			return e.V, i
		}
	}
	return nil, -1
}

var ourHookURL = regexp.MustCompile(`^http://127\.0\.0\.1:\d+/hook$`)

func isOurGroup(g json.RawMessage) bool {
	var grp struct {
		Hooks []struct {
			Type    string            `json:"type"`
			URL     string            `json:"url"`
			Headers map[string]string `json:"headers"`
		} `json:"hooks"`
	}
	if json.Unmarshal(g, &grp) != nil {
		return false
	}
	for _, h := range grp.Hooks {
		if _, tok := h.Headers["X-Bridge-Token"]; h.Type == "http" && ourHookURL.MatchString(h.URL) && tok {
			return true
		}
	}
	return false
}

// editHooks removes the bridge's hooks from Claude Code's settings and, if cfg is not nil, adds
// them again for cfg. The first change backs settings.json up to settings.json.kindleos-backup.
// It returns how many of the bridge's hook groups were removed.
func editHooks(path string, cfg *Config) (removed int, err error) {
	raw, err := os.ReadFile(path)
	if err != nil && !errors.Is(err, os.ErrNotExist) {
		return 0, err
	}
	var top []kv
	if len(bytes.TrimSpace(raw)) > 0 {
		if top, err = decodeObject(raw); err != nil {
			return 0, fmt.Errorf("%s is not valid JSON (%v); not touching it", path, err)
		}
	}
	var hooks []kv
	hv, hi := getKey(top, "hooks")
	if hi >= 0 && !bytes.Equal(bytes.TrimSpace(hv), []byte("null")) {
		if hooks, err = decodeObject(hv); err != nil {
			return 0, fmt.Errorf("%s: \"hooks\" is not an object (%v); not touching it", path, err)
		}
	}
	// take ours out
	var kept []kv
	for _, e := range hooks {
		var groups []json.RawMessage
		if json.Unmarshal(e.V, &groups) != nil {
			kept = append(kept, e)
			continue
		}
		var rest []json.RawMessage
		for _, g := range groups {
			if isOurGroup(g) {
				removed++
			} else {
				rest = append(rest, g)
			}
		}
		if len(rest) == len(groups) {
			kept = append(kept, e)
		} else if len(rest) > 0 {
			b, _ := json.Marshal(rest)
			kept = append(kept, kv{e.K, b})
		}
	}
	hooks = kept
	// and put them back
	if cfg != nil {
		url := fmt.Sprintf("http://127.0.0.1:%d/hook", cfg.Port)
		for _, ev := range hookEvents(cfg.Hold) {
			type httpHook struct {
				Type    string            `json:"type"`
				URL     string            `json:"url"`
				Timeout int               `json:"timeout"`
				Headers map[string]string `json:"headers"`
			}
			group := map[string]any{"hooks": []httpHook{{"http", url, ev.Timeout,
				map[string]string{"X-Bridge-Token": cfg.HookToken}}}}
			v, i := getKey(hooks, ev.Name)
			var groups []json.RawMessage
			if i >= 0 {
				_ = json.Unmarshal(v, &groups)
			}
			gb, _ := json.Marshal(group)
			groups = append(groups, gb)
			b, _ := json.Marshal(groups)
			if i >= 0 {
				hooks[i].V = b
			} else {
				hooks = append(hooks, kv{ev.Name, b})
			}
		}
	}
	if cfg == nil && removed == 0 {
		return 0, nil // nothing to do: leave the file alone
	}
	switch {
	case len(hooks) > 0 && hi >= 0:
		top[hi].V = encodeObject(hooks)
	case len(hooks) > 0:
		top = append(top, kv{"hooks", encodeObject(hooks)})
	case hi >= 0:
		top = append(top[:hi:hi], top[hi+1:]...)
	}
	var out bytes.Buffer
	if err := json.Indent(&out, encodeObject(top), "", "  "); err != nil {
		return 0, err
	}
	out.WriteByte('\n')
	if len(raw) > 0 {
		backup := path + ".kindleos-backup"
		if !exists(backup) {
			if err := os.WriteFile(backup, raw, 0o600); err != nil {
				return 0, fmt.Errorf("backing up %s: %w", path, err)
			}
		}
	}
	perm := os.FileMode(0o600)
	if st, err := os.Stat(path); err == nil {
		perm = st.Mode().Perm()
	}
	return removed, writeFileAtomic(path, out.Bytes(), perm)
}

// hooksInstalled counts the bridge's hook groups in the settings file.
func hooksInstalled(path string) int {
	raw, err := os.ReadFile(path)
	if err != nil {
		return 0
	}
	var s struct {
		Hooks map[string][]json.RawMessage `json:"hooks"`
	}
	if json.Unmarshal(raw, &s) != nil {
		return 0
	}
	n := 0
	for _, groups := range s.Hooks {
		for _, g := range groups {
			if isOurGroup(g) {
				n++
			}
		}
	}
	return n
}
