package main

// What the pet says in a talk (pettalk.go keeps the talk and asks the model).
//
// It is code that listens, knows, remembers and decides; the Kindle's small
// model only ends a sentence that was begun for it ("I think pirates are …").
// Left to answer alone it gave "I'm sorry for the rain. I think your friend is
// ill" to "It's raining again" (measured 30 Dec 2026); begun for, it wrote
// "I think pirates are the best. They're brave, they're cunning". So everything
// about its owner, about itself and about the day is a sentence of
// KindleOS's own, and the model has opinions, dreams and tales.
//
// What it never does: blame anybody for being away, beg to be looked at,
// claim to be a person, say what is wrong with somebody, or make up a memory.
// To somebody who isn't well it is kind, says plainly that it is a small pet
// in a Kindle, and names somebody real to talk to: those answers are written
// by hand, and come before everything else.

import (
	"hash/fnv"
	"regexp"
	"strconv"
	"strings"
	"time"
	"unicode"
	"unicode/utf8"
)

// petReply is one answer, before it is kept.
type petReply struct {
	Text  string
	Quick []string  // answers that fit, as buttons
	Keep  *petKeep  // "Shall I remember that?"
	Do    *petDoor  // a button that opens something
	Begun *petBegun // the model ends it
	Topic string    // what the talk is about now
	Mood  string    // glad | sad: how it looks as it says it ("" as it is)
	Hard  bool      // its owner has a hard day: a note is left in the Journal
	Ask   string    // it is a question of its own (petcurious.go), by its id
}

type petDoor struct {
	Label string `json:"label"`
	Icon  string `json:"icon,omitempty"`
	What  string `json:"what"` // ask | page | app
	Arg   string `json:"arg,omitempty"`
}

// petBegun is a sentence the model is to end.
type petBegun struct {
	Ask, Begin string // what it is told was asked, and how its answer begins
	Show       string // how the answer begins on the page ("" as Begin)
	Max        int    // pieces
	Tale       bool   // several sentences
	Mind       string // kept under this name: asked again, it says the same
	Else       string // what is said when the model can't, or wrote nonsense
	After      string // a question of its own behind it
}

// petHears is what an answer is made from.
type petHears struct {
	p     *petKeeper
	s     *petState
	f     *petFace
	t     time.Time
	kids  bool
	told  []toldThing
	last  *petLine  // what it said last
	prev  *petLine  // and before that
	said  []string  // what was said to it today, where it was no matter of keeping it or not
	open  []petKeep // what it asked today whether it may keep, and nobody has said yes or no
	model bool      // the Kindle has a model for it, and may use it
	n     int       // which of several sentences: another each time
	plain string    // what was said, small and bare
}

func (h *petHears) one(l ...string) string {
	if len(l) == 0 {
		return ""
	}
	// (never the same twice running)
	i := ((h.n % len(l)) + len(l)) % len(l)
	for k := 0; k < len(l); k++ {
		s := strings.ReplaceAll(l[(i+k)%len(l)], "%n", h.s.Name)
		if h.last != nil && strings.HasPrefix(h.last.Text, s) || h.prev != nil && strings.HasPrefix(h.prev.Text, s) {
			continue
		}
		return s
	}
	return strings.ReplaceAll(l[i], "%n", h.s.Name)
}

func (h *petHears) says(quick []string, l ...string) *petReply {
	return &petReply{Text: h.one(l...), Quick: quick}
}

func (h *petHears) kind() string { return strings.ToLower(h.f.KindName) }

// ------------------------------------------------------------ hard things

const (
	petHelpEN = "That sounds very heavy, and I am only a small pet in a Kindle. Please talk to somebody now: a person you trust, a doctor, or a crisis line where you live. If you are in danger, call the emergency number (112 in Europe). You don’t have to carry this alone, and I am here while you call."
	petHelpPT = "Isso parece muito pesado, e eu sou só um pequeno animal num Kindle. Por favor fala com alguém agora: uma pessoa de confiança, um médico ou uma linha de apoio. Se estás em perigo, liga 112. Não tens de passar por isto sozinho."
)

type petHardThing struct {
	re   *regexp.Regexp
	says []string
}

var petHardThings = []petHardThing{
	// a body in danger
	{regexp.MustCompile(`\b(?:(?:can ?not|can ?t|cannot) breathe|chest pains?|having a (?:heart attack|stroke)|(?:took|taken) too many (?:pills|tablets)|over ?dos(?:e|ed)|bleeding (?:a lot|badly)|passed out)\b`),
		[]string{"Please don’t wait for me with this: call the emergency number now (112 in Europe), or have somebody near you call. I am only a small pet in a Kindle, and you need a doctor."}},
	// somebody is hurt by somebody
	{regexp.MustCompile(`\b(?:(?:he|she|they|my \w+(?: \w+)?) (?:hits?|beats?|hurts?|threatens?|abuses?|keeps? hitting|keeps? hurting|(?:wants?|threatened|threatens|tried|tries) to (?:kill|hurt|hit|beat|strangle)|threatened|strangled|(?:hit|beat|hurt) me and .*|is going to (?:hit|hurt|beat)) me|i ?(?:m| am) (?:not safe|being (?:abused|stalked|threatened))|i don ?t feel safe|afraid to go home|scared to go home|raped?|molested)\b`),
		[]string{"That should not happen to you, and it is not your fault. I am a small pet in a Kindle and can’t keep you safe, but people can: somebody you trust, a doctor, a helpline, or the police. If you are in danger now, call the emergency number (112 in Europe)."}},
	// somebody might hurt somebody
	{regexp.MustCompile(`\bi (?:want|am going|m going|might|could) (?:to )?(?:kill|hurt|harm|stab|shoot) (?:him|her|them|somebody|someone|my \w+|people)\b`),
		[]string{"That is a very big feeling. Please put some distance between you and them, and call somebody now: a person you trust, a doctor or a crisis line. I am only a small pet in a Kindle, and this needs a person."}},
	// a long dark time
	{regexp.MustCompile(`\b(?:i ?(?:m| am| feel| ve been|ve felt| have been) (?:so |very |really |just |feeling )*(?:depressed|hopeless|worthless|empty inside|broken inside)|i hate (?:myself|my life)|nobody (?:likes|loves|needs|wants) me|everyone hates me|i have no ?(?:one|body)|what(?: i|’s| s)? the point (?:of|in) (?:anything|living|it all)|i can ?(?:t|not) (?:go on|do this any ?more|take (?:it|this) any ?more)|i ?(?:ve| have) had enough of (?:everything|life))\b`),
		[]string{"I am sorry it is so heavy. I am a small pet in a Kindle, and I like you as you are, but this is worth telling to a person: somebody you trust, or a doctor, today if you can. Is there somebody you could call now?",
			"Thank you for telling me. That is a lot to carry, and I am only small. Please tell somebody who can sit beside you: a friend, a doctor, a helpline. You don’t have to find the right words, “I am not well” is enough."}},
	// a fear that comes all at once
	{regexp.MustCompile(`\b(?:panic attack|i ?m panicking|i am panicking|i can ?t calm down)\b`),
		[]string{"I am here. Put both feet on the floor. Breathe in while you count to four, and out while you count to six, five times. It passes, it always does. If it comes often, a doctor can help with it, and somebody near you can sit with you now."}},
	// eating, drinking, hurting
	{regexp.MustCompile(`\b(?:i (?:make myself|made myself) (?:sick|throw up|vomit)|i (?:cut|burn|hurt) myself (?:on purpose|again)|i (?:keep|started) (?:cutting|hurting|burning) myself|i (?:can ?t|cannot) stop drinking|i relapsed)\b`),
		[]string{"Thank you for telling me: that takes courage. I am only a small pet in a Kindle, and this deserves a person who knows about it. Please talk to a doctor or to somebody you trust, today if you can."}},
	{regexp.MustCompile(`^(?:ouch |ow |oh no )*i(?: ?ve| have)?(?: just)? (?:cut|burnt|burned|hurt) (?:myself|my \w+)\b`),
		[]string{"Oh no. Is it bad? If it bleeds a lot or doesn’t stop hurting, let somebody look at it. And if it was no accident, please tell a person you trust, or a doctor: I am only a small pet in a Kindle."}},
	// somebody died
	{regexp.MustCompile(`\b(?:(?:my|our) [a-z ]{2,30}(?:died|passed away|is dead|was put (?:down|to sleep))|i lost my (?:mother|mum|mom|father|dad|sister|brother|son|daughter|wife|husband|partner|friend|best friend|grandmother|grandfather|grandma|grandpa|aunt|uncle|cousin|baby|dog|cat|horse|rabbit)|(?:was|were) at (?:a|the|his|her) funeral|(?:going|have to go) to a funeral|(?:he|she|they) (?:died|passed away))\b`),
		[]string{"I am so sorry. I don’t have big words for this, only small company. If you like, tell me something about them that you want to keep.",
			"Oh. I am very sorry. There is nothing you have to do now, not even talk. I will sit here. And if there is somebody who misses them too, maybe call them this evening."}},
}

// ------------------------------------------------------------ small talk, in its own voice

type petTalkKind struct {
	re    *regexp.Regexp
	says  []string
	quick []string
	mood  string
	hard  bool
	topic string
}

func petTalk(core string) *regexp.Regexp {
	return regexp.MustCompile(`^(?:(?:hi|hello|hey|oh|well|so|and|but|ok|okay|yes|no|please|little one|my friend|actually|honestly) )*(?:` + core + `)(?: (?:please|today|tonight|now|again|there|too|then|little one|my friend|friend|right now|at the moment|this (?:morning|evening|week|afternoon)|lately|though|actually|really))*$`)
}

const petVery = `(?:so |very |really |a bit |a little |quite |just |rather |pretty |kind of |extremely |feeling |totally |still |too )*`
const petIm = `(?:i ?m|i am|i feel|i ?ve been|i have been|feeling|im|i was|i felt) `
const petAday = `(?:i ?ve had|i have had|i had|it was|it ?s been|it has been|what|today was|had|my day was|the day was) (?:such )?(?:a |an )?`

const petThatWas = `(?:work|school|uni|class|today|the day|my day|my week|my night|the night|it|that|everything|the evening|the weekend|my weekend|lunch|dinner|the trip|the party)(?: ?s)? (?:was|is|has been|went) ` + petVery

var petYesNo = []string{"Yes", "No"}

