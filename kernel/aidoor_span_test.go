package main

import (
	"testing"
	"time"

	"github.com/AndryTheBeast/KindleOS/kernel/tiny"
)

// What a message says of an event beyond its day and its start. The first line
// is the user's own sentence of 28 Dec 2026 (typed on the Kindle; the place is
// a made-up one here): it was added as one hour from 8:30, without its place.
func TestToolSpan(t *testing.T) {
	now := time.Date(2026, 12, 28, 20, 0, 0, 0, time.UTC)
	for _, c := range []struct{ text, from, to string }{
		{"Can you add a new event fo tomorrow between 8:30 and 19:30... Name it work and its located at Lamp Works, Harbour Row", "08:30", "19:30"},
		{"You set the time wrong its from 08:30 to 19:30", "08:30", "19:30"},
		{"Add an event tomorrow from 9 to 5: work", "09:00", "17:00"},
		{"Meeting tomorrow 9am to 5pm", "09:00", "17:00"},
		{"Meeting tomorrow 9am-11am", "09:00", "11:00"},
		{"Create an event tomorrow 8:30-19:30: work", "08:30", "19:30"},
		{"Create an event tomorrow 8:30 – 19:30: work", "08:30", "19:30"},
		{"Dinner on Friday from 8pm to 10pm", "20:00", "22:00"},
		{"Dinner on Friday from 8 to 10pm", "20:00", "22:00"},
		{"Lunch tomorrow from 1 to 2", "13:00", "14:00"},
		{"Class tomorrow between 11 and 1", "11:00", "13:00"},
		{"Work tomorrow at 8:30 until 19:30", "08:30", "19:30"},
		{"Work tomorrow at 9 till 5", "09:00", "17:00"},
		{"Dinner on Friday at 8pm for two hours", "20:00", "22:00"},
		{"Dentist tomorrow at 10 for 45 minutes", "10:00", "10:45"},
		{"Dentist tomorrow at 10 for half an hour", "10:00", "10:30"},
		{"Walk tomorrow at 10 for an hour and a half", "10:00", "11:30"},
		{"Marca trabalho amanhã das 9 às 17", "09:00", "17:00"},
		{"Marca trabalho amanhã das 8:30 às 19:30", "08:30", "19:30"},
		{"Marca trabalho amanhã das 9h às 17h30", "09:00", "17:30"},
		{"Reunião amanhã às 10 até às 11:30", "10:00", "11:30"},
		{"Jantar na sexta às 20h durante duas horas", "20:00", "22:00"},
		{"Can you add an event tomorrow from 7:30 to 19:30", "07:30", "19:30"},
		{"Dinner tomorrow at 8 until 10pm", "20:00", "22:00"},
		{"Fair tomorrow at 8am until 10pm", "08:00", "22:00"},
		{"Trabalho amanhã às 9 até às 17", "09:00", "17:00"},
		{"Late shift tomorrow from 22:00 to 06:00", "22:00", "23:59"},
		{"Party on Friday from 9pm to 2am", "21:00", "23:59"},
		// no end is named
		{"Create an event on my Kindle for tomorrow at 10: dentist", "", ""},
		{"Create an event called Dinner with Ana on Friday at 8pm", "", ""},
		{"Meeting on 3-1 at 15:30", "", ""},
		{"Meeting on 12.01 at 15:30", "", ""},
		{"Meeting with 2 to 3 people tomorrow at 10", "", ""},
		{"Dinner for two tomorrow at 20:00", "", ""},
		{"Dinner for 4 tomorrow at 20:00", "", ""},
		{"Remind me for 3 days", "", ""},
		{"An event tomorrow", "", ""},
		// an end that is no end
		{"Work tomorrow from 25:00 to 26:00", "", ""},
		{"", "", ""},
	} {
		from, to, ok := toolSpan(c.text, func(s string) string {
			w, _ := tiny.ParseWhen(s, now, tiny.WhenOpt{WeekStart: 1})
			return w.Time
		})
		if from != c.from || to != c.to || ok != (c.to != "") {
			t.Errorf("%q: %q to %q (%v), wanted %q to %q", c.text, from, to, ok, c.from, c.to)
		}
	}
}

