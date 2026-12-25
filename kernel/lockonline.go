package main

import (
	"log"
	"sync"
	"time"
)

// New data while locked (Settings › Wi-Fi, "Stay online while locked").
//
// A locked Kindle sleeps between two pictures of the lock screen, and its Wi-Fi
// chip has no power then: nothing can stay connected. When its clock wakes it
// the chip comes back, but the Kindle joins no network until somebody unlocks
// it (its own log of 24 Dec 2026). So with the switch on, kosd has it join one
// every onlineEvery, in a wake-up the lock screen's clock needs anyway, fetches
// what is due (the forecast, calendars, news, rates, shared lists, the Markdown
// folder), draws the lock screen again and lets it sleep on. On the charger,
// where the Kindle stays awake, the same happens without the sleep.
//
// It never turns Wi-Fi on, and doesn't try on a nearly empty battery. No network
// in reach: it tries half as often each time, down to every four hours.

const (
	onlineEvery = 30 * time.Minute
	onlineLow   = 10 // percent: under it the Kindle keeps what it has
	// the clock wakes the Kindle some seconds early, and it woke a second time
	// 90 s later for the try alone (25 Dec 2026): so near counts as due
	onlineEarly = time.Minute
)

// variables for the tests
var (
	onlineWait = 45 * time.Second // to join the network, all the ways of asking together
	onlineAsk  = 10 * time.Second // for one of them, before the next (a join takes 2 to 6 s)
	onlineStep = time.Second
	onlineMost = 90 * time.Second // the longest the Kindle is kept from sleeping
)

type lockOnline struct {
	mu     sync.Mutex
	last   time.Time     // the last lock, or the last try, by the clock on the wall
	missed int           // tries in a row that found no network
	way    int           // the way of asking that joined last (Device.JoinWifi)
	since  time.Time     // under way since then (zero: not)
	every  time.Duration // the lab's own pace for this lock (zero: onlineEvery)
}

// due is when the next try is.
func (o *lockOnline) due() time.Time {
	o.mu.Lock()
	defer o.mu.Unlock()
	every := o.every
	if every == 0 {
		every = onlineEvery
	}
	return o.last.Add(every << min(o.missed, 3))
}

// busy: a try is under way, and hasn't taken too long.
func (o *lockOnline) busy() bool {
	o.mu.Lock()
	defer o.mu.Unlock()
	return !o.since.IsZero() && ageOf(o.since) < onlineMost
}

func (k *Kernel) onlineOn() bool { return k.Settings.Bool("lockscreen.online", false) }

// onlineLocked: the Kindle was locked. What it shows is as new as it was a
// moment ago, so the first try comes onlineEvery from now.
func (k *Kernel) onlineLocked() {
	k.online.mu.Lock()
	k.online.last, k.online.missed, k.online.every = wall(), 0, 0
	k.online.mu.Unlock()
}

// onlineWake is how many seconds from now the sleeping Kindle should wake for
// the next try (it may wake sooner for the clock).
func (k *Kernel) onlineWake(now time.Time) (int, bool) {
	if !k.onlineOn() {
		return 0, false
	}
	return max(20, int(k.online.due().Sub(now.Round(0)).Seconds())+1), true
}

// onlineTry is called whenever the locked Kindle is awake. It returns at once.
func (k *Kernel) onlineTry() {
	o := &k.online
	if !k.onlineOn() || wall().Add(onlineEarly).Before(o.due()) {
		return
	}
	st := k.Dev.Status()
	o.mu.Lock()
	if !o.since.IsZero() {
		o.mu.Unlock()
		return
	}
	o.last = wall()
	if !st.WifiOn || st.Battery < onlineLow && !st.Plugged {
		o.missed++ // or it would wake for it again and again
		o.mu.Unlock()
		return
	}
	o.since = wall()
	o.mu.Unlock()
	go func() {
		got := k.onlineNow()
		o.mu.Lock()
		o.since = time.Time{}
		if got {
			o.missed = 0
		} else {
			o.missed++
		}
		o.mu.Unlock()
	}()
}

// onlineNow joins the network and fetches; false: no network.
func (k *Kernel) onlineNow() bool {
	t0 := time.Now()
	if !k.Dev.Status().Online {
		k.online.mu.Lock()
		first := k.online.way
		k.online.mu.Unlock()
		way := first
		for i := 0; !k.Dev.Status().Online; {
			// a way that doesn't join gives over to the next
			if i < joinWays && time.Since(t0) >= onlineAsk*time.Duration(i) {
				way = (first + i) % joinWays
				if err := k.Dev.JoinWifi(way); err != nil {
					log.Printf("locked: asking for the Wi-Fi, way %d: %v", way, err)
				}
				i++
			}
			if time.Since(t0) >= onlineWait {
				log.Printf("locked: no Wi-Fi after %.0f s", time.Since(t0).Seconds())
				return false
			}
			time.Sleep(onlineStep)
		}
		k.online.mu.Lock()
		k.online.way = way
		k.online.mu.Unlock()
		log.Printf("locked: joined the Wi-Fi, way %d", way)
	}
	joined := time.Since(t0)
	k.fetchDue()
	log.Printf("locked: online after %.1f s, everything fetched after %.1f s", joined.Seconds(), time.Since(t0).Seconds())
	k.Lock.drawLocked(false)
	return true
}

// fetchDue fetches whatever is old enough to be asked for again, each kind by
// itself so that a slow one doesn't hold up the others, for as long as the
// Kindle may be kept awake.
func (k *Kernel) fetchDue() {
	jobs := []func(){
		func() {
			if err := k.Weather.Renew(); err != nil {
				log.Printf("locked: the forecast: %v", err)
			}
		},
		func() { k.Feeds.Refresh(false) },
		func() { k.News.Refresh(false) },
		func() { k.ratesSeen(true) },
		func() { k.Share.Sync("") },
		func() {
			if k.Settings.Bool("mdsync.on", false) {
				_, _ = k.MdSync.Sync()
			}
		},
	}
	done := make(chan bool, len(jobs))
	for _, job := range jobs {
		go func() {
			defer func() {
				if v := recover(); v != nil {
					log.Printf("locked: fetching: panic: %v", v)
				}
				done <- true
			}()
			job()
		}()
	}
	late := time.After(onlineMost - onlineWait)
	for range jobs {
		select {
		case <-done:
		case <-late:
			return // they go on; the next time there is Wi-Fi finishes them
		}
	}
}
