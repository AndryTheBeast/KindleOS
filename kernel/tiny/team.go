package tiny

import (
	"runtime"
	"sync/atomic"
	"time"
)

// A team shares the rows of a table between the processors.
//
// A reply is some three hundred tables a piece, each the work of a
// thousandth of a second or less. Starting a goroutine for each half and
// waiting for it has the system put a thread to sleep and wake it three
// hundred times a piece, and on the Kindle the waking took longer than the
// work: measured there on 26 Dec 2026, two processors were no faster than
// one. So a team's helpers stay awake between two tables, looking for the
// next one, and go to sleep only when nothing has come for a while (the
// reply is over).
type team struct {
	fn     func(part int) // the work in hand: part 0 is the caller's, 1… the helpers'
	turn   atomic.Uint32  // counts the pieces of work handed out
	left   atomic.Int32   // helpers still at it
	quit   atomic.Bool
	asleep []atomic.Bool
	wake   []chan struct{}
	stay   time.Duration // how long a helper stays awake with nothing to do
}

// teamStays: the gaps between two tables within a reply are a few
// thousandths of a second at most.
var teamStays = 20 * time.Millisecond

func newTeam(helpers int) *team {
	t := &team{asleep: make([]atomic.Bool, helpers), wake: make([]chan struct{}, helpers), stay: teamStays}
	for i := range t.wake {
		t.wake[i] = make(chan struct{}, 1)
		go t.help(i)
	}
	return t
}

func (t *team) help(i int) {
	seen := uint32(0)
	for {
		idle := time.Now()
		for n := 1; t.turn.Load() == seen; n++ {
			if n&2047 == 0 && time.Since(idle) > t.stay {
				// nothing for a while: to sleep, until the next work wakes it
				t.asleep[i].Store(true)
				if t.turn.Load() != seen && t.asleep[i].CompareAndSwap(true, false) {
					break // work came in between, and nobody is going to wake it
				}
				<-t.wake[i]
				idle = time.Now()
			}
		}
		if t.quit.Load() {
			return
		}
		seen = t.turn.Load()
		t.fn(i + 1)
		t.left.Add(-1)
	}
}

// run does fn(0) here and has the helpers do fn(1), fn(2)…; it returns when
// all of it is done. One run at a time.
func (t *team) run(fn func(part int)) {
	t.fn = fn
	t.left.Store(int32(len(t.wake)))
	t.turn.Add(1)
	for i := range t.wake {
		if t.asleep[i].CompareAndSwap(true, false) {
			t.wake[i] <- struct{}{}
		}
	}
	fn(0)
	for n := 1; t.left.Load() != 0; n++ {
		if n&1023 == 0 {
			runtime.Gosched()
		}
	}
}

// close sends the helpers home.
func (t *team) close() {
	if t.quit.Swap(true) {
		return
	}
	t.turn.Add(1)
	for i := range t.wake {
		if t.asleep[i].CompareAndSwap(true, false) {
			t.wake[i] <- struct{}{}
		}
	}
}
