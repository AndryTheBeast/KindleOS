package main

import (
	"net/url"
	"strings"
	"testing"
)

// The reader's address of a book: valid whatever the file is called, and the
// same path again when it is read.
func TestReaderURI(t *testing.T) {
	for _, p := range []string{
		"/mnt/us/documents/plain.kfx",
		"/mnt/us/documents/Downloads/Items01/Harbour Stories_0A1B2C.kfx",
		"/mnt/us/documents/Ação & Reação (1ª ed.) [50%].azw3",
		"/mnt/us/documents/What? #1; a+b=c, 'x' \"y\" {z}|\\^`.mobi",
		"/mnt/us/documents/Ελληνικά 日本語.epub",
	} {
		u := readerURI(p)
		rest := strings.TrimPrefix(u, "app://com.lab126.booklet.reader")
		if rest == u || strings.Trim(rest, "/-_.~%0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz") != "" {
			t.Errorf("%q isn't a valid address: %q", p, u)
		}
		if back, err := url.PathUnescape(rest); err != nil || back != p {
			t.Errorf("%q comes back as %q (%v)", p, back, err)
		}
	}
	if got := readerURI("/mnt/us/documents/a b.kfx"); got != "app://com.lab126.booklet.reader/mnt/us/documents/a%20b.kfx" {
		t.Error(got)
	}
}
