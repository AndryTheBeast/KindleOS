package main

// The Kindle's tools, for the computer's own model: the same nine that Claude
// has (ui/js/apps/claudetools.js runs them; a change is shown and agreed to
// on the Kindle first, a read is answered at once).
//
// A small model calls tools badly, so it is asked little: whether the last
// message needs one, and with what, as JSON of a strict shape (checked, asked
// again once). It is only asked at all when the message speaks of tasks, the
// calendar or notes: plain chat costs no second question. The page then runs
// the tool and asks again, with what the tool gave.

import (
	"context"
	"encoding/json"
	"fmt"
	"regexp"
	"strings"
)

type aiTool struct {
	Name   string
	Use    string      // when to take it, for the model
	Args   [][3]string // name, kind, what it is
	Req    []string
	Change bool
	From   string // whose it is, as the person knows it
	Doing  string // on the page while it runs
}

var aiTools = []aiTool{
	{Name: "list_tasks", Use: "see the person's to-do items", From: "To-Do", Doing: "Reading your tasks"},
	{Name: "add_task", Use: "add a to-do item", Args: [][3]string{{"text", "string", "the task, short, as the person would write it"}, {"due", "string", "its day as YYYY-MM-DD, only if the person named one"}},
		Req: []string{"text"}, Change: true, From: "To-Do", Doing: "Asking you to add a task"},
	{Name: "complete_task", Use: "tick off a to-do item that is done", Args: [][3]string{{"text", "string", "words of the task"}},
		Req: []string{"text"}, Change: true, From: "To-Do", Doing: "Asking you to tick off a task"},
	{Name: "list_events", Use: "see what is in the calendar", Args: [][3]string{{"from", "string", "the first day as YYYY-MM-DD"}, {"days", "integer", "how many days, 1 to 60"}},
		From: "Calendar", Doing: "Reading your calendar"},
	{Name: "add_event", Use: "add an event to the calendar", Args: [][3]string{{"title", "string", "what it is"}, {"date", "string", "its day as YYYY-MM-DD"}, {"time", "string", "its start as HH:MM, 24 hours; left out for a whole day"}},
		Req: []string{"title", "date"}, Change: true, From: "Calendar", Doing: "Asking you to add an event"},
	{Name: "list_notes", Use: "find notes", Args: [][3]string{{"query", "string", "words to look for, if any"}}, From: "Notes", Doing: "Looking through your notes"},
	{Name: "read_note", Use: "read one note", Args: [][3]string{{"title", "string", "the note's title"}}, Req: []string{"title"}, From: "Notes", Doing: "Reading a note"},
	{Name: "add_note", Use: "write a new note", Args: [][3]string{{"title", "string", "its title"}, {"body", "string", "its text"}},
		Req: []string{"title", "body"}, Change: true, From: "Notes", Doing: "Asking you to add a note"},
	{Name: "append_to_note", Use: "add a line to a note that exists", Args: [][3]string{{"title", "string", "the note's title"}, {"text", "string", "what to add"}},
		Req: []string{"title", "text"}, Change: true, From: "Notes", Doing: "Asking you to add to a note"},
}

func aiToolNamed(name string) *aiTool {
	for i := range aiTools {
		if aiTools[i].Name == name {
			return &aiTools[i]
		}
	}
	return nil
}

// aiToolCall is what the page is asked to run.
type aiToolCall struct {
	Name   string         `json:"name"`
	Args   map[string]any `json:"args"`
	Change bool           `json:"change"`
	From   string         `json:"from"`
	Doing  string         `json:"doing"`
}

// aiToolDone is what it gave.
type aiToolDone struct {
	Name string `json:"name"`
	OK   bool   `json:"ok"`
	Text string `json:"text"`
}

// note is put under the person's message for the answer: what the Kindle
// found, and that the answer must say where it is from and add nothing.
func (t *aiToolDone) note() string {
	tool, text := aiToolNamed(t.Name), strings.TrimSpace(cut(t.Text, 6000))
	if tool == nil {
		return ""
	}
	if !t.OK {
		return "\n\n[The reader tried this in the person's " + tool.From + " and it did not happen:\n" + text + "\n]\nTell the person so in one or two sentences. Do not try again."
	}
	if tool.Change {
		return "\n\n[The reader did this in the person's " + tool.From + ", after they agreed to it:\n" + text + "\n]\nTell the person in one sentence that it is done."
	}
	return "\n\n[The reader looked in the person's " + tool.From + " and found:\n" + text + "\n]\nAnswer the person's message from this alone, briefly, and say that it is from their " + tool.From + ". If what they asked for isn't in it, say so. Add nothing that isn't in it."
}

