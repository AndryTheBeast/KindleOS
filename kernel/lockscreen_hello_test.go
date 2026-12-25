package main

import (
	"testing"
	"time"
)

// A page that begins on a locked Kindle (its browser crashed, or was restarted,
// under the cover) paints itself over the lock screen: that is drawn again. On
// an open one nothing is drawn.
func TestLockHello(t *testing.T) {
	was := lockHello
	lockHello = 10 * time.Millisecond
	defer func() { lockHello = was }()
	k := newTestKernel(t)
	drawn := func() time.Time { k.Lock.mu.Lock(); defer k.Lock.mu.Unlock(); return k.Lock.drawn }
	before := drawn()
	k.Lock.hello()
	time.Sleep(150 * time.Millisecond)
	if !drawn().Equal(before) {
		t.Fatal("the lock screen was drawn on an open Kindle")
	}
	k.Lock.mu.Lock()
	k.Lock.locked = true
	k.Lock.mu.Unlock()
	k.Lock.hello()
	for end := time.Now().Add(5 * time.Second); drawn().Equal(before); time.Sleep(10 * time.Millisecond) {
		if time.Now().After(end) {
			t.Fatal("a page began on a locked Kindle, and the lock screen stayed under it")
		}
	}
	time.Sleep(300 * time.Millisecond) // the picture's file is written
}
