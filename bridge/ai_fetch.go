package main

// Fetching the local AI's files: only after a click in kosbridge's window,
// only the files this program knows by size and checksum, and so that a stop,
// a lost connection or a closed computer costs nothing: it goes on from where
// it was. What arrives is checked before it is used; a file that isn't the one
// we know is thrown away.

import (
	"archive/tar"
	"archive/zip"
	"compress/gzip"
	"context"
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"fmt"
	"io"
	"log"
	"net"
	"net/http"
	"net/url"
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"sync"
	"time"
)

type aiFetch struct {
	file  aiFile
	dest  string
	after func(context.Context) error

	mu     sync.Mutex
	state  string // fetching, paused, checking, have, failed
	have   int64
	rate   float64
	err    string
	cancel context.CancelFunc
	done   chan struct{}
}

func (f *aiFetch) look() (state string, have int64, rate float64, err string) {
	f.mu.Lock()
	defer f.mu.Unlock()
	return f.state, f.have, f.rate, f.err
}

func (f *aiFetch) halt() {
	f.mu.Lock()
	c := f.cancel
	f.mu.Unlock()
	if c != nil {
		c()
	}
}

func (f *aiFetch) wait() { <-f.done }

func (f *aiFetch) set(state, err string) {
	f.mu.Lock()
	f.state, f.err = state, err
	if state != "fetching" {
		f.rate = 0
	}
	f.mu.Unlock()
}

// fetch starts (or goes on with) one file; after runs when it is here, whole
// and checked. A file that is being fetched already is left alone.
func (h *aiHub) fetch(id string, file aiFile, dest string, after func(context.Context) error) {
	h.mu.Lock()
	defer h.mu.Unlock()
	if f := h.fetches[id]; f != nil {
		if st, _, _, _ := f.look(); st == "fetching" || st == "checking" {
			return
		}
	}
	ctx, cancel := context.WithCancel(context.Background())
	f := &aiFetch{file: file, dest: dest, after: after, state: "fetching", have: partSize(dest), cancel: cancel, done: make(chan struct{})}
	h.fetches[id] = f
	go func() {
		defer close(f.done)
		defer cancel()
		err := f.run(ctx)
		switch {
		case err == nil:
			f.set("have", "")
			log.Printf("ai: %s is here (%s)", file.Name, sizeWords(file.Size))
		case ctx.Err() != nil:
			f.set("paused", "")
		default:
			f.set("failed", err.Error())
			log.Printf("ai: fetching %s: %v", file.Name, err)
		}
	}()
}

// aiFetchTransport goes out, and only for a fetch: through the person's proxy
// if they have one, and every connection counted like all the others.
var aiFetchTransport = &http.Transport{DialContext: aiDial, Proxy: http.ProxyFromEnvironment, ResponseHeaderTimeout: 60 * time.Second, IdleConnTimeout: 30 * time.Second}

var aiFetchTries = 6 // a connection that breaks off is taken up again this often

func aiFetchURL(raw string) error {
	u, err := url.Parse(raw)
	if err != nil {
		return err
	}
	ip := net.ParseIP(u.Hostname())
	if here := ip != nil && ip.IsLoopback(); here && u.Scheme == "http" {
		return nil // a test's stand-in on this computer
	} else if !here && os.Getenv("KOSBRIDGE_AI_LOCAL") != "" {
		return errors.New("this is a trial: it fetches nothing from outside this computer")
	}
	if u.Scheme == "https" {
		return nil
	}
	return errors.New("only fetched over https")
}

func (f *aiFetch) run(ctx context.Context) error {
	if err := aiFetchURL(f.file.URL); err != nil {
		return err
	}
	if err := os.MkdirAll(filepath.Dir(f.dest), 0o700); err != nil {
		return err
	}
	if have, _ := aiHave(f.dest, f.file); !have {
		part := f.dest + ".part"
		var last error
		for try := 0; ; try++ {
			n, err := f.some(ctx, part)
			if err == nil {
				break
			}
			if ctx.Err() != nil {
				return ctx.Err()
			}
			var fatal aiFatal
			if errors.As(err, &fatal) {
				return err
			}
			if n > 0 {
				try = 0 // it moved: the count starts again
			}
			last = err
			if try+1 >= aiFetchTries {
				return fmt.Errorf("the connection broke off (%s). What is here is kept: go on when you are online again", clip(oneLine(last.Error()), 160))
			}
			select {
			case <-ctx.Done():
				return ctx.Err()
			case <-time.After(aiFetchPause * time.Duration(try+1)):
			}
		}
		f.set("checking", "")
		sum, err := fileSHA256(ctx, part)
		if err != nil {
			return err
		}
		if sum != f.file.SHA256 {
			_ = os.Remove(part)
			f.mu.Lock()
			f.have = 0
			f.mu.Unlock()
			return errors.New("the file arrived damaged or is not the one we know (its checksum is wrong). It was thrown away: fetch it again")
		}
		_ = os.Remove(f.dest)
		if err := os.Rename(part, f.dest); err != nil {
			return err
		}
		if err := os.WriteFile(f.dest+".ok", []byte(sum), 0o600); err != nil {
			return err
		}
	}
	if f.after != nil {
		f.set("checking", "")
		return f.after(ctx)
	}
	return nil
}

