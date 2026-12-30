package bookread

import (
	"archive/zip"
	"encoding/binary"
	"errors"
	"html"
	"io"
	"os"
	"path/filepath"
	"regexp"
	"strings"
	"unicode/utf8"

	"golang.org/x/text/encoding/charmap"
)

var tightComma = regexp.MustCompile(`([,;])([^\s\d])`)

// NamesApart: "Ann Lee,Ben Cole" as many programs write several authors, with room between.
func NamesApart(s string) string { return tightComma.ReplaceAllString(s, "$1 $2") }

func ReadBookMeta(p string) (title, author, series string, no float64) {
	switch strings.ToLower(filepath.Ext(p)) {
	case ".epub":
		z, err := zip.OpenReader(p)
		if err != nil {
			return
		}
		defer z.Close()
		opf, _, err := readOPF(newZipBox(&z.Reader))
		if err != nil {
			return
		}
		title, author = opf.names()
		series, no = opf.series()
	case ".mobi", ".azw", ".azw3", ".prc":
		f, err := os.Open(p)
		if err != nil {
			return
		}
		defer f.Close()
		if t, a, err := mobiMeta(f); err == nil {
			title, author = t, a
		}
	case ".docx", ".fb2", ".rtf", ".html", ".htm", ".xhtml":
		title, author, series, no = textMeta(p, ByExt[FileExt(p)])
	case ".fbz", ".zip":
		title, author, series, no = textMeta(p, kindFBZ)
	}
	return
}

// mobiMeta reads a Palm database's first record: the MOBI header, with the
// book's name, and behind it the EXTH records (100 its authors, 503 its
// title as it was put right later).
func mobiMeta(f io.ReaderAt) (title, author string, err error) {
	bad := errors.New("no MOBI header")
	head := make([]byte, 86)
	if _, err = f.ReadAt(head, 0); err != nil {
		return "", "", err
	}
	if n := binary.BigEndian.Uint16(head[76:]); n == 0 {
		return "", "", bad
	}
	at := int64(binary.BigEndian.Uint32(head[78:]))
	rec := make([]byte, 64<<10)
	n, err := f.ReadAt(rec, at)
	if n < 132 || err != nil && err != io.EOF {
		return "", "", bad
	}
	rec = rec[:n]
	if string(rec[16:20]) != "MOBI" {
		return "", "", bad
	}
	u32 := func(i int) int {
		if i < 0 || i+4 > len(rec) {
			return 0
		}
		return int(binary.BigEndian.Uint32(rec[i:]))
	}
	latin := u32(28) == 1252
	text := func(b []byte) string {
		s := string(b)
		if latin || !utf8.Valid(b) {
			if d, err := charmap.Windows1252.NewDecoder().Bytes(b); err == nil {
				s = string(d)
			}
		}
		return strings.Join(strings.Fields(html.UnescapeString(strings.ReplaceAll(s, "\x00", ""))), " ")
	}
	if from, l := u32(84), u32(88); from > 0 && l > 0 && l < 2000 && from+l <= len(rec) {
		title = text(rec[from : from+l])
	}
	x := 16 + u32(20)
	if u32(128)&0x40 != 0 && x+12 <= len(rec) && string(rec[x:x+4]) == "EXTH" {
		var who []string
		i := x + 12
		for k := u32(x + 8); k > 0 && i+8 <= len(rec); k-- {
			kind, l := u32(i), u32(i+4)
			if l < 8 || i+l > len(rec) {
				break
			}
			switch v := text(rec[i+8 : i+l]); {
			case v == "":
			case kind == 100 && len(who) < 4:
				who = append(who, v)
			case kind == 503:
				title = v
			}
			i += l
		}
		author = strings.Join(who, ", ")
	}
	return title, author, nil
}
