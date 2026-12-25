package main

// Answering for Amazon's framework.
//
// The Kindle's programs talk over D-Bus (LIPC is a thin layer on it). At every
// press of the power button powerd asks the Java framework one thing, whether
// it has started (com.lab126.kaf, frameworkStarted). With the framework
// stopped to free memory nobody answers, powerd takes the start-up picture to
// be on the screen still, and ignores the press: "Splash screen is on.
// Ignoring power button" (seen on the Kindle, 2026-12-23: the button did
// nothing, and closing the cover while something held the Kindle awake locked
// it only when its own ten minutes were over).
//
// So for the moment of a press, and only while the framework isn't there,
// kosd takes that name on the bus and answers "yes" (answerWhile). The bus
// gives a name to one program at a time: while Amazon's framework has it kosd
// doesn't get it, and kosd lets go of it as soon as the press is through.
//
// This is the little of D-Bus that needs: little-endian messages with string,
// number and signature header fields.

import (
	"bufio"
	"encoding/binary"
	"encoding/hex"
	"errors"
	"fmt"
	"io"
	"net"
	"os"
	"strconv"
	"strings"
	"time"
)

const (
	busCall   = 1
	busReturn = 2
	busError  = 3
	busSelf   = "org.freedesktop.DBus"
	busMax    = 1 << 20 // no message kosd waits for is longer
)

// busDial opens the Kindle's system bus (a variable for the tests).
var busDial = func() (net.Conn, error) {
	return net.DialTimeout("unix", sysRoot+"/var/run/dbus/system_bus_socket", 2*time.Second)
}

type busMsg struct {
	Type                                          byte
	Serial, Reply                                 uint32
	Path, Iface, Member, Error, Dest, Sender, Sig string
	Body                                          []byte
}

type busConn struct {
	c      net.Conn
	r      *bufio.Reader
	serial uint32
}

func busPad(b []byte, to int) []byte {
	for len(b)%to != 0 {
		b = append(b, 0)
	}
	return b
}

func busString(b []byte, s string) []byte {
	b = binary.LittleEndian.AppendUint32(busPad(b, 4), uint32(len(s)))
	return append(append(b, s...), 0)
}

// encode writes a message as it goes over the wire.
func (m busMsg) encode() []byte {
	var f []byte // the header's fields, counted from a multiple of 8
	field := func(code byte, sig, v string, n uint32) {
		if v == "" && sig != "u" || sig == "u" && n == 0 {
			return
		}
		f = append(busPad(f, 8), code, 1, sig[0], 0)
		switch sig {
		case "u":
			f = binary.LittleEndian.AppendUint32(busPad(f, 4), n)
		case "g":
			f = append(append(append(f, byte(len(v))), v...), 0)
		default:
			f = busString(f, v)
		}
	}
	field(1, "o", m.Path, 0)
	field(2, "s", m.Iface, 0)
	field(3, "s", m.Member, 0)
	field(4, "s", m.Error, 0)
	field(5, "u", "", m.Reply)
	field(6, "s", m.Dest, 0)
	field(7, "s", m.Sender, 0) // the bus writes that itself; here for the tests' bus
	field(8, "g", m.Sig, 0)
	b := []byte{'l', m.Type, 0, 1}
	b = binary.LittleEndian.AppendUint32(b, uint32(len(m.Body)))
	b = binary.LittleEndian.AppendUint32(b, m.Serial)
	b = binary.LittleEndian.AppendUint32(b, uint32(len(f)))
	return append(busPad(append(b, f...), 8), m.Body...)
}

// readBus reads one message.
func readBus(r io.Reader) (m busMsg, err error) {
	h := make([]byte, 16)
	if _, err = io.ReadFull(r, h); err != nil {
		return
	}
	if h[0] != 'l' {
		return m, errors.New("the bus speaks another byte order")
	}
	m.Type = h[1]
	body, fields := binary.LittleEndian.Uint32(h[4:]), binary.LittleEndian.Uint32(h[12:])
	m.Serial = binary.LittleEndian.Uint32(h[8:])
	if body > busMax || fields > busMax {
		return m, errors.New("the bus sent too long a message")
	}
	f := make([]byte, (fields+7)/8*8)
	if _, err = io.ReadFull(r, f); err != nil {
		return
	}
	m.Body = make([]byte, body)
	if _, err = io.ReadFull(r, m.Body); err != nil {
		return
	}
	return m, m.fields(f[:fields])
}

