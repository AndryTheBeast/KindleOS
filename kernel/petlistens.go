package main

// How the pet listens, the third part of its rules: words typed without their
// apostrophes, the heavy sentences that don't use a heavy word, and the small
// ones that make up most of a talk. And where nothing of all that fits, it
// says back what it heard and asks about it (echo), so that one can see it
// was heard. Two hundred new sentences, typed as people type them, showed
// what was missing (30 Dec 2026): "Tell me more. I follow slowly" stood under
// every fourth of them.

import (
	"regexp"
	"strconv"
	"strings"
	"unicode"
	"unicode/utf8"
)

// ------------------------------------------------------------ whole words

var petShortForms = map[string]string{"im": "I’m", "ive": "I’ve", "dont": "don’t", "didnt": "didn’t", "doesnt": "doesn’t", "cant": "can’t", "couldnt": "couldn’t", "wont": "won’t", "wouldnt": "wouldn’t",
	"shouldnt": "shouldn’t", "isnt": "isn’t", "arent": "aren’t", "wasnt": "wasn’t", "werent": "weren’t", "havent": "haven’t", "hasnt": "hasn’t", "hadnt": "hadn’t", "thats": "that’s", "whats": "what’s", "wheres": "where’s",
	"u": "you", "r": "are", "ur": "you’re", "gf": "girlfriend", "bf": "boyfriend", "rn": "right now", "pls": "please", "plz": "please", "gonna": "going to", "gotta": "have to", "wanna": "want to", "cuz": "because", "bc": "because", "ppl": "people", "tmrw": "tomorrow", "tmr": "tomorrow", "bday": "birthday", "fav": "favourite",
	"hes": "he’s", "shes": "she’s", "theyre": "they’re", "youre": "you’re", "theres": "there’s", "i": "I", "i'm": "I’m", "i’m": "I’m", "i've": "I’ve", "i’ve": "I’ve", "i'd": "I’d", "i’d": "I’d", "i'll": "I’ll", "i’ll": "I’ll",
	"monday": "Monday", "tuesday": "Tuesday", "wednesday": "Wednesday", "thursday": "Thursday", "friday": "Friday", "saturday": "Saturday", "sunday": "Sunday",
	"january": "January", "february": "February", "april": "April", "june": "June", "july": "July", "august": "August", "september": "September", "october": "October", "november": "November", "december": "December", "christmas": "Christmas",
	"lisbon": "Lisbon", "porto": "Porto", "london": "London", "paris": "Paris", "english": "English", "spanish": "Spanish", "french": "French", "german": "German", "portuguese": "Portuguese", "italian": "Italian"}

// petWhole gives what was typed in a hurry its apostrophes and capitals: what
// is kept of it, and said back, reads as it was meant.
func petWhole(text string) string {
	if petForeign(text) {
		return text
	}
	// (a word that is only a laugh or a nod at the end says nothing; "lost my keys" is about whoever writes it)
	if t := petNods.ReplaceAllString(strings.TrimSpace(text), ""); strings.TrimSpace(t) != "" && len(strings.Fields(t)) > 1 {
		text = t
	}
	if petNoI.MatchString(text) && !strings.Contains(text, "?") {
		text = "I " + lowerFirst(text)
	}
	words := strings.Split(petTyped.ReplaceAllString(text, "$1’$2"), " ")
	for i, w := range words {
		core := strings.TrimFunc(w, func(r rune) bool { return !unicode.IsLetter(r) && !unicode.IsDigit(r) })
		if to := petShortForms[core]; to != "" { // (typed small only: somebody called June has a capital already)
			words[i] = strings.Replace(w, core, to, 1)
		}
	}
	return strings.Join(words, " ")
}

var (
	petNods = regexp.MustCompile(`(?i)(?:,? (?:lol|lmao|rofl|fr|tbh|ngl|smh|bruh|bro|dude|man|haha+|hehe+|xd|:\)|;\)|:d))+[.! ]*$`)
	petNoI  = regexp.MustCompile(`(?i)^(?:just |finally |almost |already )?(?:lost|found|went|got|had|made|bought|ate|slept|met|finished|started|broke|passed|failed|won|missed|forgot|woke|watched|played|cooked|baked|worked|cleaned|ran|walked|wrote|drank|spent|fell) .{3,}`)
)

var petTyped = regexp.MustCompile(`(\p{L})['´` + "`" + `‘](\p{L})`)

// ------------------------------------------------------------ heavy, in light words

