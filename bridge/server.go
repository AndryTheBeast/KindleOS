package main

import (
	"context"
	"crypto/hmac"
	"crypto/sha256"
	"crypto/subtle"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"log"
	"net"
	"net/http"
	"os"
	"os/signal"
	"path/filepath"
	"strconv"
	"strings"
	"sync"
	"sync/atomic"
	"time"
)

type server struct {
	hub  *Hub
	cfg  *Config
	stop context.CancelFunc
	lab  *labHub // the remote test lab (lab.go), made on first use
	asks asks    // single questions (ask.go)

	ai     *aiHub // the local AI (ai.go), made on first use
	aiOnce sync.Once

	folders    *folderHub // the user's folder for the Kindle (folder.go), made on first use
	folderOnce sync.Once

	asked atomic.Int64 // when somebody else on the network last asked who we are
}

func writeJSON(w http.ResponseWriter, code int, v any) {
	b, err := json.Marshal(v)
	if err != nil {
		code, b = 500, []byte(`{"error":"encoding"}`)
	}
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.Header().Set("Cache-Control", "no-store")
	w.Header().Set("Content-Length", strconv.Itoa(len(b)))
	w.WriteHeader(code)
	_, _ = w.Write(b)
}

func fail(w http.ResponseWriter, code int, msg string) {
	writeJSON(w, code, map[string]string{"error": msg})
}

func readJSON(w http.ResponseWriter, r *http.Request, v any) bool {
	b, err := io.ReadAll(http.MaxBytesReader(w, r.Body, 1<<20))
	if err == nil && len(strings.TrimSpace(string(b))) == 0 {
		b = []byte("{}")
	}
	if err == nil {
		err = json.Unmarshal(b, v)
	}
	if err != nil {
		fail(w, http.StatusBadRequest, "bad JSON: "+err.Error())
		return false
	}
	return true
}

func tokenOK(got, want string) bool {
	return want != "" && subtle.ConstantTimeCompare([]byte(got), []byte(want)) == 1
}

func isLoopback(r *http.Request) bool {
	host, _, err := net.SplitHostPort(r.RemoteAddr)
	if err != nil {
		host = r.RemoteAddr
	}
	ip := net.ParseIP(host)
	return ip != nil && ip.IsLoopback()
}

// proxied: came through a proxy such as Tailscale Funnel/Serve or a reverse proxy, so possibly from
// anywhere. Unless allow_remote_approve is set, the token alone then may not allow tool use,
// switch Away on, or hand work to projects.
func proxied(r *http.Request) bool {
	for _, k := range []string{"X-Forwarded-For", "X-Forwarded-Host", "Forwarded", "Tailscale-Funnel-Request", "X-Real-Ip"} {
		if r.Header.Get(k) != "" {
			return true
		}
	}
	return false
}

func (s *server) trusted(r *http.Request) bool { return s.cfg.AllowRemoteApprove || !proxied(r) }

func (s *server) auth(next http.HandlerFunc) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		s.hub.mu.Lock()
		tok := s.cfg.Token
		s.hub.mu.Unlock()
		if !tokenOK(r.Header.Get("X-Bridge-Token"), tok) {
			fail(w, http.StatusUnauthorized, "missing or wrong X-Bridge-Token (pair first)")
			return
		}
		next(w, r)
	}
}