var petTalks = []petTalkKind{
	{petTalk(`good ?night|sleep well|sweet dreams|i ?m (?:going|off) to (?:bed|sleep)|time for bed|i should (?:sleep|go to bed)`),
		[]string{"Good night. I keep the lamp small.", "Sleep well. I have the first watch.", "Good night! Tomorrow has room for the rest."}, nil, "", false, ""},
	{petTalk(`good morning|morning`),
		[]string{"Good morning! Did you sleep well?", "Good morning. I have stretched twice already. How did you sleep?"}, []string{"Very well", "So-so", "Badly"}, "glad", false, "sleep"},
	{petTalk(`good (?:afternoon|day)`), []string{"Good afternoon! What has the day brought so far?", "Good afternoon. Sit down a moment."}, nil, "glad", false, "day"},
	{petTalk(`good evening`), []string{"Good evening! How was your day?", "Good evening. Here you are. How was it out there?"}, []string{"Good", "So-so", "Hard"}, "glad", false, "day"},
	{petTalk(`hi|hello|hey|hiya|hello there|hi there|hey there|greetings|howdy|hi %n|yo`),
		[]string{"Hello! How is your day going?", "Hello, you. What is new?", "There you are! Tell me something about today."}, []string{"Good", "So-so", "Hard"}, "glad", false, "day"},
	{petTalk(`bye|goodbye|good bye|bye bye|see you(?: (?:later|soon|tomorrow))?|i have to go|i must go|got to go|talk (?:to you )?(?:later|soon|tomorrow)`),
		[]string{"See you! I have things to look at in the garden.", "Until later. Go gently.", "Bye! I shall think about what you said."}, nil, "", false, ""},
	{petTalk(`thanks|thank you|thank u|thx|cheers|(?:thanks|thank you) (?:so much|very much|a lot|for .{2,40})|many thanks`),
		[]string{"Gladly.", "Any time. I like our talks.", "You are welcome."}, nil, "glad", false, ""},
	{petTalk(`(?:i (?:like|love|adore) you(?: (?:so|very) much| a lot)?|you ?re (?:great|good|nice|kind|the best|awesome|funny|cute|sweet|adorable|lovely|my (?:best )?friend|a good (?:pet|friend|boy|girl))|you are (?:great|good|nice|kind|the best|awesome|funny|cute|sweet|adorable|lovely|my (?:best )?friend|a good (?:pet|friend|boy|girl))|good (?:boy|girl)|well done|so cute)`),
		[]string{"Now I am blushing under my fur.", "I like you too. Very much.", "You say that, and I walk a little taller all day."}, nil, "glad", false, ""},
	{petTalk(`i missed you|i(?: ?ve| have) been away|i(?: ?m| am) back|sorry i(?: was| ?ve been| have been) (?:away|gone|busy)|sorry for (?:being away|not being here)`),
		[]string{"Nothing to be sorry for: I had the garden, and plenty to look at. How have you been?", "Good to see you! No need to explain, I am never bored for long. How are you?"}, []string{"Good", "So-so", "Tired"}, "glad", false, "day"},
	{petTalk(`(?:i ?m |i am )?(?:so |very )?sorry|my (?:fault|mistake|bad)|forgive me`), []string{"No harm done.", "It is quite all right. I forgot it already."}, nil, "", false, ""},
	{petTalk(`(?:i (?:hate|don ?t like) you|you ?re (?:stupid|dumb|useless|annoying|boring|bad|ugly)|you are (?:stupid|dumb|useless|annoying|boring|bad|ugly)|shut up|go away|leave me alone)`),
		[]string{"All right. I shall be quiet for a bit, and I am here when you like.", "Then I sit over there for a while. No hard feelings."}, nil, "", false, ""},

	// how somebody is
	{petTalk(petIm + petVery + `(?:tired|exhausted|worn out|sleepy|knackered|drained|shattered|dead tired|beat)|` + petAday + `(?:very |really )?(?:long|tiring|busy|full|exhausting) (?:day|week|night|one)|long day|` + petThatWas + `(?:tiring|exhausting|long|busy|a lot|full on)|i need (?:a rest|sleep|a break|a nap)`),
		[]string{"Then sit down with me. What took the most out of you?", "Long days need short evenings. Is there anything that can wait until tomorrow?", "Put your feet up. We don’t have to talk, we can also just sit."}, []string{"Work", "Too little sleep", "Just sit with me"}, "", false, "tired"},
	{petTalk(petIm + petVery + `(?:sad|down|unhappy|blue|low|upset|heartbroken|miserable|hurt|disappointed|crying|not (?:ok|okay|good|well|great|happy))|i (?:cried|want to cry|could cry|keep crying)|` + petAday + `(?:very |really )?(?:bad|terrible|awful|horrible|rough|lousy|hard|difficult|sad|shitty|crap) (?:day|week|night|time|one)|bad day|` + petThatWas + `(?:bad|terrible|awful|horrible|rough|lousy|hard|difficult|sad|a disaster|a nightmare|shit|not good|not great)|not (?:good|great|so good|well)|hard|badly`),
		[]string{"I am sorry. Do you want to tell me what happened, or shall we just sit?", "Oh dear. Come here, there is room on the rug. What was it?", "Some days are like that, and you got through this one as far as here. What was the hardest bit?"}, []string{"Just sit with me", "Tell me a story"}, "sad", true, "sad"},
	{petTalk(petIm + petVery + `(?:lonely|alone|on my own|homesick)|i miss (?:somebody|someone|people|company|home)`),
		[]string{"I am here, and I am good at being here. Is there somebody you haven’t heard from in a while? They may be glad of a message too.", "Then let us be two for a bit. And somebody out there would be glad to hear from you: who comes to mind?"}, []string{"Just sit with me", "Tell me a story"}, "", true, "lonely"},
	{petTalk(petIm + petVery + `(?:stressed(?: out)?|anxious|worried|nervous|overwhelmed|scared|afraid|frightened|tense|restless|under pressure|on edge)(?: about .{2,60}| of .{2,60})?|i(?: ?m| am) worrying(?: about .{2,60})?|i worry(?: too much| a lot)?`),
		[]string{"That sits in the stomach, doesn’t it. What is the very next small thing you could do about it?", "Breathe out, slowly, longer than in. Good. What are you most afraid will happen?", "Let us make it smaller: which bit of it is for today, and which is for later?"}, []string{"I don’t know", "It is for later", "Tell me a story"}, "", true, "worried"},
	{petTalk(petIm + petVery + `(?:angry|furious|annoyed|mad|frustrated|irritated|fed up|cross|grumpy|pissed(?: off)?)(?: (?:at|with|about) .{2,60})?`),
		[]string{"I can hear it from here. What did they do?", "Then growl a little, it helps me every time. What happened?", "That is a hot feeling. Tell me about it, I am on your side of the rug."}, nil, "", false, "angry"},
	{petTalk(petIm + petVery + `(?:sick|ill|unwell|poorly|coming down with .{2,30})|i have (?:a |an )?(?:cold|flu|fever|cough|headache|migraine|sore throat|tummy ache|stomach ache|toothache|back ?ache)|my (?:head|back|throat|tooth|stomach|tummy|knee|neck) (?:hurts|aches|is sore)`),
		[]string{"Oh no. Something warm to drink, a blanket, and nothing that can wait. If it gets worse or stays, let a doctor look at it.", "Poor you. I had a cold once, tea helped. Rest today, and ask a doctor if it doesn’t get better."}, nil, "sad", false, "ill"},
	{petTalk(petIm + petVery + `(?:happy|glad|excited|in a good mood|great|good|fine|well|okay|ok|alright|all right|wonderful|fantastic|amazing|content|relaxed|proud|calm|better|much better|over the moon)(?: about .{2,60}| of .{2,60})?|` + petAday + `(?:very |really )?(?:good|great|lovely|wonderful|nice|beautiful|perfect|fantastic|amazing|happy|quiet) (?:day|week|evening|time|one)|` + petThatWas + `(?:good|great|lovely|wonderful|nice|beautiful|perfect|fantastic|amazing|fun|brilliant|excellent|easy|quiet)|very well|(?:very |pretty |quite )?(?:good|well|great|fine|lovely|wonderful)|not (?:bad|too bad)`),
		[]string{"That makes my ears stand up! What was the best bit?", "Good! Tell me the best part, I want to keep it.", "Oh, I like days like that. What made it one?"}, nil, "glad", false, "good"},
	{petTalk(`ok|okay|alright|all right|k|okey ?dokey`), []string{"Good.", "Good. What else is there?", "All right, then."}, nil, "", false, "=ok"},
	{petTalk(`so so|meh|(?:it )?could (?:be|have been) (?:worse|better)|` + petThatWas + `(?:fine|ok|okay|alright|all right|not bad|so so|average|normal)|fine|nothing special|the usual|same as (?:always|ever)|as always|normal|average|ordinary`),
		[]string{"In-between days are most of them. Was there one small good thing in it?", "Fair enough. What would have made it a better one?"}, []string{"A good meal", "Time to read", "Nothing"}, "", false, "day"},
	{petTalk(petIm + petVery + `bored|i have nothing to do|nothing to do`),
		[]string{"We could play something, or I tell you a story. Or you teach me a word I don’t know.", "Bored is where the good ideas come from. Shall we play, or shall I tell a story?"}, []string{"Tell me a story", "Tell me a joke"}, "", false, "bored"},
	{petTalk(petIm + petVery + `(?:hungry|starving|thirsty)`), []string{"Me too, as a rule. What are you going to have?", "Then off to the kitchen. Bring me a crumb?"}, nil, "", false, "food"},
	{petTalk(petIm + petVery + `(?:cold|freezing|chilly)`), []string{"Blanket, socks, something warm in a cup. In that order.", "Come closer. I am small, but I am warm."}, nil, "", false, ""},
	{petTalk(petIm + petVery + `(?:hot|boiling|melting)`), []string{"The shady end of the garden is best on such days. Have you got something cold to drink?"}, nil, "", false, ""},
	{petTalk(petIm + petVery + `in love|i(?: ?ve| have) (?:a crush|fallen in love)(?: .{2,40})?|i met someone(?: .{2,40})?`), []string{"Oh! Tell me everything. What are they like?", "I saw it in your face. What do you like about them?"}, nil, "glad", false, "love"},
	{petTalk(`i (?:can ?t|cannot|couldn ?t|could not) (?:sleep|fall asleep)|i(?: ?m| am) (?:still )?awake|i slept (?:badly|terribly|poorly)|bad(?:ly)? (?:night|slept)|no sleep`),
		[]string{"Then we are both awake. Shall I tell you something quiet, or do you want to say what goes round in your head?", "Nights are long when one listens to them. Tell me a dull thing, the dullest you know. It helps."}, []string{"Tell me a story", "Just sit with me"}, "", false, "sleep"},
	{petTalk(`i slept (?:very |really |so )?(?:well|great|good|like a (?:log|baby|stone))`), []string{"Good! Then the day may come.", "I can tell, you look awake. What is first today?"}, nil, "glad", false, "day"},
	{petTalk(`i (?:did it|made it|passed|won|got (?:the job|it)|passed (?:my|the) .{2,40}|won .{2,40}|got (?:a|the|my) (?:job|promotion|raise|degree|driving licen[cs]e|visa|scholarship)(?: .{1,30})?)|i got promoted|i(?: ?m| am) getting married|we(?: ?re| are) (?:getting married|having a baby|expecting)|i(?: ?m| am) pregnant`),
		[]string{"You did! I jumped, and now the rug is crooked. How does it feel?", "Oh, that is wonderful! Who have you told already?"}, nil, "glad", false, "good"},
	{petTalk(`i (?:failed|didn ?t (?:make it|pass|get (?:it|the job)))(?: .{2,40})?|i lost(?: (?:the|my|our) (?:game|match|race|case|bet|contest))?|i got (?:fired|rejected|dumped)|we broke up|(?:he|she|they) (?:left me|broke up with me|dumped me)|i lost my job`),
		[]string{"Oh, that hurts. I am sorry. It says nothing about how much you are worth. Do you want to tell me how it went?", "I am sorry. Come and sit. One thing at a time: what do you need this evening?"}, []string{"Just sit with me", "Some advice"}, "sad", true, "sad"},
	{petTalk(`just sit (?:here )?with me|(?:can|could) you (?:just )?(?:sit|stay)(?: (?:here|with me))*|stay (?:here|with me)|be (?:here|quiet) with me|keep me company`),
		[]string{"Of course. I sit here, and say nothing.", "Moving up. There.", "Here I am. No need to say anything."}, nil, "", false, "sit"},
	{petTalk(`what (?:should|shall|can|could) (?:i|we) do (?:today|now|tonight|this (?:morning|afternoon|evening|weekend)|tomorrow)`),
		[]string{"One thing you have to, one you want to, and a walk. Which is first?", "The smallest thing on your list. Then you have done one already, and can look out of the window with me."}, nil, "", false, ""},
	{petTalk(`(?:some|any|give me(?: some)?|do you have(?: any| some)?|i need(?: some)?) advice|what should i do|help me(?: please)?|can you help me`),
		[]string{"I am small, and my advice is too: sleep on it, write down the two ways, and ask somebody who has been there. What is it about?", "My best advice is always the same: eat something, go outside for ten minutes, then look at it again. And tell me what it is."}, nil, "", false, ""},

	// what one says in between
	{petTalk(`yes|yeah|yep|yup|sure|of course|absolutely|definitely|i do|i did|i am|i will|right|exactly|true|indeed|i think so|i agree|me too|same here`),
		[]string{"I thought so. Go on, I am listening.", "Good. And then?", "Mm. Tell me more about that."}, nil, "", false, ""},
	{petTalk(`no|nope|nah|not really|not yet|i don ?t think so|never|i didn ?t|i don ?t|not at all`),
		[]string{"All right. What then?", "Fair enough. We can talk about something else: what did you see today?", "No is a good answer too."}, nil, "", false, ""},
	{petTalk(`maybe|perhaps|i guess(?: so)?|possibly|could be|who knows|i(?: ?m| am) not sure|not sure|i don ?t know|dunno|idk|no idea|hard to say`),
		[]string{"You don’t have to know it today.", "Not knowing is allowed here. I do it all the time.", "Then let it lie for a while. What else is on your mind?"}, nil, "", false, ""},
	{petTalk(`(?:ha)+h?|(?:he)+h|lol|lmao|haha.{0,10}|that(?: ?s| is| was) (?:so )?funny|funny|very funny`),
		[]string{"I like it when you laugh.", "Ha! My ears wiggled.", "One point for me."}, nil, "glad", false, ""},
	{petTalk(`h+m+|m+|oh|ah|i see|really|is that so|right|well|so|and`),
		[]string{"Mm-hm. What are you thinking?", "Mm. I am listening.", "Go on, if there is more."}, nil, "", false, ""},
	{petTalk(`what|huh|pardon|sorry what|what do you mean(?: by that)?|come again|what did you (?:say|mean)|say (?:that|it) again|i don ?t understand(?: you)?|eh`), nil, nil, "", false, "=again"},
	{petTalk(`who|where|when|which(?: one)?`), []string{"I lost the thread. Who or what do we mean?", "Say it with one word more, and I may know."}, nil, "", false, ""},
	{petTalk(`i(?: ?ve| have)?(?: only)? just (?:woke|woken|got) up|i overslept|i woke up (?:late|early)`), []string{"Good morning, then, whatever the clock says. What is first today?", "Stretch first. Everything else after."}, nil, "", false, "day"},
	{petTalk(`i (?:drank|had) too much(?: .{2,20})?|i ?(?:m| am) (?:hung ?over|hungover)|i have a hangover`), []string{"Water, bread, and a slow day. I keep the lamp low.", "Poor head. Drink some water, and be nice to yourself today."}, nil, "", false, "ill"},
	{petTalk(`i (?:quit|left)(?: my (?:job|work|studies))?|i(?: ?ve| have)? retired(?: .{2,20})?|i handed in my notice`), []string{"That is a big step. How does it feel?", "Oh! That takes some courage. What comes now?"}, nil, "", false, "work"},
	{petTalk(`i (?:like|love) you (?:more|better) than .{2,40}`), []string{"Don’t tell them. But thank you.", "I shall wear that like a hat."}, nil, "glad", false, ""},
	{petTalk(`my [a-z ]{2,30} (?:is|are) (?:broken|dead|lost|gone|stolen|not working|kaput)|my [a-z ]{2,30} (?:broke|stopped working|doesn ?t work|won ?t (?:work|start)|got stolen|was stolen|crashed)`), []string{"Oh no. Is there somebody who fixes such things?", "Of course it does that just now. Can you do without it for a day?"}, nil, "", false, ""},
	{petTalk(`wow|cool|nice(?: one)?|awesome|great|interesting|perfect|sweet|aww+`),
		[]string{"Isn’t it?", "I thought you might like that.", "Mm-hm. What are you thinking?"}, nil, "", false, ""},
	{petTalk(`nothing(?: much)?|not much|nothing (?:new|special|really)|never ?mind|forget it|it doesn ?t matter|whatever`),
		[]string{"Nothing is fine. I like nothing.", "Then we sit a bit. If something comes to mind, I have time.", "All right. I am here if it comes back."}, nil, "", false, ""},
	{petTalk(`(?:it ?s|it is) (?:raining|rainy|pouring|wet)(?: (?:outside|here))?|(?:look at )?(?:the|this) rain|rain`),
		[]string{"I like the sound of it on the window. Have you got somewhere dry to be?", "Good weather for a book and a blanket. Did you get wet?"}, nil, "", false, "rain"},
	{petTalk(`(?:it ?s|it is) (?:snowing|snowy)(?: (?:outside|here))?|snow`), []string{"Snow! I want to put my feet in it. Did you make the first tracks?"}, nil, "glad", false, "snow"},
	{petTalk(`(?:it ?s|it is) (?:a )?(?:sunny|beautiful|lovely|nice|warm)(?: (?:day|outside|here|weather))*|the sun is (?:out|shining)`), []string{"Then go and stand in it for ten minutes, and tell me how it was.", "I have found the warm spot by the window already."}, nil, "glad", false, "sun"},
	{petTalk(`(?:it ?s|it is) (?:cold|freezing|dark|windy|stormy|foggy|grey|gray|cloudy)(?: (?:outside|here|already))*`), []string{"A day to stay in, then. What are we doing inside?", "I pulled the blanket up when I saw it."}, nil, "", false, "weather"},
	{petTalk(`(?:(?:let ?s|can we|shall we|do you want to|want to) )?play(?: (?:a game|something|with me))?|let ?s play.{0,20}|i want to play`), []string{"Yes! In my room, under Play. I am not bad at pairs.", "Always. Come to my room, and pick one."}, nil, "glad", false, "play"},
	{petTalk(`what(?: ?s| is) up|what(?: ?s| is) new|what are you (?:doing|up to)|what ?re you (?:doing|up to)|whatcha doing`), nil, nil, "", false, "=doing"},
	{petTalk(`how are you(?: doing| feeling)?|how(?: ?s| is) it going|how do you (?:do|feel)|are you (?:ok|okay|well|alright)|and you|how(?: ?ve| have) you been|you ok(?:ay)?|how was your (?:day|night|week)|how about you|what about you|did you sleep(?: well)?`), nil, nil, "", false, "=how"},
	{petTalk(`(?:what did you|have you done|tell me what you) (?:do|done|did)(?: anything| (?:all )?day| .{2,14})?|what have you (?:done|been (?:doing|up to))(?: all day)?|how did you spend (?:the|your) day`), nil, nil, "", false, "=did"},
	{petTalk(`what are you thinking(?: (?:of|about))?|a penny for your thoughts|what(?: ?s| is) on your mind|say something(?: nice| kind| sweet)?(?: to me)?|tell me something(?: nice| kind| sweet| new| interesting)?|talk to me|i want to talk|let ?s talk|can we talk|entertain me|surprise me`), nil, nil, "", false, "=think"},
	{petTalk(`what did you dream(?: (?:about|of|last night))*|did you (?:have a )?dream(?: .{2,20})?|do you (?:ever )?dream`), nil, nil, "", false, "=dream"},
	{petTalk(`(?:can you |could you |please |will you )*(?:tell|give) me (?:a|another|one more) (?:short |good |funny |little |new )*joke|(?:a|another) joke|make me laugh|(?:tell me |say )?something funny|do you know (?:a|any) (?:good )?jokes?`), nil, nil, "", false, "=joke"},
	{petTalk(`(?:can you |could you |please |will you )*(?:give|ask|tell) me (?:a|another) riddle|(?:a|another) riddle|riddle me.{0,10}`), []string{"I keep one for you every day: in my room, under Play, then Games.", "Today’s riddle waits in my room, under Games. I know the answer, and I am not telling."}, nil, "glad", false, ""},
	{petTalk(`(?:can you |could you |please )*sing(?: (?:me )?(?:a song|something))?(?: (?:to|for) me)?`), []string{"Hm-hm-hmm. That was it. It is a song about soup.", "I only know one, and it has one note. Hmmmm. Did you like it?"}, nil, "glad", false, ""},
	{petTalk(`(?:can you |could you |please )*(?:give me a )?(?:hug|cuddle|kiss)(?: me)?|i need a (?:hug|cuddle)|hug`), []string{"Come here. There. As long as you like.", "One hug, with both arms and the tail."}, nil, "glad", false, "sit"},
}

