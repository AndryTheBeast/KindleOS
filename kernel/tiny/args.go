package tiny

import "strings"

// For the kinds of request that set something, the models say which kind it
// is; what it is to be set to is read off a few words, by rule: a model that
// guessed "on" for "off" would be worse than none.

var (
	themeDark     = words("dark night black ink nighttime escuro escura noite preto preta noturno nocturno")
	themeContrast = words("contrast contraste")
	themePaper    = words("light day white bright paper normal daytime claro clara dia branco branca papel")

	wordsOff = words("off offline disconnect disable disabled kill stop desliga desligar desligado desligue desativa desativar desativado desconecta desconectar corta cortar sem apaga apagar apagado apague")
	wordsOn  = words("on online connect enable enabled liga ligar ligado ligue ativa ativar ativado activa activar conecta conectar acende acender acenda")

	lightUp   = words("brighter up more increase raise higher brighten mais aumenta aumentar aumente sobe subir suba forte")
	lightDown = words("dimmer dim down less lower decrease reduce darker menos baixa baixar baixe diminui diminuir diminua reduz reduzir reduza fraca fraco")
	lightMax  = words("max maximum full fully brightest highest maximo maxima toda todo")
	lightMin  = words("min minimum lowest dimmest minimo minima")
)

// Arg says what a request of the kind theme, wifi or light asks for:
//
//	theme  dark, paper, contrast
//	wifi   on, off
//	light  up, down, off, max, min, on, a level ("8") or a share ("40%")
//
// and "" when the words don't say.
func Arg(intent, text string) string {
	toks := Tokens(text)
	has := func(set map[string]bool) bool {
		for _, t := range toks {
			if set[t.Low] {
				return true
			}
		}
		return false
	}
	switch intent {
	case "theme":
		switch {
		case has(themeContrast):
			return "contrast"
		case has(themeDark):
			return "dark"
		case has(themePaper):
			return "paper"
		}
	case "wifi":
		// ("turn off" and "turn on" both have "turn": off is looked for first,
		// and "offline" before "on")
		switch {
		case has(wordsOff) || strings.Contains(" "+Fold(text)+" ", " modo de aviao ") || strings.Contains(Fold(text), "airplane") || strings.Contains(Fold(text), "aeroplane"):
			return "off"
		case has(wordsOn):
			return "on"
		}
	case "light":
		for _, t := range toks {
			switch t.Shape {
			case "%":
				return strings.TrimSpace(strings.ReplaceAll(t.Low, " ", ""))
			case "9":
				return t.Low
			}
		}
		switch {
		case has(lightMax):
			return "max"
		case has(lightMin):
			return "min"
		case has(lightUp):
			return "up"
		case has(lightDown):
			return "down"
		case has(wordsOff):
			return "off"
		case has(wordsOn):
			return "on"
		}
	}
	return ""
}