var aiFetchPause = 2 * time.Second

// aiFatal: trying again would bring the same.
type aiFatal struct{ error }

// some fetches from where the part file ends; n is how much came this time.
func (f *aiFetch) some(ctx context.Context, part string) (n int64, err error) {
	out, err := os.OpenFile(part, os.O_CREATE|os.O_WRONLY, 0o600)
	if err != nil {
		return 0, aiFatal{err}
	}
	defer out.Close()
	have, err := out.Seek(0, io.SeekEnd)
	if err != nil {
		return 0, aiFatal{err}
	}
	if have > f.file.Size { // not ours
		have = 0
	}
	if have == f.file.Size {
		return 0, nil
	}
	req, _ := http.NewRequestWithContext(ctx, "GET", f.file.URL, nil)
	req.Header.Set("User-Agent", "kosbridge")
	if have > 0 {
		req.Header.Set("Range", "bytes="+strconv.FormatInt(have, 10)+"-")
	}
	resp, err := (&http.Client{Transport: aiFetchTransport}).Do(req)
	if err != nil {
		return 0, err
	}
	defer resp.Body.Close()
	switch {
	case resp.StatusCode == http.StatusPartialContent && have > 0:
	case resp.StatusCode == http.StatusOK: // the whole file (it doesn't do parts): from the start
		have = 0
	case resp.StatusCode == http.StatusRequestedRangeNotSatisfiable:
		have = 0
		if err := out.Truncate(0); err != nil {
			return 0, aiFatal{err}
		}
		return 0, errors.New("it wouldn't go on from there: from the start")
	case resp.StatusCode == 404 || resp.StatusCode == 410:
		return 0, aiFatal{fmt.Errorf("the file is no longer there (%d). A newer kosbridge knows where it went", resp.StatusCode)}
	case resp.StatusCode == 401 || resp.StatusCode == 403:
		return 0, aiFatal{fmt.Errorf("it wasn't given out (%d)", resp.StatusCode)}
	default:
		return 0, fmt.Errorf("it said %d", resp.StatusCode)
	}
	if resp.ContentLength >= 0 && have+resp.ContentLength != f.file.Size {
		return 0, aiFatal{fmt.Errorf("the file there is not the one we know (%d bytes, not %d). Nothing of it was kept", have+resp.ContentLength, f.file.Size)}
	}
	if err := out.Truncate(have); err != nil {
		return 0, aiFatal{err}
	}
	if _, err := out.Seek(have, io.SeekStart); err != nil {
		return 0, aiFatal{err}
	}
	f.mu.Lock()
	f.have, f.state = have, "fetching"
	f.mu.Unlock()
	buf := make([]byte, 256*1024)
	mark, markAt := have, time.Now()
	for {
		k, rerr := resp.Body.Read(buf)
		if k > 0 {
			if have+int64(k) > f.file.Size {
				return n, aiFatal{errors.New("more arrived than the file we know has. Nothing of it was kept")}
			}
			if _, werr := out.Write(buf[:k]); werr != nil {
				return n, aiFatal{fmt.Errorf("it can't be written (%v): is the disk full?", werr)}
			}
			have, n = have+int64(k), n+int64(k)
			f.mu.Lock()
			f.have = have
			if d := time.Since(markAt); d >= time.Second {
				now := float64(have-mark) / d.Seconds()
				if f.rate == 0 {
					f.rate = now
				} else {
					f.rate = 0.6*f.rate + 0.4*now // steady enough to read
				}
				mark, markAt = have, time.Now()
			}
			f.mu.Unlock()
		}
		if rerr == io.EOF {
			break
		}
		if rerr != nil {
			return n, rerr
		}
	}
	if have != f.file.Size {
		return n, errors.New("it ended early")
	}
	return n, out.Sync()
}

func fileSHA256(ctx context.Context, path string) (string, error) {
	in, err := os.Open(path)
	if err != nil {
		return "", err
	}
	defer in.Close()
	h := sha256.New()
	buf := make([]byte, 1<<20)
	for {
		if ctx.Err() != nil {
			return "", ctx.Err()
		}
		n, err := in.Read(buf)
		h.Write(buf[:n])
		if err == io.EOF {
			break
		}
		if err != nil {
			return "", err
		}
	}
	return hex.EncodeToString(h.Sum(nil)), nil
}

