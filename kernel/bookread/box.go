package bookread

// Whatever a book's format, the reader sees one thing: a box of named pieces
// (text files as HTML, pictures), each read only when it is asked for. An EPUB
// is a zip and has them as they are; the others say what their pieces are when
// they are opened and make each one on the way out (mobi.go, text.go,
// pages.go). The 474 MB of the Kindle never hold a whole book.
//
// What a file is, is told by its first bytes, not by its name: an .azw can be
// a MOBI, a KFX or a PDF. A lock (DRM) is seen here too, before the book is
// tapped; nothing here opens one.

import (
	"archive/zip"
	"bytes"
	"encoding/binary"
	"errors"
	"fmt"
	"io"
	"os"
	"path"
	"path/filepath"
	"strings"

	"github.com/AndryTheBeast/KindleOS/kernel/pdf"
)

type Box interface {
	List() []string         // every name in it
	Size(name string) int64 // -1: there is no such piece
	Open(name string) (io.ReadCloser, error)
}

// File is the book's file. It is open only while a request needs it, so a
// book can be moved or deleted while it is read.
type File struct {
	Path string
	Size int64
	R    *os.File
}

func (b *File) ReadAt(p []byte, off int64) (int, error) {
	if b.R == nil {
		return 0, os.ErrClosed
	}
	return b.R.ReadAt(p, off)
}

// at reads n bytes, or as many as there are.
func (b *File) at(off int64, n int) []byte {
	if off < 0 || off >= b.Size || n <= 0 {
		return nil
	}
	p := make([]byte, min(int64(n), b.Size-off))
	m, _ := b.ReadAt(p, off)
	return p[:m]
}

func ReadEntry(z Box, name string, max int64) ([]byte, error) {
	if z.Size(name) < 0 {
		return nil, fmt.Errorf("%s isn't in the book", path.Base(name))
	}
	r, err := z.Open(name)
	if err != nil {
		return nil, err
	}
	defer r.Close()
	b, err := io.ReadAll(io.LimitReader(r, max+1)) // what it really is, not what it says
	if err != nil {
		return nil, err
	}
	if int64(len(b)) > max {
		return nil, fmt.Errorf("%s is too large", path.Base(name))
	}
	return b, nil
}

// ---------------------------------------------------------------- a zip

type zipBox struct {
	names []string
	byN   map[string]*zip.File
}

func newZipBox(z *zip.Reader) *zipBox {
	b := &zipBox{byN: make(map[string]*zip.File, len(z.File))}
	for _, f := range z.File {
		if _, twice := b.byN[f.Name]; !twice {
			b.byN[f.Name] = f
			b.names = append(b.names, f.Name)
		}
	}
	return b
}

func (b *zipBox) List() []string { return b.names }
func (b *zipBox) Size(name string) int64 {
	f := b.byN[name]
	if f == nil {
		return -1
	}
	return int64(min(f.UncompressedSize64, 1<<40))
}
func (b *zipBox) Open(name string) (io.ReadCloser, error) {
	f := b.byN[name]
	if f == nil {
		return nil, os.ErrNotExist
	}
	return f.Open()
}

// ---------------------------------------------------------------- what it is

const (
	kindEPUB  = "epub"
	KindMOBI  = "mobi"
	kindKFX   = "kfx"
	kindTopaz = "topaz"
	kindPDF   = "pdf"
	kindCBZ   = "cbz"
	kindCBR   = "cbr"
	kindFB2   = "fb2"
	kindFBZ   = "fbz"
	kindHTML  = "html"
	KindTXT   = "txt"
	kindMD    = "md"
	kindRTF   = "rtf"
	kindDOCX  = "docx"
	kindDJVU  = "djvu"
)

// what a name promises, for the files whose first bytes don't say
var ByExt = map[string]string{
	".epub": kindEPUB, ".mobi": KindMOBI, ".azw": KindMOBI, ".azw3": KindMOBI, ".prc": KindMOBI, ".kfx": kindKFX, ".pdf": kindPDF,
	".cbz": kindCBZ, ".cbr": kindCBR, ".fb2": kindFB2, ".fbz": kindFBZ, ".fb2.zip": kindFBZ,
	".html": kindHTML, ".htm": kindHTML, ".xhtml": kindHTML, ".txt": KindTXT, ".md": kindMD, ".markdown": kindMD, ".rtf": kindRTF, ".docx": kindDOCX, ".djvu": kindDJVU, ".djv": kindDJVU,
}

// Opens: the kinds KindleOS's own reader opens (when there is no lock).
var Opens = map[string]bool{kindEPUB: true, KindMOBI: true, kindPDF: true, kindCBZ: true,
	kindMD: true, kindHTML: true, kindRTF: true, kindDOCX: true, kindFB2: true, kindFBZ: true}

// FileExt is a book's extension, small; ".fb2.zip" is one.
func FileExt(p string) string {
	p = strings.ToLower(filepath.Base(p))
	if strings.HasSuffix(p, ".fb2.zip") {
		return ".fb2.zip"
	}
	return filepath.Ext(p)
}

var ErrNew = errors.New("KindleOS can't read this kind of book yet")

