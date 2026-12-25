package main

// A small iCalendar (RFC 5545) reader for calendar subscriptions: the
// events of a feed, with their repeats expanded into dated occurrences.
//
// What it understands: VEVENT with SUMMARY, LOCATION, DESCRIPTION, UID,
// STATUS, DTSTART/DTEND/DURATION (dates, UTC times, TZID times in IANA,
// Windows or Mozilla spelling, and floating times); RRULE with FREQ
// DAILY/WEEKLY/MONTHLY/YEARLY, INTERVAL, COUNT, UNTIL, BYDAY (with ordinals
// like 2MO or -1FR), BYMONTHDAY (negative too), BYMONTH, BYSETPOS and WKST;
// RDATE, EXDATE, and moved or cancelled instances (RECURRENCE-ID). Anything
// rarer (hourly repeats, BYWEEKNO, BYYEARDAY) keeps the first occurrence.

import (
	"bufio"
	"errors"
	"html"
	"io"
	"regexp"
	"sort"
	"strconv"
	"strings"
	"time"
)

type icsProp struct {
	Name   string
	Params map[string]string
	Value  string
}

type icsEvent struct {
	UID, Summary, Location, Description, Status string
	Start                                       time.Time // in its own zone (floating: the device's)
	End                                         time.Time
	AllDay                                      bool
	RRule                                       string
	RDates, ExDates                             []time.Time
	RecurrenceID                                time.Time // set on a moved/cancelled instance
	HasRecurrenceID                             bool
}

type icsCalendar struct {
	Name   string
	Events []icsEvent
}

// An occurrence of an event, in the device's zone.
type icsOccurrence struct {
	Event      *icsEvent
	Start, End time.Time
	AllDay     bool
}

var errNotICS = errors.New("that isn’t a calendar (iCalendar) file")

// icsLines unfolds lines (a line that starts with a space or tab continues
// the previous one) and splits each into name, parameters and value.
func icsLines(r io.Reader) ([]icsProp, error) {
	sc := bufio.NewScanner(r)
	sc.Buffer(make([]byte, 64*1024), 4<<20)
	var out []icsProp
	var cur strings.Builder
	flush := func() {
		if cur.Len() > 0 {
			if p, ok := icsParse(cur.String()); ok {
				out = append(out, p)
			}
			cur.Reset()
		}
	}
	first := true
	for sc.Scan() {
		line := strings.TrimRight(sc.Text(), "\r")
		if first {
			line = strings.TrimPrefix(line, "\ufeff")
			first = false
		}
		if strings.HasPrefix(line, " ") || strings.HasPrefix(line, "\t") {
			cur.WriteString(line[1:])
			continue
		}
		flush()
		cur.WriteString(line)
	}
	flush()
	return out, sc.Err()
}

// icsParse splits NAME;P1=a;P2="b;c":value.
func icsParse(line string) (icsProp, bool) {
	p := icsProp{Params: map[string]string{}}
	inQ := false
	colon := -1
	for i, r := range line {
		if r == '"' {
			inQ = !inQ
		} else if r == ':' && !inQ {
			colon = i
			break
		}
	}
	if colon < 0 {
		return p, false
	}
	head, val := line[:colon], line[colon+1:]
	parts := []string{}
	start := 0
	inQ = false
	for i, r := range head {
		if r == '"' {
			inQ = !inQ
		} else if r == ';' && !inQ {
			parts = append(parts, head[start:i])
			start = i + 1
		}
	}
	parts = append(parts, head[start:])
	p.Name = strings.ToUpper(strings.TrimSpace(parts[0]))
	if i := strings.LastIndexByte(p.Name, '.'); i >= 0 { // Apple's "item1.X-..." groups
		p.Name = p.Name[i+1:]
	}
	for _, kv := range parts[1:] {
		if k, v, ok := strings.Cut(kv, "="); ok {
			p.Params[strings.ToUpper(strings.TrimSpace(k))] = strings.Trim(v, `"`)
		}
	}
	p.Value = val
	return p, true
}

