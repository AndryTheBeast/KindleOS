package main

import (
	"bufio"
	"bytes"
	"encoding/binary"
	"errors"
	"net"
	"reflect"
	"strings"
	"testing"
	"time"
)

// fakeBus plays the Kindle's message bus and, once kosd has the name, a
// powerd that asks for each of the calls and hands over the answers.
type fakeBus struct {
	auth  string // its answer to AUTH ("" for OK)
	owned bool   // the name is somebody else's
	when  func() // waits until the calls should come
	calls []string
	got   chan busMsg
}

func (f *fakeBus) use(t *testing.T) *fakeBus {
	t.Helper()
	old := busDial
	t.Cleanup(func() { busDial = old })
	f.got = make(chan busMsg, 10)
	busDial = func() (net.Conn, error) {
		a, b := net.Pipe()
		go f.serve(b)
		return a, nil
	}
	return f
}

func (f *fakeBus) serve(c net.Conn) {
	defer c.Close()
	r := bufio.NewReader(c)
	if ln, err := r.ReadString('\n'); err != nil || !strings.HasPrefix(ln, "\x00AUTH EXTERNAL 3") {
		return
	}
	if f.auth != "" {
		_, _ = c.Write([]byte(f.auth + "\r\n"))
		return
	}
	_, _ = c.Write([]byte("OK 1234\r\n"))
	if ln, _ := r.ReadString('\n'); ln != "BEGIN\r\n" {
		return
	}
	for {
		m, err := readBus(r)
		if err != nil {
			return
		}
		switch m.Member {
		case "Hello":
			// a signal on the way, as the real one sends
			_, _ = c.Write(busMsg{Type: 4, Serial: 1, Path: "/org/freedesktop/DBus", Iface: busSelf, Member: "NameAcquired", Sig: "s", Body: busString(nil, ":1.7")}.encode())
			_, _ = c.Write(busMsg{Type: busReturn, Serial: 2, Reply: m.Serial, Sig: "s", Body: busString(nil, ":1.7")}.encode())
		case "RequestName":
			n := map[bool]uint32{true: 3, false: 1}[f.owned]
			_, _ = c.Write(busMsg{Type: busReturn, Serial: 3, Reply: m.Serial, Sender: busSelf, Sig: "u", Body: binary.LittleEndian.AppendUint32(nil, n)}.encode())
			if f.owned {
				continue
			}
			go func() {
				if f.when != nil {
					f.when()
				}
				for i, call := range f.calls {
					_, _ = c.Write(busMsg{Type: busCall, Serial: uint32(10 + i), Path: "/default", Iface: "com.lab126.kaf", Member: call, Dest: "com.lab126.kaf", Sender: ":1.3"}.encode())
				}
			}()
		default:
			f.got <- m
		}
	}
}

func TestBusMessages(t *testing.T) {
	m := busMsg{Type: busError, Serial: 7, Reply: 9, Path: "/default", Iface: "com.lab126.kaf", Member: "getframeworkStartedInt", Error: "a.b", Dest: ":1.3", Sender: ":1.9", Sig: "ui", Body: []byte{0, 0, 0, 0, 1, 0, 0, 0}}
	wire := m.encode()
	if (len(wire)-len(m.Body))%8 != 0 {
		t.Fatal("the body doesn't begin at a multiple of 8")
	}
	back, err := readBus(bytes.NewReader(wire))
	if err != nil || !reflect.DeepEqual(back, m) {
		t.Fatalf("%+v %v", back, err)
	}
	// cut anywhere it is an error; with any byte changed it never panics
	for i := range wire {
		if _, err := readBus(bytes.NewReader(wire[:i])); err == nil {
			t.Fatalf("cut at %d and read", i)
		}
		for _, v := range []byte{0, 1, 8, 0x7f, 0xff} {
			w := bytes.Clone(wire)
			w[i] = v
			_, _ = readBus(bytes.NewReader(w))
		}
	}
	if _, err := readBus(bytes.NewReader(append([]byte{'B'}, wire[1:]...))); err == nil {
		t.Fatal("the other byte order read")
	}
}