func (s *server) routes() http.Handler {
	mux := http.NewServeMux()
	mux.HandleFunc("GET /{$}", s.info)
	mux.HandleFunc("POST /pair", s.pair)
	mux.HandleFunc("GET /hello", s.hello)
	mux.HandleFunc("GET /about", s.auth(s.about))
	mux.HandleFunc("GET /state", s.auth(s.state))
	mux.HandleFunc("POST /chat", s.auth(s.chat))
	mux.HandleFunc("POST /chat/new", s.auth(s.chatNew))
	mux.HandleFunc("POST /chat/stop", s.auth(s.chatStop))
	mux.HandleFunc("POST /ask", s.auth(s.askNew)) // ask.go
	mux.HandleFunc("GET /ask", s.auth(s.askGet))
	mux.HandleFunc("POST /ask/stop", s.auth(s.askStop))
	mux.HandleFunc("GET /ai", s.auth(s.aiInfo)) // ai.go
	mux.HandleFunc("POST /ai/ask", s.auth(s.aiAsk))
	mux.HandleFunc("GET /ai/ask", s.auth(s.aiGet))
	mux.HandleFunc("POST /ai/ask/stop", s.auth(s.aiStop))
	mux.HandleFunc("GET /admin/ai", s.auth(s.aiAdminGet))
	mux.HandleFunc("POST /admin/ai", s.auth(s.aiAdminPost))
	mux.HandleFunc("POST /away", s.auth(s.away))
	mux.HandleFunc("POST /approve", s.auth(s.approve))
	mux.HandleFunc("POST /delegate", s.auth(s.delegate))
	mux.HandleFunc("POST /hook", s.hook)
	mux.HandleFunc("POST /kos/call", s.kosCallHTTP)
	mux.HandleFunc("POST /kos/answer", s.auth(s.kosAnswerHTTP))
	mux.HandleFunc("POST /admin/shutdown", s.auth(s.shutdown))
	mux.HandleFunc("POST /admin/claude", s.auth(s.adminClaude))
	mux.HandleFunc("POST /admin/forget", s.auth(s.adminForget))
	mux.HandleFunc("GET /dev/app", s.auth(s.devApp))
	mux.HandleFunc("POST /dev/log", s.auth(s.devLog))
	mux.HandleFunc("GET /sync/files", s.auth(s.syncFiles))
	mux.HandleFunc("POST /sync/put", s.auth(s.syncPut))
	mux.HandleFunc("POST /sync/delete", s.auth(s.syncDelete))
	mux.HandleFunc("POST /sync/append", s.auth(s.syncAppend))
	mux.HandleFunc("POST /folder/ask", s.auth(s.folderAsk)) // folder_kindle.go
	mux.HandleFunc("GET /folder/get", s.auth(s.folderGet))
	mux.HandleFunc("GET /folder/up", s.auth(s.folderUp))
	mux.HandleFunc("POST /folder/up", s.auth(s.folderUp))
	mux.HandleFunc("GET /admin/folder", s.auth(s.folderAdmin)) // folder_view.go
	mux.HandleFunc("POST /admin/folder", s.auth(s.folderAdmin))
	mux.HandleFunc("GET /admin/folder/item", s.auth(s.folderItemHTTP))
	mux.HandleFunc("GET /admin/folder/pic", s.auth(s.folderPic))
	mux.HandleFunc("GET /admin/folder/dirs", s.auth(s.folderDirs))
	mux.HandleFunc("GET /admin/folder/count", s.auth(s.folderCount))
	mux.HandleFunc("POST /admin/folder/drop", s.auth(s.folderDrop))
	mux.HandleFunc("GET /lab/next", s.auth(s.labNext))
	mux.HandleFunc("POST /lab/result", s.auth(s.labResultHTTP))
	mux.HandleFunc("GET /lab/build", s.auth(s.labBuildHTTP))
	mux.HandleFunc("GET /lab/build/file", s.auth(s.labBuildFile))
	mux.HandleFunc("POST /lab/run", s.labRun)
	mux.HandleFunc("POST /lab/await", s.labAwait)
	mux.HandleFunc("POST /lab/stage", s.labStage)
	mux.HandleFunc("POST /lab/pack", s.labPackStage)
	mux.HandleFunc("GET /lab/pack/file", s.auth(s.labPackFile))
	mux.HandleFunc("GET /lab/status", s.labStatus)
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		// The Kindle's browser may call from another origin; the token still guards everything.
		w.Header().Set("Access-Control-Allow-Origin", "*")
		w.Header().Set("Access-Control-Allow-Headers", "X-Bridge-Token, Content-Type")
		w.Header().Set("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
		if r.Method == http.MethodOptions {
			w.WriteHeader(http.StatusNoContent)
			return
		}
		mux.ServeHTTP(w, r)
	})
}

func (s *server) info(w http.ResponseWriter, r *http.Request) {
	s.hub.mu.Lock()
	paired := len(s.cfg.Devices) > 0
	s.hub.mu.Unlock()
	out := map[string]any{"name": "KindleOS Claude bridge", "version": Version, "paired": paired, "open": false}
	// A Kindle that looks for a computer to pair with asks this (kernel/bridgelook.go).
	// The computer's name is told only while a pairing code is waiting on its screen.
	if pairCodeWaits() {
		out["open"], out["host"] = true, hostName()
	}
	if !isLoopback(r) {
		s.asked.Store(nowMs())
	} else {
		out["asked"] = s.asked.Load() // for the window: has any Kindle asked yet?
	}
	writeJSON(w, 200, out)
}