func TestToolNamed(t *testing.T) {
	if got := toolNamed("Can you add an event for tomorrow from 14:00 to 15:30 called Haircut?"); got != "Haircut" {
		t.Errorf("a name at the end of a polite question: %q", got)
	}
	for text, want := range map[string]string{"Add an event tomorrow at 3 pm called Gym with Rui": "Gym with Rui", "Put an event on Friday called Lamp talk at 18:00": "Lamp talk", "I met a man called Rui, add it for tomorrow": ""} {
		if got := toolNamed(text); got != want {
			t.Errorf("%q: %q, not %q", text, got, want)
		}
	}
	for text, want := range map[string]string{
		"Can you add a new event fo tomorrow between 8:30 and 19:30... Name it work and its located at Lamp Works, Harbour Row": "Work",
		"Create an event called Dinner with Ana on Friday at 8pm":                                                               "Dinner with Ana",
		"Add an event tomorrow at 10, call it Dentist":                                                                          "Dentist",
		"Add an event named \"Rock and roll\" tomorrow at 10":                                                                   "Rock and roll",
		"Add an event tomorrow titled “Tea in the garden” at 4":                                                                 "Tea in the garden",
		"Cria um evento chamado Jantar amanhã às 20h":                                                                           "Jantar",
		"Create an event for tomorrow at 10: dentist":                                                                           "",
		"Rename it to Gym":                  "Gym",
		"Change the name to Gym with Rui":   "Gym with Rui",
		"The name should be Gym, not work":  "Gym",
		"Create an event called":            "",
		"Add an event tomorrow, name it 10": "",
		"I was called by Ana, add an event": "",
		"":                                  "",
	} {
		if got := toolNamed(text); got != want {
			t.Errorf("%q: %q, wanted %q", text, got, want)
		}
	}
}

func TestToolPlace(t *testing.T) {
	for text, want := range map[string]string{
		"Can you add a new event fo tomorrow between 8:30 and 19:30... Name it work and its located at Lamp Works, Harbour Row": "Lamp Works, Harbour Row",
		"Add an event tomorrow at 10: dentist, location: 12 Mill Street":                                                        "12 Mill Street",
		"Dinner with Ana on Friday at 8pm at Rosa's":                                                                            "Rosa's",
		"Dinner with Ana at Rosa's on Friday at 8pm":                                                                            "Rosa's",
		"Meeting tomorrow at 10 in the office":                                                                                  "the office",
		"Meeting tomorrow at 10 at the office for two hours":                                                                    "the office",
		"Create an event tomorrow at 10 in Lisbon: conference":                                                                  "Lisbon",
		"Lunch @ Café Lamp tomorrow at 1":                                                                                       "Café Lamp",
		"Jantar na sexta às 20h no restaurante":                                                                                 "restaurante",
		"Consulta amanhã às 10 em Coimbra":                                                                                      "Coimbra",
		"Change the place to Rosa's":                                                                                            "Rosa's",
		"It's at the library":                                                                                                   "the library",
		"Add an event happening at Rosa's tomorrow":                                                                             "Rosa's",
		"Add an event happening in two days: skiing":                                                                            "",
		"Add an event held on Friday: skiing":                                                                                   "",
		// a time, a day or the Kindle's own things are no place
		"Create an event on my Kindle for tomorrow at 10: dentist": "",
		"Create an event at noon tomorrow: lunch":                  "",
		"Create an event in the morning":                           "",
		"Put the dentist in my calendar for Friday at 9":           "",
		"Put the dentist in the Calendar for Friday at 9":          "",
		"Add an event in January":                                  "",
		"Add an event in December: skiing":                         "",
		"Add an event on Friday at 8pm":                            "",
		"Meeting at 10 in two days":                                "",
		"Marca um jantar com a Ana na sexta às 20h":                "",
		"Marca um jantar na Sexta às 20h":                          "",
		"Marca um evento no Calendário para amanhã":                "",
		"": "",
	} {
		if got := toolPlace(text); got != want {
			t.Errorf("%q: %q, wanted %q", text, got, want)
		}
	}
}