// icsText undoes TEXT escaping: \n, \, \; and \\.
func icsText(s string) string {
	if !strings.Contains(s, `\`) {
		return s
	}
	var b strings.Builder
	for i := 0; i < len(s); i++ {
		if s[i] == '\\' && i+1 < len(s) {
			i++
			switch s[i] {
			case 'n', 'N':
				b.WriteByte('\n')
			default:
				b.WriteByte(s[i])
			}
			continue
		}
		b.WriteByte(s[i])
	}
	return b.String()
}

var (
	tagRe   = regexp.MustCompile(`(?i)<(/?[a-z][a-z0-9]*)[^>]*>`)
	breakRe = regexp.MustCompile(`(?i)^(br|/p|/div|/li|/h[1-6]|/tr)$`)
	blankRe = regexp.MustCompile(`\n{3,}`)
)

// icsPlain turns the HTML some calendars (Google) put in descriptions into
// plain text: breaks become new lines, tags go, entities are decoded.
func icsPlain(s string) string {
	if tagRe.MatchString(s) {
		s = tagRe.ReplaceAllStringFunc(s, func(t string) string {
			if breakRe.MatchString(tagRe.FindStringSubmatch(t)[1]) {
				return "\n"
			}
			return ""
		})
		s = html.UnescapeString(s)
	}
	lines := strings.Split(strings.ReplaceAll(s, "\r", ""), "\n")
	for i := range lines {
		lines[i] = strings.TrimSpace(lines[i])
	}
	return strings.TrimSpace(blankRe.ReplaceAllString(strings.Join(lines, "\n"), "\n\n"))
}

// Windows zone names (Outlook, Exchange) → IANA, the common ones.
var windowsZones = map[string]string{
	"UTC": "UTC", "Coordinated Universal Time": "UTC", "GMT Standard Time": "Europe/London",
	"Greenwich Standard Time": "Atlantic/Reykjavik", "W. Europe Standard Time": "Europe/Berlin",
	"Central Europe Standard Time": "Europe/Budapest", "Romance Standard Time": "Europe/Paris",
	"Central European Standard Time": "Europe/Warsaw", "GTB Standard Time": "Europe/Athens",
	"E. Europe Standard Time": "Europe/Chisinau", "FLE Standard Time": "Europe/Kiev",
	"Turkey Standard Time": "Europe/Istanbul", "Russian Standard Time": "Europe/Moscow",
	"Israel Standard Time": "Asia/Jerusalem", "South Africa Standard Time": "Africa/Johannesburg",
	"Egypt Standard Time": "Africa/Cairo", "Arabian Standard Time": "Asia/Dubai",
	"India Standard Time": "Asia/Kolkata", "China Standard Time": "Asia/Shanghai",
	"Singapore Standard Time": "Asia/Singapore", "Tokyo Standard Time": "Asia/Tokyo",
	"Korea Standard Time": "Asia/Seoul", "AUS Eastern Standard Time": "Australia/Sydney",
	"E. Australia Standard Time": "Australia/Brisbane", "Cen. Australia Standard Time": "Australia/Adelaide",
	"W. Australia Standard Time": "Australia/Perth", "New Zealand Standard Time": "Pacific/Auckland",
	"Eastern Standard Time": "America/New_York", "Central Standard Time": "America/Chicago",
	"Mountain Standard Time": "America/Denver", "US Mountain Standard Time": "America/Phoenix",
	"Pacific Standard Time": "America/Los_Angeles", "Alaskan Standard Time": "America/Anchorage",
	"Hawaiian Standard Time": "Pacific/Honolulu", "Atlantic Standard Time": "America/Halifax",
	"Newfoundland Standard Time": "America/St_Johns", "Canada Central Standard Time": "America/Regina",
	"Mexico Standard Time": "America/Mexico_City", "Central Standard Time (Mexico)": "America/Mexico_City",
	"SA Pacific Standard Time": "America/Bogota", "E. South America Standard Time": "America/Sao_Paulo",
	"Argentina Standard Time": "America/Argentina/Buenos_Aires", "Pacific SA Standard Time": "America/Santiago",
}

// icsZone resolves a TZID; nil means "floating" (the device's own zone).
func icsZone(tzid string) *time.Location {
	tzid = strings.TrimSpace(tzid)
	if tzid == "" {
		return nil
	}
	if l, err := time.LoadLocation(tzid); err == nil {
		return l
	}
	if iana, ok := windowsZones[tzid]; ok {
		if l, err := time.LoadLocation(iana); err == nil {
			return l
		}
	}
	// "/mozilla.org/20050126_1/Europe/Berlin", "/softwarestudio.org/Olson_20011030_5/America/New_York"
	parts := strings.Split(strings.Trim(tzid, "/"), "/")
	for i := len(parts) - 2; i >= 0; i-- {
		if l, err := time.LoadLocation(strings.Join(parts[i:], "/")); err == nil {
			return l
		}
	}
	return nil
}

// icsTime reads a DATE or DATE-TIME value. dateOnly reports a DATE.
func icsTime(val string, params map[string]string, local *time.Location) (t time.Time, dateOnly bool, err error) {
	val = strings.TrimSpace(val)
	if params["VALUE"] == "DATE" || len(val) == 8 {
		t, err = time.ParseInLocation("20060102", val[:min(8, len(val))], local)
		return t, true, err
	}
	if strings.HasSuffix(val, "Z") {
		t, err = time.Parse("20060102T150405Z", val)
		return t, false, err
	}
	loc := icsZone(params["TZID"])
	if loc == nil {
		loc = local
	}
	if len(val) == 13 { // no seconds, seen in the wild
		val += "00"
	}
	t, err = time.ParseInLocation("20060102T150405", val, loc)
	return t, false, err
}

// icsDuration reads P1D, PT1H30M, P2W, -PT15M…
func icsDuration(s string) (time.Duration, bool) {
	s = strings.TrimSpace(strings.ToUpper(s))
	neg := strings.HasPrefix(s, "-")
	s = strings.TrimLeft(s, "+-")
	if !strings.HasPrefix(s, "P") {
		return 0, false
	}
	s = s[1:]
	var d time.Duration
	inTime := false
	num := ""
	for _, r := range s {
		switch {
		case r == 'T':
			inTime = true
		case r >= '0' && r <= '9':
			num += string(r)
		default:
			n, err := strconv.Atoi(num)
			if err != nil {
				return 0, false
			}
			num = ""
			switch {
			case r == 'W':
				d += time.Duration(n) * 7 * 24 * time.Hour
			case r == 'D':
				d += time.Duration(n) * 24 * time.Hour
			case r == 'H' && inTime:
				d += time.Duration(n) * time.Hour
			case r == 'M' && inTime:
				d += time.Duration(n) * time.Minute
			case r == 'S' && inTime:
				d += time.Duration(n) * time.Second
			default:
				return 0, false
			}
		}
	}
	if neg {
		d = -d
	}
	return d, true
}

// ParseICS reads a calendar. Times without a zone are read in local.
func ParseICS(r io.Reader, local *time.Location) (*icsCalendar, error) {
	props, err := icsLines(io.LimitReader(r, 16<<20))
	if err != nil {
		return nil, err
	}
	cal := &icsCalendar{}
	seenCal := false
	var ev *icsEvent
	var dur time.Duration
	var hasEnd, hasDur bool
	depth := 0 // nested components inside a VEVENT (VALARM)
	for _, p := range props {
		switch p.Name {
		case "BEGIN":
			v := strings.ToUpper(p.Value)
			if v == "VCALENDAR" {
				seenCal = true
			}
			if ev != nil {
				depth++
			} else if v == "VEVENT" {
				ev = &icsEvent{}
				dur, hasEnd, hasDur = 0, false, false
			}
			continue
		case "END":
			if ev == nil {
				continue
			}
			if depth > 0 {
				depth--
				continue
			}
			if strings.ToUpper(p.Value) == "VEVENT" {
				if !ev.Start.IsZero() {
					switch {
					case hasEnd && ev.End.After(ev.Start):
					case hasDur && dur > 0:
						ev.End = ev.Start.Add(dur)
						if ev.AllDay { // whole days, DST-safe
							days := int((dur + 12*time.Hour) / (24 * time.Hour))
							ev.End = ev.Start.AddDate(0, 0, days)
						}
					case ev.AllDay:
						ev.End = ev.Start.AddDate(0, 0, 1)
					default:
						ev.End = ev.Start
					}
					cal.Events = append(cal.Events, *ev)
				}
				ev = nil
			}
			continue
		case "X-WR-CALNAME":
			if ev == nil && cal.Name == "" {
				cal.Name = strings.TrimSpace(icsText(p.Value))
			}
			continue
		}
		if ev == nil || depth > 0 {
			continue
		}
		switch p.Name {
		case "UID":
			ev.UID = p.Value
		case "SUMMARY":
			ev.Summary = strings.Join(strings.Fields(icsText(p.Value)), " ")
		case "LOCATION":
			ev.Location = strings.TrimSpace(icsText(p.Value))
		case "DESCRIPTION":
			ev.Description = icsPlain(icsText(p.Value))
		case "STATUS":
			ev.Status = strings.ToUpper(strings.TrimSpace(p.Value))
		case "DTSTART":
			if t, d, err := icsTime(p.Value, p.Params, local); err == nil {
				ev.Start, ev.AllDay = t, d
			}
		case "DTEND":
			if t, _, err := icsTime(p.Value, p.Params, local); err == nil {
				ev.End, hasEnd = t, true
			}
		case "DURATION":
			dur, hasDur = icsDuration(p.Value)
		case "RRULE":
			ev.RRule = p.Value
		case "RDATE", "EXDATE":
			if p.Params["VALUE"] == "PERIOD" {
				continue
			}
			for _, v := range strings.Split(p.Value, ",") {
				if t, _, err := icsTime(v, p.Params, local); err == nil {
					if p.Name == "RDATE" {
						ev.RDates = append(ev.RDates, t)
					} else {
						ev.ExDates = append(ev.ExDates, t)
					}
				}
			}
		case "RECURRENCE-ID":
			if t, _, err := icsTime(p.Value, p.Params, local); err == nil {
				ev.RecurrenceID, ev.HasRecurrenceID = t, true
			}
		}
	}
	if !seenCal {
		return nil, errNotICS
	}
	return cal, nil
}

// ---- recurrence

type rrule struct {
	freq                string
	interval, count     int
	until               time.Time
	hasUntil            bool
	byDay               []weekdayNum
	byMonthDay, byMonth []int
	bySetPos            []int
	wkst                time.Weekday
}

type weekdayNum struct {
	n   int // 0: every one; 2: the second; -1: the last
	day time.Weekday
}

var icsDays = map[string]time.Weekday{"SU": time.Sunday, "MO": time.Monday, "TU": time.Tuesday,
	"WE": time.Wednesday, "TH": time.Thursday, "FR": time.Friday, "SA": time.Saturday}

func parseRRule(s string, local *time.Location) (*rrule, bool) {
	r := &rrule{interval: 1, wkst: time.Monday}
	for _, part := range strings.Split(s, ";") {
		k, v, ok := strings.Cut(part, "=")
		if !ok {
			continue
		}
		k, v = strings.ToUpper(strings.TrimSpace(k)), strings.ToUpper(strings.TrimSpace(v))
		ints := func() []int {
			var out []int
			for _, x := range strings.Split(v, ",") {
				if n, err := strconv.Atoi(x); err == nil && n != 0 {
					out = append(out, n)
				}
			}
			return out
		}
		switch k {
		case "FREQ":
			r.freq = v
		case "INTERVAL":
			if n, err := strconv.Atoi(v); err == nil && n > 0 {
				r.interval = n
			}
		case "COUNT":
			if n, err := strconv.Atoi(v); err == nil && n > 0 {
				r.count = n
			}
		case "UNTIL":
			if t, _, err := icsTime(v, map[string]string{}, local); err == nil {
				r.until, r.hasUntil = t, true
			}
		case "BYDAY":
			for _, x := range strings.Split(v, ",") {
				x = strings.TrimSpace(x)
				if len(x) < 2 {
					continue
				}
				d, ok := icsDays[x[len(x)-2:]]
				if !ok {
					continue
				}
				n, _ := strconv.Atoi(x[:len(x)-2]) // "" → 0, "+2" → 2
				r.byDay = append(r.byDay, weekdayNum{n, d})
			}
		case "BYMONTHDAY":
			r.byMonthDay = ints()
		case "BYMONTH":
			r.byMonth = ints()
		case "BYSETPOS":
			r.bySetPos = ints()
		case "WKST":
			if d, ok := icsDays[v]; ok {
				r.wkst = d
			}
		case "BYWEEKNO", "BYYEARDAY", "BYHOUR", "BYMINUTE", "BYSECOND":
			return nil, false // rare; keep only the first occurrence
		}
	}
	switch r.freq {
	case "DAILY", "WEEKLY", "MONTHLY", "YEARLY":
		return r, true
	}
	return nil, false
}

func has(list []int, n int) bool {
	for _, x := range list {
		if x == n {
			return true
		}
	}
	return false
}

// daysOfMonth lists the days of a month the rule picks.
func (r *rrule) daysOfMonth(y int, m time.Month, loc *time.Location, start time.Time) []int {
	last := time.Date(y, m+1, 0, 12, 0, 0, 0, loc).Day()
	var days []int
	switch {
	case len(r.byMonthDay) > 0:
		for d := 1; d <= last; d++ {
			if has(r.byMonthDay, d) || has(r.byMonthDay, d-last-1) {
				days = append(days, d)
			}
		}
		if len(r.byDay) > 0 { // both: days that are both
			days = r.filterWeekdays(days, y, m, loc)
		}
	case len(r.byDay) > 0:
		for d := 1; d <= last; d++ {
			wd := time.Date(y, m, d, 12, 0, 0, 0, loc).Weekday()
			for _, w := range r.byDay {
				if w.day != wd {
					continue
				}
				nth, fromEnd := (d-1)/7+1, -((last-d)/7 + 1)
				if w.n == 0 || w.n == nth || w.n == fromEnd {
					days = append(days, d)
					break
				}
			}
		}
	default:
		if start.Day() <= last { // the 31st skips shorter months (RFC 5545)
			days = []int{start.Day()}
		}
	}
	return days
}

func (r *rrule) filterWeekdays(days []int, y int, m time.Month, loc *time.Location) []int {
	var out []int
	for _, d := range days {
		wd := time.Date(y, m, d, 12, 0, 0, 0, loc).Weekday()
		for _, w := range r.byDay {
			if w.day == wd {
				out = append(out, d)
				break
			}
		}
	}
	return out
}

// setPos keeps the BYSETPOS picks of one period's candidates.
func (r *rrule) setPos(c []time.Time) []time.Time {
	if len(r.bySetPos) == 0 {
		return c
	}
	var out []time.Time
	for i := range c {
		if has(r.bySetPos, i+1) || has(r.bySetPos, i-len(c)) {
			out = append(out, c[i])
		}
	}
	return out
}

// occurrences lists start times from start up to end (exclusive), at most
// limit of them, in start's zone and wall-clock time.
func (r *rrule) occurrences(start, end time.Time, limit int) []time.Time {
	loc := start.Location()
	hh, mm, ss := start.Clock()
	at := func(y int, m time.Month, d int) time.Time { return time.Date(y, m, d, hh, mm, ss, 0, loc) }
	var out []time.Time
	n := 0 // counted occurrences (COUNT counts from the start, inside the window or not)
	done := false
	emit := func(t time.Time) {
		if t.Before(start) || done {
			return
		}
		if (r.hasUntil && t.After(r.until)) || (r.count > 0 && n >= r.count) || !t.Before(end) || len(out) >= limit {
			done = true
			return
		}
		n++
		out = append(out, t)
	}
	monthOK := func(m time.Month) bool { return len(r.byMonth) == 0 || has(r.byMonth, int(m)) }
	y, m, d := start.Date()
	for period := 0; period < 100000 && !done; period++ {
		var cands []time.Time
		switch r.freq {
		case "DAILY":
			t := at(y, m, d+period*r.interval)
			ok := monthOK(t.Month())
			if ok && len(r.byMonthDay) > 0 {
				last := time.Date(t.Year(), t.Month()+1, 0, 12, 0, 0, 0, loc).Day()
				ok = has(r.byMonthDay, t.Day()) || has(r.byMonthDay, t.Day()-last-1)
			}
			if ok && len(r.byDay) > 0 {
				ok = len(r.filterWeekdays([]int{t.Day()}, t.Year(), t.Month(), loc)) == 1
			}
			if ok {
				cands = append(cands, t)
			}
		case "WEEKLY":
			// the week (from WKST) holding the start, stepped by the interval
			off := (int(start.Weekday()) - int(r.wkst) + 7) % 7
			wk := time.Date(y, m, d-off+period*7*r.interval, 12, 0, 0, 0, loc)
			if wk.After(end) {
				done = true
			}
			days := r.byDay
			if len(days) == 0 {
				days = []weekdayNum{{0, start.Weekday()}}
			}
			for i := 0; i < 7; i++ {
				day := wk.AddDate(0, 0, i)
				for _, w := range days {
					if w.day == day.Weekday() && monthOK(day.Month()) {
						cands = append(cands, at(day.Year(), day.Month(), day.Day()))
					}
				}
			}
		case "MONTHLY":
			mo := time.Date(y, m+time.Month(period*r.interval), 1, 12, 0, 0, 0, loc)
			if mo.After(end) {
				done = true
			} else if monthOK(mo.Month()) {
				for _, dd := range r.daysOfMonth(mo.Year(), mo.Month(), loc, start) {
					cands = append(cands, at(mo.Year(), mo.Month(), dd))
				}
			}
		case "YEARLY":
			yr := y + period*r.interval
			if yr > end.Year() {
				done = true
			}
			months := r.byMonth
			if len(months) == 0 {
				months = []int{int(start.Month())}
			}
			sort.Ints(months)
			for _, mm := range months {
				if mm < 1 || mm > 12 {
					continue
				}
				for _, dd := range r.daysOfMonth(yr, time.Month(mm), loc, start) {
					cands = append(cands, at(yr, time.Month(mm), dd))
				}
			}
		}
		for _, t := range r.setPos(cands) {
			emit(t)
		}
		// stop once whole periods start past the window
		if len(cands) > 0 && !cands[0].Before(end) {
			break
		}
		if r.freq == "DAILY" && !at(y, m, d+period*r.interval).Before(end) {
			break
		}
	}
	return out
}

// Expand lists the calendar's occurrences that overlap [from, to), in the
// zone loc, oldest first. Cancelled ones are left out.
func (c *icsCalendar) Expand(from, to time.Time, loc *time.Location, limit int) []icsOccurrence {
	masters := map[string]*icsEvent{}
	overrides := map[string][]*icsEvent{}
	var order []*icsEvent
	for i := range c.Events {
		e := &c.Events[i]
		if e.HasRecurrenceID {
			overrides[e.UID] = append(overrides[e.UID], e)
			continue
		}
		if e.UID != "" {
			if _, dup := masters[e.UID]; dup {
				continue
			}
			masters[e.UID] = e
		}
		order = append(order, e)
	}
	key := func(t time.Time, allDay bool) string {
		if allDay {
			return t.Format("20060102")
		}
		return t.UTC().Format("20060102T150405")
	}
	var out []icsOccurrence
	add := func(e *icsEvent, s time.Time) {
		if e.Status == "CANCELLED" {
			return
		}
		dur := e.End.Sub(e.Start)
		end := s.Add(dur)
		if e.AllDay { // in days, so DST never shifts it
			days := int((dur + 12*time.Hour) / (24 * time.Hour))
			end = s.AddDate(0, 0, days)
		}
		if !end.After(from) && !(dur == 0 && !s.Before(from)) {
			return
		}
		if !s.Before(to) {
			return
		}
		if e.AllDay { // a date is the same date everywhere
			y, m, d := s.Date()
			s = time.Date(y, m, d, 0, 0, 0, 0, loc)
			y, m, d = end.Date()
			end = time.Date(y, m, d, 0, 0, 0, 0, loc)
		} else {
			s, end = s.In(loc), end.In(loc)
		}
		out = append(out, icsOccurrence{Event: e, Start: s, End: end, AllDay: e.AllDay})
	}
	// a long event that started before the window still shows
	lookBack := from.AddDate(0, 0, -31)
	for _, e := range order {
		starts := []time.Time{e.Start}
		if e.RRule != "" {
			if r, ok := parseRRule(e.RRule, e.Start.Location()); ok {
				if r.hasUntil && e.AllDay { // UNTIL on a date: the whole day
					y, m, d := r.until.Date()
					r.until = time.Date(y, m, d, 23, 59, 59, 0, e.Start.Location())
				}
				starts = r.occurrences(e.Start, to, 20000)
			}
		}
		starts = append(starts, e.RDates...)
		skip := map[string]bool{}
		for _, x := range e.ExDates {
			skip[key(x, e.AllDay)] = true
		}
		for _, o := range overrides[e.UID] {
			skip[key(o.RecurrenceID, e.AllDay)] = true
		}
		seen := map[string]bool{}
		for _, s := range starts {
			k := key(s, e.AllDay)
			if skip[k] || seen[k] || s.Before(lookBack) {
				continue
			}
			seen[k] = true
			add(e, s)
		}
	}
	// moved instances (and cancelled ones, which add nothing)
	for uid, list := range overrides {
		for _, o := range list {
			if masters[uid] == nil && o.Summary == "" {
				continue
			}
			oc := *o
			if m := masters[uid]; m != nil {
				if oc.Summary == "" {
					oc.Summary = m.Summary
				}
				if oc.Location == "" {
					oc.Location = m.Location
				}
			}
			add(&oc, oc.Start)
		}
	}
	sort.SliceStable(out, func(i, j int) bool { return out[i].Start.Before(out[j].Start) })
	if len(out) > limit {
		out = out[:limit]
	}
	return out
}