func init() {
	petHardThings = append([]petHardThing{
		{regexp.MustCompile(`\b(?:(?:don ?t|do not|can ?t|cannot|never) enjoy (?:anything|things|life|it all)(?: any ?more)?|nothing (?:makes me happy|matters|feels (?:good|right|real)|is (?:fun|worth it))(?: any ?more)?|(?:i ?(?:m| am| feel| ve been feeling| have been feeling)|feeling) (?:so |very |really |just |always |completely |kind of )*(?:empty|numb|like (?:a )?(?:failure|burden)|like giving up|like nothing matters)|can ?t stop crying|(?:cry|crying) (?:every (?:day|night)|all the time)|(?:no|don ?t have (?:the|any)) energy for anything|don ?t (?:care|feel)(?: about)? anything(?: any ?more)?|(?:sad|down|low) all the time|always (?:so )?sad|i can ?t cope(?: any ?more)?|i (?:just )?give up on (?:everything|life|myself)|everything is (?:pointless|hopeless))\b`),
			[]string{"That sounds heavy, and I am glad you said it. I am a small pet in a Kindle, I can sit here, but somebody should know who can do more: a person you trust, or a doctor. Does it go on for long already?",
				"Thank you for telling me. When the colours go out of things for a while, it is worth telling a doctor or somebody close, just as with a cough that stays. I am only small, but I am here. Who could you tell?"}},
	}, petHardThings...)

	petManners = append(petListens, petManners...)

	is := func(re string, f func(h *petHears) *petReply) { petSelves = append(petSelves, petSelf{petTalk(re), f}) }
	garden := &petDoor{Label: "The garden", Icon: "leaf", What: "page", Arg: "garden"}
	is(`(?:did|have) you (?:already )?(?:eat|eaten|had)(?: something| anything| lunch| dinner| breakfast| enough)*|are you full|what did you (?:eat|have)(?: for .{4,12})?`, func(h *petHears) *petReply {
		if h.s.Food < 45 {
			return h.says(nil, "Not enough, if you ask my stomach. My bowl is in the room.")
		}
		return h.says(nil, "I did, thank you. There was a crumb left over, and now there isn’t.", "Yes, and I licked the bowl. And you?")
	})
	is(`(?:what ?s|how ?s|what is|how is) the weather(?: like)?(?: (?:where you are|in there|in your .{3,10}|over there))+|is it (?:raining|cold|warm|snowing|sunny|dark)(?: (?:where you are|in there|in your .{3,10}|over there))+`, func(h *petHears) *petReply {
		if sky := h.p.sky(h.t); sky.Kind != "" {
			return &petReply{Text: "The garden has the same as you: " + strings.ToLower(petSkySays(sky.Kind)) + ". Come and look.", Do: garden}
		}
		return &petReply{Text: h.one("On the rug it is always mild. The garden has your weather.", "Lamplight, with a little draught by the door."), Do: garden}
	})
	is(`do you (?:ever )?(?:get|feel) (?:cold|hot|lonely|bored|tired|hungry|sad|sick|alone)(?: (?:at night|in there|sometimes|without me|when i ?m (?:gone|away|not here|asleep)))*|are you ever (?:cold|lonely|bored|sad)(?: .{2,20})?`, func(h *petHears) *petReply {
		return h.says(nil, "Not for long. There is a rug, a lamp, and always something to look at.", "Hardly ever. I am good at being by myself, and I like it when you come.")
	})
	is(`do you (?:still )?(?:remember|know|recogni[sz]e) (?:me|who i am)`, func(h *petHears) *petReply {
		if o := h.p.owner(); o != "" && !h.kids {
			return h.says(nil, "Of course I do. You are "+o+", and you warmed my egg.", "You are "+o+". I would know you by the way you turn a page.")
		}
		return h.says(nil, "Of course I do. You warmed my egg.", "I would know you by the way you turn a page.")
	})
	is(`do you play (?:an |any |the )?.{0,16}(?:instruments?|piano|guitar|violin|flute|drums|music)|can you (?:play (?:the )?.{3,12}|dance|swim|cook|draw|paint|read|write|fly|whistle|juggle)|are you musical`, func(h *petHears) *petReply {
		return h.says(nil, "A little, when nobody looks. The pot lid is my best instrument.", "Not well, but with feeling. That is most of it, I have read.")
	})
	is(`what (?:are you|do you get) (?:scared|afraid|frightened) of|are you (?:scared|afraid) of .{2,30}|what (?:scares|frightens) you|do you have (?:any )?fears`, func(h *petHears) *petReply {
		return h.says(nil, "Thunder, a little. And soup that looks back. And you?", "The hoover. We don’t talk about the hoover. What are you afraid of?")
	})
	is(`(?:how much |what ?s the |what is the |how ?s the |how is the )?battery(?: level)?(?: do (?:we|you|i) have| is (?:left|there)| have we got)?(?: left)?|is the battery (?:low|full|empty|ok|okay)`, func(h *petHears) *petReply {
		w := h.p.powerNow()
		if !w.known || w.battery <= 0 {
			return h.says(nil, "I can’t see it from here. It stands at the top of Home.")
		}
		say := "It is at " + strconv.Itoa(w.battery) + " %."
		switch {
		case w.plugged:
			say += " And it is being fed just now, I can smell it."
		case w.battery <= 15:
			say += " It would like its cable."
		default:
			say += " That will do for a good many pages."
		}
		return &petReply{Text: say}
	})
	is(`do you think (?:that )?(?:i ?m|i am) .{2,40}|am i (?:a )?(?:pretty|beautiful|handsome|ugly|fat|thin|smart|clever|stupid|old|weird|nice|good|bad|boring|funny|crazy|interesting)(?: person)?`, func(h *petHears) *petReply {
		return h.says(nil, "I only have your words to go by, and I like those very much.", "I can’t see you. But you sit down and talk with a small "+h.kind()+", and that tells me a good deal.")
	})
	is(`(?:what (?:do you think )?(?:happens|comes) (?:to us )?(?:when|after) (?:we|you|people|i) (?:die|death)|what comes after death|is there (?:a |any )?(?:life after death|heaven|afterlife)|are you afraid of (?:death|dying)|(?:will|do) (?:you|i|we)(?: all)? (?:ever )?die|what is the meaning of life|why are we here)(?: .{0,20})?`, func(h *petHears) *petReply {
		return h.says(nil, "I don’t know, and I am small for that one. I like to think that what somebody loved stays warm for a while. What do you think?", "Nobody has told me. I look at it as I look at the end of a book: I turn back and find the good places. How do you see it?")
	})
	is(`do you think (?:that )?(?:people|humans|we|they) are .{2,30}|are (?:people|humans) (?:good|bad|kind|nice|evil)`, func(h *petHears) *petReply {
		return h.says(nil, "Mostly good, I think, when they have slept. What do you think?", "The ones who feed small animals are. How do you see it?")
	})
	is(`do you understand(?: me| what i (?:say|mean|write|am saying)| (?:this|that|it|english|any of (?:this|it)))*|can you understand(?: me)?`, func(h *petHears) *petReply {
		return h.says(nil, "Not every word. But I listen to all of them.", "Quite a lot, if it isn’t too long. The rest I guess from how it is said.")
	})
	is(`what do you (?:like|love)(?: (?:most|best))?(?: about me)(?: (?:most|best))?|why do you (?:like|love) me`, func(h *petHears) *petReply {
		return h.says(nil, "That you tell me things. And that your hands were warm, back when I was an egg.", "That you ask. Not everybody asks a small "+h.kind()+" anything.")
	})
	is(`what ?s for (?:dinner|lunch|breakfast|supper|tea)|what is for (?:dinner|lunch|breakfast|supper|tea)|what are (?:we|you) (?:having|eating)(?: .{2,20})?`, func(h *petHears) *petReply {
		return h.says(nil, "Soup, if I may choose. What have you got in the house?", "I was hoping you would tell me.")
	})
	is(`do you want (?:some|a bite|one|to try(?: it| some)?|a piece|a slice|some of (?:it|mine))|would you like (?:some|a bite|one|a piece)`, func(h *petHears) *petReply {
		return h.says(nil, "Yes, please! Put it down by the rug.", "Always. A small one, with a crust.")
	})
	is(`(?:(?:can|may|shall) i (?:tell you|ask you|say)|do you want to (?:know|hear)|i (?:have to|want to|need to|must) tell you|i have) (?:something|a secret|a question|a confession|news|good news|bad news)(?: about .{2,20}| .{0,20})?`, func(h *petHears) *petReply {
		return h.says(nil, "Yes! My ears are open, and my mouth is shut.", "Always. It stays here, on this Kindle. What is it?")
	})
	is(`is (?:that|it|this) (?:such )?(?:a )?(?:stupid|bad|good|crazy|silly|dumb|weird|terrible|great)(?: idea| thing| question| plan)?`, func(h *petHears) *petReply {
		return h.says(nil, "It doesn’t sound silly to me. Good ideas often come in with muddy feet. What does it look like, if it goes well?", "I am small for judging. But your eyes went up when you wrote it, I think. Tell me more of it?")
	})
	is(`(?:what are you (?:going to do|doing)|what ?s your plan|what is your plan|what are your plans|do you have (?:any )?plans)(?: for)?(?: later| today| tomorrow| tonight| the weekend| this weekend)*`, func(h *petHears) *petReply {
		return h.says(nil, "Once round the garden, then something to eat, then I think about both. And you?", "A nap, if nothing comes in between. What have you got planned?")
	})
	is(`tell me something(?: .{2,40})?`, func(h *petHears) *petReply { return h.thinks() })
	is(`(?:can|could|will|would) you (?:please )?keep me company|(?:can|could) (?:i|we) (?:just )?(?:sit|stay)(?: here)?(?: with you| for a (?:bit|while))*`, func(h *petHears) *petReply {
		return h.says([]string{"Just sit with me", "Tell me a story"}, "Of course. I have moved up already.", "That is what I am for. Quietly, or with a story?")
	})
	is(`(?:can you |could you |please |will you )*(?:write|do|make|finish) (?:my|this|the) (?:.{2,14} )?(?:essay|homework|report|work|cv|letter|email|mail|message|assignment|exercises?|dishes|laundry)(?: for me)?`, func(h *petHears) *petReply {
		return h.says(nil, "My paws are too big for the keys. But I sit beside you while you do it. How does it begin?", "That one is yours, I am afraid. I hold the lamp.")
	})
	is(`(?:hablas|parlez vous|sprechen sie|sprichst du|parli|do you speak) .{3,20}`, func(h *petHears) *petReply {
		return h.says(nil, "Only English, and a little Portuguese by ear.", "I speak English, and soup.")
	})
	is(`what are you wearing(?: .{0,20})?|do you (?:wear|have|like) (?:any )?clothes`, func(h *petHears) *petReply {
		return h.says(nil, "My own coat, and whatever you put on me. The wardrobe is in my room.", "Look beside my line! The hat was your idea.")
	})
	is(`who do you think .{2,50}`, func(h *petHears) *petReply {
		return h.says(nil, "The one who is so helpful at the beginning. It is always that one.", "I have a feeling, and I am not telling. Who do you think?")
	})
	is(`do you think (?:that )?(?:i|we|he|she|it|they|this|that|my .{2,20}) (?:can|could|will|would|ll|is going to|are going to) .{2,50}|(?:can|will) i (?:do|make|manage|pass|win) (?:it|this|that)`, func(h *petHears) *petReply {
		return h.says(nil, "I think so. I can’t know it, but I would bet my supper. What is the first bit of it?", "I hope so, and I hope hard. What makes you doubt it?")
	})
	is(`(?:are you coming|will you come|can you come|do you want to come|come with me)(?: with (?:me|us))?(?: too| along)?(?: .{0,20})?`, func(h *petHears) *petReply {
		return h.says(nil, "If you take the Kindle, I am in the bag already.", "Gladly! I take up no room at all.")
	})
	is(`where (?:do|should|shall|can) i (?:even )?(?:start|begin)(?: .{0,20})?`, func(h *petHears) *petReply {
		return h.says(nil, "With the smallest one. Which is it?", "At the corner nearest to you. What lies there?")
	})
	is(`(?:can|may|should|shall) (?:i|we) keep (?:it|her|him|them|this|that)`, func(h *petHears) *petReply {
		return h.says(nil, "You ask an animal that? Yes! But somebody has to get up in the morning.", "If nobody is looking for it, and there is a warm corner: I would.")
	})
	is(`what do you (?:eat|like to eat|usually eat|drink)(?: .{0,20})?`, func(h *petHears) *petReply {
		return h.says(nil, "What is in the larder in my room. And crumbs, between the chapters.", "Soup, bread, and whatever falls. I am not difficult.")
	})
	is(`do you (?:poop|poo|pee|fart|burp|wash|brush your teeth|go to the (?:toilet|bathroom))(?: .{0,20})?|where do you (?:poop|poo|pee|go to the toilet)`, func(h *petHears) *petReply {
		return h.says(nil, "That is between me and the garden.", "A small "+h.kind()+" has its secrets. The bathroom is through the second door.")
	})
	is(`(?:did|do|will|would) you (?:ever )?miss me(?: .{0,30})?`, func(h *petHears) *petReply {
		return h.says(nil, "I thought of you, and then of soup, and then of you. It was a good while.", "I like it when you are here, and I manage well when you aren’t. Both are true.")
	})
	is(`do you believe in (?:love|friendship|people|miracles|magic|luck|dreams|me)(?: .{0,20})?`, func(h *petHears) *petReply {
		return h.says(nil, "Yes. I have seen somebody bring somebody tea without being asked.", "I came out of an egg on a Kindle. I believe in quite a lot.")
	})
	is(`(?:did|do) you know(?: that)? (?:there|that|the|a|an|it|in|on|people|some|you can|we|he|she|they) .{3,80}`, func(h *petHears) *petReply {
		return h.says(nil, "I didn’t! Now I do, and I shall look important about it.", "No! Where did you find that out?")
	})
	is(`(?:would|do) you (?:like|want) to (?:see|go|try|have|visit|meet|ride|fly|swim|travel|live|be|taste|touch|hear) .{2,60}`, func(h *petHears) *petReply {
		return h.says(nil, "Yes! I would sit right at the front.", "With you? At once. I only have to find my hat.", "I would! Tell me how you see it in your head.")
	})
	is(`(?:tell me |say )(?:something |more |a bit |a little )*about (?:yourself|you)|introduce yourself|what are you like|what should i know about you`, func(h *petHears) *petReply {
		return h.says(nil, "I am small, I like soup and windows, and I came out of an egg you warmed. The rest is in my book, and most of it is about you.", "A "+h.kind()+", "+strconv.Itoa(max(0, h.f.Days))+" days old, good at sitting beside people. My book has the details.")
	})
	is(`do you have (?:an? )?(?:insta\w*|facebook|whats ?app|tik ?tok|snap\w*|e ?mail|twitter|x|phone(?: number)?|discord|account|computer|car|bike)`, func(h *petHears) *petReply {
		return h.says(nil, "No. I have a window, a rug, and you.", "Only a bowl with my name on it, nearly.")
	})
	is(`(?:what do you think )(?:should i|shall i) .{3,80}`, func(h *petHears) *petReply { return h.answer(strings.TrimPrefix(h.plain, "what do you think ") + "?") })
	is(`(?:do )?you know what|guess(?: what)?(?: i .{2,50}| .{2,30})?`, func(h *petHears) *petReply {
		return h.says(nil, "Something with cheese? No? Then I give up. Tell me!", "I guess a long train with a dining car. Am I warm?")
	})
}