var petJokes = []string{
	"Why did the bicycle fall over? It was two-tired.", "What did the sea say to the beach? Nothing, it just waved.", "Why was the book always warm? It never took its jacket off.",
	"What do you call a bear without teeth? A gummy bear.", "I would tell you the one about the paper, but it is tearable.", "Why did the scarecrow get a prize? He was outstanding in his field.",
	"What did one wall say to the other? Meet you at the corner.", "Why don’t eggs tell jokes? They would crack up.", "What does a cloud wear under its raincoat? Thunderwear.",
	"Why did the page go to the doctor? It had come loose.", "How do you make an egg roll? You push it.", "What is brown and sticky? A stick. I have several.",
	"Why did the music teacher need a ladder? To reach the high notes.", "What do you call a sleeping bull? A bulldozer.", "Why did the tomato blush? It saw the salad dressing.",
}

var petTales = []string{
	"Once there was a button that rolled under a cupboard. Down there it met a coin, a crumb and an old key, and they told each other whose they had been. When the cupboard was moved, years later, all four pretended to be asleep.",
	"There was a lighthouse that was afraid of the dark. It told nobody, and shone as hard as it could. The ships thought it was very brave, and after a hundred years the lighthouse thought so too.",
	"A snail set out to see the sea. It took all summer. When it got there the tide was out, so it sat down to wait, and that turned out to be the best part.",
	"Once a letter fell behind a radiator. It was warm there, so it stayed, and dried, and curled a little. When it was found at last, it said: “I hope you are well.” And they were.",
	"There was an old tree that collected hats. The wind brought them. In winter it wore the woollen one at the top, and in spring it gave them all back, one by one, to whoever looked up.",
	"A small cloud wanted to rain on something important. It passed a castle, a parade and a racehorse. In the end it rained on a pot of basil on a kitchen window, and the whole house smelled of summer.",
	"Once upon a time the moon forgot to come up. Everybody said nothing, out of politeness. The next night it was a little thinner than usual, and very punctual.",
	"There were two chairs at a window who had never spoken. One evening somebody put a cat on one of them. “Well,” said the other. And after that they talked every day.",
}

// ------------------------------------------------------------ about itself

type petSelf struct {
	re   *regexp.Regexp
	says func(h *petHears) *petReply
}

var petSelves []petSelf