// hello proves to a Kindle looking for its bridge (after the computer's
// address changed) that this is the one it paired with, without the token
// crossing the network: HMAC-SHA256(token, "kosbridge hello " + nonce). A
// nonce is the Kindle's own random value, so an answer can't be replayed.
func (s *server) hello(w http.ResponseWriter, r *http.Request) {
	nonce := r.URL.Query().Get("nonce")
	s.hub.mu.Lock()
	tok := s.cfg.Token
	s.hub.mu.Unlock()
	if len(nonce) < 16 || len(nonce) > 128 || tok == "" {
		fail(w, http.StatusBadRequest, "a nonce of 16 to 128 characters, and a paired Kindle, are needed")
		return
	}
	m := hmac.New(sha256.New, []byte(tok))
	m.Write([]byte("kosbridge hello " + nonce))
	writeJSON(w, 200, map[string]any{"name": "KindleOS Claude bridge", "version": Version, "proof": hex.EncodeToString(m.Sum(nil))})
}

func (s *server) pair(w http.ResponseWriter, r *http.Request) {
	var req struct {
		Code   string `json:"code"`
		Device string `json:"device"`
	}
	if !readJSON(w, r, &req) {
		return
	}
	if !checkPairCode(strings.TrimSpace(req.Code)) {
		log.Printf("pair: wrong or expired code from %s", r.RemoteAddr)
		fail(w, http.StatusForbidden, "wrong or expired code: take the one the computer shows now")
		return
	}
	name := clip(oneLine(req.Device), 60)
	if name == "" {
		name = "Kindle"
	}
	s.hub.mu.Lock()
	s.cfg.Devices = append(s.cfg.Devices, Device{Name: name, Paired: nowMs()})
	err := s.cfg.save()
	tok := s.cfg.Token
	s.hub.bump()
	s.hub.mu.Unlock()
	if err != nil {
		log.Printf("pair: saving config: %v", err)
	}
	log.Printf("pair: %q paired from %s", name, r.RemoteAddr)
	writeJSON(w, 200, map[string]string{"token": tok})
}

// about: who this computer is and what it does for the Kindle, in one small
// answer (Settings › Your computer; the local AI has its own, GET /ai). Of the
// Markdown folder only the name: where it lies is nobody's business there.
func (s *server) about(w http.ResponseWriter, r *http.Request) {
	s.hub.mu.Lock()
	host, on, bin := s.hub.host, !s.cfg.ClaudeOff, s.cfg.Claude
	s.hub.mu.Unlock()
	_, err := findClaude(bin)
	folder := ""
	if f := syncFolder(); f != "" {
		folder = filepath.Base(f)
	}
	writeJSON(w, 200, map[string]any{"host": host, "version": Version,
		"claude": map[string]bool{"on": on, "there": err == nil}, "folder": folder})
}

func (s *server) state(w http.ResponseWriter, r *http.Request) {
	q := r.URL.Query()
	since, _ := strconv.ParseInt(q.Get("since"), 10, 64)
	wait, _ := strconv.Atoi(q.Get("wait"))
	wait = max(0, min(wait, 50))
	if q.Get("peek") == "1" {
		// KindleOS's kernel checking on tasks for its notifications: an
		// answer now, and it doesn't count as the Claude app being open
		// (KindleOS tool calls would otherwise wait for an app that isn't there).
		writeJSON(w, 200, s.hub.snapshot())
		return
	}
	s.hub.seen(+1)
	if q.Has("since") {
		s.hub.wait(r.Context(), since, time.Duration(wait)*time.Second)
	}
	s.hub.seen(-1)
	writeJSON(w, 200, s.hub.snapshot())
}

func (s *server) chat(w http.ResponseWriter, r *http.Request) {
	var req struct {
		Text string `json:"text"`
	}
	if !readJSON(w, r, &req) {
		return
	}
	text := strings.TrimSpace(req.Text)
	if text == "" {
		fail(w, http.StatusBadRequest, "empty text")
		return
	}
	if s.claudeOff(w) {
		return
	}
	if len(text) > 100000 {
		fail(w, http.StatusRequestEntityTooLarge, "text too long")
		return
	}
	if err := s.hub.startChat(text, s.trusted(r)); err != nil {
		fail(w, http.StatusConflict, "busy: Claude is still answering")
		return
	}
	writeJSON(w, http.StatusAccepted, map[string]bool{"ok": true})
}

