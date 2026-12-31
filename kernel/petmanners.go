package main

// The pet's manners in a talk, the second half of its rules (petwords.go has
// the first): what people type in a hurry, big news of a life, advice, feasts
// of its owner's, and what it is asked about itself, its room and its keeping
// of secrets. Looked at before the general ones.

import (
	"regexp"
	"strconv"
	"strings"
)

// petQuick: what people type in a hurry, as it is meant.
var petQuick = []struct {
	re *regexp.Regexp
	to string
}{
	{regexp.MustCompile(`\bh+i+\b|\bhi+ya\b|\bheya\b|\bhe+y+\b|\bhel+o+\b`), "hi"},
	{regexp.MustCompile(`\bgn\b|\bgood ?ni(?:te|ght)+\b|\bnighty?(?: night)?\b|\bnite\b`), "good night"},
	{regexp.MustCompile(`\bgm\b|\bmornin[g]?\b$`), "good morning"},
	{regexp.MustCompile(`\bty(?:sm)?\b|\bthx\b|\bthanx\b|\btks\b|\btnx\b`), "thank you"},
	{regexp.MustCompile(`\bidk\b|\bdunno\b`), "i don t know"},
	{regexp.MustCompile(`\bwyd\b`), "what are you doing"},
	{regexp.MustCompile(`\bhru\b|\bhow r u\b`), "how are you"},
	{regexp.MustCompile(`\bu\b`), "you"},
	{regexp.MustCompile(`\bur\b`), "your"},
	{regexp.MustCompile(`\br\b`), "are"},
	{regexp.MustCompile(`\bpls\b|\bplz\b`), "please"},
	{regexp.MustCompile(`\bgonna\b`), "going to"},
	{regexp.MustCompile(`\bwanna\b`), "want to"},
	{regexp.MustCompile(`\bgotta\b`), "have to"},
	{regexp.MustCompile(`^(?:(?:lol|haha+|hehe+|aw+|wow|ugh|omg|damn|yay|btw|hey|oh|well|so|and|but|please|no) )+`), ""},
	{regexp.MustCompile(`(?: (?:my dear|dear|darling|sweetie|sweetheart|honey|buddy|pal|mate|bro|bruh|dude|man|little fox|little bird|little cat|little owl|fr|rn|lmao|ngl))+$`), ""},
	{regexp.MustCompile(`^(?:sup|wassup|whats up|what s up|heya|hiya|yo+|howdy)$`), "hello"},
	{regexp.MustCompile(`^(?:bruh|bro|dude|man)$`), "hmm"},
	{regexp.MustCompile(`(?: i guess| i suppose| tbh| lol| haha| i think| really| actually| to be honest)+$`), ""},
}

// petMeant puts what was typed in a hurry into whole words.
func petMeant(plain string) string {
	out := plain
	for _, q := range petQuick {
		if s := strings.TrimSpace(q.re.ReplaceAllString(out, q.to)); s != "" {
			out = s
		}
	}
	return out
}