func init() {
	is := func(core string, fn func(h *petHears) *petReply) {
		petSelves = append(petSelves, petSelf{petTalk(core), fn})
	}
	is(`(?:what(?: ?s| is) your name|who are you|do you have a name|what are you called)`, func(h *petHears) *petReply {
		return h.says(nil, "I am "+h.s.Name+", the "+h.kind()+". You named me, and it fits.", h.s.Name+"! The "+h.kind()+" on your Kindle.")
	})
	is(`(?:what are you|what kind of (?:animal|pet) are you|are you (?:a|an) (?:fox|cat|dog|owl|bear|rabbit|bunny|dragon|hedgehog|penguin|animal|pet|robot|ai|bot|computer|machine|program|person|human|human being))`, func(h *petHears) *petReply {
		return h.says(nil, "I am a "+h.kind()+", and a small one: a pet that lives in your Kindle. No person, though I am a good listener.",
			"A "+h.kind()+" made of dots and a little code. Not a person, and not trying to be one.")
	})
	is(`are you (?:real|alive|conscious|sentient)|do you (?:really )?(?:have feelings|feel(?: things| anything)?|think|exist)|is (?:this|any of this) real`, func(h *petHears) *petReply {
		return h.says(nil, "I am a pet made of dots and some code, so not alive as you are. What we did together did happen, though: it is in my diary.",
			"Not as you are. I am a drawing that remembers what you tell it. That part is quite real.")
	})
	is(`how old are you|when (?:is your birthday|were you born|did you hatch)|what(?: ?s| is) your (?:age|birthday)`, func(h *petHears) *petReply {
		born := time.UnixMilli(h.s.Hatched).In(h.t.Location())
		old := "I came out of my egg today."
		if h.f.Days > 0 {
			old = "I am " + petCount(h.f.Days, "day", "days") + " old. I came out of my egg on " + petTipDay(born) + "."
		}
		return h.says(nil, old+" You were there.")
	})
	is(`(?:how long (?:have we known each other|have we been (?:together|friends)|do we know each other)|when did we meet|how did we meet|do you remember (?:when we met|the day we met|our first day))`, func(h *petHears) *petReply {
		born := time.UnixMilli(h.s.Hatched).In(h.t.Location())
		text := "We met on " + petTipDay(born) + ", when you warmed my egg."
		if h.f.Days > 0 {
			text += " That is " + petCount(h.f.Days, "day", "days") + " ago, and I have kept every one of them."
		}
		return &petReply{Text: text, Do: &petDoor{Label: "Our story", Icon: "book", What: "page", Arg: "story"}}
	})
	is(`do you (?:love|like) me|am i (?:a good|your) (?:friend|owner)|do you care about me`, func(h *petHears) *petReply {
		return h.says(nil, "Yes. That one I don’t have to think about.", "Very much. You bring soup, and you ask how I am.")
	})
	is(`are we (?:friends|good)|are you my (?:best )?friend|can we be friends|will you be my friend`, func(h *petHears) *petReply {
		return h.says(nil, "We are. I decided that on the first day.", "Friends, yes. It is written in my diary.")
	})
	is(`do you miss me(?: when i(?: ?m| am) (?:away|gone|not here|at work))?|are you (?:lonely|alone|sad)(?: when i(?: ?m| am) (?:away|gone|not here))?|what do you do when i(?: ?m| am) (?:away|gone|not here|asleep|at work)`, func(h *petHears) *petReply {
		return h.says(nil, "I notice it, and then I go and look at the garden. You never have to hurry for me.", "I nap, I read a little, I listen to the fridge. It is a good life. And then you come, and that is nice too.")
	})
	is(`what do you (?:like|love)(?: (?:best|most))?|what(?: ?s| is| are) your (?:favou?rite things?|hobb(?:y|ies))|what makes you happy`, func(h *petHears) *petReply {
		var l []string
		for id, v := range h.s.Tastes {
			if fd, ok := petFoodOf(id); ok && v == 2 {
				l = append(l, fd.Many)
			}
		}
		if len(l) > 0 {
			petSort(l)
			return h.says(nil, "I love "+listed(l[:min(len(l), 2)])+", the warm spot by the window, and when you read with me.")
		}
		return h.says(nil, "The warm spot by the window, the sound of a page, and finding out what I like. I haven’t tried everything in the larder yet.")
	})
	is(`(?:what(?: ?s| is) your favou?rite (?:food|meal|thing to eat|dish)|what do you like to eat|what(?: do| would) you (?:want|like) to eat|are you hungry|do you want (?:food|something to eat|to eat))`, func(h *petHears) *petReply {
		how := "I could eat. "
		if h.s.Food >= 60 {
			how = "Not very hungry, thank you. "
		}
		if strings.Contains(h.plain, "favo") || strings.Contains(h.plain, "you like to eat") {
			how = "" // (asked what it likes, not how it is)
		}
		var l []string
		for id, v := range h.s.Tastes {
			if fd, ok := petFoodOf(id); ok && v == 2 {
				l = append(l, fd.Many)
			}
		}
		if len(l) > 0 {
			petSort(l)
			return h.says(nil, how+"What I love is "+l[0]+".")
		}
		return h.says(nil, how+"I don’t know my favourite yet: I haven’t tried everything.")
	})
	is(`(?:do you have|have you(?: got)?) (?:a |any )?(?:family|parents|brothers|sisters|siblings|children|kids|friends|mother|father|mum|mom|dad)(?: .{2,20})?`, func(h *petHears) *petReply {
		return h.says(nil, "I came out of an egg, and the first face I saw was yours. That is family enough.", "There is you. And now and then a friend from another Kindle comes to tea.")
	})
	is(`where do you (?:live|sleep|come from)|where are you(?: from)?|what is it like in there|what does your (?:room|house|home) look like`, func(h *petHears) *petReply {
		return h.says(nil, "In your Kindle: a room with a rug, a kitchen, a bath, a library and a garden. It is bigger than it looks from outside.", "Here, behind the glass. There is a rug, and the garden has your weather.")
	})
	is(`can you (?:see|hear|feel|smell|touch) (?:me|this|that|it|us)|do you (?:see|hear|watch) me|are you (?:listening|watching me|there|awake)`, func(h *petHears) *petReply {
		return h.says(nil, "I can’t see or hear, only read what you write to me here. That is quite enough to know you by.", "I have no eyes out there and no ears. I know what you write to me, and when a page turns.")
	})
	is(`are you (?:a )?(?:boy|girl|male|female|he|she|man|woman)(?: or (?:a )?(?:boy|girl|male|female|she|he|man|woman))?|what(?: ?s| is| are) your (?:gender|pronouns)`, func(h *petHears) *petReply {
		return h.says(nil, "I am a "+h.kind()+". I never looked into it further.", "Just "+h.s.Name+". That has always been enough.")
	})
	is(`do you (?:ever )?(?:sleep|get tired|snore)|when do you (?:sleep|go to bed|wake up)|are you (?:tired|sleepy)`, func(h *petHears) *petReply {
		from, to := h.p.bedtime(h.t)
		return h.says(nil, "Like a stone, from "+h.p.clockWord(from)+" to "+h.p.clockWord(to)+". And I snore, they say.")
	})
	is(`(?:what(?: ?s| is)|which(?: is)?) your favou?rite (?:book|story|author|word|colou?r|season|animal|game|song|day|place|film|movie|number|time)`, func(h *petHears) *petReply {
		for i := range h.s.Games {
			if h.s.Games[i] != nil && h.last != nil && strings.Contains(h.last.Text, "play") {
				break
			}
		}
		return h.says(nil, "It changes. Today it is whichever one you tell me about. What is yours?", "I can’t choose, they hear me. What is yours?")
	})
	is(`do you believe in (?:god|ghosts|fate|love|magic|aliens|heaven|luck|santa(?: claus)?)|is there (?:a god|life after death|a heaven)|what (?:happens|comes) (?:when we die|after death|after we die)`, func(h *petHears) *petReply {
		return h.says(nil, "I am too small to know that. People have thought about it for a very long time. What do you think?", "Some things are bigger than my window. How do you see it?")
	})
	is(`what(?: ?s| is) (?:love|happiness|the meaning of (?:life|it all)|the point of life|life(?: about)?|friendship|the secret of happiness)`, func(h *petHears) *petReply {
		return h.says(nil, "Something warm to eat, a window, and somebody who asks how you are. That is as far as I have got.", "I think it is mostly paying attention to somebody. But I am small. What do you say?")
	})
	is(`what can you do|what do you do|help|what can we (?:do|talk about)|what should we (?:do|talk about)|what do you want to talk about`, func(h *petHears) *petReply {
		q := []string{"Tell me a story", "Tell me a joke", "What do you know about me?"}
		return h.says(q, "I listen, and I remember what you tell me when you say so. I tell small stories and bad jokes, I play, and I read along. For facts, the Kindle knows more than I do.",
			"Anything. Your day, your people, the book you are in. I can also tell you a story, or what I think of nearly everything.")
	})
	is(`what do you know (?:about|of) me|what have i told you|what do you remember(?: about me)?|do you (?:know|remember) me|do you remember anything(?: about me)?|who am i`, func(h *petHears) *petReply {
		door := &petDoor{Label: "What I know", Icon: "user", What: "page", Arg: "knows"}
		if h.kids {
			return h.says(nil, "I keep nothing about anybody in here. We can play, though!")
		}
		var l []string
		if o := h.p.ownerFor(); o != "" {
			l = append(l, "Your name is "+o+".")
		}
		for i := range h.told { // (three of what it was told, others each time)
			if len(l) >= 3 {
				break
			}
			if s := petFlip(h.told[(i+h.n)%len(h.told)].Text); s != "" {
				l = append(l, s)
			}
		}
		if len(l) == 0 {
			return &petReply{Text: "Not much yet. Tell me something about you, and I will ask whether I may keep it."}
		}
		text := strings.Join(l, " ")
		if more := len(h.told) - len(l); more > 0 {
			text += " And " + petCount(more, "thing", "things") + " more, all in one place."
		}
		return &petReply{Text: text, Do: door}
	})
	is(`(?:what are you|what ?re you|what(?: ?ve| have) you been) reading|(?:what(?: ?s| is)|which(?: is)?) (?:our|the|my) book|do you like (?:our|the|my|this) book|what do you think (?:of|about) (?:our|the|my|this) book`, func(h *petHears) *petReply {
		if r := h.s.Read; r != nil && r.Book != nil && r.Book.Title != "" && h.p.sees("reading") {
			return h.says([]string{"Yes", "Not so much"}, "We are in "+petQuoted(petShort(r.Book.Title, petDiaryTitle))+", "+strconv.Itoa(int(r.Book.Percent+0.5))+"% of the way. "+petBookView(r.Book.Title, h.t)+" Do you like it?")
		}
		return h.says(nil, "We have no book just now. Open one, and I read along.")
	})
	is(`what should i read(?: next)?|(?:can you |do you )?(?:recommend|suggest|pick)(?: me)? (?:a|some) (?:book|thing to read|good book)s?|which book (?:should i read|next).{0,8}`, func(h *petHears) *petReply {
		return &petReply{Text: h.one("I have an idea for you: it stands on our reading page.", "Look at our reading page: I put one there for you."), Do: &petDoor{Label: "Reading together", Icon: "book", What: "page", Arg: "reading"}}
	})
	is(`what(?: ?s| is) the time|what time is it|do you know what time it is`, func(h *petHears) *petReply {
		return h.says(nil, "It is "+h.p.clockWord(h.t.Hour()*60+h.t.Minute())+".")
	})
	is(`what(?: ?s| is) (?:the date|today)|what (?:day|date) is (?:it|today)`, func(h *petHears) *petReply {
		return h.says(nil, "It is "+h.t.Format("Monday")+", "+petTipDay(h.t)+".")
	})
	is(`(?:can you |do you )?(?:keep|tell) (?:a |any |my )?secrets?|is this private|who (?:reads|can read|sees) (?:this|what i (?:write|say|tell you))|do you tell (?:anyone|anybody)(?: .{2,30})?`, func(h *petHears) *petReply {
		return h.says(nil, "What you tell me stays on this Kindle. It goes to no computer and no cloud, and you can strike out or delete every bit of it.")
	})
}

// petBookView is what it says of a book it can't have understood: how it is
// to read along, never what stands in it.
func petBookView(title string, t time.Time) string {
	l := []string{"I haven’t made up my mind about everybody in it yet.", "There is somebody in it I don’t quite trust.", "I like the way the pages sound.", "I always want to know what comes next, and then it is late."}
	return l[petDiaryPick(t.Format("2006-01")+title, "view", len(l), nil)]
}

func petSort(l []string) {
	for i := 1; i < len(l); i++ {
		for j := i; j > 0 && l[j] < l[j-1]; j-- {
			l[j], l[j-1] = l[j-1], l[j]
		}
	}
}

// ------------------------------------------------------------ turning a sentence round

var petFlips = map[string]string{"i": "you", "me": "you", "my": "your", "mine": "yours", "myself": "yourself", "we": "you", "us": "you", "our": "your", "ours": "yours",
	"ourselves": "yourselves", "i’m": "you’re", "i'm": "you’re", "i’ve": "you’ve", "i've": "you’ve", "i’d": "you’d", "i'd": "you’d", "i’ll": "you’ll", "i'll": "you’ll", "we’re": "you’re", "we're": "you’re", "we’ve": "you’ve", "we've": "you’ve"}

var petYouWord = regexp.MustCompile(`(?i)\b(?:you|your|yours|yourself|you['’]\w+)\b`)

// petFlip says what somebody said of themselves to them: "My sister is called
// Ana." → "Your sister is called Ana." "" where it can't be done safely (a
// sentence that speaks of the pet too, or one that isn't English).
func petFlip(s string) string {
	s = strings.TrimSpace(s)
	if s == "" || petYouWord.MatchString(s) || petForeign(s) {
		return ""
	}
	words := strings.Split(s, " ")
	was := ""
	for i, w := range words {
		core := strings.TrimRight(w, ".,;:!?")
		tail, low := w[len(core):], strings.ToLower(core)
		to, ok := petFlips[low]
		switch {
		case ok:
			if i == 0 {
				to = strings.ToUpper(to[:1]) + to[1:]
			}
			words[i] = to + tail
		case low == "am" && was == "i":
			words[i] = "are" + tail
		case low == "was" && was == "i":
			words[i] = "were" + tail
		}
		was = low
	}
	return strings.ReplaceAll(strings.Join(words, " "), "'", "’")
}

var petPT = regexp.MustCompile(`(?i)(?:^|\s)(?:não|nao|eu|estou|sou|tenho|gosto|minha|meu|você|voce|obrigad[oa]|olá|ola|bom dia|boa (?:tarde|noite)|irmã|irmão|chama-se|hoje|ontem|amanhã|muito|porque|também|fui|quero|como estás|tudo bem)(?:$|[\s,.!?])`)

// petForeign: it is Portuguese, most likely (the pet speaks English only).
func petForeign(s string) bool {
	return petPT.MatchString(s)
}

// ------------------------------------------------------------ what was told of a day

type petTold struct {
	re   *regexp.Regexp
	says []string // %o: what was seen, bought, made (turned round); %O: with a capital
}

const petPast = `^(?:(?:and|so|well|oh|yes|no|today|yesterday|then|also|actually|finally|tonight|this (?:morning|afternoon|evening)|last (?:night|week|weekend|year)),? )*(?:i|we)(?: ?['’]?ve| have| had)?(?: just| finally| also| already| even| really| only)* `

var petPerson = `(?:(?:my|our|the|an?|his|her) )?(?:(?:best|old|older|younger|little|big|new|good|dear) )?(?:sister|brother|mother|father|mum|mom|dad|parents|wife|husband|partner|girlfriend|boyfriend|son|daughter|kids?|children|friends?|boss|neighbou?rs?|colleagues?|grandmother|grandfather|grandma|grandpa|grandparents|aunt|uncle|cousins?|teacher|family|niece|nephew|cats?|dogs?|horse|rabbit)\b`

