package main

// Sending a highlight: to another Kindle with Beam (as a note: the passage,
// then "— Book, Author, location 180", then your note), or to the computer
// through kosbridge, added to the end of Highlights/<Book>.md in the Markdown
// folder (`kosbridge sync <folder>`; the bridge's POST /sync/append):
//
//	# Dune
//
//	by Frank Herbert
//
//	> Fear is the mind-killer.
//
//	— location 180 · 16 December 2026
//
//	Your note on it.
//
//   POST /api/highlights/send {id}   {ok, path, made}  (to the computer)
//   POST /api/beam {kind: "highlight", id, …}          (to a Kindle: beam.go)

import (
	"errors"
	"net/http"
	"strings"
	"time"
	"unicode"
)

// Find is the highlight (or note) with this id, or nil.
func (h *Highlights) Find(id string) *Clip {
	h.mu.Lock()
	defer h.mu.Unlock()
	for _, c := range h.load() {
		if c.ID == id {
			c := c
			return &c
		}
	}
	return nil
}

// clipNoteText is a highlight as Copy to Notes writes it (highlights.js).
func clipNoteText(c Clip) string {
	text := c.Text
	if c.Kind != "note" {
		text = quoted(c.Text)
	}
	by := c.Book
	if c.Author != "" {
		by += ", " + c.Author
	}
	if c.Loc != "" {
		by += ", " + strings.ToLower(c.Loc)
	}
	text += "\n\n— " + by
	if c.Note != "" {
		text += "\n\n" + c.Note
	}
	return text
}

// clipMarkdown is a highlight as a block of Markdown, and the head a new
// file for its book starts with.
func clipMarkdown(c Clip, now time.Time) (block, head string) {
	var b strings.Builder
	if c.Kind == "note" {
		b.WriteString(strings.TrimSpace(c.Text))
	} else {
		for i, line := range strings.Split(strings.TrimSpace(c.Text), "\n") {
			if i > 0 {
				b.WriteString("\n")
			}
			b.WriteString(strings.TrimRight("> "+strings.TrimSpace(line), " "))
		}
	}
	when := []string{}
	if c.Loc != "" {
		when = append(when, strings.ToLower(c.Loc))
	}
	added := now
	if c.Added > 0 {
		added = time.UnixMilli(c.Added).In(now.Location())
	}
	when = append(when, added.Format("2 January 2006"))
	b.WriteString("\n\n— " + strings.Join(when, " · "))
	if n := strings.TrimSpace(c.Note); n != "" && c.Kind != "note" {
		b.WriteString("\n\n" + n)
	}
	head = "# " + c.Book
	if c.Author != "" {
		head += "\n\nby " + c.Author
	}
	return b.String(), head
}

// highlightFile is where a book's highlights go in the Markdown folder.
func highlightFile(book string) string {
	// a name the bridge takes and Windows allows: no folders, no leading or
	// trailing dot, characters it refuses as "-", at most 80 letters
	name := strings.Map(func(r rune) rune {
		switch {
		case unicode.IsSpace(r):
			return ' '
		case r < 32 || r == 127:
			return -1
		case strings.ContainsRune(`\/:*?"<>|`, r):
			return '-'
		}
		return r
	}, book)
	name = strings.Join(strings.Fields(name), " ")
	if r := []rune(name); len(r) > 80 {
		name = string(r[:80])
	}
	name = strings.Trim(name, ". ")
	if name == "" {
		name = "Highlights"
	}
	return "Highlights/" + name + ".md"
}

// SendHighlight adds a highlight to its book's file in the Markdown folder.
func (k *Kernel) SendHighlight(id string) (path string, made bool, err error) {
	c := k.Highlights.Find(id)
	if c == nil {
		return "", false, errors.New("That highlight isn’t there any more.")
	}
	block, head := clipMarkdown(*c, k.now())
	path = highlightFile(c.Book)
	var out struct{ Made bool }
	if err := k.MdSync.bridge("POST", "/sync/append", map[string]string{"path": path, "text": block, "head": head}, &out); err != nil {
		if strings.HasPrefix(err.Error(), "no folder to sync") {
			return "", false, errors.New("Choose a folder on the computer first: kosbridge sync <folder>")
		}
		return "", false, err
	}
	return path, out.Made, nil
}

func (k *Kernel) highlightSendRoutes(mux *routeMux) {
	mux.HandleFunc("/api/highlights/send", func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodPost {
			writeErr(w, 405, errors.New("POST only"))
			return
		}
		var in struct{ ID string }
		if err := readJSON(r, &in); err != nil || in.ID == "" {
			writeErr(w, 400, errors.New("which highlight?"))
			return
		}
		path, made, err := k.SendHighlight(in.ID)
		if err != nil {
			writeErr(w, 502, err)
			return
		}
		writeJSON(w, map[string]any{"ok": true, "path": path, "made": made})
	})
}

// quoted is a text between quotation marks. What it quotes itself gets the
// single ones: a highlight that begins with somebody speaking stood as
// ““Close the shutters,” said Marta.” (ui/js/kos.js: util.quote)
func quoted(s string) string {
	var b strings.Builder
	b.WriteRune('“')
	r := []rune(s)
	for i, c := range r {
		switch c {
		case '“', '«':
			b.WriteRune('‘')
		case '”', '»':
			b.WriteRune('’')
		case '"':
			if i == 0 || r[i-1] == ' ' || r[i-1] == '\n' || r[i-1] == '(' || r[i-1] == '[' || r[i-1] == '—' {
				b.WriteRune('‘')
			} else {
				b.WriteRune('’')
			}
		case ' ':
			// (French marks stand a space away from their words)
			if (i > 0 && r[i-1] == '«') || (i+1 < len(r) && r[i+1] == '»') {
				continue
			}
			b.WriteRune(c)
		default:
			b.WriteRune(c)
		}
	}
	b.WriteRune('”')
	return b.String()
}
