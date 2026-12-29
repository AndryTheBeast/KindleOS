package main

// Downloading a pack (offline Wikipedia, dictionaries): one large file, copied
// to the disk as it comes and never held in memory, its SHA-256 worked out on
// the way. A connection that drops is taken up again where it broke off when
// the server can do that; a download that stands still is ended; the Kindle
// stays awake meanwhile (asleep its Wi-Fi is off); and the caller's context
// stops it.

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"fmt"
	"hash"
	"io"
	"net/http"
	"os"
	"strings"
	"time"
)

var errPackStopped = errors.New("Stopped.")

type packFetch struct {
	k        *Kernel
	client   *http.Client
	url      string
	size     int64 // as its catalog says, 0 when it doesn't
	at       int64 // where in the file it goes: a later part of one that comes in parts (what stands before it stays)
	max      int64
	tooLarge string
	what     string            // "The pack" in its messages, or what else it is
	bare     bool              // the question says nothing about this Kindle: no version, no key
	offline  func(error) error // the words for "no connection"
	progress func(done, total int64)
	stall    time.Duration
	pause    time.Duration // before going on after a drop (times the try)
}

// packClient has no overall timeout: a pack is tens of megabytes on a slow
// link. packFetch ends a download that stops moving by itself.
func packClient() *http.Client {
	tr := &http.Transport{Proxy: http.ProxyFromEnvironment, ResponseHeaderTimeout: 45 * time.Second, TLSHandshakeTimeout: 30 * time.Second}
	return &http.Client{Transport: tr}
}

const packTries = 6

// downloading counts the downloads going on: the last to end lets the Kindle
// sleep again.
func (k *Kernel) downloading(by int32) {
	k.Awake("download", k.downloads.Add(by) > 0)
}

// begin puts the file to where this download starts, with nothing after it.
func (f *packFetch) begin(out *os.File) error {
	if err := out.Truncate(f.at); err != nil {
		return err
	}
	_, err := out.Seek(f.at, io.SeekStart)
	return err
}

// to downloads into the file and answers the SHA-256 of what came.
func (f *packFetch) to(ctx context.Context, path string) (string, error) {
	if f.stall <= 0 {
		f.stall = wikiPackStall
	}
	if f.pause <= 0 {
		f.pause = 2 * time.Second
	}
	if f.what == "" {
		f.what = "The pack"
	}
	out, err := os.OpenFile(path, os.O_CREATE|os.O_WRONLY, 0o666)
	if err != nil {
		return "", err
	}
	defer out.Close()
	if err := f.begin(out); err != nil {
		return "", err
	}
	if f.k != nil {
		f.k.downloading(1)
		defer f.k.downloading(-1)
	}
	h := sha256.New()
	var done int64
	total := f.size
	f.tell(0, total)
	if strings.HasPrefix(f.url, "file://") {
		src, err := os.Open(strings.TrimPrefix(f.url, "file://"))
		if err != nil {
			return "", errors.New(f.what + "’s file can’t be opened.")
		}
		defer src.Close()
		if info, err := src.Stat(); err == nil {
			total = info.Size()
		}
		if _, err := f.copy(ctx, out, h, src, &done, total, nil); err != nil {
			return "", err
		}
	} else {
		for try := 0; ; try++ {
			before := done
			retry, err := f.once(ctx, out, h, &done, &total)
			if err == nil {
				break
			}
			if ctx.Err() != nil {
				return "", errPackStopped
			}
			if done > before {
				try = 0 // it moves: a long download may drop more than once
			}
			// (nothing came at all: said at once, whoever tapped is still looking)
			if !retry || done == 0 || try+1 >= packTries {
				return "", err
			}
			select {
			case <-ctx.Done():
				return "", errPackStopped
			case <-time.After(time.Duration(try+1) * f.pause):
			}
		}
	}
	if err := out.Sync(); err != nil {
		return "", err
	}
	return hex.EncodeToString(h.Sum(nil)), nil
}

func (f *packFetch) tell(done, total int64) {
	if f.progress != nil {
		f.progress(done, total)
	}
}

// once asks for the file from where it stands. retry says whether trying
// again can help.
func (f *packFetch) once(parent context.Context, out *os.File, h hash.Hash, done, total *int64) (retry bool, err error) {
	ctx, cancel := context.WithCancel(parent)
	defer cancel()
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, f.url, nil)
	if err != nil || (req.URL.Scheme != "http" && req.URL.Scheme != "https") {
		return false, errors.New(f.what + "’s address isn’t one KindleOS can open.")
	}
	req.Header.Set("User-Agent", "KindleOS/"+Version)
	if f.bare {
		req.Header.Set("User-Agent", "KindleOS")
	} else if f.k != nil {
		if tok, _ := f.k.Secrets.Get("github").(string); tok != "" && githubAddress(req.URL.String()) {
			req.Header.Set("Authorization", "Bearer "+tok)
		}
	}
	if *done > 0 {
		req.Header.Set("Range", fmt.Sprintf("bytes=%d-", *done))
	}
	resp, err := f.client.Do(req)
	if err != nil {
		return !isLocalErr(err), f.offline(err)
	}
	defer resp.Body.Close()
	switch {
	case resp.StatusCode == http.StatusPartialContent && *done > 0 && strings.HasPrefix(resp.Header.Get("Content-Range"), fmt.Sprintf("bytes %d-", *done)):
	case resp.StatusCode == http.StatusOK:
		if *done > 0 { // this server only gives it whole: from the start again
			if err := f.begin(out); err != nil {
				return false, err
			}
			h.Reset()
			*done = 0
		}
		if resp.ContentLength > 0 {
			*total = resp.ContentLength
		}
	default:
		return resp.StatusCode >= 500 || resp.StatusCode == 429, fmt.Errorf("%s couldn’t be downloaded (the server answered %d).", f.what, resp.StatusCode)
	}

	// a download that stands still is ended
	still := time.AfterFunc(f.stall, cancel)
	defer still.Stop()
	moved, err := f.copy(ctx, out, h, resp.Body, done, *total, func() { still.Reset(f.stall) })
	if err != nil {
		return moved, err
	}
	if resp.ContentLength > 0 && *total > 0 && *done < *total {
		return true, errors.New("The download ended too early. Try again.")
	}
	return false, nil
}

// copy moves src into the file. network says whether what went wrong was the
// connection (and may be tried again).
func (f *packFetch) copy(ctx context.Context, out io.Writer, h hash.Hash, src io.Reader, done *int64, total int64, moved func()) (network bool, err error) {
	if total > f.max {
		return false, errors.New(f.tooLarge)
	}
	buf := make([]byte, 64<<10)
	last := time.Now()
	for {
		if ctx.Err() != nil && moved == nil {
			return false, errPackStopped
		}
		n, rerr := src.Read(buf)
		if n > 0 {
			if *done+int64(n) > f.max {
				return false, errors.New(f.tooLarge)
			}
			if _, err := out.Write(buf[:n]); err != nil {
				return false, errors.New("The Kindle’s disk is full, or can’t be written.")
			}
			_, _ = h.Write(buf[:n])
			*done += int64(n)
			if moved != nil {
				moved()
			}
			// E-Ink: a number that changes every two seconds, not a blur
			if time.Since(last) >= 2*time.Second {
				last = time.Now()
				f.tell(*done, total)
			}
		}
		if rerr == io.EOF {
			return false, nil
		}
		if rerr != nil {
			if ctx.Err() != nil {
				return true, errors.New("The download stopped moving. Check the Wi‑Fi and try again.")
			}
			return true, f.offline(rerr)
		}
	}
}