var petManners = []petTalkKind{
	// ill, in hospital, big and hard
	{petTalk(`(?:i|my .{2,30}|we|he|she)(?: ?s)? (?:have|has|got|had|was diagnosed with|were diagnosed with|got diagnosed with) (?:.{0,20} )?(?:cancer|a tumou?r|dementia|alzheimers?|parkinsons?|leukemia|a stroke|a heart attack|a miscarriage)(?: .{0,30})?`),
		[]string{"Oh. I am so very sorry. That is too big for one rug. I am a small pet in a Kindle, I can sit with you and listen, and I hope there is a person near you who can hold your hand. Who is with you in this?"}, nil, "sad", true, "hard"},
	{petTalk(`(?:my .{2,30}|he|she|i ?(?: ?m| am))(?: is| are| was| were)? (?:still |back )?(?:in|in the|taken to|going to) (?:the )?hospital(?: .{0,30})?|my .{2,30} (?:had an accident|is very ill|is very sick|is dying|isn ?t doing well)`),
		[]string{"I am sorry. That is a long kind of waiting. How are you holding up yourself?", "Oh no. I hope it is in good hands there. Have you got somebody with you today?"}, nil, "sad", true, "sad"},
	{petTalk(`my .{2,30} (?:left me|broke up with me|dumped me|moved out|cheated on me)(?: .{0,30})?|(?:we|my parents) (?:are getting|got) (?:divorced|a divorce)`),
		[]string{"Oh, that hurts. I am sorry. It says nothing about how much you are worth. Do you want to tell me how it went?", "I am sorry. Come and sit. You don’t have to be brave in here."}, []string{"Just sit with me", "Some advice"}, "sad", true, "sad"},
	{petTalk(`(?:we|i) (?:had|have had|just had) (?:a |another |an )?(?:big |bad |terrible |stupid )?(?:fight|argument|row|quarrel)(?: .{0,30})?|(?:we|i) (?:argued|fought)(?: .{0,30})?`),
		[]string{"That leaves a noise in one’s head for a while. Do you want to be right today, or friends again tomorrow?", "Oh. Those are tiring. What do you wish they had understood?"}, nil, "sad", true, "sad"},
	{petTalk(`i(?: ?m| am) (?:so |very |a bit |a little |really |still )*drunk`),
		[]string{"Then drink a big glass of water with me, and nothing that has wheels. How was the evening?"}, nil, "", false, "ill"},
	// not something
	{petTalk(`i(?: ?m| am) not (?:so |very |that |really |at all )*(?:tired|sleepy|sad|worried|afraid|scared|nervous|angry|stressed|lonely|cold|ill|sick|bored)(?: .{0,20})?`),
		[]string{"Good! Then what shall we do with you?", "That is good to hear. What are you, then?"}, nil, "glad", false, "good"},
	{petTalk(`i(?: ?m| am) not (?:so |very |that |really )*(?:hungry|thirsty)(?: .{0,20})?`),
		[]string{"Me neither. Well, perhaps a crumb.", "Then we save it for later."}, nil, "", false, ""},
	{petTalk(`it ?s (?:fine|ok|okay|all right|alright|nothing)(?: now| for me)?|never ?mind|forget it|it doesn ?t matter`), []string{"If it stops being fine, you know where the rug is.", "All right. We can also talk about nothing."}, nil, "", false, ""},
	{petTalk(`i(?: ?m| am) (?:ok|okay|alright|all right|fine|doing (?:ok|okay|fine|all right))`),
		[]string{"Good. Is it a real fine, or the polite one?", "All right, then. What was on today?"}, nil, "", false, "good"},
	// a feast of its owner's, and everybody's
	{petTalk(`(?:it ?s |it is |today is |today ?s |yesterday was )*my birthday(?: is)?(?: today| yesterday)?`), nil, nil, "glad", false, "=birthday"},
	{petTalk(`(?:a )?(?:merry|happy) (?:christmas|xmas)(?: to you)?(?: too)?`), []string{"Merry Christmas! I have hung a ribbon on the bookcase. Who are you with today?", "And to you! Is there something that smells of cinnamon?"}, nil, "glad", false, ""},
	{petTalk(`(?:a )?happy new year(?: to you)?(?: too)?`), []string{"Happy New Year! I wish you good chapters in it, and short bad ones.", "And to you! What would you like the new one to have more of?"}, nil, "glad", false, ""},
	{petTalk(`(?:a )?happy (?:easter|halloween|birthday|valentines?(?: day)?)(?: to you)?(?: pip)?(?: too)?`), []string{"Oh, thank you! The same to you, and something sweet with it.", "How kind! I shall put on my hat."}, nil, "glad", false, ""},
	{petTalk(`(?:i(?: ?m| am)|we(?: ?re| are)) (?:getting married|engaged|expecting(?: a baby)?|(?:having|going to have) (?:a (?:baby|child|boy|girl)|twins)|going to be (?:parents|a (?:mum|mom|dad|mother|father|aunt|uncle)))(?: .{0,40})?|i(?: ?m| am) pregnant|i proposed(?: .{0,30})?|(?:he|she|they) said yes`),
		[]string{"Oh! Oh, that is wonderful! Sit down and tell me everything, from the start.", "That is the best news of the whole week! Who knows already?"}, nil, "glad", false, "good"},
	{petTalk(`(?:i(?: ?m| am)|we(?: ?re| are)) moving(?: house| out| away| to .{2,40}?)?(?: next .{2,10}| soon| in .{2,12})?`),
		[]string{"A new window to look out of! Are you more glad, or more sorry to go?", "That is a big box of a thing. What will you miss?"}, nil, "", false, "moving"},
	// reading, by numbers
	{petTalk(`i(?: ?ve| have)?(?: just)? read (?:for )?(?:\d+|a few|many|some|two|three|ten|twenty|an?) (?:more )?(?:pages?|chapters?|minutes|hours?)(?: .{0,30})?`),
		[]string{"Good! Where are they now, the people in it?", "That counts. Was it hard to stop?"}, nil, "glad", false, "read"},
	{petTalk(`i(?: ?ve| have)? (?:did|done|finished|got done with) (?:my |all my |the |all the )?(?:homework|work|chores|dishes|laundry|shopping|cleaning|tasks|exercise|workout|taxes|essay|report)(?: .{0,30})?`),
		[]string{"Done is a lovely word. Sit down for five minutes and enjoy it.", "Well done! What comes now, something nice?"}, nil, "glad", false, "good"},
	// about the talk itself
	{petTalk(`you (?:don ?t|do not|didn ?t|never) (?:understand|get|listen to) (?:me|it|that|anything)|you(?: ?re| are) (?:not making sense|confused|wrong)|that ?s (?:wrong|not right|not true|not what i (?:said|meant|asked)|nonsense)|that (?:is|was) not what i (?:said|meant|asked)|(?:that )?makes no sense|what are you (?:talking about|saying)|i (?:didn ?t|did not) (?:say|mean|ask) that`),
		[]string{"Then I got it wrong. I am small, and I read slowly. Say it to me once more, in other words?", "Sorry! My ears were crooked. How did you mean it?"}, nil, "", false, ""},
	{petTalk(`you(?: ?ve| have)?(?: already)? (?:said|told me|asked)(?: me)? (?:that|this|it)(?: already| before| twice)?|you(?: ?re| are) repeating yourself|you keep saying that`),
		[]string{"Did I? I have only so many words, and I am fond of some of them.", "Then let us have a new one. What did you see today that you hadn’t seen before?"}, nil, "", false, ""},
	{petTalk(`(?:are )?you there|hello are you there|anybody (?:there|home)|you up|are you up`), []string{"Here! What is it?", "Yes, on the rug. Come in."}, nil, "", false, ""},
	{petTalk(`(?:tell me )?(?:something|anything)(?: nice| interesting| new| about you(?:rself)?)?|say something(?: nice| interesting)?|surprise me|talk to me|let ?s (?:talk|chat)`), nil, nil, "", false, "=think"},
	{petTalk(`(?:tell me )?(?:a|your) secret|do you have (?:a|any) secrets?`), []string{"I once hid a crumb under the rug, and it is still there. Now you know where.", "I practise looking surprised, for when you come in. It is only half practice.", "I like the page numbers more than some of the pages."}, nil, "", false, ""},
	{petTalk(`(?:can you |please )?(?:write|make|tell|say|recite)(?: me)? (?:a|another|some) (?:short |little )?(?:poem|rhyme|poetry|haiku|verse)|(?:(?:a|another|one more) )?(?:poem|rhyme)(?: please)?`), nil, nil, "glad", false, "=poem"},
	{petTalk(`good ?bye|bye(?: bye)?|see (?:you|ya)(?: (?:later|soon|tomorrow|then|tonight))?|i (?:have to|must|need to) (?:go|leave|run|stop)(?: now)?|(?:i(?: ?m| am) )?(?:leaving|going)(?: now)?|talk (?:to you )?(?:later|tomorrow|soon)|until (?:tomorrow|later)|cya|ttyl`),
		[]string{"Go well. I keep the lamp on.", "Bye! I shall think about what you said.", "See you! I have things to look at in the garden."}, nil, "", false, ""},
}

