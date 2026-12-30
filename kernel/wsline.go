package main

// A line that stays open and carries messages both ways (WebSocket, RFC 6455),
// as far as KindleOS needs one: it asks, and hears what comes. (The small
// library for it throws away why a line was closed, and with Gemini's live
// models that is where a wrong key or a reached limit is said.)

import (
	"bufio"
	"context"
	"crypto/rand"
	"crypto/sha1"
	"encoding/base64"
	"encoding/binary"
	"errors"
	"fmt"
	"io"
	"net/http"
	"strings"
	"sync/atomic"
	"time"
)

const (
	wsText  = 1
	wsBin   = 2
	wsClose = 8
	wsPing  = 9
	wsPong  = 10
	wsMost  = 8 << 20 // the longest message that is taken
)

type wsLine struct {
	c     io.ReadWriteCloser
	br    *bufio.Reader
	buf   []byte
	came  int64 // what has come in, in bytes
	stop  func() bool
	quiet atomic.Bool // closed by within: nothing came for so long
}

// wsClosed: the other side closed the line, and said why.
type wsClosed struct {
	code int
	why  string
}

func (e *wsClosed) Error() string { return fmt.Sprintf("closed (%d): %s", e.code, e.why) }

func wsAccept(key string) string {
	h := sha1.Sum([]byte(key + "258EAFA5-E914-47DA-95CA-C5AB0DC85B11"))
	return base64.StdEncoding.EncodeToString(h[:])
}

// wsOpen opens a line. What isn't one comes back as the server's answer. The
// line ends with ctx.
func wsOpen(ctx context.Context, rt http.RoundTripper, address string, head http.Header) (*wsLine, *http.Response, error) {
	r, err := http.NewRequestWithContext(ctx, "GET", address, nil)
	if err != nil {
		return nil, nil, errOdd
	}
	raw := make([]byte, 16)
	_, _ = rand.Read(raw)
	key := base64.StdEncoding.EncodeToString(raw)
	for k, v := range head {
		r.Header[k] = v
	}
	r.Header.Set("Connection", "Upgrade")
	r.Header.Set("Upgrade", "websocket")
	r.Header.Set("Sec-WebSocket-Version", "13")
	r.Header.Set("Sec-WebSocket-Key", key)
	resp, err := rt.RoundTrip(r) // (a client's own timeout would hide that the answer can be written to)
	if err != nil {
		return nil, nil, err
	}
	if resp.StatusCode != http.StatusSwitchingProtocols {
		return nil, resp, nil
	}
	c, ok := resp.Body.(io.ReadWriteCloser)
	if !ok || resp.Header.Get("Sec-WebSocket-Accept") != wsAccept(key) {
		_ = resp.Body.Close()
		return nil, nil, errOdd
	}
	return &wsLine{c: c, br: bufio.NewReaderSize(c, 16<<10), stop: context.AfterFunc(ctx, func() { _ = c.Close() })}, nil, nil
}

func (l *wsLine) close() {
	_ = l.send(wsClose, []byte{3, 232}) // 1000: that was all
	l.stop()
	_ = l.c.Close()
}

func (l *wsLine) send(op byte, msg []byte) error { return wsWrite(l.c, op, msg, true) }

// wsWrite writes one message in one frame; what a client says is masked.
func wsWrite(w io.Writer, op byte, msg []byte, mask bool) error {
	b, bit := make([]byte, 0, len(msg)+14), byte(0)
	if mask {
		bit = 0x80
	}
	b = append(b, 0x80|op)
	switch n := len(msg); {
	case n < 126:
		b = append(b, bit|byte(n))
	case n < 1<<16:
		b = binary.BigEndian.AppendUint16(append(b, bit|126), uint16(n))
	default:
		b = binary.BigEndian.AppendUint64(append(b, bit|127), uint64(n))
	}
	if !mask {
		_, err := w.Write(append(b, msg...))
		return err
	}
	var m [4]byte
	_, _ = rand.Read(m[:])
	b = append(b, m[:]...)
	for i, c := range msg {
		b = append(b, c^m[i&3])
	}
	_, err := w.Write(b)
	return err
}

// wsRead reads one frame onto the end of buf.
func wsRead(br *bufio.Reader, buf []byte) (fin bool, op byte, out []byte, err error) {
	var h [8]byte
	if _, err = io.ReadFull(br, h[:2]); err != nil {
		return
	}
	fin, op = h[0]&0x80 != 0, h[0]&15
	masked, n := h[1]&0x80 != 0, uint64(h[1]&0x7f)
	if h[0]&0x70 != 0 {
		return fin, op, nil, errOdd
	}
	switch n {
	case 126:
		if _, err = io.ReadFull(br, h[:2]); err != nil {
			return
		}
		n = uint64(binary.BigEndian.Uint16(h[:2]))
	case 127:
		if _, err = io.ReadFull(br, h[:8]); err != nil {
			return
		}
		n = binary.BigEndian.Uint64(h[:8])
	}
	if n > wsMost || uint64(len(buf))+n > wsMost {
		return fin, op, nil, errTooBig
	}
	var m [4]byte
	if masked {
		if _, err = io.ReadFull(br, m[:]); err != nil {
			return
		}
	}
	at := len(buf)
	if need := at + int(n); cap(buf) < need {
		buf = append(make([]byte, 0, need+need/4), buf...)
	}
	out = buf[:at+int(n)]
	if _, err = io.ReadFull(br, out[at:]); err != nil {
		return
	}
	if masked {
		for i := range out[at:] {
			out[at+i] ^= m[i&3]
		}
	}
	return
}

// next is the next message; it is good until the one after it. Nothing for d:
// the line is closed, and errTooSlow.
func (l *wsLine) next(d time.Duration) ([]byte, error) {
	t := time.AfterFunc(d, func() { l.quiet.Store(true); _ = l.c.Close() })
	defer t.Stop()
	l.buf = l.buf[:0]
	for {
		at := len(l.buf)
		fin, op, b, err := wsRead(l.br, l.buf)
		if err != nil {
			if l.quiet.Load() {
				return nil, errTooSlow
			}
			return nil, err
		}
		l.came += int64(len(b) - at + 4)
		switch op {
		case wsPing:
			_ = l.send(wsPong, b[at:])
		case wsPong:
		case wsClose:
			c := &wsClosed{code: 1005}
			if b = b[at:]; len(b) >= 2 {
				c.code, c.why = int(binary.BigEndian.Uint16(b)), strings.TrimSpace(strings.ToValidUTF8(string(b[2:]), ""))
			}
			return nil, c
		default:
			if l.buf = b; fin {
				return l.buf, nil
			}
		}
	}
}

func wsEnded(err error) *wsClosed {
	var c *wsClosed
	if errors.As(err, &c) {
		return c
	}
	return nil
}
