package main

import "time"

// The built-in "Word of the day" list: uncommon but useful English words,
// with short definitions and examples written for KindleOS.

type lockWord struct {
	Word, Kind, Def, Example string
}

var lockWords = []lockWord{
	{"serendipity", "noun", "Finding something good by happy accident, without looking for it.", "Meeting her old friend on the train was pure serendipity."},
	{"ephemeral", "adjective", "Lasting for a very short time.", "The frost patterns on the window were ephemeral."},
	{"sonder", "noun", "The feeling that every passer-by has a life as full and complex as your own.", "Watching the crowd at the station filled him with sonder."},
	{"petrichor", "noun", "The pleasant earthy smell that comes with the first rain after a dry spell.", "We opened the windows to let in the petrichor."},
	{"halcyon", "adjective", "Calm, happy and peaceful, often of a time remembered fondly.", "They talked about the halcyon summers of their childhood."},
	{"limerence", "noun", "The intense, often obsessive state of being in love with someone.", "In the first weeks of limerence he thought of nothing else."},
	{"mellifluous", "adjective", "Sweet and smooth to listen to.", "The narrator had a mellifluous voice."},
	{"quixotic", "adjective", "Idealistic in a noble but unrealistic way.", "His quixotic plan was to read every book in the library."},
	{"laconic", "adjective", "Using very few words.", "Her laconic reply was simply: “Fine.”"},
	{"sanguine", "adjective", "Cheerfully optimistic, especially in a difficult situation.", "She remained sanguine about the deadline."},
	{"penumbra", "noun", "A partly shaded area around a shadow; a zone of uncertainty.", "The lamp left the corners in a soft penumbra."},
	{"vellichor", "noun", "The quiet, wistful feeling of browsing in a second-hand bookshop.", "Every visit to the old bookshop brought on a wave of vellichor."},
	{"apricity", "noun", "The warmth of the sun on a cold winter day.", "They sat on the bench enjoying the apricity."},
	{"eloquent", "adjective", "Fluent and persuasive in speaking or writing.", "He gave an eloquent speech at the wedding."},
	{"ineffable", "adjective", "Too great or too beautiful to be put into words.", "The view from the summit was ineffable."},
	{"wanderlust", "noun", "A strong wish to travel and explore the world.", "Old maps always woke her wanderlust."},
	{"solitude", "noun", "Being alone, especially when it is peaceful and chosen.", "He wrote best in the solitude of early morning."},
	{"luminous", "adjective", "Giving off light; bright and glowing.", "The page looked luminous under the front light."},
	{"meander", "verb", "To follow a winding course, or to wander without hurry.", "The path meanders along the river."},
	{"resilience", "noun", "The ability to recover quickly from difficulty.", "The team showed real resilience after the setback."},
	{"candor", "noun", "Being open, honest and direct.", "I appreciated the candor of her feedback."},
	{"equanimity", "noun", "Mental calm and evenness of temper, especially under stress.", "He received the news with equanimity."},
	{"felicity", "noun", "Great happiness; also a well-chosen way of saying something.", "The phrase was a small felicity of style."},
	{"gossamer", "noun", "Something very light, thin and delicate.", "Morning mist hung over the field like gossamer."},
	{"hiraeth", "noun", "A deep longing for a home you can't return to, or that never was.", "The old song filled her with hiraeth."},
	{"idyllic", "adjective", "Extremely happy, peaceful or picturesque.", "They rented an idyllic cottage by the lake."},
	{"jubilant", "adjective", "Feeling or showing great joy.", "The jubilant crowd cheered the winners."},
	{"kismet", "noun", "Destiny; fate.", "Finding the book in the café felt like kismet."},
	{"lucid", "adjective", "Clear and easy to understand.", "Her explanation was short and lucid."},
	{"nostalgia", "noun", "A sentimental longing for the past.", "The smell of the old house brought on nostalgia."},
	{"oblivion", "noun", "The state of being forgotten or unaware.", "The tune had faded into oblivion."},
	{"palimpsest", "noun", "Something reused or altered that still shows traces of its earlier form.", "The city is a palimpsest of a thousand years."},
	{"quintessential", "adjective", "Representing the most perfect example of something.", "It was the quintessential rainy Sunday."},
	{"reverie", "noun", "A state of pleasant daydreaming.", "The bell broke her reverie."},
	{"susurrus", "noun", "A soft whispering or rustling sound.", "The susurrus of leaves outside the window."},
	{"tenacious", "adjective", "Holding firmly to something; persistent.", "She was tenacious in chasing the answer."},
	{"umbra", "noun", "The darkest part of a shadow.", "The moon passed into the Earth's umbra."},
	{"verdant", "adjective", "Green with grass or rich plant life.", "The hills were verdant after the spring rain."},
	{"whimsical", "adjective", "Playfully quaint or fanciful.", "The book had whimsical drawings in the margins."},
	{"zenith", "noun", "The highest point reached by something.", "The sun was at its zenith."},
	{"ameliorate", "verb", "To make something bad or unsatisfactory better.", "Small changes can ameliorate a long commute."},
	{"bucolic", "adjective", "Relating to the pleasant aspects of the countryside.", "A bucolic scene of sheep and stone walls."},
	{"cogent", "adjective", "Clear, logical and convincing.", "He made a cogent case for starting early."},
	{"diligent", "adjective", "Showing care and effort in your work.", "A diligent reader finishes what she starts."},
	{"effervescent", "adjective", "Bubbly; lively and enthusiastic.", "Her effervescent mood lifted the whole room."},
	{"fortitude", "noun", "Courage in pain or adversity.", "It took fortitude to finish the marathon."},
	{"gregarious", "adjective", "Fond of company; sociable.", "Their gregarious neighbour knew everyone on the street."},
	{"hygge", "noun", "A cosy, comfortable mood of contentment and well-being.", "Candles, tea and a good book: pure hygge."},
	{"impetus", "noun", "The force or energy with which something moves or starts.", "The deadline gave the project new impetus."},
	{"juxtapose", "verb", "To place close together for contrasting effect.", "The photo juxtaposes old and new buildings."},
	{"kindle", "verb", "To light a fire; to arouse an interest or emotion.", "A good teacher can kindle a love of reading."},
	{"liminal", "adjective", "Relating to a transition or threshold between two states.", "Dawn is a liminal hour."},
	{"magnanimous", "adjective", "Generous or forgiving, especially toward a rival.", "She was magnanimous in victory."},
	{"nascent", "adjective", "Just coming into existence and beginning to develop.", "The nascent idea needed time to grow."},
	{"opulent", "adjective", "Rich and luxurious.", "The hotel lobby was opulent."},
	{"perennial", "adjective", "Lasting a very long time, or recurring again and again.", "Lost keys are a perennial problem."},
	{"redolent", "adjective", "Strongly reminiscent of something; fragrant.", "The kitchen was redolent of cinnamon."},
	{"sagacious", "adjective", "Having good judgment and keen insight.", "A sagacious editor cut the chapter in half."},
	{"tranquil", "adjective", "Free from disturbance; calm.", "The lake was tranquil at dawn."},
	{"ubiquitous", "adjective", "Present or found everywhere.", "Phones have become ubiquitous."},
	{"vivacious", "adjective", "Attractively lively and animated.", "Their vivacious host kept the conversation going."},
}

// wordOfDay picks today's word; it changes at midnight and the order
// differs from year to year.
func wordOfDay(now time.Time) lockWord {
	i := (now.YearDay() + now.Year()*7) % len(lockWords)
	return lockWords[i]
}