func (s *server) chatNew(w http.ResponseWriter, r *http.Request) {
	if s.hub.newChat() != nil {
		fail(w, http.StatusConflict, "busy: stop the answer first")
		return
	}
	writeJSON(w, 200, map[string]bool{"ok": true})
}

func (s *server) chatStop(w http.ResponseWriter, r *http.Request) {
	writeJSON(w, 200, map[string]bool{"stopped": s.hub.stopChat()})
}

func (s *server) away(w http.ResponseWriter, r *http.Request) {
	var req struct {
		On *bool `json:"on"`
	}
	if !readJSON(w, r, &req) {
		return
	}
	if req.On == nil {
		fail(w, http.StatusBadRequest, `need {"on": true|false}`)
		return
	}
	if *req.On && !s.trusted(r) {
		fail(w, http.StatusForbidden, "Away mode can only be switched on from your own network")
		return
	}
	s.hub.setAway(*req.On)
	log.Printf("away: %v", *req.On)
	writeJSON(w, 200, map[string]bool{"away": *req.On})
}

func (s *server) approve(w http.ResponseWriter, r *http.Request) {
	var req struct {
		ID       string `json:"id"`
		Decision string `json:"decision"`
	}
	if !readJSON(w, r, &req) {
		return
	}
	if req.Decision != "allow" && req.Decision != "deny" {
		fail(w, http.StatusBadRequest, `decision must be "allow" or "deny"`)
		return
	}
	if req.Decision == "allow" && !s.trusted(r) {
		fail(w, http.StatusForbidden, "allowing is only possible from your own network")
		return
	}
	if !s.hub.approve(req.ID, req.Decision) {
		fail(w, http.StatusNotFound, "no such request (answered, timed out or withdrawn)")
		return
	}
	writeJSON(w, 200, map[string]bool{"ok": true})
}

func (s *server) delegate(w http.ResponseWriter, r *http.Request) {
	var req struct {
		Project string `json:"project"`
		Task    string `json:"task"`
	}
	if !readJSON(w, r, &req) {
		return
	}
	if !s.trusted(r) {
		fail(w, http.StatusForbidden, "handing work over is only possible from your own network")
		return
	}
	if s.claudeOff(w) {
		return
	}
	if strings.TrimSpace(req.Task) == "" {
		fail(w, http.StatusBadRequest, "empty task")
		return
	}
	t, err := s.hub.delegate(strings.TrimSpace(req.Project), strings.TrimSpace(req.Task))
	switch {
	case errors.Is(err, errNoProj):
		fail(w, http.StatusNotFound, "unknown project")
	case errors.Is(err, errFull):
		fail(w, http.StatusConflict, err.Error())
	case err != nil:
		fail(w, http.StatusBadRequest, err.Error())
	default:
		writeJSON(w, http.StatusAccepted, map[string]string{"id": t.ID})
	}
}

func (s *server) hook(w http.ResponseWriter, r *http.Request) {
	if !isLoopback(r) || proxied(r) || !tokenOK(r.Header.Get("X-Bridge-Token"), s.cfg.HookToken) {
		fail(w, http.StatusForbidden, "hooks only from this computer")
		return
	}
	var ev map[string]any
	if !readJSON(w, r, &ev) {
		return
	}
	writeJSON(w, 200, s.hub.handleHook(r.Context(), ev))
}

// here: only this computer may change how its own bridge is set up.
func here(w http.ResponseWriter, r *http.Request) bool {
	if !isLoopback(r) || proxied(r) {
		fail(w, http.StatusForbidden, "only from this computer")
		return false
	}
	return true
}

// adminClaude: Claude on or off for the Kindle (the window's switch).
func (s *server) adminClaude(w http.ResponseWriter, r *http.Request) {
	var req struct {
		On bool `json:"on"`
	}
	if !here(w, r) || !readJSON(w, r, &req) {
		return
	}
	s.hub.mu.Lock()
	s.cfg.ClaudeOff = !req.On
	err := s.cfg.save()
	s.hub.bump()
	s.hub.mu.Unlock()
	if err != nil {
		fail(w, 500, err.Error())
		return
	}
	log.Printf("claude: %v", req.On)
	writeJSON(w, 200, map[string]bool{"on": req.On})
}