// toolHint: the message speaks of tasks, the calendar or notes (English and
// Portuguese). Without such a word no tool is thought of.
var toolWords = regexp.MustCompile(`(?i)\b(to-?dos?|tasks?|remind(er|ers)?|remember to|shopping list|calendar|events?|appointments?|meetings?|schedule[ds]?|agenda|notes?|jot|write (it|this|that) down|tarefas?|afazeres|lembr\w+|calend[áa]rio|eventos?|compromissos?|reuni(ão|ões)|marca\w*|notas?|apontamentos?|aponta\w*|lista de compras)\b`)

func toolHint(text string) bool { return toolWords.MatchString(text) }

// toolShape: either no tool, or one of them with what it needs.
func toolShape() json.RawMessage {
	alts := []any{map[string]any{"type": "object", "properties": map[string]any{"tool": map[string]any{"const": "none"}}, "required": []string{"tool"}, "additionalProperties": false}}
	for _, t := range aiTools {
		props := map[string]any{"tool": map[string]any{"const": t.Name}}
		for _, a := range t.Args {
			props[a[0]] = map[string]any{"type": a[1]}
		}
		alts = append(alts, map[string]any{"type": "object", "properties": props, "required": append([]string{"tool"}, t.Req...), "additionalProperties": false})
	}
	b, _ := json.Marshal(map[string]any{"anyOf": alts})
	return b
}

func (d *aiDoor) toolSystem() string {
	now := d.k.now()
	var b strings.Builder
	b.WriteString("You decide whether the person's last message asks for something in their own To-Do, Calendar or Notes on their E-Ink reader. " +
		"Answer with JSON alone. If it asks for none of that, or you are not sure, the tool is \"none\". Take a tool only for what the person asks for now.\n")
	fmt.Fprintf(&b, "Today is %s, %s. ", now.Format("Monday"), now.Format("2006-01-02"))
	for i := 1; i <= 7; i++ {
		day := now.AddDate(0, 0, i)
		if i == 1 {
			fmt.Fprintf(&b, "Tomorrow is %s, %s. Then: ", day.Format("Monday"), day.Format("2006-01-02"))
		} else {
			fmt.Fprintf(&b, "%s %s%s", day.Format("Monday"), day.Format("2006-01-02"), map[bool]string{true: ".", false: ", "}[i == 7])
		}
	}
	b.WriteString("\nThe tools:\n")
	for _, t := range aiTools {
		b.WriteString("- " + t.Name + ": " + t.Use)
		for i, a := range t.Args {
			b.WriteString(map[bool]string{true: ". ", false: "; "}[i == 0] + a[0] + ": " + a[2])
		}
		b.WriteString("\n")
	}
	return b.String()
}

// route asks the computer's model whether the last message needs a tool, and
// with what. nil: none, or it couldn't say (the chat then answers as it is).
func (d *aiDoor) route(ctx context.Context, msgs []ChatMessage, j *Job) *aiToolCall {
	j.stage("deciding", 0)
	if len(msgs) > 3 { // what it is about, not the whole talk
		msgs = msgs[len(msgs)-3:]
	}
	for len(msgs) > 1 && msgs[0].Role == "assistant" {
		msgs = msgs[1:]
	}
	text, err := d.shaped(ctx, aiComputer, d.toolSystem(), msgs, toolShape(), 160, false, j)
	if err != nil {
		return nil
	}
	var got map[string]any
	if json.Unmarshal([]byte(text), &got) != nil {
		return nil
	}
	name, _ := got["tool"].(string)
	t := aiToolNamed(name)
	if t == nil {
		return nil
	}
	delete(got, "tool")
	for k, v := range got { // an empty word is no word
		if s, ok := v.(string); ok && strings.TrimSpace(s) == "" {
			delete(got, k)
		}
	}
	return &aiToolCall{Name: t.Name, Args: got, Change: t.Change, From: t.From, Doing: t.Doing}
}
