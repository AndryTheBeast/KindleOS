package main

// Claude on KindleOS runs on the user's own computer: kosbridge (bridge/)
// drives the Claude Code CLI there, signed in with the user's own account,
// and relays Claude Code hooks (sessions, permission requests) to the Kindle.
// The Kindle holds no Claude credential, only the bridge address and the
// token it got by pairing. This file is the kernel side: pairing, and a thin
// authenticated proxy so the shell never sees the bridge token.

import (
	"bytes"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"strings"
	"time"
)

const bridgeSecret = "claudeBridge"

func (k *Kernel) bridgeURL() string {
	return strings.TrimRight(k.Settings.String("claude.bridge"), "/")
}

// normalizeBridge turns "192.168.1.20", "192.168.1.20:8018" or a full URL
// into "http://host:port".
func normalizeBridge(in string) (string, error) {
	in = strings.TrimSpace(in)
	if in == "" {
		return "", errors.New("enter the address kosbridge shows")
	}
	if !strings.Contains(in, "://") {
		in = "http://" + in
	}
	u, err := url.Parse(in)
	if err != nil || u.Host == "" || (u.Scheme != "http" && u.Scheme != "https") {
		return "", errors.New("that doesn't look like an address")
	}
	if u.Port() == "" && u.Scheme == "http" {
		u.Host += ":8018"
	}
	return u.Scheme + "://" + u.Host, nil
}

var bridgeClient = &http.Client{Timeout: 70 * time.Second}

func (k *Kernel) claudeRoutes(mux *routeMux) {
	mux.HandleFunc("/api/claude/status", func(w http.ResponseWriter, r *http.Request) {
		writeJSON(w, map[string]any{"paired": k.bridgePaired(), "bridge": k.bridgeURL()})
	})

	mux.HandleFunc("/api/claude/find", func(w http.ResponseWriter, r *http.Request) { // bridgelook.go
		if r.Method == http.MethodPost {
			k.lookForBridges()
		}
		writeJSON(w, k.bridgeLookStatus())
	})

	// POST {address, code}: ask the bridge for a token with the pairing code
	// shown on the computer.
	mux.HandleFunc("/api/claude/pair", func(w http.ResponseWriter, r *http.Request) {
		var in struct{ Address, Code string }
		if err := readJSON(r, &in); err != nil {
			writeErr(w, 400, err)
			return
		}
		base, err := normalizeBridge(in.Address)
		if err != nil {
			writeErr(w, 400, err)
			return
		}
		body, _ := json.Marshal(map[string]string{
			"code":   strings.TrimSpace(in.Code),
			"device": k.Settings.String("deviceName"),
		})
		c := &http.Client{Timeout: 10 * time.Second}
		resp, err := c.Post(base+"/pair", "application/json", bytes.NewReader(body))
		if err != nil {
			writeErr(w, 502, fmt.Errorf("can't reach the computer at %s: is kosbridge open on it, on the same Wi-Fi?", base))
			return
		}
		defer resp.Body.Close()
		var out struct {
			Token string `json:"token"`
			Error string `json:"error"`
		}
		json.NewDecoder(io.LimitReader(resp.Body, 1<<16)).Decode(&out)
		if resp.StatusCode != 200 || out.Token == "" {
			msg := "the computer refused the code: take the one it shows now"
			if out.Error != "" {
				msg = out.Error
			}
			writeErr(w, 403, errors.New(msg))
			return
		}
		if err := k.Secrets.Set(bridgeSecret, out.Token); err != nil {
			writeErr(w, 500, err)
			return
		}
		k.Settings.Merge(map[string]any{"claude": map[string]any{"bridge": base}})
		k.Events.Publish("settings", map[string]any{"claude": map[string]any{"bridge": base}})
		k.Door.forget() // (another computer, another local AI)
		k.pcMet(r.Context())
		k.Folder.Parted() // (another computer may have another folder, or none)
		k.Folder.Now()
		writeJSON(w, map[string]any{"ok": true, "bridge": base})
	})

	mux.HandleFunc("/api/claude/unpair", func(w http.ResponseWriter, r *http.Request) {
		k.Secrets.Set(bridgeSecret, nil)
		k.Folder.Parted()
		k.Door.forget()
		k.pcForget(false)
		writeJSON(w, map[string]any{"ok": true})
	})

	// /api/claude/b/<path> → <bridge>/<path>, with the bridge token added.
	mux.HandleFunc("/api/claude/b/", func(w http.ResponseWriter, r *http.Request) {
		base := k.bridgeURL()
		tok, _ := k.Secrets.Get(bridgeSecret).(string)
		if base == "" || tok == "" {
			writeErr(w, 409, errNoPC)
			return
		}
		path := strings.TrimPrefix(r.URL.Path, "/api/claude/b")
		q := r.URL.Query()
		q.Del("token") // our own kernel token never goes to the bridge
		target := base + path
		if enc := q.Encode(); enc != "" {
			target += "?" + enc
		}
		req, err := http.NewRequestWithContext(r.Context(), r.Method, target, io.LimitReader(r.Body, 1<<20))
		if err != nil {
			writeErr(w, 400, err)
			return
		}
		req.Header.Set("X-Bridge-Token", tok)
		if ct := r.Header.Get("Content-Type"); ct != "" {
			req.Header.Set("Content-Type", ct)
		}
		resp, err := bridgeClient.Do(req)
		if err != nil {
			if r.Context().Err() != nil {
				return
			}
			k.bridgeFailed()
			writeErr(w, 502, errPCAway)
			return
		}
		defer resp.Body.Close()
		k.bridgeOK()
		if resp.StatusCode == 401 || resp.StatusCode == 403 {
			writeErr(w, 401, k.pcRefused(tok))
			return
		}
		// whole, or not at all: a computer that goes to sleep in the middle
		// of its answer left the page with half of one
		body, err := readAnswer(resp, 4<<20)
		if err != nil {
			if r.Context().Err() != nil {
				return
			}
			k.bridgeFailed()
			writeErr(w, 502, errors.New("your computer went away in the middle of its answer"))
			return
		}
		if len(body) > 0 && !json.Valid(body) { // a hotel's sign-in page, another program at that address
			code := resp.StatusCode
			if code < 400 {
				code = 502
			}
			if isPage(body) {
				writeErr(w, code, errSignIn)
				return
			}
			writeErr(w, code, errors.New("what answers at that address isn’t kosbridge"))
			return
		}
		w.Header().Set("Content-Type", "application/json; charset=utf-8")
		w.WriteHeader(resp.StatusCode)
		_, _ = w.Write(body)
		switch {
		case resp.StatusCode == 200 && path == "/state":
			// the Notifications list notices Claude's tasks finishing
			k.Notify.sawProxy(r.Method, path, body)
			var who struct{ Host string }
			_ = json.Unmarshal(body, &who)
			k.pcHeard(&who)
		case resp.StatusCode < 300:
			k.Notify.sawProxy(r.Method, path, nil)
		}
	})
}
