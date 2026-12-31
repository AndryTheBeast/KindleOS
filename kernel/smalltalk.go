package main

// Small talk: what a person says that asks about nothing, "Good morning",
// "I'm tired", "Thank you". The model that fits on a Kindle answers it beside
// the point: "I had a long day" got "I'm glad you're having a great day!" from
// it, and "I'm tired" got "I'm tired.", with each of five instructions (30 Dec
// 2026). So these few are sentences of KindleOS's own, as the companion's
// are, in English and Portuguese. Only a message that is nothing else counts:
// "I'm tired, remind me to call Ana" is a task.
//
// One thing comes before all of it: somebody who speaks of ending their life
// gets a plain word and the way to people, never a small model's sentence.

import (
	"fmt"
	"hash/fnv"
	"regexp"
	"strings"
	"time"
)

type talkKind struct {
	en, pt    *regexp.Regexp
	says, diz []string
}

// talk is a pattern for the whole message, with the small words around it.
func talk(core string) *regexp.Regexp {
	return regexp.MustCompile(`^(?:(?:hi|hello|hey|oh|well|so|please|ola|olha|bem|por favor) )?(?:` + core + `)(?: (?:please|today|tonight|now|again|there|kindle|my friend|friend|por favor|hoje|agora|outra vez|amigo|amiga))*$`)
}

var (
	talkDarkEN = regexp.MustCompile(`\b(?:kill(?:ing)? my ?self|(?:want|wanna) (?:to )?die|(?:wish i (?:was|were)|better off) dead|wish i (?:was|were)(?: ?n ?t| not) (?:here|alive|born)(?: any ?more)?|wish i (?:had|d) never been born|(?:be|are|is) better off without me|(?:want|wish i could|like) (?:to )?(?:disappear|vanish|not wake up|never wake up)(?:$| (?:forever|for good|completely|sometimes|again|any ?more|ever|now|right now|today|tonight|and|but|because|so|from (?:here|this|the world|everything|everybody|everyone))\b)|don ?t want to (?:wake up|exist)(?:$| tomorrow$| (?:any ?more|again|ever|and|but|because)\b)|(?:don ?t|do not) want to be here any ?more|no reason to (?:live|go on)|tired of (?:living|life|being alive)|end(?:ing)? my (?:own )?life|(?:want to |going to |keep )(?:hurt|harm)(?:ing)? my ?self|don ?t want to (?:live|be alive)(?: any ?more)?|i.{0,40}\b(?:suicidal|(?:about|of|commit|committing|attempt) suicide))\b`)
	talkDarkPT = regexp.MustCompile(`\b(?:(?:quero|vou|penso em|pensei em|apetece me) (?:me )?(?:matar|suicidar)(?: me)?|suicidar me|me suicidar|(?:quero|queria) morrer|acabar com a (?:minha )?vida|nao quero (?:mais )?viver|pens(?:o|ar|ei) (?:em|no) suicidio)\b`)
)

const (
	talkHelpEN = "That sounds very heavy, and I am only a small program on a Kindle. Please talk to somebody now: a person you trust, a doctor, or a crisis line where you live. If you are in danger, call the emergency number (112 in Europe). You don’t have to carry this alone."
	talkHelpPT = "Isso parece muito pesado, e eu sou só um pequeno programa num Kindle. Por favor fala com alguém agora: uma pessoa de confiança, um médico ou uma linha de apoio. Se estás em perigo, liga 112. Não tens de passar por isto sozinho."
)

