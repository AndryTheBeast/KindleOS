package tiny

import (
	"testing"
	"time"
)

// A Saturday evening: 26 December 2026, 20:00.
var whenNow = time.Date(2026, 12, 26, 20, 0, 0, 0, time.UTC)

func TestParseWhen(t *testing.T) {
	for _, c := range []struct {
		words string
		early bool
		date  string
		time  string
	}{
		// English
		{"tomorrow", false, "2026-12-27", ""},
		{"tomorrow morning", false, "2026-12-27", "09:00"},
		{"tomorrow at 8", false, "2026-12-27", "08:00"},
		{"at 8 tomorrow", false, "2026-12-27", "08:00"},
		{"today", false, "2026-12-26", ""},
		{"later today", false, "2026-12-26", ""},
		{"tonight", false, "2026-12-26", "21:00"},
		{"on friday", false, "2027-01-01", ""},
		{"on saturday", false, "2027-01-02", ""}, // today's name: a week on
		{"next friday", false, "2027-01-01", ""},
		{"next monday at 11", false, "2026-12-28", "11:00"},
		{"thursday at 3pm", false, "2026-12-31", "15:00"},
		{"on the 14th at 1", false, "2027-01-14", "13:00"},
		{"on 3 March at 7:15", false, "2027-03-03", "07:15"},
		{"March 3rd", false, "2027-03-03", ""},
		{"12 march 6pm", false, "2027-03-12", "18:00"},
		{"on 20 June", false, "2027-06-20", ""},
		{"3 March 2028", false, "2028-03-03", ""},
		{"in 20 minutes", false, "2026-12-26", "20:20"},
		{"in 2 hours", false, "2026-12-26", "22:00"},
		{"in an hour", false, "2026-12-26", "21:00"},
		{"in half an hour", false, "2026-12-26", "20:30"},
		{"in 5 hours", false, "2026-12-27", "01:00"}, // over midnight
		{"in 3 days", false, "2026-12-29", ""},
		{"in a week", false, "2027-01-02", ""},
		{"in two weeks", false, "2027-01-09", ""},
		{"next week", false, "2027-01-02", ""},
		{"next month", false, "2027-01-26", ""},
		{"the day after tomorrow", false, "2026-12-28", ""},
		{"this evening", false, "2026-12-26", "19:00"},
		{"this afternoon", false, "2026-12-26", "15:00"},
		{"at noon", false, "2026-12-27", "12:00"}, // gone today: tomorrow
		{"at midnight", false, "2026-12-27", "00:00"},
		{"at half past six", true, "2026-12-27", "06:30"},
		{"at half past six", false, "2026-12-27", "18:30"},
		{"quarter to 7", true, "2026-12-27", "06:45"},
		{"quarter past 9", false, "2026-12-27", "09:15"},
		{"at 6:45 tomorrow", true, "2026-12-27", "06:45"},
		{"7am", false, "2026-12-27", "07:00"},
		{"for 7", true, "2026-12-27", "07:00"},
		{"at 5 on saturday", true, "2027-01-02", "05:00"},
		{"at 5 on saturday", false, "2027-01-02", "17:00"},
		{"at 9:30", false, "2026-12-27", "09:30"},
		{"at 21:30", false, "2026-12-26", "21:30"}, // still to come today
		{"sunday 10am", false, "2026-12-27", "10:00"},
		{"friday 10", false, "2027-01-01", "10:00"},
		{"6 in the evening", false, "2026-12-27", "18:00"},
		{"at 8 pm", false, "2026-12-27", "20:00"},
		{"at 8 o'clock", false, "2026-12-27", "08:00"},
		{"at 12", false, "2026-12-27", "12:00"},
		{"2026-12-31", false, "2026-12-31", ""},
		{"31/12", false, "2026-12-31", ""},
		{"1/2", false, "2027-02-01", ""}, // the day first, as here
		{"on wednesday at 6pm", false, "2026-12-30", "18:00"},
		{"by saturday", false, "2027-01-02", ""},
		{"before the 15th", false, "2027-01-15", ""},
		{"this weekend", false, "2026-12-26", ""},
		{"at six", true, "2026-12-27", "06:00"},
		// Portuguese
		{"amanhã", false, "2026-12-27", ""},
		{"amanha de manha", false, "2026-12-27", "09:00"},
		{"amanhã às 8", false, "2026-12-27", "08:00"},
		{"hoje", false, "2026-12-26", ""},
		{"logo à noite", false, "2026-12-26", "21:00"},
		{"esta noite", false, "2026-12-26", "21:00"},
		{"esta tarde", false, "2026-12-26", "15:00"},
		{"na sexta", false, "2027-01-01", ""},
		{"na sexta-feira às 10", false, "2027-01-01", "10:00"},
		{"no sábado", false, "2027-01-02", ""},
		{"na próxima terça à noite", false, "2026-12-29", "21:00"},
		{"quinta às 15h", false, "2026-12-31", "15:00"},
		{"dia 14 às 13h", false, "2027-01-14", "13:00"},
		{"a 3 de março às 7:15", false, "2027-03-03", "07:15"},
		{"12 de março 18h", false, "2027-03-12", "18:00"},
		{"a 20 de junho", false, "2027-06-20", ""},
		{"daqui a 20 minutos", false, "2026-12-26", "20:20"},
		{"daqui a 2 horas", false, "2026-12-26", "22:00"},
		{"daqui a meia hora", false, "2026-12-26", "20:30"},
		{"daqui a 3 dias", false, "2026-12-29", ""},
		{"daqui a uma semana", false, "2027-01-02", ""},
		{"para a semana", false, "2027-01-02", ""},
		{"na próxima semana", false, "2027-01-02", ""},
		{"a semana que vem", false, "2027-01-02", ""},
		{"depois de amanhã", false, "2026-12-28", ""},
		{"ao meio-dia", false, "2026-12-27", "12:00"},
		{"à meia-noite", false, "2026-12-27", "00:00"},
		{"às seis e meia", true, "2026-12-27", "06:30"},
		{"às 8 e um quarto", false, "2026-12-27", "08:15"},
		{"às 8 da noite", false, "2026-12-27", "20:00"},
		{"às 9 da manhã", false, "2026-12-27", "09:00"},
		{"às 5 no sábado", true, "2027-01-02", "05:00"},
		{"às 5 no sábado", false, "2027-01-02", "17:00"},
		{"às 7h", false, "2026-12-27", "07:00"},
		{"as 7h", false, "2026-12-27", "07:00"},
		{"às 6:45 amanhã", true, "2026-12-27", "06:45"},
		{"às 18h", false, "2026-12-27", "18:00"},
		{"8h30", false, "2026-12-27", "08:30"},
		{"no domingo às 5", false, "2026-12-27", "17:00"},
		{"no dia 12", false, "2027-01-12", ""},
		{"antes do dia 15", false, "2027-01-15", ""},
		{"até sexta", false, "2027-01-01", ""},
		{"este fim de semana", false, "2026-12-26", ""},
		{"à uma", false, "2026-12-27", "13:00"},
		{"às 10 horas", false, "2026-12-27", "10:00"},
		{"segunda às 9:30", false, "2026-12-28", "09:30"},
	} {
		got, ok := ParseWhen(c.words, whenNow, WhenOpt{Early: c.early, WeekStart: 1})
		if !ok || got.Date != c.date || got.Time != c.time {
			t.Errorf("%q (early %v): %s %s (understood %v), not %s %s", c.words, c.early, got.Date, got.Time, ok, c.date, c.time)
		}
	}
	// what says no day and no time
	for _, w := range []string{"", "soon", "the plumber", "8 minutes", "um dia", "a week", "may", "mar", "segunda semana"} {
		if got, ok := ParseWhen(w, whenNow, WhenOpt{}); ok {
			t.Errorf("%q was read as %s %s", w, got.Date, got.Time)
		}
	}
	// a day that does not exist is not made up
	if got, ok := ParseWhen("31 June", whenNow, WhenOpt{}); ok {
		t.Errorf("31 June was read as %s", got.Date)
	}
	if got, _ := ParseWhen("2027-02-30", whenNow, WhenOpt{}); got.Date != "" {
		t.Errorf("30 February was read as %s", got.Date)
	}
	// the week's first day changes "next friday" (on a Saturday: with Sunday first, next week begins tomorrow)
	if got, _ := ParseWhen("next friday", whenNow, WhenOpt{WeekStart: 0}); got.Date != "2027-01-01" {
		t.Errorf("next friday, weeks from Sunday: %s", got.Date)
	}
	if got, _ := ParseWhen("next sunday", whenNow, WhenOpt{WeekStart: 0}); got.Date != "2026-12-27" {
		t.Errorf("next sunday, weeks from Sunday: %s", got.Date)
	}
	if got, _ := ParseWhen("next sunday", whenNow, WhenOpt{WeekStart: 1}); got.Date != "2027-01-03" {
		t.Errorf("next sunday, weeks from Monday: %s", got.Date)
	}
	if w := (When{Date: "2026-12-27", Time: "08:00"}).Words(); w != "Sun 27 Dec, 08:00" {
		t.Errorf("words: %q", w)
	}
}

func TestParseDur(t *testing.T) {
	for words, want := range map[string]int{
		"12 minutes": 720, "an hour and a half": 5400, "half an hour": 1800, "1h30": 5400, "90 seconds": 90, "45 min": 2700,
		"ten minutes": 600, "uma hora e meia": 5400, "meia hora": 1800, "um quarto de hora": 900, "25 minute": 1500, "two hours": 7200,
		"20m": 1200, "3 minutos": 180, "1 hour 30 minutes": 5400, "duas horas": 7200, "vinte e cinco minutos": 1500,
		"twenty five minutes": 1500, "10": 600, "an hour": 3600, "a minute": 60, "uma hora": 3600, "2 hours and 15 minutes": 8100,
		"30 segundos": 30, "8h": 28800, "a quarter of an hour": 900, "2 horas e 20 minutos": 8400, "for 7 minutes": 420,
	} {
		if got, ok := ParseDur(words); !ok || got != want {
			t.Errorf("%q: %d s (understood %v), not %d", words, got, ok, want)
		}
	}
	for _, w := range []string{"", "soon", "the eggs", "tomorrow", "0 minutes"} {
		if got, ok := ParseDur(w); ok {
			t.Errorf("%q was read as %d s", w, got)
		}
	}
}
