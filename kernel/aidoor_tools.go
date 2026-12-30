package main

// The Kindle's tools, for the computer's own model: the same nine that Claude
// has (ui/js/apps/claudetools.js runs them; a change is shown and agreed to
// on the Kindle first, a read is answered at once).
//
// A small model calls tools badly, so it is asked as little as can be. Which
// tool a message asks for, and the day and the hour, the Kindle works out
// itself wherever it is sure (route, below: its own understanding of a
// request, kernel/tiny); the model then gives only the words, an event's
// title or a task's text, as JSON of a strict shape (checked, asked again
// once). Only where the Kindle is not sure does the model choose among the
// tools, and only when the message speaks of tasks, the calendar or notes:
// plain chat costs no second question. The page then runs the tool and asks
// again, with what the tool gave.

import (
	"context"
	"encoding/json"
	"fmt"
	"log"
	"regexp"
	"strings"
	"unicode"

	"github.com/AndryTheBeast/KindleOS/kernel/tiny"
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

// aiToolChange is the Kindle's own: neither the computer's model nor Claude is
// offered it. It changes the event that the chat added last (aidoor_fix.go).
var aiToolChange = aiTool{Name: "change_event", Change: true, From: "Calendar", Doing: "Asking you to change the event"}

// aiToolDraw too: "Draw me a fox" is told by its words (drawask.go), and no model is asked.
var aiToolDraw = aiTool{Name: "draw_picture", Change: true, From: "Backgrounds", Doing: "Drawing"}

func aiToolNamed(name string) *aiTool {
	switch name {
	case aiToolChange.Name:
		return &aiToolChange
	case aiToolDraw.Name:
		return &aiToolDraw
	}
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
// found, and that the answer must say where it is from and add nothing. What
// became of a change the page says itself (claudetools.js, said): told in
// brackets that the event was added, and asked to say so in one sentence, a
// small model said "I cannot add events to the calendar" (28 Dec 2026).
func (t *aiToolDone) note() string {
	tool, text := aiToolNamed(t.Name), strings.TrimSpace(cut(t.Text, 6000))
	if tool == nil || tool.Change {
		return ""
	}
	if !t.OK {
		return "\n\n[The reader tried this in the person's " + tool.From + " and it did not happen:\n" + text + "\n]\nTell the person so in one or two sentences. Do not try again."
	}
	return "\n\n[The reader looked in the person's " + tool.From + " and found:\n" + text + "\n]\nAnswer the person's message from this alone, briefly, and say that it is from their " + tool.From + ". If what they asked for isn't in it, say so. Add nothing that isn't in it."
}

// toolHint: the message speaks of tasks, the calendar or notes (English and
// Portuguese). Without such a word no tool is thought of.
var toolWords = regexp.MustCompile(`(?i)\b(to-?dos?|tasks?|remind(er|ers)?|remember to|shopping list|calendar|events?|appointments?|meetings?|schedule[ds]?|agenda|notes?|jot|write (it|this|that) down|tarefas?|afazeres|lembr\w+|calend[áa]rio|eventos?|compromissos?|reuni(ão|ões)|marca\w*|notas?|apontamentos?|aponta\w*|lista de compras)\b`)

func toolHint(text string) bool { return toolWords.MatchString(text) }

// toolShape: either no tool, or one of them with what it needs. only: of
// these alone.
func toolShape(only ...string) json.RawMessage {
	alts := []any{map[string]any{"type": "object", "properties": map[string]any{"tool": map[string]any{"const": "none"}}, "required": []string{"tool"}, "additionalProperties": false}}
	for _, t := range aiTools {
		if len(only) > 0 && !strings.Contains(" "+strings.Join(only, " ")+" ", " "+t.Name+" ") {
			continue
		}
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
	// (a small model follows an example better than a rule)
	day := func(n int) string { return now.AddDate(0, 0, n).Format("2006-01-02") }
	b.WriteString("To add something new take a tool that adds, never one that only reads. Examples:\n" +
		`"Add an event tomorrow at 10: dentist" -> {"tool":"add_event","title":"Dentist","date":"` + day(1) + `","time":"10:00"}` + "\n" +
		`"What do I have tomorrow?" -> {"tool":"list_events","from":"` + day(1) + `","days":1}` + "\n" +
		`"Put milk on my shopping list" -> {"tool":"add_task","text":"Milk"}` + "\n" +
		`"Write a note: the plumber comes at noon" -> {"tool":"add_note","title":"Plumber","body":"The plumber comes at noon."}` + "\n" +
		`"How do calendars work?" -> {"tool":"none"}` + "\n")
	return b.String()
}

// What the Kindle says itself where no tool can be run yet, or none exists.
// (A small model told in brackets what to say said other things: "I cannot
// create calendar events, but I can confirm that the reader can easily add
// this event", and for a delete "you would have to delete the entire app":
// Qwen3.5 2B, 28 Dec 2026. These few sentences are not left to it.)
const (
	toolNeedsDay  = "I can put that into your Calendar. Which day is it, and at what time?"
	toolNeedsWhat = "I can put that into your Calendar. What shall I call it?"
	toolCannot    = "I can add an event, a task or a note for you, read them to you, and tick a task off. Of what is there I can change only the event I added last; the rest is changed, and anything deleted, in the Calendar, To-Do or Notes app itself."
	toolCan       = "Yes. I can add an event, a task or a note for you, read them to you, tick a task off, and change the event I added last. Say it in one go, such as “Add an event for tomorrow at 10: dentist”. I can draw, too: “Draw a fox in a forest”."
)

// toolUndo: the message begins by asking to take something away or to change
// it. No tool does that; the chat says so instead of trying another one.
var toolUndo = regexp.MustCompile(`(?i)^\W*((please|can you|could you|would you|will you|i want to|i would like to|i'd like to|i need to|por favor|podes|pode|consegues|quero|preciso de)[\s,]+)*(delete|remove|cancel|erase|move|reschedule|postpone|rename|change|edit|apaga\w*|elimina\w*|remove\w*|cancela\w*|muda\w*|altera\w*|adia\w*)\b`)

// toolMakes: the message asks for something new. A small model that chooses
// "list_events" for it has taken the tool that needs least.
var toolMakes = regexp.MustCompile(`(?i)\b(create|add|make|schedule|put|book|plan|set up|new|remind me|cria\w*|adiciona\w*|acrescenta\w*|marca\w*|agenda\w*|p[õo]e|novo|nova|lembra-me)\b`)

// makesNew: the message asks for something new. With a question mark only as a
// polite request: "Can you add the dentist for tomorrow at 10?" is one, "Is
// there a new task?" is not.
func makesNew(text string) bool {
	return toolMakes.MatchString(text) && (!strings.Contains(text, "?") || fixAsked.MatchString(text))
}

// toolAble: the message asks whether such a thing can be done, and names none:
// "Can you add events to my calendar?" was answered with the week's events
// (28 Dec 2026).
var toolAble = regexp.MustCompile(`(?i)^\W*(?:(?:hey|hi|so|and|but)[\s,]+)*(?:(?:can|could|do|are|will|would) you\s(?:[a-z' ]*\s)?(?:add|create|make|write|put|set|plan|take|manage|keep|read|see|tick)\b[^.!?]*\b(?:events|appointments|meetings|tasks|to-?dos|reminders|notes)\b|what can you do\b[^.!?]*\b(?:calendar|tasks|to-?do|notes|kindle|me)\b)[^.!?:]*\??\W*$`)

func (d *aiDoor) able(text string) bool {
	if len([]rune(text)) > 80 || strings.ContainsAny(text, "0123456789:“\"") || !toolAble.MatchString(text) {
		return false
	}
	w, ok := d.k.tinyWhen(text, false)
	return !ok || !w.DaySaid
}

// route says whether the last message asks for one of the Kindle's tools, and
// with what; or, without a tool, what the Kindle answers itself (say).
//
// Which tool it is, and the day and the time, are decided by the Kindle's own
// understanding of a request (kernel/tiny: a model of its own and rules, in
// code) wherever that is sure; the computer's model is then asked only for
// the words, an event's title or a task's text. Asked to choose among all nine
// tools at once, a small model took the one that needs least: for "Create an
// event for tomorrow at 10: dentist" Qwen3.5 2B chose list_events, found no
// such event, and said that it would have to exist already (the user, on the
// Kindle, 28 Dec 2026). Only where the Kindle is not sure is the model asked
// to choose, as before.
func (d *aiDoor) route(ctx context.Context, msgs []ChatMessage, last *aiLast, j *Job) (call *aiToolCall, say string) {
	text := strings.TrimSpace(msgs[len(msgs)-1].Text)
	hint := toolHint(text)
	// said of the event this chat has just added
	asked := len(msgs) > 1 && toolAskedFix(msgs[len(msgs)-2].Text)
	if call, say, is := d.fix(text, last, asked); is {
		log.Printf("ai: tools: a correction of the event added last, asks: %v", call == nil)
		return call, say
	}
	if d.able(text) {
		return nil, toolCan
	}
	u, err := d.k.tinyUnderstand(text)
	if toolUndo.MatchString(text) && (hint || err == nil && toolOwn[u.Intent] && u.Sure >= 0.5) {
		log.Printf("ai: tools: asked to change or take away, which none does")
		return nil, toolCannot
	}
	makes := makesNew(text)
	// The Kindle's own reading decides: where it is sure (without a word of tasks, the calendar or
	// notes in the message, very sure); and where the message asks for something new and its first
	// guess is a thing one adds: nothing is written before the person has seen it and said yes.
	// Not where the message asks how something works or what it is: that is talk.
	own := err == nil && !toolAbout.MatchString(text) && (!u.Ask && (hint || u.Sure >= 0.9) || hint && makes && toolAdds[u.Intent])
	// "What time does the Louvre open today?" is no question about the owner's day (it was looked
	// up in the calendar, 30 Dec 2026), "What time does yoga start?" is, where yoga stands there.
	if err == nil && !hint && toolWorld.MatchString(text) {
		if d.inCalendar(text) {
			own, u.Intent = true, "agenda"
		} else if u.Intent == "agenda" && !d.webYours(text) {
			own = false
		}
	}
	defer func() {
		name := "none"
		if call != nil {
			name = call.Name
		}
		// (no word of the message, and none of the tool's: which kind, how sure, which tool)
		log.Printf("ai: tools: the Kindle reads %q (%.2f, decides: %v), tool %s", u.Intent, u.Sure, own, name)
	}()
	// a task that is done: which one, by its words (the page finds it)
	if hint && toolTicks.MatchString(text) && !makes {
		if what := d.words(ctx, text, "text", toolDone, u.What, j); what != "" {
			return d.call("complete_task", map[string]any{"text": what}), ""
		}
	}
	// An answer to the Kindle's own "Which day is it?" or "What shall I call it?": the request
	// before it and this answer are one request, where the two together are an event with its day.
	// (Anything else said then is taken by itself: "never mind", or another question.)
	if !hint && len([]rune(text)) <= 80 && !toolNever.MatchString(text) {
		both := text
		for i, n := len(msgs)-2, 0; i >= 1 && n < 3 && msgs[i].Role == "assistant" && msgs[i-1].Role == "user" && toolAsked(msgs[i].Text); i, n = i-2, n+1 {
			both = strings.TrimRight(strings.TrimSpace(msgs[i-1].Text), " .!?,") + ", " + both
		}
		if both != text {
			if uj, errj := d.k.tinyUnderstand(both); errj == nil && uj.Intent == "event" && d.day(uj, both) != nil {
				text, u, hint, own, makes = both, uj, true, true, true
			}
		}
	}
	if own {
		switch u.Intent {
		case "agenda":
			args := map[string]any{}
			if at := d.day(u, text); at != nil {
				args["from"], args["days"] = at.Date, 1.0
				if toolWeek.MatchString(text) {
					args["days"] = 7.0
				}
			}
			return d.call("list_events", args), ""
		case "tasks":
			return d.call("list_tasks", map[string]any{}), ""
		case "event":
			at := d.day(u, text)
			if at == nil {
				return nil, toolNeedsDay
			}
			title := toolNamed(text)
			if title == "" {
				title = d.words(ctx, text, "title", toolTitle, u.What, j)
			}
			if !toolNames(title) { // ("Create an event tomorrow at 10": "Event" is no title, and neither is "10")
				return nil, toolNeedsWhat
			}
			args := map[string]any{"title": title, "date": at.Date, "time": at.Time}
			d.fill(args, text)
			return d.call("add_event", args), ""
		case "task":
			if what := d.words(ctx, text, "text", toolTask, u.What, j); what != "" {
				args := map[string]any{"text": what}
				if at := d.day(u, text); at != nil {
					args["due"] = at.Date
				}
				return d.call("add_task", args), ""
			}
		case "note":
			// into a note that is there ("add eggs to my shopping note"), or a new one: the model
			// says which of the two, and with what; where it says neither, a new one
			if m := toolIntoNote.FindStringSubmatch(text); m != nil {
				title := strings.TrimSpace(m[1] + m[2])
				if more := d.words(ctx, text, "text", toolNoteMore, "", j); more != "" && title != "" {
					r := []rune(title)
					return d.call("append_to_note", map[string]any{"title": strings.ToUpper(string(r[:1])) + string(r[1:]), "text": more}), ""
				}
			}
			if !makes && !toolWrites.MatchString(text) {
				break
			}
			title, body := d.words(ctx, text, "title", toolNoteTitle, firstWords(u.What, 3), j), d.words(ctx, text, "body", toolNoteBody, u.What, j)
			if title != "" && body != "" {
				return d.call("add_note", map[string]any{"title": title, "body": body}), ""
			}
		}
	}
	if !hint {
		return nil, ""
	}
	// the model chooses
	j.stage("deciding", 0)
	near := msgs
	if len(near) > 3 { // what it is about, not the whole talk
		near = near[len(near)-3:]
	}
	for len(near) > 1 && near[0].Role == "assistant" {
		near = near[1:]
	}
	got := d.chosen(ctx, near, toolShape(), j)
	name, _ := got["tool"].(string)
	// it reads where something new is asked for: asked again, with the tools that add
	if t := aiToolNamed(name); t != nil && !t.Change && makesNew(text) {
		if again := d.chosen(ctx, near, toolShape("add_task", "add_event", "add_note", "append_to_note"), j); again != nil {
			got = again
			name, _ = got["tool"].(string)
		}
	}
	t := aiToolNamed(name)
	if t == nil {
		return nil, ""
	}
	delete(got, "tool")
	// The day and the hour are the Kindle's own reading wherever the message names them, also
	// where the model chose the tool: a small model miscounts the days to "Friday".
	if at := d.day(u, text); at != nil {
		switch t.Name {
		case "add_event":
			got["date"] = at.Date
			if at.Time != "" {
				got["time"] = at.Time
			}
		case "add_task":
			got["due"] = at.Date
		}
	}
	if t.Name == "add_event" {
		if name := toolNamed(text); name != "" {
			got["title"] = name
		}
		d.fill(got, text)
	}
	return d.call(t.Name, got), ""
}

// toolOwn: the kinds of request (kernel/tiny) that are one of these tools;
// toolAdds: those that add something.
var (
	toolOwn  = map[string]bool{"agenda": true, "tasks": true, "event": true, "task": true, "note": true}
	toolAdds = map[string]bool{"event": true, "task": true, "note": true}
	toolWeek = regexp.MustCompile(`(?i)\b(week|semana)\b`)
	// toolAbout: how something is done, or what it is: a question to answer, not a thing to do
	toolWorld = regexp.MustCompile(`(?i)^\W*(?:(?:at |around )?what time|when|(?:a|às) que horas|quando)\s.*\b(?:open|close|shut|start|begin|end|finish|leave|depart|arrive|land|sail|run|rise|set|play|air|kick off|abre|fecha|começa|acaba|termina|parte|chega|sai|joga)\b`)
	toolAbout = regexp.MustCompile(`(?i)^\W*(how (do|does|can|could|should|would|to)\b|why\b|what (is|are) an?\b|what's an?\b|what does\b.*\bmean\b|como (é que|se|funciona|posso)\b|porque\b|o que é uma?\b)`)
	// toolFill: the words of a request for an event that name nothing: what a model calls an
	// event that was given no name is made of these, and of figures
	toolFill = regexp.MustCompile(`(?i)^(an?|the|new|my|on|at|for|in|of|to|event|events|calendar|kindle|reader|untitled|title|none|unknown|today|tomorrow|tonight|morning|afternoon|evening|noon|midnight|next|this|week|day|mon|tue|wed|thu|fri|sat|sun|monday|tuesday|wednesday|thursday|friday|saturday|sunday|january|february|march|april|may|june|july|august|september|october|november|december|am|pm|um|uma|novo|nova|evento|calendário|calendario|hoje|amanhã|amanha|às|as|de|do|da|para|no|na|dia|segunda|terça|terca|quarta|quinta|sexta|sábado|sabado|domingo)$`)
	// toolNever: said to the Kindle's question, it is no answer to it
	toolNever = regexp.MustCompile(`(?i)^\W*(no\b|nope\b|never ?mind|nothing\b|cancel\b|forget it|stop\b|leave it|não\b|nao\b|esquece|nada\b|deixa)`)
	// toolWrites: "note that…", "write down…": a note is asked for, not asked about
	toolWrites = regexp.MustCompile(`(?i)\b(note (that|down|this)|write (it|this|that)? ?down|write a note|take a note|jot|aponta\w*|anota\w*|escreve\w*)\b`)
	// toolIntoNote: into a note that is there, named in the message: "… to my shopping note",
	// "… in the note called Harbour" (its name is the first or the second group)
	toolIntoNote = regexp.MustCompile(`(?i)\b(?:to|into|in)\s+(?:my|the)\s+(?:([\p{L}\d' -]{2,30}?)\s+note\b|note\s+(?:called|named|titled|about|on)\s+["“]?([^"”.,;:!?]{2,40}?)(?:\s+(?:that|this|the following)\b|["”.,;:!?]|$))`)
	// toolTicks: a task is said to be done
	toolTicks = regexp.MustCompile(`(?i)\b(tick(ed)?|check(ed)? off|cross(ed)? off|mark(ed)?\b.{0,40}\b(done|complete|completed|finished)|done with|finished with|completed|j[áa] fiz|conclu[ií]\w*|risca\w*)\b`)
)

// toolNames: the title names something: a word in it is more than a figure, a
// day, or a word about the calendar itself.
func toolNames(title string) bool {
	for _, w := range strings.FieldsFunc(title, func(r rune) bool { return !unicode.IsLetter(r) }) {
		if len([]rune(w)) >= 2 && !toolFill.MatchString(w) {
			return true
		}
	}
	return false
}

// fill puts in what the message says of an event beyond its day and its start:
// both ends of a range, and its place. Never the model's: it isn't asked for them.
func (d *aiDoor) fill(args map[string]any, text string) {
	if from, to, ok := toolSpan(text, func(s string) string {
		w, _ := d.k.tinyWhen(s, false)
		return w.Time
	}); ok {
		args["time"], args["end"] = from, to
	}
	if place := toolPlace(text); place != "" {
		args["location"] = place
	}
}

// toolAskedFix: the answer is the Kindle's own question about a correction.
func toolAskedFix(answer string) bool {
	a := strings.TrimSpace(answer)
	return a == toolSayFix || strings.HasSuffix(a, toolWhatFix)
}

// toolAsked: the answer is one of the Kindle's own two questions about an event.
func toolAsked(answer string) bool {
	a := strings.TrimSpace(answer)
	return a == toolNeedsDay || a == toolNeedsWhat
}

// firstWords: the first n words of a text.
func firstWords(s string, n int) string {
	f := strings.Fields(s)
	if len(f) > n {
		f = f[:n]
	}
	return strings.Join(f, " ")
}

// day: the day (and time) the request names, by the Kindle's own rules. The
// words it marked as "when" first; then the whole message, where a day must be
// named in it (a marker that missed "on Friday" is no reason to ask for the day).
func (d *aiDoor) day(u tinyUnderstood, text string) *tiny.When {
	if u.At != nil && u.At.Date != "" {
		return u.At
	}
	if w, ok := d.k.tinyWhen(text, false); ok && w.DaySaid && w.Date != "" {
		return &w
	}
	return nil
}

func (d *aiDoor) call(name string, args map[string]any) *aiToolCall {
	t := aiToolNamed(name)
	for k, v := range args { // an empty word is no word
		if s, ok := v.(string); ok && strings.TrimSpace(s) == "" {
			delete(args, k)
		}
	}
	return &aiToolCall{Name: t.Name, Args: args, Change: t.Change, From: t.From, Doing: t.Doing}
}

// chosen: the model's choice among the tools of a shape, as JSON. nil: it gave none.
func (d *aiDoor) chosen(ctx context.Context, msgs []ChatMessage, shape json.RawMessage, j *Job) map[string]any {
	text, err := d.shaped(ctx, aiComputer, d.toolSystem(), msgs, shape, 160, false, j)
	if err != nil {
		return nil
	}
	var got map[string]any
	if json.Unmarshal([]byte(text), &got) != nil {
		return nil
	}
	return got
}

const (
	toolTitle = `the title of the calendar event they speak of: what it is, in one to six words, as it would stand in a calendar, with a capital at its beginning. Leave out the day and the time, and words about the calendar itself such as "event", "calendar", "called" and "my Kindle".
"Create an event on my Kindle for tomorrow at 10: dentist" -> {"title":"Dentist"}
"Create an event called Dinner with Ana on Friday at 8pm" -> {"title":"Dinner with Ana"}
"Schedule a meeting with Rui on 3 January at 15:30" -> {"title":"Meeting with Rui"}
"Marca um jantar com a Ana na sexta às 20h" -> {"title":"Jantar com a Ana"}`
	toolTask = `the task they want on their to-do list: what is to be done, in a few words, with a capital at its beginning. Leave out the day and the time, and words such as "remind me to", "add", "to-do" and "list".
"Remind me to call Ana tomorrow at 8" -> {"text":"Call Ana"}
"Put renewing my passport on my list for Monday" -> {"text":"Renew my passport"}
"Add milk to my to-do for tomorrow" -> {"text":"Buy milk"}
"Lembra-me de ligar à Ana amanhã" -> {"text":"Ligar à Ana"}`
	toolDone = `the task they say is done: the few words that name it, as it may stand in their to-do list. Leave out "task", "done", "tick" and the like.
"I am done with the plants, tick that task" -> {"text":"plants"}
"Mark the task call Ana as done" -> {"text":"call Ana"}
"Tick off the milk on my to-do list" -> {"text":"milk"}`
	toolNoteMore = `what they want added to their note: the words to be put there, with a capital at their beginning. Leave out the note's name and the words that only ask for it ("add", "to my … note").
"Add eggs to my shopping note" -> {"text":"Eggs"}
"Put call the bank in my note about money" -> {"text":"Call the bank"}
"Write in the note called Harbour that the lamp was out on Tuesday" -> {"text":"The lamp was out on Tuesday."}`
	toolNoteTitle = `a title for the note they want written down: one to four words that say what it is about, with a capital at its beginning.
"Write a note that the plumber comes at noon" -> {"title":"Plumber"}
"Note down: the wifi password of the café is lemon42" -> {"title":"Café wifi"}
"Aponta que a reunião passou para quinta" -> {"title":"Reunião"}`
	toolNoteBody = `the text of the note they want written down: what is to be noted, whole, as they said it, as a sentence. Leave out the words that only ask for the note ("write a note that", "note down", "please").
"Write a note that the plumber comes at noon" -> {"body":"The plumber comes at noon."}
"Note down: the wifi password of the café is lemon42" -> {"body":"The wifi password of the café is lemon42."}
"Put this in my notes: buy stamps" -> {"body":"Buy stamps."}
"Aponta que a reunião passou para quinta" -> {"body":"A reunião passou para quinta."}`
)

// words asks the computer's model for one thing out of the person's message,
// an event's title or a task's text: the part a small model does well. Where
// it gives none, the words the Kindle itself marked as "what" are taken.
func (d *aiDoor) words(ctx context.Context, text, key, what, own string, j *Job) string {
	j.stage("deciding", 0)
	shape, _ := json.Marshal(map[string]any{"type": "object", "properties": map[string]any{key: map[string]any{"type": "string"}}, "required": []string{key}, "additionalProperties": false})
	system := "You read one message that a person wrote to their E-Ink reader, and take one thing out of it. Answer with JSON alone, in the message's own language.\nGive " + what
	got := ""
	if out, err := d.shaped(ctx, aiComputer, system, []ChatMessage{{Role: "user", Text: text}}, shape, map[bool]int{true: 240, false: 60}[key == "body" || strings.HasPrefix(what, "what they want added")], false, j); err == nil {
		var v map[string]any
		if json.Unmarshal([]byte(out), &v) == nil {
			got, _ = v[key].(string)
		}
	}
	most, ends := 80, " .,:;\"'“”‘’"
	if key == "body" || strings.HasPrefix(what, "what they want added") { // (a note's text is a sentence, and may be a long one)
		most, ends = 600, " ,:;\"'“”‘’"
	}
	got = strings.Trim(strings.Join(strings.Fields(got), " "), ends)
	if got == "" || len([]rune(got)) > most {
		got = strings.Trim(strings.Join(strings.Fields(regexp.MustCompile(`(?i)^(called|named|titled|an? event|um evento|chamad[oa])\s+`).ReplaceAllString(strings.TrimSpace(own), "")), " "), ends)
	}
	if got == "" || len([]rune(got)) > most {
		return ""
	}
	if what == toolDone { // (words to find a task by, not a line to be written)
		return got
	}
	r := []rune(got)
	return strings.ToUpper(string(r[:1])) + string(r[1:])
}