var petPoems = []string{
	"The rain came by, and stayed for tea.\nIt tapped the glass, and talked to me.\nI told it all I know of you.\nIt said: “How nice. I like them too.”",
	"A page, a page, another page,\na lamp, a chair, a cup.\nThe night is long and very kind\nto people who stay up.",
	"One leaf let go, and took its time.\nIt had no hurry, and no rhyme.",
	"There was a small mouse in a hat\nwho wished to be friends with the cat.\nThey talked it all through\nover biscuits for two,\nand that, if you ask me, was that.",
	"The moon looked in, and saw us two:\nyou read to me, I sat by you.\nIt didn’t stay, it had to go.\nIt has a lot of windows, though.",
}

func init() {
	is := func(re string, f func(h *petHears) *petReply) { petSelves = append(petSelves, petSelf{petTalk(re), f}) }
	is(`are you (?:sad|unhappy|sick|ill|angry(?: with me)?|mad(?: at me)?|cold|lonely|bored|afraid|upset(?: with me)?)(?: today| now| in there)?|do you feel (?:sick|ill|bad|sad|lonely)`, func(h *petHears) *petReply {
		if h.f.Mood == "sick" || h.f.Mood == "needs" {
			return h.how()
		}
		return h.says([]string{"Good", "So-so", "Tired", "Hard"}, "No, not at all. The rug is warm and somebody is talking to me. And you?", "Not a bit. There is too much to look at. How are you?")
	})
	is(`are you (?:happy|glad|content|okay|ok|alright|all right|fine|well|warm|comfortable)(?: today| now| in there)?|do you feel (?:well|okay|ok|good)`, func(h *petHears) *petReply {
		r := h.how()
		if h.f.Mood != "sick" && h.f.Mood != "needs" {
			return h.says(r.Quick, "I am. The rug is warm and somebody is talking to me. And you?", "Yes, quite. Nothing hurts, and there is company. How are you?")
		}
		return r
	})
	is(`do you want to (?:go (?:outside|out|for a walk)|see the (?:garden|world)|come with me)|shall we go (?:out|outside|for a walk)`, func(h *petHears) *petReply {
		return h.says(nil, "Always! The garden is through the door in my room. It has your weather.", "Yes. You go first, I bring the hat.")
	})
	is(`do you want (?:something |anything |some |a )?(?:to eat|food|a snack|lunch|dinner|breakfast|soup|a bath|to eat something)|shall i (?:feed|wash) you|can i feed you|what(?: ?s| is) in (?:your|the) larder|what do you have to eat`, func(h *petHears) *petReply {
		if h.s.Food < 60 {
			return h.says(nil, "Yes, please! My bowl is in the room, and I am looking at it.")
		}
		return h.says(nil, "Look in the larder in my room: it is all in there. I say no when I am full, mostly.", "I could be talked into a bite. The larder is in my room.")
	})
	is(`who (?:made|built|created|drew|programmed) you|where do you come from|who are your (?:makers|creators)`, func(h *petHears) *petReply {
		return h.says(nil, "I came with KindleOS, in an egg. The warming was all you.", "Somebody drew me, and you warmed the egg. I count the second one more.")
	})
	is(`are you (?:chat ?gpt|claude|gemini|siri|alexa|an ai|ai|a (?:bot|chatbot|computer|program|language model|machine|person|human|real person|ghost))|are you (?:human|alive|a real .{2,20})|do you use (?:ai|chat ?gpt|claude)`, func(h *petHears) *petReply {
		s := "No, a " + h.kind() + ", and a small one: rules, a memory for what you tell me"
		if h.model {
			s += ", and a very small model of the Kindle’s own that ends a sentence for me now and then"
		}
		return h.says(nil, s+". All of it is in here, none of it on the internet.")
	})
	is(`do you know (?:claude|chat ?gpt|gemini|siri|alexa)`, func(h *petHears) *petReply {
		return h.says(nil, "By name. They live in big houses somewhere else and know a great many things. I live here, and I know you.", "I have heard of them. None of them has a rug.")
	})
	is(`do you think i (?:should|must|ought to) .{2,60}`, func(h *petHears) *petReply {
		return h.says([]string{"I would like to", "I would rather not", "I don’t know"}, "I think you may know it already. If I said yes: would you be glad, or a little sorry?", "I am small for that. But you did ask, and one mostly asks about what one wants to do.")
	})
	is(`(?:can you |will you |could you )?help me(?: with .{2,40})?|i need (?:your )?help(?: with .{2,40})?`, func(h *petHears) *petReply {
		return h.says(nil, "I can listen, and sit beside you while you do it. For knowing things, the Kindle is better. What is it about?", "I am small, but I am good at sitting beside. What is the first bit of it?")
	})
	is(`do you have a (?:girlfriend|boyfriend|wife|husband|partner|crush|lover)|are you (?:single|married|in love)|will you marry me`, func(h *petHears) *petReply {
		return h.says(nil, "I have a rug, a bowl and you. That is quite enough to look after.", "I am a "+h.kind()+" in a Kindle. I am in love with soup.")
	})
	is(`(?:what|which) games? do you (?:like|play|know|have)(?: best| most)?|what can we play|what shall we play`, func(h *petHears) *petReply {
		return h.says(nil, "They are all in my room, under Play. I like the ones where I can see your cards by accident.", "Look under Play in my room. I like pairs: I remember where things lie.")
	})
	is(`(?:what|which)(?: book)? (?:did we|have we|are we|do we) (?:read|reading)(?: last| now| together| at the moment)?|what(?: ?s| is) our book(?: about)?|where are we in our book|how far are we`, func(h *petHears) *petReply {
		if r := h.s.Read; r != nil && r.Book != nil && r.Book.Title != "" {
			return &petReply{Text: "“" + petShort(r.Book.Title, 60) + "”" + h.one(". I keep our place in it.", ". I sit under the lamp with it when you are not here."), Do: &petDoor{Label: "Reading together", Icon: "book", What: "page", Arg: "reading"}, Topic: "our book"}
		}
		return h.says(nil, "We have no book just now. Open one, and I read along.")
	})
	is(`(?:how(?: ?s| is)|what(?: ?s| is) (?:in|growing in|new in)) (?:the|your) (?:garden|pond)|what grows in (?:the|your) garden`, func(h *petHears) *petReply {
		return &petReply{Text: h.one("It has your weather, and it is better at waiting than I am. Come and look.", "Something is always up out there. Come and look."), Do: &petDoor{Label: "The garden", Icon: "leaf", What: "page", Arg: "garden"}}
	})
	is(`(?:have you (?:got |had )?|do you (?:have|get) )(?:any |many |a )?(?:visitors?|guests?|company)(?: today| lately)?|who (?:was|came) (?:here|by)`, func(h *petHears) *petReply {
		return h.says(nil, "You, mostly. When a friend with a Kindle comes near, theirs can come to tea.", "Not today. I put out two cups all the same.")
	})
	is(`how do you know (?:me|that|this|all this|so much)(?: about me)?|what do you (?:remember|keep|store|save)(?: about me)?`, func(h *petHears) *petReply {
		return &petReply{Text: "From what you told me and I was allowed to keep, and from what I notice while you read. It all stands on one page, and you can strike out any of it.", Do: &petDoor{Label: "What I know", Icon: "list", What: "page", Arg: "knows"}}
	})
	is(`(?:can|does|will) (?:other people|anyone|anybody|someone|my .{2,20}|amazon|the internet|others?) (?:else )?(?:read|see|know|hear)(?: about)? (?:this|it|that|what i (?:say|write|tell you)(?: here| to you)?|our talks?)|who (?:can|will) (?:read|see) (?:this|it|that)|do you (?:send|share|sell) (?:this|it|that|my .{2,20})(?: .{0,30})?|is (?:this|it) (?:safe|secret|private|between us)|can i trust you`, func(h *petHears) *petReply {
		return h.says(nil, "Whoever holds this Kindle can open our talks, nobody else. It goes to no computer and no cloud, and you can delete any day of it.", "It stays in here, with me. Whoever can unlock this Kindle could read it, so delete a day if you like: I don’t mind.")
	})
	is(`(?:please )?(?:delete|erase|clear|remove|forget) (?:everything|it all|all of (?:it|this)|this talk|our talks?|the talk|what you know(?: about me)?|me)|how do i (?:delete|erase|clear) (?:this|it|our talks?)`, func(h *petHears) *petReply {
		return &petReply{Text: "You can. Our talks are deleted under Earlier talks, up in the bar, a day or all of them. What I know about you stands on its own page, and each line can be struck out there.", Do: &petDoor{Label: "What I know", Icon: "list", What: "page", Arg: "knows"}}
	})
	is(`(?:do you think |do you believe )?(?:should|shall|must|ought) i(?: to)? .{2,60}|is it (?:a good idea|ok|okay|right|wrong) (?:to|if i) .{2,60}|what would you do(?: .{0,40})?`, func(h *petHears) *petReply {
		return h.says([]string{"I would like to", "I would rather not", "I don’t know"}, "I am too small to know that, but you may know it already. If I said yes: would you be glad, or a little sorry?", "What does your stomach say? Mine says soup, but yours knows you better.")
	})
	is(`i would (?:like to|rather not)|i(?: ?d| would) be (?:glad|sorry)`, func(h *petHears) *petReply {
		return h.says(nil, "There it is, then. It was you who said it. Sleep on it, if it is big.", "That sounded sure, for somebody who wasn’t. Give it one night.")
	})
	is(`what (?:should|shall|can|could) (?:i|we) (?:cook|eat|make|have)(?: for (?:dinner|lunch|breakfast|supper))?(?: today| tonight)?`, func(h *petHears) *petReply {
		return h.says(nil, "Soup. With bread. You did ask me.", "Something with an egg on it. Everything is better with an egg on it, and I should know.", "Whatever is about to go off in the fridge, with cheese.")
	})
	is(`(?:what do you want to do|shall we (?:do something|read|play|begin|start|talk)(?: .{0,20})?|do you want to (?:read|play|talk|do something)(?: .{0,20})?|what shall we do)(?: today| now| tonight)?`, func(h *petHears) *petReply {
		return h.says([]string{"Tell me a story", "Tell me a joke"}, "We could read: you turn the pages. Or play something in my room. Or we talk, I like that too.", "You pick, I come along. Reading, playing, or this.")
	})
}