func (m *busMsg) fields(f []byte) error {
	bad := errors.New("the bus sent a message that can’t be read")
	for i := 0; i < len(f); {
		if i = (i + 7) / 8 * 8; i >= len(f) {
			break
		}
		if i+4 > len(f) || f[i+1] != 1 {
			return bad
		}
		code, sig := f[i], f[i+2]
		i += 4
		var v string
		switch sig {
		case 'g':
			if i >= len(f) || i+1+int(f[i])+1 > len(f) {
				return bad
			}
			v = string(f[i+1 : i+1+int(f[i])])
			i += int(f[i]) + 2
		case 's', 'o', 'u':
			i = (i + 3) / 4 * 4
			if i+4 > len(f) {
				return bad
			}
			n := binary.LittleEndian.Uint32(f[i:])
			i += 4
			if sig == 'u' {
				if code == 5 {
					m.Reply = n
				}
				continue
			}
			if n > busMax || i+int(n)+1 > len(f) {
				return bad
			}
			v = string(f[i : i+int(n)])
			i += int(n) + 1
		default:
			return bad
		}
		if p := map[byte]*string{1: &m.Path, 2: &m.Iface, 3: &m.Member, 4: &m.Error, 6: &m.Dest, 7: &m.Sender, 8: &m.Sig}[code]; p != nil {
			*p = v
		}
	}
	return nil
}

func (b *busConn) send(m busMsg) (uint32, error) {
	b.serial++
	m.Serial = b.serial
	_, err := b.c.Write(m.encode())
	return m.Serial, err
}

// call asks the bus itself and waits for its answer.
func (b *busConn) call(member, sig string, body []byte) (busMsg, error) {
	n, err := b.send(busMsg{Type: busCall, Path: "/org/freedesktop/DBus", Iface: busSelf, Member: member, Dest: busSelf, Sig: sig, Body: body})
	for err == nil {
		var m busMsg
		if m, err = readBus(b.r); err == nil && m.Reply == n {
			if m.Type == busError {
				return m, fmt.Errorf("%s: %s", member, m.Error)
			}
			return m, nil
		}
	}
	return busMsg{}, err
}

// joinBus connects and says who it is (the user kosd runs as, root).
func joinBus() (*busConn, error) {
	c, err := busDial()
	if err != nil {
		return nil, err
	}
	b := &busConn{c: c, r: bufio.NewReader(c)}
	_ = c.SetDeadline(time.Now().Add(3 * time.Second))
	uid := os.Getuid()
	if uid < 0 {
		uid = 0 // Windows, in the tests
	}
	fmt.Fprintf(c, "\x00AUTH EXTERNAL %s\r\n", hex.EncodeToString([]byte(strconv.Itoa(uid))))
	ln, err := b.r.ReadString('\n')
	if err == nil && !strings.HasPrefix(ln, "OK") {
		err = errors.New("the bus doesn’t take kosd: " + strings.TrimSpace(ln))
	}
	if err == nil {
		fmt.Fprint(c, "BEGIN\r\n")
		_, err = b.call("Hello", "", nil)
	}
	if err != nil {
		_ = c.Close()
		return nil, err
	}
	return b, nil
}

// answerWhile takes a name on the bus while fn runs and answers what the
// Kindle's programs ask of it: the number of each property in props, and "no
// such property" for the rest. It never takes a name from its owner. It
// returns what was asked for, and fn's error; when the name can't be had, fn
// isn't run.
func answerWhile(name string, props map[string]int32, fn func() error) (asked []string, err error) {
	b, err := joinBus()
	if err != nil {
		return nil, err
	}
	defer b.c.Close()                                                                                           // which gives the name back, too
	r, err := b.call("RequestName", "su", binary.LittleEndian.AppendUint32(busPad(busString(nil, name), 4), 4)) // 4: don't wait for it
	if err != nil {
		return nil, err
	}
	if len(r.Body) < 4 || binary.LittleEndian.Uint32(r.Body) != 1 {
		return nil, errors.New(name + " is somebody else’s")
	}
	_ = b.c.SetDeadline(time.Now().Add(15 * time.Second))
	done := make(chan []string, 1)
	go func() {
		var said []string
		for {
			m, err := readBus(b.r)
			if err != nil {
				done <- said
				return
			}
			if m.Type != busCall {
				continue
			}
			said = append(said, m.Member)
			prop := strings.TrimSuffix(strings.TrimPrefix(m.Member, "get"), "Int")
			out := busMsg{Type: busReturn, Reply: m.Serial, Dest: m.Sender}
			if v, ok := props[prop]; ok && m.Member == "get"+prop+"Int" {
				// LIPC's answer: its error (0: none), then the number
				out.Sig, out.Body = "ui", binary.LittleEndian.AppendUint32(make([]byte, 4), uint32(v))
			} else {
				out = busMsg{Type: busError, Reply: m.Serial, Dest: m.Sender, Error: busSelf + ".Error.UnknownMethod"}
			}
			_, _ = b.send(out)
		}
	}()
	err = fn()
	_ = b.c.Close()
	return <-done, err
}