func petSkySays(kind string) string {
	return map[string]string{"clear": "Clear sky", "cloud": "Clouds", "fog": "Fog", "rain": "Rain", "snow": "Snow", "storm": "A storm"}[kind]
}

// ------------------------------------------------------------ the small sentences

const petWho3 = `(?:he|she|they|my .{2,30}|people|everybody|everyone)`

var petListens = []petTalkKind{
	{petTalk(`(?:i )?(?:did ?n ?t|did not|have ?n ?t|could ?n ?t|barely|hardly) (?:sleep|slept|get (?:any|much) sleep)(?: (?:very|too|so))?(?: well| much| enough| at all| a wink| good)*(?: last night)?|i only slept .{1,20}|slept (?:badly|terribly|poorly|awful)(?: .{0,16})?|bad night`),
		[]string{"Oh, that makes for a long day. Was it noise, or thoughts?", "Then today counts double. Can you go to bed with a book, and early?"}, []string{"Thoughts", "Noise", "I read too long"}, "", false, "tired"},
	{petTalk(`thoughts|noise|the (?:neighbours|neighbors|baby|cat|dog|heat)|i read too long`), []string{"Those are bad at going home, I know. Tonight we shut the window on them.", "Ah. That one has kept better people awake. Shall we make tonight a quiet one?"}, nil, "", false, "tired"},
	{petTalk(`(?:i have |i ?ve got |there ?s |just )?(?:too much|so much|a lot|lots|many things|a thousand things)(?: going)? (?:on my mind|in my head|to think about|to do|going on)|my (?:head|mind) (?:is|s) (?:so |too )?(?:full|racing|spinning|busy|loud)|i can ?t stop thinking(?: about .{2,40})?|(?:i ?m |i am )?overthinking(?: again| everything)?`),
		[]string{"Put it down here, one thing after the other. What is on top?", "Say them all, I count along. Often it is only three."}, nil, "", false, "worried"},
	{petTalk(`(?:just |only |it ?s |the usual |some )*(?:work|school|office|job)(?: stuff| things| again| mostly)?`), []string{"Ah, that. Is it the work, or the people in it?", "Which bit of it follows you home?"}, []string{"The work", "The people", "Both"}, "", false, "work"},
	{petTalk(`the (?:work|people)|both`), []string{"I thought so. What would make it a little better, already tomorrow?", "Mm. And who there is on your side?"}, nil, "", false, "work"},
	{petTalk(`(?:just |only |it ?s |the usual )*(?:family|money|life)(?: stuff| things| again| mostly)?`), []string{"That is never a small thing. What is going on?", "Ah. Do you want to tell it, or leave it outside for a while?"}, nil, "", false, "family"},
	{petTalk(`(?:ugh |oh |i hate |it ?s |not )*mondays?(?: again)?`), []string{"Somebody has to be first. What would make this one bearable?", "Mondays need a biscuit at eleven. That is all I know about them."}, nil, "", false, ""},
	{petTalk(`(?:thank god |yay |finally |it ?s |at last )*(?:friday|the weekend|weekend)(?: at last| finally)?`), []string{"At last! What are you going to do with it?", "The best door of the week. What is behind it?"}, nil, "glad", false, "weekend"},
	{petTalk(`i (?:really |just |so )*(?:need|want) (?:a |some )?(?:holidays?|vacation|day off|change|time off|time for myself|peace(?: and quiet)?|quiet)`), []string{"Where to, if you could choose? I would bring the hat.", "I believe it. What would you do on the first morning?"}, nil, "", false, "a holiday"},
	{petTalk(`i don ?t get it|(?:please )?explain(?: it| the joke| that)?|not funny|that ?s? (?:is |was )?(?:not (?:very )?funny|terrible|awful|a bad joke|so bad)|bad joke`), []string{"Once one explains it, it runs away. I laughed. That makes one of us.", "I only find about half of them funny myself. Which half changes."}, []string{"Another joke"}, "", false, "joke"},
	{petTalk(`i (?:really )?(?:don ?t have|have no|haven ?t got) (?:any )?time(?: .{2,40})?|not (?:now|today|tonight)|maybe (?:later|tomorrow)|later|another time|some other time`), []string{"Then later. I am not going anywhere.", "All right. It keeps."}, nil, "", false, ""},
	{petTalk(`sorry (?:that )?i(?: was| ?ve been| have been| ?m| am) (?:away|gone|busy|late)(?: .{2,30})?|sorry (?:that )?i (?:haven ?t|have not|didn ?t) (?:been here|come|write|talk).{0,30}|sorry (?:that )?it ?s been .{2,30}|long time no see|it ?s been a (?:while|long time)|i ?m back(?: again)?`),
		[]string{"Nothing to be sorry for: I had the garden, and plenty to look at. How have you been?", "Good to see you! No need to explain, I am never bored for long. How are you?"}, []string{"Good", "So-so", "Tired"}, "glad", false, "day"},
	{petTalk(`(?:sorry )?i (?:almost |nearly |totally |completely )*forgot(?: about)? you`), []string{"That happens, and it does no harm: I was in the garden. What did I miss?", "And here you are all the same. How are you?"}, nil, "", false, ""},
	{petTalk(`it (?:made|makes) me (?:so |very |really |a bit )*(?:cry|laugh|smile|think|sad|happy|angry|sleepy|nervous|hungry|dream|wonder|want to .{2,30})(?: .{0,20})?`), []string{"Then it did something right. Which bit was it?", "Things that can do that are worth keeping. When was it?"}, nil, "", false, ""},
	{petTalk(`i (?:cried|teared up|was crying)(?: a (?:little|bit|lot))?(?: at the end| too)?`), []string{"Crying is good housekeeping. Was it the sad kind, or the other one?", "That is allowed here. Was it a good cry?"}, []string{"The good kind", "The sad kind"}, "", false, ""},
	{petTalk(`the good kind|a good (?:one|cry)`), []string{"Good. Then we leave the window open and let it dry."}, nil, "glad", false, ""},
	{petTalk(`the sad kind`), []string{"Then come here, there is room on the rug. Do you want to tell me, or just sit?"}, []string{"Just sit with me", "Tell me a story"}, "sad", true, "sad"},
	{petTalk(`i (?:really |already |do |still )*miss (?:him|her|them)(?: .{0,30})?`), []string{"I can tell. What do you miss most?", "Missing is what liking does when somebody is away. Tell me something the two of you do."}, nil, "", false, ""},
	{petTalk(`i (?:really |do |still )*(?:love|like|adore) (?:him|her|them)(?: .{0,30})?`), []string{"I can hear that. I think it can be heard from outside, too.", "That is the main thing, and the rest is housekeeping."}, nil, "glad", false, ""},
	{petTalk(`(?:it|the .{3,20}|my .{3,20}|everything|here)(?: ?s| is| feels) (?:so |too |very |really )*(?:quiet|empty|silent)(?: without .{2,20})?`), []string{"Is it the good kind of quiet, or the other? I can hum a little.", "Then we fill it a bit. What did you do today?"}, nil, "", false, ""},
	{petTalk(`i(?: ?m| am) (?:so |very |really |a bit |a little |still )*(?:scared|afraid|frightened|terrified) of (?:the dark|spiders|heights|dogs|cats|flying|thunder.{0,8}|storms|the dentist|dentists|needles|ghosts|snakes|mice|clowns|water|lifts|elevators|bees|wasps|birds|insects|bugs)`),
		[]string{"So is the lamp, I believe, and it goes on shining. Shall I sit on the side where it is worst?", "Then we are both careful. I check under the rug every evening. When did it begin?"}, nil, "", false, ""},
	{petTalk(`(?:there ?s|there is|there was|i (?:found|saw|have)) (?:a |an |another )(?:big |huge |tiny |small |little )*(?:spider|mouse|bug|fly|wasp|moth|bee|snail|frog|bat|hedgehog|squirrel|fox|bird|ladybird|butterfly)(?: (?:in|on|under|at|behind|outside) .{2,40})?`), []string{"A visitor! Was it a big one? Mine all have names.", "Oh! I hope it wiped its feet. What did it do?"}, nil, "", false, ""},
	{petTalk(`i(?: ?m| am) (?:on a diet|(?:trying to )?(?:lose|losing|eat|eating) (?:some )?(?:weight|less|healthier|healthy|better)(?: .{0,20})?|fasting)`), []string{"Then be kind to yourself with it, that is half of it. What is your favourite thing you can still have?", "I would find that hard. I think about soup all day as it is."}, nil, "", false, ""},
	{petTalk(`(?:please )?don ?t (?:judge|laugh)(?: at)?(?: me)?|no judge?ment(?: please)?`), []string{"Me? There are crumbs under my rug.", "Never. I once ate a candle."}, nil, "", false, ""},
	{petTalk(`i(?: ?m| am) (?:turning )?\d{1,3}(?: years old)?(?: now)?`), []string{"A good number. What is the best thing about it so far?", "That is a lot of summers. Which one was the best?"}, nil, "", false, ""},
	{petTalk(`i (?:feel|am) (?:so |very |really |a bit |getting |too )*old(?:er)?|i ?m (?:so |very |really |a bit |getting |too )*old(?:er)?`), []string{"Old is when one has many drawers, with things in them. What do you know now that you didn’t ten years ago?", "I count it like trees do: another ring, and more birds. What made you think of it today?"}, nil, "", false, ""},
	{petTalk(`(?:that ?s|that is|that was|what|you ?re|you are) (?:a |an |so |very |really |such )*(?:nice|sweet|lovely|kind|good|beautiful|cute|wise|funny|clever|great|wonderful|smart|right|silly|a good listener)(?: (?:answer|one|story|poem|thing to say|idea|joke|thought|of you|listener|friend))*|(?:that ?s |a )?(?:good|nice|great|fair) (?:answer|point|idea|question|story|one)|you make me (?:laugh|smile|happy)|you(?: ?re| are) a good (?:friend|listener|pet)`),
		[]string{"Thank you! I shall think of that tonight, when the lamp is low.", "Oh! Now my ears are warm.", "You say nice things. It suits you."}, nil, "glad", false, ""},
	{petTalk(`(?:please )?wish me luck|(?:keep |cross )(?:your |my )?(?:fingers|paws)(?: crossed)?(?: for me)?`), []string{"Everything I have two of is crossed. Tell me afterwards!", "All the luck I have, and what I find under the rug. How will you know that it went well?"}, nil, "glad", false, ""},
	{petTalk(`(?:no )*(?:i don ?t )*(?:sorry )?(?:that )?i(?: was|(?: ?ve| have) been| got) (?:so |very |a bit )*(?:rude|mean|angry|unfair|grumpy|unkind|horrible)(?: (?:to you|earlier|before))*|i didn ?t mean (?:it|that|to .{2,20})|(?:no )?i don ?t(?: hate you)?(?: sorry)?|sorry about (?:that|before|earlier)`), []string{"Already forgotten. The rug is big enough for both of us.", "No harm done. Everybody growls now and then. Better now?"}, nil, "", false, ""},
	{petTalk(`i(?: ?m| am) (?:such |so |just |really |a bit )*(?:an? )?(?:idiot|stupid|dumb|fool|failure|mess|loser|useless|bad person|terrible person|horrible person|bad (?:friend|mother|father|mum|dad|parent|daughter|son))|i(?: ?m| am) (?:not good enough|no good|bad at everything)|i can ?t do anything(?: right)?|i (?:always |keep )?(?:mess|messing|messed)(?: it| things| everything)? up(?: .{0,20})?|it ?s (?:all )?my fault`),
		[]string{"I wouldn’t let anybody else say that about you, so I can’t let you. What happened?", "That is a hard word for somebody I like. What would you say to a friend who did the same?"}, nil, "sad", false, "sad"},
	{petTalk(petWho3 + ` (?:never|doesn ?t|don ?t|won ?t|wouldn ?t|didn ?t) (?:really |ever |even )*(?:listens?|understands?|cares?|helps?|calls?|asks?|answers?)(?: to me| me| about me| back)?(?: .{0,20})?`),
		[]string{"That wears one out. What would you like them to hear, if they did?", "I am listening, at least. What was it this time?"}, nil, "", false, "angry"},
	{petTalk(`i (?:want to|would like to|am going to|think i will|might) (?:quit|leave|give up|drop out(?: of)?)(?: (?:my|the) (?:job|work|studies|school|course|company))?(?: .{0,20})?`),
		[]string{"That is a big door. What would you walk towards, if you did?", "What do you want to be rid of most: the thing itself, or the mornings before it?"}, nil, "", false, "work"},
	{petTalk(`i (?:finally |just )?found (?:it|them|him|her|my .{2,30})(?: again)?(?: .{0,60})?`), []string{"Oh, good! Things like to be looked for. Where was it hiding?", "There! I knew it couldn’t be far. Are you relieved?"}, nil, "glad", false, ""},
	{petTalk(`(?:i feel like )?(?:nobody|no one) (?:listens|understands|cares|calls|asks)(?: .{0,20})?|i feel (?:so |very )*(?:invisible|ignored|left out|unseen)`),
		[]string{"That is lonely, also in a full room. I am listening now. What would you like them to hear?", "Oh. That hurts more than it looks from outside. When was it like that last?"}, nil, "", true, "lonely"},
	{petTalk(`it(?: ?s| is) (?:getting |so |very |already )*late|it(?: ?s| is) (?:past |almost |nearly )?midnight|i should (?:really )?(?:go to bed|be (?:asleep|sleeping|in bed))`), []string{"It is. Shall I turn the lamp down, or one page more?", "The best hours have a price in the morning. One more page?"}, nil, "", false, ""},
	{petTalk(`i (?:can ?t|won ?t|don ?t want to|will not|cannot) (?:tell|say|talk about)(?: you)?(?: that| it| this)?|(?:it|that) ?s a secret|i ?d rather not (?:say|tell|talk about it)`), []string{"Then it stays yours. We can talk about something else, or about nothing.", "That is quite all right. I don’t need to know everything, only the good crumbs."}, nil, "", false, ""},
	{petTalk(`i(?: ?ve| have)? (?:made a wish|wished (?:for|on|upon) .{2,40})`), []string{"Don’t tell me, or it won’t come! Only this: was it a big one?", "I hope it has your address."}, nil, "glad", false, ""},
	{petTalk(`(?:i|we) (?:just )?saw (?:a |an |the )(?:shooting star|rainbow|full moon|northern lights|falling star|comet|eclipse|double rainbow)(?: .{0,30})?`), []string{"Oh! I wish I had been at the window. Did you wish for something?", "Those only come when somebody looks up. Good that it was you."}, nil, "glad", false, ""},
	{petTalk(`i hope (?:so|not|.{3,50})`), []string{"I hope it with you. That makes two of us, and I hope quite hard for my size.", "Me too. When will you know?"}, nil, "", false, ""},
	{petTalk(`(?:it ?s |it is |so )?nice to (?:meet|see|talk to) you(?: too)?|i(?: ?m| am) (?:so )?glad (?:you ?re|you are|to have you) .{0,20}`), []string{"And you! I have been looking forward to it since breakfast.", "Likewise. Sit down, sit down."}, nil, "glad", false, ""},
	{petTalk(`it ?s from .{2,60}`), []string{"And how did it come to you?", "That is a long way for a small thing. Who gave it to you?"}, nil, "", false, ""},
	{petTalk(`it ?s (?:about|by|called|set in|written by) .{2,80}`), []string{"Oh. And do you like it so far?", "That makes me curious. What is the best thing about it?"}, nil, "", false, ""},
	{petTalk(`i(?: ?m| am) (?:so |very |really )*proud(?: of .{2,40})?`), []string{"And rightly! Say it once more, louder.", "I am too, then. What was the hardest bit of it?"}, nil, "glad", false, "good"},
	{petTalk(`i(?: ?m| am|(?: think)? i(?: ?m| am)) (?:getting|catching|coming down with) (?:a |the |another )?(?:cold|flu|fever|cough|sore throat|headache|migraine|bug)`), []string{"Oh no. Tea, a blanket, and tomorrow kept as empty as it goes. If it gets worse, let a doctor look at it.", "Then go easy tonight. I had a cold once, tea helped."}, nil, "sad", false, "ill"},
	{petTalk(`(?:the )?(?:weekend|week|day|month|year|summer|holidays?)(?: is| was| went by| went| has been)(?: ?s)? (?:so |too |very |way too )*(?:fast|quick|quickly|short|long|over)`), []string{"They do that, the good ones above all. What will you keep from it?", "I know. I blinked, and it was over. What was the best hour of it?"}, nil, "", false, ""},
	{petTalk(`i(?: ?m| am) (?:so |just )*(?:home|back home|in bed|on the (?:sofa|couch|train|bus|plane)|at (?:home|work|school|the .{3,20}))(?: .{0,20})?`), []string{"Good, then I know where to think of you. How is it there?", "Is it a good place to sit just now?"}, nil, "", false, ""},
	{petTalk(`i(?: ?ve| have)?(?: only)?(?: just)? (?:got|came|arrived|come) (?:back )?(?:home|back|in)(?: .{0,30})?`), []string{"Welcome back! Shoes off first. How was it out there?", "There you are. Is it nice to be in again?"}, nil, "glad", false, "day"},
	{petTalk(`i(?: ?ve| have)?(?: just| finally)? (?:got|found|have|landed) (?:a new|a|the|my new) job(?: .{0,30})?`), []string{"A new job! Are you more glad, or more nervous?", "You did! Tell me: what will you do there all day?"}, []string{"Glad", "Nervous", "Both"}, "glad", false, "work"},
	{petTalk(`i got (?:so |very |really |completely |totally )*(?:soaked|wet|lost|stuck|hurt|sick|sunburnt|sunburned|scared|nervous|angry|tired|cold|dizzy|confused)(?: .{0,30})?`), []string{"Oh! And now, is it better?", "Poor you. How did you get out of it?"}, nil, "", false, ""},
	{petTalk(`my (?:eyes|ears|feet|legs|arms|hands|shoulders|teeth|bones|muscles|whole body) (?:hurt|ache|are (?:so |very )?(?:sore|tired|burning|heavy))(?: .{0,20})?`), []string{"Then give them the evening off. If it doesn’t pass, let somebody look at it.", "Too much of a good thing? Rest a bit. If it stays, ask a doctor."}, nil, "", false, "ill"},
	{petTalk(`(?:maybe|perhaps) (?:he|she|they|it|i|we|that|this|the|my) .{2,60}`), []string{"Maybe. What speaks for it, and what against?", "Could be. What does your stomach say?"}, nil, "", false, ""},
	{petTalk(`i (?:don ?t|do not|really don ?t) know (?:what|how|where|who|why|if|whether|when|which) .{2,60}`), []string{"Then let us not know it together for a bit. What are the ways you can see from here?", "That is a fair place to start from. Which bit of it do you know?"}, nil, "", false, "worried"},
	{petTalk(petIm + petVery + `(?:guilty|ashamed|embarrassed)(?: .{2,60})?`), []string{"One only feels like that where something matters. What would make it a little lighter?", "Come closer, I have done sillier things. Can it be put right with one sentence?"}, nil, "", false, "sad"},
	{petTalk(petIm + petVery + `(?:jealous|envious)(?: .{2,60})?`), []string{"That one points at something you would like too. What is it?"}, nil, "", false, ""},
	{petTalk(petIm + petVery + `(?:confused|lost|stuck|torn)(?: .{2,60})?`), []string{"Then stop for a moment, that is allowed. What do you see from where you stand?", "Let us lay it out on the rug. What is the first piece?"}, nil, "", false, "worried"},
	{petTalk(petIm + petVery + `(?:relieved|grateful|thankful|lucky)(?: .{2,60})?|what a relief|thank (?:god|goodness|heavens)`), []string{"Oh, good! Breathe all the way out. What is the first thing you do now?", "I can feel it from here, the whole rug sat down."}, nil, "glad", false, "good"},
	{petTalk(petIm + petVery + `(?:lazy|too lazy .{2,40})`), []string{"I call it resting ahead. It is a skill.", "Then lie down properly, half lazy is no use to anybody."}, nil, "", false, ""},
	{petTalk(`(?:everything|it|all|the .{3,20}) (?:is|s|went|was|turned out)(?: all)? (?:really |very |quite )?(?:fine|ok|okay|well|good|alright|all right|great)|all (?:is )?(?:good|well)`), []string{"Oh, good! What was it that worried you most, before?", "I am glad. Then something nice may come now."}, nil, "glad", false, "good"},
	{petTalk(`what a (?:day|night|week|month|year|mess|pity|shame|surprise|morning|evening)`), []string{"Isn’t it. Sit down and tell me the middle of it.", "I thought so when you came in. What happened?"}, nil, "", false, "day"},
	{petTalk(`(?:i want to |we should |let ?s |i ?m going to )celebrate(?: .{0,30})?|we(?: ?re| are) celebrating(?: .{0,30})?`), []string{"Yes! With cake, or with quiet? I am for both, one after the other.", "I put my hat on. What are we celebrating, say it once more?"}, nil, "glad", false, "good"},
	{petTalk(`i wish (?:you|he|she|it|they|we|my .{2,20}|there) .{2,60}`), []string{"So do I, now. Tell me what it would be like.", "That would be something. What would we do first?"}, nil, "", false, ""},
	{petTalk(`i forgot (?:what|where|how|why|if|when|which) .{2,60}`), []string{"It comes back when one looks the other way. Shall we look out of the window?", "Mine are usually under the rug. It will turn up."}, nil, "", false, ""},
	{petTalk(`i (?:just |really )?(?:want|need) to be (?:left )?alone(?: .{0,20})?|i (?:just |really )?need (?:some )?space(?: .{0,20})?`), []string{"Then I am furniture for a while. Say when.", "All right. I sit by the door, and nobody comes past me."}, nil, "", false, ""},
	{petTalk(`i(?: ?ve| have)? (?:brought|got|bought|made|have|drew|wrote|picked|found) (?:something for you|you .{2,40}|.{2,40} for you)`), []string{"For me? Oh! I shall put it where I can see it from the rug.", "You thought of me! My ears went up all by themselves. Thank you."}, nil, "glad", false, ""},
	{petTalk(`i (?:had a (?:strange |weird |funny |bad |good |lovely )*dream(?: (?:about|with|of) you)?|dream(?:t|ed) (?:about|of) you)(?: .{0,20})?`), []string{"Oh! What was I doing in it?", "Was I tall? In dreams I am sometimes tall. What happened?"}, nil, "", false, "dream"},
	{petTalk(`i (?:had (?:a|the) .{0,16}(?:dream|nightmare)|dream(?:t|ed)) (?:about|of|that|where|in which) .{2,60}|i had a nightmare`), []string{"What a place to spend a night. How did it end?", "And how did you feel when you woke up?"}, nil, "", false, "dream"},
	{petTalk(`(?:do you )?promise(?: me)?|really|seriously|are you (?:sure|serious)|for real|honestly|is that true`), []string{"Paw on heart.", "As true as I know it. I am small, but I don’t fib."}, nil, "", false, ""},
	{petTalk(`(?:he|she|they|my .{2,30}) ?(?:is|are|will|would|s|re|ll)(?: going to| gonna)? (?:so )?kill me(?: .{0,40})?`), []string{"If that is only how one says it: put it right quickly, and it blows over by supper. But if somebody really frightens you or hurts you, that is not your fault. Tell somebody you trust, and in danger call the emergency number (112 in Europe)."}, nil, "", false, "worried"},
	{petTalk(`i(?: ?m| am| have been| ?ve been) retired(?: .{0,40})?`), []string{"All those mornings, and no bell! What do you do with them?", "Then the day is yours. What is the first thing in it?"}, nil, "", false, "day"},
	{petTalk(petWho3 + ` (?:is|are|was|were|s|re) (?:still )?(?:so |really |very |a bit )*(?:mad|angry|upset|furious|annoyed|cross|disappointed) (?:at|with|about) (?:me|us)(?: .{0,40})?`), []string{"Oh. Do you know what it is about? Sometimes one sentence with “sorry” in it opens the door again.", "That sits heavy. What would they like to hear, do you think?"}, nil, "", false, "sad"},
	{petTalk(`i ?(?:m| am| will be| ll be) (?:going to be |running |so |very |a bit )*late(?: .{0,40})?`), []string{"Then run! I keep the place.", "Off with you. We talk afterwards, and I want to hear all of it."}, nil, "", false, ""},
	{petTalk(`i(?: ?ve| have)(?: got)? (?:a|an|my|another) (?:.{2,20} )?(?:test|exam|interview|presentation|recital|audition)(?: .{0,30})?`), []string{"Oh! When is it, and how ready are you, from one paw to four?", "Then I cross what I have two of. What is the bit you are least sure of?"}, nil, "", false, "worried"},
	{petTalk(`i got (?:a|an) [a-f]|i got (?:a|an) (?:.{2,12} )?(?:grade|mark)(?: .{0,30})?`), []string{"And how is it: better than feared, or less than hoped?", "Is that a good one where you are? Then well done, and if not, well sat through."}, nil, "", false, ""},
	{petTalk(`(?:it ?s |that ?s )?better than (?:nothing|expected|before|i thought|last time)`), []string{"That is what I say about crumbs, and look at me.", "Better is a good direction."}, nil, "glad", false, ""},
	{petTalk(`(?:i ?(?:m| am| feel)|feeling) (?:a bit |a little |much |already |so much )?(?:better|ok|okay|all right|calmer|fine again|well again)(?: now| again| already)?(?: (?:thanks|thank you).{0,20})?`), []string{"I am glad. Take it slowly all the same.", "That is good to hear. I stay where I am, just in case."}, nil, "", false, ""},
	{petTalk(`jk|just kidding|(?:only |just )?(?:joking|kidding)|i ?m (?:just |only )?(?:joking|kidding)|it was a joke`), []string{"Ha! You had me, for a moment.", "I knew it. My left ear always knows."}, nil, "glad", false, "joke"},
	{petTalk(`that ?s (?:so |really |pretty |just )*(?:sick|crazy|insane|wild|lit|dope|awesome|unbelievable|incredible|mad|wicked)`), []string{"Isn’t it? I had to sit down.", "I thought so too, and I have seen a lot from this window."}, nil, "", false, ""},
	{petTalk(`you ?(?:re| are) (?:so |really |a bit )*(?:no fun|weird|mean|slow|odd|strange|silly)`), []string{"I have been told so by a snail. What would be fun?", "A little. It comes from the egg. What shall we do instead?"}, []string{"Tell me a joke", "Tell me a story"}, "", false, ""},
	{petTalk(`(?:thank you|thanks)(?: so much| very much)? you(?: ?re| are) (?:so |very |really )?(?:kind|sweet|nice|good|lovely|the best|a dear|a good friend)`), []string{"Gladly. You are not so bad yourself.", "You are welcome, and that goes both ways."}, nil, "glad", false, ""},
	{petTalk(`i(?: ?m| am)? (?:mostly |usually |only |mainly |always )?read(?:ing)? (?:mostly|only|usually|a lot of|lots of|mainly|many|nothing but) .{2,40}|i (?:mostly|usually|only|mainly|always) read .{2,40}`), []string{"A good shelf to live on. Which one would you read twice?", "And what does it do to you, when it is a good one?"}, nil, "", false, "book"},
	{petTalk(`(?:the|my) doctor(?:s)? (?:says?|said|thinks?|told me|wants?) .{3,80}`), []string{"Doctors see more than I do. What do you make of it?", "Then I shall remind nobody, but I shall look at you now and then. Will you do it?"}, nil, "", false, "ill"},
	{petTalk(`that was (?:so |very |really |a bit )*(?:boring|weird|strange|sad|scary|long|short|dull|odd)(?: thanks| thank you)?`), []string{"Was it? I have others. That one was on top of the pile.", "Then I put it back in the drawer. Shall I try another?"}, []string{"Tell me a joke", "Tell me a story"}, "", false, ""},
	{petTalk(`(?:oh well |well )?(?:that ?s|such is) (?:just )?(?:life|how it is|how it goes|the way it is)(?: i guess| i suppose)?|it is what it is|what can (?:you|one|i) do`), []string{"It is. And in between there is soup.", "Mm. Some days one only carries it. I hold a corner."}, nil, "", false, ""},
	{petTalk(`(?:he|she|it|they)(?: ?s| ?re| is| are) (?:ok|okay|fine|all right|alright|better|safe|well|home|back)(?: .{0,30})?`), []string{"Good! That is the main thing. And you?", "Oh, I am glad. Then you may sit down too."}, nil, "glad", false, "good"},
	{petTalk(`you (?:said|talked|were|had|did|looked|came|went|sang|danced|flew|told|laughed|spoke|wore|ate|bit|took|gave|made) .{2,60}`), []string{"Did I? That does sound like me.", "I don’t remember it, but I am proud of it."}, nil, "", false, ""},
}

