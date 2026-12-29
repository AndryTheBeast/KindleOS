package main

// A correction of the event that this chat has just added: "You set the time
// wrong, it's from 08:30 to 19:30", "move it to Friday", "call it Gym". Said to
// the computer's model as plain talk, it answered that the Kindle has no
// calendar (the user, on the Kindle, 28 Dec 2026). The page sends the event as
// it stands (last); the Kindle reads what is to be changed by the rules that
// read a new event (aidoor_span.go), and asks before it writes.

import (
	"regexp"
	"strings"
)

// aiLast is the event that this chat added or changed last, as it stands in
// the Calendar now. Turns: how many messages the person has sent since (1: this one).
type aiLast struct {
	Title    string `json:"title"`
	Date     string `json:"date"`
	Time     string `json:"time"`
	End      string `json:"end"`
	Location string `json:"location"`
	Turns    int    `json:"turns"`
}

const (
	toolWhatFix = "What shall I change: its day, its time, its name or its place?"
	toolSayFix  = "Say it as it should be, such as “from 9:00 to 17:30”, “on Friday” or “call it Gym”."
)

// (all matched on the message without its accents: spanFold)
var (
	fixAway = regexp.MustCompile(`(?i)^\W*(?:(?:please|can you|could you|would you|no|por favor|podes)[\s,]+)*(?:delete|remove|cancel|erase|undo|apaga\w*|elimina\w*|cancela\w*)\b`)
	// fixWord: something is to be put right
	fixWord = regexp.MustCompile(`(?i)\b(?:wrong|incorrect|not right|mistake|should (?:be|start|end|say)|instead|i meant|i said|change|move|reschedule|postpone|rename|make (?:it|that)|call it|fix|correct|update|set it|errad\w*|engan\w*|muda\w*|altera\w*|corrige\w*|adia\w*|devia|deve ser)\b`)
	// fixLead: how a bare correction begins, right after the event was added
	fixLead = regexp.MustCompile(`(?i)^\W*(?:no|nope|not|it|it'?s|that'?s|from|at|until|till|on|to|between|actually|sorry|the (?:day|time|hour|date|place|name|title|event)|nao|das|as|ate|para|o (?:dia|nome|sitio))\b`)
	// fixIt: the message speaks of that event
	fixIt = regexp.MustCompile(`(?i)\b(?:it|its|it's|that|this|the (?:event|day|time|hour|date|place|name|title|appointment|meeting)|o evento|a hora|o dia|o nome|o sitio)\b`)
	// fixOther: of something else that the Kindle keeps
	fixOther = regexp.MustCompile(`(?i)\b(?:tasks?|to-?dos?|notes?|tarefas?|notas?)\b`)
	// fixNames: a thing by its name: "move my dentist to Friday" after "Work" was added speaks of another event
	fixNames = regexp.MustCompile(`(?i)\b(?:change|move|reschedule|postpone|rename|update|correct|fix|muda\w*|altera\w*|adia\w*|corrige\w*)\s+(?:my|the|o|a|os|as)\s+(\p{L}+)`)
	fixParts = regexp.MustCompile(`(?i)^(?:new|last|same|whole|event|appointment|meeting|day|date|times?|hours?|start|end|beginning|ending|place|location|address|name|title|one|evento|compromisso|dia|data|horas?|inicio|fim|sitio|lugar|local|morada|nome|titulo)$`)
	fixAgain = regexp.MustCompile(`(?i)\b(?:again|once more|the same|outra vez|de novo|o mesmo)\b`)
	fixAll   = regexp.MustCompile(`(?i)\b(?:all[- ]day|whole day|entire day|todo o dia|o dia todo|dia inteiro)\b`)
	// fixHour: a figure alone, where only an hour can be meant: "make it 10"
	fixHour = regexp.MustCompile(`(?i)\b(?:make it|change it to|set it to|move it to|time (?:is|to|should be)|it'?s|it is|it should be)\s+(\d{1,2}(?:[:.h]\d{2})?\s*(?:am|pm)?)\W*$`)
	// fixDone: "You just did it", "Yes you can": the model has said that it can't (it is told nothing of what was done)
	fixDone  = regexp.MustCompile(`(?i)^\W*(?:(?:yes|but|no|well|ok|okay)[\s,.!]+)*you (?:can|could|did|do|have|just|already|really)\b`)
	fixAsked = regexp.MustCompile(`(?i)^\W*(?:can|could|would|will) you\b`)
)