// bookLook is what a file is and whether it is locked.
func bookLook(f io.ReaderAt, size int64, ext string) (kind string, locked bool) {
	head := make([]byte, 128)
	n, _ := f.ReadAt(head, 0)
	head = head[:n]
	has := func(s string) bool { return bytes.HasPrefix(head, []byte(s)) }
	guess := ByExt[ext]
	switch {
	case has("\xeaDRMION\xee"):
		return kindKFX, true
	case has("CONT"):
		return kindKFX, false
	case has("TPZ0"):
		return kindTopaz, true
	case has("%PDF-"), guess == kindPDF:
		return kindPDF, false // (its password: pdf.go)
	case has("Rar!\x1a\x07"):
		return kindCBR, false
	case has("AT&TFORM"):
		return kindDJVU, false
	case has("{\\rtf"):
		return kindRTF, false
	case has("PK\x03\x04"), has("PK\x05\x06"):
		switch guess {
		case kindEPUB, kindDOCX, kindFBZ:
			return guess, false
		case kindCBR, kindCBZ:
			return kindCBZ, false
		case kindKFX:
			return kindKFX, false
		}
		return guess, false
	case n >= 78 && (string(head[60:68]) == "BOOKMOBI" || string(head[60:68]) == "TEXtREAd"):
		return KindMOBI, mobiLocked(f, head)
	}
	return guess, false
}

// mobiLocked: the text's own header says it is encrypted.
func mobiLocked(f io.ReaderAt, head []byte) bool {
	if len(head) < 82 {
		return false
	}
	rec := make([]byte, 14)
	if n, _ := f.ReadAt(rec, int64(binary.BigEndian.Uint32(head[78:]))); n < 14 {
		return false
	}
	return binary.BigEndian.Uint16(rec[12:]) != 0
}

// LookAt is bookLook for a path. An EPUB and a PDF say deeper inside
// whether they are locked.
func LookAt(p string) (kind string, locked bool) {
	st, err := os.Stat(p)
	if err != nil || !st.Mode().IsRegular() {
		return "", false
	}
	f, err := os.Open(p)
	if err != nil {
		return "", false
	}
	defer f.Close()
	kind, locked = bookLook(f, st.Size(), FileExt(p))
	if kind == kindEPUB && !locked {
		if z, err := zip.NewReader(f, st.Size()); err == nil {
			if b, err := ReadEntry(newZipBox(z), "META-INF/encryption.xml", 1<<20); err == nil {
				locked = bookLocked(b)
			}
		}
	}
	if kind == kindPDF { // only one that speaks of a key is looked into
		b := make([]byte, 4096)
		n, _ := f.ReadAt(b, 0)
		say := bytes.Contains(b[:n], []byte("/Encrypt"))
		if !say {
			n, _ = f.ReadAt(b, max(0, st.Size()-4096))
			say = bytes.Contains(b[:n], []byte("/Encrypt"))
		}
		if say {
			_, err := pdf.Open(f, st.Size(), nil)
			locked = errors.Is(err, pdf.ErrPassword)
		}
	}
	return kind, locked
}

// Open opens a book of any kind.
func Open(f *File, as string) (*Book, Box, error) {
	kind, locked := bookLook(f, f.Size, FileExt(f.Path))
	if locked {
		return nil, nil, ErrLocked
	}
	var b *Book
	var z Box
	var err error
	switch kind {
	case kindEPUB:
		zr, e := zip.NewReader(f, f.Size)
		if e != nil || len(zr.File) > bookEntries {
			return nil, nil, ErrBad
		}
		z = newZipBox(zr)
		b, err = openBook(z)
	case KindMOBI:
		b, z, err = openMobi(f)
	case kindPDF:
		if as == "text" {
			b, z, err = openPDFText(f)
		} else {
			b, z, err = openPDF(f)
		}
	case kindCBZ:
		zr, e := zip.NewReader(f, f.Size)
		if e != nil || len(zr.File) > bookEntries {
			return nil, nil, ErrBad
		}
		b, z, err = openComic(newZipBox(zr))
	case KindTXT, kindMD, kindHTML, kindRTF, kindDOCX, kindFB2, kindFBZ:
		b, z, err = openTextKind(f, kind)
	case "":
		return nil, nil, ErrBad
	default:
		return nil, nil, ErrNew
	}
	if err != nil {
		return nil, nil, err
	}
	b.Kind = kind
	return b, z, nil
}

func newBook() *Book {
	return &Book{Parts: []int{}, TOC: []TOC{}, first: map[string]int{}, ids: map[string]map[string]int{}, css: &bookStyles{}}
}

// lay lists the parts of the book's text files, in reading order; a long file
// is cut in pieces.
func (bk *Book) lay(z Box, names []string) error {
	for _, name := range names {
		size := z.Size(name)
		if name == "" || size < 0 {
			continue
		}
		if _, twice := bk.first[name]; twice {
			continue
		}
		i := len(bk.names)
		bk.names = append(bk.names, name)
		bk.first[name] = len(bk.Cuts)
		if size <= bookSplit {
			bk.Cuts = append(bk.Cuts, bookPart{i, 0})
			bk.Parts = append(bk.Parts, max(1, int(size)))
			continue
		}
		pieces, ids, err := bk.Clean(z, i)
		if err != nil {
			return err
		}
		bk.ids[name] = ids
		for j, p := range pieces {
			bk.Cuts = append(bk.Cuts, bookPart{i, j})
			bk.Parts = append(bk.Parts, max(1, len(p)))
		}
	}
	if len(bk.Cuts) == 0 {
		return ErrBad
	}
	return nil
}

// SafeJoin joins rel onto base and refuses anything that escapes base.
func SafeJoin(base, rel string) (string, error) {
	p := filepath.Join(base, filepath.FromSlash("/"+rel))
	b := filepath.Clean(base)
	if p != b && !strings.HasPrefix(p, b+string(filepath.Separator)) {
		return "", errors.New("path escapes its folder")
	}
	return p, nil
}