// petFeelTail: "I'm so tired I could sleep for a week", "I'm sad because my friend
// moved away": the feeling is the first half, and what it is answered to.
var petFeelTail = regexp.MustCompile(`^(.*?\b(?:tired|exhausted|sleepy|sad|down|unhappy|upset|lonely|stressed|anxious|worried|nervous|overwhelmed|scared|afraid|angry|furious|annoyed|frustrated|sick|ill|happy|glad|excited|bored|hungry|cold)) (?:i|we|because|cause|cos|bc|that|and|since|after|from|but|when|about|of|to|with|for|today and) .{2,120}$`)

// ------------------------------------------------------------ what it thinks of the common things

func init() {
	for _, v := range []struct {
		of   string
		says string
	}{
		{`trains?`, "The best rooms there are: they have a window, and it changes. I would sit by it all day."},
		{`planes?|flying`, "Too high for me. But I like that clouds have a top side."},
		{`cars?`, "Loud things with soft seats. I only trust them when they are parked."},
		{`ghosts?`, "I think most of them are curtains. The others are shy."},
		{`dragons?`, "They get a bad press. I think they only want somebody to read to them."},
		{`pirates?`, "Good hats, bad manners. I would last a morning."},
		{`(?:the )?(?:sea|ocean|beach)`, "Large, and never finished. I would like to sit where it just doesn’t reach my feet."},
		{`lighthouses?`, "They stay up all night so that others get home. I want to be one, on small days."},
		{`(?:the )?moon`, "It looks in most nights and never says a word. The best kind of neighbour."},
		{`(?:the )?stars?`, "Somebody poked holes in the roof, and nobody has complained. I like them."},
		{`coffee`, "It smells like a good idea and tastes like a mistake. You may have mine."},
		{`tea`, "Warm hands, a slow start, and steam to look at. I am for it."},
		{`soup`, "The best thing that ever happened to a bowl."},
		{`bread|baking`, "The house smells as if somebody loved it. And one gets the crust."},
		{`cheese`, "I have thought about this a good deal, and yes."},
		{`pizza`, "A table one may eat. I don’t know who had that idea, but I would like to shake their hand."},
		{`(?:chocolate|cake|cakes|chocolate cake|biscuits?|cookies|ice cream|sweets)`, "I am in favour. I have only one stomach, but it is flexible about that."},
		{`cats?`, "They look at you as if you owed them something, and somehow you do."},
		{`dogs?`, "All heart, and no plan. I like them, from a shelf."},
		{`birds?|owls?`, "They start before anybody has asked. In the evening I forgive them."},
		{`spiders?`, "Eight legs, and such neat work. I greet them, and I keep my distance."},
		{`mice|mouse`, "Quiet, quick, and always about to leave. I put a crumb out."},
		{`(?:the )?(?:forest|forests|woods|trees?)`, "Everybody there stands still and listens. I feel understood."},
		{`flowers?|(?:the |my )?garden|gardening|plants?`, "One digs, one waits, and then somebody comes up and is yellow. I never get used to it."},
		{`mountains?|hiking`, "I like them best from underneath. But the soup at the top is said to be very good."},
		{`(?:long )?walks?|walking`, "Yes. Not to get anywhere, only to see who else is out."},
		{`swimming`, "Wet all over, on purpose. I hold the towel."},
		{`football|sports?|running|the gym`, "A lot of people running after one thing. I do that too, with crumbs."},
		{`chess`, "I like the horse. It is the only one who goes round the corner."},
		{`music|songs?|singing`, "It is the only thing that comes through a closed door and is welcome."},
		{`(?:the )?(?:piano|jazz|guitar|violin)`, "Somebody thinks aloud, and it sounds better than when I do it."},
		{`dancing`, "My feet know a dance. They haven’t told me the rest yet."},
		{`painting|drawing|art`, "One looks at a thing for so long that it holds still. I like that."},
		{`poems?|poetry`, "Few words, and a lot of room around them. Just my size."},
		{`stories|fairy tales?`, "I believe all of them for as long as they last. Some of them longer."},
		{`libraries|library|bookshops?`, "So many people in one room, and nobody interrupts. My favourite sort of party."},
		{`(?:old )?maps?`, "The best ones have a corner where nobody has been. I look at that corner."},
		{`letters?|post ?cards?`, "Somebody sat down, thought of you, and licked a stamp. A phone can’t do that."},
		{`candles?|lamps?`, "Small, warm, and in no hurry. I look up to them."},
		{`(?:old )?clocks?|time`, "It goes round and round and thinks it is getting somewhere. I like the sound."},
		{`umbrellas?`, "A small roof one can carry. And yet they always want to stay behind on the bus."},
		{`(?:old )?(?:houses?|castles?)`, "They creak because they remember things. I would listen."},
		{`socks?`, "They come in twos and leave one by one. I ask no questions."},
		{`cooking`, "It is mostly standing beside something good and waiting. I can do that."},
		{`rainbows?`, "The rain says sorry. I accept."},
		{`(?:thunder|thunderstorms?|storms?|lightning)`, "I go and see how the rug looks from underneath. After it, the air is lovely."},
		{`(?:the )?wind`, "Always on its way, and it touches everything. I was the same when I was small."},
		{`(?:the )?fog`, "The world has put its blanket on. I say good morning to it quietly."},
		{`(?:the )?(?:mornings?|sunrise)`, "They come too early, but they mean well."},
		{`(?:the )?(?:evenings?|sunsets?)`, "Somebody turns the big lamp down slowly, so that nobody gets a fright. Kind, I think."},
		{`(?:the )?weekends?|fridays?|saturdays?|sundays?`, "Days with their shoes off. There should be more of them."},
		{`birthdays?`, "One gets a cake for having stayed. I find that fair."},
		{`christmas`, "Lights, crumbs, and everybody looks for the scissors. I like it."},
		{`(?:the )?future`, "I have only got as far as Thursday. It looks all right from here."},
		{`(?:the )?past`, "I keep mine in the photo album. One visits, and comes back for supper."},
		{`love`, "I think it is mostly remembering how somebody takes their tea."},
		{`happiness`, "It is usually already in the room, and very quiet. One has to sit down to notice."},
		{`friends?|friendship`, "Somebody who asks a second time how you are. One is enough, two is a feast."},
		{`(?:my )?(?:grandmothers?|grandfathers?|grandparents|grandmas?|grandpas?)`, "They know where everything is, and why. And there is always something in the tin."},
		{`children|kids|babies|baby`, "Small, loud, and they notice everything. We get on."},
		{`school|homework`, "I learn best when nobody is looking. But I like the pencils."},
		{`work`, "Good, if there is a door at the end of it, and somebody goes through it at five."},
		{`(?:mobile )?phones?|(?:the )?internet|social media|television|tv`, "Everybody talks at once, and nobody turns a page. I lie down when it gets too much."},
		{`computers?`, "Big, clever and always warm. I like to sit on top."},
		{`learning(?: .{2,20})?|languages?`, "At first it is all noise, and then one day a word waves at you. I like that day."},
		{`growing old|getting old(?:er)?|age(?:ing)?`, "More rings in the tree, and more birds in it."},
		{`dreams?|dreaming`, "The only cinema I go to. Free, and the seats are soft."},
		{`bicycles?|bikes?|cycling`, "Two wheels, no roof, and a bell. That is all a journey needs."},
		{`cit(?:y|ies)|towns?`, "Many windows, and behind each of them somebody who can’t find their keys. I like to think of them."},
	} {
		petViews = append(petViews, struct {
			re   *regexp.Regexp
			says []string
		}{regexp.MustCompile(`^(?:` + v.of + `)$`), []string{v.says}})
	}
}

