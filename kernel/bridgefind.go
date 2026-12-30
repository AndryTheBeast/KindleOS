package main

// Finding kosbridge again when the computer's address changes.
//
// The Kindle keeps the bridge as an address (claude.bridge). A router
// restart can give the computer a new one, and the Kindle then waits for a
// computer that is gone (it happened twice in a day, 2026-12-18 and -19).
// When the bridge stops answering, kosd looks for it on the Kindle's own
// network: every address of its /24 at the bridge's port. The Kindle's
// firewall lets nothing in, so it asks; the computer can't announce itself.
//
// The token never leaves the Kindle while it looks: it sends a random nonce
// to GET /hello and only the bridge that holds the same token can answer with
// HMAC-SHA256(token, "kosbridge hello " + nonce).

import (
	"context"
	"crypto/hmac"
	"crypto/rand"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"io"
	"log"
	"net"
	"net/http"
	"net/url"
	"sync"
	"time"
)

const (
	findAfterFails = 3                // failed requests in a row
	findAfterQuiet = 30 * time.Second // ...over at least this long
	findEvery      = 2 * time.Minute  // at most one search in this time
)

type bridgeFinder struct {
	mu      sync.Mutex
	fails   int
	first   time.Time
	last    time.Time
	running bool
}

// bridgeProof is what the bridge holding token answers to nonce.
func bridgeProof(token, nonce string) string {
	m := hmac.New(sha256.New, []byte(token))
	m.Write([]byte("kosbridge hello " + nonce))
	return hex.EncodeToString(m.Sum(nil))
}

// bridgeOK: a request reached something at the bridge's address. Whether that was the bridge, its
// answer tells (pcHeard): a hotel's Wi-Fi answers for everybody.
func (k *Kernel) bridgeOK() {
	k.finder.mu.Lock()
	k.finder.fails = 0
	k.finder.mu.Unlock()
}

// bridgeFailed: a request couldn't reach the bridge. Enough of them, and
// kosd looks for it (on the Kindle only: the simulator's bridge is local).
func (k *Kernel) bridgeFailed() {
	k.pcGone()
	f := &k.finder
	now := time.Now()
	f.mu.Lock()
	if f.fails == 0 {
		f.first = now
	}
	f.fails++
	due := f.fails >= findAfterFails && now.Sub(f.first) >= findAfterQuiet && now.Sub(f.last) >= findEvery && !f.running
	if due {
		f.running, f.last = true, now
	}
	f.mu.Unlock()
	if !due || k.Sim {
		if due {
			f.mu.Lock()
			f.running = false
			f.mu.Unlock()
		}
		return
	}
	go func() {
		defer func() { f.mu.Lock(); f.running = false; f.mu.Unlock() }()
		k.findBridge()
	}()
}

// lookForMoved looks at once: somebody waits in front of the Kindle ("Try again",
// "Test the line"). One search at a time; false when it is found nowhere.
func (k *Kernel) lookForMoved() bool {
	if k.Sim && !k.findInSim {
		return false
	}
	f := &k.finder
	f.mu.Lock()
	if f.running {
		f.mu.Unlock()
		return false
	}
	f.running, f.last = true, time.Now()
	f.mu.Unlock()
	defer func() { f.mu.Lock(); f.running = false; f.mu.Unlock() }()
	return k.findBridge()
}

// findBridge looks on the Kindle's networks; found, it becomes the bridge.
func (k *Kernel) findBridge() bool {
	old := k.bridgeURL()
	tok, _ := k.Secrets.Get(bridgeSecret).(string)
	if old == "" || tok == "" {
		return false
	}
	u, err := url.Parse(old)
	if err != nil {
		return false
	}
	port := u.Port()
	if port == "" {
		port = "8018"
	}
	bases := bridgeCandidates(u.Hostname(), port)
	log.Printf("claude: the bridge at %s doesn't answer: looking for it on %d addresses", old, len(bases))
	t0 := time.Now()
	found := findBridgeAmong(context.Background(), bases, tok)
	if found == "" {
		log.Printf("claude: no bridge found (%d ms)", time.Since(t0).Milliseconds())
		return false
	}
	k.Settings.Merge(map[string]any{"claude": map[string]any{"bridge": found}})
	k.Events.Publish("settings", map[string]any{"claude": map[string]any{"bridge": found}})
	k.bridgeOK()
	k.pcSeen() // (it proved who it is)
	log.Printf("claude: the bridge moved from %s to %s (found in %d ms)", old, found, time.Since(t0).Milliseconds())
	return true
}

