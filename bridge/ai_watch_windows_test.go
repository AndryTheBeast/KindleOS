//go:build windows

package main

// Who is connected to whom, read from Windows' own tables (the ones Resource
// Monitor shows), many times a second, for kosbridge and for the model's
// program. It is the count behind "nothing goes out": not what our own code
// says it dialled, but what the system saw.

import (
	"encoding/binary"
	"fmt"
	"net"
	"net/netip"
	"os"
	"sort"
	"strings"
	"sync"
	"syscall"
	"testing"
	"time"
	"unsafe"
)

type sockRow struct {
	pid     int
	proto   string
	listens bool
	local   netip.AddrPort
	remote  netip.AddrPort
}

var (
	iphlp     = syscall.NewLazyDLL("iphlpapi.dll")
	pTCPTable = iphlp.NewProc("GetExtendedTcpTable")
	pUDPTable = iphlp.NewProc("GetExtendedUdpTable")
)

func sockTable(proc *syscall.LazyProc, family, class uintptr) ([]byte, error) {
	size := uint32(64 * 1024)
	for try := 0; try < 6; try++ {
		buf := make([]byte, size)
		r, _, _ := proc.Call(uintptr(unsafe.Pointer(&buf[0])), uintptr(unsafe.Pointer(&size)), 0, family, class, 0)
		if r == 0 {
			return buf, nil
		}
		if r != 122 { // ERROR_INSUFFICIENT_BUFFER: size now says how much
			return nil, fmt.Errorf("the table can't be read: %d", r)
		}
		size += 16 * 1024
	}
	return nil, fmt.Errorf("the table keeps growing")
}

func port(b []byte) uint16 { return binary.BigEndian.Uint16(b) }

// sockets lists every TCP connection and listener and every UDP socket of this computer.
func sockets() ([]sockRow, error) {
	var out []sockRow
	const inet, inet6 = 2, 23
	const tcpOwnerPidAll, udpOwnerPid = 5, 1
	for _, fam := range []uintptr{inet, inet6} {
		buf, err := sockTable(pTCPTable, fam, tcpOwnerPidAll)
		if err != nil {
			return nil, err
		}
		n := int(binary.LittleEndian.Uint32(buf))
		for i := 0; i < n; i++ {
			var r sockRow
			r.proto = "tcp"
			var state uint32
			if fam == inet {
				b := buf[4+i*24:]
				state = binary.LittleEndian.Uint32(b)
				la, _ := netip.AddrFromSlice(b[4:8])
				ra, _ := netip.AddrFromSlice(b[12:16])
				r.local, r.remote = netip.AddrPortFrom(la, port(b[8:])), netip.AddrPortFrom(ra, port(b[16:]))
				r.pid = int(binary.LittleEndian.Uint32(b[20:]))
			} else {
				b := buf[4+i*56:]
				la, _ := netip.AddrFromSlice(b[0:16])
				ra, _ := netip.AddrFromSlice(b[24:40])
				r.local, r.remote = netip.AddrPortFrom(la.Unmap(), port(b[20:])), netip.AddrPortFrom(ra.Unmap(), port(b[44:]))
				state = binary.LittleEndian.Uint32(b[48:])
				r.pid = int(binary.LittleEndian.Uint32(b[52:]))
			}
			r.listens = state == 2 // MIB_TCP_STATE_LISTEN
			out = append(out, r)
		}
		buf, err = sockTable(pUDPTable, fam, udpOwnerPid)
		if err != nil {
			return nil, err
		}
		n = int(binary.LittleEndian.Uint32(buf))
		for i := 0; i < n; i++ {
			r := sockRow{proto: "udp", listens: true}
			if fam == inet {
				b := buf[4+i*12:]
				la, _ := netip.AddrFromSlice(b[0:4])
				r.local = netip.AddrPortFrom(la, port(b[4:]))
				r.pid = int(binary.LittleEndian.Uint32(b[8:]))
			} else {
				b := buf[4+i*28:]
				la, _ := netip.AddrFromSlice(b[0:16])
				r.local = netip.AddrPortFrom(la.Unmap(), port(b[20:]))
				r.pid = int(binary.LittleEndian.Uint32(b[24:]))
			}
			out = append(out, r)
		}
	}
	return out, nil
}

// netWatch samples the tables until it is stopped and keeps what it must not see.
type netWatch struct {
	mu      sync.Mutex
	us      int        // kosbridge itself
	child   func() int // the model's program, once it runs
	childs  map[int]bool
	out     map[string]int // a connection to anywhere but this computer: how often it was seen
	open    map[string]int // the model's program listening on more than this computer, or holding a UDP socket
	local   int            // connections on this computer that were seen (the watch sees something)
	samples int
	failed  error
	stop    chan struct{}
	done    chan struct{}
}

func watchNet(child func() int) *netWatch {
	w := &netWatch{us: os.Getpid(), child: child, childs: map[int]bool{}, out: map[string]int{}, open: map[string]int{}, stop: make(chan struct{}), done: make(chan struct{})}
	go func() {
		defer close(w.done)
		for {
			w.sample()
			select {
			case <-w.stop:
				return
			case <-time.After(4 * time.Millisecond):
			}
		}
	}()
	return w
}