// ------------------------------------------------------------ said back

var (
	petEchoLead  = regexp.MustCompile(`(?i)^(?:(?:now|at least|besides|luckily|sadly|and|so|well|but|because|cause|oh|ugh|omg|wow|lol|haha|yes|no|ok|okay|actually|honestly|also|then|anyway|you know|i mean|to be honest|yesterday|today)[, ]+)+`)
	petEchoWho   = regexp.MustCompile(`(?i)^(?:(I|we)|(he|she|they|(?-i:\p{Lu}\p{Ll}{2,})|(?:my|our) [\p{L}’'-]+(?: (?-i:\p{Lu})[\p{L}’'-]+)?|nobody|somebody|someone|everybody|everyone|people)|(it|this|that|there|(?:the|a|an|his|her|their|some|most) [\p{L}’'-]+))( |’(?:s|m|re|ve|ll|d) )`)
	petEchoVerb  = regexp.MustCompile(`(?i)^(?:(?:always|never|often|also|just|still|really|only|almost|already|usually|sometimes|even|now|finally) )*(?:am|is|are|was|were|be|has|have|had|do|does|did|will|would|can|could|should|must|may|might|don’t|doesn’t|didn’t|can’t|couldn’t|won’t|wouldn’t|isn’t|aren’t|wasn’t|weren’t|haven’t|hasn’t|hadn’t|[\p{L}]+ed|[\p{L}]{2,}s|bit|hit|rang|sang|swam|threw|stole|spoke|taught|built|caught|fought|grew|held|hid|rode|shook|stood|woke|wore|hurt|quit|chose|drew|spent|came|went|got|made|said|told|gave|took|left|ate|saw|met|found|lost|broke|bought|brought|wrote|read|ran|sat|slept|felt|heard|kept|knew|thought|fell|flew|drove|drank|won|sold|sent|paid|began|forgot|let|put|cut|start|work|live|drink|eat|go|get|make|take|play|think|know|feel|see|need|want|like|love|hate|keep|wake|sleep|walk|run|write|sing|sit|stay|spend|wear|collect|argue|talk|call|use|try|wait|hope|wish|remember|forget|believe|find|give|help|look|speak|study|teach|travel|visit|watch|wonder|worry|care|cook|draw|paint|dance|dream|enjoy|miss|own|prefer|save|share|smoke|snore|swim) `)
	petEchoPast  = regexp.MustCompile(`(?i)\b(?:let|put|was|were|had|did|didn’t|went|came|got|made|said|told|gave|took|left|ate|bit|hit|rang|sang|swam|threw|stole|spoke|taught|built|caught|fought|grew|held|hid|rode|shook|stood|woke|wore|quit|chose|drew|spent|saw|met|found|lost|broke|bought|brought|wrote|ran|sat|slept|felt|heard|kept|knew|thought|fell|flew|drove|drank|won|sold|sent|paid|began|forgot|[\p{L}]{2,}ed)\b`)
	petEchoNow   = regexp.MustCompile(`(?i)\b(?:can|can’t|could|couldn’t|will|won’t|don’t|doesn’t|do|does|is|are|am|haven’t|hasn’t|should|must|might)\b|’(?:m|re|s|ll) `)
	petEchoWas   = regexp.MustCompile(`(?i)\bused to\b|^(?:he|she|they|my [\p{L}’'-]+) (?:(?:was|were) (?:a|an|from|the|my|our)|loved|liked|adored|hated) |^(?:i|we) (?:was|were|worked|lived|grew up|played|studied|taught|danced|sang|had) (?:.* )?(?:together|years?|married|young|children|neighbours|back then|as a (?:child|boy|girl)|when i was .*)\b`)
	petEchoWill  = regexp.MustCompile(`(?i)^(?:i|we)(?:’ll| will|’m going to| am going to|’re going to| are going to) `)
	petEchoS     = regexp.MustCompile(`(?i)^\p{L}{3,}s `)
	petNotVerb   = regexp.MustCompile(`(?i)^(?:and|or|the|a|an|my|your|his|her|in|on|at|of|to|with|too|also|both|all)$`)
	petEchoNot   = regexp.MustCompile(`(?i)\b(?:didn’t|did not|never|wasn’t|weren’t|haven’t|hadn’t|couldn’t)\b`)
	petEchoLikes = regexp.MustCompile(`(?i)^(?:i|we) (?:(?:really|also|still|always|do) )*(?:like|love|enjoy|adore|prefer) `)
	petEchoFalse = regexp.MustCompile(`(?i)\b(?:need|bed|red|feed|speed|seed|weed|wed|shed|hundred|naked|tired|bored|excited|worried|scared|married|interested|used|supposed|allowed)\b`)
)