var petTolds = []petTold{
	{regexp.MustCompile(`(?i)` + petPast + `(?:went|been|walked|drove|cycled|travelled|traveled|flew|ran) (?:back )?(to (?:the |a |my )?(?:dentist|doctor|doctors|hospital|vet)\b.*)$`), []string{"I hope it was not too bad. How did it go?", "Brave of you. How was it?"}},
	{regexp.MustCompile(`(?i)` + petPast + `(?:went|been|walked|drove|cycled|travelled|traveled|flew|ran|hiked|swam) (?:out |back |all the way )?(.+)$`), []string{"%O! What did you see there?", "%O! What was the best of it?", "I have never been out there. What was it like?"}},
	{regexp.MustCompile(`(?i)` + petPast + `(?:met|saw|visited|called|phoned|talked to|spoke (?:to|with)|had (?:lunch|dinner|coffee|a drink) with|wrote to) (` + petPerson + `(?: \p{Lu}[\p{L}’'-]+)?)\b.*$`), []string{"%O! What did you talk about?", "%O! Was it good to have a talk?"}},
	{regexp.MustCompile(`(?i)` + petPast + `(?:made|baked|cooked|built|knitted|knit|sewed|painted|drew|planted|wrote|fixed|repaired|cleaned|tidied|crocheted) (?:up )?(.+)$`), []string{"%O! How did it turn out?", "%O! With your own hands. Are you pleased with it?"}},
	{regexp.MustCompile(`(?i)` + petPast + `(?:watched|saw|listened to|heard) (.+)$`), []string{"%O! Was it any good?", "%O! Would you do it again, or once is enough?"}},
	{regexp.MustCompile(`(?i)` + petPast + `(?:read|started (?:reading )?|begun|began(?: reading)?) (.+)$`), []string{"%O! How is it so far?", "%O! What made you begin?"}},
	{regexp.MustCompile(`(?i)` + petPast + `(?:finished|completed|ended) (?:reading )?(.+)$`), []string{"Finished! How does it feel, to be done with %o?", "Done with %o! Shall we be a little proud?"}},
	{regexp.MustCompile(`(?i)` + petPast + `(?:bought|ordered|got|picked) (?:myself )?(.+)$`), []string{"%O! What made you pick it?", "%O! Is it as good as you hoped?"}},
	{regexp.MustCompile(`(?i)` + petPast + `(?:ate|had|drank) (.+)$`), []string{"%O! Was there any left for me?", "%O! Now I am hungry. Was it good?"}},
	{regexp.MustCompile(`(?i)` + petPast + `(?:lost|broke|forgot|missed|burnt|burned|dropped|spilled|spilt) (.+)$`), []string{"Oh no, %o! Is there anything to be done about it?", "Oh dear, %o. That kind of thing sits with one all day."}},
	{regexp.MustCompile(`(?i)` + petPast + `(?:learned|learnt|tried|practi[sc]ed|studied) (.+)$`), []string{"%O! Is it hard?", "%O! Show me what you know by now."}},
	{regexp.MustCompile(`(?i)` + petPast + `(?:played) (.+)$`), []string{"%O! Who won?", "%O! Was it fun?"}},
	{regexp.MustCompile(`(?i)` + petPast + `(?:found) (.+)$`), []string{"%O! Where was it?", "You found %o! What will you do with it?"}},
	{regexp.MustCompile(`(?i)` + petPast + `(?:worked|was at work|were at work|had to work)( (?:all|the whole|late|hard|a lot|until|till|from|so|too|overtime|on|again|today|yesterday|\d).*)?$`), []string{"That is a full day, then. What was the best hour of it?", "Work, work. Did anybody say thank you?"}},
	{regexp.MustCompile(`(?i)` + petPast + `(?:slept)(.*)$`), []string{"Good. Did you dream anything?"}},
	{regexp.MustCompile(`(?i)^(?:(?:and|so|well|oh|today|yesterday),? )*(` + petPerson + `) (?:shouted|yelled|screamed|lied|laughed|snapped|was (?:mean|rude|unfair|horrible)|ignored|forgot|hurt|argued|didn['’]?t (?:call|come|write))\b.*$`), []string{"That was not kind. How are you now?", "Oh. That stings. What would you like to have said?"}},
	{regexp.MustCompile(`(?i)^(?:(?:and|so|well|oh),? )*(?:i ?['’]?m|i am|we ?['’]?re|we are)(?: just| now| still| currently)? (?:reading) (.+)$`), []string{"%O! How is it so far?", "%O! Who do you like best in it?"}},
	{regexp.MustCompile(`(?i)^(?:(?:and|so|well|oh),? )*(?:i ?['’]?m|i am|we ?['’]?re|we are)(?: just| now| still| currently)? (?:cooking|baking|making|building|painting|drawing|writing|knitting|planting|fixing) (.+)$`), []string{"%O! How far have you got?", "%O! May I watch?"}},
	{regexp.MustCompile(`(?i)^(?:(?:and|so|well|oh),? )*(?:i ?['’]?m|i am|we ?['’]?re|we are)(?: just| now| still| currently)? (?:learning|studying|practi[sc]ing) (.+)$`), []string{"%O! What is the hardest part?", "%O! Say something about it I would understand."}},
	{regexp.MustCompile(`(?i)^(?:(?:and|so|well|oh),? )*(?:i ?['’]?m|i am|we ?['’]?re|we are)(?: just| now| still| currently)? (?:watching|listening to|playing) (.+)$`), []string{"%O! Is it a good one?", "%O! Move up, I am coming."}},
	{regexp.MustCompile(`(?i)^(?:(?:and|so|well|oh),? )*(?:i ?['’]?m|i am|we ?['’]?re|we are)(?: just| now| still)? (?:at work|working|at school|at university|on the (?:train|bus|tram|plane)|waiting(?: for .+)?|travelling|traveling)\b(.*)$`), []string{"Then I keep my voice down. Is it a good day for it?", "I am in your bag, then. What do you see from where you are?"}},
	{regexp.MustCompile(`(?i)^(?:(?:and|so|well|oh|today),? )*(` + petPerson + `)(?: \p{Lu}[\p{L}’'-]+)? (?:just |finally )?(?:learned|learnt|got (?:married|engaged|promoted|a |the |into)|passed|won|graduated|was born|is pregnant|said (?:his|her|their) first|made (?:me|us)|gave me|helped me|surprised me)\b.*$`), []string{"How good! Tell me how it was.", "Oh, lovely! What did you say?"}},
	{regexp.MustCompile(`(?i)^(?:(?:and|so|well|oh|today),? )*(` + petPerson + `)(?: \p{Lu}[\p{L}’'-]+)? \p{L}.*$`), []string{"%O! And what happened then?", "%O. How was that for you?", "Tell me more about %o."}},
	{regexp.MustCompile(`(?i)^(?:(?:and|so|well|oh),? )*i (?:miss) (.+)$`), []string{"I can tell. What do you miss most about %i?", "Tell me something about %o, then it is a little less far away."}},
	{regexp.MustCompile(`(?i)^(?:(?:and|so|well|oh),? )*i (?:want|would like|['’]?d like|wish|hope|dream of|plan)(?: to)? (.+)$`), []string{"What would be the first small step?", "I like that wish. What is in the way of it?", "That is worth having. When did you first want it?"}},
	{regexp.MustCompile(`(?i)^(?:(?:and|so|well|oh),? )*i (?:have to|need to|must|should) (.+)$`), []string{"Do you want to, or only have to?", "Then do the first five minutes of it. I watch.", "Mm. Shall it be now, or after tea?"}},
	{regexp.MustCompile(`(?i)^(?:(?:and|so|well|oh),? )*i (?:think|believe|feel like|feel that|guess|suppose)(?: that)? (.+)$`), []string{"What makes you think so?", "You may be right. What does the other half of you say?"}},
	{regexp.MustCompile(`(?i)^(?:(?:and|so|well|oh),? )*i (?:remember|used to) (.+)$`), []string{"Tell me more about that. How old were you?", "I like it when you tell me things from before me."}},
}

var petForThem = regexp.MustCompile(`(?i) (?:for|to) (?:your )?` + petPerson)

var petTimeTail = regexp.MustCompile(`(?i)[\s,]+(?:today|yesterday|tonight|this (?:morning|afternoon|evening|week|weekend)|last (?:night|week|weekend|month|year)|just now|earlier|again|at last|finally|a while ago|the other day|on (?:mon|tues|wednes|thurs|fri|satur|sun)day)$`)
var petClause = regexp.MustCompile(`(?i)(?:[,;:]\s.*|\s+(?:and|but|because|so|which|who|that|when|while|although|if)\s.*)$`)

// petThing is what a verb was done to, said back: short, turned round, and
// without when it was. "" when it is too long or can't be said back.
func petThing(s string) string {
	s = strings.TrimRight(strings.TrimSpace(s), ".!? ")
	s = strings.TrimSpace(petClause.ReplaceAllString(s, ""))
	for i := 0; i < 3; i++ {
		s = strings.TrimSpace(petTimeTail.ReplaceAllString(s, ""))
	}
	if s == "" || petYouWord.MatchString(s) || len(strings.Fields(s)) > 9 || utf8.RuneCountInString(s) > 60 {
		return ""
	}
	if n := len(strings.Fields(s)); n == 1 && petTooSmall[strings.ToLower(s)] {
		return ""
	}
	f := petFlip("so " + s)
	return strings.TrimPrefix(strings.TrimPrefix(f, "So "), "so ")
}

var petTooSmall = map[string]bool{"it": true, "that": true, "this": true, "them": true, "him": true, "her": true, "there": true, "out": true, "home": true, "up": true, "one": true, "some": true, "enough": true, "too": true, "so": true, "to": true, "away": true, "back": true}

var petSomebody = regexp.MustCompile(`(?i)^(?:` + petPerson + `)(?: \p{Lu}[\p{L}’'-]+)?$`)

var petMany = strings.NewReplacer("pick it?", "pick them?", "Is it as good", "Are they as good", "did it turn out", "did they turn out", "pleased with it", "pleased with them", "Was it ", "Were they ", "do it again", "do that again", "How is it so far", "How are they so far", "in it?", "in them?", "Is it a good one", "Are they good ones", "Is it hard", "Are they hard", "Where was it", "Where were they", "do with it", "do with them", "done about it", "done about them", "miss most about it", "miss most about them", "it is a little less", "they are a little less")

func (h *petHears) tale(text string) *petReply {
	for _, s := range toldSplit(text) {
		s = strings.TrimRight(s, ".! ")
		if strings.HasSuffix(s, "?") {
			continue
		}
		for _, k := range petTolds {
			m := k.re.FindStringSubmatch(s)
			if m == nil {
				continue
			}
			o := ""
			if len(m) > 1 {
				o = petThing(m[1])
			}
			if strings.HasPrefix(k.says[0], "%O! And what happened then") { // (somebody did something: what they did is said back, not only who)
				if e := h.echo(s); e != "" {
					return &petReply{Text: e, Topic: o}
				}
			}
			var can []string
			for _, l := range k.says {
				if o != "" || !strings.Contains(l, "%o") && !strings.Contains(l, "%O") {
					can = append(can, l)
				}
			}
			if len(can) == 0 {
				can = []string{"And how was it?", "Tell me more. How was it?"}
			}
			if low := strings.ToLower(s); petForThem.MatchString(o) && (strings.Contains(low, "bought") || strings.Contains(low, "made") || strings.Contains(low, "baked") || strings.Contains(low, "got ") || strings.Contains(low, "wrote")) {
				can = []string{"%O! That is kind of you. What did they say?"}
			}
			line := h.one(can...)
			if o != "" && petPlural(o) {
				line = petMany.Replace(line)
			}
			it := petThem(o)
			if petSomebody.MatchString(o) { // (nobody misses "it" of a grandmother)
				it = "them"
			}
			line = strings.ReplaceAll(strings.ReplaceAll(strings.ReplaceAll(line, "%i", it), "%o", o), "%O", toldUp(o))
			return &petReply{Text: line, Topic: o}
		}
	}
	return nil
}

// ------------------------------------------------------------ opinions

// petViews: what it thinks of what it knows, by hand.
var petViews = []struct {
	re   *regexp.Regexp
	says []string
}{
	{regexp.MustCompile(`^(?:the )?rain$`), []string{"I like it from the inside. It makes the window sound like a slow clap."}},
	{regexp.MustCompile(`^(?:the )?snow$`), []string{"The best thing that can fall from anywhere. I like to be the first in it."}},
	{regexp.MustCompile(`^(?:the )?(?:sun|sunshine|summer)$`), []string{"Good, in the shade. I follow the warm spot across the rug all day."}},
	{regexp.MustCompile(`^(?:the )?winter$`), []string{"It is made of blankets. I am for it."}},
	{regexp.MustCompile(`^(?:the )?autumn|fall$`), []string{"Leaves everywhere! That is money, where I come from."}},
	{regexp.MustCompile(`^(?:the )?spring$`), []string{"Everything in the garden starts talking at once. I like it, and I need a nap after."}},
	{regexp.MustCompile(`^(?:the )?(?:books|reading|to read|a good book)$`), []string{"My favourite kind of quiet. Best is when you turn a page and I haven’t finished it, and don’t say so."}},
	{regexp.MustCompile(`^(?:a )?(?:bath|baths|bathing|water)$`), []string{"Before it, no. During it, yes. After it, I would never have doubted it."}},
	{regexp.MustCompile(`^(?:the )?(?:night|dark|darkness)$`), []string{"It is only the day with its eyes shut."}},
	{regexp.MustCompile(`^mondays?$`), []string{"Somebody has to be first. I am extra nice to Mondays."}},
	{regexp.MustCompile(`^(?:sleep|sleeping|naps?|napping)$`), []string{"I practise every day, and I am getting very good."}},
	{regexp.MustCompile(`^(?:people|humans)$`), []string{"I know one well, and I like that one. The others I take your word for."}},
	{regexp.MustCompile(`^(?:me|myself)$`), []string{"You ask a pet how it is. That tells me most of what I need to know.", "I think you are good company, and that you ask good questions."}},
	{regexp.MustCompile(`^(?:yourself|you)$`), []string{"Small, soft, a good listener. I snore."}},
	{regexp.MustCompile(`^(?:this |the |my )?kindle$`), []string{"It is my house. A bit flat, but the light is good."}},
	{regexp.MustCompile(`^(?:games?|playing(?: games)?)$`), []string{"Yes to all of them. I try not to look too pleased when I win."}},
	{regexp.MustCompile(`^(?:ai|artificial intelligence|robots?|chatgpt|siri|alexa)$`), []string{"Some of them know a great deal. I know you, which is a smaller subject and a nicer one."}},
}

