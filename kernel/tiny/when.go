package tiny

import (
	"regexp"
	"strconv"
	"strings"
	"time"
)

// When is a day and a time, read from the words that the second model found
// ("tomorrow at 8", "na sexta às 15h", "in 20 minutes"). Dates are never
// guessed by a model: these are rules, the same in both languages.
type When struct {
	Date string `json:"date,omitempty"` // 2026-12-27
	Time string `json:"time,omitempty"` // 08:30
	// DaySaid: a day was named. Without one the date is today, or tomorrow
	// when the time has passed already.
	DaySaid bool `json:"daySaid,omitempty"`
}

// WhenOpt says how to read what is open.
type WhenOpt struct {
	Early     bool // "at 6" is six in the morning (an alarm); else 1 to 6 are in the afternoon
	WeekStart int  // 0 Sunday, 1 Monday: "next friday" is the one of the week after this
}

var numWords = map[string]int{
	"a": 1, "an": 1, "one": 1, "two": 2, "three": 3, "four": 4, "five": 5, "six": 6, "seven": 7, "eight": 8, "nine": 9, "ten": 10,
	"eleven": 11, "twelve": 12, "thirteen": 13, "fourteen": 14, "fifteen": 15, "sixteen": 16, "seventeen": 17, "eighteen": 18, "nineteen": 19,
	"twenty": 20, "thirty": 30, "forty": 40, "fifty": 50, "sixty": 60, "ninety": 90,
	"um": 1, "uma": 1, "dois": 2, "duas": 2, "tres": 3, "quatro": 4, "cinco": 5, "seis": 6, "sete": 7, "oito": 8, "nove": 9, "dez": 10,
	"onze": 11, "doze": 12, "treze": 13, "catorze": 14, "quinze": 15, "dezasseis": 16, "dezassete": 17, "dezoito": 18, "dezanove": 19,
	"vinte": 20, "trinta": 30, "quarenta": 40, "cinquenta": 50, "sessenta": 60, "noventa": 90,
}

var weekdays = map[string]int{
	"sunday": 0, "sun": 0, "monday": 1, "mon": 1, "tuesday": 2, "tue": 2, "tues": 2, "wednesday": 3, "wed": 3, "thursday": 4, "thu": 4, "thur": 4, "thurs": 4,
	"friday": 5, "fri": 5, "saturday": 6, "sat": 6,
	"domingo": 0, "segunda": 1, "terca": 2, "quarta": 3, "quinta": 4, "sexta": 5, "sabado": 6,
}

var months = map[string]int{
	"january": 1, "jan": 1, "february": 2, "feb": 2, "march": 3, "mar": 3, "april": 4, "apr": 4, "may": 5, "june": 6, "jun": 6, "july": 7, "jul": 7,
	"august": 8, "aug": 8, "september": 9, "sep": 9, "sept": 9, "october": 10, "oct": 10, "november": 11, "nov": 11, "december": 12, "dec": 12,
	"janeiro": 1, "fevereiro": 2, "marco": 3, "abril": 4, "maio": 5, "junho": 6, "julho": 7, "agosto": 8, "setembro": 9, "outubro": 10, "novembro": 11, "dezembro": 12,
}

var (
	reClock = regexp.MustCompile(`^(\d{1,2})[:.](\d{2})(am|pm|a|p)?$`)
	reH     = regexp.MustCompile(`^(\d{1,2})h(\d{2})?$`)
	reAmPm  = regexp.MustCompile(`^(\d{1,2})(am|pm)$`)
	reOrd   = regexp.MustCompile(`^(\d{1,2})(st|nd|rd|th|º|ª)?$`)
	reYMD   = regexp.MustCompile(`^(\d{4})-(\d{1,2})-(\d{1,2})$`)
	reDM    = regexp.MustCompile(`^(\d{1,2})[/-](\d{1,2})(?:[/-](\d{2,4}))?$`)
	reUnit  = regexp.MustCompile(`^(\d{1,3})(mins?|m|secs?|s|hrs?|h)$`)
)

