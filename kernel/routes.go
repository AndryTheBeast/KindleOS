package main

// routeMux is an http.ServeMux that remembers every path registered on it, so
// the self-test can prove that each route has a check (see selftest.go and
// TestEveryRouteHasASelfTest).

import (
	"net/http"
	"sort"
	"sync"
)

type routeMux struct {
	*http.ServeMux
	mu    sync.Mutex
	paths []string
	hits  map[string]int
}

func newRouteMux() *routeMux { return &routeMux{ServeMux: http.NewServeMux(), hits: map[string]int{}} }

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
		fn(w, r)
	})
}

func (m *routeMux) Handle(p string, h http.Handler) {
	m.note(p)
	m.ServeMux.Handle(p, http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		m.hit(p)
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
