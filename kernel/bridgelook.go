package main

// Looking for a computer to pair with (item 74): the person opens kosbridge on
// it, and the Kindle finds it by itself, so that only the code is typed.
//
// The Kindle's firewall lets nothing in, so the computer can't announce
// itself: kosd asks every address of its own network at the bridge's port
// for GET /. A bridge says what it is, and, only while it shows a pairing code,
// the computer's name too. Nothing about this Kindle is sent.
//
//	POST /api/claude/find   look (again)
//	GET  /api/claude/find   {looking, found: [{address, host, open, version}]}
//
// The same comes as the event "bridges" whenever it changes.

import (
	"context"
	"encoding/json"
	"io"
	"net"
	"net/http"
	"net/url"
	"sort"
	"strings"
	"sync"
	"time"

	"github.com/AndryTheBeast/KindleOS/kernel/bookread"
)

const (
	bridgeName  = "KindleOS Claude bridge" // what GET / says (bridge/server.go)
	bridgePort  = "8018"
	lookAtOnce  = 64
	lookPatient = 2500 * time.Millisecond // for one address: most are nobody's
	lookKeep    = 8                       // so many computers are plenty
)

type bridgeSeen struct {
	Address string `json:"address"` // as it is typed: host:port
	Host    string `json:"host,omitempty"`
	Open    bool   `json:"open"` // shows a pairing code just now
	Version string `json:"version,omitempty"`
}

type bridgeLook struct {
	mu      sync.Mutex
	looking bool
	found   []bridgeSeen
	at      func() []string // tests and the self-test: where to look
}

func (k *Kernel) bridgeLookStatus() map[string]any {
	l := &k.looker
	l.mu.Lock()
	defer l.mu.Unlock()
	return map[string]any{"looking": l.looking, "found": append([]bridgeSeen{}, l.found...)}
}

// lookForBridges asks around, once at a time. It is done after some seconds.
func (k *Kernel) lookForBridges() {
	l := &k.looker
	l.mu.Lock()
	if l.looking {
		l.mu.Unlock()
		return
	}
	l.looking, l.found = true, nil
	at := l.at
	l.mu.Unlock()
	k.Events.Publish("bridges", k.bridgeLookStatus())
	go func() {
		defer func() {
			l.mu.Lock()
			l.looking = false
			l.mu.Unlock()
			k.Events.Publish("bridges", k.bridgeLookStatus())
		}()
		if at == nil {
			at = k.bridgePlaces
		}
		askAll(context.Background(), at(), func(ctx context.Context, c *http.Client, base string) {
			b, ok := lookAt(ctx, c, base)
			if !ok {
				return
			}
			l.mu.Lock()
			fresh := len(l.found) < lookKeep
			if fresh {
				l.found = append(l.found, b)
				sort.SliceStable(l.found, func(i, j int) bool {
					x, y := l.found[i], l.found[j]
					if x.Open != y.Open {
						return x.Open
					}
					return x.Address < y.Address
				})
			}
			l.mu.Unlock()
			if fresh {
				k.Events.Publish("bridges", k.bridgeLookStatus())
			}
		})
	}()
}

// bridgePlaces: the Kindle's own network, and the last computer's address,
// which may lie elsewhere (Tailscale, another port).
func (k *Kernel) bridgePlaces() []string {
	var out []string
	if old := k.bridgeURL(); old != "" {
		if u, err := url.Parse(old); err == nil && u.Host != "" {
			out = append(out, old)
		}
	}
	hosts := localHosts()
	if k.Sim {
		hosts = append([]string{"127.0.0.1"}, hosts...)
	}
	for _, h := range hosts {
		if b := "http://" + net.JoinHostPort(h, bridgePort); len(out) == 0 || b != out[0] {
			out = append(out, b)
		}
	}
	return out
}

func lookAt(ctx context.Context, c *http.Client, base string) (bridgeSeen, bool) {
	req, err := http.NewRequestWithContext(ctx, "GET", base+"/", nil)
	if err != nil {
		return bridgeSeen{}, false
	}
	resp, err := c.Do(req)
	if err != nil {
		return bridgeSeen{}, false
	}
	defer resp.Body.Close()
	var in struct {
		Name, Host, Version string
		Open                bool
	}
	if resp.StatusCode != 200 || json.NewDecoder(io.LimitReader(resp.Body, 4096)).Decode(&in) != nil || in.Name != bridgeName {
		return bridgeSeen{}, false
	}
	return bridgeSeen{Address: strings.TrimPrefix(base, "http://"), Host: bookread.Clip(strings.Join(strings.Fields(in.Host), " "), 60), Open: in.Open, Version: bookread.Clip(in.Version, 20)}, true
}

// askAll asks every address, lookAtOnce at a time, and comes back when all
// have answered or run out of time.
func askAll(ctx context.Context, bases []string, ask func(context.Context, *http.Client, string)) {
	client := &http.Client{Timeout: lookPatient, Transport: &http.Transport{DisableKeepAlives: true, DialContext: (&net.Dialer{Timeout: lookPatient}).DialContext},
		CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse }}
	jobs := make(chan string)
	var wg sync.WaitGroup
	for i := 0; i < min(lookAtOnce, len(bases)); i++ {
		wg.Add(1)
		go func() {
			defer wg.Done()
			for b := range jobs {
				ask(ctx, client, b)
			}
		}()
	}
	for _, b := range bases {
		jobs <- b
	}
	close(jobs)
	wg.Wait()
}