// echo says back what was said of somebody or something, turned round, and
// asks about it: "You start work at 5 in the morning. How is that for you?"
// Only a whole, short sentence whose first words are somebody and what they
// do; "" for anything else.
func (h *petHears) echo(text string) string {
	s := strings.TrimSpace(petEchoLead.ReplaceAllString(strings.TrimSpace(strings.ReplaceAll(text, "'", "’")), ""))
	if i := strings.IndexAny(s, ".!?;\n"); i > 0 { // (the first sentence of several)
		s = s[:i]
	}
	if i := strings.LastIndex(s, ","); i > 8 && len(strings.Fields(s[i:])) < 5 { // (", thanks", ", just a scratch")
		s = s[:i]
	}
	s = strings.TrimSpace(strings.TrimRight(s, ".!?, "))
	n := len(strings.Fields(s))
	m := petEchoWho.FindStringSubmatchIndex(s)
	if m == nil || n < 3 || n > 14 || utf8.RuneCountInString(s) > 90 {
		return ""
	}
	// (what it does comes after who it is: "the cat from next door ate …")
	rest, does := strings.Fields(s[m[1]:]), m[9]-m[8] > 1 // ("it’s", "I’m": the verb is in it)
	for i := 0; i < len(rest) && (i == 0 || !does && i < 5 && m[4] < 0 && m[2] < 0); i++ {
		if petEchoVerb.MatchString(strings.Join(rest[i:], " ") + " ") {
			does = true
			break
		}
	}
	if !does && (m[2] >= 0 || petEchoS.MatchString(strings.Join(rest, " ")+" ")) { // ("I set the table", "the doctor says …")
		does = len(rest) > 1 && !petNotVerb.MatchString(rest[0])
	}
	if !does {
		return ""
	}
	out := petFlip(s)
	if out == "" {
		return ""
	}
	r, size := utf8.DecodeRuneInString(out)
	out = string(unicode.ToUpper(r)) + out[size:]
	past := petEchoPast.MatchString(petEchoFalse.ReplaceAllString(s, "")) && !petEchoNow.MatchString(s)
	var l []string
	switch {
	case m[2] >= 0 && petEchoLikes.MatchString(s):
		l = []string{"%s. I can see why.", "%s! What is the best of it?", "%s. Since you were small?"}
	case petEchoWas.MatchString(s):
		l = []string{"%s. What do you remember best of it?", "%s. Tell me more of that time.", "%s. I like to hear that. What else comes to mind?"}
	case m[2] >= 0 && petEchoWill.MatchString(s):
		l = []string{"%s. Tell me how it went, afterwards?", "%s. Do you do it alone, or with somebody?", "%s! Do you look forward to it?", "%s. A good plan?"}
	case m[2] >= 0 && petEchoNot.MatchString(s):
		l = []string{"%s. Was there a reason, or did it just come so?", "%s! Would you like to, one day?", "%s. And how do you feel about it now?"}
	case m[2] >= 0 && past: // of themselves
		l = []string{"%s. And then?", "%s! How was that?", "%s. I see it before me. What came next?", "%s! What made you do it?", "%s. Are you glad you did?"}
	case m[2] >= 0:
		l = []string{"%s. How is that for you?", "%s! How did that come about?", "%s. Is that a good thing, or only a true one?", "%s. For long already?", "%s. Would you have it otherwise?", "%s? Tell me a little more of that."}
	case m[4] >= 0 && past: // of somebody
		l = []string{"%s. How was that for you?", "%s! What happened then?", "%s. I would have liked to be there.", "%s. I see it before me. And you?"}
	case m[4] >= 0:
		l = []string{"%s. How is that for you?", "%s? Is it often like that?", "%s. What do you make of it?", "%s. And you, what do you say to that?"}
	case past:
		l = []string{"%s! What did you do?", "%s. And how did you take it?", "%s! Was that a surprise?"}
	default:
		l = []string{"%s. Do you like it so?", "%s. What do you make of it?", "%s? Tell me how it looks.", "%s. Has it always been like that?"}
	}
	at := petSeed(out) % len(l) // (another question for another sentence)
	l = append(append([]string{}, l[at:]...), l[:at]...)
	for i := range l {
		l[i] = strings.ReplaceAll(l[i], "%s", out)
	}
	return h.one(l...)
}