// ------------------------------------------------------------ unpacking the program

const aiUnpackMost = 2 << 30 // an archive that unpacks to more than this is not llama.cpp

// aiUnpack puts the archive's files into dir (made anew), checks that the
// program is among them, and removes the archive. Nothing is written outside
// dir, whatever the archive's names say.
func aiUnpack(archive, dir, exe string) error {
	tmp := dir + ".new"
	_ = os.RemoveAll(tmp)
	if err := os.MkdirAll(tmp, 0o700); err != nil {
		return err
	}
	var err error
	if strings.HasSuffix(strings.ToLower(archive), ".zip") {
		err = unzipInto(archive, tmp)
	} else {
		err = untarInto(archive, tmp)
	}
	if err == nil {
		found := false
		_ = filepath.WalkDir(tmp, func(path string, d os.DirEntry, werr error) error {
			if werr == nil && !d.IsDir() && strings.EqualFold(d.Name(), exe) {
				found = true
				_ = os.Chmod(path, 0o755)
			}
			return nil
		})
		if !found {
			err = fmt.Errorf("%s is not in the archive", exe)
		}
	}
	if err != nil {
		_ = os.RemoveAll(tmp)
		return errors.New("the program couldn't be unpacked: " + err.Error())
	}
	_ = os.RemoveAll(dir)
	if err := os.Rename(tmp, dir); err != nil {
		return err
	}
	_ = os.Remove(archive)
	_ = os.Remove(archive + ".ok")
	return nil
}

// inside: name, joined to dir, stays in dir.
func inside(dir, name string) (string, error) {
	p := filepath.Join(dir, filepath.FromSlash(name))
	if rel, err := filepath.Rel(dir, p); err != nil || rel == ".." || strings.HasPrefix(rel, ".."+string(filepath.Separator)) || filepath.IsAbs(name) || strings.ContainsAny(name, ":\\") || strings.HasPrefix(name, "/") {
		return "", fmt.Errorf("a file of the archive wants to be outside it: %q", clip(name, 80))
	}
	return p, nil
}

func writeOut(path string, in io.Reader, perm os.FileMode, left *int64) error {
	if err := os.MkdirAll(filepath.Dir(path), 0o700); err != nil {
		return err
	}
	out, err := os.OpenFile(path, os.O_CREATE|os.O_WRONLY|os.O_TRUNC, perm|0o600)
	if err != nil {
		return err
	}
	n, err := io.Copy(out, io.LimitReader(in, *left+1))
	*left -= n
	if cerr := out.Close(); err == nil {
		err = cerr
	}
	if err == nil && *left < 0 {
		err = errors.New("the archive unpacks to far more than the program is")
	}
	return err
}

func unzipInto(archive, dir string) error {
	z, err := zip.OpenReader(archive)
	if err != nil {
		return err
	}
	defer z.Close()
	left := int64(aiUnpackMost)
	for _, f := range z.File {
		p, err := inside(dir, f.Name)
		if err != nil {
			return err
		}
		if f.FileInfo().IsDir() {
			if err := os.MkdirAll(p, 0o700); err != nil {
				return err
			}
			continue
		}
		if !f.Mode().IsRegular() {
			continue // no links, no devices
		}
		in, err := f.Open()
		if err != nil {
			return err
		}
		err = writeOut(p, in, f.Mode().Perm(), &left)
		in.Close()
		if err != nil {
			return err
		}
	}
	return nil
}

func untarInto(archive, dir string) error {
	f, err := os.Open(archive)
	if err != nil {
		return err
	}
	defer f.Close()
	gz, err := gzip.NewReader(f)
	if err != nil {
		return err
	}
	defer gz.Close()
	left := int64(aiUnpackMost)
	for t := tar.NewReader(gz); ; {
		hd, err := t.Next()
		if err == io.EOF {
			return nil
		}
		if err != nil {
			return err
		}
		p, err := inside(dir, hd.Name)
		if err != nil {
			return err
		}
		switch hd.Typeflag {
		case tar.TypeDir:
			if err := os.MkdirAll(p, 0o700); err != nil {
				return err
			}
		case tar.TypeReg:
			if err := writeOut(p, t, os.FileMode(hd.Mode).Perm(), &left); err != nil {
				return err
			}
		case tar.TypeSymlink: // libllama.so → libllama.so.1: only beside itself
			if filepath.Base(hd.Linkname) != hd.Linkname {
				continue
			}
			_ = os.Remove(p)
			if err := os.Symlink(hd.Linkname, p); err != nil {
				return err
			}
		}
	}
}