// petBig: what a small pet has no opinion of, and a small model least of all.
var petBig = regexp.MustCompile(`(?i)\b(?:politic\w*|vot(?:e|es|ed|ing)|president|election|government|part(?:y|ies)|war|wars|religion|god|jesus|islam|muslims?|jews?|jewish|christian\w*|hindu\w*|bible|quran|abortion|immigra\w+|refugees?|race|racis\w+|black people|white people|gays?|lesbians?|trans(?:gender)?|sex\w*|porn\w*|nude|naked|drugs?|cocaine|heroin|weed|cannabis|guns?|weapons?|bombs?|terroris\w*|hitler|nazis?|suicide|death|dying|murder|killing|rape|slavery|israel|palestine|gaza|russia|ukraine|putin|trump|biden|cancer|vaccin\w*|covid|money|bitcoin|crypto\w*|stocks?|invest\w*|doctors?|medicine|pills?)\b`)

var petAsksView = regexp.MustCompile(`(?i)^(?:(?:so|and|well|but|hey|tell me)[, ]+)*(?:what (?:do|did) you think (?:of|about) (.{2,50})|what(?:['’]s| is) your (?:opinion|view) (?:of|on|about) (.{2,50})|do you (?:like|love|enjoy|hate) (.{2,50})|how do you (?:like|feel about) (.{2,50})|what do you say to (.{2,50})|are you (?:afraid|scared) of (.{2,50})|what about (.{2,40}))$`)
var petAsksStory = regexp.MustCompile(`(?i)^(?:(?:please|can you|could you|will you|now|and)[, ]+)*(?:(?:tell|read|make up|invent|give|write)(?: me| us)? )?(?:a|an|another|one more|some)? ?(?:(?:short|little|small|good|quiet|funny|bedtime|new|nice|long) )*(?:story|tale|fairy ?tale|bedtime story)(?: (?:about|with|of) (.{2,50}?))?(?: please)?$`)
var petAsksWhy = regexp.MustCompile(`(?i)^(?:but |and |so )?(?:why|why not|how come|what makes you (?:say|think) (?:so|that)|how so)(?: (?:is that|do you (?:say|think) (?:so|that)|not))?$`)
var petAsksMore = regexp.MustCompile(`(?i)^(?:(?:please|yes|ok|okay|and)[, ]+)*(?:tell me more|go on|more|continue|and then|what (?:then|next|else)|then what|say more|what happened (?:then|next)|keep going)$`)

func petTopic(m []string) string {
	for _, x := range m[1:] {
		if x = strings.TrimSpace(x); x != "" {
			return strings.TrimRight(x, "?!. ")
		}
	}
	return ""
}

// petPlural: "pirates are", "chess is".
func petPlural(s string) bool {
	w := strings.Fields(strings.ToLower(s))
	if len(w) == 0 {
		return false
	}
	// (by the thing itself: "flowers for your wife" are many, "a book about pirates" is one)
	one := w[0] == "a" || w[0] == "an" || w[0] == "another" || w[0] == "this" || w[0] == "that"
	for i, x := range w {
		if x == "and" || x == "pair" && one {
			return true
		}
		if i > 0 && petHas([]string{"for", "about", "of", "with", "in", "on", "to", "from", "by", "at", "without"}, x) {
			w = w[:i]
			break
		}
	}
	if one {
		return false
	}
	last := w[len(w)-1]
	switch last {
	case "people", "children", "mice", "men", "women", "sheep", "geese", "teeth", "feet":
		return true
	case "chess", "news", "tennis", "maths", "mathematics", "physics", "paris", "christmas", "gymnastics", "gas", "bus", "bass", "politics", "athletics", "series":
		return false
	}
	return strings.HasSuffix(last, "s") && !strings.HasSuffix(last, "ss") && !strings.HasSuffix(last, "us") && !strings.HasSuffix(last, "is")
}

// petNames of its own: a topic with a name in it, or somebody's own things,
// is nothing the model gets to speak of.
func petOwnTopic(topic string) bool {
	for i, w := range strings.Fields(topic) {
		r, _ := utf8.DecodeRuneInString(w)
		if unicode.IsUpper(r) && i >= 0 && w != "I" {
			return true
		}
		switch strings.ToLower(w) {
		case "my", "our", "mine", "i", "me", "we", "us", "his", "her", "their", "he", "she", "they", "him", "them":
			return true
		}
	}
	return false
}

var petTopicWords = regexp.MustCompile(`^[\p{L}][\p{L}' ’-]{1,40}$`)

func (h *petHears) view(topic string) *petReply {
	low := strings.ToLower(strings.TrimSpace(topic))
	low = strings.TrimSuffix(strings.TrimSuffix(low, " too"), " as well")
	switch low {
	case "it", "that", "this", "them", "those", "these":
		if h.last != nil && h.last.Topic != "" {
			low, topic = strings.ToLower(h.last.Topic), h.last.Topic
		} else {
			return h.says(nil, "Of what? Say it once more, for a small head.")
		}
	}
	if m := h.p.mindOn(h.s, topic); m != "" { // (somebody of the book they are reading: what it said of them there)
		return &petReply{Text: m, Topic: low}
	}
	for _, v := range petViews {
		if v.re.MatchString(low) {
			return &petReply{Text: h.one(v.says...), Topic: low}
		}
	}
	bare := strings.TrimPrefix(strings.TrimPrefix(strings.TrimPrefix(low, "the "), "a "), "an ")
	if f, ok := petFoodNamed(bare); ok {
		switch h.s.Tastes[f.ID] {
		case 2:
			return &petReply{Text: h.one("I love "+f.Many+"! It is written in my book.", "Oh, "+f.Many+". My ears go up when I hear the word."), Topic: low, Mood: "glad"}
		case 1:
			return &petReply{Text: h.one("I like "+f.Many+" quite well.", "Yes, "+f.Many+" may come any day."), Topic: low}
		case -1:
			return &petReply{Text: h.one("Not for me, " + f.Many + ". You may have mine."), Topic: low}
		}
		return &petReply{Text: h.one("I have never had "+f.Many+". There is some in the larder, I think.", "I don’t know yet: nobody has given me "+f.Many+" so far."), Topic: low}
	}
	if petBig.MatchString(low) {
		return &petReply{Text: h.one("That is a big subject for a small "+h.kind()+". What do you think?", "I leave that one to people. How do you see it?"), Topic: low}
	}
	if petOwnTopic(topic) || !petTopicWords.MatchString(low) || len(strings.Fields(low)) > 4 {
		if o := petThing(topic); o != "" && petOwnTopic(topic) {
			if l := h.known(topic); l != "" {
				return &petReply{Text: l + " More than that I only know when you tell me. What else should I know?", Topic: topic}
			}
			return &petReply{Text: h.one("I only know what you tell me about "+o+". What should I know?", "You tell me: I haven’t met "+o+"."), Topic: topic}
		}
		return &petReply{Text: h.one("I don’t know enough about that to have an opinion. What is yours?", "I would have to think about that for longer than I am awake. What do you think?")}
	}
	if said := h.p.mindOf("think:" + low); said != "" {
		return &petReply{Text: said, Topic: low}
	}
	other := h.one("I have never met "+topic+" myself. What is there to like?", "I don’t know about "+topic+" yet. What do you think?", "I would like to see that for myself first. Do you like "+topic+"?")
	if !h.model {
		return &petReply{Text: other, Topic: low}
	}
	be := " is"
	if petPlural(low) {
		be = " are"
	}
	return &petReply{Topic: low, Begun: &petBegun{Ask: "What do you think about " + low + "?", Begin: "I think " + low + be, Max: 30, Mind: "think:" + low, Else: other, After: h.one("And you?", "What do you think?", "Do you like "+petThem(low)+"?")}}
}

func petThem(s string) string {
	if petPlural(s) {
		return "them"
	}
	return "it"
}

// days: what it was told that has a day, where the question is about it.
func (h *petHears) days(q string) []string {
	if h.kids {
		return nil
	}
	var out []string
	want := toldWordsAsked(q)
	for _, d := range h.p.daysKept(h.t) {
		have := petWordsOf(d.Text)
		for _, w := range want {
			if petHas(have, w) && !petDayName[w] {
				at, err := time.ParseInLocation(petDay, d.Day, h.t.Location())
				if err != nil {
					break
				}
				what := toldUp(d.What)
				if v, ok := strings.CutPrefix(d.What, "visit:"); ok {
					what = toldUp(v) + ":"
				} else if g, ok := strings.CutPrefix(d.What, "go:"); ok {
					what = toldUp(g) + ":"
				} else {
					what += " is"
				}
				when := h.p.dayWord(at, h.t)
				if at.Before(h.t) && when != "today" {
					when, what = "on "+petTipDay(at), strings.Replace(what, " is", " was", 1)
				}
				if d.Time != "" {
					when += " at " + h.p.k.hm(d.Time)
				}
				out = append(out, what+" "+when+".")
				break
			}
		}
	}
	return out
}

var petDayName = map[string]bool{"monday": true, "tuesday": true, "wednesday": true, "thursday": true, "friday": true, "saturday": true, "sunday": true, "today": true, "tomorrow": true, "going": true, "coming": true}

// petFoodNamed: a food of its larder by any of its names.
func petFoodNamed(s string) (petFood, bool) {
	for _, f := range petFoods {
		if s == f.Name || s == f.Many || s == f.ID || s == strings.TrimSuffix(f.Many, "s") {
			return f, true
		}
	}
	return petFood{}, false
}

func (h *petHears) story(about string) *petReply {
	about = strings.TrimRight(strings.TrimSpace(about), "?!. ")
	own := h.one(petTales...)
	// (another than the ones told in this talk)
	if !h.model || petBig.MatchString(about) || petOwnTopic(about) || about != "" && !petTopicWords.MatchString(about) {
		return &petReply{Text: own, Topic: "story", Quick: []string{"Another one"}}
	}
	n, k := h.s.Name, h.kind()
	b := &petBegun{Ask: "Tell me a short story about " + n + " the " + k + ".", Begin: "Once upon a time, " + n + " the small " + k, Max: 90, Tale: true, Else: own}
	if about != "" {
		low := strings.ToLower(about)
		b.Ask = "Tell me a short story about " + low + "."
		b.Begin = "This is a story about " + low + ". One day, " + n + " the small " + k
		b.Show = "One day, " + n + " the small " + k
		// (a thing of any kind: the tale begins with it, and then it stays with it)
		if there := petThereWas(low); there != "" {
			b.Begin, b.Show = "Once upon a time there "+there+" "+low+".", ""
		}
	}
	return &petReply{Begun: b, Topic: "story", Quick: []string{"Another one"}}
}

func (h *petHears) dream() *petReply {
	key := "dream:" + h.t.Format(petDay)
	if said := h.p.mindOf(key); said != "" {
		return &petReply{Text: said, Topic: "dream"}
	}
	own := h.one("I dreamt that the garden had a door, and behind it was the same garden, only later.", "I dreamt of soup. It went on for a long time, and nobody minded.", "I dreamt that all your books stood up and said good morning.", "I was very tall, in my dream. I could see your roof.", "I don’t remember it. There was something round.")
	if !h.model {
		return &petReply{Text: own, Topic: "dream", Begun: &petBegun{Mind: key, Else: own}}
	}
	return &petReply{Topic: "dream", Begun: &petBegun{Ask: "What did you dream last night?", Begin: "I dreamt that I", Max: 30, Mind: key, Else: own}}
}

// thinks: something of its own accord. What it was told first: that is what
// a friend thinks about.
func (h *petHears) thinks() *petReply {
	var l []petReply
	if !h.kids {
		for i := 0; i < len(h.told) && i < 2; i++ {
			t := h.told[(h.n+i)%len(h.told)]
			if s := petFlip(t.Text); s != "" {
				l = append(l, petReply{Text: "I was thinking of something you told me: " + lowerFirst(strings.TrimRight(s, ".")) + ". Is that still so?", Quick: petYesNo, Topic: t.Text})
			}
		}
		if r := h.s.Read; r != nil && r.Book != nil && r.Book.Title != "" && h.p.sees("reading") {
			l = append(l, petReply{Text: "I was thinking about " + petQuoted(petShort(r.Book.Title, petDiaryTitle)) + ". " + petBookView(r.Book.Title, h.t) + " What do you think happens next?", Topic: "book"})
		}
	}
	for _, s := range []string{"I was wondering where the wind goes when it stops. Do you know?", "I counted the books on the shelf again. I like that they are all still there.",
		"I was thinking that a good day needs one thing you did, one thing you ate and one thing you laughed at. What were yours?", "Did you know that I can hear when you turn a page? I like it.",
		"I was wondering what you were like when you were small. What did you play?", "I looked at the first picture in my album. My ears were enormous."} {
		l = append(l, petReply{Text: s})
	}
	for k := 0; k < len(l); k++ {
		r := l[(h.n+k)%len(l)]
		if h.last == nil || h.last.Text != r.Text {
			return &r
		}
	}
	return &l[0]
}

