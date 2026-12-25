package main

// What a server somewhere else answers, before anything is taken from it or
// kept. The outside gives more than the right answer: a hotel's sign-in page
// in place of it, half of it when Wi-Fi goes, nothing, rubbish, or the JSON of
// another program. All of that is an error in plain words here, and nothing of
// it is kept (docs/BREAK-IT.md, 44 to 46).

import (
	"bytes"
	"encoding/json"
	"errors"
	"io"
	"net"
	"net/http"
)

var (
	errCutOff   = errors.New("The connection was lost before all of it had come. Try again.")
	errSignIn   = errors.New("This Wi‑Fi asks you to sign in first: open any page in the Browser.")
	errOdd      = errors.New("That server’s answer makes no sense just now. Try again later.")
	errTooSlow  = errors.New("That server takes too long to answer. Try again later.")
	errNotThere = errors.New("Couldn’t reach that server. Is the Kindle online?")
	errTooBig   = errors.New("That server’s answer is far too big.")
)

// netWords says what went wrong on the way as a person would, without the
// address and the system's own words.
func netWords(err error) error {
	var ne net.Error
	switch {
	case err == nil:
		return nil
	case errors.As(err, &ne) && ne.Timeout():
		return errTooSlow
	case errors.Is(err, io.ErrUnexpectedEOF), errors.Is(err, io.EOF):
		return errCutOff
	}
	return errNotThere
}

// readAnswer reads an answer to its end: half of one, or more than max bytes,
// is an error.
func readAnswer(resp *http.Response, max int64) ([]byte, error) {
	b, err := io.ReadAll(io.LimitReader(resp.Body, max+1))
	if err != nil {
		var ne net.Error
		if errors.As(err, &ne) && ne.Timeout() {
			return nil, errTooSlow
		}
		return nil, errCutOff
	}
	if int64(len(b)) > max {
		return nil, errTooBig
	}
	return b, nil
}

// isPage: is it a web page? Where something else was asked for, it is the
// Wi-Fi's own sign-in page.
func isPage(b []byte) bool {
	b = bytes.ToLower(bytes.TrimLeft(b[:min(len(b), 512)], "\ufeff \t\r\n"))
	return bytes.HasPrefix(b, []byte("<!doctype html")) || bytes.HasPrefix(b, []byte("<html"))
}

// jsonAnswer reads an answer into v.
func jsonAnswer(resp *http.Response, max int64, v any) error {
	b, err := readAnswer(resp, max)
	if err != nil {
		return err
	}
	if isPage(b) {
		return errSignIn
	}
	if json.Unmarshal(b, v) != nil {
		return errOdd
	}
	return nil
}