func (w *netWatch) sample() {
	rows, err := sockets()
	w.mu.Lock()
	defer w.mu.Unlock()
	if err != nil {
		w.failed = err
		return
	}
	if pid := w.child(); pid != 0 {
		w.childs[pid] = true
	}
	w.samples++
	listening := map[string]bool{} // "pid port": what comes in there was not begun by us
	for _, r := range rows {
		if r.proto == "tcp" && r.listens {
			listening[fmt.Sprint(r.pid, " ", r.local.Port())] = true
		}
	}
	for _, r := range rows {
		ours, child := r.pid == w.us, w.childs[r.pid]
		if !ours && !child {
			continue
		}
		switch {
		case r.proto == "udp":
			if child {
				w.open[fmt.Sprintf("the model's program holds a UDP socket on %s", r.local)]++
			}
		case r.listens:
			if child && !r.local.Addr().IsLoopback() {
				w.open[fmt.Sprintf("the model's program listens on %s", r.local)]++
			}
		case r.remote.Addr().IsLoopback():
			w.local++
		case listening[fmt.Sprint(r.pid, " ", r.local.Port())]:
			// somebody came in (a Kindle to kosbridge's port): not a connection we made
		default:
			who := "kosbridge"
			if child {
				who = "the model's program"
			}
			w.out[fmt.Sprintf("%s → %s", who, r.remote)]++
		}
	}
}

func (w *netWatch) end() {
	close(w.stop)
	<-w.done
}

func (w *netWatch) seen() (out, open []string, local, samples int, err error) {
	w.mu.Lock()
	defer w.mu.Unlock()
	for k, n := range w.out {
		out = append(out, fmt.Sprintf("%s (%d times)", k, n))
	}
	for k, n := range w.open {
		open = append(open, fmt.Sprintf("%s (%d times)", k, n))
	}
	sort.Strings(out)
	sort.Strings(open)
	return out, open, w.local, w.samples, w.failed
}

// Nothing goes out: while the model loads and answers, Windows' own tables
// are read some hundred times a second for kosbridge and for the model's
// program. Not one connection to anywhere but this computer, no listener
// beyond it, no UDP socket (no name is even looked up); the proxy trap saw
// nobody; our own count of dials says the same. And a control: a connection
// this test makes on purpose to this computer's network address IS seen.
//
// With KOS_AI_REAL=<the folder with the real program and model> it runs with
// those (that is the proof that counts); without, with the stand-in.
func TestAINothingGoesOut(t *testing.T) {
	real := os.Getenv("KOS_AI_REAL")
	var r *aiRig
	if real != "" {
		r = realAIRig(t, real)
	} else {
		r = newAIRig(t, "says")
		r.place("small")
	}
	trapped := trapProxy(t)
	here0, out0 := aiDials.here.Load(), aiDials.out.Load()
	w := watchNet(r.h.eng.pid)
	questions := []string{
		`{"text":"Say hello in one short sentence.","max":40}`,
		`{"system":"You translate into European Portuguese. Only the translation.","text":"The book is on the table.","max":40}`,
		`{"text":"Is water wet? Answer in JSON.","max":40,"schema":{"type":"object","properties":{"ok":{"type":"boolean"}},"required":["ok"]}}`,
	}
	for _, q := range questions {
		text, failed, _ := r.answer(q)
		if failed != "" || strings.TrimSpace(text) == "" {
			w.end()
			t.Fatalf("no answer to %s: %q %q", q, text, failed)
		}
		if real != "" {
			t.Logf("%s\n   → %s", q, oneLine(text))
		}
	}
	pid := r.h.eng.pid()
	if pid == 0 {
		w.end()
		t.Fatal("the model's program doesn't run")
	}
	time.Sleep(500 * time.Millisecond) // and a while after the answers
	if real != "" {
		_, d := r.call("GET", "/ai", "")
		now, most := procMemory(pid)
		t.Logf("the real one: %v; the program holds %s (most: %s)", d["speed"], sizeWords(now), sizeWords(most))
	}
	w.end()
	out, open, local, samples, err := w.seen()
	if err != nil {
		t.Fatal(err)
	}
	t.Logf("Windows' tables were read %d times; connections on this computer seen: %d; to anywhere else: %d", samples, local, len(out))
	if samples < 50 || local == 0 {
		t.Errorf("the watch saw too little to say anything: %d samples, %d local connections", samples, local)
	}
	if len(out) != 0 {
		t.Errorf("connections went out:\n  %s", strings.Join(out, "\n  "))
	}
	if len(open) != 0 {
		t.Errorf("the model's program is open to more than this computer:\n  %s", strings.Join(open, "\n  "))
	}
	if n := aiDials.out.Load() - out0; n != 0 {
		t.Errorf("our own count: %d dials to somewhere else: %v", n, aiDials.outTo)
	}
	if aiDials.here.Load() == here0 {
		t.Error("our own count counts nothing")
	}
	if n := trapped.Load(); n != 0 {
		t.Errorf("the model's program tried %d connections through the proxy it was given", n)
	}

	// the control: the watch does see a connection that leaves through the network card
	lan := lanAddresses()
	if len(lan) == 0 {
		t.Log("this computer has no network address now: the control was not run")
		return
	}
	ln, err := net.Listen("tcp", net.JoinHostPort(lan[0], "0"))
	if err != nil {
		t.Fatal(err)
	}
	defer ln.Close()
	go func() {
		for {
			c, err := ln.Accept()
			if err != nil {
				return
			}
			defer c.Close()
		}
	}()
	cw := watchNet(func() int { return 0 })
	c, err := net.Dial("tcp", ln.Addr().String())
	if err != nil {
		cw.end()
		t.Fatal(err)
	}
	time.Sleep(150 * time.Millisecond)
	c.Close()
	cw.end()
	if out, _, _, _, _ := cw.seen(); len(out) != 1 || !strings.Contains(out[0], "kosbridge → "+ln.Addr().String()) {
		t.Errorf("the control: a connection to %s was made on purpose, and the watch saw %v", ln.Addr(), out)
	}
}