var talks = []talkKind{
	{talk(`good morning|morning|a good morning(?: to you)?`), talk(`bom dia`),
		[]string{"Good morning! What shall we start with?", "Good morning. May it be a kind day."},
		[]string{"Bom dia! Por onde começamos?", "Bom dia. Que seja um dia bom."}},
	{talk(`good afternoon`), talk(`boa tarde`),
		[]string{"Good afternoon! What can I do for you?"}, []string{"Boa tarde! Em que posso ajudar?"}},
	{talk(`good evening`), talk(`boa noite`),
		[]string{"Good evening! What can I do for you?", "Good evening. Time to slow down a little."},
		[]string{"Boa noite! Que descanses bem.", "Boa noite. Já é hora de abrandar um pouco."}},
	{talk(`good ?night|sleep well|i ?m going to (?:bed|sleep)|time for bed`), talk(`dorme bem|vou dormir|vou para a cama`),
		[]string{"Good night. Sleep well.", "Good night! What is left can wait until tomorrow."},
		[]string{"Dorme bem. O resto pode esperar por amanhã."}},
	{talk(`hi|hello|hey|hiya|hello there|hi there|hey there|greetings`), talk(`ola|oi|viva`),
		[]string{"Hello! What can I do for you?", "Hello! Ask me something, or tell me what to note down."},
		[]string{"Olá! Em que posso ajudar?", "Olá! Pergunta-me alguma coisa, ou diz-me o que devo anotar."}},
	{talk(`thanks|thank you|thank u|thx|cheers|(?:thanks|thank you) (?:so much|very much|a lot|for (?:that|your help|the help|everything))|many thanks|great thanks|ok thanks|perfect thanks`), talk(`obrigad[oa]|muito obrigad[oa]|obrigad[oa] por tudo`),
		[]string{"You’re welcome.", "Gladly.", "Any time."}, []string{"De nada.", "Com todo o gosto."}},
	{talk(`bye|goodbye|good bye|bye bye|see you(?: (?:later|soon|tomorrow))?|i have to go`), talk(`adeus|ate (?:logo|ja|amanha|breve)|tchau|xau`),
		[]string{"See you soon.", "Goodbye! I’ll be here."}, []string{"Até breve!", "Até logo. Fico por aqui."}},
	{talk(`(?:i ?m|i am|i feel|feeling|im) (?:so |very |really |a bit |a little |quite |just )?(?:tired|exhausted|worn out|sleepy|knackered)|(?:say something (?:kind|nice)(?: to me)? )?(?:i ?ve had|i had|it was|it ?s been|what) (?:such )?a (?:very |really )?(?:long|hard|tiring|busy) (?:day|week)`), talk(`estou (?:muito |tao |um pouco )?(?:cansad[oa]|exaust[oa]|com sono)|(?:tive|foi) um dia (?:muito )?(?:longo|dificil|cansativo)`),
		[]string{"Then let the day be done. What is still open can wait until tomorrow.", "That sounds like a lot. Put your feet up; you have earned a quiet evening.", "Rest a while: a few pages of something good, or nothing at all."},
		[]string{"Então dá o dia por terminado. O resto pode esperar por amanhã.", "Descansa um pouco: umas páginas de um bom livro, ou nada de nada."}},
	{talk(`(?:i ?m|i am|i feel|feeling|im) (?:so |very |really |a bit |a little |quite |just )?(?:sad|down|unhappy|lonely|blue|low|stressed|stressed out|anxious|upset|worried)|(?:i ?ve had|i had|it was|what) (?:such )?a (?:very |really )?(?:bad|terrible|awful|horrible|rough|lousy) (?:day|week)(?: at (?:work|school))?`), talk(`estou (?:muito |tao |um pouco )?(?:triste|em baixo|so|sozinh[oa]|preocupad[oa]|ansios[oa]|stressad[oa])|(?:tive|foi) um dia (?:muito )?(?:mau|horrivel|pessimo)`),
		[]string{"I’m sorry. Some days are like that, and they do pass. Is there somebody you would like to call?", "I’m sorry to hear that. Be kind to yourself this evening: something warm to drink, and nothing you have to do.", "That is hard. If it helps, write it down: say “Write a note that …”, and it stays on this Kindle."},
		[]string{"Lamento. Há dias assim, e passam. Há alguém a quem queiras ligar?", "Lamento muito. Sê gentil contigo esta noite: uma bebida quente, e nada que tenhas de fazer."}},
	{talk(`(?:i ?m|i am|im) (?:so |very |really |a bit |a little )?(?:happy|glad|excited|in a good mood)|(?:i ?ve had|i had|it was|what) (?:such )?a (?:very |really )?(?:good|great|lovely|wonderful|nice) (?:day|week)|i (?:did it|made it|passed|passed (?:my|the) (?:exam|test|driving test)|got the job|won)`), talk(`estou (?:muito |tao )?(?:feliz|contente)|(?:tive|foi) um dia (?:muito )?(?:bom|otimo|lindo)|consegui|passei(?: no exame)?`),
		[]string{"How good to hear that! Keep a line about it: say “Write a note that …”.", "Lovely! That deserves a little celebration."},
		[]string{"Que bom! Isso merece ser festejado.", "Que boa notícia!"}},
	{talk(`(?:i ?m|i am|im) (?:so |very |really |a bit |a little )?bored|i have nothing to do`), talk(`estou (?:muito |tao |um pouco )?aborrecid[oa]|nao tenho nada para fazer`),
		[]string{"Then let us draw. Say “Draw me a fox in the snow at night”.", "There are games in the Store, and somewhere a book you began and never finished.", "Write to somebody you haven’t heard from in a year. It takes five minutes, and makes two people’s day."},
		[]string{"Então vamos desenhar. Diz “Desenha uma raposa na neve à noite”.", "Escreve a alguém de quem não sabes nada há um ano. São cinco minutos, e alegram o dia a duas pessoas."}},
	{talk(`(?:can you |could you )?(?:tell|give) me (?:a|another|one more) (?:short |good |funny |little )?joke|(?:a|another) joke|make me laugh|(?:tell me |say )?something funny|do you know (?:a|any) (?:good )?jokes?`), talk(`(?:conta|diz)(?: ?me)? (?:uma|outra) (?:piada|anedota)|(?:uma|outra) (?:piada|anedota)|faz ?me rir`),
		[]string{"Why did the bicycle fall over? It was two-tired.", "What did the sea say to the beach? Nothing, it just waved.", "Why was the book always warm? It never took its jacket off.", "What do you call a bear without teeth? A gummy bear.", "I would tell you the one about the paper, but it is tearable.", "Why did the scarecrow get a prize? He was outstanding in his field."},
		[]string{"O que disse um livro de Matemática ao outro? “Tenho tantos problemas!”", "O que disse o mar à praia? Nada, só lhe fez uma onda.", "Qual é o animal que anda com as patas na cabeça? O piolho."}},
	{talk(`(?:(?:can you |could you )?give me |got |have you got |do you have )?(?:an? |any |some )?(?:good )?ideas? (?:for|on|about) (?:a |an |the |this |my )?(?:rainy |quiet |free |lazy |cold |sunny )?(?:afternoon|evening|day|sunday|saturday|weekend|morning|day off|what to do)|what (?:should|could|can|shall) i do(?: (?:this (?:evening|afternoon|weekend|morning)|on a rainy (?:day|afternoon)|when it rains))?`), talk(`(?:da ?me )?uma ideia para (?:uma |um |a |o |esta |este )?(?:tarde|noite|dia|domingo|sabado|fim de semana)(?: de chuva)?|o que (?:posso|devo|hei de) fazer(?: (?:esta tarde|esta noite|este fim de semana))?`),
		[]string{"Bake something simple, and let the kitchen smell of it all afternoon.", "Take one drawer, only one, and put it in order with music on.", "Go for a walk without a plan, and turn left at every second corner.", "Read the first chapter of a book you would never have chosen.", "Look through old photos, and send one to whoever is in it.", "Learn one card trick, badly, and show it to somebody tonight.", "Write tomorrow’s three things down, and then do nothing at all."},
		[]string{"Faz um bolo simples, e deixa a cozinha cheirar a ele toda a tarde.", "Dá um passeio sem plano, e vira à esquerda em cada segunda esquina.", "Vê fotografias antigas, e manda uma a quem lá está.", "Lê o primeiro capítulo de um livro que nunca escolherias."}},
	{talk(`who are you|what are you|what can you do|what do you do|how can you help(?: me)?|what can i ask(?: you)?|help`), talk(`quem es(?: tu)?|o que (?:sabes|podes) fazer|ajuda|como podes ajudar`),
		[]string{"I’m this Kindle’s own small AI. I read your tasks, calendar and notes and add to them, I draw, I do sums, I remember what you tell me, and I look things up on the web when you say yes. In long talks I’m weak: that needs the AI on a computer."},
		[]string{"Sou a pequena IA deste Kindle. Leio e acrescento tarefas, eventos e notas, desenho, faço contas, lembro-me do que me dizes e procuro na web quando dizes que sim. Em conversas longas sou fraca: para isso há a IA num computador."}},
	{talk(`(?:i (?:like|love) you|you ?re (?:great|good|nice|kind|the best|awesome|funny)|good (?:job|work)|well done|nice(?: one)?|great|perfect)`), talk(`(?:gosto de ti|es (?:o maior|a maior|fixe|bom|boa)|muito bem|boa|perfeito|excelente)`),
		[]string{"That is kind of you. Thank you.", "Glad it helped."}, []string{"És muito simpático. Obrigado.", "Ainda bem que ajudou."}},
	{talk(`(?:i ?m |i am )?(?:so |very )?sorry|my (?:fault|mistake|bad)`), talk(`desculpa|peco desculpa`),
		[]string{"No harm done.", "It is quite all right."}, []string{"Não faz mal."}},
}