// fix reads the message as a correction of the event added last. is is false
// where it is none, and the message is read as any other.
func (d *aiDoor) fix(text string, last *aiLast, asked bool) (call *aiToolCall, say string, is bool) {
	if last == nil || last.Title == "" || last.Date == "" {
		return nil, "", false
	}
	flat, _ := spanFold(strings.TrimSpace(text))
	if fixAway.MatchString(flat) || fixOther.MatchString(flat) || asked && toolNever.MatchString(flat) {
		return nil, "", false
	}
	if strings.HasSuffix(flat, "?") && !fixAsked.MatchString(flat) {
		return nil, "", false
	}

	// what it names
	args := map[string]any{}
	clock := func(s string) string {
		if w, ok := d.k.tinyWhen(s, false); ok {
			return w.Time
		}
		return ""
	}
	w, _ := d.k.tinyWhen(text, false)
	if w.DaySaid {
		args["date"] = w.Date
	}
	hour := w.Time
	if m := fixHour.FindStringSubmatch(flat); hour == "" && m != nil {
		hour = clock("at " + m[1])
	}
	if from, to, ok := toolSpan(text, func(s string) string { // ("it ends at 19:30": it starts when it did)
		if t := clock(s); t != "" {
			return t
		}
		return last.Time
	}); ok {
		args["time"], args["end"] = from, to
	} else if fixAll.MatchString(flat) {
		args["allDay"] = true
	} else if hour != "" {
		args["time"] = hour
		// it lasts as long as it did
		if a, ok1 := spanMins(last.Time); ok1 {
			if e, ok2 := spanMins(last.End); ok2 && e > a {
				n, _ := spanMins(hour)
				args["end"] = spanHM(n + e - a)
			}
		}
	}
	if name := toolNamed(text); name != "" {
		args["title"] = name
	}
	if place := toolPlace(text); place != "" {
		args["location"] = place
	}
	named := len(args) > 0

	// is it said of that event?
	makes := toolMakes.MatchString(text) && !fixWord.MatchString(flat)
	again := makes && fixAgain.MatchString(flat)
	title := false
	for _, word := range strings.Fields(last.Title) {
		if len([]rune(word)) >= 3 && !toolFill.MatchString(word) && strings.Contains(strings.ToLower(text), strings.ToLower(word)) {
			title = true
		}
	}
	if m := fixNames.FindStringSubmatch(flat); m != nil && !title && !fixParts.MatchString(m[1]) {
		return nil, "", false
	}
	near := last.Turns <= 1 && len([]rune(flat)) <= 80
	switch {
	case makes && !again: // something new
		return nil, "", false
	case again, asked:
	case fixDone.MatchString(flat) && last.Turns <= 3 && len([]rune(flat)) <= 80:
	case fixWord.MatchString(flat) && (fixIt.MatchString(flat) || title || near):
	case near && named && fixLead.MatchString(flat):
	case title && named && last.Turns <= 3:
	default:
		return nil, "", false
	}
	// the same once more, on another day: a new event like it
	if date, ok := args["date"].(string); again && ok && date != last.Date {
		all := map[string]any{"title": last.Title, "date": date, "time": last.Time, "end": last.End, "location": last.Location}
		for k, v := range args {
			all[k] = v
		}
		if all["allDay"] == true {
			delete(all, "time")
			delete(all, "end")
		}
		delete(all, "allDay")
		return d.call("add_event", all), "", true
	}
	if !named {
		if asked {
			return nil, toolSayFix, true
		}
		return nil, "“" + last.Title + "” is in your Calendar. " + toolWhatFix, true
	}
	is1 := map[string]string{"title": last.Title, "date": last.Date, "time": last.Time, "end": last.End, "location": last.Location}
	for k, v := range args {
		if s, ok := v.(string); ok && s == is1[k] && k != "end" || k == "allDay" && last.Time == "" {
			delete(args, k)
		}
	}
	if args["end"] == last.End && args["time"] == nil {
		delete(args, "end")
	}
	if args["end"] != nil && args["time"] == nil { // (an end goes with its start)
		args["time"] = last.Time
	}
	if len(args) == 0 {
		return nil, "“" + last.Title + "” stands like that in your Calendar already.", true
	}
	return d.call("change_event", args), "", true
}