// bridgeCandidates: where to look, the old host left out (it doesn't
// answer). A variable, so a test can give its own.
var bridgeCandidates = func(oldHost, port string) []string {
	var bases []string
	for _, h := range localHosts() {
		if h != oldHost {
			bases = append(bases, "http://"+net.JoinHostPort(h, port))
		}
	}
	return bases
}

// findBridgeAmong asks every address (http://host:port), many at a time, and
// returns the first that proves it holds token.
func findBridgeAmong(ctx context.Context, bases []string, token string) string {
	return findAmong(ctx, bases, func(ctx context.Context, c *http.Client, base string) bool { return proves(ctx, c, base, token) })
}

// findAmong asks every address, as many at a time as the search for a computer to
// pair with (bridgelook.go), and returns the first for which is answers true (the
// known Kindles look the same way: peers.go). With 32 somebody who had tapped "Try
// again" waited 19 s for the word that no computer is there (the Kindle, 29 Dec 2026).
func findAmong(ctx context.Context, bases []string, is func(context.Context, *http.Client, string) bool) string {
	ctx, cancel := context.WithTimeout(ctx, 30*time.Second)
	defer cancel()
	client := &http.Client{Timeout: 2 * time.Second}
	jobs := make(chan string)
	found := make(chan string, 1)
	var wg sync.WaitGroup
	for i := 0; i < min(lookAtOnce, len(bases)); i++ {
		wg.Add(1)
		go func() {
			defer wg.Done()
			for base := range jobs {
				if is(ctx, client, base) {
					select {
					case found <- base:
						cancel()
					default:
					}
				}
			}
		}()
	}
feed:
	for _, b := range bases {
		select {
		case jobs <- b:
		case <-ctx.Done():
			break feed
		}
	}
	close(jobs)
	wg.Wait()
	select {
	case b := <-found:
		return b
	default:
		return ""
	}
}

// proves: the bridge at base answers a fresh nonce with token's proof.
func proves(ctx context.Context, client *http.Client, base, token string) bool {
	nb := make([]byte, 16)
	if _, err := rand.Read(nb); err != nil {
		return false
	}
	nonce := hex.EncodeToString(nb)
	req, err := http.NewRequestWithContext(ctx, "GET", base+"/hello?nonce="+nonce, nil)
	if err != nil {
		return false
	}
	resp, err := client.Do(req)
	if err != nil {
		return false
	}
	defer resp.Body.Close()
	var out struct {
		Proof string `json:"proof"`
	}
	if resp.StatusCode != 200 || json.NewDecoder(io.LimitReader(resp.Body, 4096)).Decode(&out) != nil {
		return false
	}
	return hmac.Equal([]byte(out.Proof), []byte(bridgeProof(token, nonce)))
}

// localHosts: every address of the /24 around each of the Kindle's private
// IPv4 addresses (Wi‑Fi), its own left out.
func localHosts() []string {
	var out []string
	seen := map[string]bool{}
	addrs, _ := net.InterfaceAddrs()
	for _, a := range addrs {
		n, ok := a.(*net.IPNet)
		if !ok {
			continue
		}
		ip := n.IP.To4()
		if ip == nil || ip.IsLoopback() || !ip.IsPrivate() {
			continue
		}
		for i := 1; i < 255; i++ {
			h := net.IPv4(ip[0], ip[1], ip[2], byte(i)).String()
			if byte(i) != ip[3] && !seen[h] {
				seen[h] = true
				out = append(out, h)
			}
		}
	}
	return out
}
