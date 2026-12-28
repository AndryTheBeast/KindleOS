package tiny

import "testing"

func TestArg(t *testing.T) {
	for _, c := range []struct{ intent, text, want string }{
		{"theme", "switch to dark mode", "dark"},
		{"theme", "go back to the light theme", "paper"},
		{"theme", "can you turn on high contrast", "contrast"},
		{"theme", "muda para o modo escuro", "dark"},
		{"theme", "põe o tema claro", "paper"},
		{"theme", "alto contraste por favor", "contrast"},
		{"theme", "night mode", "dark"},
		{"theme", "change the theme", ""},
		{"wifi", "turn off the wifi", "off"},
		{"wifi", "switch wi-fi on please", "on"},
		{"wifi", "go offline", "off"},
		{"wifi", "desliga o wifi", "off"},
		{"wifi", "liga o wi-fi", "on"},
		{"wifi", "modo de avião", "off"},
		{"wifi", "airplane mode", "off"},
		{"wifi", "connect to the wifi", "on"},
		{"wifi", "wifi", ""},
		{"light", "make the screen a bit brighter", "up"},
		{"light", "turn the brightness down", "down"},
		{"light", "set brightness to 40%", "40%"},
		{"light", "light 8", "8"},
		{"light", "luz no máximo", "max"},
		{"light", "apaga a luz", "off"},
		{"light", "mais luz", "up"},
		{"light", "baixa o brilho", "down"},
		{"light", "turn the light on", "on"},
		{"light", "light off", "off"},
		{"light", "dimmest light", "min"},
		{"light", "the light", ""},
		{"timer", "turn it off", ""}, // (only for the kinds that set something)
		{"light", "", ""},
	} {
		if got := Arg(c.intent, c.text); got != c.want {
			t.Errorf("%s, %q: %q, not %q", c.intent, c.text, got, c.want)
		}
	}
}

func TestTidy(t *testing.T) {
	for in, want := range map[string]string{
		"send the tax form by": "send the tax form", "the parcel": "the parcel", "lunch with Carla on": "lunch with Carla",
		"comprar pão para": "comprar pão", "call mum at,": "call mum", "by": "by", "": "", "pay the bill until and": "pay the bill",
		"what=40%": "what=40%", "ir ao banco antes de": "ir ao banco",
	} {
		if got := tidy(in); got != want {
			t.Errorf("%q: %q, not %q", in, got, want)
		}
	}
}
