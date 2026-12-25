package main

// Exchange rates for the Calculator's Currency page.
//
//	GET /api/rates          the kept copy at once ("old": a newer one can be asked for), or fetched when there is none
//	GET /api/rates?fresh=1  asked for now; an error leaves the copy as it was
//
// {base: "EUR", date: "2026-12-23", source, link, at, old, rates: {"USD": 1.07, …}}
//
// Two public lists, both without a key and without anything about the person
// in the question: exchangerate-api.com's open one (about 165 currencies, once
// a day; it asks to be named, which the page does) and, when that doesn't
// answer, the European Central Bank's 30. The copy is <root>/cache/rates.json:
// with Wi-Fi off the last rates answer, with their day said. As soon as the
// Kindle is online again, old ones are replaced by themselves (ratesSeen), and
// the shell hears of it ("rates").

import (
	"encoding/json"
	"encoding/xml"
	"errors"
	"io"
	"log"
	"math"
	"net/http"
	"os"
	"path/filepath"
	"regexp"
	"strconv"
	"sync"
	"time"
)

const ratesFreshFor = 12 * time.Hour

type Rates struct {
	Base   string             `json:"base"`
	Date   string             `json:"date"`
	Source string             `json:"source"`
	Link   string             `json:"link"`
	At     int64              `json:"at"` // when it was fetched, ms
	Old    bool               `json:"old,omitempty"`
	Rates  map[string]float64 `json:"rates"`
}

type ratesKeeper struct {
	mu sync.Mutex // one question at a time

	seen   sync.Mutex // the two below
	online bool
	next   time.Time // no question of its own before this
}

var currencyRe = regexp.MustCompile(`^[A-Z]{3}$`)

// whole is false for a list nobody should do sums with.
func (r *Rates) whole() bool {
	if r == nil || r.Rates[r.Base] != 1 || len(r.Rates) < 10 {
		return false
	}
	for c, v := range r.Rates {
		if !currencyRe.MatchString(c) || !(v > 0) || math.IsInf(v, 0) {
			return false
		}
	}
	return true
}

func (k *Kernel) ratesFile() string { return filepath.Join(k.Root, "cache", "rates.json") }

func (k *Kernel) ratesKept() *Rates {
	b, err := os.ReadFile(k.ratesFile())
	if err != nil {
		return nil
	}
	var r Rates
	if json.Unmarshal(b, &r) != nil || !r.whole() {
		return nil
	}
	// (a clock set back makes a copy from the future: old too)
	r.Old = ageOf(time.UnixMilli(r.At)) > ratesFreshFor
	return &r
}

func (k *Kernel) ratesGet(url string, read func([]byte) (*Rates, error)) (*Rates, error) {
	req, err := http.NewRequest(http.MethodGet, url, nil)
	if err != nil {
		return nil, err
	}
	req.Header.Set("User-Agent", "KindleOS/"+Version)
	resp, err := k.Drop.client.Do(req)
	if err != nil {
		return nil, errors.New("Couldn’t reach the exchange rates. Is the Kindle online?")
	}
	defer resp.Body.Close()
	b, err := io.ReadAll(io.LimitReader(resp.Body, 1<<20))
	if err != nil {
		return nil, errors.New("The connection was lost while the rates came. Try again.")
	}
	if resp.StatusCode != http.StatusOK {
		return nil, saidNo{"The exchange rates’ service", resp.StatusCode}
	}
	r, err := read(b)
	if err != nil || !r.whole() {
		return nil, errors.New("The answer wasn’t a list of exchange rates. Try again later.")
	}
	r.At = time.Now().UnixMilli()
	return r, nil
}

func readOpenRates(b []byte) (*Rates, error) {
	var a struct {
		Result string             `json:"result"`
		Unix   int64              `json:"time_last_update_unix"`
		Base   string             `json:"base_code"`
		Rates  map[string]float64 `json:"rates"`
	}
	if err := json.Unmarshal(b, &a); err != nil {
		return nil, err
	}
	if a.Result != "success" {
		return nil, errors.New("not a list")
	}
	return &Rates{Base: a.Base, Date: time.Unix(a.Unix, 0).UTC().Format("2006-01-02"), Source: "exchangerate-api.com", Link: "https://www.exchangerate-api.com", Rates: a.Rates}, nil
}

func readECBRates(b []byte) (*Rates, error) {
	var a struct {
		Day struct {
			Time  string `xml:"time,attr"`
			Rates []struct {
				Currency string `xml:"currency,attr"`
				Rate     string `xml:"rate,attr"`
			} `xml:"Cube"`
		} `xml:"Cube>Cube"`
	}
	if err := xml.Unmarshal(b, &a); err != nil {
		return nil, err
	}
	r := &Rates{Base: "EUR", Date: a.Day.Time, Source: "European Central Bank", Link: "https://www.ecb.europa.eu", Rates: map[string]float64{"EUR": 1}}
	for _, c := range a.Day.Rates {
		v, err := strconv.ParseFloat(c.Rate, 64)
		if err != nil {
			return nil, err
		}
		r.Rates[c.Currency] = v
	}
	return r, nil
}

func (k *Kernel) ratesFetch() (*Rates, error) {
	k.rates.mu.Lock()
	defer k.rates.mu.Unlock()
	// (another question just answered it)
	if r := k.ratesKept(); r != nil && ageOf(time.UnixMilli(r.At)) < 5*time.Second {
		return r, nil
	}
	r, err := k.ratesGet(k.endpoint("rates", "https://open.er-api.com")+"/v6/latest/EUR", readOpenRates)
	if err != nil {
		var e2 error
		if r, e2 = k.ratesGet(k.endpoint("ratesecb", "https://www.ecb.europa.eu")+"/stats/eurofxref/eurofxref-daily.xml", readECBRates); e2 != nil {
			return nil, err
		}
	}
	b, _ := json.Marshal(r)
	_ = os.MkdirAll(filepath.Dir(k.ratesFile()), 0o755)
	if err := writeFileAtomic(k.ratesFile(), b, 0o644); err != nil {
		log.Printf("rates: %v", err) // a full disk: they still answer now
	}
	return r, nil
}

// ratesSeen hears of every status, about twice a minute. Back online (or an
// hour after the last try), a copy that is old is asked for again, but only if
// there is one: somebody has used Currency. It never turns Wi-Fi on.
func (k *Kernel) ratesSeen(online bool) {
	r := &k.rates
	r.seen.Lock()
	due := online && (!r.online || time.Now().After(r.next))
	r.online = online
	if due {
		r.next = wall().Add(time.Hour)
	}
	r.seen.Unlock()
	if !due {
		return
	}
	if kept := k.ratesKept(); kept == nil || !kept.Old {
		return
	}
	go func() {
		if out, err := k.ratesFetch(); err == nil {
			k.Events.Publish("rates", out)
		}
	}()
}

func (k *Kernel) ratesRoutes(mux *routeMux) {
	mux.HandleFunc("/api/rates", func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodGet {
			http.Error(w, "GET only", http.StatusMethodNotAllowed)
			return
		}
		if r.URL.Query().Get("fresh") == "" {
			if kept := k.ratesKept(); kept != nil {
				writeJSON(w, kept)
				return
			}
		}
		out, err := k.ratesFetch()
		if err != nil {
			writeJSONStatus(w, http.StatusBadGateway, map[string]string{"error": err.Error()})
			return
		}
		writeJSON(w, out)
	})
}