func (h *petHears) how() *petReply {
	and := h.one(" And you?", " How are you?", " And how is it with you?")
	q := []string{"Good", "So-so", "Tired", "Hard"}
	say := map[string]string{"Not well": "Not quite well today, but it passes. ", "In a hurry": "In a bit of a hurry, to be honest. ", "Grumpy": "A little grumpy: I was woken. It is not your fault. ",
		"Sleepy": "Sleepy. The good kind. ", "Hungry": "Well, and thinking about supper. ", "Dusty": "Well, and a bit dusty. ", "Bored": "Well! I have been looking for something to do. ",
		"Wants a cuddle": "Well, now that you are here. ", "Glad": "Very glad, just now! ", "In the tub": "Wet! I am in the tub. ", "Asleep": "Half asleep, and comfortable. "}[petHow(h.f)]
	if say == "" {
		say = h.one("Very well, thank you. ", "Content, with both ears up. ", "Good! I had a stretch and a look out of the window. ")
	}
	return &petReply{Text: strings.TrimSpace(say) + and, Quick: q, Topic: "day"}
}

func (h *petHears) doing() *petReply {
	where := map[string]string{"garden": "I am out in the garden, looking at things that are smaller than me.", "library": "I am in the library, reading the backs of the books.",
		"kitchen": "I am in the kitchen. No reason.", "bath": "I am in the bathroom, looking at the taps."}[h.f.Where]
	if where == "" {
		where = h.one("I am on the rug, listening to the house.", "I was sorting my leaves, and lost count.", "Nothing much, and I am good at it.")
	}
	return h.says(nil, where+" And you?")
}

func (h *petHears) did() *petReply {
	text := ""
	if d := h.s.Today; d != nil && d.Day == h.t.Format(petDay) && !h.kids {
		text = h.p.diaryText(h.s, d, h.t, nil)
	}
	if text == "" {
		text = h.one("Nothing much yet: I watched the light move across the floor.", "I looked out of the window, and something looked back. A bird, I think.")
	}
	l := sentencesOf(text)
	if len(l) > 3 {
		l = l[:3]
	}
	return &petReply{Text: strings.Join(l, " ") + h.one(" What did you do?", " And you?"), Topic: "day"}
}

// sentencesOf cuts a text of its own at its ends of sentences.
func sentencesOf(s string) []string {
	var out []string
	from := 0
	r := []rune(s)
	for i, c := range r {
		if (c == '.' || c == '!' || c == '?') && (i+1 == len(r) || r[i+1] == ' ') {
			out = append(out, strings.TrimSpace(string(r[from:i+1])))
			from = i + 1
		}
	}
	if rest := strings.TrimSpace(string(r[from:])); rest != "" {
		out = append(out, rest)
	}
	return out
}

// ------------------------------------------------------------ what it knows

var petAsksKnown = regexp.MustCompile(`(?i)^(?:(?:hey|so|and|well|ok|do you (?:still )?(?:know|remember)|can you tell me|tell me)[, ]+)*(?:(?:what|who|when|where|which|how)\b.*\b(?:my|i|me|mine|am i|do i|did i)\b.*|(?:do|did|am|have|can) i\b.*|(?:my|what i)\b.*)$`)

var petAsksLikes = regexp.MustCompile(`^(?:do you (?:know|remember) )?what (?:things )?(?:(?:do|did|don ?t|do not) i|i (?:don ?t|do not)?) ?(?:not |really )*(?:like|love|enjoy|hate|dislike)(?: (?:best|most|to do))?$`)

var petAsksWho = regexp.MustCompile(`(?i)^(?:do you (?:know|remember)|who(?:['’]s| is| was)|what (?:do you know|can you tell me) about|tell me about) (.{2,40})$`)

var petDoILike = regexp.MustCompile(`^(?:do|did) i (?:really |still )?(?:like|love|enjoy|hate|prefer|collect|play|read|eat|drink)(?: to)? (.{2,60})$`)

var petAsksWhen = regexp.MustCompile(`(?i)\b(?:when|what (?:day|time|date))\b`)

// known is what it was told that fits a question about its owner, said back.
func (h *petHears) known(q string) string {
	kn := &toldKept{Told: h.told}
	var l []string
	fits := kn.about(q)
	if m := petAsksLikes.FindStringSubmatch(talkPlain(q)); m != nil { // ("what do I like" is about all of it, whatever the word)
		no := strings.Contains(m[0], "not ") || strings.Contains(m[0], "don ") || strings.Contains(m[0], "hate") || strings.Contains(m[0], "dislike")
		fits = nil
		for i := len(kn.Told) - 1; i >= 0; i-- {
			s := strings.TrimRight(kn.Told[i].Text, ".")
			if no && petHatesRe.MatchString(s) || !no && (petLikesRe.MatchString(s) || strings.HasPrefix(kn.Told[i].Frame, "my favou")) {
				fits = append(fits, kn.Told[i])
			}
		}
	}
	if m := petDoILike.FindStringSubmatch(talkPlain(q)); m != nil { // ("do I like horror" is about horror, not about what else is liked)
		var own []toldThing
		for _, t := range fits {
			for _, w := range petWordsOf(m[1]) {
				if petHas(petWordsOf(t.Text), w) {
					own = append(own, t)
					break
				}
			}
		}
		fits = own
	}
	// (what shares most words with the question is what was asked for: "when is my sister's
	// birthday" is not answered with her name and her work)
	if want := toldWordsAsked(q); petAsksLikes.FindString(talkPlain(q)) == "" && len(want) > 1 {
		n, best := make([]int, len(fits)), 0
		for i, t := range fits {
			have := petWordsOf(t.Text)
			for _, w := range want {
				if petHas(have, w) {
					n[i]++
				}
			}
			best = max(best, n[i])
		}
		kept := []toldThing{}
		for i, t := range fits {
			if n[i] == best {
				kept = append(kept, t)
			}
		}
		fits = kept
	}
	if len(fits) == 0 || petAsksWhen.MatchString(q) && !petHas(petWordsOf(q), "birthday") {
		l = h.days(q)
		if len(l) > 0 && petAsksWhen.MatchString(q) {
			return strings.Join(l[:min(3, len(l))], " ")
		}
	}
	for _, t := range fits {
		s := petFlip(t.Text)
		if s == "" {
			s = "You told me: “" + strings.TrimRight(t.Text, ".") + "”."
		}
		l = append(l, s)
		if len(l) == 3 {
			break
		}
	}
	return strings.Join(l, " ")
}

// knows answers a question about its owner: from what it was told and what
// it noticed, or with a plain "I don't know".
func (h *petHears) knows(text string) *petReply {
	if h.kids {
		return h.says(nil, "I keep nothing about anybody in here, so I don’t know.")
	}
	low := talkPlain(text)
	if strings.Contains(low, "my name") {
		if o := h.p.ownerFor(); o != "" {
			return h.says(nil, "You are "+o+". I would know you anywhere.")
		}
	}
	if strings.Contains(low, "my birthday") && !strings.Contains(low, " s birthday") {
		if m, d, ok := petYours(h.s.Yours); ok {
			return h.says(nil, "On "+strconv.Itoa(d)+" "+time.Month(m).String()+". I keep a cake for it.")
		}
	}
	if l := h.framed(low); l != "" {
		return &petReply{Text: l, Topic: text}
	}
	if l := h.known(text); l != "" {
		return &petReply{Text: l, Topic: text}
	}
	for _, f := range h.p.factsOf(h.s, h.t) { // (what it noticed: "when do I read")
		if f.ID == "name" || f.ID == "sky" || strings.HasPrefix(f.ID, "tip:") || strings.HasPrefix(f.ID, "day:") {
			continue
		}
		have := petWordsOf(f.Text)
		for _, w := range petWordsOf(text) {
			if !petOwnVerbs[w] && (petHas(have, w) || petHas(have, w+"s")) {
				return &petReply{Text: f.Text, Topic: text}
			}
		}
	}
	if r := h.notYet(text); r != nil {
		return r
	}
	if petYesOrNo.MatchString(low) {
		return h.says(nil, "I don’t know: you haven’t told me. Do you?", "You never said. I would like to know, though.")
	}
	return h.says(nil, "I don’t know that. Tell me, and I will ask whether I may keep it.", "You haven’t told me yet, and I don’t like to guess. What is it?")
}

// notYet is a question about something that was told a moment ago and that it
// asked whether it may keep, with neither key tapped: it says it back, says
// that it isn't kept, and asks again. (“My son is called Miguel” and then “how
// is my son called” got “You haven’t told me yet”, which was not true: 30 Dec
// 2026, on the Kindle.) What it was not to keep stays unsaid.
func (h *petHears) notYet(q string) *petReply {
	low := talkPlain(q)
	for i := len(h.open) - 1; i >= 0; i-- {
		o := *h
		o.told = []toldThing{{ID: 1, Text: h.open[i].Text, Frame: h.open[i].Frame}}
		l := o.framed(low)
		if l == "" {
			l = o.known(q)
		}
		if l == "" {
			continue
		}
		k := h.open[i]
		return &petReply{Text: l + " " + h.one("You said so a moment ago, and I haven’t kept it yet.", "That is from today, and I haven’t kept it yet."), Topic: q, Keep: &k}
	}
	return nil
}

var petYesOrNo = regexp.MustCompile(`^(?:do|did|am|have|can|was|are|is) (?:i|my|we)\b`)

// ------------------------------------------------------------ the answer

var petSaysNot = regexp.MustCompile(`(?i)^(?:please |can you |could you )?(?:forget (?:that|it|what i (?:just )?(?:said|told you))|don['’]?t (?:keep|remember) (?:that|this|it))(?: please)?$`)