func TestAnswerWhile(t *testing.T) {
	props := map[string]int32{"frameworkStarted": 1}
	ran := 0
	f := (&fakeBus{calls: []string{"getframeworkStartedInt", "getframeworkStartedStr", "getotherInt"}}).use(t)
	var a, b, c busMsg
	asked, err := answerWhile("com.lab126.kaf", props, func() error {
		ran++
		a, b, c = <-f.got, <-f.got, <-f.got
		return errors.New("its own")
	})
	if err == nil || err.Error() != "its own" || ran != 1 || strings.Join(asked, " ") != "getframeworkStartedInt getframeworkStartedStr getotherInt" {
		t.Fatalf("%v %v, ran %d", asked, err, ran)
	}
	if a.Type != busReturn || a.Reply != 10 || a.Dest != ":1.3" || a.Sig != "ui" || !bytes.Equal(a.Body, []byte{0, 0, 0, 0, 1, 0, 0, 0}) {
		t.Fatalf("answered %+v", a)
	}
	if b.Type != busError || b.Reply != 11 || c.Type != busError || c.Reply != 12 || c.Error == "" {
		t.Fatalf("the others: %+v %+v", b, c)
	}
	// the framework has its name, a bus that doesn't take kosd, and none at all
	never := func() error { t.Error("pressed without the name"); return nil }
	(&fakeBus{owned: true}).use(t)
	if _, err := answerWhile("com.lab126.kaf", props, never); err == nil || !strings.Contains(err.Error(), "somebody else") {
		t.Fatal(err)
	}
	(&fakeBus{auth: "REJECTED EXTERNAL"}).use(t)
	if _, err := answerWhile("com.lab126.kaf", props, never); err == nil || !strings.Contains(err.Error(), "REJECTED") {
		t.Fatal(err)
	}
	busDial = func() (net.Conn, error) { return nil, errors.New("no bus") }
	if _, err := answerWhile("com.lab126.kaf", props, never); err == nil {
		t.Fatal("no bus and no word")
	}
}

// With Amazon's framework stopped the press goes through only when kosd
// answers for it.
func TestLockWithoutTheFramework(t *testing.T) {
	was := pressTaken
	pressTaken = 700 * time.Millisecond
	defer func() { pressTaken = was }()
	k, s := newStandIn(t)
	s.unset("com.lab126.kaf.frameworkStarted")
	f := &fakeBus{calls: []string{"getframeworkStartedInt"}}
	f.when = func() {
		for i := 0; i < 200 && s.get("com.lab126.powerd.powerButton") == ""; i++ {
			time.Sleep(10 * time.Millisecond)
		}
	}
	f.use(t)
	go func() { // powerd, told that the framework is up
		if m := <-f.got; m.Type == busReturn && len(m.Body) == 8 && m.Body[4] == 1 {
			s.set("com.lab126.powerd.state", "screenSaver")
		}
	}()
	if err := k.Dev.Lock(); err != nil {
		t.Fatal(err)
	}
	s.called("powerButton 1")
	// locked already: a press would wake it
	s.calls()
	if err := k.Dev.Lock(); err != nil || strings.Contains(s.calls(), "powerButton") {
		t.Fatal("pressed on a locked Kindle", err)
	}
	// it asks and doesn't lock: said, with what it asked
	s.set("com.lab126.powerd.state", "active")
	f.use(t)
	if err := k.Dev.Lock(); err == nil || !strings.Contains(err.Error(), "getframeworkStartedInt") {
		t.Fatal(err)
	}
	s.set("fail-lipc-set-prop", "powerButton\nno powerd")
	if err := k.Dev.Lock(); err == nil || strings.Contains(err.Error(), "ignored") {
		t.Fatal(err)
	}
}