// birthday: its owner says it is theirs.
func (h *petHears) birthday() *petReply {
	r := &petReply{Text: h.one("Happy birthday! I have a cake for you in my room, with a real candle, nearly.", "It is your day! Happy birthday! Did somebody sing?"), Mood: "glad", Topic: "birthday"}
	if h.kids {
		return r
	}
	for _, x := range h.told {
		if x.Frame == "my birthday" {
			return r
		}
	}
	day := strconv.Itoa(h.t.Day()) + " " + h.t.Month().String()
	r.Keep = &petKeep{Text: "My birthday is on " + day + ".", Frame: "my birthday"}
	return r
}

// asksFrame: what there is one of, in a question about its owner.
var petAsksFrame = []struct{ in, frame string }{
	{"how old am i", "age"}, {"my age", "age"}, {"my birthday", "my birthday"}, {"was i born", "my birthday"}, {"do i live", "home"}, {"my home", "home"}, {"am i from", "from"}, {"do i come from", "from"},
	{"do i work", "work"}, {"my job", "work"}, {"my work", "work"}, {"do i do for a living", "work"}, {"do i study", "study"}, {"do i grow up", "grew up"}, {"did i grow up", "grew up"},
}

// framed: that one sentence, where it was told.
func (h *petHears) framed(plain string) string {
	for _, a := range petAsksFrame {
		if !strings.Contains(plain, a.in) || strings.Contains(plain, " s "+strings.TrimPrefix(a.in, "my ")) {
			continue
		}
		for _, x := range h.told {
			if x.Frame == a.frame || a.frame == "work" && (x.Frame == "my job" || petIsA.MatchString(strings.TrimRight(x.Text, ".")) && petGroupOf(x.Text, x.Frame) == "work") {
				if s := petFlip(x.Text); s != "" {
					return s
				}
			}
		}
	}
	return ""
}

var petKindleOwn = regexp.MustCompile(`(?i)\b(?:calendar|agenda|appointments?|meetings?|events?|tasks?|to-?do|list|notes?|today|tomorrow|tonight|week|weekend|month|free|busy|plans?|planned|due|alarms?|timers?|on (?:mon|tues|wednes|thurs|fri|satur|sun)day)\b`)