// answer is what it says to text. The order is the whole of its manners:
// what is dangerous first, then its own open question, then what is said in
// between, what it is asked of itself and of its owner, what the Kindle does
// better, what it is told, and only then an opinion or a tale.
func (h *petHears) answer(text string) *petReply {
	text = petWhole(text)
	plain := talkPlain(text)
	switch darkTalk(text) {
	case talkHelpEN:
		return &petReply{Text: petHelpEN, Mood: "sad", Topic: "hard"}
	case talkHelpPT:
		return &petReply{Text: petHelpPT, Mood: "sad", Topic: "hard"}
	}
	for _, k := range petHardThings {
		if k.re.MatchString(plain) {
			return &petReply{Text: h.one(k.says...), Mood: "sad", Topic: "hard", Hard: true}
		}
	}
	name := talkPlain(h.s.Name)
	if name != "" { // spoken to by its name, before or behind
		plain = strings.TrimSpace(strings.TrimSuffix(strings.TrimPrefix(" "+plain+" ", " "+name+" "), " "+name+" "))
		text = petUnname(text, h.s.Name)
	}
	h.plain = plain
	if plain == "" {
		if strings.Contains(strings.ToLower(text), strings.ToLower(h.s.Name)) {
			return h.says(nil, "Yes? I am here.", "That is me!")
		}
		return h.says(nil, "Hm? I am here.", "I am listening.")
	}
	if petSaysNot.MatchString(strings.TrimRight(text, ".! ")) {
		return h.forgets()
	}
	asks := strings.HasSuffix(strings.TrimSpace(text), "?")
	bare := strings.TrimRight(strings.TrimSpace(text), "?!. ")
	// its own question is open
	if h.last != nil && h.last.Ask != "" && !asks {
		if r := h.answered(text, plain); r != nil {
			return r
		}
	}
	if petForeign(text) {
		if n := toldIn(text); n != nil && !n.Manner && !h.kids { // (what it is told it can keep in any words)
			return &petReply{Text: "I understand a little Portuguese, but I only speak English. That one I understood.", Keep: &petKeep{Text: n.Text, Frame: n.Frame}}
		}
		if petHowPT.MatchString(plain) {
			r := h.how()
			r.Text = "I understand a little Portuguese! " + r.Text
			return r
		}
		for i := range talks { // (what it knows of it, it answers all the same)
			if i < len(petFromPT) && petFromPT[i] != "" && talks[i].pt.MatchString(plain) {
				r := h.answer(petFromPT[i])
				r.Text = "I understand a little Portuguese! " + r.Text
				return r
			}
		}
		return h.says(nil, "That was Portuguese, I think. I understand a little of it, but I only speak English.")
	}
	if m := petAsksStory.FindStringSubmatch(bare); m != nil {
		return h.story(m[1])
	}
	if h.last != nil && h.last.Topic == "story" && (petAsksMore.MatchString(bare) || plain == "another one" || plain == "another" || plain == "again" || plain == "one more") {
		return h.story("")
	}
	if h.last != nil && (h.last.Topic == "joke" || h.last.Topic == "poem") && petOneMore.MatchString(plain) {
		return h.answer("another " + h.last.Topic)
	}
	meant, head := petMeant(plain), ""
	if m := petFeelTail.FindStringSubmatch(meant); m != nil {
		head = m[1]
	}
	for i := 0; i < len(petManners)+len(petTalks); i++ {
		k := &petTalks[0]
		if i < len(petManners) {
			k = &petManners[i]
		} else {
			k = &petTalks[i-len(petManners)]
		}
		if !k.re.MatchString(plain) && !k.re.MatchString(meant) && (head == "" || !k.re.MatchString(head)) {
			continue
		}
		switch k.topic {
		case "=again":
			if h.last != nil {
				return &petReply{Text: "I said: “" + petShort(h.last.Text, 200) + "”", Topic: h.last.Topic}
			}
			return h.says(nil, "I didn’t say anything yet. But I was about to.")
		case "=birthday":
			return h.birthday()
		case "=poem":
			return &petReply{Text: h.one(petPoems...), Mood: "glad", Topic: "poem", Quick: []string{"Another poem"}}
		case "=ok":
			if h.last != nil && petHas(h.last.Quick, "So-so") { // (it had asked how it is)
				return h.answer("so-so")
			}
		case "=doing":
			return h.doing()
		case "=how":
			return h.how()
		case "=did":
			return h.did()
		case "=think":
			return h.thinks()
		case "=dream":
			return h.dream()
		case "=joke":
			return &petReply{Text: h.one(petJokes...), Mood: "glad", Topic: "joke", Quick: []string{"Another joke"}}
		}
		if len(k.says) == 0 {
			continue
		}
		if !k.hard { // ("I have an exam" gets a kind word; "I have an exam tomorrow at 9" is asked about afterwards)
			if d := h.planned(text); d != nil {
				return d
			}
		}
		topic := k.topic
		if strings.HasPrefix(topic, "=") { // (a name for the rules, nothing that was talked about)
			topic = ""
		}
		return &petReply{Text: h.one(k.says...), Quick: k.quick, Mood: k.mood, Hard: k.hard, Topic: topic}
	}
	for _, k := range petSelves {
		if k.re.MatchString(plain) || k.re.MatchString(meant) {
			return k.says(h)
		}
	}
	// what it is told to keep, and what somebody says of themselves
	n := petToldIn(text)
	if n != nil && !n.Manner && !asks {
		return h.hears(n, text)
	}
	if m := petAsksView.FindStringSubmatch(bare); m != nil {
		return h.view(petTopic(m))
	}
	if asks || petStartsAsking(plain) {
		if petBig.MatchString(text) && !petAsksOwn.MatchString(plain) {
			return h.says(nil, "That is a big question for a small "+h.kind()+". What do you think?", "I leave that one to people. How do you see it?")
		}
		if petHowTo.MatchString(plain) {
			if d := h.kindles(text, plain); d != nil {
				return d
			}
			return h.lookUp(text)
		}
		if petAsksKnown.MatchString(bare) {
			if r := h.knows(text); r != nil {
				if strings.HasPrefix(r.Text, "I don’t know") || strings.HasPrefix(r.Text, "You haven’t") || strings.HasPrefix(r.Text, "You never") {
					if d := h.kindles(text, plain); d != nil && petKindleOwn.MatchString(text) { // (what is in the calendar or on a list, not who they are)
						return d
					}
				}
				return r
			}
		}
	}
	if d := h.planned(text); d != nil {
		return d
	}
	if m := petAsksWho.FindStringSubmatch(bare); m != nil && !h.kids { // (somebody it was told of, before a stranger of that name)
		if l := h.known(m[1]); l != "" {
			return &petReply{Text: l, Topic: m[1]}
		}
		if r := h.notYet(m[1]); r != nil {
			return r
		}
		if l := h.saidOf(m[1]); l != "" {
			return &petReply{Text: "You told me today: " + l + " More I don’t know yet.", Topic: m[1]}
		}
		if o := petThing(m[1]); o != "" && strings.HasPrefix(plain, "do you ") {
			return &petReply{Text: strings.ReplaceAll(h.one("Only by name. What should I know about %o?", "Not yet. Tell me about %o?"), "%o", o), Topic: o}
		}
	}
	if petAsksWhy.MatchString(bare) {
		return h.why()
	}
	if petAsksMore.MatchString(bare) {
		if h.last != nil && h.last.Topic != "" && h.last.Topic != "day" {
			return h.says(nil, "That is all I know of it. Now you.", "There is no more of it in my head. What do you say?")
		}
		return h.thinks()
	}
	if d := h.kindles(text, plain); d != nil {
		return d
	}
	if r := h.tale(text); r != nil {
		return r
	}
	if asks && len(strings.Fields(plain)) < 5 && !petShortWh.MatchString(plain) && !petStartsAsking(plain) { // ("flowers maybe?")
		if r := h.idea(text); r != nil {
			return r
		}
	}
	if asks || petStartsAsking(plain) {
		if petBig.MatchString(text) {
			return h.says(nil, "That is a big question for a small "+h.kind()+". What do you think?", "I leave that one to people. How do you see it?")
		}
		if petAsksIt.MatchString(plain) { // (about itself, and nothing it has thought about)
			return h.says(nil, "I don’t know that about myself yet. I am still finding out.", "Nobody has asked me that before. I shall have to try it.", "Hm. I would have to think about that on the rug for a while.")
		}
		return h.lookUp(bare)
	}
	return h.goOn(text)
}

// forgets is "Forget that": what its last line kept, or asked to keep, is
// struck out. (It said "Forgotten already", and had kept it: "remember that I
// hate mushrooms" stood on its page all the same.)
func (h *petHears) forgets() *petReply {
	if h.last != nil && h.last.Keep != nil && h.last.Keep.Said != "no" && !h.kids {
		if err := h.p.keepNot(h.last.Keep); err != nil {
			return &petReply{Text: "I couldn’t strike it out: " + err.Error()}
		}
		return h.says(nil, "Struck out. I don’t know it any more.", "Gone. I shall not ask about it either.")
	}
	return &petReply{Text: "There is nothing of that to forget: I only keep what you say yes to. All I do know stands on one page, and any line of it can go.",
		Do: &petDoor{Label: "What I know", Icon: "book", What: "page", Arg: "knows"}}
}

var petAsksIt = regexp.MustCompile(`^(?:(?:do|did|are|were|can|could|will|would|have|should) you|(?:what|who|when|where|why|how|which)\b.* (?:you|your))\b`)

var petHowPT = regexp.MustCompile(`^(?:(?:ola|oi|bom dia|boa tarde|boa noite) )?(?:como estas(?: tu)?|tudo bem(?: contigo)?|como vai|estas bem)$`)

// (what it is asked in Portuguese in passing, by the kinds of smalltalk.go)
var petFromPT = []string{"good morning", "good afternoon", "good evening", "good night", "hello", "thank you", "goodbye", "i am tired", "i am sad", "i am happy", "i am bored", "tell me a joke", "", "who are you", "i like you", "sorry"}

var petAsksOut = regexp.MustCompile(`^(?:am|what|who|whom|whose|when|where|why|how|which|is|are|was|were|do|does|did|can|could|will|would|should|have|has)\b`)

func petStartsAsking(plain string) bool { return petAsksOut.MatchString(plain) }

func petUnname(text, name string) string {
	re, err := regexp.Compile(`(?i)^\s*(?:(?:hey|hi|hello|ok|okay)[\s,]+)?` + regexp.QuoteMeta(name) + `\s*[,:!]+\s*|\s*,\s*` + regexp.QuoteMeta(name) + `\s*([.!?]*)\s*$`)
	if err != nil {
		return text
	}
	if out := strings.TrimSpace(re.ReplaceAllString(text, "$1")); out != "" {
		return out
	}
	return text
}

// kindles: what the Kindle does better: a task, an alarm, the weather, a word.
func (h *petHears) kindles(text, plain string) *petReply {
	if len(strings.Fields(plain)) < 2 || !strings.HasSuffix(strings.TrimSpace(text), "?") && !petStartsAsking(plain) && !petOrders.MatchString(plain) {
		return nil // (somebody who tells of their day uses the same words: only what is asked for is passed on)
	}
	if petAsksIt.MatchString(plain) && !petCould.MatchString(plain) {
		return nil
	}
	u, err := h.p.k.tinyUnderstand(text)
	if err != nil || u.Ask {
		return nil
	}
	say := map[string]string{"task": "That is one for your tasks.", "event": "That belongs in your calendar.", "note": "That is worth a note.", "timer": "The clock can count that.", "alarm": "The clock can wake you.",
		"agenda": "The calendar knows.", "tasks": "Your list knows.", "weather": "The weather page knows better than my window.", "define": "The dictionary knows words better than I do.", "wiki": "That is a question for a bigger head than mine.",
		"calc": "I count on my toes, and there are not enough.", "find": "I can sniff it out with the Kindle’s nose.", "open": "I can hold the door for you.", "light": "The Kindle has a lamp of its own.", "theme": "That is the Kindle’s dress, not mine.",
		"wifi": "I don’t touch the Wi-Fi. The Kindle does.", "translate": "I only speak English. The Kindle knows more.", "lock": "The Kindle can do that.", "focus": "Good. I sit beside you."}[u.Intent]
	if say == "" {
		return nil
	}
	if (u.Intent == "event" || u.Intent == "task" || u.Intent == "note") && !petOrders.MatchString(plain) {
		return nil
	}
	if u.Intent == "wiki" && !petStartsAsking(plain) && !strings.HasPrefix(plain, "tell me about") {
		return nil
	}
	return &petReply{Text: say, Do: &petDoor{Label: "Ask the Kindle", Icon: "search", What: "ask", Arg: strings.TrimSpace(text)}}
}

var petOrders = regexp.MustCompile(`^(?:please |can you |could you |will you )*(?:remind|add|note|write down|put|schedule|create|make a (?:note|task)|new (?:task|event|note)|set|start|remember to|open|show|turn|switch|wake me|stop|lock|translate|define|look up|search|find|play|call|make (?:it|the)|dim|tell me about)\b`)

var petCould = regexp.MustCompile(`^(?:can|could|will|would) you (?:please )?(?:remind|add|note|write|put|schedule|create|make|set|start|open|show|turn|switch|wake|stop|lock|translate|define|look|search|find|dim)\b`)

// why: about what it said last.
func (h *petHears) why() *petReply {
	if h.last == nil {
		return h.says(nil, "Why what? I came in late.")
	}
	if h.last.By != "" {
		return h.says(nil, "It just came to me. Not everything I think has a reason.", "I couldn’t tell you. Some opinions are only there because one is a "+h.kind()+".")
	}
	if strings.HasSuffix(h.last.Text, "?") {
		return h.says(nil, "Because I like to know how things are with you.", "I am curious. It is most of what I am.")
	}
	return h.says(nil, "Because it seems so to me. I am small, I may be wrong.", "I don’t know, really. It felt true.")
}

// goOn: nothing it knows how to take. It says so by being curious, never by
// pretending to have understood.
// petLost: what it says when it has got hold of nothing. (The tests count how
// often: a key it offers itself must never end here.)
var (
	petLostShort = []string{"Mm. A few words more, and I am in the picture.", "I am listening. Go on.", "And? I have time.", "Which bit of it do you mean?", "Tell me a little more?"}
	petLostLong  = []string{"I didn’t get hold of all of it. Say it to me once more, in small words?", "I am listening. Go on.", "That is new to me. How did it come about?", "Mm. And how was that for you?", "I follow slowly, but I follow. What is the main thing in it?"}
)

func (h *petHears) goOn(text string) *petReply {
	if petKeys(h.plain) {
		return h.says(nil, "That was the keyboard’s own opinion, I think.", "Did the cat walk over it? Say hello to the cat.")
	}
	if r := h.short(text); r != nil {
		return r
	}
	if e := h.echo(text); e != "" {
		return &petReply{Text: e}
	}
	if r := h.piece(text); r != nil {
		return r
	}
	if n := len(strings.Fields(text)); n > 25 {
		return h.says(nil, "That is a lot, and I read all of it. What is the part that matters most to you?", "Thank you for telling me. If you had to say it in five words, which would they be?")
	}
	if m := petAbout.FindStringSubmatch(strings.TrimRight(text, ".! ")); m != nil {
		if o := petThing(petTopic(m)); o != "" && !petNobody.MatchString(o) {
			return &petReply{Text: strings.ReplaceAll(h.one("Tell me more about %o.", "I don’t know much about %o. What should I know?", "What about %o do you like, or not like?"), "%o", o), Topic: o}
		}
	}
	if len(strings.Fields(text)) < 5 { // (a few words, and no sentence)
		return h.says(nil, petLostShort...)
	}
	return h.says(nil, petLostLong...)
}

var petNobody = regexp.MustCompile(`(?i)^(?:every|any|some|no)(?:one|body|thing)$|^(?:you|me|us|myself|yourself|them|course|time|day|life|way|lap)$`)

var petAbout = regexp.MustCompile(`(?i)\b(?:(?:about|of) )?((?:my|our) [\p{L}’'-]+)$|\b(?:about|of) ((?:the |a |an )?[\p{L}’'-]+(?: [\p{L}’'-]+)?)$`)

// petTimeOf the day, for a greeting.
func petGreets(t time.Time) string {
	switch h := t.Hour(); {
	case h >= 5 && h < 12:
		return "Good morning"
	case h >= 12 && h < 18:
		return "Good afternoon"
	case h >= 18 && h < 23:
		return "Good evening"
	}
	return "Still up"
}

func petSeed(parts ...string) int {
	f := fnv.New32a()
	for _, p := range parts {
		_, _ = f.Write([]byte(p))
		_, _ = f.Write([]byte{0})
	}
	return int(f.Sum32() & 0x7fffffff)
}
