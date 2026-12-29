package main

// routeMux is an http.ServeMux that remembers every path registered on it, so
// the self-test can prove that each route has a check (see selftest.go and
// TestEveryRouteHasASelfTest).

import (
	"net/http"
	"sort"
	"sync"
	"time"
)

type routeMux struct {
	*http.ServeMux
	mu    sync.Mutex
	paths []string
	hits  map[string]int
	took  map[string]*routeTime
}

// routeTime: how long a route's answers took. The page waits for them, so the slow ones are
// what `kosbridge lab slow` lists.
type routeTime struct {
	n, late int // answers, and those of 50 ms or more
	sum     time.Duration
	worst   time.Duration
}

const routeLate = 50 * time.Millisecond

func newRouteMux() *routeMux {
	return &routeMux{ServeMux: http.NewServeMux(), hits: map[string]int{}, took: map[string]*routeTime{}}
}

// time notes how long an answer took (the shell's long question for events is no answer).
func (m *routeMux) time(p string, from time.Time) {
	if p == "/api/events" {
		return
	}
	d := time.Since(from)
	m.mu.Lock()
	defer m.mu.Unlock()
	t := m.took[p]
	if t == nil {
		t = &routeTime{}
		m.took[p] = t
	}
	t.n++
	t.sum += d
	if d >= routeLate {
		t.late++
	}
	if d > t.worst {
		t.worst = d
	}
}

// slowRoutes: the routes whose slowest answer took at least so many milliseconds since kosd
// started, the one that cost the page most of its waiting first.
func (k *Kernel) slowRoutes(over int) []map[string]any {
	out := []map[string]any{}
	m := k.routes
	if m == nil {
		return out
	}
	m.mu.Lock()
	defer m.mu.Unlock()
	for p, t := range m.took {
		if t.worst < time.Duration(over)*time.Millisecond {
			continue
		}
		out = append(out, map[string]any{"path": p, "answers": t.n, "late": t.late, "meanMs": (t.sum / time.Duration(t.n)).Milliseconds(),
			"worstMs": t.worst.Milliseconds(), "allMs": t.sum.Milliseconds()})
	}
	sort.Slice(out, func(i, j int) bool { return out[i]["allMs"].(int64) > out[j]["allMs"].(int64) })
	return out
}

func (m *routeMux) hit(p string) {
	m.mu.Lock()
	m.hits[p]++
	m.mu.Unlock()
}

// Hits returns how often each path was served (the self-test's route coverage).
// carry adds an earlier table's counts (Receive makes a new listener, and
// so a new table, every time it starts).
func (m *routeMux) carry(from *routeMux) {
	if from == nil || from == m {
		return
	}
	old := from.Hits()
	m.mu.Lock()
	defer m.mu.Unlock()
	for p, n := range old {
		m.hits[p] += n
	}
}

func (m *routeMux) Hits() map[string]int {
	m.mu.Lock()
	defer m.mu.Unlock()
	out := make(map[string]int, len(m.hits))
	for p, n := range m.hits {
		out[p] = n
	}
	return out
}

func (m *routeMux) note(p string) {
	m.mu.Lock()
	m.paths = append(m.paths, p)
	m.mu.Unlock()
}

func (m *routeMux) HandleFunc(p string, fn func(http.ResponseWriter, *http.Request)) {
	m.note(p)
	m.ServeMux.HandleFunc(p, func(w http.ResponseWriter, r *http.Request) {
		m.hit(p)
		defer m.time(p, time.Now())
		fn(w, r)
	})
}

func (m *routeMux) Handle(p string, h http.Handler) {
	m.note(p)
	m.ServeMux.Handle(p, http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		m.hit(p)
		defer m.time(p, time.Now())
		h.ServeHTTP(w, r)
	}))
}

// Paths returns the registered paths, sorted.
func (m *routeMux) Paths() []string {
	m.mu.Lock()
	defer m.mu.Unlock()
	out := append([]string(nil), m.paths...)
	sort.Strings(out)
	return out
}