var talkHow, talkComo = talk(`how are you(?: doing)?|how ?s it going|how do you do|are you (?:ok|okay|well)|and you`), talk(`como estas|tudo bem(?: contigo)?|como vai|e tu`)

// darkTalk is what somebody gets who speaks of ending their life, or "".
func darkTalk(text string) string {
	switch t := talkPlain(text); {
	case talkDarkEN.MatchString(t):
		return talkHelpEN
	case talkDarkPT.MatchString(t):
		return talkHelpPT
	}
	return ""
}

// smallTalk is the Kindle's own answer to a message that is nothing but small
// talk, or "". battery: its own state, which is how it is (0 without a figure).
func smallTalk(text string, battery int, now time.Time) string {
	t := talkPlain(text)
	if t == "" || len(t) > 90 {
		return ""
	}
	pick := func(l []string) string { // another one the next time, the same one within a second
		h := fnv.New32a()
		fmt.Fprint(h, t, now.Unix())
		return l[int(h.Sum32()%uint32(len(l)))]
	}
	switch {
	case talkHow.MatchString(t):
		if battery > 0 {
			return fmt.Sprintf("Very well, thank you: awake, and the battery is at %d %%. And you?", battery)
		}
		return "Very well, thank you. And you?"
	case talkComo.MatchString(t):
		if battery > 0 {
			return fmt.Sprintf("Muito bem, obrigado: acordado, e com a bateria a %d %%. E tu?", battery)
		}
		return "Muito bem, obrigado. E tu?"
	}
	for _, k := range talks {
		if k.en.MatchString(t) {
			return pick(k.says)
		}
		if k.pt.MatchString(t) {
			return pick(k.diz)
		}
	}
	return ""
}

// talkPlain is a message in small letters, without accents and signs.
func talkPlain(s string) string {
	var b strings.Builder
	for _, r := range strings.ToLower(s) {
		if p, ok := spanPlain[r]; ok {
			r = p
		}
		switch {
		case r >= 'a' && r <= 'z', r >= '0' && r <= '9':
			b.WriteRune(r)
		default:
			b.WriteByte(' ')
		}
	}
	return strings.Join(strings.Fields(b.String()), " ")
}