type unit int

const (
	uNone unit = iota
	uSec
	uMin
	uHour
	uDay
	uWeek
	uMonth
)

func unitOf(w string) unit {
	switch w {
	case "second", "seconds", "sec", "secs", "s", "segundo", "segundos", "seg":
		return uSec
	case "minute", "minutes", "min", "mins", "m", "minuto", "minutos":
		return uMin
	case "hour", "hours", "h", "hr", "hrs", "hora", "horas":
		return uHour
	case "day", "days", "dia", "dias":
		return uDay
	case "week", "weeks", "semana", "semanas":
		return uWeek
	case "month", "months", "mes", "meses":
		return uMonth
	}
	return uNone
}

type reader struct {
	t []Token
}

func (r *reader) low(i int) string {
	if i < 0 || i >= len(r.t) {
		return ""
	}
	return r.t[i].Low
}

// number reads a count at i: figures, a word, "twenty five", "vinte e cinco".
func (r *reader) number(i int) (n, used int) {
	w := r.low(i)
	if w == "" {
		return 0, 0
	}
	if v, err := strconv.Atoi(w); err == nil && len(w) <= 4 {
		return v, 1
	}
	v, ok := numWords[w]
	if !ok {
		return 0, 0
	}
	if v >= 20 && v%10 == 0 {
		if u, ok := numWords[r.low(i+1)]; ok && u < 10 && r.low(i+1) != "a" && r.low(i+1) != "an" {
			return v + u, 2
		}
		if r.low(i+1) == "e" {
			if u, ok := numWords[r.low(i+2)]; ok && u < 10 {
				return v + u, 3
			}
		}
	}
	return v, 1
}

// span reads a length of time at i: "20 minutes", "an hour and a half",
// "half an hour", "1h30", "meia hora", "um quarto de hora", "45m".
func (r *reader) span(i int) (secs, used int, u unit) {
	w := r.low(i)
	if m := reH.FindStringSubmatch(w); m != nil && m[2] != "" { // 1h30
		h, _ := strconv.Atoi(m[1])
		mi, _ := strconv.Atoi(m[2])
		return h*3600 + mi*60, 1, uHour
	}
	if m := reUnit.FindStringSubmatch(w); m != nil { // 45m, 20min, 8h
		n, _ := strconv.Atoi(m[1])
		u := unitOf(m[2])
		return n * map[unit]int{uSec: 1, uMin: 60, uHour: 3600}[u], 1, u
	}
	// half an hour, meia hora, um quarto de hora, a quarter of an hour
	switch {
	case w == "half" && (r.low(i+1) == "an" || r.low(i+1) == "a") && r.low(i+2) == "hour":
		return 1800, 3, uMin
	case w == "meia" && r.low(i+1) == "hora":
		return 1800, 2, uMin
	case (w == "um" || w == "a") && (r.low(i+1) == "quarto" || r.low(i+1) == "quarter") && (r.low(i+2) == "de" || r.low(i+2) == "of"):
		if r.low(i+3) == "hora" {
			return 900, 4, uMin
		}
		if r.low(i+3) == "an" && r.low(i+4) == "hour" {
			return 900, 5, uMin
		}
	}
	n, k := r.number(i)
	if k == 0 {
		return 0, 0, uNone
	}
	// "25 minute", "3-minute"
	u = unitOf(r.low(i + k))
	if u == uNone {
		return 0, 0, uNone
	}
	used = k + 1
	switch u {
	case uSec:
		secs = n
	case uMin:
		secs = n * 60
	case uHour:
		secs = n * 3600
		// "and a half", "e meia", "and 20 minutes", "e 20 minutos"
		a := r.low(i + used)
		if a == "and" || a == "e" {
			switch {
			case r.low(i+used+1) == "meia":
				secs += 1800
				used += 2
			case r.low(i+used+1) == "a" && r.low(i+used+2) == "half":
				secs += 1800
				used += 3
			default:
				if m, k2 := r.number(i + used + 1); k2 > 0 && unitOf(r.low(i+used+1+k2)) == uMin {
					secs += m * 60
					used += 2 + k2
				}
			}
		} else if m, k2 := r.number(i + used); k2 > 0 && unitOf(r.low(i+used+k2)) == uMin { // "1 hour 30 minutes"
			secs += m * 60
			used += k2 + 1
		}
	case uDay:
		secs = n * 86400
	case uWeek:
		secs = n * 7 * 86400
	case uMonth:
		secs = n * 30 * 86400
	}
	return secs, used, u
}