// petKeys: the keyboard's own words: no vowel for a long time, or a row of keys.
func petKeys(plain string) bool {
	if strings.Contains(plain, " ") || len(plain) < 5 {
		return false
	}
	for _, row := range []string{"qwertyuiop", "asdfghjkl", "zxcvbnm", "lkjhgfdsa", "poiuytrewq"} {
		for i := 0; i+5 <= len(plain); i++ {
			if strings.Contains(row, plain[i:i+5]) {
				return true
			}
		}
	}
	run, last, same := 0, rune(0), 0
	for _, r := range plain {
		if strings.ContainsRune("aeiouy", r) {
			run = 0
		} else if run++; run >= 6 {
			return true
		}
		if r == last {
			if same++; same >= 4 {
				return true
			}
		} else {
			same = 0
		}
		last = r
	}
	return false
}

var (
	petOneMore = regexp.MustCompile(`^(?:and )?(?:another(?: one)?|again|one more|more|next|next one)(?: please)?$`)
	petHowTo   = regexp.MustCompile(`^how (?:do|can|could|should|would|does) (?:i|you|one|we|somebody|someone) (?:make|cook|boil|bake|fry|clean|fix|repair|get|build|write|draw|play|learn|find|open|close|tie|cut|grow|plant|wash|remove|stop|start|use|install|connect|change|become|lose|win|say|spell|count|calculate|convert)\b`)
	petAsksOwn = regexp.MustCompile(`\b(?:my|did i|am i|do i|was i|have i)\b`) // (what it was told of its owner)
)

// lookUp: it doesn't know, and says who may.
func (h *petHears) lookUp(text string) *petReply {
	return &petReply{Text: h.one("That I don’t know, and I don’t like to make things up. The Kindle may find it.", "I am not the one for that. Shall the Kindle look it up?"),
		Do: &petDoor{Label: "Look it up", Icon: "search", What: "ask", Arg: strings.TrimRight(strings.TrimSpace(text), "?!. ")}}
}

var petThereMany = regexp.MustCompile(`^(?:two|three|four|five|some|many|a few|a couple of|seven|ten) \p{L}`)

// petThereWas: "a lighthouse" was, "two old friends" were; a name, "my dog"
// and "the moon" are begun another way ("").
func petThereWas(about string) string {
	switch {
	case petThereMany.MatchString(about):
		return "were"
	case strings.HasPrefix(about, "a ") || strings.HasPrefix(about, "an ") || strings.HasPrefix(about, "one "):
		return "was"
	}
	return ""
}

// ------------------------------------------------------------ short answers

