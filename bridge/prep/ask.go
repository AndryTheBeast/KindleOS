package prep

import (
	"context"
	"encoding/json"
	"fmt"
	"strings"
)

// Ask puts one question to the local AI. The answer is JSON of the schema's shape.
type Ask func(ctx context.Context, system, text string, schema json.RawMessage, max int) (string, error)

const (
	askLines   = 10 // lines in one question: a small model loses count in more
	askMost    = 8  // questions about one book
	askSystem  = "You check a book that a program converted badly. You are shown numbered lines from it. You answer only with the numbers asked for, as JSON. When you are not sure of a line, leave its number out."
	askNames   = "You read the first lines of a book and say its title and its author, copied exactly as they stand there, as JSON. What is not there is an empty text."
	askNamesAt = 24
)

var numbersSchema = json.RawMessage(`{"type":"object","properties":{"numbers":{"type":"array","items":{"type":"integer"}}},"required":["numbers"]}`)
var namesSchema = json.RawMessage(`{"type":"object","properties":{"title":{"type":"string"},"author":{"type":"string"}},"required":["title","author"]}`)

// pick asks which of the lines are what the question says. Only numbers that were asked about
// count; an answer that names them all of a long list is no answer.
func (d *doc) pick(ctx context.Context, ask Ask, question string, lines []string, asked *int) map[int]bool {
	out := map[int]bool{}
	if ask == nil {
		return out
	}
	for from := 0; from < len(lines) && *asked < askMost && ctx.Err() == nil; from += askLines {
		part := lines[from:min(from+askLines, len(lines))]
		var b strings.Builder
		b.WriteString(question + "\n")
		for i, l := range part {
			fmt.Fprintf(&b, "\n%d. %s", i+1, l)
		}
		*asked++
		raw, err := ask(ctx, askSystem, b.String(), numbersSchema, 120)
		if err != nil {
			return out // (it is switched off, or busy with the Kindle: the careful choice)
		}
		var a struct{ Numbers []int }
		if json.Unmarshal([]byte(raw), &a) != nil {
			continue
		}
		for _, n := range a.Numbers {
			if n >= 1 && n <= len(part) {
				out[from+n-1] = true
			}
		}
	}
	return out
}

func (d *doc) around(i int) string {
	before, after := "", ""
	if b := d.beforeText(i); b != nil {
		before = shortEnd(b.text, 60)
	}
	if b := d.after(i); b != nil {
		after = short(b.text, 60)
	}
	return fmt.Sprintf("“%s” (before it: %s / after it: %s)", d.blocks[i].text, before, after)
}

// names asks for the title and the author, when the book doesn't say them. What it answers must
// stand in the lines it was shown.
func (d *doc) names(ctx context.Context, ask Ask, asked *int) (title, author string) {
	if ask == nil || *asked >= askMost {
		return
	}
	var l []string
	for _, b := range d.blocks {
		if !b.gone && b.text != "" {
			l = append(l, short(b.text, 100))
		}
		if len(l) >= askNamesAt {
			break
		}
	}
	shown := "File name: " + d.name + "\n" + strings.Join(l, "\n")
	*asked++
	raw, err := ask(ctx, askNames, shown, namesSchema, 120)
	if err != nil {
		return
	}
	var a struct{ Title, Author string }
	if json.Unmarshal([]byte(raw), &a) != nil {
		return
	}
	there := func(s string) string {
		s = plain(s)
		if s == "" || len(s) > 160 || !strings.Contains(strings.ToLower(plain(strings.ReplaceAll(shown, "_", " "))), strings.ToLower(s)) {
			return ""
		}
		return s
	}
	return there(a.Title), there(a.Author)
}