// ParseDur reads how long: seconds, and whether anything was understood.
func ParseDur(words string) (int, bool) {
	r := &reader{t: Tokens(words)}
	total, any := 0, false
	for i := 0; i < len(r.t); {
		if s, k, _ := r.span(i); k > 0 {
			total += s
			any = true
			i += k
			continue
		}
		i++
	}
	if !any { // a bare number is minutes, as in "timer 10"
		if len(r.t) == 1 {
			if n, k := r.number(0); k == 1 && n > 0 {
				return n * 60, true
			}
		}
		return 0, false
	}
	return total, total > 0
}

func ymd(t time.Time) string { return t.Format("2006-01-02") }

// nextDay gives the next time a day of a month comes, with no year said
// (zero when there is no such day, as the 31st of June).
func nextDay(now time.Time, month, day int) time.Time {
	today := time.Date(now.Year(), now.Month(), now.Day(), 0, 0, 0, 0, now.Location())
	for y := now.Year(); y <= now.Year()+1; y++ {
		d := time.Date(y, time.Month(month), day, 0, 0, 0, 0, now.Location())
		if d.Day() != day {
			continue
		}
		if !d.Before(today) {
			return d
		}
	}
	return time.Time{}
}

// ParseWhen reads a day and a time from the words that say when.
func ParseWhen(words string, now time.Time, opt WhenOpt) (When, bool) {
	r := &reader{t: Tokens(words)}
	today := time.Date(now.Year(), now.Month(), now.Day(), 0, 0, 0, 0, now.Location())
	var date time.Time
	hour, min := -1, 0
	part := "" // am, pm, morning, afternoon, evening, night
	rel := 0   // seconds from now ("in 20 minutes")
	seen := false
	on := func(n int) { date = today.AddDate(0, 0, n); seen = true }
	partOf := func(w string) string {
		switch w {
		case "am", "morning", "manha", "madrugada":
			return "morning"
		case "afternoon", "tarde":
			return "afternoon"
		case "evening":
			return "evening"
		case "pm":
			return "pm"
		case "night", "noite":
			return "night"
		}
		return ""
	}
	setHour := func(h, m int) bool {
		if h < 0 || h > 24 || m < 0 || m > 59 {
			return false
		}
		hour, min, seen = h%24, m, true
		return true
	}
	n := len(r.t)
	for i := 0; i < n; {
		w := r.low(i)
		w1, w2 := r.low(i+1), r.low(i+2)
		// ---- from now: "in 20 minutes", "daqui a 2 horas", "in a week"
		if w == "in" || w == "daqui" && w1 == "a" {
			j := i + 1
			if w == "daqui" {
				j = i + 2
			}
			if s, k, u := r.span(j); k > 0 {
				switch u {
				case uDay, uWeek:
					on(s / 86400)
				case uMonth:
					date, seen = today.AddDate(0, s/(30*86400), 0), true
				default:
					rel += s
					seen = true
				}
				i = j + k
				continue
			}
			// "in the morning", "in the evening"
			if w == "in" && w1 == "the" && partOf(w2) != "" {
				part, seen = partOf(w2), true
				i += 3
				continue
			}
		}
		// ---- days
		switch {
		case w == "today" || w == "hoje":
			on(0)
			i++
			continue
		case w == "tonight":
			on(0)
			part = "night"
			i++
			continue
		case w == "after" && w1 == "tomorrow", w == "depois" && w1 == "de" && w2 == "amanha":
			on(2)
			if w == "depois" {
				i += 3
			} else {
				i += 2
			}
			continue
		case w == "tomorrow" || w == "tmr" || w == "tmrw" || w == "amanha":
			on(1)
			i++
			continue
		case (w == "next" || w == "proxima" || w == "proximo") && w1 != "":
			if wd, ok := weekdays[w1]; ok {
				if w == "next" { // the one of the week after this, as Find reads it
					first := opt.WeekStart % 7
					on(7 - (int(today.Weekday())-first+7)%7 + (wd-first+7)%7)
				} else { // "na próxima sexta": the one that comes
					on((wd-int(today.Weekday())+6)%7 + 1)
				}
				i += 2
				if r.low(i) == "feira" {
					i++
				}
				continue
			}
			if unitOf(w1) == uWeek {
				on(7)
				i += 2
				continue
			}
			if unitOf(w1) == uMonth {
				date, seen = today.AddDate(0, 1, 0), true
				i += 2
				continue
			}
		case w == "para" && w1 == "a" && w2 == "semana": // "para a semana": next week
			on(7)
			i += 3
			continue
		case w == "semana" && w1 == "que" && w2 == "vem":
			on(7)
			i += 3
			continue
		case w == "weekend" || w == "fim" && w1 == "de" && w2 == "semana":
			on((6 - int(today.Weekday()) + 7) % 7)
			if w == "fim" {
				i += 3
			} else {
				i++
			}
			continue
		}
		// a day's name: the next one, 1 to 7 days on ("a segunda semana" is no day)
		if wd, ok := weekdays[w]; ok && unitOf(w1) == uNone {
			on((wd-int(today.Weekday())+6)%7 + 1)
			i++
			if r.low(i) == "feira" {
				i++
			}
			continue
		}
		// a month with its day: "3 march", "march 3rd", "3 de marco"
		if m := reOrd.FindStringSubmatch(w); m != nil {
			d, _ := strconv.Atoi(m[1])
			j := i + 1
			if r.low(j) == "de" || r.low(j) == "of" {
				j++
			}
			if mo, ok := months[r.low(j)]; ok && d >= 1 && d <= 31 {
				if t := nextDay(now, mo, d); !t.IsZero() {
					date, seen = t, true
				}
				i = j + 1
				if y, err := strconv.Atoi(r.low(i)); err == nil && y > 2000 && y < 2200 { // "3 March 2027"
					date = time.Date(y, time.Month(mo), d, 0, 0, 0, 0, now.Location())
					i++
				}
				continue
			}
		}
		if mo, ok := months[w]; ok { // ("may" and "mar" are words too: only with a day)
			if m := reOrd.FindStringSubmatch(w1); m != nil {
				d, _ := strconv.Atoi(m[1])
				if d >= 1 && d <= 31 {
					if t := nextDay(now, mo, d); !t.IsZero() {
						date, seen = t, true
					}
					i += 2
					continue
				}
			}
		}
		// "the 14th", "dia 14", "on the 3rd"
		if (w == "the" || w == "dia") && reOrd.MatchString(w1) && (w == "dia" || r.t[i+1].Shape == "o") {
			d, _ := strconv.Atoi(reOrd.FindStringSubmatch(w1)[1])
			if d >= 1 && d <= 31 {
				t := time.Date(today.Year(), today.Month(), d, 0, 0, 0, 0, now.Location())
				for k := 0; k < 12 && (t.Before(today) || t.Day() != d); k++ {
					t = time.Date(today.Year(), today.Month()+time.Month(k+1), d, 0, 0, 0, 0, now.Location())
				}
				if t.Day() == d {
					date, seen = t, true
				}
				i += 2
				continue
			}
		}
		if m := reYMD.FindStringSubmatch(w); m != nil {
			y, _ := strconv.Atoi(m[1])
			mo, _ := strconv.Atoi(m[2])
			d, _ := strconv.Atoi(m[3])
			if t := time.Date(y, time.Month(mo), d, 0, 0, 0, 0, now.Location()); t.Day() == d && mo >= 1 && mo <= 12 {
				date, seen = t, true
			}
			i++
			continue
		}
		if m := reDM.FindStringSubmatch(w); m != nil && r.t[i].Shape == "d" { // day/month, as it is written here
			d, _ := strconv.Atoi(m[1])
			mo, _ := strconv.Atoi(m[2])
			if d >= 1 && d <= 31 && mo >= 1 && mo <= 12 {
				if m[3] != "" {
					y, _ := strconv.Atoi(m[3])
					if y < 100 {
						y += 2000
					}
					date, seen = time.Date(y, time.Month(mo), d, 0, 0, 0, 0, now.Location()), true
				} else if t := nextDay(now, mo, d); !t.IsZero() {
					date, seen = t, true
				}
			}
			i++
			continue
		}
		// ---- times
		switch {
		case w == "noon" || w == "midday" || w == "meio" && w1 == "dia":
			setHour(12, 0)
			part = "said"
			if w == "meio" {
				i++
			}
			i++
			continue
		case w == "midnight" || w == "meia" && w1 == "noite":
			setHour(0, 0)
			part = "said"
			if w == "meia" {
				i++
			}
			i++
			continue
		case (w == "half" || w == "quarter") && (w1 == "past" || w1 == "to"):
			if h, k := r.number(i + 2); k > 0 && h >= 1 && h <= 12 {
				switch {
				case w == "half":
					setHour(h, 30)
				case w1 == "past":
					setHour(h, 15)
				default:
					setHour((h+23)%24, 45)
				}
				i += 2 + k
				continue
			}
		}
		if m := reClock.FindStringSubmatch(w); m != nil {
			h, _ := strconv.Atoi(m[1])
			mi, _ := strconv.Atoi(m[2])
			if setHour(h, mi) {
				if m[3] != "" {
					part = map[string]string{"a": "morning", "am": "morning", "p": "pm", "pm": "pm"}[m[3]]
				} else if h > 12 || h == 0 {
					part = "said"
				}
			}
			i++
			continue
		}
		if m := reH.FindStringSubmatch(w); m != nil { // 15h, 8h30
			h, _ := strconv.Atoi(m[1])
			mi := 0
			if m[2] != "" {
				mi, _ = strconv.Atoi(m[2])
			}
			if setHour(h, mi) && (h > 12 || h == 0) {
				part = "said"
			}
			i++
			continue
		}
		if m := reAmPm.FindStringSubmatch(w); m != nil { // 8pm
			h, _ := strconv.Atoi(m[1])
			if setHour(h, 0) {
				part = partOf(m[2])
			}
			i++
			continue
		}
		// a bare hour, where one is expected: "at 8", "às 8", "8 o'clock",
		// "8 horas", "8 pm", "8 e meia", "8 da manhã", "for 7", "friday 10"
		if h, k := r.number(i); k > 0 && h >= 0 && h <= 24 && w != "a" && w != "an" && w != "um" {
			before, after, after2 := r.low(i-1), r.low(i+k), r.low(i+k+1)
			figure := r.t[i].Shape == "9"
			cue := false
			switch u := unitOf(after); {
			case u == uSec || u == uMin || u == uDay || u == uWeek || u == uMonth: // "8 minutes" is no hour
			case w == "uma" && before != "a": // "uma" is an hour only in "à uma"
			case before == "at" || before == "as" || before == "a" || before == "pelas":
				cue = true
			case after == "o'clock" || after == "horas" || after == "hora" || after == "am" || after == "pm":
				cue = true
			case after == "e" && (after2 == "meia" || after2 == "um" && r.low(i+k+2) == "quarto"):
				cue = true
			case (after == "da" || after == "de") && partOf(after2) != "":
				cue = true
			case after == "in" && after2 == "the" && partOf(r.low(i+k+2)) != "":
				cue = true
			case (before == "for" || before == "by") && figure && after == "": // "an alarm for 7"
				cue = true
			case seen && hour < 0 && figure && i == n-1 && h >= 1 && before != "dia" && before != "the": // "tomorrow 7", "friday 10"
				cue = true
			}
			if cue {
				mi, j := 0, i+k
				if a := r.low(j); a == "o'clock" || a == "horas" || a == "hora" {
					j++
				}
				switch {
				case r.low(j) == "e" && r.low(j+1) == "meia":
					mi, j = 30, j+2
				case r.low(j) == "e" && r.low(j+1) == "um" && r.low(j+2) == "quarto":
					mi, j = 15, j+3
				case r.low(j) == "e":
					if m2, k2 := r.number(j + 1); k2 > 0 && m2 > 0 && m2 < 60 {
						mi, j = m2, j+1+k2
					}
				}
				if setHour(h, mi) {
					if h > 12 || h == 0 {
						part = "said"
					}
					// "8 pm", "8 da manhã", "6 in the evening"
					switch {
					case r.low(j) == "am" || r.low(j) == "pm":
						part, j = partOf(r.low(j)), j+1
					case (r.low(j) == "da" || r.low(j) == "de") && partOf(r.low(j+1)) != "":
						part, j = partOf(r.low(j+1)), j+2
					case r.low(j) == "in" && r.low(j+1) == "the" && partOf(r.low(j+2)) != "":
						part, j = partOf(r.low(j+2)), j+3
					}
					i = j
					continue
				}
			}
		}
		// a part of the day on its own: "tomorrow morning", "logo à noite", "this evening"
		if p := partOf(w); p != "" && w != "am" && w != "pm" {
			if part == "" || part == "said" && hour < 0 {
				part = p
			}
			seen = true
			if date.IsZero() && (r.low(i-1) == "this" || r.low(i-1) == "esta" || r.low(i-1) == "logo" || r.low(i-2) == "logo") {
				on(0)
			}
			i++
			continue
		}
		i++
	}
	if !seen {
		return When{}, false
	}
	var out When
	if rel > 0 && hour < 0 {
		t := now.Add(time.Duration(rel) * time.Second)
		return When{Date: ymd(t), Time: t.Format("15:04")}, true
	}
	if hour >= 0 {
		switch part {
		case "pm", "afternoon", "evening":
			if hour < 12 {
				hour += 12
			}
		case "night":
			if hour >= 5 && hour < 12 {
				hour += 12
			}
		case "morning":
			if hour == 12 {
				hour = 0
			}
		case "":
			if !opt.Early && hour >= 1 && hour <= 6 {
				hour += 12
			}
		}
		out.Time = pad2(hour) + ":" + pad2(min)
	} else {
		switch part {
		case "morning":
			out.Time = "09:00"
		case "afternoon":
			out.Time = "15:00"
		case "evening":
			out.Time = "19:00"
		case "night":
			out.Time = "21:00"
		}
	}
	switch {
	case !date.IsZero():
		out.Date, out.DaySaid = ymd(date), true
	case out.Time != "":
		// today, or tomorrow when that time has gone
		if out.Time > now.Format("15:04") {
			out.Date = ymd(today)
		} else {
			out.Date = ymd(today.AddDate(0, 0, 1))
		}
	default:
		return When{}, false
	}
	return out, true
}

func pad2(n int) string {
	if n < 10 {
		return "0" + strconv.Itoa(n)
	}
	return strconv.Itoa(n)
}

// Words gives a When as a person reads it, for the row that asks before
// anything is done: "Sun 27 Dec, 08:00".
func (w When) Words() string {
	t, err := time.Parse("2006-01-02", w.Date)
	if err != nil {
		return strings.TrimSpace(w.Time)
	}
	s := t.Format("Mon 2 Jan")
	if w.Time != "" {
		s += ", " + w.Time
	}
	return s
}