// adminForget: every paired Kindle needs a new code. They all hold the same
// token, so it is made anew.
func (s *server) adminForget(w http.ResponseWriter, r *http.Request) {
	if !here(w, r) {
		return
	}
	s.hub.mu.Lock()
	s.cfg.Token, s.cfg.Devices = randomToken(24), []Device{}
	err := s.cfg.save()
	s.hub.bump()
	s.hub.mu.Unlock()
	if err != nil {
		fail(w, 500, err.Error())
		return
	}
	log.Printf("pair: all Kindles forgotten")
	writeJSON(w, 200, map[string]bool{"ok": true})
}

// claudeOff says no while Claude is switched off on the computer.
func (s *server) claudeOff(w http.ResponseWriter) bool {
	s.hub.mu.Lock()
	off := s.cfg.ClaudeOff
	s.hub.mu.Unlock()
	if off {
		fail(w, http.StatusConflict, "Claude is switched off in kosbridge on the computer")
	}
	return off
}

func (s *server) shutdown(w http.ResponseWriter, r *http.Request) {
	if !here(w, r) {
		return
	}
	writeJSON(w, 200, map[string]bool{"ok": true})
	log.Printf("shutdown requested")
	go func() { time.Sleep(200 * time.Millisecond); s.stop() }()
}

// ---------------------------------------------------------------- kosbridge run

// errorlessWriter ignores write errors (stdout of a windowless process is no console).
type errorlessWriter struct{ w io.Writer }

func (e errorlessWriter) Write(p []byte) (int, error) {
	_, _ = e.w.Write(p)
	return len(p), nil
}

func setupLog() (io.Closer, error) {
	if err := os.MkdirAll(dataDir(), 0o700); err != nil {
		return nil, err
	}
	if st, err := os.Stat(logPath()); err == nil && st.Size() > 5<<20 {
		_ = os.Rename(logPath(), logPath()+".1")
	}
	f, err := os.OpenFile(logPath(), os.O_CREATE|os.O_APPEND|os.O_WRONLY, 0o600)
	if err != nil {
		return nil, err
	}
	log.SetOutput(io.MultiWriter(f, errorlessWriter{os.Stdout}))
	log.SetFlags(log.LstdFlags)
	return f, nil
}

func runServer() error {
	closer, err := setupLog()
	if err != nil {
		return err
	}
	defer closer.Close()
	cfg, err := loadConfig(true)
	if err != nil {
		return err
	}
	if err := os.MkdirAll(chatDir(), 0o700); err != nil {
		return err
	}
	hub := newHub(cfg)
	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt)
	defer stop()
	srv := &server{hub: hub, cfg: cfg, stop: stop}
	addr := net.JoinHostPort(cfg.Listen, strconv.Itoa(cfg.Port))
	ln, err := net.Listen("tcp", addr)
	if err != nil {
		return fmt.Errorf("listen on %s: %w (is the bridge already running?)", addr, err)
	}
	hs := &http.Server{
		Handler:           srv.routes(),
		ReadHeaderTimeout: 15 * time.Second,
		IdleTimeout:       120 * time.Second,
		// no WriteTimeout: long polls take up to 50 s and held permission requests up to `hold`
		BaseContext: func(net.Listener) context.Context { return ctx },
	}
	go hub.saver(ctx)
	srv.folder()
	go func() {
		<-ctx.Done()
		sctx, cancel := context.WithTimeout(context.Background(), 3*time.Second)
		defer cancel()
		_ = hs.Shutdown(sctx)
	}()
	bin, cerr := findClaude(cfg.Claude)
	if cerr != nil {
		log.Printf("warning: %v", cerr)
	}
	log.Printf("KindleOS Claude bridge %s on %s (data %s, claude %s)", Version, addr, dataDir(), bin)
	for _, a := range lanAddresses() {
		log.Printf("  reachable at http://%s:%d", a, cfg.Port)
	}
	err = hs.Serve(ln)
	hub.stopChat()
	srv.asks.stopAll()
	srv.folder().close()
	srv.aiHub().close() // its program ends with us
	hub.mu.Lock()
	hub.dirty = true
	hub.mu.Unlock()
	hub.save()
	log.Printf("stopped")
	if errors.Is(err, http.ErrServerClosed) {
		return nil
	}
	return err
}