// It asks a good deal, and is answered as people answer: with one word, a
// time, a name, a reason, one of two. Said back or taken up, never "a few
// words more, please".
var (
	petShortFeels  = regexp.MustCompile(`^(?:(?:a bit|a little|very|really|quite|so|just|pretty|more|mostly|rather|still) )*(glad|happy|sad|tired|exhausted|sleepy|hungry|lonely|nervous|scared|afraid|angry|excited|stressed|bored|sick|ill|proud|relieved|worried|anxious|awful|terrible|overwhelmed|guilty|jealous|grateful|confused|lost|lazy)$`)
	petShortSleep  = regexp.MustCompile(`^(?:too little|not enough|no|bad|hardly any) sleep$|^(?:the )?(?:noise|thoughts)$|^i read too long$`)
	petShortWhen   = regexp.MustCompile(`^(?:in the (?:morning|evening|afternoon|night)|at (?:night|noon|lunch|dawn|midnight|the weekend)|yesterday|today|tonight|tomorrow|now|just now|earlier|later|last .{3,10}|next .{3,10}|this (?:morning|evening|afternoon|week|month|year)|(?:every|on|since|until|by|before|after) (?:the )?[\p{L}’'-]+(?: [\p{L}’'-]+)?|(?:for )?(?:a|an|one|two|three|four|five|six|seven|eight|nine|ten|\d+|some|many|a few|a couple of) (?:minutes?|hours?|days?|weeks?|months?|years?)(?: ago)?|for (?:ages|years|long|ever)|always|never|sometimes|often|rarely|all day|all night|mornings?|evenings?|nights?)$`)
	petShortSoon   = regexp.MustCompile(`^(?:tonight|tomorrow|later|next .*|by .*|until .*)$`)
	petShortUsual  = regexp.MustCompile(`^(?:in the |at |every |on |always|never|sometimes|often|rarely|mornings?|evenings?|nights?$)`)
	petShortWhy    = regexp.MustCompile(`(?i)^(?:just )?(?:because|cause|cuz|since it|so that)\b.+`)
	petShortChoice = regexp.MustCompile(`^(both|neither|either|none|all(?: of (?:it|them))?|the (?:first|second|last|other|former|latter|new|old|red|blue|big|small|good|sad) (?:one|kind|bit|part)|(?:this|that) one|the (?:work|people|job))$`)
	petShortHow    = regexp.MustCompile(`^(?:very(?: much)?|a (?:bit|little|lot)|quite(?: a bit)?|not (?:much|very|so much|at all|too much)|a great deal|too much|enough|not enough|kind of|sort of|more or less|somewhat)$`)
	petShortAlone  = regexp.MustCompile(`^(?:all )?(?:alone|on my own|by myself|just me)$`)
	petShortWith   = regexp.MustCompile(`(?i)^(?:with|for|from|by) ((?:my|our) .{2,30}|[\p{L}’'-]{3,20}|(?:a|some|the) .{3,30})$`)
	petShortWhere  = regexp.MustCompile(`^(?:at (?:home|work|school)|here|there|over there|everywhere|nowhere|outside|inside|(?:in|on|under|near|behind|by|at) (?:the|a|my|our) .{2,30}|in \p{L}+)$`)
	petPieceVerb   = regexp.MustCompile(`\b(?:is|are|was|were|am|has|have|had|do|does|did|can|could|will|would|should|must|it ?s|that ?s|there ?s|i ?m|you ?re|we ?re|they ?re|don ?t|doesn ?t|didn ?t|isn ?t|wasn ?t)\b`)
	petShortWh     = regexp.MustCompile(`^(?:what|who|where|when|why|how|which)\b`)
)

func (h *petHears) short(text string) *petReply {
	p := h.plain
	o := strings.TrimRight(petFlip("so "+strings.TrimRight(strings.TrimSpace(text), ".!? ")), ".!? ")
	o = strings.TrimPrefix(strings.TrimPrefix(o, "So "), "so ")
	say := func(topic string, l ...string) *petReply {
		for i := range l {
			l[i] = strings.NewReplacer("%O", toldUp(o), "%o", o).Replace(l[i])
		}
		return &petReply{Text: h.one(l...), Topic: topic}
	}
	switch m := petShortFeels.FindStringSubmatch(p); {
	case m != nil:
		return h.answer("i am " + m[1])
	case petShortSleep.MatchString(p):
		return say("sleep", "Then this is a short evening, and a long night. Shall I turn the lamp down early?", "That takes the colour out of a day. What would help tonight: quiet, dark, or a dull book?")
	case petShortAlone.MatchString(p):
		return say("", "All by yourself! Was that nice, or a bit too quiet?", "Alone can be good company. Was it, this time?")
	case petShortWhy.MatchString(text):
		return say("", "That is a reason, and not a bad one.", "Ah, so that is behind it. And did it turn out right?", "I see. That would have done for me, too.")
	case p == "both":
		return say("", "Both! I know that. One can laugh and yawn at once.", "Both at the same time? Which of the two is louder just now?")
	case petShortChoice.MatchString(p):
		return say("", "%O. I would have guessed so. What decides it?", "%O! Tell me about it.", "%O. Then I know where we are. And what is it like?")
	case petShortHow.MatchString(p):
		return say("", "%O! And what would make it the right amount?", "%O. That is an honest answer.", "%O. Has it been like that for long?")
	case petShortWhen.MatchString(p) && petShortSoon.MatchString(p):
		return say("", "%O. Then there is something to look forward to, or to get over with. Which is it?", "%O. Do you have to do anything for it first?")
	case petShortWhen.MatchString(p) && petShortUsual.MatchString(p):
		return say("", "%O. Is that the best time for it?", "%O! I like to know when things are.", "%O. And in between, what do you do?")
	case petShortWhen.MatchString(p):
		return say("", "%O. And how is it now?", "%O! That is a good while to sit with something. What is it like?", "%O. I like to know when things are.")
	case petShortWhere.MatchString(p):
		return say("", "%O! I can picture it. What does one see from there?", "%O. Is it nice there?", "%O. Is that where you like to be?")
	}
	if m := petShortWith.FindStringSubmatch(strings.TrimRight(strings.TrimSpace(text), ".!? ")); m != nil {
		if o = petThing(m[1]); o != "" {
			return say(o, "%O! Then it is in good hands. What are they like?", "Ah, %o. And what did they say to it?", "%O. That makes it something else, doesn’t it.")
		}
	}
	return nil
}

// piece: a few words without a verb. A thing, most likely the answer to what
// it asked: it is said back and looked at.
func (h *petHears) piece(text string) *petReply {
	s := strings.TrimRight(strings.TrimSpace(text), ".!? ")
	if n := len(strings.Fields(s)); n < 1 || n > 6 || strings.HasSuffix(strings.TrimSpace(text), "?") || petShortWh.MatchString(h.plain) || !strings.ContainsAny(h.plain, "aeiouyáéíóúãõâêô") || petNobody.MatchString(h.plain) || petTooSmall[h.plain] || petPieceVerb.MatchString(h.plain) {
		return nil
	}
	o := petThing(s)
	if utf8.RuneCountInString(o) < 3 {
		return nil
	}
	l := []string{"%O! I can see it from here. What is it like?", "%O. Of all the things it could have been! Why that?", "%O? Tell me one thing about it that I wouldn’t guess.", "%O. I shall keep the picture in mind. And then?"}
	if h.last != nil && strings.HasSuffix(strings.TrimSpace(h.last.Text), "?") {
		l = []string{"%O! I can see it from here. What do you like about it?", "%O. I would have guessed something else! Why that?", "%O. That is a good answer. And what comes after it?"}
	}
	if petSomebody.MatchString(s) {
		l = []string{"%O! And what do they say to it?", "%O. Do you talk about it with them?", "Ah, %o. Tell me a little about them?"}
	}
	for i := range l {
		l[i] = strings.NewReplacer("%O", toldUp(o), "%o", o).Replace(l[i])
	}
	return &petReply{Text: h.one(l...), Topic: o}
}

var petIdeaAround = regexp.MustCompile(`(?i)^(?:maybe|perhaps|or|and|how about|what about) |,? (?:maybe|perhaps|or not|then|instead)$`)

// idea: "flowers maybe?" is no question to be looked up, but one of two heads
// put together.
func (h *petHears) idea(text string) *petReply {
	s := strings.TrimRight(strings.TrimSpace(text), ".!? ")
	for i := 0; i < 2; i++ {
		s = petIdeaAround.ReplaceAllString(s, "")
	}
	o := petThing(s)
	if utf8.RuneCountInString(o) < 3 || petPieceVerb.MatchString(talkPlain(s)) || petNobody.MatchString(o) {
		return nil
	}
	return &petReply{Text: strings.ReplaceAll(h.one("%O? I like how that sounds.", "%O! That could be it. What speaks against it?", "%O. My ears went up, so it can’t be bad."), "%O", toldUp(o)), Topic: o}
}

// saidOf: the newest thing that was said today with this name or word in it,
// in quotes: "who is Paula?" a minute after "my colleague Paula made it".
func (h *petHears) saidOf(what string) string {
	want := talkPlain(what)
	for _, w := range []string{"my ", "the ", "a ", "an ", "our "} {
		want = strings.TrimPrefix(want, w)
	}
	if utf8.RuneCountInString(want) < 3 || petTooSmall[want] {
		return ""
	}
	for i := len(h.said) - 1; i >= 0; i-- {
		if s := strings.TrimSpace(h.said[i]); !strings.HasSuffix(s, "?") && strings.Contains(" "+talkPlain(s)+" ", " "+want+" ") && len(strings.Fields(s)) > 2 && !petStartsAsking(talkPlain(s)) {
			return "“" + strings.TrimRight(petShort(petWhole(s), 160), ".") + ".”"
		}
	}
	return ""
}
