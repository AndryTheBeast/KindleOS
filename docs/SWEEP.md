# The sweep

Every screen of KindleOS that the machine could reach, looked at and measured on its drawn ink (item 64). Made by `node tools/sweep-table.js write` from the runs of `tools/page-sweep.js`; a screen without a line here was **not** checked.

3174 screens, 31171 pictures, 526654 controls measured, 6 faults open.

**Looks:** A = 100%; B = 140%; C = 100%, ink; D = 100%, mono; E = 100%, serif; F = 100%, no data; G = 100%, offline; H = 140%, no data; I = 100%, contrast; J = 100%, one hand; K = 100%, contrast 5; L = 100%, long names; M = 100%, page by page; N = 140% large targets; O = 100%, lots of data; P = 100%, ink, no data; Q = 100% large targets; R = 100%, no data, mono; S = 100%, serif, no data; T = 100%, ink, contrast 5; U = 140% large targets, ink; V = 100%, contrast, no data; W = 140% large targets, mono; X = 140% large targets, serif; Y = 100%, no data, page by page; Z = 140% large targets, no data; [ = 140% large targets, contrast; \ = 140% large targets, contrast 5; ] = 140% large targets, long names; ^ = 140% large targets, lots of data; _ = 140% large targets, page by page; ` = 140% large targets, serif, offline; a = 140% large targets, serif, no data; b = 140% large targets, serif, long names; c = 140% large targets, serif, page by page; d = 140% large targets, serif, lots of data; e = 140% large targets, contrast, lots of data.

**On the Kindle** is empty where a screen was seen in the simulator only.

## Not checked

- dialogs opened over the keyboard, other than the ones an app opens itself (they are in the tests: 87-rest, 30-keyboard)
- only in three looks (100%; 140% serif and Mono), by script (tools/scenes/): the PIN page and locked widgets, the running Kids profile, the timer while it runs, the world clock's row menu, the alarm's screen, the Wall's editing, pictures of several sizes, the desk clock, Claude's questions, the end of a Focus session, an app that crashed
- in five looks (100%; 140% serif and Mono with larger targets; ink; High contrast), by script, 28 Dec 2026: Local AI’s chat while an answer goes on (“Still writing…”), with a sentence of the Kindle’s own (“This Kindle”), an event asked for with its end and its place, and the event put right (“was 08:30 – 19:30”; too thin in High contrast at first, mended) (tools/scenes/computer.js), and the question before Remote testing is turned on, with 4, 8 or 12 hours chosen (tools/scenes/remote.js): nothing off
- KOReader itself and Amazon's reader: other programs
- everything that only the real Kindle has: its own menu, the light's hardware, USB storage, sleep

## aikindle

Last swept 2026-12-30 14:18 (UTC).

| Screen | Looks | Pictures | Controls measured | Fault | Mended | On the Kindle |
|---|---|---|---|---|---|---|
| aikindle | ABCIX\ | 15 | 146 |  |  |  |
| aikindle › Get a model | ABCIX\ | 9 | 103 |  |  |  |
| aikindle › Get a model › Meanings, damaged on the wayA download whose check | ABIX | 4 | 16 |  |  |  |
| aikindle › Get a model › Meanings, smallFinds notes, tasks and events by wh | ABIX | 4 | 4 |  |  |  |
| aikindle › Get a model › Talker, gone from the serverA download that is not | ABIX | 4 | 16 |  |  |  |
| aikindle › Get a model › Talker, smallWrites short answers on the Kindle it | ABIX | 4 | 16 |  |  |  |
| aikindle › What it makes of a sentenceSuch as “remind me to c | B | 2 | 17 |  |  |  |
| aikindle › What it makes of a sentenceSuch as “remind me to c › Write a request | B | 3 | 148 |  |  |  |
| aikindle › Write a request | ACIX\ | 17 | 852 |  |  |  |
| aikindle › made-up-wordsFinds by meaning · 1 KB | ABCIX\ | 6 | 23 |  |  |  |
| aikindle › made-up-wordsFinds by meaning · 1 KB › Remove it | ABIX | 4 | 12 |  |  |  |

## aiset

Last swept 2026-12-30 14:18 (UTC). 44 more taps were left out (the limit of taps for one app).

| Screen | Looks | Pictures | Controls measured | Fault | Mended | On the Kindle |
|---|---|---|---|---|---|---|
| aiset | ABCIX\ | 19 | 197 |  |  |  |
| aiset › Ask it a test questionHow long your computer takes | ABCIX\ | 11 | 86 |  |  |  |
| aiset › Ask it a test questionHow long your computer takes › Translate intoAsked the first time | ABI | 18 | 142 | measured off, but right: its accents stand two high above the letters; the letters themselves are on the row's middle, as in the rows around it; measured off, but right: Hangul fills its square higher and lower than Latin letters do; it stands on the same line as the rows around it; measured off, bu |  |  |
| aiset › ClaudeNot connected yet | ACX\ | 10 | 120 |  |  |  |
| aiset › ClaudeNot connected yet › 123456 | AX | 4 | 189 |  |  |  |
| aiset › ClaudeNot connected yet › Connect | AX | 2 | 24 |  |  |  |
| aiset › ClaudeNot connected yet › Type the address | AX | 4 | 50 |  |  |  |
| aiset › ClaudeNot paired with kosbridge on your computer | BI | 5 | 60 |  |  |  |
| aiset › ClaudeNot paired with kosbridge on your computer › 123456 | BI | 4 | 187 |  |  |  |
| aiset › ClaudeNot paired with kosbridge on your computer › Connect | BI | 3 | 37 |  |  |  |
| aiset › ClaudeNot paired with kosbridge on your computer › Type the address | BI | 4 | 46 |  |  |  |
| aiset › GeminiNo API key yet | ABCIX\ | 10 | 158 |  |  |  |
| aiset › GeminiNo API key yet › A name for the boat12:11 | A | 1 | 11 |  |  |  |
| aiset › GeminiNo API key yet › A name for the boat12:14 | X | 1 | 7 |  |  |  |
| aiset › GeminiNo API key yet › A name for the boat21:38 | B | 1 | 7 |  |  |  |
| aiset › GeminiNo API key yet › A name for the boat21:43 | I | 1 | 10 |  |  |  |
| aiset › GeminiNo API key yet › Make a backgroundA picture for your lock screen | ABIX | 8 | 110 |  |  |  |
| aiset › GeminiNo API key yet › More | ABIX | 4 | 28 |  |  |  |
| aiset › GeminiNo API key yet › New chat | ABIX | 4 | 49 |  |  |  |
| aiset › GeminiNo API key yet › Paste API key | ABIX | 4 | 192 |  |  |  |
| aiset › GeminiNo API key yet › Settings | ABIX | 9 | 110 | measured off, but right: its l's are drawn taller than its capitals: the letters' middle is right |  |  |
| aiset › Local AINot connected yet | ACX\ | 12 | 149 |  |  |  |
| aiset › Local AINot connected yet › 123456 | AX | 5 | 243 |  |  |  |
| aiset › Local AINot connected yet › 1On your computer, download kosbridge from github. | A | 2 | 37 |  |  |  |
| aiset › Local AINot connected yet › Connect | AX | 4 | 62 |  |  |  |
| aiset › Local AINot connected yet › New chat | AX | 2 | 25 |  |  |  |
| aiset › Local AINot connected yet › Settings | AX | 8 | 92 |  |  |  |
| aiset › Local AINot connected yet › Type the address | AX | 5 | 63 |  |  |  |
| aiset › This KindleUnderstands a request, finds by meaning | ABCIX\ | 15 | 148 |  |  |  |
| aiset › This KindleUnderstands a request, finds by meaning › Get a model | ABIX | 6 | 69 |  |  |  |
| aiset › This KindleUnderstands a request, finds by meaning › Write a request | ABIX | 13 | 650 |  |  |  |
| aiset › This KindleUnderstands a request, finds by meaning › made-up-wordsFinds by meaning · 1 KB | ABIX | 4 | 16 |  |  |  |
| aiset › Translate intoAsked the first time | ABCIX\ | 36 | 254 | measured off, but right: its accents stand two high above the letters; the letters themselves are on the row's middle, as in the rows around it; measured off, but right: Hangul fills its square higher and lower than Latin letters do; it stands on the same line as the rows around it; measured off, bu |  |  |
| aiset › Translate intoAsked the first time › Afrikaans | BI | 6 | 55 |  |  |  |
| aiset › Translate intoAsked the first time › Bahasa Indonesia | BI | 6 | 55 |  |  |  |
| aiset › Translate intoAsked the first time › Català | BI | 6 | 55 |  |  |  |
| aiset › Translate intoAsked the first time › Dansk | BI | 6 | 55 |  |  |  |
| aiset › Translate intoAsked the first time › Deutsch | BI | 6 | 55 |  |  |  |
| aiset › Translate intoAsked the first time › Eesti | BI | 6 | 55 |  |  |  |
| aiset › Translate intoAsked the first time › English | ABIX | 11 | 107 |  |  |  |
| aiset › Translate intoAsked the first time › Español | ABIX | 11 | 107 |  |  |  |
| aiset › Translate intoAsked the first time › Esperanto | BI | 6 | 55 |  |  |  |
| aiset › Translate intoAsked the first time › Français | BIX | 9 | 74 |  |  |  |
| aiset › Translate intoAsked the first time › Gaeilge | BI | 6 | 55 |  |  |  |
| aiset › Translate intoAsked the first time › Galego | BI | 6 | 55 |  |  |  |
| aiset › Translate intoAsked the first time › Hrvatski | BI | 6 | 55 |  |  |  |
| aiset › Translate intoAsked the first time › Italiano | BI | 6 | 55 |  |  |  |
| aiset › Translate intoAsked the first time › Kiswahili | I | 3 | 36 |  |  |  |
| aiset › Translate intoAsked the first time › Nederlands | BI | 6 | 55 |  |  |  |
| aiset › Translate intoAsked the first time › Português (Brasil) | ABIX | 11 | 107 |  |  |  |
| aiset › Translate intoAsked the first time › Português (Portugal) | ABIX | 11 | 107 |  |  |  |
| aiset › Translate intoAsked the first time › Íslenska | BI | 6 | 55 |  |  |  |
| aiset › Translate intoAsked the first time › Čeština | BI | 6 | 55 |  |  |  |
| aiset › Translate intoAsked the first time › Ελληνικά | BI | 6 | 55 |  |  |  |
| aiset › Your computerNot connected yet | BI | 4 | 55 |  |  |  |
| aiset › Your computerNot connected yet › Connect | BI | 5 | 58 |  |  |  |
| aiset › Your computerNot connected yet › New chat | BI | 2 | 24 |  |  |  |
| aiset › Your computerNot connected yet › Settings | BI | 4 | 49 |  |  |  |
| aiset › Your computerNot connected yet: Local AI and Claud | ACX\ | 12 | 120 |  |  |  |
| aiset › Your computerNot connected yet: Local AI and Claud › 123456 | AX | 7 | 318 |  |  |  |
| aiset › Your computerNot connected yet: Local AI and Claud › Connect | AX | 3 | 28 |  |  |  |
| aiset › Your computerNot connected yet: Local AI and Claud › Type the address | AX | 5 | 50 |  |  |  |

## backgrounds

Last swept 2026-12-30 14:18 (UTC).

| Screen | Looks | Pictures | Controls measured | Fault | Mended | On the Kindle |
|---|---|---|---|---|---|---|
| backgrounds | ACX\ | 6 | 68 |  |  |  |
| backgrounds › Draw a sceneMade here, without Wi‑Fi | ACX\ | 8 | 48 |  |  |  |
| backgrounds › Draw a sceneMade here, without Wi‑Fi › A city in the rain | AX | 3 | 37 |  |  |  |
| backgrounds › Draw a sceneMade here, without Wi‑Fi › A forest in fog | AX | 3 | 37 |  |  |  |
| backgrounds › Draw a sceneMade here, without Wi‑Fi › A map of heights | AX | 3 | 37 |  |  |  |
| backgrounds › Draw a sceneMade here, without Wi‑Fi › A night sky | AX | 3 | 39 |  |  |  |
| backgrounds › Draw a sceneMade here, without Wi‑Fi › Dunes | AX | 3 | 37 |  |  |  |
| backgrounds › Draw a sceneMade here, without Wi‑Fi › Mountains in mist | AX | 3 | 37 |  |  |  |
| backgrounds › Draw a sceneMade here, without Wi‑Fi › The Moon over the sea | AX | 3 | 37 |  |  |  |
| backgrounds › Draw a sceneMade here, without Wi‑Fi › Waves | AX | 3 | 37 |  |  |  |
| backgrounds › Find a photoWikimedia Commons, free | ACX\ | 4 | 60 |  |  |  |
| backgrounds › Find a photoWikimedia Commons, free › Birds | X | 6 | 34 |  |  |  |
| backgrounds › Find a photoWikimedia Commons, free › Galaxy | AX | 3 | 42 |  |  |  |
| backgrounds › Find a photoWikimedia Commons, free › Lighthouse | X | 6 | 34 |  |  |  |
| backgrounds › Find a photoWikimedia Commons, free › Old map | X | 2 | 21 |  |  |  |
| backgrounds › Find a photoWikimedia Commons, free › What the photo shows | AX | 3 | 159 |  |  |  |
| backgrounds › Make one from wordsSay what it should show | ACX\ | 10 | 140 |  |  |  |
| backgrounds › Make one from wordsSay what it should show › Connect your computer | AX | 5 | 60 |  |  |  |
| backgrounds › Make one from wordsSay what it should show › Draw it here | AX | 5 | 65 |  |  |  |
| backgrounds › Make one from wordsSay what it should show › Set up Gemini | AX | 3 | 46 |  |  |  |
| backgrounds › Make one from wordsSay what it should show › What the picture shows | AX | 7 | 359 |  |  |  |

## btoff

Last swept 2026-12-31 10:41 (UTC).

| Screen | Looks | Pictures | Controls measured | Fault | Mended | On the Kindle |
|---|---|---|---|---|---|---|
| btoff | ABCDEKLMNUWX | 18 | 289 |  |  |  |
| btoff › Ada’s headphones that goes on for much longer than | L | 1 | 3 |  |  |  |
| btoff › Ada’s headphonesNot connected · last used Tue 29 D | ABCDEKMNUWX | 11 | 42 |  |  |  |
| btoff › Pip that goes on for muc: A question | L | 1 | 19 |  |  |  |
| btoff › Pip: A question | ABCDEKMNUWX | 11 | 187 |  |  |  |
| btoff › Team standup, 2 min | A | 2 | 45 |  |  |  |
| btoff › hold Team standup, 2 min | A | 1 | 6 |  |  |  |

## bton

Last swept 2026-12-31 10:41 (UTC).

| Screen | Looks | Pictures | Controls measured | Fault | Mended | On the Kindle |
|---|---|---|---|---|---|---|
| bton | ABCDEKLMNUWX | 29 | 445 |  |  |  |
| bton › 30 min | A | 1 | 23 |  |  |  |
| bton › 5 min | DM | 2 | 41 |  |  |  |
| bton › Ada’s headphones that goes on for much longer than | L | 1 | 9 |  |  |  |
| bton › Ada’s headphonesConnected | ABCDEKMNUWX | 11 | 104 |  |  |  |
| bton › BluetoothConnected to Ada’s headphones | ABW | 8 | 115 |  |  |  |
| bton › Kitchen speakerTap to pair | ABCDEKLMNUWX | 33 | 517 |  |  |  |
| bton › Look again | ABCDEKLMNUWX | 24 | 379 |  |  |  |
| bton › Next page | M | 1 | 22 |  |  |  |
| bton › Pip that goes on for muc: A question | L | 1 | 19 |  |  |  |
| bton › Pip: A question | ABCDEKMNUWX | 11 | 187 |  |  |  |
| bton › Previous page | M | 2 | 42 |  |  |  |
| bton › Ring there tooA timer, an alarm and Focus, when he | CLX | 4 | 63 |  |  |  |

## btquick

Last swept 2026-12-31 10:41 (UTC).

| Screen | Looks | Pictures | Controls measured | Fault | Mended | On the Kindle |
|---|---|---|---|---|---|---|
| btquick | ABCDEKLMNUWX | 17 | 252 |  |  |  |
| btquick › 2 notifications, 2 new | CEMNU | 5 | 68 |  |  |  |
| btquick › 3 notifications, 3 new | ABDKLWX | 7 | 107 |  |  |  |
| btquick › Ada’s headphones | ABCDEKMNUWX | 16 | 231 |  |  |  |
| btquick › Ada’s headphones that goes on for much longer than | L | 1 | 21 |  |  |  |
| btquick › Battery | ADK | 6 | 117 |  |  |  |
| btquick › Dark | ADEN | 5 | 79 |  |  |  |
| btquick › Kindle UI | ABCDEKLMNUWX | 12 | 36 |  |  |  |
| btquick › Lock | ABCDEKLMNUWX | 12 | 0 |  |  |  |
| btquick › Refresh | ABCDEKLMNUWX | 51 | 715 |  |  |  |
| btquick › Screenshot | ABCDKLMNUWX | 48 | 641 |  |  |  |
| btquick › Settings | ABCDEKLMNUWX | 62 | 1360 |  |  |  |
| btquick › Stay on top | ABCDEKLMNUWX | 17 | 202 | measured off, but right: the word of what was just done ("toast") stands over the sheet for two seconds, also over this button (picture read 30 Dec); measured off, but right: the word of what was just done ("toast") stands over the sheet for two seconds, also over the contrast's step (picture read 3 |  |  |
| btquick › Team standup, 2 min | A | 2 | 45 |  |  |  |
| btquick › Today | ABCDEKLMNUWX | 58 | 1088 | measured off, but right: a fact of its own, whole on its line; the dot stays with the one before it (ui.line) |  |  |
| btquick › Wi-Fi | ABCDEKLMNUWX | 17 | 252 |  |  |  |
| btquick › Wi-Fi saver | ABCDEKLMNUWX | 17 | 217 | measured off, but right: the word of what was just done ("toast") stands over the sheet for two seconds, also over this button (picture read 30 Dec); measured off, but right: the word of what was just done ("toast") stands over the sheet for two seconds, also over the contrast's step (picture read 3 |  |  |
| btquick › hold Team standup, 2 min | A | 1 | 6 |  |  |  |
| btquick › hold Wi-Fi | ABCDEKLMNUWX | 17 | 226 |  |  |  |
| btquick › hold Wi-Fi saver | ABCDEKLMNUWX | 30 | 457 |  |  |  |

## calculator

Last swept 2026-12-30 06:04 (UTC). 61 more taps were left out (the limit of taps for one app). Raised signs in another font; unit names cut at the largest text.

| Screen | Looks | Pictures | Controls measured | Fault | Mended | On the Kindle |
|---|---|---|---|---|---|---|
| calculator | ACDEIJMNWX`c | 12 | 413 | Raised signs in another font; unit names cut at the largest text. | Drawn from the keys' own letters; shorter names where they don't fit. | 25 Dec: 100 %, 140 % serif, 140 % Mono |
| calculator › Currency | ACDEIJMNWX`c | 13 | 289 | measured off, but right: a title with k or brackets: centred by its capitals; measured off, but right: the converter's figures stand on the middle of their unit's box (472.0 of 472.5, 627.5 of 627); the cell measured here is a little taller below |  |  |
| calculator › Currency › British pound | ADINWXc | 7 | 169 | measured off, but right: a title with k or brackets: centred by its capitals; measured off, but right: the converter's figures stand on the middle of their unit's box (472.0 of 472.5, 627.5 of 627); the cell measured here is a little taller below |  |  |
| calculator › Currency › Canadian dollar | AD | 2 | 54 | measured off, but right: a title with k or brackets: centred by its capitals |  |  |
| calculator › Currency › Chinese yuan | ACD | 3 | 79 | measured off, but right: a title with k or brackets: centred by its capitals |  |  |
| calculator › Currency › Euro, the unit to convert | ACDNWX | 36 | 552 | measured off, but right: Measured in the picture (Currency, 140 % with larger targets, 30 Dec): between the lines of its row the ink of JPY has 95 px above and 96 below; the rows under it the same |  |  |
| calculator › Currency › Japanese yen | ADI | 3 | 79 | measured off, but right: a title with k or brackets: centred by its capitals |  |  |
| calculator › Currency › New rates | ACDNWX | 6 | 96 | measured off, but right: a title with k or brackets: centred by its capitals; measured off, but right: the converter's figures stand on the middle of their unit's box (472.0 of 472.5, 627.5 of 627); the cell measured here is a little taller below |  |  |
| calculator › Currency › Swiss franc | ADNWXc | 6 | 144 | measured off, but right: a title with k or brackets: centred by its capitals; measured off, but right: the converter's figures stand on the middle of their unit's box (472.0 of 472.5, 627.5 of 627); the cell measured here is a little taller below |  |  |
| calculator › Currency › US dollar | AN | 2 | 50 |  |  |  |
| calculator › Cursor left | N | 1 | 31 |  |  |  |
| calculator › Cursor right | A | 1 | 37 |  |  |  |
| calculator › Everyday sums | ACDEIJM | 14 | 266 |  |  |  |
| calculator › Everyday sums › Average of a listAnd its middle, sum and spread | ADE | 3 | 24 |  |  |  |
| calculator › Everyday sums › Convert unitsSuch as 10 km in miles | ACDEI | 5 | 40 |  |  |  |
| calculator › Everyday sums › DiscountThe price after a percentage off | ADEIJM | 6 | 53 |  |  |  |
| calculator › Everyday sums › Fuel for a tripLitres and what they cost | ACDEIM | 6 | 57 |  |  |  |
| calculator › Everyday sums › In proportionIf 3 cost 7.50, what do 5 cost | ACDEJM | 6 | 56 |  |  |  |
| calculator › Everyday sums › LoanWhat it costs each month | ADE | 3 | 33 |  |  |  |
| calculator › Everyday sums › SavingsWhat it grows to | ADEM | 4 | 44 |  |  |  |
| calculator › Everyday sums › TaxVAT added, or already in it | ADE | 3 | 30 |  |  |  |
| calculator › Everyday sums › Tip and splitWhat each person pays | ACDEM | 5 | 49 |  |  |  |
| calculator › Everyday sums › Up or down by how muchThe change, in % | ACDEM | 5 | 46 |  |  |  |
| calculator › Everyday sums › What percent is itA part of a whole | ADEI | 4 | 38 |  |  |  |
| calculator › Graph | ACDEIJMNWX`c | 17 | 279 | measured off, but right: the widest line ends in a thin letter; the text block itself is centred |  |  |
| calculator › Graph › Add a function | NWX`c | 5 | 250 |  |  |  |
| calculator › Graph › Basic | A | 1 | 37 |  |  |  |
| calculator › Graph › Examples | ACINWXc | 33 | 385 |  |  |  |
| calculator › Graph › History | ACINWX`c | 13 | 46 |  |  |  |
| calculator › Graph › Next page | c | 1 | 14 |  |  |  |
| calculator › Graph › Scientific | A | 1 | 58 |  |  |  |
| calculator › History | ACDEIJM | 7 | 24 |  |  |  |
| calculator › History › 1.4142135624√(2) = | ACDIM | 5 | 190 |  |  |  |
| calculator › History › 8412×7 = | ACDIM | 5 | 190 |  |  |  |
| calculator › History › Clear history | ACD | 3 | 9 |  |  |  |
| calculator › History › x = −3, x = 3x² = 9 | ACD | 6 | 107 |  |  |  |
| calculator › History › y = sin(x)Graph | ADIM | 4 | 116 |  |  |  |
| calculator › More | ACDEIJMNWX`c | 12 | 114 |  |  |  |
| calculator › More › Constants | AD | 8 | 8 |  |  |  |
| calculator › More › Everyday sums | NWXc | 13 | 145 |  |  |  |
| calculator › More › History | NWX` | 8 | 30 |  |  |  |
| calculator › More › How numbers are shown | ADI | 3 | 38 |  |  |  |
| calculator › More › More… | NWXc | 4 | 39 |  |  |  |
| calculator › More › This number, other ways | ACDI | 8 | 4 |  |  |  |
| calculator › Scientific | ACDEIJMNWX`c | 12 | 665 |  |  |  |
| calculator › Scientific › Basic | N | 1 | 31 |  |  |  |
| calculator › Scientific › Graph | N | 2 | 28 |  |  |  |
| calculator › Scientific › History | D | 1 | 4 |  |  |  |
| calculator › Scientific › More | NWX`c | 5 | 48 |  |  |  |
| calculator › Scientific › Scientific | N | 1 | 52 |  |  |  |
| calculator › Scientific › Solve | N | 1 | 50 |  |  |  |
| calculator › Solve | ACDEIJMNWX`c | 12 | 627 |  |  |  |
| calculator › Solve › Examples | ` | 6 | 43 |  |  |  |
| calculator › Units | ACDEIJMNWX`c | 12 | 342 |  |  |  |
| calculator › Units › Area | ACDNWX` | 7 | 210 | measured off, but right: the converter's figures stand on the middle of their unit's box (472.0 of 472.5, 627.5 of 627); the cell measured here is a little taller below |  |  |
| calculator › Units › Data | ADNWXc | 6 | 186 |  |  |  |
| calculator › Units › Energy | ADINWXc | 7 | 210 |  |  |  |
| calculator › Units › Fuel | ACDNWX` | 7 | 210 |  |  |  |
| calculator › Units › Length | AN | 2 | 60 |  |  |  |
| calculator › Units › Power | ADINWX` | 7 | 210 |  |  |  |
| calculator › Units › Pressure | ACDNWX | 6 | 178 |  |  |  |
| calculator › Units › Speed | ADNWX | 5 | 154 |  |  |  |
| calculator › Units › Temperature | ADEINWX` | 8 | 236 | measured off, but right: the converter's figures stand on the middle of their unit's box (472.0 of 472.5, 627.5 of 627); the cell measured here is a little taller below |  |  |
| calculator › Units › Time | ADNWXc | 6 | 186 |  |  |  |
| calculator › Units › Volume | ACDNWX | 6 | 178 |  |  |  |
| calculator › Units › Weight | ADEINWXc | 8 | 239 |  |  |  |

## calendar

Last swept 2026-12-30 06:04 (UTC). 67 more taps were left out (the limit of taps for one app).

| Screen | Looks | Pictures | Controls measured | Fault | Mended | On the Kindle |
|---|---|---|---|---|---|---|
| calendar | ACDEFGIJLMNOWX`abcd | 51 | 807 |  |  | 25 Dec: 100 %, 140 % serif, 140 % Mono |
| calendar › Agenda | ACDEFGIJLMNOWX`abcd | 57 | 742 |  |  |  |
| calendar › Agenda › Agenda | N | 4 | 42 |  |  |  |
| calendar › Agenda › Dentist that goes on for much longer than anybody | b | 1 | 7 |  |  |  |
| calendar › Agenda › Dentist10:00 – 10:45 | ACDEGINWX`c | 11 | 101 |  |  |  |
| calendar › Agenda › Dinner with Maria20:00 – 22:00 · The old harbour | N | 1 | 8 |  |  |  |
| calendar › Agenda › Maria’s birthday that goes on for much longer than | b | 2 | 16 |  |  |  |
| calendar › Agenda › Maria’s birthdayAll day · Every year | ACDEGINWX`c | 11 | 112 |  |  |  |
| calendar › Agenda › Next page | c | 3 | 32 |  |  |  |
| calendar › Agenda › Subscribed calendars | N | 2 | 19 |  |  |  |
| calendar › Agenda › Team standup09:30 – 10:00 · Every week | N | 1 | 8 |  |  |  |
| calendar › Dinner with Maria 1020:00 – 22:00 · The old harbou | Od | 2 | 20 |  |  |  |
| calendar › Dinner with Maria 1020:00 – 22:00 · The old harbou › Delete | d | 1 | 3 |  |  |  |
| calendar › Dinner with Maria 1420:00 – 22:00 · The old harbou | Od | 2 | 20 |  |  |  |
| calendar › Dinner with Maria 1820:00 – 22:00 · The old harbou | Od | 2 | 20 |  |  |  |
| calendar › Dinner with Maria 220:00 – 22:00 · The old harbour | Od | 2 | 20 |  |  |  |
| calendar › Dinner with Maria 620:00 – 22:00 · The old harbour | O | 1 | 12 |  |  |  |
| calendar › Dinner with Maria that goes on for much longer tha | Lb | 3 | 26 |  |  |  |
| calendar › Dinner with Maria that goes on for much longer tha › Delete | b | 1 | 3 |  |  |  |
| calendar › Dinner with Maria20:00 – 22:00 · The old harbour | ACDEGIJMNWX`c | 13 | 135 |  |  |  |
| calendar › Dinner with Maria20:00 – 22:00 · The old harbour › Delete | CDEGINWX`c | 10 | 30 |  |  |  |
| calendar › Go to a date | ACDEFGIJLMNOWX`abcd | 19 | 1024 |  |  |  |
| calendar › Go to a date › December 2026 | CDEGINWX`abcd | 13 | 223 |  |  |  |
| calendar › Go to a date › Earlier | CDEGINWX`abcd | 13 | 702 |  |  |  |
| calendar › Go to a date › Later | CDEGINWX`abcd | 13 | 702 |  |  |  |
| calendar › Go to a date › Today | N | 3 | 42 |  |  |  |
| calendar › Month | A | 2 | 41 |  |  |  |
| calendar › Month › Dinner with Maria20:00 – 22:00 · The old harbour | A | 1 | 12 |  |  |  |
| calendar › Month › Go to a date | A | 1 | 55 |  |  |  |
| calendar › Month › Previous month | A | 2 | 46 |  |  |  |
| calendar › Month › Team standup09:30 – 10:00 · Every week | A | 1 | 12 |  |  |  |
| calendar › More | NWX`abcd | 8 | 47 |  |  |  |
| calendar › More › Next month | NWX`abcd | 17 | 232 |  |  |  |
| calendar › More › Previous month | NWX`abcd | 17 | 237 |  |  |  |
| calendar › New event | ACDEFGIJLMNOWX`abcd | 74 | 3746 |  |  |  |
| calendar › New event › Add event | ACDEGINWX`abd | 33 | 394 |  |  |  |
| calendar › New event › All day | ACDEGINWX`abd | 33 | 415 |  |  |  |
| calendar › New event › Date: Fri 25 Dec | DWX | 3 | 165 |  |  |  |
| calendar › New event › Date: Thu 24 Dec | CEGIL`abcd | 10 | 536 |  |  |  |
| calendar › New event › Date: Wed 30 Dec | AN | 2 | 110 |  |  |  |
| calendar › New event › Ends: 03:00 | DW | 2 | 84 |  |  |  |
| calendar › New event › Ends: 06:00 | AX | 2 | 84 |  |  |  |
| calendar › New event › Ends: 07:00 | N | 1 | 42 |  |  |  |
| calendar › New event › Ends: 10:00 | G | 1 | 41 |  |  |  |
| calendar › New event › Ends: 14:00 | CI | 2 | 82 |  |  |  |
| calendar › New event › Ends: 15:00 | b | 1 | 41 |  |  |  |
| calendar › New event › Ends: 16:00 | acd | 3 | 118 |  |  |  |
| calendar › New event › Ends: 17:00 | ` | 1 | 41 |  |  |  |
| calendar › New event › Ends: 23:00 | E | 1 | 42 |  |  |  |
| calendar › New event › Once | c | 3 | 30 |  |  |  |
| calendar › New event › Previous page | c | 4 | 40 |  |  |  |
| calendar › New event › Starts: 02:00 | DW | 2 | 82 |  |  |  |
| calendar › New event › Starts: 05:00 | AX | 2 | 82 |  |  |  |
| calendar › New event › Starts: 06:00 | N | 1 | 41 |  |  |  |
| calendar › New event › Starts: 09:00 | G | 1 | 40 |  |  |  |
| calendar › New event › Starts: 13:00 | CI | 2 | 80 |  |  |  |
| calendar › New event › Starts: 14:00 | b | 1 | 40 |  |  |  |
| calendar › New event › Starts: 15:00 | acd | 3 | 115 |  |  |  |
| calendar › New event › Starts: 16:00 | ` | 1 | 40 |  |  |  |
| calendar › New event › Starts: 22:00 | E | 1 | 41 |  |  |  |
| calendar › New event › Weekly | A | 1 | 18 |  |  |  |
| calendar › New event › Where? (optional) | c | 4 | 204 |  |  |  |
| calendar › Next month | ACDEFGIJLMO | 22 | 513 |  |  |  |
| calendar › Next month › Agenda | A | 2 | 38 |  |  |  |
| calendar › Next month › Dentist10:00 – 10:45 | A | 1 | 11 |  |  |  |
| calendar › Next month › Go to a date | ACDEFGILMO | 10 | 540 |  |  |  |
| calendar › Next month › Month | A | 2 | 48 |  |  |  |
| calendar › Next month › New event | ACDEFGILMO | 30 | 1563 |  |  |  |
| calendar › Next month › Previous month | A | 2 | 41 |  |  |  |
| calendar › Next month › Team standup09:30 – 10:00 · Every week | D | 1 | 12 |  |  |  |
| calendar › Next page | Mc | 3 | 41 |  |  |  |
| calendar › Next page › More | c | 1 | 2 |  |  |  |
| calendar › Previous month | ACDEFGIJLMO | 22 | 487 |  |  |  |
| calendar › Previous month › Agenda | A | 2 | 38 |  |  |  |
| calendar › Previous month › Go to a date | ACDEFGIJLMO | 11 | 594 |  |  |  |
| calendar › Previous month › Month | A | 2 | 46 |  |  |  |
| calendar › Previous month › New event | ACDEFGIJLMO | 33 | 1718 |  |  |  |
| calendar › Previous month › Next month | A | 2 | 41 |  |  |  |
| calendar › Previous month › Next page | M | 1 | 19 |  |  |  |
| calendar › Previous month › Subscribed calendars | A | 1 | 15 |  |  |  |
| calendar › Subscribed calendars | ACDEFGIJLMNOWX`abcd | 27 | 317 |  |  |  |
| calendar › Subscribed calendars › Add calendar | ACDEFGIJLMNWX`abcd | 18 | 855 |  |  |  |
| calendar › Subscribed calendars › Next page | c | 1 | 12 |  |  |  |
| calendar › Team standup 109:30 – 10:00 · Every week | Od | 2 | 20 |  |  |  |
| calendar › Team standup 109:30 – 10:00 · Every week › Delete | d | 1 | 3 |  |  |  |
| calendar › Team standup 109:30 – 10:00 · Every week › Edit | d | 3 | 22 |  |  |  |
| calendar › Team standup 1309:30 – 10:00 · Every week | Od | 2 | 20 |  |  |  |
| calendar › Team standup 1309:30 – 10:00 · Every week › Delete | d | 1 | 3 |  |  |  |
| calendar › Team standup 1709:30 – 10:00 · Every week | Od | 2 | 20 |  |  |  |
| calendar › Team standup 1709:30 – 10:00 · Every week › Delete | d | 1 | 3 |  |  |  |
| calendar › Team standup that goes on for much longer than any | Lb | 3 | 28 |  |  |  |
| calendar › Team standup that goes on for much longer than any › Delete | b | 1 | 3 |  |  |  |
| calendar › Team standup that goes on for much longer than any › Edit | b | 3 | 22 |  |  |  |
| calendar › Team standup09:30 – 10:00 · Every week | ACDEGIJMNWX`c | 13 | 135 |  |  |  |
| calendar › Team standup09:30 – 10:00 · Every week › Delete | ACDEGINWX`c | 11 | 33 |  |  |  |
| calendar › Team standup09:30 – 10:00 · Every week › Edit | ACDEGINWX`c | 28 | 368 |  |  |  |

## cards

Last swept 2026-12-30 06:04 (UTC). 39 more taps were left out (the limit of taps for one app).

| Screen | Looks | Pictures | Controls measured | Fault | Mended | On the Kindle |
|---|---|---|---|---|---|---|
| cards | ACDEFIJLMNOWXabcd | 42 | 558 |  |  | 25 Dec: 100 %, 140 % serif, 140 % Mono |
| cards › An empty deck 30 cards | Od | 3 | 39 |  |  |  |
| cards › An empty deck 30 cards › Add a card | d | 2 | 9 |  |  |  |
| cards › An empty deck 30 cards › More | d | 1 | 9 |  |  |  |
| cards › An empty deck 60 cards | Od | 3 | 39 |  |  |  |
| cards › An empty deck 60 cards › Add a card | d | 2 | 9 |  |  |  |
| cards › An empty deck 60 cards › More | d | 1 | 9 |  |  |  |
| cards › An empty deck 90 cards | Od | 3 | 39 |  |  |  |
| cards › An empty deck that goes on for much longer than an | Lb | 3 | 35 |  |  |  |
| cards › An empty deck that goes on for much longer than an › Add a card | Lb | 3 | 18 |  |  |  |
| cards › An empty deck that goes on for much longer than an › More | Lb | 2 | 18 |  |  |  |
| cards › An empty deck0 cards | ACDEIJMNWXc | 15 | 205 | measured off, but right: the widest line ends in a comma or a thin letter; the text block itself is centred |  |  |
| cards › An empty deck0 cards › Add a card | AACDEIMNWXc | 15 | 105 |  |  |  |
| cards › An empty deck0 cards › More | ACDEIMNWXc | 10 | 92 |  |  |  |
| cards › An empty deck0 cards › Next page | c | 1 | 15 |  |  |  |
| cards › Capitals of Europe 16 cards · 6 new | Od | 5 | 38 |  |  |  |
| cards › Capitals of Europe 16 cards · 6 new › Add a card | Od | 3 | 18 |  |  |  |
| cards › Capitals of Europe 16 cards · 6 new › FranceParis | d | 2 | 11 |  |  |  |
| cards › Capitals of Europe 16 cards · 6 new › More | Od | 2 | 24 |  |  |  |
| cards › Capitals of Europe 16 cards · 6 new › PortugalLisbon | O | 1 | 10 |  |  |  |
| cards › Capitals of Europe 16 cards · 6 new › Review6 cards6 new · about 1 minute | Od | 2 | 14 |  |  |  |
| cards › Capitals of Europe 46 cards · 6 new | Od | 5 | 38 |  |  |  |
| cards › Capitals of Europe 46 cards · 6 new › Add a card | d | 2 | 9 |  |  |  |
| cards › Capitals of Europe 46 cards · 6 new › FranceParis | d | 2 | 11 |  |  |  |
| cards › Capitals of Europe 46 cards · 6 new › More | d | 1 | 12 |  |  |  |
| cards › Capitals of Europe 76 cards · 6 new | Od | 5 | 38 |  |  |  |
| cards › Capitals of Europe 76 cards · 6 new › Add a card | d | 2 | 9 |  |  |  |
| cards › Capitals of Europe 76 cards · 6 new › FranceParis | d | 2 | 11 |  |  |  |
| cards › Capitals of Europe 76 cards · 6 new › More | d | 1 | 12 |  |  |  |
| cards › Capitals of Europe that goes on for much longer th | Lb | 5 | 38 |  |  |  |
| cards › Capitals of Europe that goes on for much longer th › Add a card | Lb | 3 | 18 |  |  |  |
| cards › Capitals of Europe that goes on for much longer th › France that goes on for much longer than anybody  | L | 1 | 10 |  |  |  |
| cards › Capitals of Europe that goes on for much longer th › More | Lb | 2 | 24 |  |  |  |
| cards › Capitals of Europe that goes on for much longer th › Portugal that goes on for much longer than anybod | b | 2 | 11 |  |  |  |
| cards › Capitals of Europe that goes on for much longer th › Review6 cards6 new · about 1 minute | Lb | 3 | 19 |  |  |  |
| cards › Capitals of Europe6 cards · 6 new | ACDEIJMNWXc | 25 | 224 |  |  |  |
| cards › Capitals of Europe6 cards · 6 new › Add a card | ACDEIJMNWXc | 15 | 104 |  |  |  |
| cards › Capitals of Europe6 cards · 6 new › FranceParis | ACDEIJMNWXc | 15 | 119 |  |  |  |
| cards › Capitals of Europe6 cards · 6 new › More | ACDEIJMNWXc | 11 | 130 |  |  |  |
| cards › Capitals of Europe6 cards · 6 new › Next page | c | 2 | 18 |  |  |  |
| cards › Capitals of Europe6 cards · 6 new › PortugalLisbon | A | 1 | 10 |  |  |  |
| cards › Capitals of Europe6 cards · 6 new › Review6 cards6 new · about 1 minute | ACDEIJMNWXc | 11 | 82 |  |  |  |
| cards › Italian verbs 23 cards · 3 new | Od | 3 | 22 |  |  |  |
| cards › Italian verbs 23 cards · 3 new › Add a card | Od | 3 | 18 |  |  |  |
| cards › Italian verbs 23 cards · 3 new › More | Od | 2 | 24 |  |  |  |
| cards › Italian verbs 23 cards · 3 new › Review3 cards3 new · about 1 minute | Od | 2 | 14 |  |  |  |
| cards › Italian verbs 23 cards · 3 new › to eatmangiare | Od | 3 | 21 |  |  |  |
| cards › Italian verbs 53 cards · 3 new | Od | 3 | 22 |  |  |  |
| cards › Italian verbs 53 cards · 3 new › Add a card | d | 2 | 9 |  |  |  |
| cards › Italian verbs 53 cards · 3 new › More | d | 1 | 12 |  |  |  |
| cards › Italian verbs 53 cards · 3 new › to eatmangiare | d | 2 | 11 |  |  |  |
| cards › Italian verbs 83 cards · 3 new | Od | 3 | 22 |  |  |  |
| cards › Italian verbs that goes on for much longer than an | Lb | 3 | 22 |  |  |  |
| cards › Italian verbs that goes on for much longer than an › Add a card | Lb | 3 | 18 |  |  |  |
| cards › Italian verbs that goes on for much longer than an › More | Lb | 2 | 24 |  |  |  |
| cards › Italian verbs that goes on for much longer than an › Review3 cards3 new · about 1 minute | Lb | 3 | 19 |  |  |  |
| cards › Italian verbs that goes on for much longer than an › to eat that goes on for much longer than anybody  | Lb | 3 | 21 |  |  |  |
| cards › Italian verbs3 cards · 3 new | ACDEIJMNWXc | 15 | 129 |  |  |  |
| cards › Italian verbs3 cards · 3 new › Add a card | ACDEIMNWXc | 14 | 96 |  |  |  |
| cards › Italian verbs3 cards · 3 new › More | ACDEIMNWXc | 10 | 122 |  |  |  |
| cards › Italian verbs3 cards · 3 new › Next page | c | 1 | 10 |  |  |  |
| cards › Italian verbs3 cards · 3 new › Review3 cards3 new · about 1 minute | ACDEIMNWXc | 10 | 74 |  |  |  |
| cards › Italian verbs3 cards · 3 new › to eatmangiare | ACDEIMNWXc | 14 | 110 |  |  |  |
| cards › Italian verbs3 cards · 3 new › to readleggere | A | 1 | 10 |  |  |  |
| cards › Less | ACDEIJLMNWXbc | 22 | 330 |  |  |  |
| cards › Less › An empty deck0 cards | AN | 3 | 39 |  |  |  |
| cards › Less › Capitals of Europe6 cards · 6 new | A | 2 | 21 |  |  |  |
| cards › Less › Italian verbs3 cards · 3 new | A | 1 | 11 |  |  |  |
| cards › Less › More | AN | 3 | 48 |  |  |  |
| cards › Less › New deck | ACDEILNWXbc | 11 | 68 |  |  |  |
| cards › Less › Next page | c | 1 | 12 |  |  |  |
| cards › Less › Previous page | c | 3 | 33 |  |  |  |
| cards › Less › Review9 cards9 new · about 2 minutes | A | 1 | 9 |  |  |  |
| cards › More | ACDEIJLMNWXbc | 22 | 330 |  |  |  |
| cards › More › Capitals of Europe6 cards · 6 new | A | 2 | 21 |  |  |  |
| cards › More › Italian verbs3 cards · 3 new | A | 1 | 11 |  |  |  |
| cards › More › New deck | ACDEINWXbc | 10 | 62 |  |  |  |
| cards › More › Next page | c | 1 | 12 |  |  |  |
| cards › More › Previous page | c | 3 | 33 |  |  |  |
| cards › More › Review9 cards9 new · about 2 minutes | A | 1 | 9 |  |  |  |
| cards › New deck | ACDEFIJLMNOWXabcd | 17 | 100 |  |  |  |
| cards › New deck › Make one card by card | ACDEFIJLMNOWXabcd | 17 | 815 |  |  |  |
| cards › New deck › Paste a list of cards | ACDEFIJLMNOWXabcd | 25 | 165 |  |  |  |
| cards › Next page | Mc | 3 | 43 |  |  |  |
| cards › Next page › New deck | c | 1 | 2 |  |  |  |
| cards › Review10 cards10 new · about 2 minutes | Od | 2 | 14 |  |  |  |
| cards › Review10 cards10 new · about 2 minutes › Show the answer | Od | 2 | 18 |  |  |  |
| cards › Review9 cards9 new · about 2 minutes | ACDEIJLMNWXbc | 14 | 101 |  |  |  |
| cards › Review9 cards9 new · about 2 minutes › Show the answer | ACDEIJLMNWXbc | 15 | 136 |  |  |  |

## claude

Last swept 2026-12-30 14:11 (UTC).

| Screen | Looks | Pictures | Controls measured | Fault | Mended | On the Kindle |
|---|---|---|---|---|---|---|
| claude | ACDEGIJMNWX\`c | 35 | 372 |  |  | 25 Dec: 100 %, 140 % serif, 140 % Mono |
| claude › 123456 | ACNWX\c | 16 | 751 |  |  |  |
| claude › 192.168.1.20:8018 | EGIJM`c | 18 | 905 |  |  |  |
| claude › 192.168.1.20:8018 › 123456 | ` | 2 | 92 |  |  |  |
| claude › 192.168.1.20:8018 › 3It prints an address and a 6‑digit code. Enter bo | c | 2 | 18 |  |  |  |
| claude › 1On your computer, download kosbridge from github. | AX | 5 | 62 |  |  |  |
| claude › 1On your computer, download kosbridge from github. › 123456 | A | 2 | 99 |  |  |  |
| claude › 1On your computer, download kosbridge from github. › Connect | A | 1 | 18 |  |  |  |
| claude › 2It shows a 6‑digit code: type it here. Both on th | CN | 4 | 58 |  |  |  |
| claude › 2It shows a 6‑digit code: type it here. Both on th › A computer127.0.0.1:8018, no code yet | N | 2 | 20 |  |  |  |
| claude › 2It shows a 6‑digit code: type it here. Both on th › All about your computer | N | 4 | 30 |  |  |  |
| claude › 2It shows a 6‑digit code: type it here. Both on th › Connect | N | 2 | 17 |  |  |  |
| claude › 2It shows a 6‑digit code: type it here. Both on th › Type the address | N | 2 | 19 |  |  |  |
| claude › A computer127.0.0.1:8018, no code yet | \ | 3 | 27 |  |  |  |
| claude › All about your computer | ACNX\ | 18 | 162 |  |  |  |
| claude › All about your computer › 123456 | ANX | 11 | 496 |  |  |  |
| claude › All about your computer › Connect | ANX | 5 | 42 |  |  |  |
| claude › All about your computer › Type the address | ANX | 8 | 73 |  |  |  |
| claude › Connect | ACDEGIJMNWX\`c | 16 | 181 |  |  |  |
| claude › Connect › 123456 | ANXc | 8 | 373 |  |  |  |
| claude › Connect › 192.168.1.20:8018 | DEGIJM`c | 19 | 954 |  |  |  |
| claude › Connect › Next page | Mc | 2 | 28 |  |  |  |
| claude › Connect › Type the address | ANX | 3 | 31 |  |  |  |
| claude › Next page | Mc | 4 | 45 |  |  |  |
| claude › Next page › 192.168.1.20:8018 | M | 2 | 105 |  |  |  |
| claude › Type the address | ACNWX\ | 12 | 135 |  |  |  |
| claude › Type the address › 123456 | NX | 4 | 184 |  |  |  |
| claude › Type the address › 192.168.1.20:8018 | ANX | 10 | 471 |  |  |  |
| claude › Type the address › Connect | ANX | 5 | 52 |  |  |  |

## clock

Last swept 2026-12-30 06:04 (UTC). 27 more taps were left out (the limit of taps for one app).

| Screen | Looks | Pictures | Controls measured | Fault | Mended | On the Kindle |
|---|---|---|---|---|---|---|
| clock | ACDEFGIJLMNOWXabcd | 25 | 347 |  |  | 25 Dec: 100 %, 140 % serif, 140 % Mono |
| clock › Alarm | ACDEFGIJLMNOWXabcd | 34 | 550 |  |  |  |
| clock › Alarm › 07:00Work that goes on for much longer than anybod | Lb | 5 | 103 |  |  |  |
| clock › Alarm › 07:00Work · Weekdays · Sunrise 20 min | CDEGIJMWXcd | 27 | 603 |  |  |  |
| clock › Alarm › 09:30Once · No sunrise | ACDEGIJLMNbcd | 31 | 717 |  |  |  |
| clock › Alarm › 12:00Work · Weekdays · Sunrise 20 min | AN | 5 | 107 | measured off, but right: a 1 is narrower than its cell and leaves white before itself; the five signs themselves are centred (as with 00:01) |  |  |
| clock › Alarm › Alarm | A | 1 | 18 |  |  |  |
| clock › Alarm › Clock | A | 1 | 18 |  |  |  |
| clock › Alarm › New alarm | ACDEFGIJLMNOWXabcd | 43 | 915 |  |  |  |
| clock › Alarm › Next page | c | 1 | 13 |  |  |  |
| clock › Alarm › Stopwatch | A | 1 | 18 |  |  |  |
| clock › Alarm › World | A | 1 | 16 |  |  |  |
| clock › Next page | c | 1 | 12 |  |  |  |
| clock › Show secondsUpdates the screen every second | AN | 2 | 27 |  |  |  |
| clock › Stopwatch | ACDEFGIJLMNOWXabcd | 24 | 340 |  |  |  |
| clock › Stopwatch › Next page | c | 1 | 13 |  |  |  |
| clock › Stopwatch › Start | ACDEFGINOabcd | 17 | 287 |  |  |  |
| clock › Timer | ACDEFGIJLMNOWXabcd | 25 | 546 |  |  |  |
| clock › Timer › 1 h | ADEGNOabcd | 14 | 256 |  |  |  |
| clock › Timer › 1 min | ACDEGILMNOabcd | 18 | 352 |  |  |  |
| clock › Timer › 3 min | ACDEGILMNOabcd | 18 | 352 |  |  |  |
| clock › Timer › 5 min | ACDEGINOabcd | 16 | 304 |  |  |  |
| clock › Timer › Less | ADEGN | 6 | 146 |  |  |  |
| clock › Timer › More | ADEGN | 6 | 146 |  |  |  |
| clock › Timer › Next page | c | 1 | 19 |  |  |  |
| clock › Timer › Start timer | ADEGN | 5 | 116 |  |  |  |
| clock › World | ACDEFGIJLMNOWXabcd | 33 | 367 |  |  |  |
| clock › World › Add city | ACDEFGIJLMNabcd | 15 | 90 |  |  |  |
| clock › World › Alarm | AN | 3 | 46 |  |  |  |
| clock › World › Clock | AN | 3 | 39 |  |  |  |
| clock › World › New York that goes on for much longer than anybody | Lb | 2 | 12 |  |  |  |
| clock › World › Next page | c | 1 | 9 |  |  |  |
| clock › World › Stopwatch | AN | 2 | 30 |  |  |  |
| clock › World › Timer | AN | 3 | 65 |  |  |  |
| clock › World › Tokyo that goes on for much longer than anybody wo | Lb | 2 | 6 |  |  |  |
| clock › World › World | AN | 2 | 28 |  |  |  |

## computer

Last swept 2026-12-31 01:05 (UTC).

| Screen | Looks | Pictures | Controls measured | Fault | Mended | On the Kindle |
|---|---|---|---|---|---|---|
| computer | ABCDEIJKMNRXY\a | 38 | 574 |  |  |  |
| computer › 123456 | ACJKNRXY\a | 25 | 1267 |  |  |  |
| computer › 2It shows a 6‑digit code: type it here. Both on th | \ | 3 | 30 |  |  |  |
| computer › Connect | ABCDEIJKMNRXY\a | 26 | 396 |  |  |  |
| computer › Connect › 123456 | BDEIM | 11 | 548 | OPEN: OFF key "Key ?" 136x105: content 20x31, gaps L56 R56 T33 B37 <- top 33 vs bottom 37 |  |  |
| computer › Connect › 2It shows a 6‑digit code: type it here. Both on th | I | 2 | 32 |  |  |  |
| computer › Connect › Connect | BDEIM | 7 | 111 |  |  |  |
| computer › Connect › Next page | M | 1 | 21 |  |  |  |
| computer › Connect › Type the address | BDEIM | 10 | 139 |  |  |  |
| computer › New chat | ABCDDEIJKMNRXY\a | 17 | 254 |  |  |  |
| computer › New chat › Ask your computer… | BDEIM | 11 | 577 |  |  |  |
| computer › New chat › Chat options | BDEIM | 5 | 50 |  |  |  |
| computer › New chat › Connect | D | 2 | 33 |  |  |  |
| computer › New chat › Send | BDDEIM | 6 | 79 |  |  |  |
| computer › Next page | MY | 2 | 42 |  |  |  |
| computer › Pip: A question | AJKNX | 5 | 82 |  |  |  |
| computer › Settings | ABCDEIJKMNRXY\a | 47 | 682 |  |  |  |
| computer › Settings › Delete all chats | BDEIM | 8 | 126 |  |  |  |
| computer › Settings › Look again | BDEIM | 9 | 138 |  |  |  |
| computer › Settings › Next page | M | 1 | 21 |  |  |  |
| computer › Settings › PersonaDefault | BDEIM | 6 | 108 |  |  |  |
| computer › This Kindle, by itselfShort answers, and the web w | ACJNRXY\a | 22 | 246 |  |  |  |
| computer › Type the address | ACJKNRXY\a | 23 | 339 |  |  |  |

## cook

Last swept 2026-12-30 06:04 (UTC). 13 more taps were left out (the limit of taps for one app).

| Screen | Looks | Pictures | Controls measured | Fault | Mended | On the Kindle |
|---|---|---|---|---|---|---|
| cook | ACDEGIJMNWXc | 12 | 129 |  |  | 25 Dec: 100 %, 140 % serif, 140 % Mono |
| cook › Add a recipe | ACDEGIJMNWXc | 12 | 79 |  |  |  |
| cook › Add a recipe › From a link | ACDEGIJMNWX | 11 | 527 |  |  |  |
| cook › Add a recipe › Type or paste it | ACDEGIJMNWX | 25 | 212 |  |  |  |
| cook › Lemon PancakesServes 2 · 20 min · 3 steps | ACDEGIJMNWXc | 29 | 497 |  |  |  |
| cook › Lemon PancakesServes 2 · 20 min · 3 steps › 1 egg | A | 2 | 47 |  |  |  |
| cook › Lemon PancakesServes 2 · 20 min · 3 steps › 100 g flour | AN | 5 | 86 |  |  |  |
| cook › Lemon PancakesServes 2 · 20 min · 3 steps › Beam to another Kindle | ACDEGIMNWX | 24 | 1182 |  |  |  |
| cook › Lemon PancakesServes 2 · 20 min · 3 steps › Edit | ACDEGIMNWX | 23 | 217 |  |  |  |
| cook › Lemon PancakesServes 2 · 20 min · 3 steps › Less | ACDEGIMNWX | 23 | 409 |  |  |  |
| cook › Lemon PancakesServes 2 · 20 min · 3 steps › More | ACDEGIMNWX | 23 | 409 |  |  |  |
| cook › Lemon PancakesServes 2 · 20 min · 3 steps › Start cooking | ACDEGIMNWX | 10 | 132 | measured off, but right: a title with k or brackets: centred by its capitals |  |  |
| cook › Lemon PancakesServes 2 · 20 min · 3 steps › To the shopping list | ACDEGINWX | 17 | 289 |  |  |  |
| cook › Tomato & Basil SoupServes 4 · 35 min · 3 steps · e | ACDEGIJMNWXc | 33 | 515 |  |  |  |
| cook › Tomato & Basil SoupServes 4 · 35 min · 3 steps · e › 1 onion | A | 2 | 47 |  |  |  |
| cook › Tomato & Basil SoupServes 4 · 35 min · 3 steps · e › 800 g tomatoes | AN | 6 | 89 |  |  |  |
| cook › Tomato & Basil SoupServes 4 · 35 min · 3 steps · e › Beam to another Kindle | ACDEGIJMNWX | 26 | 1281 |  |  |  |
| cook › Tomato & Basil SoupServes 4 · 35 min · 3 steps · e › Edit | ACDEGIJMNWX | 25 | 237 |  |  |  |
| cook › Tomato & Basil SoupServes 4 · 35 min · 3 steps · e › Less | ACDEGIJMNWX | 28 | 451 |  |  |  |
| cook › Tomato & Basil SoupServes 4 · 35 min · 3 steps · e › More | ACDEGIJMNWX | 28 | 451 |  |  |  |
| cook › Tomato & Basil SoupServes 4 · 35 min · 3 steps · e › Next page | M | 1 | 19 |  |  |  |
| cook › Tomato & Basil SoupServes 4 · 35 min · 3 steps · e › Start cooking | ACDEGIJMNWX | 12 | 189 | measured off, but right: a title with k or brackets: centred by its capitals |  |  |
| cook › Tomato & Basil SoupServes 4 · 35 min · 3 steps · e › To the shopping list | ACDEGIJMWX | 12 | 170 |  |  |  |

## dict

Last swept 2026-12-30 06:04 (UTC).

| Screen | Looks | Pictures | Controls measured | Fault | Mended | On the Kindle |
|---|---|---|---|---|---|---|
| dict | ACDEFGIJLMNOWX`abcd | 36 | 414 |  |  | 25 Dec: 100 %, 140 % serif, 140 % Mono |
| dict › Look up a word | ACDEFGIJLMNOWX`abcd | 54 | 2742 |  |  |  |
| dict › Look up a word › More | AN | 2 | 14 |  |  |  |
| dict › Look up a word › lantern 1light in a transparent protective case | d | 2 | 22 |  |  |  |
| dict › Look up a word › lantern 2light in a transparent protective case | d | 2 | 22 |  |  |  |
| dict › Look up a word › lantern that goes on for much longer than anybody | L | 1 | 15 |  |  |  |
| dict › Look up a word › lanternlight in a transparent protective case | ANW | 13 | 91 |  |  |  |
| dict › Look up a word › lightelectromagnetic radiation that can produce a | AN | 3 | 24 |  |  |  |
| dict › More | ACDEFGIJLMNOWX`abcd | 19 | 110 |  |  |  |
| dict › More › Clear recent words | ACDEGIJLMNOWX`bcd | 27 | 303 |  |  |  |
| dict › More › Dictionaries | ACDEGIJLMNOWX`bcd | 24 | 271 |  |  |  |
| dict › Next page | c | 1 | 11 |  |  |  |
| dict › Next page › More | c | 1 | 2 |  |  |  |
| dict › Without Wi‑FiGet a dictionaryPick your languages. | Fa | 3 | 34 |  |  |  |
| dict › Without Wi‑FiGet a dictionaryPick your languages. › Choose a language | Fa | 3 | 34 |  |  |  |
| dict › lantern 1light in a transparent protective case | Od | 3 | 37 |  |  |  |
| dict › lantern 1light in a transparent protective case › Look up in Wikipedia | Od | 8 | 100 |  |  |  |
| dict › lantern 1light in a transparent protective case › Remove from Saved | Od | 12 | 148 |  |  |  |
| dict › lantern 2light in a transparent protective case | Od | 3 | 37 |  |  |  |
| dict › lantern 2light in a transparent protective case › Look up in Wikipedia | Od | 8 | 100 |  |  |  |
| dict › lantern 2light in a transparent protective case › Remove from Saved | Od | 12 | 148 |  |  |  |
| dict › lantern 3light in a transparent protective case | Od | 3 | 37 |  |  |  |
| dict › lantern 3light in a transparent protective case › Look up in Wikipedia | Od | 8 | 100 |  |  |  |
| dict › lantern 3light in a transparent protective case › Remove from Saved | Od | 12 | 148 |  |  |  |
| dict › lantern that goes on for much longer than anybody | Lb | 3 | 33 |  |  |  |
| dict › lantern that goes on for much longer than anybody › Look up in Wikipedia | Lb | 2 | 20 |  |  |  |
| dict › lantern that goes on for much longer than anybody › Remove from Saved | Lb | 3 | 28 |  |  |  |
| dict › lanternlight in a transparent protective case | ACDEGIJMNWX`c | 45 | 390 |  |  |  |
| dict › lanternlight in a transparent protective case › Look up in Wikipedia | ACDEIJMNWX`c | 44 | 726 |  |  |  |
| dict › lanternlight in a transparent protective case › Next page | Mc | 7 | 66 |  |  |  |
| dict › light that goes on for much longer than anybody wo | Lb | 3 | 28 |  |  |  |
| dict › light that goes on for much longer than anybody wo › Look up in Wikipedia | Lb | 8 | 100 |  |  |  |
| dict › lightelectromagnetic radiation that can produce a | ACDEGIJMNWX`c | 18 | 158 |  |  |  |
| dict › lightelectromagnetic radiation that can produce a › Look up in Wikipedia | ACDEGIJMNWXc | 41 | 676 |  |  |  |
| dict › lightelectromagnetic radiation that can produce a › Next page | c | 1 | 11 |  |  |  |
| dict › lightelectromagnetic radiation that can produce a › Save this word | A | 1 | 11 |  |  |  |
| dict › lightelectromagnetic radiation that can produce a › See it in Wiktionary too | ACDEGIJMNWX`c | 63 | 418 |  |  |  |

## files

Last swept 2026-12-30 06:04 (UTC). 10 more taps were left out (the limit of taps for one app). Folder names cut by the ⋯ at 140%.

| Screen | Looks | Pictures | Controls measured | Fault | Mended | On the Kindle |
|---|---|---|---|---|---|---|
| files | ABCDEFIJLMNOWX`abcd | 19 | 195 | Folder names cut by the ⋯ at 140%. | They end with … before it; the whole name is on its page. | 25 Dec: 100 %, 140 % serif, 140 % Mono |
| files › More | ABCDEFIJLMNOWX`abcd | 19 | 180 |  |  |  |
| files › More › Refresh | N | 1 | 10 |  |  |  |
| files › More › Screenshots | ABCDEFIJLMNOWX`abcd | 19 | 213 |  |  |  |
| files › More › Show hidden files | ACIMN | 5 | 64 |  |  |  |
| files › New | ABCDEFIJLMNOWX`abcd | 19 | 123 |  |  |  |
| files › New › New folder | ABCDEFIJLMNOWX`abcd | 19 | 912 |  |  |  |
| files › New › New text file | ABCDEFIJLMNOWX`abcd | 19 | 912 |  |  |  |
| files › Options | ABCDEFIJLMNOWX`abcd | 19 | 123 |  |  |  |
| files › Options › Info | ABCDEFILMNOX`abcd | 17 | 8 |  |  |  |
| files › Options › Open folder | AIN | 5 | 84 |  |  |  |
| files › Your filesWhat you send here or make here | AN | 2 | 26 |  |  |  |
| files › Your filesWhat you send here or make here › More | AN | 2 | 26 |  |  |  |
| files › Your filesWhat you send here or make here › New | AN | 2 | 14 |  |  |  |
| files › Your filesWhat you send here or make here › Options | N | 1 | 13 |  |  |  |
| files › Your filesWhat you send here or make here › READ ME.txtText (TXT) · 271 B · Today 05:11 | N | 1 | 4 |  |  |  |
| files › documentsFolder · Today 04:32 | W | 3 | 36 |  |  |  |
| files › documentsFolder · Today 04:32 › More | W | 1 | 13 |  |  |  |
| files › documentsFolder · Today 04:32 › New | W | 1 | 7 |  |  |  |
| files › documentsFolder · Today 04:34 | A | 1 | 24 |  |  |  |
| files › documentsFolder · Today 04:34 › A Winter Story - Ada Finch.txtText (TXT) · 8.4 KB | A | 6 | 48 |  |  |  |
| files › documentsFolder · Today 04:34 › More | A | 1 | 13 |  |  |  |
| files › documentsFolder · Today 04:34 › New | A | 1 | 7 |  |  |  |
| files › documentsFolder · Today 04:34 › NotesFolder · Today 04:34 | A | 1 | 14 |  |  |  |
| files › documentsFolder · Today 04:34 › Options | A | 1 | 13 |  |  |  |
| files › documentsFolder · Today 04:34 › The Left Hand of Darkness - Ursula K. Le Guin.epub | A | 1 | 0 |  |  |  |
| files › documentsFolder · Today 04:34 › Tides of the harbour.pdfBook (PDF) · 8 B · Today 0 | A | 1 | 4 |  |  |  |
| files › documentsFolder · Today 04:34 › Walden - Henry David Thoreau.mobiBook (MOBI) · 8 B | A | 1 | 4 |  |  |  |
| files › documentsFolder · Today 04:34 › photo.pngImage · 70 B · Today 04:33 | A | 1 | 10 |  |  |  |
| files › documentsFolder · Today 04:34 › readme.logText (LOG) · 27 B · Today 04:33 | A | 1 | 8 |  |  |  |
| files › documentsFolder · Today 05:09 | N | 3 | 36 |  |  |  |
| files › documentsFolder · Today 05:09 › A Winter Story - Ada Finch.txtText (TXT) · 8.4 KB | N | 6 | 24 |  |  |  |
| files › documentsFolder · Today 05:09 › More | N | 1 | 13 |  |  |  |
| files › documentsFolder · Today 05:09 › New | N | 1 | 7 |  |  |  |
| files › documentsFolder · Today 05:09 › NotesFolder · Today 05:09 | N | 1 | 10 |  |  |  |
| files › documentsFolder · Today 05:09 › Options | N | 1 | 13 |  |  |  |
| files › documentsFolder · Today 05:09 › The Left Hand of Darkness - Ursula K. Le Guin.epub | N | 1 | 0 |  |  |  |
| files › documentsFolder · Today 05:09 › Tides of the harbour.pdfBook (PDF) · 8 B · Today 0 | N | 1 | 4 |  |  |  |
| files › documentsFolder · Today 05:09 › Walden - Henry David Thoreau.mobiBook (MOBI) · 8 B | N | 1 | 4 |  |  |  |
| files › documentsFolder · Today 05:09 › photo.pngImage · 70 B · Today 05:09 | N | 1 | 6 |  |  |  |
| files › documentsFolder · Today 05:09 › readme.logText (LOG) · 27 B · Today 05:09 | N | 1 | 4 |  |  |  |
| files › documentsFolder · Today 08:29 | CD | 2 | 48 |  |  |  |
| files › documentsFolder · Today 08:29 › More | D | 1 | 13 |  |  |  |
| files › documentsFolder · Today 08:29 › New | CD | 2 | 13 |  |  |  |
| files › documentsFolder · Today 08:29 › NotesFolder · Today 08:29 | CD | 2 | 28 |  |  |  |
| files › documentsFolder · Today 08:29 › Options | C | 1 | 12 |  |  |  |
| files › documentsFolder · Today 08:29 › The Left Hand of Darkness - Ursula K. Le Guin.epub | CD | 2 | 0 |  |  |  |
| files › documentsFolder · Today 08:29 › Tides of the harbour.pdfBook (PDF) · 8 B · Today 0 | C | 1 | 4 |  |  |  |
| files › documentsFolder · Today 08:29 › photo.pngImage · 70 B · Today 08:29 | CD | 2 | 20 |  |  |  |
| files › documentsFolder · Today 08:29 › readme.logText (LOG) · 27 B · Today 08:29 | D | 1 | 8 |  |  |  |
| files › documentsFolder · Today 08:32 | BM | 3 | 52 |  |  |  |
| files › documentsFolder · Today 08:32 › A Winter Story - Ada Finch.txtText (TXT) · 8.4 KB | M | 6 | 60 |  |  |  |
| files › documentsFolder · Today 08:32 › More | BM | 2 | 26 |  |  |  |
| files › documentsFolder · Today 08:32 › New | BM | 2 | 14 |  |  |  |
| files › documentsFolder · Today 08:32 › NotesFolder · Today 08:32 | BM | 2 | 24 |  |  |  |
| files › documentsFolder · Today 08:32 › Options | BM | 2 | 26 |  |  |  |
| files › documentsFolder · Today 08:32 › The Left Hand of Darkness - Ursula K. Le Guin.epub | M | 1 | 0 |  |  |  |
| files › documentsFolder · Today 08:32 › Tides of the harbour.pdfBook (PDF) · 8 B · Today 0 | BM | 2 | 8 |  |  |  |
| files › documentsFolder · Today 08:32 › Walden - Henry David Thoreau.mobiBook (MOBI) · 8 B | BM | 2 | 5 |  |  |  |
| files › documentsFolder · Today 08:32 › photo.pngImage · 70 B · Today 08:32 | BM | 2 | 16 |  |  |  |
| files › documentsFolder · Today 08:32 › readme.logText (LOG) · 27 B · Today 08:32 | BM | 2 | 12 |  |  |  |
| files › documentsFolder · Today 08:33 | E | 1 | 24 |  |  |  |
| files › documentsFolder · Today 08:33 › A Winter Story - Ada Finch.txtText (TXT) · 8.4 KB | E | 6 | 48 |  |  |  |
| files › documentsFolder · Today 08:33 › More | E | 1 | 13 |  |  |  |
| files › documentsFolder · Today 08:33 › New | E | 1 | 7 |  |  |  |
| files › documentsFolder · Today 08:33 › Tides of the harbour.pdfBook (PDF) · 8 B · Today 0 | E | 1 | 4 |  |  |  |
| files › documentsFolder · Today 08:33 › photo.pngImage · 70 B · Today 08:32 | E | 1 | 10 |  |  |  |
| files › documentsFolder · Today 14:01 | b | 3 | 36 |  |  |  |
| files › documentsFolder · Today 14:01 › A Winter Story and Other Stories of the Sea, the H | b | 6 | 24 |  |  |  |
| files › documentsFolder · Today 14:01 › More | b | 1 | 12 |  |  |  |
| files › documentsFolder · Today 14:01 › New | b | 1 | 6 |  |  |  |
| files › documentsFolder · Today 14:01 › NotesFolder · Today 14:01 | b | 1 | 10 |  |  |  |
| files › documentsFolder · Today 14:01 › Options | b | 1 | 12 |  |  |  |
| files › documentsFolder · Today 14:01 › The Left Hand of Darkness and Other Stories of the | b | 1 | 0 |  |  |  |
| files › documentsFolder · Today 14:01 › Tides of the harbour and Other Stories of the Sea, | b | 2 | 20 |  |  |  |
| files › documentsFolder · Today 14:01 › Walden and Other Stories of the Sea, the Harbour a | b | 2 | 19 |  |  |  |
| files › documentsFolder · Today 14:01 › photo.pngImage · 70 B · Today 14:01 | b | 1 | 6 |  |  |  |
| files › documentsFolder · Today 14:01 › readme.logText (LOG) · 27 B · Today 14:01 | b | 1 | 4 |  |  |  |
| files › documentsFolder · Today 14:12 | a | 1 | 8 |  |  |  |
| files › documentsFolder · Today 14:12 › More | a | 1 | 12 |  |  |  |
| files › documentsFolder · Today 14:12 › My Clippings.txtText (TXT) · 0 B · Today 14:12 | a | 1 | 4 |  |  |  |
| files › documentsFolder · Today 14:12 › New | a | 1 | 6 |  |  |  |
| files › documentsFolder · Today 14:12 › Options | a | 1 | 15 |  |  |  |
| files › documentsFolder · Today 14:24 | d | 6 | 72 |  |  |  |
| files › documentsFolder · Today 14:24 › A Winter Story - Ada Finch.txtText (TXT) · 8.4 KB | d | 6 | 24 |  |  |  |
| files › documentsFolder · Today 14:24 › Book number 11 - Some Author.txtText (TXT) · 8.4 K | d | 6 | 24 |  |  |  |
| files › documentsFolder · Today 14:24 › Book number 12 - Some Author.epubBook (EPUB) · 10 | d | 1 | 0 |  |  |  |
| files › documentsFolder · Today 14:24 › Book number 15 - Some Author.txtText (TXT) · 8.4 K | d | 6 | 24 |  |  |  |
| files › documentsFolder · Today 14:24 › Book number 16 - Some Author.epubBook (EPUB) · 10 | d | 1 | 0 |  |  |  |
| files › documentsFolder · Today 14:24 › Book number 19 - Some Author.txtText (TXT) · 8.4 K | d | 6 | 24 |  |  |  |
| files › documentsFolder · Today 14:24 › New | d | 1 | 6 |  |  |  |
| files › documentsFolder · Today 14:24 › NotesFolder · Today 14:24 | d | 1 | 10 |  |  |  |
| files › documentsFolder · Today 14:48 | c | 3 | 41 |  |  |  |
| files › documentsFolder · Today 14:48 › A Winter Story - Ada Finch.txtText (TXT) · 8.4 KB | c | 6 | 36 |  |  |  |
| files › documentsFolder · Today 14:48 › More | c | 1 | 8 |  |  |  |
| files › documentsFolder · Today 14:48 › New | c | 1 | 2 |  |  |  |
| files › documentsFolder · Today 14:48 › Next page | c | 2 | 28 |  |  |  |
| files › documentsFolder · Today 14:48 › NotesFolder · Today 14:48 | c | 1 | 10 |  |  |  |
| files › documentsFolder · Today 14:48 › Options | c | 1 | 8 |  |  |  |
| files › documentsFolder · Today 14:48 › The Left Hand of Darkness - Ursula K. Le Guin.epub | c | 1 | 0 |  |  |  |
| files › documentsFolder · Today 14:48 › Tides of the harbour.pdfBook (PDF) · 8 B · Today 1 | c | 2 | 25 |  |  |  |
| files › documentsFolder · Today 14:48 › Walden - Henry David Thoreau.mobiBook (MOBI) · 8 B | c | 1 | 12 |  |  |  |
| files › documentsFolder · Today 14:48 › photo.pngImage · 70 B · Today 14:48 | c | 1 | 6 |  |  |  |
| files › documentsFolder · Today 14:48 › readme.logText (LOG) · 27 B · Today 14:48 | c | 1 | 4 |  |  |  |
| files › documentsFolder · Today 15:06 | ` | 3 | 36 |  |  |  |
| files › documentsFolder · Today 15:06 › A Winter Story - Ada Finch.txtText (TXT) · 8.4 KB | ` | 6 | 24 |  |  |  |
| files › documentsFolder · Today 15:06 › More | ` | 1 | 12 |  |  |  |
| files › documentsFolder · Today 15:06 › New | ` | 1 | 6 |  |  |  |
| files › documentsFolder · Today 15:06 › NotesFolder · Today 15:06 | ` | 1 | 10 |  |  |  |
| files › documentsFolder · Today 15:06 › Options | ` | 1 | 12 |  |  |  |
| files › documentsFolder · Today 15:06 › The Left Hand of Darkness - Ursula K. Le Guin.epub | ` | 1 | 0 |  |  |  |
| files › documentsFolder · Today 15:06 › Tides of the harbour.pdfBook (PDF) · 8 B · Today 1 | ` | 2 | 21 |  |  |  |
| files › documentsFolder · Today 15:06 › Walden - Henry David Thoreau.mobiBook (MOBI) · 8 B | ` | 2 | 21 |  |  |  |
| files › documentsFolder · Today 15:06 › photo.pngImage · 70 B · Today 15:06 | ` | 1 | 6 |  |  |  |
| files › documentsFolder · Today 15:06 › readme.logText (LOG) · 27 B · Today 15:06 | ` | 1 | 4 |  |  |  |
| files › documentsFolder · Today 15:17 | L | 1 | 24 |  |  |  |
| files › documentsFolder · Today 15:17 › A Winter Story and Other Stories of the Sea, the H | L | 6 | 48 |  |  |  |
| files › documentsFolder · Today 15:17 › More | L | 1 | 12 |  |  |  |
| files › documentsFolder · Today 15:17 › New | L | 1 | 6 |  |  |  |
| files › documentsFolder · Today 15:17 › NotesFolder · Today 15:17 | L | 1 | 14 |  |  |  |
| files › documentsFolder · Today 15:17 › Options | L | 1 | 12 |  |  |  |
| files › documentsFolder · Today 15:17 › The Left Hand of Darkness and Other Stories of the | L | 1 | 0 |  |  |  |
| files › documentsFolder · Today 15:17 › Tides of the harbour and Other Stories of the Sea, | L | 1 | 20 |  |  |  |
| files › documentsFolder · Today 15:17 › Walden and Other Stories of the Sea, the Harbour a | L | 1 | 20 |  |  |  |
| files › documentsFolder · Today 15:17 › photo.pngImage · 70 B · Today 15:17 | L | 1 | 10 |  |  |  |
| files › documentsFolder · Today 15:17 › readme.logText (LOG) · 27 B · Today 15:17 | L | 1 | 8 |  |  |  |
| files › documentsFolder · Today 15:25 | F | 1 | 12 |  |  |  |
| files › documentsFolder · Today 15:25 › More | F | 1 | 12 |  |  |  |
| files › documentsFolder · Today 15:25 › My Clippings.txtText (TXT) · 0 B · Today 15:25 | F | 1 | 8 |  |  |  |
| files › documentsFolder · Today 15:25 › New | F | 1 | 6 |  |  |  |
| files › documentsFolder · Today 15:25 › Options | F | 1 | 18 |  |  |  |
| files › documentsFolder · Today 15:38 | O | 6 | 147 |  |  |  |
| files › documentsFolder · Today 15:38 › A Winter Story - Ada Finch.txtText (TXT) · 8.4 KB | O | 6 | 48 |  |  |  |
| files › documentsFolder · Today 15:38 › Book number 11 - Some Author.txtText (TXT) · 8.4 K | O | 6 | 48 |  |  |  |
| files › documentsFolder · Today 15:38 › Book number 12 - Some Author.epubBook (EPUB) · 10 | O | 1 | 0 |  |  |  |
| files › documentsFolder · Today 15:38 › Book number 15 - Some Author.txtText (TXT) · 8.4 K | O | 6 | 48 |  |  |  |
| files › documentsFolder · Today 15:38 › Book number 19 - Some Author.txtText (TXT) · 8.4 K | O | 6 | 48 |  |  |  |
| files › documentsFolder · Today 15:38 › Book number 20 - Some Author.epubBook (EPUB) · 10 | O | 1 | 0 |  |  |  |
| files › documentsFolder · Today 15:38 › New | O | 1 | 6 |  |  |  |
| files › documentsFolder · Today 15:38 › NotesFolder · Today 15:38 | O | 1 | 14 |  |  |  |
| files › documentsFolder · Today 16:01 | J | 1 | 23 |  |  |  |
| files › documentsFolder · Today 16:01 › New | J | 1 | 6 |  |  |  |
| files › documentsFolder · Today 16:01 › NotesFolder · Today 16:01 | J | 1 | 13 |  |  |  |
| files › documentsFolder · Today 16:01 › Options | J | 1 | 12 |  |  |  |
| files › documentsFolder · Today 16:01 › The Left Hand of Darkness - Ursula K. Le Guin.epub | J | 1 | 0 |  |  |  |
| files › documentsFolder · Today 16:01 › Tides of the harbour.pdfBook (PDF) · 8 B · Today 1 | J | 1 | 21 |  |  |  |
| files › documentsFolder · Today 16:01 › photo.pngImage · 70 B · Today 16:00 | J | 1 | 9 |  |  |  |
| files › documentsFolder · Today 23:23 | X | 3 | 36 |  |  |  |
| files › documentsFolder · Today 23:23 › A Winter Story - Ada Finch.txtText (TXT) · 8.4 KB | X | 6 | 24 |  |  |  |
| files › documentsFolder · Today 23:23 › More | X | 1 | 13 |  |  |  |
| files › documentsFolder · Today 23:23 › New | X | 1 | 7 |  |  |  |
| files › documentsFolder · Today 23:23 › NotesFolder · Today 23:23 | X | 1 | 10 |  |  |  |
| files › documentsFolder · Today 23:23 › Options | X | 1 | 13 |  |  |  |
| files › documentsFolder · Today 23:23 › The Left Hand of Darkness - Ursula K. Le Guin.epub | X | 1 | 0 |  |  |  |
| files › documentsFolder · Today 23:23 › Tides of the harbour.pdfBook (PDF) · 8 B · Today 2 | X | 2 | 21 |  |  |  |
| files › documentsFolder · Today 23:23 › Walden - Henry David Thoreau.mobiBook (MOBI) · 8 B | X | 2 | 21 |  |  |  |
| files › documentsFolder · Today 23:23 › photo.pngImage · 70 B · Today 23:23 | X | 1 | 6 |  |  |  |
| files › documentsFolder · Today 23:23 › readme.logText (LOG) · 27 B · Today 23:23 | X | 1 | 4 |  |  |  |

## find

Last swept 2026-12-30 06:04 (UTC).

| Screen | Looks | Pictures | Controls measured | Fault | Mended | On the Kindle |
|---|---|---|---|---|---|---|
| find | ABCDEFIJLMNOWX`abcd | 32 | 1572 |  |  |  |
| find › Ask Pip, or search everything | E | 1 | 50 |  |  |  |
| find › Finish the lock screenTo-Do · due 25 December | BE | 5 | 82 |  |  |  |
| find › Finish the lock screenTo-Do · due 25 December › + New list | B | 1 | 48 |  |  |  |
| find › Finish the lock screenTo-Do · due 25 December › Doesn’t repeat | B | 2 | 36 |  |  |  |
| find › Finish the lock screenTo-Do · due 25 December › Due: Fri 25 Dec | BE | 2 | 112 |  |  |  |
| find › Finish the lock screenTo-Do · due 25 December › None | B | 3 | 38 |  |  |  |
| find › Finish the lock screenTo-Do · due 25 December › Save | B | 2 | 36 |  |  |  |
| find › Finish the lock screenTo-Do · due 25 December › What needs doing? | B | 5 | 259 |  |  |  |
| find › Finish the lock screenTo-Do · due 27 December | AN | 5 | 75 |  |  |  |
| find › Finish the lock screenTo-Do · due 27 December › + New list | AN | 2 | 96 |  |  |  |
| find › Finish the lock screenTo-Do · due 27 December › Delete | AN | 2 | 6 |  |  |  |
| find › Finish the lock screenTo-Do · due 27 December › Doesn’t repeat | AN | 3 | 55 |  |  |  |
| find › Finish the lock screenTo-Do · due 27 December › Due: Sun 27 Dec | AN | 2 | 112 |  |  |  |
| find › Finish the lock screenTo-Do · due 27 December › Next week | AN | 5 | 75 |  |  |  |
| find › Finish the lock screenTo-Do · due 27 December › None | AN | 5 | 75 |  |  |  |
| find › Finish the lock screenTo-Do · due 27 December › Normal | A | 1 | 26 |  |  |  |
| find › Finish the lock screenTo-Do · due 27 December › Save | AN | 3 | 56 |  |  |  |
| find › Finish the lock screenTo-Do · due 27 December › Today | AN | 5 | 75 |  |  |  |
| find › Finish the lock screenTo-Do · due 27 December › Tomorrow | AN | 5 | 75 |  |  |  |
| find › Finish the lock screenTo-Do · due 27 December › What needs doing? | AN | 9 | 470 |  |  |  |
| find › Not this kind againSettings › Companion brings it | AEN | 4 | 40 |  |  |  |
| find › Not this kind againSettings › Companion brings it › Ask Pip, or search everything | A | 1 | 49 |  |  |  |
| find › Not this kind againSettings › Companion brings it › Finish the lock screenTo-Do · due 27 December | N | 3 | 31 |  |  |  |
| find › Previous page | c | 2 | 20 |  |  |  |
| find › Previous page › Next page | c | 1 | 11 |  |  |  |

## focus

Last swept 2026-12-30 06:04 (UTC). 7 more taps were left out (the limit of taps for one app).

| Screen | Looks | Pictures | Controls measured | Fault | Mended | On the Kindle |
|---|---|---|---|---|---|---|
| focus | ACDEIJMNWXc | 23 | 605 |  |  | 25 Dec: 100 %, 140 % serif, 140 % Mono |
| focus › Do not disturb | ACDEIJMNWXc | 11 | 36 |  |  |  |
| focus › Focus | AN | 4 | 98 |  |  |  |
| focus › Focus › Do not disturb | AN | 2 | 8 |  |  |  |
| focus › Focus › Reset | AN | 4 | 98 |  |  |  |
| focus › Focus › Skip | AN | 4 | 98 |  |  |  |
| focus › Focus › Start | AN | 4 | 98 |  |  |  |
| focus › Focus › Timer lengths | AN | 3 | 36 |  |  |  |
| focus › Next page | Mc | 3 | 81 |  |  |  |
| focus › Next page › Do not disturb | Mc | 2 | 5 |  |  |  |
| focus › Next page › Reset | c | 2 | 44 |  |  |  |
| focus › Next page › Skip | c | 2 | 39 |  |  |  |
| focus › Next page › Start | M | 1 | 37 |  |  |  |
| focus › Next page › Timer lengths | Mc | 4 | 39 |  |  |  |
| focus › Reset | c | 2 | 44 |  |  |  |
| focus › Reset › Next page | c | 1 | 22 |  |  |  |
| focus › Reset › Previous page | c | 3 | 60 |  |  |  |
| focus › Reset › Skip | c | 2 | 39 |  |  |  |
| focus › Reset › Start | c | 2 | 44 |  |  |  |
| focus › Reset › Timer lengths | c | 3 | 28 |  |  |  |
| focus › Skip | ACDEIJMNWXc | 23 | 583 |  |  |  |
| focus › Skip › Do not disturb | ACDEIJMNc | 9 | 26 |  |  |  |
| focus › Skip › Next page | Mc | 3 | 76 |  |  |  |
| focus › Skip › Reset | CIMc | 8 | 213 |  |  |  |
| focus › Skip › Start | CEIJMNc | 15 | 384 |  |  |  |
| focus › Skip › Timer lengths | ACDEIJMc | 10 | 121 |  |  |  |
| focus › Start | ACDEIJMNWXc | 23 | 605 |  |  |  |
| focus › Start › Do not disturb | DEJMWXc | 7 | 20 |  |  |  |
| focus › Start › Focus | ACEJ | 8 | 242 |  |  |  |
| focus › Start › Pause | CEMN | 8 | 226 |  |  |  |
| focus › Start › Timer lengths | ACDEIMNc | 11 | 137 |  |  |  |
| focus › Timer lengths | ACDEIJMNWXc | 16 | 192 |  |  |  |
| focus › Timer lengths › Less | ACDEIJMNWXc | 16 | 192 |  |  |  |
| focus › Timer lengths › More | ACDEIJMNWXc | 16 | 192 |  |  |  |
| focus › Timer lengths › Next page | c | 2 | 21 |  |  |  |
| focus › Timer lengths › Reset session count | ACDEIJMNWXc | 12 | 124 |  |  |  |

## gemini

Last swept 2026-12-30 14:11 (UTC). 22 more taps were left out (the limit of taps for one app).

| Screen | Looks | Pictures | Controls measured | Fault | Mended | On the Kindle |
|---|---|---|---|---|---|---|
| gemini | ACDEFGIJLMNOWX\`abcd | 40 | 643 |  |  | 25 Dec: 100 %, 140 % serif, 140 % Mono |
| gemini › A name for the boat 112:28 | d | 1 | 9 |  |  |  |
| gemini › A name for the boat 112:28 › Chat options | d | 1 | 9 |  |  |  |
| gemini › A name for the boat 112:28 › Message Gemini… | d | 3 | 153 |  |  |  |
| gemini › A name for the boat 112:28 › Paste API key | d | 1 | 48 |  |  |  |
| gemini › A name for the boat 112:28 › Send | d | 1 | 7 |  |  |  |
| gemini › A name for the boat 113:40 | O | 1 | 16 |  |  |  |
| gemini › A name for the boat 113:40 › Chat options | O | 1 | 9 |  |  |  |
| gemini › A name for the boat 113:40 › Message Gemini… | O | 2 | 104 |  |  |  |
| gemini › A name for the boat 113:40 › Paste API key | O | 1 | 48 |  |  |  |
| gemini › A name for the boat 113:40 › Send | O | 1 | 14 |  |  |  |
| gemini › A name for the boat 212:28 | d | 1 | 9 |  |  |  |
| gemini › A name for the boat 212:28 › Chat options | d | 1 | 9 |  |  |  |
| gemini › A name for the boat 212:28 › Message Gemini… | d | 3 | 153 |  |  |  |
| gemini › A name for the boat 212:28 › Paste API key | d | 1 | 48 |  |  |  |
| gemini › A name for the boat 212:28 › Send | d | 1 | 7 |  |  |  |
| gemini › A name for the boat 213:40 | O | 1 | 16 |  |  |  |
| gemini › A name for the boat 213:40 › Chat options | O | 1 | 9 |  |  |  |
| gemini › A name for the boat 213:40 › Message Gemini… | O | 2 | 104 |  |  |  |
| gemini › A name for the boat 213:40 › Paste API key | O | 1 | 48 |  |  |  |
| gemini › A name for the boat 312:28 | d | 1 | 9 |  |  |  |
| gemini › A name for the boat 312:28 › Chat options | d | 1 | 9 |  |  |  |
| gemini › A name for the boat 312:28 › Message Gemini… | d | 3 | 153 |  |  |  |
| gemini › A name for the boat 312:28 › Paste API key | d | 1 | 48 |  |  |  |
| gemini › A name for the boat 312:28 › Send | d | 1 | 7 |  |  |  |
| gemini › A name for the boat 313:40 | O | 1 | 16 |  |  |  |
| gemini › A name for the boat that goes on for much longer t | Lb | 2 | 16 |  |  |  |
| gemini › A name for the boat that goes on for much longer t › Chat options | Lb | 2 | 24 |  |  |  |
| gemini › A name for the boat that goes on for much longer t › Message Gemini… | Lb | 5 | 245 |  |  |  |
| gemini › A name for the boat that goes on for much longer t › Message options | Lb | 2 | 18 |  |  |  |
| gemini › A name for the boat that goes on for much longer t › Send | Lb | 2 | 16 |  |  |  |
| gemini › A name for the boat00:14 | D | 1 | 11 |  |  |  |
| gemini › A name for the boat00:14 › Chat options | D | 1 | 13 |  |  |  |
| gemini › A name for the boat00:14 › Message Gemini… | D | 2 | 100 |  |  |  |
| gemini › A name for the boat00:14 › Message options | D | 1 | 10 |  |  |  |
| gemini › A name for the boat00:14 › Send | D | 1 | 11 |  |  |  |
| gemini › A name for the boat02:32 | W | 1 | 6 |  |  |  |
| gemini › A name for the boat03:09 | N | 1 | 7 |  |  |  |
| gemini › A name for the boat03:09 › Chat options | N | 1 | 13 |  |  |  |
| gemini › A name for the boat03:09 › Message Gemini… | N | 3 | 148 |  |  |  |
| gemini › A name for the boat03:09 › Message options | N | 1 | 10 |  |  |  |
| gemini › A name for the boat03:09 › Send | N | 1 | 7 |  |  |  |
| gemini › A name for the boat06:23 | G | 1 | 10 |  |  |  |
| gemini › A name for the boat06:23 › Chat options | G | 1 | 12 |  |  |  |
| gemini › A name for the boat06:23 › Message Gemini… | G | 2 | 98 |  |  |  |
| gemini › A name for the boat06:23 › Message options | G | 1 | 9 |  |  |  |
| gemini › A name for the boat06:23 › Send | G | 1 | 10 |  |  |  |
| gemini › A name for the boat10:44 | I | 1 | 10 |  |  |  |
| gemini › A name for the boat10:44 › Chat options | I | 1 | 12 |  |  |  |
| gemini › A name for the boat10:44 › Message Gemini… | I | 2 | 98 |  |  |  |
| gemini › A name for the boat10:44 › Message options | I | 1 | 9 |  |  |  |
| gemini › A name for the boat10:44 › Send | I | 1 | 10 |  |  |  |
| gemini › A name for the boat11:55 | A | 1 | 11 |  |  |  |
| gemini › A name for the boat11:55 › Chat options | A | 1 | 13 |  |  |  |
| gemini › A name for the boat11:55 › Message Gemini… | A | 2 | 100 |  |  |  |
| gemini › A name for the boat11:55 › Message options | A | 1 | 10 |  |  |  |
| gemini › A name for the boat11:55 › Send | A | 1 | 11 |  |  |  |
| gemini › A name for the boat12:00 | X | 1 | 7 |  |  |  |
| gemini › A name for the boat12:00 › Chat options | X | 1 | 13 |  |  |  |
| gemini › A name for the boat12:00 › Message Gemini… | X | 3 | 148 |  |  |  |
| gemini › A name for the boat12:00 › Message options | X | 1 | 10 |  |  |  |
| gemini › A name for the boat12:00 › Send | X | 1 | 7 |  |  |  |
| gemini › A name for the boat12:07 | C | 1 | 11 |  |  |  |
| gemini › A name for the boat12:09 | \ | 1 | 7 |  |  |  |
| gemini › A name for the boat12:55 | c | 2 | 18 |  |  |  |
| gemini › A name for the boat12:55 › Chat options | c | 1 | 8 |  |  |  |
| gemini › A name for the boat12:55 › Message Gemini… | c | 5 | 255 |  |  |  |
| gemini › A name for the boat12:55 › Message options | c | 1 | 5 |  |  |  |
| gemini › A name for the boat12:55 › Next page | c | 1 | 10 |  |  |  |
| gemini › A name for the boat12:55 › Send | c | 2 | 18 |  |  |  |
| gemini › A name for the boat13:11 | ` | 1 | 6 |  |  |  |
| gemini › A name for the boat13:11 › Chat options | ` | 1 | 12 |  |  |  |
| gemini › A name for the boat13:11 › Message Gemini… | ` | 3 | 147 |  |  |  |
| gemini › A name for the boat13:11 › Message options | ` | 1 | 9 |  |  |  |
| gemini › A name for the boat13:11 › Send | ` | 1 | 6 |  |  |  |
| gemini › A name for the boat13:53 | M | 1 | 10 |  |  |  |
| gemini › A name for the boat13:53 › Chat options | M | 1 | 12 |  |  |  |
| gemini › A name for the boat13:53 › Message Gemini… | M | 2 | 104 |  |  |  |
| gemini › A name for the boat13:53 › Message options | M | 1 | 9 |  |  |  |
| gemini › A name for the boat13:53 › Send | M | 1 | 10 |  |  |  |
| gemini › A name for the boat14:04 | J | 1 | 9 |  |  |  |
| gemini › A name for the boat21:33 | E | 1 | 11 |  |  |  |
| gemini › A name for the boat21:33 › Chat options | E | 1 | 13 |  |  |  |
| gemini › A name for the boat21:33 › Message Gemini… | E | 2 | 100 |  |  |  |
| gemini › A name for the boat21:33 › Message options | E | 1 | 10 |  |  |  |
| gemini › A name for the boat21:33 › Send | E | 1 | 11 |  |  |  |
| gemini › Make a backgroundA picture for your lock screen | ACDEFGIJLMNWX\`abc | 33 | 420 |  |  |  |
| gemini › Make a backgroundA picture for your lock screen › A quiet lake at dawn | N | 3 | 34 |  |  |  |
| gemini › Make a backgroundA picture for your lock screen › Connect your computer | ANX | 8 | 85 |  |  |  |
| gemini › Make a backgroundA picture for your lock screen › Draw a scene instead | N | 2 | 8 |  |  |  |
| gemini › Make a backgroundA picture for your lock screen › Draw it here | AX | 5 | 65 |  |  |  |
| gemini › Make a backgroundA picture for your lock screen › Make it | DEFGI`abc | 10 | 134 |  |  |  |
| gemini › Make a backgroundA picture for your lock screen › Next page | c | 2 | 26 |  |  |  |
| gemini › Make a backgroundA picture for your lock screen › What the picture shows | ADEFGILMNX`abc | 44 | 2272 |  |  |  |
| gemini › More | ACDEGIJLMNOWX\`bcd | 18 | 111 |  |  |  |
| gemini › More › Delete | ADEGILMNOX`bcd | 14 | 42 |  |  |  |
| gemini › More › Rename | ADEGILMNOX`bcd | 14 | 671 |  |  |  |
| gemini › New chat | ACDEFGIJLMNNOWX\`abcd | 23 | 289 |  |  |  |
| gemini › New chat › Chat options | ADEFIJLMNOX`abcd | 16 | 145 |  |  |  |
| gemini › New chat › Message Gemini… | ADEFGIJLMNOX`abcd | 44 | 2276 |  |  |  |
| gemini › New chat › Next page | c | 2 | 24 |  |  |  |
| gemini › New chat › Paste API key | ADEFGIJLMNOX`abcd | 17 | 815 |  |  |  |
| gemini › New chat › Send | ADEFGIJLMNOX`abcd | 19 | 213 |  |  |  |
| gemini › Next page | c | 1 | 14 |  |  |  |
| gemini › Paste API key | ACDEFGIJLMNOWX\`abcd | 20 | 959 |  |  |  |
| gemini › Paste API key › Cancel | GN | 3 | 29 |  |  |  |
| gemini › Settings | ACDEFGIJLMNOWX\`abcd | 49 | 588 | measured off, but right: its l's are drawn taller than its capitals: the letters' middle is right |  |  |
| gemini › Settings › Delete all chats | ADEFGIJLMNOX`abcd | 18 | 75 | measured off, but right: its l's are drawn taller than its capitals: the letters' middle is right |  |  |
| gemini › Settings › Next page | Mc | 3 | 41 | measured off, but right: its l's are drawn taller than its capitals: the letters' middle is right |  |  |
| gemini › Settings › No key yetNeeded to chatAdd | ADEFGIJLMNOWX`abcd | 18 | 863 |  |  |  |
| gemini › Settings › PersonaDefault | ADEFGIJLMNOWX`abcd | 26 | 408 |  |  |  |
| gemini › Settings › Web searchGround answers with Google Search | N | 2 | 22 |  |  |  |
| gemini › Settings › gemini-3.8-flashTap to choose another | ADEFGIJLMNOWX`abcd | 26 | 348 |  |  |  |

## habits

Last swept 2026-12-30 06:04 (UTC). 5 more taps were left out (the limit of taps for one app).

| Screen | Looks | Pictures | Controls measured | Fault | Mended | On the Kindle |
|---|---|---|---|---|---|---|
| habits | ACDEFIJLMNOWXabcd | 33 | 368 |  |  | 25 Dec: 100 %, 140 % serif, 140 % Mono |
| habits › New habit | ACDEFIJLMNOWXabcd | 66 | 3344 |  |  |  |
| habits › New habit › Add habit | ACDEFILMNOWXabcd | 39 | 501 |  |  |  |
| habits › New habit › Book | AE | 4 | 118 |  |  |  |
| habits › New habit › Habit | ACDFIJLMNOWXabcd | 39 | 497 |  |  |  |
| habits › New habit › Less | ACDEFILMNOWXabcd | 24 | 296 |  |  |  |
| habits › New habit › More | c | 2 | 20 |  |  |  |
| habits › New habit › No, I tick it | ACDEFILMNOWXabcd | 16 | 238 |  |  |  |
| habits › Next page | c | 1 | 11 |  |  |  |

## highlights

Last swept 2026-12-30 06:04 (UTC).

| Screen | Looks | Pictures | Controls measured | Fault | Mended | On the Kindle |
|---|---|---|---|---|---|---|
| highlights | ACDEFGIJLMNOWXabcd | 42 | 477 |  |  | 25 Dec: 100 %, 140 % serif, 140 % Mono |
| highlights › FrankensteinMary Shelley · 1 highlight | ACDEGIJLMNOWXbcd | 16 | 103 |  |  |  |
| highlights › Jane EyreCharlotte Brontë · 1 highlight | ADWX | 4 | 24 |  |  |  |
| highlights › MeditationsMarcus Aurelius · 2 highlights | ACEGIJLMNObcd | 14 | 97 |  |  |  |
| highlights › MeditationsMarcus Aurelius · 2 highlights › Next page | c | 1 | 8 |  |  |  |
| highlights › Next page | Mc | 4 | 48 |  |  |  |
| highlights › Next page › FrankensteinMary Shelley · 1 highlight | Mc | 2 | 12 |  |  |  |
| highlights › Next page › Previous page | M | 2 | 32 |  |  |  |
| highlights › Pride and PrejudiceJane Austen · 1 highlight | ACDEGIJLMNOWXbcd | 16 | 103 |  |  |  |
| highlights › Refresh | A | 2 | 35 |  |  |  |
| highlights › Refresh › FrankensteinMary Shelley · 1 highlight | A | 1 | 8 |  |  |  |
| highlights › Refresh › MeditationsMarcus Aurelius · 2 highlights | A | 1 | 8 |  |  |  |
| highlights › Refresh › Pride and PrejudiceJane Austen · 1 highlight | A | 1 | 8 |  |  |  |
| highlights › Refresh › Review5 highlights5 new · about 2 minutes | A | 1 | 12 |  |  |  |
| highlights › Refresh › WaldenHenry David Thoreau · 2 highlights | A | 1 | 8 |  |  |  |
| highlights › Refresh › “I am no bird; and no net ensnares me: I am a free | A | 1 | 8 |  |  |  |
| highlights › Review5 highlights5 new · about 2 minutes | ACDEGIJLMNOWXbcd | 16 | 167 |  |  |  |
| highlights › Review5 highlights5 new · about 2 minutes › AgainTomorrow | ACDEGIJLMNOWXbcd | 22 | 221 |  |  |  |
| highlights › Review5 highlights5 new · about 2 minutes › Good4 days | A | 1 | 12 |  |  |  |
| highlights › Review5 highlights5 new · about 2 minutes › More | ACDEGIJLMNOWXbcd | 16 | 156 |  |  |  |
| highlights › WaldenHenry David Thoreau · 2 highlights | ACDEGIJLMNOWXbcd | 22 | 133 |  |  |  |
| highlights › WaldenHenry David Thoreau · 2 highlights › Next page | c | 1 | 8 |  |  |  |
| highlights › “I am no bird; and no net ensnares me: I am a free | ACEGIJLMNObcd | 13 | 87 |  |  |  |
| highlights › “Very little is needed to make a happy life; it is | DWX | 3 | 16 |  |  |  |

## home

Last swept 2026-12-31 01:05 (UTC). 440 more taps were left out (the limit of taps for one app). The greeting pushed the date; widgets' small lines cut at the largest text; the last row of apps under the page buttons.

| Screen | Looks | Pictures | Controls measured | Fault | Mended | On the Kindle |
|---|---|---|---|---|---|---|
| home | ABCDEFIJKLMNORUWXY`abcde | 105 | 1174 | The greeting pushed the date; widgets' small lines cut at the largest text; the last row of apps under the page buttons. | All three, each with a test. | 25 Dec: 100 %, 140 % serif, 140 % Mono |
| home › All | BCDEFILMOW`bcde | 22 | 401 |  |  |  |
| home › All › AI | BCDEIM`bc | 9 | 72 |  |  |  |
| home › All › All | BCDEIM`bc | 39 | 446 |  |  |  |
| home › All › Edit categories | BCDEIM`bc | 23 | 383 |  |  |  |
| home › All › Essentials | BCDEIM`bc | 16 | 144 |  |  |  |
| home › All › Next page | c | 1 | 14 |  |  |  |
| home › All › Previous page | c | 2 | 27 |  |  |  |
| home › All › Productivity | BCDEIM`bc | 20 | 177 |  |  |  |
| home › All › Reading | BCDEIM`bc | 16 | 125 |  |  |  |
| home › All › System | BCDEIM`bc | 16 | 156 |  |  |  |
| home › All › Tools | CDEIM`bc | 8 | 69 |  |  |  |
| home › Athens10° Partly cloudy13° / 6° | BEIM | 12 | 583 |  |  |  |
| home › Athens10° Partly cloudy13° / 6° › Feels like, 8°, by the hour | EM | 2 | 128 |  |  |  |
| home › Athens10° Partly cloudy13° / 6° › Feels, 8°, by the hour | B | 2 | 54 |  |  |  |
| home › Athens10° Partly cloudy13° / 6° › Fri 1, by the hour | BEM | 8 | 450 |  |  |  |
| home › Athens10° Partly cloudy13° / 6° › Humidity, 65%, by the hour | BEM | 4 | 122 |  |  |  |
| home › Athens10° Partly cloudy13° / 6° › More | BEM | 3 | 26 |  |  |  |
| home › Athens10° Partly cloudy13° / 6° › Next page | M | 2 | 141 |  |  |  |
| home › Athens10° Partly cloudy13° / 6° › No umbrella today, says Pip. | M | 1 | 18 |  |  |  |
| home › Athens10° Partly cloudy13° / 6° › Places | BEM | 3 | 41 |  |  |  |
| home › Athens10° Partly cloudy13° / 6° › Refresh | EM | 6 | 356 |  |  |  |
| home › Athens10° Partly cloudy13° / 6° › Sat 2, by the hour | BEM | 8 | 450 |  |  |  |
| home › Athens10° Partly cloudy13° / 6° › Sun 3, by the hour | BEM | 8 | 450 |  |  |  |
| home › Athens10° Partly cloudy13° / 6° › Thu 31, by the hour | BEM | 8 | 450 |  |  |  |
| home › Athens10° Partly cloudy13° / 6° › Tomorrow, by the hour | BEM | 8 | 450 |  |  |  |
| home › Athens10° Partly cloudy13° / 6° › Wed 30, by the hour | BEM | 8 | 450 |  |  |  |
| home › Athens10° Partly cloudy13° / 6° › Wind, 2 km/h, by the hour | BEM | 4 | 182 |  |  |  |
| home › Athens10°Partly cloudy 13° / 6° | D | 3 | 146 |  |  |  |
| home › Athens10°Partly cloudy 13° / 6° › Feels like, 8°, by the hour | D | 1 | 40 | measured off, but right: Measured in the picture (Weather, Feels like by the hour, Mono, 28 Dec evening): the ink of 7° stands on the same rows as 8° and 9° beside it in the row (1001 to 1022, 22 high, all six); the measuring reckons a 7 shorter than it is drawn |  |  |
| home › Athens10°Partly cloudy 13° / 6° › Fri 1, by the hour | D | 3 | 162 | measured off, but right: Measured in the picture (Weather, Feels like by the hour, Mono, 28 Dec evening): the ink of 7° stands on the same rows as 8° and 9° beside it in the row (1001 to 1022, 22 high, all six); the measuring reckons a 7 shorter than it is drawn |  |  |
| home › Athens10°Partly cloudy 13° / 6° › Humidity, 65%, by the hour | D | 1 | 28 |  |  |  |
| home › Athens10°Partly cloudy 13° / 6° › More | D | 1 | 10 |  |  |  |
| home › Athens10°Partly cloudy 13° / 6° › Places | D | 1 | 15 |  |  |  |
| home › Athens10°Partly cloudy 13° / 6° › Refresh | D | 3 | 143 |  |  |  |
| home › Athens10°Partly cloudy 13° / 6° › Sat 2, by the hour | D | 3 | 162 |  |  |  |
| home › Athens10°Partly cloudy 13° / 6° › Sun 3, by the hour | D | 3 | 162 |  |  |  |
| home › Athens10°Partly cloudy 13° / 6° › Thu 31, by the hour | D | 3 | 162 |  |  |  |
| home › Athens10°Partly cloudy 13° / 6° › Tomorrow, by the hour | D | 3 | 162 |  |  |  |
| home › Athens10°Partly cloudy 13° / 6° › Wed 30, by the hour | D | 3 | 162 |  |  |  |
| home › Athens10°Partly cloudy 13° / 6° › Wind, 3 km/h, by the hour | D | 1 | 40 |  |  |  |
| home › Athens11° Clear14° / 4° | C | 3 | 164 |  |  |  |
| home › Athens11° Clear14° / 4° › Feels like, 9°, by the hour | C | 1 | 64 |  |  |  |
| home › Athens11° Clear14° / 4° › Fri 1, by the hour | C | 2 | 182 |  |  |  |
| home › Athens11° Clear14° / 4° › Humidity, 62%, by the hour | C | 1 | 40 |  |  |  |
| home › Athens11° Clear14° / 4° › Mon 4, by the hour | C | 2 | 182 |  |  |  |
| home › Athens11° Clear14° / 4° › More | C | 1 | 9 |  |  |  |
| home › Athens11° Clear14° / 4° › Places | C | 1 | 15 |  |  |  |
| home › Athens11° Clear14° / 4° › Sat 2, by the hour | C | 2 | 182 |  |  |  |
| home › Athens11° Clear14° / 4° › Sun 3, by the hour | C | 2 | 182 |  |  |  |
| home › Athens11° Clear14° / 4° › Thu 31, by the hour | C | 2 | 182 |  |  |  |
| home › Athens11° Clear14° / 4° › Tomorrow, by the hour | C | 2 | 182 |  |  |  |
| home › Athens11° Clear14° / 4° › Wind, 3 km/h, by the hour | C | 1 | 64 |  |  |  |
| home › Athens11° Rain13° / 11° · 100% rain | b | 4 | 67 |  |  |  |
| home › Athens11° Rain13° / 11° · 100% rain › More | b | 1 | 9 |  |  |  |
| home › Athens11° Rain13° / 11° · 100% rain › Places | b | 1 | 10 |  |  |  |
| home › Athens13° Rain13° / 11° · 100% rain | O | 2 | 81 |  |  |  |
| home › Athens13° Rain13° / 11° · 98% rain | FLc | 8 | 235 |  |  |  |
| home › Athens13° Rain13° / 11° · 98% rain › More | c | 1 | 5 |  |  |  |
| home › Athens13° Rain13° / 11° · 98% rain › Next page | c | 3 | 58 |  |  |  |
| home › Athens13° Rain13° / 11° · 98% rain › Places | c | 1 | 10 |  |  |  |
| home › Athens5° Clear14° / 4° | AJKNRXYa | 26 | 1130 |  |  |  |
| home › Athens9° Overcast13° / 8° | W | 4 | 117 |  |  |  |
| home › Athens9° Overcast13° / 8° · 85% rain | de | 8 | 234 |  |  |  |
| home › AthensNo forecastIt comes with Wi‑Fi | ` | 2 | 26 |  |  |  |
| home › AthensNo forecastIt comes with Wi‑Fi › More | ` | 1 | 9 |  |  |  |
| home › AthensNo forecastIt comes with Wi‑Fi › Places | ` | 1 | 10 |  |  |  |
| home › Browser | ABCDEFIJKLMNORWXYabcde | 32 | 431 |  |  |  |
| home › Calculator | ABCDEFIJKLMNORWXY`abcde | 23 | 797 |  |  |  |
| home › Calculator › Basic | C | 1 | 37 |  |  |  |
| home › Calculator › Currency | BCDEIM | 6 | 158 |  |  |  |
| home › Calculator › Cursor right | M | 1 | 37 |  |  |  |
| home › Calculator › Everyday sums | BCDEIM | 13 | 277 |  |  |  |
| home › Calculator › Graph | BCDEIM | 7 | 128 | measured off, but right: the widest line ends in a thin letter; the text block itself is centred |  |  |
| home › Calculator › History | CDEIM | 5 | 19 |  |  |  |
| home › Calculator › More | BCDEIM | 6 | 56 |  |  |  |
| home › Calculator › Scientific | BCDEIM | 6 | 343 |  |  |  |
| home › Calculator › Solve | BCDEIM | 6 | 320 |  |  |  |
| home › Calculator › Units | CDEIM | 5 | 130 |  |  |  |
| home › Calendar | EK | 4 | 86 |  |  |  |
| home › Calendar › Agenda | E | 2 | 38 |  |  |  |
| home › Calendar › Dinner with Maria20:00 – 22:00 · The old harbour | E | 1 | 12 |  |  |  |
| home › Calendar › Go to a date | E | 1 | 55 |  |  |  |
| home › Calendar › New event | E | 3 | 156 |  |  |  |
| home › Calendar › Next month | E | 2 | 48 |  |  |  |
| home › Calendar › Previous month | E | 2 | 46 |  |  |  |
| home › Calendar › Subscribed calendars | E | 1 | 15 |  |  |  |
| home › Calendar › Team standup09:30 – 10:00 · Every week | E | 1 | 12 |  |  |  |
| home › CalendarFree dayNo events | R | 2 | 54 |  |  |  |
| home › CalendarFree dayNo upcoming events | FYa | 6 | 131 | measured off, but right: a heading at the left margin that can be tapped, not a box: its room is the same above and below |  |  |
| home › Claude | ABCEFIJLMNORWXY`abde | 50 | 609 |  |  |  |
| home › Claude › 123456 | BCIM | 10 | 498 |  |  |  |
| home › Claude › 1On your computer, download kosbridge from the Kin | CI | 4 | 66 |  |  |  |
| home › Claude › A computer127.0.0.1:8018, no code yet | M | 3 | 60 |  |  |  |
| home › Claude › Connect | BCIM | 6 | 101 |  |  |  |
| home › Claude › Next page | M | 1 | 21 |  |  |  |
| home › Claude › Type the address | BCEIM | 10 | 141 |  |  |  |
| home › Clock | ABCDEFIJKLMNORWXY`abcde | 33 | 468 |  |  |  |
| home › Clock › Alarm | BCDEIM | 6 | 104 |  |  |  |
| home › Clock › Clock | CI | 2 | 36 |  |  |  |
| home › Clock › Show secondsUpdates the screen every second | B | 2 | 22 |  |  |  |
| home › Clock › Stopwatch | BCDEIM | 6 | 102 |  |  |  |
| home › Clock › Timer | BCDEIM | 7 | 176 |  |  |  |
| home › Clock › World | BCDEIM | 6 | 92 |  |  |  |
| home › Companion | ABCDEIJKMNRXYa | 18 | 224 |  |  |  |
| home › Companion › About | C | 1 | 13 |  |  |  |
| home › Companion › Feed | BCDE | 4 | 71 |  |  |  |
| home › Companion › Heal | E | 1 | 4 |  |  |  |
| home › Companion › How it is | BCDE | 5 | 56 |  |  |  |
| home › Companion › Its places | C | 1 | 6 |  |  |  |
| home › Companion › Its things | C | 6 | 84 |  |  |  |
| home › Companion › Play | BCDE | 5 | 30 |  |  |  |
| home › Companion › Sleep | DE | 2 | 36 |  |  |  |
| home › Companion › Stroke Pip | C | 1 | 18 |  |  |  |
| home › Companion › The lamp | C | 1 | 18 |  |  |  |
| home › Companion › Tickle Pip | C | 1 | 18 |  |  |  |
| home › Companion › Wash | CDE | 3 | 27 |  |  |  |
| home › Companion › What lies on the floor | C | 1 | 18 |  |  |  |
| home › Companion › hold Stroke Pip | C | 1 | 18 |  |  |  |
| home › Cooking | ABCDEFIJKLMNORWXY`abcde | 39 | 479 | measured off, but right: Mono: the widest line ends in a comma, as wide as an m, and leaves white after itself; the line itself is centred (picture read 31 Dec) |  |  |
| home › Cooking › Add a recipe | B | 1 | 7 |  |  |  |
| home › Cooking › Lemon PancakesServes 2 · 20 min · 3 steps | B | 3 | 41 |  |  |  |
| home › Cooking › Tomato & Basil SoupServes 4 · 35 min · 3 steps · e | B | 3 | 40 |  |  |  |
| home › Dictionary | ABCDEFIJKLMNORWXY`abcde | 50 | 604 |  |  |  |
| home › Files | ABCDEFIJKLMNORWXY`abde | 22 | 256 |  |  |  |
| home › Files › More | BCDEIM | 6 | 59 |  |  |  |
| home › Files › New | BCDEIM | 6 | 41 |  |  |  |
| home › Files › Options | BCDEIM | 6 | 41 |  |  |  |
| home › Files › documentsFolder · Today 16:02 | C | 1 | 24 |  |  |  |
| home › Files › documentsFolder · Today 17:37 | DI | 2 | 48 |  |  |  |
| home › Files › documentsFolder · Today 17:49 | M | 1 | 24 |  |  |  |
| home › Files › documentsFolder · Today 17:54 | E | 1 | 24 |  |  |  |
| home › Flashcards | ABCDEFIJLMNORWXYabcde | 52 | 742 |  |  |  |
| home › Focus | ABCDEFIJKLMNORWXYabcde | 42 | 1061 |  |  |  |
| home › Gemini | ABCDEFIJKLMNORWXY`abcde | 49 | 797 |  |  |  |
| home › Gemini › A name for the boat14:02 | C | 1 | 11 |  |  |  |
| home › Gemini › A name for the boat15:37 | DI | 2 | 22 |  |  |  |
| home › Gemini › A name for the boat15:49 | M | 1 | 11 |  |  |  |
| home › Gemini › A name for the boat15:54 | E | 1 | 11 |  |  |  |
| home › Gemini › Make a backgroundA picture for your lock screen | CDEIM | 6 | 120 |  |  |  |
| home › Gemini › More | CDEIM | 5 | 34 |  |  |  |
| home › Gemini › New chat | CDEIMM | 6 | 96 |  |  |  |
| home › Gemini › Paste API key | CDEIM | 5 | 240 |  |  |  |
| home › Gemini › Settings | CDEIM | 10 | 170 |  |  |  |
| home › Habits | ABCDEFIJKLMNORWXY`abcde | 46 | 550 |  |  |  |
| home › Habits › New habit | DE | 6 | 344 |  |  |  |
| home › Highlights | ACDEJKMRWYbcde | 32 | 414 |  |  |  |
| home › Journal | ABCDEFIJLMNORWXY`abcde | 52 | 523 |  |  |  |
| home › Journal › Awful | D | 2 | 23 |  |  |  |
| home › Journal › Good | D | 2 | 23 |  |  |  |
| home › Journal › History | D | 1 | 8 |  |  |  |
| home › Journal › Write as much or as little as you like… | D | 2 | 96 |  |  |  |
| home › Library | ABCDEFIJKLMNORWXY`abcde | 57 | 1026 | measured off, but right: a fact of its own, whole on its line; the dot stays with the one before it (ui.line) |  |  |
| home › Library › A Winter StoryAda Finch · TXT | BCDEI | 30 | 246 |  |  |  |
| home › Library › All 4 | CDEI | 7 | 186 |  |  |  |
| home › Library › Continue readingThe Left Hand of Darkness55% · abo | BCDIM | 5 | 0 |  |  |  |
| home › Library › EPUB 1 | BCDEM | 6 | 120 |  |  |  |
| home › Library › MOBI 1 | CDEIM | 5 | 111 |  |  |  |
| home › Library › Next page | M | 1 | 31 |  |  |  |
| home › Library › Options | BCDEIM | 6 | 73 |  |  |  |
| home › Library › PDF 1 | BCDEIM | 7 | 142 |  |  |  |
| home › Library › Reading6-day streak · 3 in progress | BCDEI | 11 | 328 |  |  |  |
| home › Library › Receive from your phone | BCDEIM | 7 | 73 |  |  |  |
| home › Library › Refresh | BCDEIM | 12 | 292 |  |  |  |
| home › Library › Search titles, authors | BCDEIM | 16 | 939 |  |  |  |
| home › Library › Sort | BCDEIM | 6 | 46 |  |  |  |
| home › Library › TXT 1 | BCDEIM | 6 | 128 |  |  |  |
| home › Library › The Keeper of the LightAda Finch · EPUB · 55% | BCDE | 4 | 0 |  |  |  |
| home › Library › Tides of the harbourPDF | BCDEIM | 6 | 24 |  |  |  |
| home › Library › WaldenHenry David Thoreau · MOBI | BCDEI | 5 | 20 |  |  |  |
| home › Library › Where I look | C | 1 | 12 |  |  |  |
| home › Local AI | ABCDEIJKMNRXYa | 34 | 542 |  |  |  |
| home › Local AI › Connect | BDEIM | 11 | 165 |  |  |  |
| home › Local AI › New chat | BDEIM | 5 | 73 |  |  |  |
| home › Local AI › Settings | BDEIM | 9 | 148 |  |  |  |
| home › News | ABCDEFIJKLMNORWXYabcde | 54 | 561 |  |  |  |
| home › Next page | MYc | 10 | 154 |  |  |  |
| home › Notes | ABCDEFIJLMNORWXY`abcde | 46 | 619 |  |  |  |
| home › Notes › A note without a title, about the Left Hand of Dar | BCEIM | 5 | 51 |  |  |  |
| home › Notes › Ideas for the garden#home #ideas · Tomatoes along | BCDEIM | 6 | 80 |  |  |  |
| home › Notes › New note | BCDEIM | 6 | 345 |  |  |  |
| home › Notes › Packing list#travel · Passport, charger, the Kindl | BCDEIM | 6 | 80 |  |  |  |
| home › Notes › Recently deleted | BCDEIM | 6 | 62 |  |  |  |
| home › Notes › Search notes | BCDEIM | 13 | 693 |  |  |  |
| home › Notes › Trip to Lisbon#travel · Flights on the 12th, back | BCDEIM | 7 | 117 |  |  |  |
| home › Pip: A question | AJKNX | 5 | 82 |  |  |  |
| home › Previous page | Y | 3 | 67 |  |  |  |
| home › Receive | ACDEIJMRWYbcde | 21 | 208 |  |  |  |
| home › Self-test | ACDEJKMRY | 49 | 816 |  |  |  |
| home › Settings | ACDEIJKMRY | 42 | 1095 |  |  |  |
| home › Sketch | ABCDEFIJKLMNORWXY`abcde | 44 | 474 |  |  |  |
| home › Sketch › New sketch | BCDEIM | 6 | 122 |  |  |  |
| home › Sketch › Options | BCDEIM | 6 | 59 |  |  |  |
| home › Sketch › Plan of the garden25 Dec · 1 stroke | BDEIM | 5 | 101 |  |  |  |
| home › Sketch › Plan of the garden26 Dec · 1 stroke | C | 1 | 21 |  |  |  |
| home › Sketch › The harbour27 Dec · 3 strokes | BDEIM | 5 | 101 |  |  |  |
| home › Sketch › The harbour28 Dec · 3 strokes | C | 1 | 21 |  |  |  |
| home › Store | ACDEIJKMRYc | 32 | 685 |  |  |  |
| home › Tasks5 open2 due · Finish the lock screen | ABCDEIJKMNWX`c | 20 | 393 | measured off, but right: a fact of its own, whole on its line; the dot stays with the one before it (ui.line) |  |  |
| home › Tasks5 open2 due · Finish the lock screen that goe | Lb | 3 | 47 |  |  |  |
| home › Tasks5 open2 due · Finish the lock screen that goe › !! Finish the lock screen that goes on for much lo | b | 3 | 29 |  |  |  |
| home › Tasks5 open2 due · Finish the lock screen that goe › Add a task… | b | 3 | 157 |  |  |  |
| home › Tasks5 open2 due · Finish the lock screen that goe › Clean the bicycle that goes on for much longer tha | b | 3 | 29 |  |  |  |
| home › Tasks5 open2 due · Finish the lock screen that goe › Clear completed | b | 1 | 3 |  |  |  |
| home › Tasks5 open2 due · Finish the lock screen that goe › Filter | b | 2 | 28 |  |  |  |
| home › Tasks5 open2 due · Finish the lock screen that goe › New task | b | 3 | 26 |  |  |  |
| home › Tasks5 open2 due · Finish the lock screen that goe › Read 30 pages that goes on for much longer than an | b | 3 | 26 |  |  |  |
| home › Tasks5 open2 due · Finish the lock screen that goe › Recently deleted | b | 1 | 7 |  |  |  |
| home › Tasks5 open2 due · Finish the lock screen › !! Finish the lock screenOverdue since 25 Dec · Wo | BDEIM | 11 | 218 |  |  |  |
| home › Tasks5 open2 due · Finish the lock screen › !! Finish the lock screenOverdue since 26 Dec · Wo | C | 2 | 44 |  |  |  |
| home › Tasks5 open2 due · Finish the lock screen › Add | D | 1 | 25 |  |  |  |
| home › Tasks5 open2 due · Finish the lock screen › Add a task… | BCDEIM | 13 | 788 |  |  |  |
| home › Tasks5 open2 due · Finish the lock screen › Buy coffee beansErrands | EI | 4 | 88 |  |  |  |
| home › Tasks5 open2 due · Finish the lock screen › Clean the bicyclePersonal | BCDM | 9 | 174 |  |  |  |
| home › Tasks5 open2 due · Finish the lock screen › Clear completed | BCDEIM | 6 | 18 |  |  |  |
| home › Tasks5 open2 due · Finish the lock screen › Filter | BCDEIM | 7 | 145 |  |  |  |
| home › Tasks5 open2 due · Finish the lock screen › New task | BCDEIM | 13 | 249 |  |  |  |
| home › Tasks5 open2 due · Finish the lock screen › Read 30 pagesToday · Every day · Personal | BCDEIM | 13 | 247 |  |  |  |
| home › Tasks5 open2 due · Finish the lock screen › Recently deleted | BCDEIM | 6 | 62 |  |  |  |
| home › Tasks50 open20 due · Finish the lock screen 1 | Ode | 18 | 359 |  |  |  |
| home › TasksAll doneNothing to do | FRYa | 5 | 61 |  |  |  |
| home › To-Do | I | 1 | 25 |  |  |  |
| home › Today | ACDEIJKMRYc | 39 | 808 |  |  |  |
| home › TodayDinner with Maria 1020:00 | O | 5 | 99 |  |  |  |
| home › TodayDinner with Maria that goes on for much longe | Lb | 5 | 69 |  |  |  |
| home › TodayDinner with Maria that goes on for much longe › Subscribed calendars | b | 2 | 19 |  |  |  |
| home › TodayDinner with Maria20:00 | BCDEIM`c | 17 | 288 |  |  |  |
| home › TodayDinner with Maria20:00 › Agenda | BCDIM` | 15 | 226 |  |  |  |
| home › TodayDinner with Maria20:00 › Dinner with Maria20:00 – 22:00 · The old harbour | BCDIM` | 6 | 64 |  |  |  |
| home › TodayDinner with Maria20:00 › Go to a date | BCDIM` | 6 | 325 |  |  |  |
| home › TodayDinner with Maria20:00 › Month | CM | 4 | 86 |  |  |  |
| home › TodayDinner with Maria20:00 › More | ` | 1 | 6 |  |  |  |
| home › TodayDinner with Maria20:00 › New event | BCDIM`c | 28 | 1439 |  |  |  |
| home › TodayDinner with Maria20:00 › Next month | BCIM | 8 | 179 |  |  |  |
| home › TodayDinner with Maria20:00 › Next page | M | 1 | 21 |  |  |  |
| home › TodayDinner with Maria20:00 › Previous month | BCDIM | 10 | 214 |  |  |  |
| home › TodayDinner with Maria20:00 › Subscribed calendars | BCDIM`c | 10 | 122 |  |  |  |
| home › TodayDinner with Maria20:00 › Team standup09:30 – 10:00 · Every week | BCDIM` | 6 | 64 |  |  |  |
| home › TodayTeam standup 109:30 | de | 12 | 176 | measured off, but right: a heading at the left margin that can be tapped, not a box: its room is the same above and below |  |  |
| home › TodayTeam standup09:30 | AJNWX | 13 | 211 | measured off, but right: a heading at the left margin that can be tapped, not a box: its room is the same above and below |  |  |
| home › Wall | ABCDEFIJKLMNORWXYabcde | 49 | 119 |  |  |  |
| home › Wallet | ABCDEFIJKLMNORWXY`abcde | 47 | 597 |  |  |  |
| home › Wallet › ConcertQR code · Ended Wed 23 Dec | B | 2 | 18 |  |  |  |
| home › Wallet › Library cardBarcode · City library | B | 1 | 9 |  |  |  |
| home › Wallet › New pass | B | 4 | 196 |  |  |  |
| home › Wallet › Train to PortoQR code · Until Sat 2 Jan 2027 · Coa | B | 2 | 20 |  |  |  |
| home › Weather | IRYc | 14 | 488 |  |  |  |
| home › Weather › Feels like, 8°, by the hour | I | 1 | 64 |  |  |  |
| home › Weather › Fri 1, by the hour | I | 2 | 182 |  |  |  |
| home › Weather › Humidity, 65%, by the hour | I | 1 | 40 |  |  |  |
| home › Weather › More | I | 1 | 10 |  |  |  |
| home › Weather › Places | I | 1 | 15 |  |  |  |
| home › Weather › Refresh | I | 3 | 161 |  |  |  |
| home › Weather › Sat 2, by the hour | I | 2 | 182 |  |  |  |
| home › Weather › Sun 3, by the hour | I | 2 | 182 |  |  |  |
| home › Weather › Thu 31, by the hour | I | 2 | 182 |  |  |  |
| home › Weather › Tomorrow, by the hour | I | 2 | 182 |  |  |  |
| home › Weather › Wed 30, by the hour | I | 2 | 182 |  |  |  |
| home › Weather › Wind, 3 km/h, by the hour | I | 1 | 64 |  |  |  |
| home › Wikipedia | ABCDEFIJKLMNORWXY`abcde | 66 | 890 |  |  |  |
| home › hold Athens10° Partly cloudy13° / 6° | BEIM | 4 | 36 |  |  |  |
| home › hold Athens10° Partly cloudy13° / 6° › Change to another widget | BEM | 11 | 127 | measured off, but right: the icon and the block of words beside it have the same middle (532.5 and 532.5; 1347.5 and 1347.5); measured off, but right: the icon and the block of words beside it have the same middle, as in Storage's row of the same sheet; the box measured is taller below (picture read |  |  |
| home › hold Athens10° Partly cloudy13° / 6° › Move right | BEM | 10 | 95 |  |  |  |
| home › hold Athens10° Partly cloudy13° / 6° › Remove from Home | BEM | 12 | 158 |  |  |  |
| home › hold Athens10°Partly cloudy 13° / 6° | D | 1 | 10 |  |  |  |
| home › hold Athens10°Partly cloudy 13° / 6° › Change to another widget | D | 3 | 38 |  |  |  |
| home › hold Athens10°Partly cloudy 13° / 6° › Move right | D | 3 | 58 |  |  |  |
| home › hold Athens10°Partly cloudy 13° / 6° › Remove from Home | D | 3 | 61 |  |  |  |
| home › hold Athens11° Clear14° / 4° | C | 1 | 9 |  |  |  |
| home › hold Athens11° Clear14° / 4° › Change to another widget | C | 3 | 35 |  |  |  |
| home › hold Athens11° Clear14° / 4° › Move right | C | 3 | 55 |  |  |  |
| home › hold Athens11° Clear14° / 4° › Remove from Home | C | 3 | 58 |  |  |  |
| home › hold Athens11° Rain13° / 11° · 100% rain | b | 1 | 9 |  |  |  |
| home › hold Athens11° Rain13° / 11° · 100% rain › Change to another widget | b | 5 | 30 |  |  |  |
| home › hold Athens11° Rain13° / 11° · 100% rain › Move right | b | 6 | 30 |  |  |  |
| home › hold Athens11° Rain13° / 11° · 100% rain › Remove from Home | b | 6 | 30 |  |  |  |
| home › hold Athens13° Rain13° / 11° · 100% rain | O | 1 | 9 |  |  |  |
| home › hold Athens13° Rain13° / 11° · 98% rain | FLc | 3 | 23 |  |  |  |
| home › hold Athens13° Rain13° / 11° · 98% rain › Change to another widget | c | 5 | 24 |  |  |  |
| home › hold Athens13° Rain13° / 11° · 98% rain › Move right | c | 6 | 66 |  |  |  |
| home › hold Athens13° Rain13° / 11° · 98% rain › Remove from Home | c | 6 | 66 |  |  |  |
| home › hold Athens5° Clear14° / 4° | AJKNRXYa | 8 | 76 |  |  |  |
| home › hold Athens9° Overcast13° / 8° | W | 1 | 10 |  |  |  |
| home › hold Athens9° Overcast13° / 8° · 85% rain | de | 2 | 20 |  |  |  |
| home › hold AthensNo forecastIt comes with Wi‑Fi | ` | 1 | 9 |  |  |  |
| home › hold AthensNo forecastIt comes with Wi‑Fi › Change to another widget | ` | 5 | 30 |  |  |  |
| home › hold AthensNo forecastIt comes with Wi‑Fi › Move right | ` | 6 | 30 |  |  |  |
| home › hold AthensNo forecastIt comes with Wi‑Fi › Remove from Home | ` | 6 | 30 |  |  |  |
| home › hold Clock | ABCDEFIJKLMNORWXY`abcde | 23 | 121 |  |  |  |
| home › hold Clock › CategoryEssentials | BCDEIM` | 15 | 343 |  |  |  |
| home › hold Clock › Put on the bottom bar | BCDEIM` | 27 | 322 |  |  |  |
| home › hold Companion | ABCDEIJKMNRXYa | 14 | 77 |  |  |  |
| home › hold Companion › CategoryEssentials | BDE | 6 | 144 |  |  |  |
| home › hold Companion › Put on the bottom bar | DE | 4 | 66 |  |  |  |
| home › hold Cooking | BNXa | 4 | 24 |  |  |  |
| home › hold Dictionary | W`bcde | 6 | 29 |  |  |  |
| home › hold Files | BNWX`abcde | 10 | 53 |  |  |  |
| home › hold Files › CategoryTools | B | 2 | 36 |  |  |  |
| home › hold Files › Put on the bottom bar | B | 6 | 22 |  |  |  |
| home › hold Journal | FLOW`bcde | 9 | 44 |  |  |  |
| home › hold News | ACDEIJKMRY | 10 | 53 |  |  |  |
| home › hold Sketch | BNWX`abcde | 10 | 53 |  |  |  |
| home › hold Sketch › CategoryEssentials | B | 2 | 36 |  |  |  |
| home › hold Sketch › Put on the bottom bar | B | 6 | 22 |  |  |  |
| home › hold Wall | c | 1 | 1 |  |  |  |

## journal

Last swept 2026-12-31 01:05 (UTC). 5 more taps were left out (the limit of taps for one app).

| Screen | Looks | Pictures | Controls measured | Fault | Mended | On the Kindle |
|---|---|---|---|---|---|---|
| journal | ACDEFIJKLMNORWXYabcd | 46 | 480 |  |  | 25 Dec: 100 %, 140 % serif, 140 % Mono |
| journal › 1 year ago · GreatThe first snow of the winter. | ACDEIJKMNOWXcd | 30 | 326 | measured off, but right: a title with k or brackets: centred by its capitals |  |  |
| journal › 1 year ago · GreatThe first snow of the winter. th | Lb | 5 | 43 |  |  |  |
| journal › 1 year ago · GreatThe first snow of the winter. th › Awful | Lb | 5 | 43 |  |  |  |
| journal › 1 year ago · GreatThe first snow of the winter. th › Delete entry | Lb | 2 | 6 |  |  |  |
| journal › 1 year ago · GreatThe first snow of the winter. th › Write as much or as little as you like… | L | 2 | 96 |  |  |  |
| journal › 1 year ago · GreatThe first snow of the winter. th › Write what you like… | b | 3 | 144 |  |  |  |
| journal › 1 year ago · GreatThe first snow of the winter. › Awful | CDEIMOWcd | 20 | 207 | measured off, but right: a title with k or brackets: centred by its capitals |  |  |
| journal › 1 year ago · GreatThe first snow of the winter. › Delete entry | CDEIMOWcd | 9 | 27 |  |  |  |
| journal › 1 year ago · GreatThe first snow of the winter. › Next page | c | 2 | 16 |  |  |  |
| journal › 1 year ago · GreatThe first snow of the winter. › Write as much or as little as you like… | CDEIO | 10 | 480 | measured off, but right: a title with k or brackets: centred by its capitals |  |  |
| journal › 1 year ago · GreatThe first snow of the winter. › Write what you like… | Wd | 5 | 240 | measured off, but right: an f leans over to the right: the word is centred by its width, like its neighbours |  |  |
| journal › A note from PipYou marked this today: “It is good | AJKNX | 5 | 15 |  |  |  |
| journal › Awful | ACDEFIJKLMNRWXYabcd | 44 | 459 |  |  |  |
| journal › Awful › History | CDEFILMWbcd | 15 | 94 |  |  |  |
| journal › Awful › Next page | Mc | 3 | 29 |  |  |  |
| journal › Awful › Write as much or as little as you like… | CDEFIL | 12 | 576 |  |  |  |
| journal › Awful › Write what you like… | Wbcd | 16 | 782 |  |  |  |
| journal › Bad | O | 2 | 23 |  |  |  |
| journal › Bad › History | O | 1 | 8 |  |  |  |
| journal › Bad › Write as much or as little as you like… | O | 2 | 96 |  |  |  |
| journal › History | ACDEFIJKLMNORWXYabcd | 26 | 192 |  |  |  |
| journal › History › Friday 25Up early. Wrote for an hour before the ot | DW | 4 | 38 | measured off, but right: a title with k or brackets: centred by its capitals |  |  |
| journal › History › Next page | c | 1 | 8 |  |  |  |
| journal › History › Thursday 24A slow, good day. Finished the first pa | DW | 4 | 38 | measured off, but right: a title with k or brackets: centred by its capitals |  |  |
| journal › History › Thursday 24Up early. Wrote for an hour before the | CEILMObcd | 21 | 212 |  |  |  |
| journal › History › Tuesday 22Rain all day; tea and the garden plans. | Lb | 5 | 43 |  |  |  |
| journal › History › Tuesday 22Rain all day; tea and the garden plans.O | CEIMOcd | 16 | 169 |  |  |  |
| journal › History › Wednesday 23A slow, good day. Finished the first p | CEILMObcd | 21 | 212 |  |  |  |
| journal › History › Wednesday 23Rain all day; tea and the garden plans | DW | 4 | 38 | measured off, but right: a title with k or brackets: centred by its capitals |  |  |
| journal › Next page | MYc | 4 | 40 |  |  |  |
| journal › Pip: A question | AJNX | 4 | 63 |  |  |  |
| journal › Write as much or as little as you like… | CDEFILORY | 19 | 920 |  |  |  |
| journal › Write as much or as little as you like… › History | F | 1 | 8 |  |  |  |
| journal › Write what you like… | NWXabcd | 26 | 1278 |  |  |  |

## library

Last swept 2026-12-30 06:04 (UTC). 103 more taps were left out (the limit of taps for one app). A long title cut on the black card; “Best streak” against its frame.

| Screen | Looks | Pictures | Controls measured | Fault | Mended | On the Kindle |
|---|---|---|---|---|---|---|
| library | ABCDEFGIJLMNOWX`abcd | 48 | 858 | A long title cut on the black card; “Best streak” against its frame. | Two lines; smaller letters at the largest text. | 25 Dec: 100 %, 140 % serif, 140 % Mono |
| library › A Winter StoryAda Finch · TXT | ABDEGIMNWX`c | 72 | 528 |  |  |  |
| library › A Winter StoryAda Finch · TXT › Text size | BE | 2 | 8 |  |  |  |
| library › All 4 | ABCDEN` | 12 | 254 |  |  |  |
| library › All 4 › A Winter StoryAda Finch · TXT | C | 6 | 54 |  |  |  |
| library › All 4 › Continue readingThe Left Hand of Darkness55% · abo | BE | 2 | 0 |  |  |  |
| library › All 4 › EPUB 1 | CN` | 3 | 54 |  |  |  |
| library › All 4 › MOBI 1 | N | 1 | 16 |  |  |  |
| library › All 4 › Options | ` | 1 | 12 |  |  |  |
| library › All 4 › PDF 1 | EN | 2 | 38 |  |  |  |
| library › All 4 › Reading6-day streak · 3 in progress | CD | 4 | 133 |  |  |  |
| library › All 4 › Receive from your phone | BCDEN` | 9 | 85 |  |  |  |
| library › All 4 › Refresh | CDE` | 6 | 128 |  |  |  |
| library › All 4 › Search titles, authors | E | 2 | 121 |  |  |  |
| library › All 4 › Sort | DN | 2 | 23 |  |  |  |
| library › All 4 › TXT 1 | N` | 2 | 32 |  |  |  |
| library › All 4 › The Keeper of the LightAda Finch · EPUB · 55% | C | 1 | 0 |  |  |  |
| library › All 4 › WaldenHenry David Thoreau · MOBI · in the Kindle’s | ` | 1 | 11 |  |  |  |
| library › Continue readingThe Left Hand of Darkness55% · abo | ABEFGIJLMNOWX`abcd | 18 | 16 |  |  |  |
| library › EPUB 1 | ABCDEGJLMNWX`bc | 16 | 300 |  |  |  |
| library › EPUB 1 › All 4 | C | 2 | 53 |  |  |  |
| library › EPUB 1 › Continue readingThe Left Hand of Darkness55% · abo | BC | 2 | 0 |  |  |  |
| library › EPUB 1 › EPUB 1 | Eb | 2 | 38 |  |  |  |
| library › EPUB 1 › MOBI 1 | M | 1 | 22 |  |  |  |
| library › EPUB 1 › Options | BCDEMWb | 7 | 89 |  |  |  |
| library › EPUB 1 › PDF 1 | C | 1 | 22 |  |  |  |
| library › EPUB 1 › Reading6-day streak · 3 in progress | B | 3 | 61 |  |  |  |
| library › EPUB 1 › Receive from your phone | BCDEMWX`b | 15 | 135 |  |  |  |
| library › EPUB 1 › Refresh | CDEW | 4 | 79 |  |  |  |
| library › EPUB 1 › Search titles and authors | b | 2 | 111 |  |  |  |
| library › EPUB 1 › Search titles, authors | BCDEMWX | 14 | 799 |  |  |  |
| library › EPUB 1 › Sort | BCDEMWX`b | 9 | 60 |  |  |  |
| library › EPUB 1 › The Keeper of the LightAda Finch · EPUB · 55% | BCD | 3 | 0 |  |  |  |
| library › EPUB 21 | d | 6 | 83 |  |  |  |
| library › MOBI 1 | ABCDEGIJLMNWX`bc | 17 | 318 |  |  |  |
| library › MOBI 1 › All 4 | I | 2 | 53 |  |  |  |
| library › MOBI 1 › Continue readingThe Left Hand of Darkness55% · abo | BG | 2 | 0 |  |  |  |
| library › MOBI 1 › MOBI 1 | b | 1 | 15 |  |  |  |
| library › MOBI 1 › Options | BCDEIM | 6 | 77 |  |  |  |
| library › MOBI 1 › Reading6-day streak · 3 in progress | IM | 4 | 135 |  |  |  |
| library › MOBI 1 › Receive from your phone | BCDEGIMb | 10 | 98 |  |  |  |
| library › MOBI 1 › Refresh | BCIM | 5 | 93 |  |  |  |
| library › MOBI 1 › Search titles and authors | b | 2 | 107 |  |  |  |
| library › MOBI 1 › Search titles, authors | BCDEI | 10 | 572 |  |  |  |
| library › MOBI 1 › Sort | BCDEGIMb | 8 | 53 |  |  |  |
| library › MOBI 21 | d | 6 | 79 |  |  |  |
| library › My ClippingsTXT | Fa | 2 | 16 |  |  |  |
| library › My ClippingsTXT › Text size | a | 1 | 3 |  |  |  |
| library › Next page | Mc | 3 | 66 |  |  |  |
| library › Next page › Previous page | M | 2 | 58 |  |  |  |
| library › Next page › Reading6-day streak · 3 in progress | M | 2 | 69 |  |  |  |
| library › Next page › Receive from your phone | M | 1 | 11 |  |  |  |
| library › Next page › Refresh | M | 1 | 29 |  |  |  |
| library › Next page › Search titles, authors | M | 3 | 186 |  |  |  |
| library › Next page › Sort | M | 1 | 3 |  |  |  |
| library › Options | ABCDEFGIJLMNWX`abcd | 19 | 230 |  |  |  |
| library › Options › About this book | BCDEIMa | 7 | 5 |  |  |  |
| library › Options › Beam to another Kindle | BCDEIMa | 16 | 789 |  |  |  |
| library › Options › Delete | BCDEIMa | 7 | 21 |  |  |  |
| library › Options › Read | I | 6 | 54 |  |  |  |
| library › PDF 1 | ABCDEGIJLMNWX`bc | 17 | 322 |  |  |  |
| library › PDF 1 › All 4 | EI | 4 | 106 |  |  |  |
| library › PDF 1 › Continue readingThe Left Hand of Darkness55% · abo | DM | 2 | 0 |  |  |  |
| library › PDF 1 › EPUB 1 | DI | 2 | 44 |  |  |  |
| library › PDF 1 › MOBI 1 | I | 1 | 22 |  |  |  |
| library › PDF 1 › Options | BCDEIM | 6 | 77 |  |  |  |
| library › PDF 1 › Reading6-day streak · 3 in progress | I | 2 | 66 |  |  |  |
| library › PDF 1 › Receive from your phone | BCDEIM | 7 | 73 |  |  |  |
| library › PDF 1 › Refresh | CE | 2 | 44 |  |  |  |
| library › PDF 1 › Search titles, authors | BCDEIM | 12 | 694 |  |  |  |
| library › PDF 1 › Sort | BCDEIM | 6 | 41 |  |  |  |
| library › PDF 1 › TXT 1 | BI | 2 | 39 |  |  |  |
| library › PDF 1 › Tides of the harbourPDF | I | 1 | 4 |  |  |  |
| library › PDF 21 | d | 6 | 79 |  |  |  |
| library › Reading6-day streak · 3 in progress | ABDEFGJLMNOWX`abcd | 47 | 1120 |  |  |  |
| library › Reading6-day streak · 3 in progress › A Brief History of TimeStephen Hawking · 3% | ABDEFGMNOWX`a | 13 | 52 |  |  |  |
| library › Reading6-day streak · 3 in progress › MeditationsMarcus Aurelius · 33% · about 87 days l | ABDEMNWX | 8 | 28 |  |  |  |
| library › Reading6-day streak · 3 in progress › MeditationsMarcus Aurelius · 33% · about 93 days l | FGO`ab | 6 | 12 |  |  |  |
| library › Reading6-day streak · 3 in progress › Next page | M | 1 | 19 |  |  |  |
| library › Reading6-day streak · 3 in progress › Refresh | AENWX | 14 | 318 |  |  |  |
| library › Reading6-day streak · 3 in progress › The HobbitJ. R. R. Tolkien · Finished | ABDEFGMNOWX`a | 13 | 52 |  |  |  |
| library › Reading6-day streak · 3 in progress › The Left Hand of DarknessUrsula K. Le Guin · 55% · | ANW | 3 | 0 |  |  |  |
| library › Receive from your phone | ABCDEFGIJLMNOWX`abcd | 31 | 288 |  |  |  |
| library › Receive from your phone › Nothing yetBooks go to the Library, notes to Notes | ABCDEFGIJLMNOWX`abd | 20 | 177 |  |  |  |
| library › Refresh | ABDEFGIJLMNOWX`abcd | 51 | 933 |  |  |  |
| library › Refresh › A Winter StoryAda Finch · TXT | ANOd | 24 | 168 |  |  |  |
| library › Refresh › All 4 | AEGILMNX | 16 | 366 |  |  |  |
| library › Refresh › All 84 | Od | 12 | 233 |  |  |  |
| library › Refresh › Book number 10Some Author · PDF · in the Kindle’s | d | 6 | 77 |  |  |  |
| library › Refresh › Book number 18Some Author · PDF · in the Kindle’s | d | 6 | 77 |  |  |  |
| library › Refresh › Continue readingThe Left Hand of Darkness55% · abo | DXab | 4 | 8 |  |  |  |
| library › Refresh › EPUB 1 | ABDEGILNWX`b | 12 | 214 |  |  |  |
| library › Refresh › EPUB 21 | Od | 10 | 180 |  |  |  |
| library › Refresh › MOBI 1 | ADEGILMNW`b | 13 | 236 |  |  |  |
| library › Refresh › MOBI 21 | Od | 10 | 176 |  |  |  |
| library › Refresh › My ClippingsTXT | Fa | 2 | 16 |  |  |  |
| library › Refresh › Next page | M | 1 | 29 |  |  |  |
| library › Refresh › Options | ADEFGIMNO`bd | 12 | 146 |  |  |  |
| library › Refresh › PDF 1 | ABDEGILMNW`b | 12 | 221 |  |  |  |
| library › Refresh › PDF 21 | Od | 10 | 176 |  |  |  |
| library › Refresh › Reading6-day streak · 3 in progress | ABDEFGILMNOWX`a | 37 | 863 |  |  |  |
| library › Refresh › Receive from your phone | ABDEFGILMNOWX`abd | 26 | 225 |  |  |  |
| library › Refresh › Search titles and authors | FGLOa | 14 | 777 |  |  |  |
| library › Refresh › Search titles, authors | ABDEIM | 16 | 929 |  |  |  |
| library › Refresh › Sort | ADEFGILNOWX`abd | 15 | 110 |  |  |  |
| library › Refresh › TXT 1 | ABDEGIMNWX`b | 12 | 216 |  |  |  |
| library › Refresh › TXT 21 | Od | 10 | 180 |  |  |  |
| library › Refresh › The Keeper of the LightAda Finch · EPUB · 55% | ABDEGINX | 8 | 0 |  |  |  |
| library › Refresh › Tides of the harbourPDF | ABDEM | 5 | 20 |  |  |  |
| library › Refresh › WaldenHenry David Thoreau · MOBI | MN | 2 | 7 |  |  |  |
| library › Refresh › WaldenHenry David Thoreau · MOBI · in the Kindle’s | W | 1 | 11 |  |  |  |
| library › Refresh › Where I look | AN | 3 | 30 |  |  |  |
| library › Search titles and authors | FGJLO`abd | 30 | 1669 |  |  |  |
| library › Search titles and authors › A Winter StoryAda Finch · TXT | G | 6 | 54 |  |  |  |
| library › Search titles and authors › Receive from your phone | FGad | 6 | 54 |  |  |  |
| library › Search titles and authors › Sort | d | 1 | 6 |  |  |  |
| library › Search titles and authors › The Keeper of the LightAda Finch · EPUB · 55% | G | 1 | 0 |  |  |  |
| library › Search titles and authors › WaldenHenry David Thoreau · MOBI · in the Kindle’s | G | 1 | 24 |  |  |  |
| library › Search titles, authors | ABCDEIMNWXc | 36 | 2048 |  |  |  |
| library › Search titles, authors › A Winter StoryAda Finch · TXT | BCDEIMX | 42 | 342 |  |  |  |
| library › Search titles, authors › Continue readingThe Left Hand of Darkness55% · abo | CDI | 3 | 0 |  |  |  |
| library › Search titles, authors › EPUB 1 | A | 1 | 23 |  |  |  |
| library › Search titles, authors › MOBI 1 | AC | 2 | 45 |  |  |  |
| library › Search titles, authors › Options | DM | 2 | 22 |  |  |  |
| library › Search titles, authors › PDF 1 | AD | 2 | 45 |  |  |  |
| library › Search titles, authors › Reading6-day streak · 3 in progress | C | 2 | 67 |  |  |  |
| library › Search titles, authors › Receive from your phone | ABCDEIMWX | 13 | 123 |  |  |  |
| library › Search titles, authors › Refresh | AM | 4 | 108 |  |  |  |
| library › Search titles, authors › Sort | ACW | 3 | 29 |  |  |  |
| library › Search titles, authors › TXT 1 | A | 1 | 23 |  |  |  |
| library › Search titles, authors › The Keeper of the LightAda Finch · EPUB · 55% | CDEX | 4 | 0 |  |  |  |
| library › Search titles, authors › Tides of the harbourPDF | B | 1 | 1 |  |  |  |
| library › Search titles, authors › Tides of the harbourPDF · in the Kindle’s reader | X | 1 | 11 |  |  |  |
| library › Search titles, authors › WaldenHenry David Thoreau · MOBI · in the Kindle’s | X | 1 | 11 |  |  |  |
| library › Sort | ABCEFGIJLMNOWX`abcd | 19 | 133 |  |  |  |
| library › Sort › Author | AN | 5 | 91 |  |  |  |
| library › Sort › Folder | AN | 5 | 95 |  |  |  |
| library › Sort › Recently added | AIJLN`bd | 19 | 319 |  |  |  |
| library › Sort › Series | AN | 5 | 95 |  |  |  |
| library › Sort › Title (A–Z) | ACEFGIJLMO` | 23 | 558 |  |  |  |
| library › TXT 1 | ABCDEGJLMNWX`bc | 15 | 286 |  |  |  |
| library › TXT 1 › All 4 | D | 2 | 51 |  |  |  |
| library › TXT 1 › Continue readingThe Left Hand of Darkness55% · abo | C | 1 | 0 |  |  |  |
| library › TXT 1 › MOBI 1 | CE | 2 | 44 |  |  |  |
| library › TXT 1 › Options | BCDEM | 5 | 64 |  |  |  |
| library › TXT 1 › Receive from your phone | BCDEM | 6 | 62 |  |  |  |
| library › TXT 1 › Refresh | CD | 2 | 44 |  |  |  |
| library › TXT 1 › Search titles, authors | BCDEM | 10 | 577 |  |  |  |
| library › TXT 1 › Sort | BCDEM | 5 | 34 |  |  |  |
| library › TXT 1 › TXT 1 | M | 1 | 22 |  |  |  |
| library › TXT 21 | d | 6 | 83 |  |  |  |
| library › The Keeper of the LightAda Finch · EPUB · 55% | DEGIMNWXc | 9 | 1 |  |  |  |
| library › Tides of the harbourPDF | ABCDEIMNc | 9 | 36 |  |  |  |
| library › Tides of the harbourPDF · in the Kindle’s reader | GJWX | 7 | 121 |  |  |  |
| library › WaldenHenry David Thoreau · MOBI | ABCDEIMNc | 9 | 36 |  |  |  |
| library › WaldenHenry David Thoreau · MOBI · in the Kindle’s | GWX` | 4 | 59 |  |  |  |
| library › Where I look | AN | 3 | 27 |  |  |  |
| library › Where I look › Add a folder | AN | 2 | 8 |  |  |  |
| library › Where I look › documents4 books | AN | 3 | 31 |  |  |  |

## news

Last swept 2026-12-30 14:11 (UTC). 159 more taps were left out (the limit of taps for one app).

| Screen | Looks | Pictures | Controls measured | Fault | Mended | On the Kindle |
|---|---|---|---|---|---|---|
| news | ACDEFGIJLMNOWX\`abcd | 50 | 507 |  |  | 25 Dec: 100 %, 140 % serif, 140 % Mono |
| news › A year at the lighthouseTue 22 Dec · Harbour Gazet | O | 4 | 40 |  |  |  |
| news › A year at the lighthouseYesterday · Lamp & Sea | O | 4 | 40 |  |  |  |
| news › All | ACDEGIJLMNOWX\`bcd | 53 | 536 |  |  |  |
| news › All › A year at the lighthouse01:32 · Harbour Gazette | N | 6 | 36 |  |  |  |
| news › All › A year at the lighthouse06:37 · Harbour Gazette | I | 4 | 40 |  |  |  |
| news › All › Bread, salt and a good oven04:32 · Lamp & Sea | N | 6 | 36 |  |  |  |
| news › All › Bread, salt and a good oven09:37 · Lamp & Sea | I | 4 | 40 |  |  |  |
| news › All › Look for news | GI` | 7 | 77 |  |  |  |
| news › All › More | DEGINW` | 7 | 67 |  |  |  |
| news › Bread, salt and a good oven04:32 · Lamp & Sea | N | 6 | 36 |  |  |  |
| news › Bread, salt and a good oven05:32 · Lamp & Sea | G | 4 | 40 |  |  |  |
| news › Bread, salt and a good oven09:37 · Lamp & Sea | I | 4 | 40 |  |  |  |
| news › Bread, salt and a good oven10:55 · Lamp & Sea | A | 4 | 42 |  |  |  |
| news › Bread, salt and a good oven11:00 · Lamp & Sea | X | 6 | 36 |  |  |  |
| news › Bread, salt and a good oven11:07 · Lamp & Sea | C | 4 | 42 |  |  |  |
| news › Bread, salt and a good oven11:09 · Lamp & Sea | \ | 6 | 36 |  |  |  |
| news › Bread, salt and a good oven11:24 · Lamp & Sea | d | 6 | 36 |  |  |  |
| news › Bread, salt and a good oven11:48 · Lamp & Sea | c | 6 | 48 |  |  |  |
| news › Bread, salt and a good oven12:06 · Lamp & Sea | ` | 6 | 36 |  |  |  |
| news › Bread, salt and a good oven12:38 · Lamp & Sea | O | 4 | 40 |  |  |  |
| news › Bread, salt and a good oven12:50 · Lamp & Sea | M | 4 | 50 |  |  |  |
| news › Bread, salt and a good oven13:00 · Lamp & Sea | J | 4 | 36 |  |  |  |
| news › Bread, salt and a good oven20:24 · Lamp & Sea | E | 4 | 41 |  |  |  |
| news › Bread, salt and a good ovenTue 22 Dec · Lamp & Sea | Od | 10 | 76 |  |  |  |
| news › Bread, salt and a good ovenYesterday · Harbour Gaz | Od | 10 | 76 |  |  |  |
| news › Bread, salt and a good ovenYesterday · Lamp & Sea | DW | 10 | 77 | measured off, but right: a title with k or brackets: centred by its capitals |  |  |
| news › Fewer gulls, more terns: the winter count00:55 · L | A | 1 | 11 |  |  |  |
| news › Fewer gulls, more terns: the winter count01:00 · L | X | 2 | 14 |  |  |  |
| news › Fewer gulls, more terns: the winter count01:07 · L | C | 1 | 11 |  |  |  |
| news › Fewer gulls, more terns: the winter count01:09 · L | \ | 1 | 7 |  |  |  |
| news › Fewer gulls, more terns: the winter count01:24 · L | d | 2 | 12 |  |  |  |
| news › Fewer gulls, more terns: the winter count01:48 · L | c | 2 | 18 |  |  |  |
| news › Fewer gulls, more terns: the winter count02:06 · L | ` | 2 | 12 |  |  |  |
| news › Fewer gulls, more terns: the winter count02:38 · L | O | 1 | 10 |  |  |  |
| news › Fewer gulls, more terns: the winter count10:24 · L | E | 1 | 11 |  |  |  |
| news › Fewer gulls, more terns: the winter countMon 21 De | O | 4 | 40 |  |  |  |
| news › Fewer gulls, more terns: the winter countTue 22 De | O | 4 | 40 |  |  |  |
| news › Fewer gulls, more terns: the winter countYesterday | DGNW | 5 | 42 | measured off, but right: a title with k or brackets: centred by its capitals |  |  |
| news › Follow a site | ACDEGIJLMNOWX\`bcd | 45 | 657 |  |  |  |
| news › Follow a site › A site, like nasa.gov | ADNWX | 22 | 1126 |  |  |  |
| news › Follow a site › A site’s address, like nasa.gov | EGILM`bcd | 36 | 1877 |  |  |  |
| news › Follow a site › ANSANews in Italian | ADEGILNWX`bcd | 24 | 314 |  |  |  |
| news › Follow a site › Ars TechnicaTechnology | ADEGILNWX`bcd | 24 | 313 |  |  |  |
| news › Follow a site › BBC NewsWorld news | ADEGILNWX`bcd | 30 | 362 |  |  |  |
| news › Follow a site › Follow ANSA | ALWX | 8 | 114 |  |  |  |
| news › Follow a site › Follow Ars Technica | Db | 4 | 57 |  |  |  |
| news › Follow a site › Follow BBC News | L` | 3 | 41 |  |  |  |
| news › Follow a site › Follow Hacker News | NWc | 5 | 49 |  |  |  |
| news › Follow a site › Follow NPR | Wc | 5 | 49 |  |  |  |
| news › Follow a site › Follow Nature | EIW | 3 | 48 |  |  |  |
| news › Follow a site › Follow Quanta Magazine | L | 2 | 39 |  |  |  |
| news › Follow a site › Hacker NewsWhat programmers read | ADEGILNX`bcd | 23 | 325 |  |  |  |
| news › Follow a site › NASASpace | DEGINW`bcd | 10 | 108 |  |  |  |
| news › Follow a site › NPRNews from the US | ADENWX | 15 | 196 |  |  |  |
| news › Follow a site › NPRNews from the United States | GIL`bcd | 15 | 170 |  |  |  |
| news › Follow a site › NatureScience | DEGILNW`bcd | 11 | 124 |  |  |  |
| news › Follow a site › Next page | c | 3 | 40 |  |  |  |
| news › Follow a site › Quanta MagazineScience and mathematics | DEGINW`bcd | 17 | 205 |  |  |  |
| news › How a clockmaker reads the tide05:24 · Lamp & Sea | E | 3 | 30 |  |  |  |
| news › How a clockmaker reads the tideTue 22 Dec · Lamp & | O | 4 | 40 |  |  |  |
| news › How a clockmaker reads the tideYesterday · Harbour | d | 6 | 36 |  |  |  |
| news › How a clockmaker reads the tideYesterday · Lamp & | ACDGMNWX\ | 41 | 324 | measured off, but right: a title with k or brackets: centred by its capitals |  |  |
| news › Kept | ACDEGIJLMNOWX\`bcd | 18 | 219 |  |  |  |
| news › Kept › Look for news | E`b | 3 | 34 |  |  |  |
| news › Kept › More | DEGW`bc | 7 | 66 |  |  |  |
| news › Kept › The oldest map of the coast is on show again, and | b | 6 | 36 |  |  |  |
| news › Kept › The oldest map of the coast is on show again15:24 | E | 3 | 30 |  |  |  |
| news › Kept › The oldest map of the coast is on show againYester | DW | 10 | 76 | measured off, but right: a title with k or brackets: centred by its capitals |  |  |
| news › Look for news | ACDEFGIJLMNOWX\`abcd | 53 | 549 |  |  |  |
| news › Look for news › A site’s address, like nasa.gov | Fa | 8 | 412 |  |  |  |
| news › Look for news › All | ADEGIJMNWX`bcd | 43 | 440 |  |  |  |
| news › Look for news › Ars TechnicaTechnology | Fa | 4 | 57 |  |  |  |
| news › Look for news › BBC NewsWorld news | Fa | 5 | 65 |  |  |  |
| news › Look for news › Bread, salt and a good oven, and everything else t | b | 6 | 36 |  |  |  |
| news › Look for news › Fewer gulls, more terns: the winter count, and eve | b | 2 | 12 |  |  |  |
| news › Look for news › Fewer gulls, more terns: the winter count02:50 · L | M | 1 | 10 |  |  |  |
| news › Look for news › Fewer gulls, more terns: the winter countYesterday | I | 1 | 10 |  |  |  |
| news › Look for news › Follow a site | d | 3 | 28 |  |  |  |
| news › Look for news › How a clockmaker reads the tideYesterday · Lamp & | c | 6 | 48 |  |  |  |
| news › Look for news › Kept | X | 1 | 10 |  |  |  |
| news › Look for news › More | ADEGIJMNWX`bcd | 14 | 132 |  |  |  |
| news › Look for news › NPRNews from the United States | Fa | 5 | 66 |  |  |  |
| news › Look for news › New | AEMNWXbd | 25 | 244 |  |  |  |
| news › Look for news › Next page | c | 2 | 20 |  |  |  |
| news › Look for news › The bridge is closed on Friday01:37 · Harbour Gaze | I | 1 | 10 |  |  |  |
| news › Look for news › The bridge is closed on Friday04:50 · Harbour Gaze | M | 1 | 10 |  |  |  |
| news › Look for news › The oldest map of the coast is on show again04:37 | I | 3 | 30 |  |  |  |
| news › Look for news › The oldest map of the coast is on show again07:50 | M | 4 | 50 |  |  |  |
| news › Look for news › What the new ferry timetable means for the islands | b | 6 | 36 |  |  |  |
| news › More | ACDEFGIJLMNOWX\`abcd | 20 | 177 |  |  |  |
| news › More › Mark all as read | ADEGIMNWX`bcd | 16 | 215 |  |  |  |
| news › More › Options | ADEFGIMNWX`abcd | 15 | 80 |  |  |  |
| news › More › Sites | ADEFGIMNWX`acd | 15 | 165 |  |  |  |
| news › Next page | c | 2 | 20 |  |  |  |
| news › The Quarterly Review of Lighthouses, Harbours and | Lb | 2 | 22 |  |  |  |
| news › The Quarterly Review of Lighthouses, Harbours and › Harbour Gazettegazette.example · 4 articles | b | 2 | 8 |  |  |  |
| news › The bridge is closed on Friday, and everything els | L | 1 | 10 |  |  |  |
| news › The bridge is closed on Friday02:55 · Harbour Gaze | A | 1 | 11 |  |  |  |
| news › The bridge is closed on Friday03:00 · Harbour Gaze | X | 1 | 7 |  |  |  |
| news › The bridge is closed on Friday03:07 · Harbour Gaze | C | 1 | 11 |  |  |  |
| news › The bridge is closed on Friday03:09 · Harbour Gaze | \ | 1 | 7 |  |  |  |
| news › The bridge is closed on Friday03:24 · Harbour Gaze | d | 1 | 6 |  |  |  |
| news › The bridge is closed on Friday03:48 · Harbour Gaze | c | 2 | 18 |  |  |  |
| news › The bridge is closed on Friday04:06 · Harbour Gaze | ` | 1 | 6 |  |  |  |
| news › The bridge is closed on Friday04:38 · Harbour Gaze | O | 1 | 10 |  |  |  |
| news › The bridge is closed on Friday12:24 · Harbour Gaze | E | 1 | 11 |  |  |  |
| news › The bridge is closed on FridayYesterday · Harbour | DGNW | 4 | 35 |  |  |  |
| news › The bridge is closed on FridayYesterday · Lamp & S | O | 4 | 40 |  |  |  |
| news › The oldest map of the coast is on show again, and | b | 6 | 36 |  |  |  |
| news › The oldest map of the coast is on show again00:32 | G | 3 | 30 |  |  |  |
| news › The oldest map of the coast is on show again04:37 | I | 4 | 40 |  |  |  |
| news › The oldest map of the coast is on show again05:55 | A | 4 | 41 |  |  |  |
| news › The oldest map of the coast is on show again06:00 | X | 6 | 36 |  |  |  |
| news › The oldest map of the coast is on show again06:07 | C | 4 | 41 |  |  |  |
| news › The oldest map of the coast is on show again06:09 | \ | 6 | 36 |  |  |  |
| news › The oldest map of the coast is on show again06:24 | d | 6 | 36 |  |  |  |
| news › The oldest map of the coast is on show again06:48 | c | 6 | 48 |  |  |  |
| news › The oldest map of the coast is on show again07:06 | ` | 6 | 36 |  |  |  |
| news › The oldest map of the coast is on show again07:38 | O | 3 | 30 |  |  |  |
| news › The oldest map of the coast is on show again07:50 | M | 4 | 50 |  |  |  |
| news › The oldest map of the coast is on show again08:00 | J | 4 | 36 |  |  |  |
| news › The oldest map of the coast is on show again15:24 | E | 4 | 41 |  |  |  |
| news › The oldest map of the coast is on show againMon 21 | O | 4 | 40 |  |  |  |
| news › The oldest map of the coast is on show againTue 22 | d | 6 | 36 |  |  |  |
| news › The oldest map of the coast is on show againYester | DNWd | 22 | 149 | measured off, but right: a title with k or brackets: centred by its capitals |  |  |
| news › The storm passes the harbour and every boat is saf | ACDEGIJLMNOWX\`bcd | 88 | 710 |  |  |  |
| news › What the new ferry timetable means for the islands | ACDEGIJLMNOWX\`d | 76 | 626 |  |  |  |

## notes

Last swept 2026-12-30 06:04 (UTC). 77 more taps were left out (the limit of taps for one app). A line cut by the title bar while writing; list numbers off the page.

| Screen | Looks | Pictures | Controls measured | Fault | Mended | On the Kindle |
|---|---|---|---|---|---|---|
| notes | ABCDEFIJLMNOWX`abcd | 38 | 487 | A line cut by the title bar while writing; list numbers off the page. | Both, in every font. | 25 Dec: 100 %, 140 % serif, 140 % Mono |
| notes › A note without a title, about the Left Hand of Dar | ABCDEIJLMNWX`bc | 15 | 136 |  |  |  |
| notes › A note without a title, about the Left Hand of Dar › More | ABCDEIMNWX`b | 18 | 337 |  |  |  |
| notes › A note without a title, about the Left Hand of Dar › Pin | ABCDEIMNWX`b | 12 | 108 |  |  |  |
| notes › A note without a title, about the Left Hand of Dar › Write | ABCDEIMNWX`b | 12 | 198 |  |  |  |
| notes › Ideas for the garden 11#home #ideas · Tomatoes alo | O | 1 | 13 |  |  |  |
| notes › Ideas for the garden 15#home #ideas · Tomatoes alo | O | 1 | 13 |  |  |  |
| notes › Ideas for the garden 19#home #ideas · Tomatoes alo | O | 1 | 13 |  |  |  |
| notes › Ideas for the garden 3#home #ideas · Tomatoes alon | O | 1 | 13 |  |  |  |
| notes › Ideas for the garden 7#home #ideas · Tomatoes alon | O | 1 | 13 |  |  |  |
| notes › Ideas for the garden that goes on for much longer | Lb | 3 | 29 | measured off, but right: a tag too long for its chip ends in "…": the room after it is what no further letter filled |  |  |
| notes › Ideas for the garden that goes on for much longer › More | b | 2 | 24 |  |  |  |
| notes › Ideas for the garden that goes on for much longer › Pin | b | 2 | 16 | measured off, but right: a tag too long for its chip ends in "…": the room after it is what no further letter filled |  |  |
| notes › Ideas for the garden that goes on for much longer › Write | Lb | 2 | 33 |  |  |  |
| notes › Ideas for the garden#home #ideas · Tomatoes along | ABCDEIJMNWX`c | 13 | 144 |  |  |  |
| notes › Ideas for the garden#home #ideas · Tomatoes along › #home | AD | 2 | 26 |  |  |  |
| notes › Ideas for the garden#home #ideas · Tomatoes along › More | ABCDEIMNWX` | 16 | 309 |  |  |  |
| notes › Ideas for the garden#home #ideas · Tomatoes along › Pin | ABCDEIMNWX` | 11 | 123 |  |  |  |
| notes › Ideas for the garden#home #ideas · Tomatoes along › Write | ABCDEIMNWX` | 11 | 185 |  |  |  |
| notes › New note | ABCDEFIJLMNOWX`abcd | 19 | 1040 |  |  |  |
| notes › New note › Checklist | ACDEFIJLMO | 10 | 199 |  |  |  |
| notes › New note › Done | ABCEFIJLMNOWX`abd | 17 | 239 |  |  |  |
| notes › New note › Link | ACDEFIJLMO | 19 | 926 |  |  |  |
| notes › New note › More | ABCDEFIJLMNOWX`abd | 22 | 403 |  |  |  |
| notes › New note › Pin | ABCDEFIJLMNOWX`abd | 18 | 303 |  |  |  |
| notes › New note › Sketch | ACDEFIJLMO | 10 | 209 |  |  |  |
| notes › Next page | c | 2 | 27 |  |  |  |
| notes › Packing list 10#travel · Passport, charger, the Ki | Od | 2 | 20 |  |  |  |
| notes › Packing list 10#travel · Passport, charger, the Ki › More | d | 2 | 34 |  |  |  |
| notes › Packing list 10#travel · Passport, charger, the Ki › Pin | d | 1 | 8 |  |  |  |
| notes › Packing list 14#travel · Passport, charger, the Ki | Od | 2 | 20 |  |  |  |
| notes › Packing list 18#travel · Passport, charger, the Ki | Od | 2 | 20 |  |  |  |
| notes › Packing list 2#travel · Passport, charger, the Kin | Od | 2 | 20 |  |  |  |
| notes › Packing list 2#travel · Passport, charger, the Kin › More | d | 2 | 34 |  |  |  |
| notes › Packing list 2#travel · Passport, charger, the Kin › Pin | d | 1 | 8 |  |  |  |
| notes › Packing list 2#travel · Passport, charger, the Kin › Write | d | 1 | 13 |  |  |  |
| notes › Packing list 6#travel · Passport, charger, the Kin | Od | 2 | 20 |  |  |  |
| notes › Packing list 6#travel · Passport, charger, the Kin › #travel | d | 1 | 8 |  |  |  |
| notes › Packing list 6#travel · Passport, charger, the Kin › More | d | 2 | 34 |  |  |  |
| notes › Packing list 6#travel · Passport, charger, the Kin › Pin | d | 1 | 8 |  |  |  |
| notes › Packing list that goes on for much longer than any | Lb | 3 | 27 | measured off, but right: the same |  |  |
| notes › Packing list that goes on for much longer than any › More | Lb | 3 | 48 |  |  |  |
| notes › Packing list that goes on for much longer than any › Pin | Lb | 3 | 27 | measured off, but right: the same |  |  |
| notes › Packing list that goes on for much longer than any › Write | Lb | 2 | 33 |  |  |  |
| notes › Packing list#travel · Passport, charger, the Kindl | ABCEIJMNWX`c | 12 | 141 |  |  |  |
| notes › Packing list#travel · Passport, charger, the Kindl › #travel | CEIN | 4 | 52 |  |  |  |
| notes › Packing list#travel · Passport, charger, the Kindl › More | ABCEIMNWX` | 15 | 281 |  |  |  |
| notes › Packing list#travel · Passport, charger, the Kindl › Pin | ABCEIMNWX` | 10 | 112 |  |  |  |
| notes › Packing list#travel · Passport, charger, the Kindl › Trip to LisbonSee Packing list. | N | 2 | 25 |  |  |  |
| notes › Packing list#travel · Passport, charger, the Kindl › Write | ABCEIMNWX` | 10 | 165 |  |  |  |
| notes › Recently deleted | ABCDEIJLMNWX`bc | 15 | 136 |  |  |  |
| notes › Recently deleted › Empty | ABCDEIMNWX`b | 12 | 36 |  |  |  |
| notes › Recently deleted › Old shopping listDeleted 2 days ago · 28 days left | ABCDEIMNWX`b | 12 | 81 |  |  |  |
| notes › Recently deleted › Options | ABI | 3 | 21 |  |  |  |
| notes › Search notes | ABCDEFIJLMNOWX`abcd | 61 | 3128 |  |  |  |
| notes › Search notes › A note without a title, about the Left Hand of Dar | ACDEIN | 6 | 62 |  |  |  |
| notes › Search notes › Ideas for the garden that goes on for much longer | L | 1 | 13 |  |  |  |
| notes › Search notes › Ideas for the garden#home #ideas · Tomatoes along | CEN | 3 | 35 |  |  |  |
| notes › Search notes › Packing list that goes on for much longer than any | L | 1 | 12 |  |  |  |
| notes › Search notes › Packing list#travel · Passport, charger, the Kindl | AD | 2 | 28 |  |  |  |
| notes › Search notes › Recently deleted | ADLN | 4 | 40 |  |  |  |
| notes › Search notes › Trip to Lisbon 21#travel · Flights on the 12th, ba | d | 2 | 20 |  |  |  |
| notes › Search notes › Trip to Lisbon that goes on for much longer than a | L | 2 | 30 |  |  |  |
| notes › Trip to Lisbon 1#travel · Flights on the 12th, bac | Od | 3 | 35 |  |  |  |
| notes › Trip to Lisbon 1#travel · Flights on the 12th, bac › More | Od | 3 | 58 |  |  |  |
| notes › Trip to Lisbon 1#travel · Flights on the 12th, bac › Pin | Od | 3 | 34 |  |  |  |
| notes › Trip to Lisbon 1#travel · Flights on the 12th, bac › Write | Od | 5 | 79 |  |  |  |
| notes › Trip to Lisbon 13#travel · Flights on the 12th, ba | Od | 3 | 35 |  |  |  |
| notes › Trip to Lisbon 13#travel · Flights on the 12th, ba › More | d | 2 | 34 |  |  |  |
| notes › Trip to Lisbon 13#travel · Flights on the 12th, ba › Pin | d | 2 | 19 |  |  |  |
| notes › Trip to Lisbon 17#travel · Flights on the 12th, ba | Od | 3 | 35 |  |  |  |
| notes › Trip to Lisbon 17#travel · Flights on the 12th, ba › #travel | d | 2 | 20 |  |  |  |
| notes › Trip to Lisbon 17#travel · Flights on the 12th, ba › More | d | 2 | 34 |  |  |  |
| notes › Trip to Lisbon 17#travel · Flights on the 12th, ba › Pin | d | 2 | 19 |  |  |  |
| notes › Trip to Lisbon 21#travel · Flights on the 12th, ba | Od | 3 | 35 |  |  |  |
| notes › Trip to Lisbon 21#travel · Flights on the 12th, ba › More | d | 2 | 34 |  |  |  |
| notes › Trip to Lisbon 21#travel · Flights on the 12th, ba › Pin | d | 2 | 19 |  |  |  |
| notes › Trip to Lisbon 5#travel · Flights on the 12th, bac | Od | 3 | 35 |  |  |  |
| notes › Trip to Lisbon 5#travel · Flights on the 12th, bac › #travel | d | 2 | 20 |  |  |  |
| notes › Trip to Lisbon 5#travel · Flights on the 12th, bac › More | d | 2 | 34 |  |  |  |
| notes › Trip to Lisbon 5#travel · Flights on the 12th, bac › Pin | d | 2 | 19 |  |  |  |
| notes › Trip to Lisbon 9#travel · Flights on the 12th, bac | Od | 3 | 35 |  |  |  |
| notes › Trip to Lisbon 9#travel · Flights on the 12th, bac › #travel | d | 2 | 20 |  |  |  |
| notes › Trip to Lisbon 9#travel · Flights on the 12th, bac › More | d | 2 | 34 |  |  |  |
| notes › Trip to Lisbon 9#travel · Flights on the 12th, bac › Pin | d | 2 | 19 |  |  |  |
| notes › Trip to Lisbon that goes on for much longer than a | Lb | 5 | 57 | measured off, but right: the same |  |  |
| notes › Trip to Lisbon that goes on for much longer than a › More | Lb | 3 | 48 |  |  |  |
| notes › Trip to Lisbon that goes on for much longer than a › Pin | Lb | 5 | 57 | measured off, but right: the same |  |  |
| notes › Trip to Lisbon that goes on for much longer than a › Write | Lb | 5 | 79 |  |  |  |
| notes › Trip to Lisbon#travel · Flights on the 12th, back | ABCDEIJMNWX`c | 19 | 271 |  |  |  |
| notes › Trip to Lisbon#travel · Flights on the 12th, back › #travel | AEJ | 3 | 50 |  |  |  |
| notes › Trip to Lisbon#travel · Flights on the 12th, back › More | ABCDEIJMNWX` | 17 | 330 |  |  |  |
| notes › Trip to Lisbon#travel · Flights on the 12th, back › Pin | ABCDEIJMNWX` | 17 | 235 |  |  |  |
| notes › Trip to Lisbon#travel · Flights on the 12th, back › Write | ABCDEIJMNWX` | 28 | 466 |  |  |  |

## pet

Last swept 2026-12-31 03:26 (UTC). 2 more taps were left out (the limit of taps for one app).

| Screen | Looks | Pictures | Controls measured | Fault | Mended | On the Kindle |
|---|---|---|---|---|---|---|
| pet | ABCDEFHIJKLMNOPQRSTUVWXYZ[]^_a | 42 | 524 |  |  |  |
| pet › About | ACEIJKLMOQT | 12 | 158 |  |  |  |
| pet › About › Around KindleOS6 places | EILO | 12 | 156 |  |  |  |
| pet › About › Rename | EILO | 4 | 192 |  |  |  |
| pet › About › Say goodbye | EIOQ | 4 | 12 |  |  |  |
| pet › About › What I know about you | EILO | 4 | 36 |  |  |  |
| pet › About › Your birthday14 March | EILQ | 4 | 152 |  |  |  |
| pet › About › Your birthday29 February | O | 1 | 36 | measured off, but right: Measured in the picture (the Companion, Your birthday, lots of data): the ink of 10 stands on the rows of 8, 9 and 11 to 14 beside it (880 to 906, 27 high, as every other day), and those pass; the day under a finger, 29, has 39 above and 40 below. One cell measured 2 px off  |  |  |
| pet › Bookworm | FHPRSVYZa | 9 | 33 |  |  |  |
| pet › Bookworm › Choose the bookworm | FHPSVZ | 6 | 288 |  |  |  |
| pet › Cat | HPRSVYZa | 8 | 29 |  |  |  |
| pet › Cat › Choose the cat | HPSVZ | 5 | 240 |  |  |  |
| pet › Feed | ABCDEIJKLMNOQTUWX[^ | 28 | 487 | measured off, but right: serif, 140 % with larger targets: a food that is neither new nor a favourite has no word under its name; its name stands on one line with Nuts and Seeds beside it (picture read 31 Dec) |  |  |
| pet › Feed › Apple, likes it | BELQUW[^ | 8 | 112 |  |  |  |
| pet › Feed › Berries, loves it | BEO[^ | 5 | 72 |  |  |  |
| pet › Feed › Biscuit, not tried | BEILQUW[ | 8 | 118 |  |  |  |
| pet › Feed › Cake, not tried | ELQUW[^ | 7 | 100 |  |  |  |
| pet › Feed › Carrot, not tried | BELOQUW[^ | 9 | 130 |  |  |  |
| pet › Feed › Cheese, likes it | BELO[^ | 6 | 90 |  |  |  |
| pet › Feed › Fish, not tried | BEO[^ | 5 | 72 |  |  |  |
| pet › Feed › Honey, not tried | BELOW[^ | 7 | 98 |  |  |  |
| pet › Feed › Nuts, not tried | ELUW[^ | 6 | 83 |  |  |  |
| pet › Feed › Porridge, likes it | BEQU[^ | 6 | 83 |  |  |  |
| pet › Feed › Seeds, not tried | BELOQUW[ | 8 | 115 |  |  |  |
| pet › Feed › Soup, not tried | BELOQW[ | 7 | 106 |  |  |  |
| pet › Fox | FHPRSVYZa | 9 | 33 |  |  |  |
| pet › Fox › Choose the fox | FHPSVZ | 6 | 288 |  |  |  |
| pet › Hamster | FHPRSVYZa | 9 | 33 |  |  |  |
| pet › Hamster › Choose the hamster | FHPSVZ | 6 | 288 |  |  |  |
| pet › Heal | ACDEIJKLMNOQTUWX[]^ | 19 | 72 |  |  |  |
| pet › Heal › MedicineOne spoon, against a cold | DEILQU]^ | 8 | 124 |  |  |  |
| pet › Heal › TeaWarm, and good for the tummy | EILQU[]^ | 8 | 119 |  |  |  |
| pet › Heal › ThermometerSee how it is | ELU]^ | 5 | 71 |  |  |  |
| pet › Hedgehog | HPRSVYZa | 8 | 29 |  |  |  |
| pet › Hedgehog › Choose the hedgehog | HPSVZ | 5 | 240 |  |  |  |
| pet › How it is | ABCDEIJKLMNOTUWX[]^_ | 28 | 281 | measured off, but right: Measured in the picture (the Companion, How it is, 140 %, 30 Dec): its capitals stand on the middle of the row as "Fine" and "A bit dusty" above it; the y hangs below |  |  |
| pet › How it is › FunFine | O | 1 | 13 |  |  |  |
| pet › Ink drop | FHPRSVYZa | 9 | 33 |  |  |  |
| pet › Ink drop › Choose the ink drop | FHPSVZ | 6 | 288 |  |  |  |
| pet › Its book | ACIJKMOQT | 9 | 58 |  |  |  |
| pet › Its book › Album29 pictures | O | 5 | 73 |  |  |  |
| pet › Its book › Album5 pictures | IQ | 2 | 27 |  |  |  |
| pet › Its book › Collection23 of 77 | IQ | 6 | 82 |  |  |  |
| pet › Its book › Collection69 of 77 | O | 3 | 43 |  |  |  |
| pet › Its book › DiaryNothing written yet | IOQ | 3 | 32 |  |  |  |
| pet › Its book › Growth29.7 cm · 2.6 kg | IQ | 3 | 37 |  |  |  |
| pet › Its book › Growth40.0 cm · 5.0 kg | O | 1 | 14 |  |  |  |
| pet › Its book › Reading together214 pages | IQ | 5 | 81 |  |  |  |
| pet › Its book › Reading together3460 pages | O | 4 | 49 |  |  |  |
| pet › Its places | ACIJKMOQT | 16 | 132 |  |  |  |
| pet › Its places › Its roomPip is here | Q | 1 | 17 |  |  |  |
| pet › Its places › The bathroomTub, towel and toothbrush | Q | 1 | 17 |  |  |  |
| pet › Its places › The library4 books of yours | Q | 1 | 17 |  |  |  |
| pet › Its places › Tickle Pip | O | 1 | 7 |  |  |  |
| pet › Its things | ABCEIJKLMNOQTUX[^_ | 108 | 1313 |  |  |  |
| pet › Its things › Bell, its own | O^ | 2 | 8 |  |  |  |
| pet › Its things › Bell, on | BEILQU[_ | 8 | 29 |  |  |  |
| pet › Its things › Blocks, 25 leaves | EILQ | 4 | 16 |  |  |  |
| pet › Its things › Blocks, its own | O | 1 | 4 |  |  |  |
| pet › Its things › Cactus, in its room | BEILQU[ | 7 | 27 |  |  |  |
| pet › Its things › Cactus, its own | ^ | 1 | 4 |  |  |  |
| pet › Its things › Cap, its own | O^ | 2 | 8 |  |  |  |
| pet › Its things › Cap, on | BEILU[ | 6 | 23 |  |  |  |
| pet › Its things › Checked wallpaper, 35 leaves | Q[_ | 3 | 10 |  |  |  |
| pet › Its things › Checked wallpaper, its own | ^ | 1 | 4 |  |  |  |
| pet › Its things › Clock, 45 leaves | BEILQU[ | 7 | 27 |  |  |  |
| pet › Its things › Clock, its own | O^ | 2 | 8 |  |  |  |
| pet › Its things › Crown, 120 leaves | BU[_ | 4 | 13 |  |  |  |
| pet › Its things › Crown, its own | ^ | 1 | 4 |  |  |  |
| pet › Its things › Cup, 60 leaves | BEILQ | 5 | 20 |  |  |  |
| pet › Its things › Cup, in its room | O | 1 | 4 |  |  |  |
| pet › Its things › Curtains, in its room | EILQ | 4 | 16 |  |  |  |
| pet › Its things › Curtains, its own | O | 1 | 4 |  |  |  |
| pet › Its things › Dotted rug, in its room | EILQU[ | 6 | 23 |  |  |  |
| pet › Its things › Dotted rug, its own | O^ | 2 | 8 |  |  |  |
| pet › Its things › Dotted wallpaper, 30 leaves | BQU[_ | 5 | 17 |  |  |  |
| pet › Its things › Dotted wallpaper, its own | ^ | 1 | 4 |  |  |  |
| pet › Its things › Flower, in spring | BEILQU[_ | 8 | 7 |  |  |  |
| pet › Its things › Flower, its own | O^ | 2 | 8 |  |  |  |
| pet › Its things › Garland of leaves, in autumn | BEILQU[_ | 8 | 7 |  |  |  |
| pet › Its things › Garland of leaves, its own | O^ | 2 | 8 |  |  |  |
| pet › Its things › Globe, 35 leaves | BEILQU[ | 7 | 27 |  |  |  |
| pet › Its things › Globe, its own | O^ | 2 | 8 |  |  |  |
| pet › Its things › Half-moon glasses, 40 leaves | BEILQU[_ | 8 | 29 |  |  |  |
| pet › Its things › Half-moon glasses, on | O^ | 2 | 8 |  |  |  |
| pet › Its things › Kerchief, 25 leaves | BEILU[_ | 7 | 25 |  |  |  |
| pet › Its things › Kerchief, its own | O^ | 2 | 8 |  |  |  |
| pet › Its things › Key, 35 leaves | BEILU[_ | 7 | 25 |  |  |  |
| pet › Its things › Key, its own | O^ | 2 | 8 |  |  |  |
| pet › Its things › Kite, its own | EIOQ | 4 | 16 |  |  |  |
| pet › Its things › Leaves | BEILOQU[^ | 48 | 420 |  |  |  |
| pet › Its things › Monocle, 50 leaves | ELQU[_ | 6 | 21 |  |  |  |
| pet › Its things › Monocle, its own | O^ | 2 | 8 |  |  |  |
| pet › Its things › Next page | _ | 6 | 66 |  |  |  |
| pet › Its things › Nightcap, 25 leaves | BEILQ[ | 6 | 24 |  |  |  |
| pet › Its things › Nightcap, its own | O^ | 2 | 8 |  |  |  |
| pet › Its things › Party hat, 15 leaves | EILQU[_ | 7 | 25 |  |  |  |
| pet › Its things › Party hat, its own | O^ | 2 | 8 |  |  |  |
| pet › Its things › Scarf, 25 leaves | EILQU[_ | 7 | 25 |  |  |  |
| pet › Its things › Scarf, on | O^ | 2 | 8 |  |  |  |
| pet › Its things › Square glasses, its own | EIOQ[^_ | 7 | 26 |  |  |  |
| pet › Its things › Star rug, 35 leaves | BEILQU[ | 7 | 27 |  |  |  |
| pet › Its things › Star rug, in its room | O^ | 2 | 8 |  |  |  |
| pet › Its things › Starry wallpaper, 45 leaves | BEILQU[_ | 8 | 29 |  |  |  |
| pet › Its things › Starry wallpaper, in its room | O^ | 2 | 8 |  |  |  |
| pet › Its things › Straw hat, in summer | BEILQU[_ | 8 | 7 |  |  |  |
| pet › Its things › Straw hat, its own | O | 1 | 4 |  |  |  |
| pet › Its things › String of lights, 35 leaves | EILQ | 4 | 16 |  |  |  |
| pet › Its things › String of lights, in its room | O | 1 | 4 |  |  |  |
| pet › Its things › Striped rug, 25 leaves | EILQU[ | 6 | 23 |  |  |  |
| pet › Its things › Striped rug, its own | O^ | 2 | 8 |  |  |  |
| pet › Its things › Striped wallpaper, 30 leaves | QU[_ | 4 | 13 |  |  |  |
| pet › Its things › Striped wallpaper, its own | ^ | 1 | 4 |  |  |  |
| pet › Its things › Teddy, 40 leaves | EQ | 2 | 8 |  |  |  |
| pet › Its things › Teddy, its own | O | 1 | 4 |  |  |  |
| pet › Its things › Top hat, 60 leaves | BU[_ | 4 | 13 |  |  |  |
| pet › Its things › Top hat, its own | ^ | 1 | 4 |  |  |  |
| pet › Its things › Wavy wallpaper, 40 leaves | BEILQU[_ | 8 | 29 |  |  |  |
| pet › Its things › Wavy wallpaper, its own | O^ | 2 | 8 |  |  |  |
| pet › Its things › Window box, in spring | EILQ | 4 | 4 |  |  |  |
| pet › Its things › Window box, its own | O | 1 | 4 |  |  |  |
| pet › Its things › Winged glasses, 35 leaves | BEILQU[_ | 8 | 29 |  |  |  |
| pet › Its things › Winged glasses, its own | ^ | 1 | 4 |  |  |  |
| pet › Its things › Wizard’s hat, 80 leaves | BU[_ | 4 | 13 |  |  |  |
| pet › Its things › Wizard’s hat, on | ^ | 1 | 4 |  |  |  |
| pet › Its things › Woolly hat, 20 leaves | BEIQU[_ | 7 | 25 |  |  |  |
| pet › Its things › Woolly hat, its own | O^ | 2 | 8 |  |  |  |
| pet › More | NUWX[^_ | 7 | 72 |  |  |  |
| pet › More › About | W[^ | 6 | 48 |  |  |  |
| pet › More › Its book | UW[ | 6 | 25 |  |  |  |
| pet › More › Its places | [_ | 4 | 23 |  |  |  |
| pet › Next page | Y | 1 | 16 |  |  |  |
| pet › Owl | FHPRSVYZa | 9 | 33 |  |  |  |
| pet › Owl › Choose the owl | FHPSVZ | 6 | 288 |  |  |  |
| pet › Play | ABCEIJKLMNOQTUWX[]^ | 29 | 156 |  |  |  |
| pet › Play › BallA run after it: fun, and tiring | EOQUW[] | 7 | 99 |  |  |  |
| pet › Play › BlocksA tower to build, and to topple | ^ | 1 | 12 |  |  |  |
| pet › Play › GamesPairs, catch, hide and seek, a riddle a day… | EILQW[] | 17 | 284 |  |  |  |
| pet › Play › KiteIts favourite game | EQ[] | 4 | 58 |  |  |  |
| pet › Play › PeekabooA quiet game | ELOQU[]^ | 8 | 118 |  |  |  |
| pet › Play › Pick upUp in the air, and close | L] | 2 | 30 |  |  |  |
| pet › Play › TickleA giggle | ] | 1 | 12 |  |  |  |
| pet › Rabbit | FHPRSVYZa | 9 | 33 |  |  |  |
| pet › Rabbit › Choose the rabbit | FHPSVZ | 6 | 288 |  |  |  |
| pet › Sleep | DEOU] | 5 | 68 |  |  |  |
| pet › Sleep › About | E | 1 | 14 |  |  |  |
| pet › Sleep › Feed | DEOU] | 7 | 81 |  |  |  |
| pet › Sleep › Heal | DEOU] | 5 | 18 |  |  |  |
| pet › Sleep › How it is | DEU] | 6 | 56 | measured off, but right: Measured in the picture (the Companion, How it is, 140 %, 30 Dec): its capitals stand on the middle of the row as "Fine" and "A bit dusty" above it; the y hangs below |  |  |
| pet › Sleep › Its book | EO | 2 | 12 |  |  |  |
| pet › Sleep › Its places | EO | 2 | 14 |  |  |  |
| pet › Sleep › Its things | ] | 6 | 53 |  |  |  |
| pet › Sleep › More | U] | 2 | 19 |  |  |  |
| pet › Sleep › Pip that goes on for muc, asleep | ] | 1 | 11 |  |  |  |
| pet › Sleep › Pip, asleep | EO | 2 | 36 |  |  |  |
| pet › Sleep › Play | DE] | 4 | 23 |  |  |  |
| pet › Sleep › The lamp | EOU] | 4 | 59 |  |  |  |
| pet › Sleep › Wash | DEOU] | 7 | 31 |  |  |  |
| pet › Sleep › What lies on the floor | EU] | 3 | 42 |  |  |  |
| pet › Songbird | FHPRSVYZa | 9 | 33 |  |  |  |
| pet › Songbird › Choose the songbird | FHPSVZ | 6 | 288 |  |  |  |
| pet › Stroke Pip | ABCEIJKMOQTX[^ | 14 | 226 |  |  |  |
| pet › Stroke Pip › About | EIOQ | 5 | 62 |  |  |  |
| pet › Stroke Pip › Feed | BEIOQ[^ | 10 | 118 |  |  |  |
| pet › Stroke Pip › Heal | BEIOQ[^ | 7 | 28 |  |  |  |
| pet › Stroke Pip › How it is | BIQ[^ | 8 | 76 | measured off, but right: Measured in the picture (the Companion, How it is, 140 %, 30 Dec): its capitals stand on the middle of the row as "Fine" and "A bit dusty" above it; the y hangs below |  |  |
| pet › Stroke Pip › Its book | EI | 2 | 12 |  |  |  |
| pet › Stroke Pip › Its places | IOQ | 4 | 26 |  |  |  |
| pet › Stroke Pip › More | B[^ | 3 | 30 |  |  |  |
| pet › Stroke Pip › Play | BEIOQ[^ | 13 | 72 |  |  |  |
| pet › Stroke Pip › Sleep | Q | 1 | 17 |  |  |  |
| pet › Stroke Pip › The lamp | I | 1 | 18 |  |  |  |
| pet › Stroke Pip › Tickle Pip | BEIQ[ | 5 | 77 |  |  |  |
| pet › Stroke Pip › Wash | BEIOQ[^ | 9 | 43 |  |  |  |
| pet › Stroke Pip › What lies on the floor | I | 1 | 18 |  |  |  |
| pet › Stroke Pip › hold Stroke Pip | I | 1 | 18 |  |  |  |
| pet › Talk with Pip | ACJKMNTX | 8 | 143 |  |  |  |
| pet › The lamp | ACJKMNTWX[^ | 11 | 166 |  |  |  |
| pet › The lamp › Feed | W[^ | 6 | 66 |  |  |  |
| pet › The lamp › Heal | W[ | 2 | 8 |  |  |  |
| pet › The lamp › How it is | [^ | 4 | 32 | measured off, but right: Measured in the picture (the Companion, How it is, 140 %, 30 Dec): its capitals stand on the middle of the row as "Fine" and "A bit dusty" above it; the y hangs below |  |  |
| pet › The lamp › More | W[ | 2 | 23 |  |  |  |
| pet › The lamp › Pip, asleep | W[ | 2 | 23 |  |  |  |
| pet › The lamp › Play | W[ | 4 | 18 |  |  |  |
| pet › The lamp › Wake | [ | 1 | 12 |  |  |  |
| pet › The lamp › Wash | W[ | 4 | 18 |  |  |  |
| pet › The lamp › What lies on the floor | W[ | 2 | 23 |  |  |  |
| pet › Tickle Pip | ACJKMTUWX^ | 10 | 154 |  |  |  |
| pet › Tickle Pip › Feed | UW^ | 6 | 64 |  |  |  |
| pet › Tickle Pip › Heal | UW | 2 | 7 |  |  |  |
| pet › Tickle Pip › How it is | W^ | 4 | 32 | measured off, but right: Measured in the picture (the Companion, How it is, 140 %, 30 Dec): its capitals stand on the middle of the row as "Fine" and "A bit dusty" above it; the y hangs below |  |  |
| pet › Tickle Pip › More | UW^ | 3 | 32 |  |  |  |
| pet › Tickle Pip › Play | U^ | 5 | 20 |  |  |  |
| pet › Tickle Pip › Wash | W^ | 4 | 18 |  |  |  |
| pet › Tortoise | FHPRSVYZa | 9 | 33 |  |  |  |
| pet › Tortoise › Choose the tortoise | FHPSVZ | 6 | 288 |  |  |  |
| pet › Wash | ACDEIJKLMNOQTUWX[]^ | 26 | 119 |  |  |  |
| pet › Wash › BathSoap, rinse and a towel | EIOQUW[ | 7 | 92 |  |  |  |
| pet › Wash › Brush teethBest after a meal | EIOW[] | 6 | 88 |  |  |  |
| pet › Wash › PottySome time after a meal | DEQU[] | 6 | 88 |  |  |  |
| pet › Wash › Tidy upSomething lies on the floor | DW] | 3 | 41 |  |  |  |
| pet › What lies on the floor | ACEJKMNOQTX[^ | 13 | 208 |  |  |  |
| pet › What lies on the floor › About | EO | 2 | 28 |  |  |  |
| pet › What lies on the floor › Feed | EOQ[^ | 7 | 83 |  |  |  |
| pet › What lies on the floor › Heal | EOQ[^ | 5 | 20 |  |  |  |
| pet › What lies on the floor › How it is | EQ[^ | 6 | 58 | measured off, but right: Measured in the picture (the Companion, How it is, 140 %, 30 Dec): its capitals stand on the middle of the row as "Fine" and "A bit dusty" above it; the y hangs below |  |  |
| pet › What lies on the floor › Its book | EOQ | 3 | 18 |  |  |  |
| pet › What lies on the floor › Its places | EQ | 3 | 19 |  |  |  |
| pet › What lies on the floor › More | [^ | 2 | 20 |  |  |  |
| pet › What lies on the floor › Play | EOQ[^ | 10 | 55 |  |  |  |
| pet › What lies on the floor › Tickle Pip | O | 1 | 18 |  |  |  |
| pet › What lies on the floor › Wash | EQ[^ | 6 | 28 |  |  |  |
| pet › What lies on the floor › hold Stroke Pip | E | 1 | 18 |  |  |  |
| pet › hold Stroke Pip | ABCJKMNOQTUWX[^ | 15 | 225 |  |  |  |
| pet › hold Stroke Pip › About | OQ | 3 | 34 |  |  |  |
| pet › hold Stroke Pip › Feed | BOUW[^ | 11 | 121 |  |  |  |
| pet › hold Stroke Pip › Heal | BOQUW[ | 6 | 23 |  |  |  |
| pet › hold Stroke Pip › How it is | BQW[^ | 9 | 79 | measured off, but right: Measured in the picture (the Companion, How it is, 140 %, 30 Dec): its capitals stand on the middle of the row as "Fine" and "A bit dusty" above it; the y hangs below |  |  |
| pet › hold Stroke Pip › Its places | O | 1 | 7 |  |  |  |
| pet › hold Stroke Pip › More | BUW[^ | 5 | 52 |  |  |  |
| pet › hold Stroke Pip › Play | BOUW[ | 10 | 49 |  |  |  |
| pet › hold Stroke Pip › Sleep | B | 1 | 12 |  |  |  |
| pet › hold Stroke Pip › Wash | BOQUW[ | 9 | 40 |  |  |  |
| pet › hold Stroke Pip › What lies on the floor | BU | 2 | 24 |  |  |  |

## petbeside

Last swept 2026-12-31 03:26 (UTC).

| Screen | Looks | Pictures | Controls measured | Fault | Mended | On the Kindle |
|---|---|---|---|---|---|---|
| petbeside | ACJKMNRTXYa | 20 | 191 |  |  |  |
| petbeside › Athens4° Partly cloudy14° / 4° | a | 4 | 121 |  |  |  |
| petbeside › Athens5° Clear14° / 4° | RY | 5 | 258 |  |  |  |
| petbeside › Browser | RYa | 3 | 36 |  |  |  |
| petbeside › Calculator | RYa | 3 | 105 |  |  |  |
| petbeside › CalendarFree dayNo events | R | 2 | 54 |  |  |  |
| petbeside › CalendarFree dayNo upcoming events | Ya | 4 | 85 | measured off, but right: a heading at the left margin that can be tapped, not a box: its room is the same above and below |  |  |
| petbeside › Claude | RY | 4 | 75 |  |  |  |
| petbeside › Clock | RYa | 4 | 57 |  |  |  |
| petbeside › Companion | RYa | 7 | 81 |  |  |  |
| petbeside › Cooking | RYa | 4 | 51 | measured off, but right: Mono: the widest line ends in a comma, as wide as an m, and leaves white after itself; the line itself is centred (picture read 31 Dec) |  |  |
| petbeside › Dictionary | RYa | 4 | 48 |  |  |  |
| petbeside › Files | RYa | 3 | 38 |  |  |  |
| petbeside › Flashcards | RYa | 4 | 51 |  |  |  |
| petbeside › Focus | RYa | 4 | 103 |  |  |  |
| petbeside › Gemini | RY | 4 | 83 |  |  |  |
| petbeside › Habits | RYa | 4 | 51 |  |  |  |
| petbeside › Highlights | RY | 2 | 24 |  |  |  |
| petbeside › Journal | RYa | 6 | 65 |  |  |  |
| petbeside › Library | RYa | 4 | 64 |  |  |  |
| petbeside › Local AI | RYa | 8 | 112 |  |  |  |
| petbeside › News | RYa | 4 | 59 |  |  |  |
| petbeside › Next page | Y | 2 | 44 |  |  |  |
| petbeside › Notes | RYa | 4 | 52 |  |  |  |
| petbeside › Receive | RY | 2 | 22 |  |  |  |
| petbeside › Self-test | RY | 12 | 198 |  |  |  |
| petbeside › Settings | RY | 9 | 237 |  |  |  |
| petbeside › Sketch | RYa | 4 | 52 |  |  |  |
| petbeside › Store | RY | 6 | 132 |  |  |  |
| petbeside › TasksAll doneNothing to do | RYa | 4 | 47 |  |  |  |
| petbeside › Today | RY | 5 | 100 |  |  |  |
| petbeside › Wall | RYa | 4 | 6 |  |  |  |
| petbeside › Wallet | RYa | 4 | 51 |  |  |  |
| petbeside › Weather | a | 4 | 121 |  |  |  |
| petbeside › Wikipedia | RYa | 7 | 102 |  |  |  |
| petbeside › hold Athens4° Partly cloudy14° / 4° | a | 1 | 10 |  |  |  |
| petbeside › hold Athens5° Clear14° / 4° | RY | 2 | 16 |  |  |  |
| petbeside › hold Clock | RYa | 3 | 15 |  |  |  |
| petbeside › hold Companion | RYa | 3 | 15 |  |  |  |
| petbeside › hold Cooking | a | 1 | 6 |  |  |  |
| petbeside › hold Files | a | 1 | 6 |  |  |  |
| petbeside › hold News | RY | 2 | 9 |  |  |  |
| petbeside › hold Sketch | a | 1 | 6 |  |  |  |
| petbeside › sb-pic | ACJKMNTX | 8 | 143 |  |  |  |

## petknows

Last swept 2026-12-31 03:26 (UTC).

| Screen | Looks | Pictures | Controls measured | Fault | Mended | On the Kindle |
|---|---|---|---|---|---|---|
| petknows | ACJKMNRTXYa | 40 | 315 |  |  |  |
| petknows › Choose a companion | RYa | 7 | 81 |  |  |  |
| petknows › Forget all you told it9 sentences of 200 | ACJKMNTX | 8 | 24 |  |  |  |
| petknows › I have a dentist appointment at 10.Tuesday, 5 Janu | ACJKMNTX | 8 | 24 |  |  |  |
| petknows › I have an exam.Sunday, 3 January | ACJKMNTX | 8 | 24 |  |  |  |
| petknows › I keep 3 words you looked up; 1 of them you know f | ACJKMNTX | 8 | 24 |  |  |  |
| petknows › Next page | M | 3 | 33 |  |  |  |
| petknows › Tell Pip something | ACJKMNTX | 48 | 2287 |  |  |  |
| petknows › What it looks atReading, habits, your calendar: a | ACJMNTX | 16 | 225 |  |  |  |
| petknows › Your birthday is on 14 March.You told me | ACJKMNTX | 8 | 24 |  |  |  |
| petknows › “I could eat soup every day.”You told me | ACJKMNTX | 8 | 24 |  |  |  |
| petknows › “I don’t like horror.”You told me | ACJKMNTX | 8 | 24 |  |  |  |
| petknows › “I live in Porto.”You told me | ACJMNTX | 7 | 21 |  |  |  |
| petknows › “I love old maps.”You told me | ACJKMNTX | 8 | 24 |  |  |  |
| petknows › “I’m a teacher.”You told me | ACJKMNTX | 8 | 24 |  |  |  |
| petknows › “My best friend is Tiago.”You told me | ACJKMNTX | 8 | 24 |  |  |  |
| petknows › “My grandmother lives in a small house by the sea | ACJMNTX | 7 | 21 |  |  |  |
| petknows › “My name is Ada.”You told me | ACJKMNTX | 8 | 24 |  |  |  |
| petknows › “My sister is called Ana.”You told me | ACJKMNTX | 8 | 24 |  |  |  |
| petknows › “Water” is the habit you keep best: 17 of the last | ACJKMNTX | 8 | 24 |  |  |  |

## petset

Last swept 2026-12-31 03:26 (UTC).

| Screen | Looks | Pictures | Controls measured | Fault | Mended | On the Kindle |
|---|---|---|---|---|---|---|
| petset | ACJKMNRTXYa | 51 | 660 |  |  |  |
| petset › Beside the clock on the chargerIts own day under t | ACJKMNRTXYa | 25 | 439 |  |  |  |
| petset › HomeA widget: how it is, one tap to its roomOff | ACJKMRTY | 24 | 973 |  |  |  |
| petset › Local AI | ACJKMNRTXYa | 25 | 405 |  |  |  |
| petset › Lock screenThe bottom card: asleep at night, with | ACJKMRTY | 32 | 646 |  |  |  |
| petset › Next page | MY | 6 | 93 |  |  |  |
| petset › Notes in the JournalAfter a hard day, or when a bo | MY | 4 | 62 |  |  |  |
| petset › Pip: A question | ACJKMNTX | 8 | 143 |  |  |  |
| petset › Reading alongWho is who, questions and the words y | MY | 2 | 27 |  |  |  |
| petset › SuggestionsOne a day at most, where you ask it; ea | ACJKMNRTXYa | 25 | 355 |  |  |  |
| petset › This Kindle’s model | ACJKMNRTXYa | 28 | 334 |  |  |  |
| petset › Under the pageIt sits there, with a word at a chap | C | 1 | 11 |  |  |  |
| petset › What it looks atTo know you better: your reading, | ACJKMNRTXYa | 25 | 340 |  |  |  |

## petstory

Last swept 2026-12-31 03:26 (UTC).

| Screen | Looks | Pictures | Controls measured | Fault | Mended | On the Kindle |
|---|---|---|---|---|---|---|
| petstory | ACJKMNRTXYa | 25 | 323 |  |  |  |
| petstory › Choose a companion | RYa | 7 | 81 |  |  |  |
| petstory › Next page | M | 2 | 48 |  |  |  |
| petstory › Today12 things | ACJKMNTX | 36 | 267 |  |  |  |

## pettalk

Last swept 2026-12-31 03:26 (UTC).

| Screen | Looks | Pictures | Controls measured | Fault | Mended | On the Kindle |
|---|---|---|---|---|---|---|
| pettalk | ACJKMNRTXYa | 12 | 191 |  |  |  |
| pettalk › Choose a companion | RYa | 7 | 81 |  |  |  |
| pettalk › Earlier talks | ACJMNTX | 9 | 76 |  |  |  |
| pettalk › No | ACJKMNTX | 8 | 121 |  |  |  |
| pettalk › Previous page | M | 2 | 38 |  |  |  |
| pettalk › Remember | ACJKMNTX | 8 | 127 |  |  |  |
| pettalk › Say something to Pip… | ACJKMNTX | 19 | 1031 |  |  |  |
| pettalk › What I know | ACJKMNTX | 36 | 267 |  |  |  |

## quick

Last swept 2026-12-30 16:04 (UTC). 139 more taps were left out (the limit of taps for one app).

| Screen | Looks | Pictures | Controls measured | Fault | Mended | On the Kindle |
|---|---|---|---|---|---|---|
| quick | ABCDEFIJLMNOPQRSUVWXYZ[]^_abcd | 44 | 520 |  |  |  |
| quick › 2 notifications, 2 new | ABDWbc | 6 | 67 |  |  |  |
| quick › 2 notifications, 2 new › Clear all | ABDbc | 5 | 15 |  |  |  |
| quick › 2 notifications, 2 new › Finish the lock screen that goes on for much longe | b | 3 | 29 |  |  |  |
| quick › 2 notifications, 2 new › Finish the lock screenOverdue · 3 days | AB | 5 | 82 |  |  |  |
| quick › 2 notifications, 2 new › Notification settings | ABc | 13 | 138 |  |  |  |
| quick › 2 notifications, 2 new › Options | ABDbc | 5 | 33 |  |  |  |
| quick › 2 notifications, 2 new › Read 30 pagesDue today | AB | 5 | 76 |  |  |  |
| quick › 20 notifications, 20 new | d | 6 | 74 |  |  |  |
| quick › 20 notifications, 20 new › Clear all | d | 1 | 3 |  |  |  |
| quick › 20 notifications, 20 new › Notification settings | d | 4 | 31 |  |  |  |
| quick › 20 notifications, 20 new › Read 30 pages 14Due today | d | 3 | 26 |  |  |  |
| quick › Battery | ABCDEFIJLMNOPQRSUVWYZ[]^_a | 61 | 657 |  |  |  |
| quick › Battery › Less | BCEFIJLMPRSVYZ[]^_a | 25 | 282 |  |  |  |
| quick › Battery › More | BCEFIJLMPRSVYZ[]^_a | 25 | 282 |  |  |  |
| quick › Battery › Next page | MY_ | 4 | 54 |  |  |  |
| quick › Battery › Stop the sunrise | Q | 2 | 24 |  |  |  |
| quick › Battery › Turn Wi‑Fi back onWhen you use the Kindle again | DEL^_a | 11 | 123 |  |  |  |
| quick › Battery › Turn Wi‑Fi off when idleUntouched for the time bel | CDO_ | 8 | 98 |  |  |  |
| quick › Contrast | BCFJPSUVXY[^_ | 19 | 220 |  |  |  |
| quick › Contrast › 2 notifications, 2 new | C | 1 | 14 |  |  |  |
| quick › Contrast › 20 notifications, 20 new | ^ | 6 | 74 |  |  |  |
| quick › Contrast › Battery | CPVX | 9 | 99 |  |  |  |
| quick › Contrast › Contrast | BCJPUVY^_ | 13 | 153 |  |  |  |
| quick › Contrast › Dark | BCFJPSVXY[^ | 15 | 173 |  |  |  |
| quick › Contrast › Kindle UI | CFJPSUVXY[^_ | 12 | 36 | OPEN: OFF box "Leave KindleOS?" 916x94: content 356x32, gaps L280 R280 T29 B33 <- top 29 vs bottom 33 |  |  |
| quick › Contrast › Lock | CFJPSUVXY[^_ | 12 | 0 |  |  |  |
| quick › Contrast › Next page | _ | 1 | 11 |  |  |  |
| quick › Contrast › Previous page | _ | 2 | 20 |  |  |  |
| quick › Contrast › Refresh | CFJPSUVXY[^_ | 51 | 580 |  |  |  |
| quick › Contrast › Screenshot | CJPUVXY[_ | 40 | 447 |  |  |  |
| quick › Contrast › Settings | BCFJPSUVXY[^_ | 65 | 1157 |  |  |  |
| quick › Contrast › Stay on top | BCFJPSUVXY[^_ | 19 | 164 |  |  |  |
| quick › Contrast › Today | CFVXY_ | 25 | 386 |  |  |  |
| quick › Contrast › Wi-Fi | CFJPSUVXY[^_ | 17 | 204 |  |  |  |
| quick › Contrast › Wi-Fi saver | CFJSUXY[^_ | 15 | 146 |  |  |  |
| quick › Dark | ABEIJLMNOQUWZ[]a | 24 | 265 |  |  |  |
| quick › Dark › 2 notifications, 2 new | BN | 2 | 21 |  |  |  |
| quick › Dark › Battery | BJMOQU[] | 19 | 190 |  |  |  |
| quick › Dark › Contrast | EILMO[]a | 11 | 136 |  |  |  |
| quick › Dark › Dark | AJMNOQ]a | 11 | 143 |  |  |  |
| quick › Dark › Kindle UI | ABIJLMOQU]a | 11 | 33 |  |  |  |
| quick › Dark › Lock | AEINOU[]a | 9 | 0 |  |  |  |
| quick › Dark › Night light | AN | 3 | 33 | measured off, but right: the word of what was just done ("toast") stands over the sheet for two seconds, also over this button (picture read 30 Dec) |  |  |
| quick › Dark › Refresh | AEILMOU[]a | 42 | 462 |  |  |  |
| quick › Dark › Screenshot | AEIJMO[]a | 36 | 421 |  |  |  |
| quick › Dark › Settings | ABEIJLMOQUZ[]a | 66 | 1153 |  |  |  |
| quick › Dark › Stay on top | ABEIJMOUZ[]a | 18 | 150 | measured off, but right: the word of what was just done ("toast") stands over the sheet for two seconds, also over this button (picture read 30 Dec) |  |  |
| quick › Dark › Today | EIJLOU[] | 40 | 636 |  |  |  |
| quick › Dark › Wi-Fi | AEIJLMNO[] | 13 | 163 |  |  |  |
| quick › Dark › Wi-Fi saver | EIJMNOQU[]a | 16 | 152 |  |  |  |
| quick › Kindle UI | ABCDEFIJLMNOPQRSUVWXYZ[]^_a | 27 | 81 | OPEN: OFF box "Leave KindleOS?" 916x94: content 356x32, gaps L280 R280 T29 B33 <- top 29 vs bottom 33 |  |  |
| quick › Kindle UI › Cancel | BCDEFJLMOPSUVXYZ[]^a | 84 | 930 |  |  |  |
| quick › Kindle UI › Leave | BCDEFJLMOPQRSUVXYZ[]^a | 43 | 341 |  |  |  |
| quick › Lock | ABCDEFIJLMNOPRSUVWXYZ[]_a | 25 | 0 |  |  |  |
| quick › Next page | _c | 2 | 18 |  |  |  |
| quick › Next page › Kindle UI | _ | 1 | 3 |  |  |  |
| quick › Next page › Previous page | _c | 4 | 37 |  |  |  |
| quick › Next page › Screenshot | _ | 6 | 66 |  |  |  |
| quick › Next page › Settings | _ | 6 | 79 |  |  |  |
| quick › Next page › Stay on top | _ | 1 | 8 |  |  |  |
| quick › Night light | ANW | 5 | 54 | measured off, but right: the word of what was just done ("toast") stands over the sheet for two seconds, also over this button (picture read 30 Dec) |  |  |
| quick › Night light › 2 notifications, 2 new | AN | 2 | 24 |  |  |  |
| quick › Night light › Battery | N | 3 | 26 |  |  |  |
| quick › Night light › Dark | N | 2 | 16 |  |  |  |
| quick › Night light › Kindle UI | N | 1 | 3 |  |  |  |
| quick › Night light › Lock | N | 1 | 0 |  |  |  |
| quick › Night light › Night light | N | 2 | 18 |  |  |  |
| quick › Night light › Refresh | N | 6 | 26 |  |  |  |
| quick › Night light › Screenshot | N | 6 | 26 |  |  |  |
| quick › Night light › Settings | N | 6 | 62 |  |  |  |
| quick › Night light › Stay on top | N | 1 | 6 |  |  |  |
| quick › Night light › Today | N | 6 | 66 |  |  |  |
| quick › Night light › Wi-Fi | AN | 3 | 36 | measured off, but right: the word of what was just done ("toast") stands over the sheet for two seconds, also over this button (picture read 30 Dec) |  |  |
| quick › Night light › Wi-Fi saver | N | 2 | 18 |  |  |  |
| quick › Previous page | _ | 2 | 21 |  |  |  |
| quick › Previous page › 2 notifications, 2 new | _ | 1 | 10 |  |  |  |
| quick › Previous page › Dark | _ | 2 | 19 |  |  |  |
| quick › Previous page › Kindle UI | _ | 1 | 3 |  |  |  |
| quick › Previous page › Lock | _ | 1 | 0 |  |  |  |
| quick › Previous page › Next page | _ | 1 | 11 |  |  |  |
| quick › Previous page › Refresh | _ | 6 | 66 |  |  |  |
| quick › Previous page › Screenshot | _ | 6 | 66 |  |  |  |
| quick › Previous page › Stay on top | _ | 2 | 17 |  |  |  |
| quick › Previous page › Today | _ | 6 | 82 |  |  |  |
| quick › Previous page › Wi-Fi | _ | 2 | 20 |  |  |  |
| quick › Refresh | ABCDEFIJMNOPQRSUVWYZ[]^_a | 105 | 1180 |  |  |  |
| quick › Refresh › All | BCDEFIJMOPRSUVYZ[]^_a | 29 | 558 |  |  |  |
| quick › Refresh › Athens5° Clear12° / 5° | DEFMOZ | 18 | 885 | measured off, but right: Measured in the picture (Weather, the week at 140 % with larger targets, 30 Dec): between its lines the ink of Sat 2 has 54 px above and 53 below, as Sun 3 under it |  |  |
| quick › Refresh › Athens5° Partly cloudy12° / 5° | CI | 6 | 328 |  |  |  |
| quick › Refresh › Athens6° Clear13° / 5° | JPRSUVYa | 22 | 964 | measured off, but right: Measured in the picture (Weather, the week at 140 % with larger targets, 28 Dec evening): between its row's dividing lines the ink of Sun 3 has 54 px above and 53 below, as the rows over it (54 and 54, 55 and 54, 55 and 53, 54 and 53); the measuring took the label's own cell |  |  |
| quick › Refresh › Athens7° Overcast13° / 5° | []^_ | 17 | 477 | measured off, but right: Measured in the picture (Weather, the week at 140 % with larger targets, 28 Dec evening): between its row's dividing lines the ink of Sun 3 has 54 px above and 53 below, as the rows over it (54 and 54, 55 and 54, 55 and 53, 54 and 53); the measuring took the label's own cell |  |  |
| quick › Refresh › Athens9° Overcast13° / 5° | B | 4 | 120 |  |  |  |
| quick › Refresh › Browser | BCDEFIJMPRSUVYZ[^_a | 25 | 331 |  |  |  |
| quick › Refresh › Calculator | BCDEFIJMPRSUVYZ[]^_a | 20 | 692 |  |  |  |
| quick › Refresh › Calendar | CDIMPRYZ[^a | 27 | 519 | measured off, but right: a heading at the left margin that can be tapped, not a box: its room is the same above and below |  |  |
| quick › Refresh › CalendarFree dayNo events | V | 2 | 51 |  |  |  |
| quick › Refresh › CalendarFree dayNo upcoming events | FPSYZa | 12 | 275 | measured off, but right: a heading at the left margin that can be tapped, not a box: its room is the same above and below |  |  |
| quick › Refresh › Claude | BCDEFIJMOPRSUVYZ[^_a | 55 | 731 |  |  |  |
| quick › Refresh › Clock | BCDEFIJMOPRSUVYZ[]^_a | 29 | 409 | OPEN: OFF centred words "07:11" 954x403: content 852x281, gaps L48 R54 T63 B59 <- left 48 vs right 54 |  |  |
| quick › Refresh › Companion | BCDEFIJMOPRSUVYZ[^_a | 30 | 356 |  |  |  |
| quick › Refresh › Cooking | BCDEFIJMOPRSUVYZ[^_a | 32 | 443 |  |  |  |
| quick › Refresh › Dictionary | BCDEFIJMOPRSUVYZ^_a | 34 | 504 |  |  |  |
| quick › Refresh › Files | BCDEFIJMOPSVYZ[^_a | 18 | 192 |  |  |  |
| quick › Refresh › Flashcards | BCDEFIJMOPRSUVY[^_a | 41 | 649 |  |  |  |
| quick › Refresh › Focus | BCDEFIJMOPRSUVYZ[^_a | 35 | 906 |  |  |  |
| quick › Refresh › Gemini | BCDEFIJMOPRSUVYZ[^_a | 44 | 760 |  |  |  |
| quick › Refresh › Habits | BCDEFIJMOPSUVYZ[^_a | 35 | 472 |  |  |  |
| quick › Refresh › Highlights | CDEFIJMOPSVY | 19 | 294 |  |  |  |
| quick › Refresh › Journal | BCDEFIJMOPRSUVYZ[^_a | 42 | 432 |  |  |  |
| quick › Refresh › Library | BCDEFIJMOPRSUVYZ[^_a | 34 | 607 |  |  |  |
| quick › Refresh › News | BCDEFIJMOPRSUVYZ[_a | 35 | 426 | measured off, but right: Mono: the point at the widest line's end is as wide as an m and leaves white after itself; the block itself is centred (picture read 28 Dec) |  |  |
| quick › Refresh › Next page | MY_ | 10 | 154 |  |  |  |
| quick › Refresh › Notes | BCDEFIJMOPQRSUVYZ[]^_a | 40 | 592 |  |  |  |
| quick › Refresh › Previous page | MY_ | 12 | 200 |  |  |  |
| quick › Refresh › Receive | CDEFIJMOSVY | 11 | 132 |  |  |  |
| quick › Refresh › Self-test | CDEIJMPRSVY | 59 | 922 |  |  |  |
| quick › Refresh › Settings | EOV | 12 | 294 |  |  |  |
| quick › Refresh › Sketch | BCDEFIJMOPRSUVYZ[]^_a | 33 | 374 |  |  |  |
| quick › Refresh › Stop the sunrise | Q | 3 | 52 |  |  |  |
| quick › Refresh › Store | CDEIJMPRSVY | 33 | 709 |  |  |  |
| quick › Refresh › Tasks5 open2 due · Finish the lock screen | BCDEIJMU[_ | 14 | 284 |  |  |  |
| quick › Refresh › Tasks5 open2 due · Finish the lock screen that goe | ] | 2 | 31 |  |  |  |
| quick › Refresh › Tasks50 open20 due · Finish the lock screen 1 | O^ | 12 | 299 |  |  |  |
| quick › Refresh › TasksAll doneNothing to do | FPRSVYZa | 10 | 122 |  |  |  |
| quick › Refresh › To-Do | DIJOPQSYZ]^a | 25 | 508 |  |  |  |
| quick › Refresh › Today | EFIJPRV | 24 | 438 |  |  |  |
| quick › Refresh › TodayTeam standup 109:30 | O^ | 11 | 220 |  |  |  |
| quick › Refresh › TodayTeam standup that goes on for much longer tha | ] | 3 | 42 |  |  |  |
| quick › Refresh › TodayTeam standup09:30 | BCDEIJMU[_ | 23 | 410 |  |  |  |
| quick › Refresh › Wall | BCDEFIJMOPRSUVYZ[^_a | 39 | 84 |  |  |  |
| quick › Refresh › Wallet | BCDEFIJMOPSUVYZ[^_a | 34 | 493 |  |  |  |
| quick › Refresh › Weather | BCEJMOPRVZ^ | 33 | 1498 | measured off, but right: Measured in the picture (Weather, the week at 140 % with larger targets, 30 Dec): between its lines the ink of Sat 2 has 54 px above and 53 below, as Sun 3 under it |  |  |
| quick › Refresh › Wikipedia | BDEFIJMORSUVYZ[^_a | 49 | 734 |  |  |  |
| quick › Refresh › Your computer | BCDEFIJMOPRSUVYZ[^_a | 42 | 672 |  |  |  |
| quick › Refresh › hold Athens5° Clear12° / 5° | DEFMOZ | 6 | 56 |  |  |  |
| quick › Refresh › hold Athens5° Partly cloudy12° / 5° | CI | 2 | 19 |  |  |  |
| quick › Refresh › hold Athens6° Clear13° / 5° | JPRSUVYa | 8 | 74 |  |  |  |
| quick › Refresh › hold Athens7° Overcast13° / 5° | []^_ | 4 | 36 |  |  |  |
| quick › Refresh › hold Athens9° Overcast13° / 5° | B | 1 | 10 |  |  |  |
| quick › Refresh › hold Clock | BCDEFIJMOPRSUVYZ[]^_a | 21 | 114 | measured off, but right: the icon and the two lines beside it have the same middle (1062 and 1062 on the picture of 28 Dec), as in the rows of Change widget; the box measured is taller below |  |  |
| quick › Refresh › hold Companion | BCDEFIJMORSUVYZ[^_a | 19 | 103 | measured off, but right: the icon and the two lines beside it have the same middle (1062 and 1062 on the picture of 28 Dec), as in the rows of Change widget; the box measured is taller below |  |  |
| quick › Refresh › hold Cooking | BUZ[_a | 6 | 32 | measured off, but right: the icon and the two lines beside it have the same middle (1062 and 1062 on the picture of 28 Dec), as in the rows of Change widget; the box measured is taller below |  |  |
| quick › Refresh › hold Files | BUZ[^_a | 7 | 38 | measured off, but right: the icon and the two lines beside it have the same middle (1062 and 1062 on the picture of 28 Dec), as in the rows of Change widget; the box measured is taller below |  |  |
| quick › Refresh › hold News | CDEFIJMOPRSVY_ | 14 | 73 | measured off, but right: the icon and the two lines beside it have the same middle (1062 and 1062 on the picture of 28 Dec), as in the rows of Change widget; the box measured is taller below |  |  |
| quick › Refresh › hold Sketch | BUZ]^_a | 7 | 38 | measured off, but right: the icon and the two lines beside it have the same middle (1062 and 1062 on the picture of 28 Dec), as in the rows of Change widget; the box measured is taller below |  |  |
| quick › Screenshot | DEILNOPUWXZ]^a | 67 | 582 |  |  |  |
| quick › Screenshot › All | DEILOPUXZ]^a | 18 | 256 |  |  |  |
| quick › Screenshot › Athens5° Clear12° / 5° | ELOZ | 13 | 508 | measured off, but right: Measured in the picture (Weather, the week at 140 % with larger targets, 30 Dec): between its lines the ink of Sat 2 has 54 px above and 53 below, as Sun 3 under it |  |  |
| quick › Screenshot › Athens5° Partly cloudy12° / 5° | IX | 7 | 244 |  |  |  |
| quick › Screenshot › Athens6° Clear13° / 5° | PUa | 10 | 328 | measured off, but right: Measured in the picture (Weather, the week at 140 % with larger targets, 28 Dec evening): between its row's dividing lines the ink of Sun 3 has 54 px above and 53 below, as the rows over it (54 and 54, 55 and 54, 55 and 53, 54 and 53); the measuring took the label's own cell |  |  |
| quick › Screenshot › Athens7° Overcast13° / 5° | ]^ | 8 | 213 | measured off, but right: Measured in the picture (Weather, the week at 140 % with larger targets, 28 Dec evening): between its row's dividing lines the ink of Sun 3 has 54 px above and 53 below, as the rows over it (54 and 54, 55 and 54, 55 and 53, 54 and 53); the measuring took the label's own cell |  |  |
| quick › Screenshot › Browser | DILP^ | 6 | 89 |  |  |  |
| quick › Screenshot › Calculator | ILOPZ]^a | 8 | 204 |  |  |  |
| quick › Screenshot › Calendar | LOZ^ | 15 | 291 |  |  |  |
| quick › Screenshot › CalendarFree dayNo upcoming events | P | 2 | 49 |  |  |  |
| quick › Screenshot › Claude | ILUXZ^a | 20 | 198 |  |  |  |
| quick › Screenshot › Clock | DEILOPXZ]^ | 14 | 189 |  |  |  |
| quick › Screenshot › Companion | DILPZ | 8 | 78 |  |  |  |
| quick › Screenshot › Cooking | LPX] | 4 | 46 |  |  |  |
| quick › Screenshot › Dictionary | DILPX | 6 | 82 |  |  |  |
| quick › Screenshot › Files | LPUX]^a | 7 | 64 |  |  |  |
| quick › Screenshot › Flashcards | DILOP | 14 | 272 |  |  |  |
| quick › Screenshot › Focus | DLOP | 7 | 191 |  |  |  |
| quick › Screenshot › Gemini | ILUXZa | 12 | 144 |  |  |  |
| quick › Screenshot › Habits | DILP | 4 | 60 |  |  |  |
| quick › Screenshot › Highlights | DILOP | 9 | 138 |  |  |  |
| quick › Screenshot › Journal | DLPUX | 10 | 99 |  |  |  |
| quick › Screenshot › Library | DILOPUZ^a | 17 | 267 |  |  |  |
| quick › Screenshot › News | DOPU | 12 | 136 |  |  |  |
| quick › Screenshot › Notes | DILPXZ] | 10 | 131 |  |  |  |
| quick › Screenshot › Receive | DILOP | 5 | 59 |  |  |  |
| quick › Screenshot › Self-test | DLOP | 16 | 241 |  |  |  |
| quick › Screenshot › Settings | ILP | 12 | 284 |  |  |  |
| quick › Screenshot › Sketch | DILOPUZa | 15 | 181 |  |  |  |
| quick › Screenshot › Store | DILO | 12 | 247 |  |  |  |
| quick › Screenshot › Tasks5 open2 due · Finish the lock screen | DEIX | 5 | 101 |  |  |  |
| quick › Screenshot › Tasks5 open2 due · Finish the lock screen that goe | L] | 3 | 53 |  |  |  |
| quick › Screenshot › Tasks50 open20 due · Finish the lock screen 1 | O | 6 | 189 |  |  |  |
| quick › Screenshot › TasksAll doneNothing to do | Z | 2 | 18 |  |  |  |
| quick › Screenshot › To-Do | ILX^ | 10 | 102 |  |  |  |
| quick › Screenshot › Today | DILOP | 21 | 424 |  |  |  |
| quick › Screenshot › TodayTeam standup 109:30 | O^ | 11 | 220 |  |  |  |
| quick › Screenshot › TodayTeam standup that goes on for much longer tha | L] | 5 | 83 |  |  |  |
| quick › Screenshot › TodayTeam standup09:30 | DEX | 7 | 124 | measured off, but right: a heading at the left margin that can be tapped, not a box: its room is the same above and below |  |  |
| quick › Screenshot › Wall | DILOP | 9 | 18 |  |  |  |
| quick › Screenshot › Wallet | DILPU | 6 | 80 |  |  |  |
| quick › Screenshot › Weather | ILPa | 12 | 489 |  |  |  |
| quick › Screenshot › Wikipedia | DIP] | 9 | 130 |  |  |  |
| quick › Screenshot › Your computer | ILUX]a | 16 | 152 |  |  |  |
| quick › Screenshot › hold Athens5° Clear12° / 5° | ELOZ | 4 | 40 |  |  |  |
| quick › Screenshot › hold Athens5° Partly cloudy12° / 5° | IX | 2 | 20 |  |  |  |
| quick › Screenshot › hold Athens6° Clear13° / 5° | PUa | 3 | 28 |  |  |  |
| quick › Screenshot › hold Athens7° Overcast13° / 5° | ]^ | 2 | 20 |  |  |  |
| quick › Screenshot › hold Clock | DEILOPXZ] | 9 | 53 |  |  |  |
| quick › Screenshot › hold Companion | DILP^ | 5 | 29 |  |  |  |
| quick › Screenshot › hold Files | Z]^a | 4 | 24 |  |  |  |
| quick › Screenshot › hold News | DIOP | 4 | 23 |  |  |  |
| quick › Screenshot › hold Sketch | UZ]^a | 5 | 29 |  |  |  |
| quick › Settings | ABCDEFIJLMNOPQRSUVWXYZ[]^_a | 129 | 2317 |  |  |  |
| quick › Settings › AI assistants | BCEFJLMOSVXYZ[]a | 44 | 506 |  |  |  |
| quick › Settings › About | CEFLMOSVY | 18 | 388 |  |  |  |
| quick › Settings › Accessibility100% | CDEFLMOPSVY | 11 | 176 |  |  |  |
| quick › Settings › Accessibility100% · Left hand | J | 1 | 15 |  |  |  |
| quick › Settings › Accessibility140% | BXZ[]^_a | 17 | 144 |  |  |  |
| quick › Settings › Advanced | CEFLMORSVY | 20 | 317 |  |  |  |
| quick › Settings › App lockOff | BCEFJLMORSVXY[]a | 18 | 199 |  |  |  |
| quick › Settings › AppearanceHigh contrast | V[ | 3 | 38 |  |  |  |
| quick › Settings › AppearanceInk (dark) | CP | 2 | 32 |  |  |  |
| quick › Settings › AppearancePaper | BDEFJLMORSXYZ]^_a | 23 | 307 |  |  |  |
| quick › Settings › Backup & restoreDaily | CEFJLMORSVXY[] | 18 | 226 |  |  |  |
| quick › Settings › Battery87% | X | 3 | 24 |  |  |  |
| quick › Settings › Companion6 places | BCEFJLMORSVXYZ[]a | 63 | 628 |  |  |  |
| quick › Settings › Date & time24-hour | BCEFJLMORSVXYZ[]a | 23 | 247 |  |  |  |
| quick › Settings › Display & refreshClean every 12 | BCEFJLMORSVXYZ[]^_a | 47 | 673 |  |  |  |
| quick › Settings › Home screen | BCDEFJLMOPRSVXYZ[]^_a | 86 | 2124 |  |  |  |
| quick › Settings › KeyboardQWERTY | BCDEFJLMOPRSVXYZ[]^_a | 51 | 548 |  |  |  |
| quick › Settings › Kids profileNot set up | BCEFJLMORSVXY[]a | 74 | 1580 |  |  |  |
| quick › Settings › Known Kindles | BCEFJLMORSVXY[]a | 20 | 183 |  |  |  |
| quick › Settings › Lock screenTab | BCEFJLMORSVXYZ[]^_a | 91 | 1234 |  |  |  |
| quick › Settings › Manage apps | BCEFJLMORSVXY[]a | 76 | 1414 |  |  |  |
| quick › Settings › Manual | CEFLMORSVY | 60 | 1948 |  |  |  |
| quick › Settings › Markdown folderOff | CEFJLMORSVXY[] | 31 | 384 |  |  |  |
| quick › Settings › Name & device | BCDEFJLMOPRSVXYZ[]^_a | 21 | 157 |  |  |  |
| quick › Settings › Next page | MY_ | 14 | 312 |  |  |  |
| quick › Settings › Night lightOff | BCEFJLMORSVXYZ[]a | 24 | 301 |  |  |  |
| quick › Settings › NotificationsAll on | CEFJLMORSVXY[] | 36 | 486 |  |  |  |
| quick › Settings › Previous page | _ | 6 | 79 |  |  |  |
| quick › Settings › Recently deleted2 items | CELMOX[ | 8 | 91 |  |  |  |
| quick › Settings › Recently deletedEmpty | FRSVY | 5 | 55 |  |  |  |
| quick › Settings › Stop the sunrise | Q | 5 | 102 |  |  |  |
| quick › Settings › Store | BCEFJLMORSVXY[]a | 17 | 146 |  |  |  |
| quick › Settings › Support | CEFLMORSVY | 10 | 150 |  |  |  |
| quick › Settings › Weather & locationAthens | BCEFJLMORSVXYZ[]a | 17 | 180 | measured off, but right: Mono's ° is lower on the page than in the measuring: °C, km/h beside it, on the same line, is even |  |  |
| quick › Settings › Wi‑FiOffline | BFO | 4 | 45 |  |  |  |
| quick › Settings › Wi‑FiSimulator | CLRSVY | 6 | 84 |  |  |  |
| quick › Stay on top | ABCDEFIJLMNOPQRSUVWXYZ[]^_a | 38 | 338 | measured off, but right: the word of what was just done ("toast") stands over the sheet for two seconds, also over this button (picture read 30 Dec) |  |  |
| quick › Stay on top › 2 notifications, 2 new | BJQ_ | 4 | 39 |  |  |  |
| quick › Stay on top › Battery | BCDEFIJLPQRSXZ[]a | 38 | 388 |  |  |  |
| quick › Stay on top › Contrast | MOPRSUXY]^ | 10 | 95 |  |  |  |
| quick › Stay on top › Dark | BDEJLMOPQSUVXY[]^_a | 27 | 243 |  |  |  |
| quick › Stay on top › Kindle UI | BCDEFIJLOPQSUVXZ[]^ | 19 | 55 | OPEN: OFF box "Leave KindleOS?" 916x94: content 356x32, gaps L280 R280 T29 B33 <- top 29 vs bottom 33 |  |  |
| quick › Stay on top › Lock | BCDEFIJLMOPQRSUXYZ[]^a | 22 | 0 |  |  |  |
| quick › Stay on top › Next page | _ | 1 | 8 |  |  |  |
| quick › Stay on top › Previous page | _ | 2 | 14 |  |  |  |
| quick › Stay on top › Refresh | BCDEFIJLMOPQRSVYZ[]^a | 79 | 906 |  |  |  |
| quick › Stay on top › Screenshot | BDIJLMQRUVXZ[]^_a | 78 | 700 |  |  |  |
| quick › Stay on top › Settings | BCDEFIJLOPQRSUVXZ[^a | 91 | 1607 |  |  |  |
| quick › Stay on top › Stay on top | BCDEFIJLMOPQRSUVXYZ[]_a | 30 | 336 |  |  |  |
| quick › Stay on top › Today | BCDEFJLOPQSUVXZ[]^_a | 90 | 1281 |  |  |  |
| quick › Stay on top › Wi-Fi | BCDEFIJLMOPQRSXZ[]^_a | 29 | 271 |  |  |  |
| quick › Stay on top › Wi-Fi saver | BCDEFIJLMOPRSUXZ[]^_a | 30 | 315 |  |  |  |
| quick › Today | ABCDEFIJLMNOPQRSUVWXYZ[]^_a | 120 | 1790 | measured off, but right: a fact of its own, whole on its line; the dot stays with the one before it (ui.line) |  |  |
| quick › Today › !! Finish the lock screen that goes on for much lo | L] | 5 | 75 |  |  |  |
| quick › Today › !! Finish the lock screenOverdue since 25 Dec · Wo | BCDEIJMUX_ | 25 | 420 |  |  |  |
| quick › Today › 50 min2 sessions todayStart | BCDEJLX]_ | 20 | 497 |  |  |  |
| quick › Today › 5° ClearAthens · 12° / 5° | DEFL | 11 | 577 |  |  |  |
| quick › Today › 5° Partly cloudyAthens · 12° / 5° | CX | 7 | 275 |  |  |  |
| quick › Today › 7° OvercastAthens · 13° / 5° | []^ | 12 | 337 | measured off, but right: Measured in the picture (Weather, the week at 140 % with larger targets, 28 Dec evening): between its row's dividing lines the ink of Sun 3 has 54 px above and 53 below, as the rows over it (54 and 54, 55 and 54, 55 and 53, 54 and 53); the measuring took the label's own cell |  |  |
| quick › Today › Add | CE | 8 | 158 |  |  |  |
| quick › Today › Add: buy milk, or dentist friday 10:00 | CEFIJLMOPSVY | 63 | 3435 |  |  |  |
| quick › Today › Buy coffee beans that goes on for much longer than | L | 2 | 44 |  |  |  |
| quick › Today › Buy coffee beansErrands | BDEIJ[_ | 18 | 294 |  |  |  |
| quick › Today › Clean the bicycle that goes on for much longer tha | L] | 5 | 75 |  |  |  |
| quick › Today › Clean the bicyclePersonal | BCDEIJMUX_ | 25 | 420 |  |  |  |
| quick › Today › Dentist friday 10:00 | BDRUXZ[]^_a | 64 | 3248 |  |  |  |
| quick › Today › Dinner with Maria 1020:00 – 22:00 · The old harbou | ^ | 1 | 8 |  |  |  |
| quick › Today › Dinner with Maria 1420:00 – 22:00 · The old harbou | ^ | 1 | 8 |  |  |  |
| quick › Today › Dinner with Maria 1820:00 – 22:00 · The old harbou | ^ | 1 | 8 |  |  |  |
| quick › Today › Dinner with Maria 220:00 – 22:00 · The old harbour | ^ | 1 | 8 |  |  |  |
| quick › Today › Dinner with Maria that goes on for much longer tha | ] | 2 | 14 |  |  |  |
| quick › Today › Dinner with Maria20:00 – 22:00 · The old harbour | BCDEIJMX_ | 9 | 95 |  |  |  |
| quick › Today › Next page | MY_ | 11 | 193 |  |  |  |
| quick › Today › No focus yet25 minutes eachStart | Z | 2 | 43 |  |  |  |
| quick › Today › No focus yetA session is 25 minutesStart | RY | 2 | 60 |  |  |  |
| quick › Today › No habits yet | FRZa | 6 | 72 |  |  |  |
| quick › Today › Not written yetWhat would make tomorrow a little b | Va | 4 | 38 |  |  |  |
| quick › Today › Nothing due today | FV | 2 | 28 |  |  |  |
| quick › Today › Nothing scheduled today | R | 2 | 54 |  |  |  |
| quick › Today › Pip that goes on for muc waits to see what you do | ] | 1 | 4 |  |  |  |
| quick › Today › Pip waits to see what you do next.Day 13 together | EIJUX_ | 6 | 89 |  |  |  |
| quick › Today › Pip waits to see what you do next.Day 501 together | ^ | 1 | 4 |  |  |  |
| quick › Today › Read 20 minutes that goes on for much longer than | L] | 3 | 35 |  |  |  |
| quick › Today › Read 20 minutes6-day streak | CEJMX[ | 8 | 99 |  |  |  |
| quick › Today › Read 30 pages that goes on for much longer than an | L] | 5 | 69 |  |  |  |
| quick › Today › Read 30 pagesToday · Every day · Personal | BCDEIJMUX[_ | 28 | 421 |  |  |  |
| quick › Today › Review 5 highlights5 new · about 2 minutes | BCDEJLMUX[] | 11 | 112 |  |  |  |
| quick › Today › Start | DLSUX[ | 12 | 284 |  |  |  |
| quick › Today › Stop the sunrise | Q | 4 | 71 |  |  |  |
| quick › Today › Team standup 109:30 – 10:00 | ^ | 1 | 8 |  |  |  |
| quick › Today › Team standup 1309:30 – 10:00 | ^ | 1 | 8 |  |  |  |
| quick › Today › Team standup 1709:30 – 10:00 | ^ | 1 | 8 |  |  |  |
| quick › Today › Team standup that goes on for much longer than any | ] | 2 | 16 |  |  |  |
| quick › Today › Team standup09:30 – 10:00 | BCDEIMUX[_ | 10 | 101 |  |  |  |
| quick › Today › The Left Hand of Darkness55% · about 22 days left | BCDEFJLMPRSUVXYZ]a | 18 | 38 |  |  |  |
| quick › Today › Walk2-day streak | CI | 2 | 30 |  |  |  |
| quick › Today › Water that goes on for much longer than anybody wo | L] | 3 | 35 |  |  |  |
| quick › Today › Water4-day streak | JX | 3 | 34 |  |  |  |
| quick › Today › Week in review | BCDEFIJLMOPRSUVXYZ[]^_a | 81 | 1432 |  |  |  |
| quick › Today › Written · GoodUp early. Wrote for an hour before t | BCMX[]_ | 16 | 147 |  |  |  |
| quick › Today › Your week in review0 tasks done | FYZ | 7 | 157 |  |  |  |
| quick › Today › Your week in review0 tasks done · 2 h 5 min of foc | EJLX]^_ | 31 | 441 |  |  |  |
| quick › Wi-Fi | ABDEFIJLMNPQRSUVWYZ[]^_a | 34 | 419 |  |  |  |
| quick › Wi-Fi saver | ABCDEFIJLMNOPQRSUVWXYZ[]^_a | 38 | 393 | measured off, but right: the word of what was just done ("toast") stands over the sheet for two seconds, also over this button (picture read 30 Dec) |  |  |
| quick › Wi-Fi saver › 2 notifications, 2 new | ABINQ | 5 | 53 |  |  |  |
| quick › Wi-Fi saver › Battery | ABCDEFILMNOPQRSUVXY[^a | 50 | 543 |  |  |  |
| quick › Wi-Fi saver › Contrast | BDFMOPSXYZ[ | 15 | 152 |  |  |  |
| quick › Wi-Fi saver › Dark | ACDILMNQSUVXY[]^ | 22 | 219 | measured off, but right: the word of what was just done ("toast") stands over the sheet for two seconds, also over this button (picture read 30 Dec) |  |  |
| quick › Wi-Fi saver › Kindle UI | ACDEFILMNOPQRUVXYZ[]^a | 22 | 66 |  |  |  |
| quick › Wi-Fi saver › Lock | ABCDEFIJLMOQRSUVXYZ[]^a | 23 | 0 |  |  |  |
| quick › Wi-Fi saver › Next page | _ | 1 | 8 |  |  |  |
| quick › Wi-Fi saver › Night light | AN | 3 | 36 | measured off, but right: the word of what was just done ("toast") stands over the sheet for two seconds, also over this button (picture read 30 Dec) |  |  |
| quick › Wi-Fi saver › Refresh | ABCDFIJLMNOPQRSUVXYZ[]^a | 97 | 990 |  |  |  |
| quick › Wi-Fi saver › Screenshot | ABDEIMNOPQRVXY[_ | 61 | 711 |  |  |  |
| quick › Wi-Fi saver › Settings | ABCDEFIJLMNOPQRSUVXYZ[]^a | 117 | 2122 |  |  |  |
| quick › Wi-Fi saver › Stay on top | ABCDFIJMNOPQSUVYZ[]^_ | 27 | 239 | measured off, but right: the word of what was just done ("toast") stands over the sheet for two seconds, also over this button (picture read 30 Dec) |  |  |
| quick › Wi-Fi saver › Today | ABCDEFIJLMNOPRSUVX[]^_a | 106 | 1605 |  |  |  |
| quick › Wi-Fi saver › Wi-Fi | ABCDEIJLMOPQRSUVXYZ[]^_a | 33 | 344 | measured off, but right: the word of what was just done ("toast") stands over the sheet for two seconds, also over this button (picture read 30 Dec) |  |  |
| quick › Wi-Fi saver › Wi-Fi saver | ABCDEFIJLMNOPQRSUVXYZ[]^_a | 36 | 393 | measured off, but right: the word of what was just done ("toast") stands over the sheet for two seconds, also over this button (picture read 30 Dec) |  |  |
| quick › Wi-Fi › 2 notifications, 2 new | ANQ] | 4 | 39 |  |  |  |
| quick › Wi-Fi › 20 notifications, 20 new | ^ | 6 | 74 |  |  |  |
| quick › Wi-Fi › Battery | ADFINRSY^_ | 23 | 273 |  |  |  |
| quick › Wi-Fi › Contrast | DFIJMPQSUVY]_a | 18 | 230 |  |  |  |
| quick › Wi-Fi › Dark | FIJLMNPSUV[^_ | 18 | 204 |  |  |  |
| quick › Wi-Fi › Kindle UI | ABDEIJLNPRSUVYZ[]^_ | 19 | 57 | OPEN: OFF box "Leave KindleOS?" 916x94: content 356x32, gaps L280 R280 T29 B33 <- top 29 vs bottom 33 |  |  |
| quick › Wi-Fi › Lock | ABDFIJLMNPQRSUV[]^_ | 19 | 0 |  |  |  |
| quick › Wi-Fi › Next page | _ | 1 | 11 |  |  |  |
| quick › Wi-Fi › Night light | AN | 3 | 36 | measured off, but right: the word of what was just done ("toast") stands over the sheet for two seconds, also over this button (picture read 30 Dec) |  |  |
| quick › Wi-Fi › Refresh | ADFIJLMNPQRSUVY^_a | 67 | 878 |  |  |  |
| quick › Wi-Fi › Screenshot | ABDFJLMNPQRSUVY[]^_ | 76 | 877 |  |  |  |
| quick › Wi-Fi › Settings | ADEIMNPSYZ[^a | 64 | 1191 |  |  |  |
| quick › Wi-Fi › Stay on top | ABDFIJLMNPRSUVY[]^_ | 26 | 249 | measured off, but right: the word of what was just done ("toast") stands over the sheet for two seconds, also over this button (picture read 30 Dec) |  |  |
| quick › Wi-Fi › Today | ABDJLMNPQRSUZ]^a | 69 | 982 |  |  |  |
| quick › Wi-Fi › Wi-Fi | ABDFIJMNRUV[]^_a | 24 | 288 |  |  |  |
| quick › Wi-Fi › Wi-Fi saver | ABDEFIJLMNQRSUVYZ[]^_a | 31 | 309 | measured off, but right: the word of what was just done ("toast") stands over the sheet for two seconds, also over this button (picture read 30 Dec) |  |  |

## receive

Last swept 2026-12-30 06:04 (UTC).

| Screen | Looks | Pictures | Controls measured | Fault | Mended | On the Kindle |
|---|---|---|---|---|---|---|
| receive | ACDEIJMNWXc | 17 | 159 |  |  | 25 Dec: 100 %, 140 % serif, 140 % Mono |
| receive › Next page | c | 2 | 20 |  |  |  |
| receive › Next page › Nothing yetBooks go to the Library, notes to Notes | c | 2 | 20 |  |  |  |
| receive › Next page › Previous page | c | 3 | 31 |  |  |  |
| receive › Nothing yetBooks go to the Library, notes to Notes | ACDEIJMNWXc | 13 | 118 |  |  |  |
| receive › Nothing yetBooks go to the Library, notes to Notes › Next page | c | 1 | 10 |  |  |  |
| receive › Nothing yetBooks go to the Library, notes to Notes › Previous page | c | 3 | 31 |  |  |  |
| receive › Previous page | c | 3 | 31 |  |  |  |
| receive › Previous page › Next page | c | 2 | 20 |  |  |  |
| receive › Previous page › Nothing yetBooks go to the Library, notes to Notes | c | 2 | 20 |  |  |  |

## selftest

Last swept 2026-12-30 06:04 (UTC). 120 more taps were left out (the limit of taps for one app).

| Screen | Looks | Pictures | Controls measured | Fault | Mended | On the Kindle |
|---|---|---|---|---|---|---|
| selftest | ACDEIJMNWXc | 61 | 769 |  |  | 25 Dec: 100 %, 140 % serif, 140 % Mono |
| selftest › FBInk draws a picture on the screenSimulator | c | 6 | 62 |  |  |  |
| selftest › FBInk is installed and knows the screen sizeSimula | N | 6 | 46 |  |  |  |
| selftest › KOReader progress is readSimulator | M | 4 | 73 |  |  |  |
| selftest › Next page | Mc | 11 | 154 |  |  |  |
| selftest › Not run yetTest everythingOver 2½ hours: leave the | ACDEIJMNWXc | 23 | 178 |  |  |  |
| selftest › Not run yetTest everythingOver 2½ hours: leave the › FBInk is installed and knows the screen sizeSi | c | 1 | 8 |  |  |  |
| selftest › Not run yetTest everythingOver 2½ hours: leave the › Remote testingClaude tests this Kindle from yo | N | 1 | 6 |  |  |  |
| selftest › Not run yetTest everythingOver 2½ hours: leave the › Runs on the Kindle onlyThe simulator has no Ki | N | 3 | 22 |  |  |  |
| selftest › Not run yetTest everythingOver 2½ hours: leave the › Save as note | N | 3 | 17 |  |  |  |
| selftest › Receive can open and close its port (iptables)Simu | M | 3 | 55 |  |  |  |
| selftest › Remote testingClaude tests this Kindle from your c | ACDEIJMNWXc | 18 | 149 |  |  |  |
| selftest › Remote testingClaude tests this Kindle from your c › Next page | c | 2 | 15 |  |  |  |
| selftest › Remote testingClaude tests this Kindle from your c › No computer connectedConnect yours to test fro | AN | 5 | 60 |  |  |  |
| selftest › Remote testingClaude tests this Kindle from your c › Remote testingTurns itself off after 4, 8 or 1 | A | 1 | 12 |  |  |  |
| selftest › Runs on the Kindle onlyThe simulator has no Kindle | AN | 11 | 122 |  |  |  |
| selftest › Save as note | ACDEIJMNWXc | 61 | 758 |  |  |  |
| selftest › Save as note › FBInk draws a picture on the screenSimulator | c | 6 | 61 |  |  |  |
| selftest › Save as note › FBInk is installed and knows the screen sizeSimula | A | 5 | 75 |  |  |  |
| selftest › Save as note › Next page | c | 6 | 60 |  |  |  |
| selftest › Save as note › Not run yetTest everythingOver 2½ hours: leave the | ACDEINWXc | 10 | 46 |  |  |  |
| selftest › Save as note › Remote testingClaude tests this Kindle from your c | ACDEINWXc | 16 | 124 |  |  |  |
| selftest › Save as note › Runs on the Kindle onlyThe simulator has no Kindle | A | 5 | 75 |  |  |  |
| selftest › Save as note › Sleep can be held off and allowed againSimulator | Nc | 12 | 107 |  |  |  |
| selftest › The Kindle library is read (cc.db with sqlite3)Sim | c | 6 | 62 |  |  |  |
| selftest › The wake-up alarm can be setSimulator | c | 6 | 62 |  |  |  |
| selftest › The warm light changes and comes backSimulator | c | 6 | 62 |  |  |  |

## settings

Last swept 2026-12-30 16:03 (UTC). 326 more taps were left out (the limit of taps for one app). Explanations cut in serif and Mono; “Serif” 3 px off right after it was chosen.

| Screen | Looks | Pictures | Controls measured | Fault | Mended | On the Kindle |
|---|---|---|---|---|---|---|
| settings | ABCDEGIJMNWX\`c | 75 | 1209 | Explanations cut in serif and Mono; “Serif” 3 px off right after it was chosen. | They wrap; the words are centred again when the font changes. | 25 Dec: 100 %, 140 % serif, 140 % Mono |
| settings › AI assistants | ACDEGIJMNWX\`c | 31 | 355 |  |  | 25 Dec: 100 %, 140 % serif, 140 % Mono |
| settings › AI assistants › ClaudeNot paired with kosbridge on your computer | E | 2 | 33 |  |  |  |
| settings › AI assistants › Your computerNot connected yet | E | 2 | 38 |  |  |  |
| settings › About | ABCDEGIM | 17 | 310 |  |  | 25 Dec: 100 %, 140 % serif, 140 % Mono |
| settings › Accessibility100% | ACDEGIM | 9 | 154 |  |  | 25 Dec: 100 %, 140 % serif, 140 % Mono |
| settings › Accessibility100% · Left hand | J | 1 | 15 |  |  |  |
| settings › Accessibility100% › Left hand | DEGIM | 5 | 75 |  |  |  |
| settings › Accessibility100% › Less | ADEGIM | 7 | 118 |  |  |  |
| settings › Accessibility100% › More | DEGIM | 7 | 105 |  |  |  |
| settings › Accessibility100% › Right hand | DEGIM | 5 | 75 |  |  |  |
| settings › Accessibility140% | BNWX\`c | 18 | 161 | measured off, but right: by its ink it is centred to one pixel (66 above, 64 below) |  | 25 Dec: 100 %, 140 % serif, 140 % Mono |
| settings › Accessibility140% › Left hand | BNX` | 6 | 69 |  |  |  |
| settings › Accessibility140% › Less | BNX` | 8 | 73 |  |  |  |
| settings › Accessibility140% › More | N | 3 | 27 |  |  |  |
| settings › Accessibility140% › Right hand | BNX` | 6 | 69 |  |  |  |
| settings › Advanced | ABCDEGIM | 16 | 233 |  |  | 25 Dec: 100 %, 140 % serif, 140 % Mono |
| settings › App lockOff | ACDEGIJMNWX\`c | 15 | 118 |  |  | 25 Dec: 100 %, 140 % serif, 140 % Mono |
| settings › AppearanceHigh contrast | I | 1 | 16 |  |  |  |
| settings › AppearanceInk (dark) | C | 1 | 17 |  |  |  |
| settings › AppearancePaper | ABDEGJMNWX\`c | 19 | 238 |  |  | 25 Dec: 100 %, 140 % serif, 140 % Mono |
| settings › AppearancePaper › Contrast | E | 1 | 16 |  |  |  |
| settings › AppearancePaper › Paper | N | 2 | 21 |  |  |  |
| settings › AppearancePaper › Sans | X` | 3 | 34 |  |  |  |
| settings › AppearancePaper › Serif | N | 1 | 12 |  |  |  |
| settings › Backup & restoreDaily | ABCDEGIMNWX\` | 24 | 253 |  |  | 25 Dec: 100 %, 140 % serif, 140 % Mono |
| settings › Battery87% | ABCDEGIJMNWX\` | 34 | 368 |  |  | 25 Dec: 100 %, 140 % serif, 140 % Mono |
| settings › Companion6 places | BDEIM | 17 | 190 |  |  |  |
| settings › Companion7 places | ACNX\ | 21 | 173 |  |  |  |
| settings › Date & time24-hour | ABCDEGIJMNWX\`c | 22 | 222 |  |  | 25 Dec: 100 %, 140 % serif, 140 % Mono |
| settings › Date & time24-hour › The Kindle’s ownTap to choose another | BDIM | 24 | 333 |  |  |  |
| settings › Display & refreshClean every 12 | ABCDEGIJMNWX\`c | 38 | 518 |  |  | 25 Dec: 100 %, 140 % serif, 140 % Mono |
| settings › Display & refreshClean every 12 › Follow finger | BDEIMN` | 17 | 226 |  |  |  |
| settings › Display & refreshClean every 12 › Less | BDEIMN` | 15 | 230 |  |  |  |
| settings › Display & refreshClean every 12 › More | BDEIMN` | 15 | 230 |  |  |  |
| settings › Display & refreshClean every 12 › No flash | N | 2 | 23 |  |  |  |
| settings › Display & refreshClean every 12 › Page by page | BDEIMN` | 19 | 274 |  |  |  |
| settings › Home screen | ABCDEGIJMNWX\`c | 64 | 1459 |  |  | 25 Dec: 100 %, 140 % serif, 140 % Mono |
| settings › Home screen › Arrange apps | BDEIM | 23 | 801 |  |  |  |
| settings › Home screen › Battery | BEM | 10 | 284 |  |  |  |
| settings › Home screen › Calendar | DEIM | 8 | 351 |  |  |  |
| settings › Home screen › Clock | BDEIM | 11 | 391 |  |  |  |
| settings › Home screen › Edit categories | BDEIM | 11 | 219 |  |  |  |
| settings › Home screen › Journal | M | 2 | 94 |  |  |  |
| settings › Home screen › Latest note | DI | 6 | 212 |  |  |  |
| settings › Home screen › Less | BDEGIM | 20 | 646 |  |  |  |
| settings › Home screen › More | BDEGIM | 20 | 646 |  |  |  |
| settings › Home screen › Next page | M | 2 | 94 |  |  |  |
| settings › Home screen › Reset order | BDEIM | 6 | 167 |  |  |  |
| settings › Home screen › Start with TodayBefore noon, open the daily page i | N | 6 | 81 |  |  |  |
| settings › Home screen › Weather | I | 3 | 113 |  |  |  |
| settings › KeyboardQWERTY | ABCDEGIJMNWX\`c | 38 | 382 | measured off, but right: a serif Q hangs below the line: centred by the other letters, as in print; measured off, but right: it stands on one line with Normal and Tall beside it: 63 px above their capitals, 61 below |  | 25 Dec: 100 %, 140 % serif, 140 % Mono |
| settings › KeyboardQWERTY › KindleOS keyboardOff: the Kindle’s own keyboard op | N | 3 | 19 |  |  |  |
| settings › KeyboardQWERTY › Next page | M | 1 | 15 |  |  |  |
| settings › KeyboardQWERTY › Try the keyboard here | BDEIMN | 12 | 584 |  |  |  |
| settings › KeyboardQWERTY › Type here to try the keyboard | G` | 4 | 192 |  |  |  |
| settings › Kids profileNot set up | ABCDEGIJMNWX\`c | 74 | 1347 |  |  | 25 Dec: 100 %, 140 % serif, 140 % Mono |
| settings › Known Kindles | ABCDEGIJMNWX\`c | 21 | 182 |  |  | 25 Dec: 100 %, 140 % serif, 140 % Mono |
| settings › Lock screenTab | ABCDEGIJMNWX\`c | 73 | 956 | measured off, but right: a serif Q hangs below the line: centred by the other letters, as in print |  | 25 Dec: 100 %, 140 % serif, 140 % Mono |
| settings › Lock screenTab › Big | BD | 9 | 122 |  |  |  |
| settings › Lock screenTab › Book | BDEIM | 15 | 239 |  |  |  |
| settings › Lock screenTab › Classic | EIM | 12 | 219 |  |  |  |
| settings › Lock screenTab › Days | BDEIM | 16 | 252 |  |  |  |
| settings › Lock screenTab › Habits | BDEIM | 15 | 239 |  |  |  |
| settings › Lock screenTab › Lock now | BDEIM | 5 | 0 |  |  |  |
| settings › Lock screenTab › Minimal | BDEIM | 16 | 248 |  |  |  |
| settings › Lock screenTab › Morning briefUntil noon, instead of the card: weat | M | 2 | 36 |  |  |  |
| settings › Lock screenTab › Next page | M | 3 | 58 |  |  |  |
| settings › Lock screenTab › Pet | BDEIM | 15 | 236 |  |  |  |
| settings › Lock screenTab › Picture | BDEIM | 11 | 179 |  |  |  |
| settings › Lock screenTab › Return QR code“If found, please return to…” | M | 1 | 18 |  |  |  |
| settings › Lock screenTab › Text | BDEIM | 15 | 238 |  |  |  |
| settings › Lock screenTab › Word | BDEIM | 16 | 248 |  |  |  |
| settings › Lock screenTab › e.g. Sam’s Kindle | BDEM | 9 | 456 |  |  |  |
| settings › Manage apps | ABCDEGIJMNWX\`c | 75 | 1168 |  |  | 25 Dec: 100 %, 140 % serif, 140 % Mono |
| settings › Manual | ABCDEGIM` | 54 | 1422 |  |  | 25 Dec: 100 %, 140 % serif, 140 % Mono |
| settings › Markdown folderOff | ABCDEGIMW` | 22 | 262 |  |  | 25 Dec: 100 %, 140 % serif, 140 % Mono |
| settings › Name & device | ABCDEIMNWX\c | 12 | 84 |  |  |  |
| settings › Name & device › Save | ABDEIMNX | 39 | 724 |  |  |  |
| settings › Name & device › Your name | ABDEIMNX | 11 | 525 |  |  |  |
| settings › Name & device | GJ` | 3 | 22 |  |  | 25 Dec: 100 %, 140 % serif, 140 % Mono |
| settings › Name & device › Save | G` | 10 | 102 |  |  |  |
| settings › Name & device › Your name | G` | 3 | 143 |  |  |  |
| settings › Next page | Mc | 10 | 198 |  |  |  |
| settings › Night lightOff | ABCDEGIJMNWX\`c | 26 | 300 |  |  | 25 Dec: 100 %, 140 % serif, 140 % Mono |
| settings › Night lightOff › Custom | BDEIM | 10 | 180 |  |  |  |
| settings › Night lightOff › Off | E | 1 | 16 |  |  |  |
| settings › Night lightOff › Sunset to sunrise | DEI | 4 | 64 |  |  |  |
| settings › Night lightOff › Wind-down30 min before bedtime: a reminder and a l | D | 2 | 32 |  |  |  |
| settings › NotificationsAll on | ABCDEGIJMNWX\` | 46 | 513 |  |  | 25 Dec: 100 %, 140 % serif, 140 % Mono |
| settings › Recently deleted2 items | ABCDEGIMW` | 11 | 126 |  |  | 25 Dec: 100 %, 140 % serif, 140 % Mono |
| settings › Store | ABCDEGIJMNWX\`c | 16 | 127 |  |  | 25 Dec: 100 %, 140 % serif, 140 % Mono |
| settings › Support | ABCDEIM | 8 | 109 |  |  |  |
| settings › Weather & locationAthens | ABCDEGIJMNWX\`c | 15 | 151 | measured off, but right: Mono's ° is lower on the page than in the measuring: °C, km/h beside it, on the same line, is even |  | 25 Dec: 100 %, 140 % serif, 140 % Mono |
| settings › Weather & locationAthens › City name | BDEI | 5 | 247 | measured off, but right: Mono's ° is lower on the page than in the measuring: °C, km/h beside it, on the same line, is even |  |  |
| settings › Weather & locationAthens › Search | BDEI | 4 | 44 | measured off, but right: Mono's ° is lower on the page than in the measuring: °C, km/h beside it, on the same line, is even |  |  |
| settings › Wi‑FiSimulator | ABCDEGIJMNWX\`c | 21 | 208 |  |  | 25 Dec: 100 %, 140 % serif, 140 % Mono |
| settings › Wi‑FiSimulator › Share this Wi‑FiA QR code a phone scans to join | DEI | 3 | 45 |  |  |  |
| settings › Wi‑FiSimulator › Wi‑FiConnected to Simulator | B | 2 | 15 |  |  |  |
| settings › Your computerNot connected | ACNX\ | 16 | 150 |  |  |  |
| settings › Your files | ACNX\ | 13 | 137 |  |  |  |

## sketch

Last swept 2026-12-30 06:04 (UTC). 73 more taps were left out (the limit of taps for one app).

| Screen | Looks | Pictures | Controls measured | Fault | Mended | On the Kindle |
|---|---|---|---|---|---|---|
| sketch | ACDEFIJLMNOWXabcd | 28 | 298 |  |  | 25 Dec: 100 %, 140 % serif, 140 % Mono |
| sketch › New sketch | ACDEFIJLMNOWXabcd | 17 | 328 | measured off, but right: a title with k or brackets: centred by its capitals |  |  |
| sketch › New sketch › More | CDEFIJLMNOWXabcd | 16 | 197 |  |  |  |
| sketch › New sketch › Paper | ACDEFIJLMNOWXabcd | 24 | 448 |  |  |  |
| sketch › New sketch › Redo | A | 1 | 21 |  |  |  |
| sketch › New sketch › Undo | AN | 2 | 38 |  |  |  |
| sketch › Options | ACDEIJLMNOWXbcd | 15 | 141 |  |  |  |
| sketch › Options › Delete | ACDEINWXbcd | 11 | 33 |  |  |  |
| sketch › Options › Export as SVG | ACDEINWXbcd | 11 | 527 |  |  |  |
| sketch › Options › Rename | ACDEINWXbcd | 11 | 527 |  |  |  |
| sketch › Plan of the garden 221 Dec · 1 stroke | O | 1 | 21 |  |  |  |
| sketch › Plan of the garden 421 Dec · 1 stroke | O | 1 | 21 |  |  |  |
| sketch › Plan of the garden 621 Dec · 1 stroke | O | 1 | 21 |  |  |  |
| sketch › Plan of the garden that goes on for much longer th | Lb | 2 | 38 |  |  |  |
| sketch › Plan of the garden that goes on for much longer th › More | b | 2 | 24 |  |  |  |
| sketch › Plan of the garden that goes on for much longer th › Paper | b | 2 | 28 |  |  |  |
| sketch › Plan of the garden21 Dec · 1 stroke | CEIJMc | 6 | 121 |  |  |  |
| sketch › Plan of the garden21 Dec · 1 stroke › More | CEIc | 4 | 61 |  |  |  |
| sketch › Plan of the garden21 Dec · 1 stroke › Paper | CEIc | 5 | 104 |  |  |  |
| sketch › Plan of the garden22 Dec · 1 stroke | DWX | 3 | 55 |  |  |  |
| sketch › Plan of the garden22 Dec · 1 stroke › More | D | 1 | 16 |  |  |  |
| sketch › Plan of the garden22 Dec · 1 stroke › Paper | DWX | 5 | 85 |  |  |  |
| sketch › Plan of the garden27 Dec · 1 stroke | AN | 2 | 38 |  |  |  |
| sketch › Plan of the garden27 Dec · 1 stroke › More | AN | 2 | 32 |  |  |  |
| sketch › Plan of the garden27 Dec · 1 stroke › Paper | AN | 3 | 55 |  |  |  |
| sketch › Plan of the garden27 Dec · 1 stroke › Redo | A | 1 | 21 |  |  |  |
| sketch › Plan of the garden27 Dec · 1 stroke › Undo | AN | 2 | 38 |  |  |  |
| sketch › The harbour 123 Dec · 3 strokes | Od | 2 | 38 |  |  |  |
| sketch › The harbour 123 Dec · 3 strokes › More | Od | 2 | 30 |  |  |  |
| sketch › The harbour 123 Dec · 3 strokes › Paper | d | 2 | 28 |  |  |  |
| sketch › The harbour 323 Dec · 3 strokes | Od | 2 | 38 |  |  |  |
| sketch › The harbour 323 Dec · 3 strokes › More | d | 1 | 15 |  |  |  |
| sketch › The harbour 323 Dec · 3 strokes › Paper | d | 2 | 28 |  |  |  |
| sketch › The harbour 523 Dec · 3 strokes | Od | 2 | 38 |  |  |  |
| sketch › The harbour 523 Dec · 3 strokes › More | d | 1 | 15 |  |  |  |
| sketch › The harbour that goes on for much longer than anyb | Lb | 2 | 38 |  |  |  |
| sketch › The harbour that goes on for much longer than anyb › More | Lb | 3 | 39 |  |  |  |
| sketch › The harbour that goes on for much longer than anyb › Paper | b | 2 | 28 |  |  |  |
| sketch › The harbour23 Dec · 3 strokes | CEIJMc | 6 | 121 |  |  |  |
| sketch › The harbour23 Dec · 3 strokes › More | CEIMc | 5 | 76 |  |  |  |
| sketch › The harbour23 Dec · 3 strokes › Paper | CEIc | 5 | 104 |  |  |  |
| sketch › The harbour24 Dec · 3 strokes | DWX | 3 | 55 |  |  |  |
| sketch › The harbour24 Dec · 3 strokes › More | WX | 2 | 32 |  |  |  |
| sketch › The harbour24 Dec · 3 strokes › Paper | DWX | 5 | 85 |  |  |  |
| sketch › The harbour29 Dec · 3 strokes | AN | 2 | 38 |  |  |  |
| sketch › The harbour29 Dec · 3 strokes › More | A | 1 | 16 |  |  |  |
| sketch › The harbour29 Dec · 3 strokes › Paper | AN | 3 | 55 |  |  |  |
| sketch › The harbour29 Dec · 3 strokes › Redo | A | 1 | 21 |  |  |  |
| sketch › The harbour29 Dec · 3 strokes › Undo | AN | 2 | 38 |  |  |  |

## store

Last swept 2026-12-30 06:04 (UTC). 103 more taps were left out (the limit of taps for one app). Titles in two sizes, an empty page in other letters.

| Screen | Looks | Pictures | Controls measured | Fault | Mended | On the Kindle |
|---|---|---|---|---|---|---|
| store | ACDEGIJMNWX`c | 51 | 825 | Titles in two sizes, an empty page in other letters.; measured off, but right: Measured in the picture (Store, 140 % with larger targets, 30 Dec): 46 px above its ink and 49 below, 1.5 px from the middle: letters on whole pixels in a box that begins at a fraction | Both. | 25 Dec: 100 %, 140 % serif, 140 % Mono |
| store › 2048Slide and join numbered tiles until you make 2 | ACDEGIJMNWX`c | 63 | 533 | measured off, but right: a title with k or brackets: centred by its capitals |  |  |
| store › Categories | ACDEGIJMNWX`c | 17 | 266 |  |  |  |
| store › Categories › Categories | N | 1 | 16 |  |  |  |
| store › Categories › Discover | A | 3 | 65 |  |  |  |
| store › Categories › Fun1 item | N | 1 | 6 |  |  |  |
| store › Categories › Games6 items | AN | 4 | 48 |  |  |  |
| store › Categories › More | ACDEGINWX`c | 11 | 167 |  |  |  |
| store › Categories › Next page | c | 1 | 13 |  |  |  |
| store › Categories › Reading1 item | AN | 2 | 16 |  |  |  |
| store › ChessPlay chess against a built-in engine, from Be | ACDEGIJMNWX`c | 65 | 539 |  |  |  |
| store › Fun | ACDEGIJMNWX`c | 13 | 109 |  |  |  |
| store › Games | ACDEGIJMNWX`c | 23 | 303 | measured off, but right: a title with k or brackets: centred by its capitals |  |  |
| store › Games › 2048Slide and join numbered tiles until you make 2 | N | 6 | 32 |  |  |  |
| store › Games › ChessPlay chess against a built-in engine, from Be | N | 6 | 30 |  |  |  |
| store › Games › MinesweeperClear the field without touching a mine | AN | 10 | 75 |  |  |  |
| store › Games › NonogramsPicture logic puzzles with one answer you | N | 6 | 30 |  |  |  |
| store › Games › SolitaireKlondike patience with draw-1 or draw-3 a | AN | 10 | 76 |  |  |  |
| store › Games › SudokuClassic 9 × 9 number puzzle with three diffi | N | 6 | 32 |  |  |  |
| store › Installed | ACDEGIJMNWX`c | 18 | 288 |  |  |  |
| store › Installed › More | ACDEGINWX`c | 11 | 167 |  |  |  |
| store › Installed › Next page | c | 1 | 15 |  |  |  |
| store › KOReaderReads PDF, DjVu, comics and many more, bes | ACDEGIMNWX` | 30 | 226 |  |  |  |
| store › MinesweeperClear the field without touching a mine | ACDEGIJMNWX`c | 65 | 540 |  |  |  |
| store › More | ACDEGIJMNWX`c | 13 | 193 |  |  |  |
| store › More › Installed | AN | 3 | 46 |  |  |  |
| store › More › Live from your computer | ACDEGIMNWX`c | 20 | 206 |  |  |  |
| store › More › Refresh catalog | N | 5 | 55 | measured off, but right: Measured in the picture (Store, 140 % with larger targets, 30 Dec): 46 px above its ink and 49 below, 1.5 px from the middle: letters on whole pixels in a box that begins at a fraction |  |  |
| store › More › Sources | ACDEGIMNWX`c | 17 | 155 | measured off, but right: a title with k or brackets: centred by its capitals |  |  |
| store › More › Updates | N | 2 | 26 |  |  |  |
| store › News ReaderRead RSS and Atom news feeds page by pa | CDEGIMWX`c | 49 | 419 |  |  |  |
| store › Next page | Mc | 8 | 129 |  |  |  |
| store › NonogramsPicture logic puzzles with one answer you | ACDEGIJMNWX`c | 63 | 527 |  |  |  |
| store › Reading | ACDEGIJMNWX`c | 13 | 131 |  |  |  |
| store › Search | ACDEGIJMNWX`c | 19 | 941 |  |  |  |
| store › Search › Previous page | c | 2 | 21 |  |  |  |
| store › SolitaireKlondike patience with draw-1 or draw-3 a | ACDEGIJMNX`c | 57 | 492 |  |  |  |
| store › Updates | ACDEGIJMNWX`c | 18 | 287 |  |  |  |
| store › Updates › Categories | A | 1 | 20 |  |  |  |
| store › Updates › More | ACDEGINWX`c | 11 | 167 |  |  |  |
| store › Updates › Next page | c | 1 | 15 |  |  |  |
| store › Updates › Updates | A | 1 | 20 |  |  |  |
| store › View | AN | 10 | 75 |  |  |  |
| store › Word SearchFind hidden words in themed letter grid | ACDEGIJMNWX`c | 64 | 528 |  |  |  |
| store › st-ic | W | 6 | 32 |  |  |  |
| store › st-ic lg | ACDEGIJMNWX`c | 64 | 532 |  |  |  |
| store › st-ic lg › Install · 21 KB | CGIX | 4 | 19 |  |  |  |
| store › st-ic lg › Install · 26 KB | AN | 11 | 86 |  |  |  |
| store › st-ic lg › Next pictures | ANX | 16 | 107 |  |  |  |
| store › st-ic lg › Version history4 releases | X | 2 | 8 |  |  |  |

## today

Last swept 2026-12-31 01:12 (UTC). 142 more taps were left out (the limit of taps for one app).

| Screen | Looks | Pictures | Controls measured | Fault | Mended | On the Kindle |
|---|---|---|---|---|---|---|
| today | ACDEFGIJKLMNORWXY`abcd | 92 | 1429 | measured off, but right: a fact of its own, whole on its line; the dot stays with the one before it (ui.line) |  | 25 Dec: 100 %, 140 % serif, 140 % Mono |
| today › !! Finish the lock screen 7Overdue since 21 Dec · | O | 2 | 40 |  |  |  |
| today › !! Finish the lock screen that goes on for much lo | Lb | 5 | 69 |  |  |  |
| today › !! Finish the lock screenOverdue since 21 Dec · Wo | EGIM` | 11 | 199 |  |  |  |
| today › !! Finish the lock screenOverdue since 21 Dec · Wo › Delete | EGI` | 4 | 12 |  |  |  |
| today › !! Finish the lock screenOverdue since 21 Dec · Wo › Due: Mon 21 Dec | ` | 1 | 55 |  |  |  |
| today › !! Finish the lock screenOverdue since 21 Dec · Wo › Next week | ` | 3 | 29 |  |  |  |
| today › !! Finish the lock screenOverdue since 21 Dec · Wo › Today | ` | 3 | 29 |  |  |  |
| today › !! Finish the lock screenOverdue since 21 Dec · Wo › Tomorrow | ` | 3 | 29 |  |  |  |
| today › !! Finish the lock screenOverdue since 21 Dec · Wo › What needs doing? | EGI` | 15 | 800 |  |  |  |
| today › !! Finish the lock screenOverdue since 22 Dec · Wo | D | 2 | 44 |  |  |  |
| today › !! Finish the lock screenOverdue since 22 Dec · Wo › Delete | D | 1 | 3 |  |  |  |
| today › !! Finish the lock screenOverdue since 22 Dec · Wo › What needs doing? | D | 3 | 167 |  |  |  |
| today › !! Finish the lock screenOverdue since 23 Dec · Wo | Wc | 7 | 82 | measured off, but right: Mono's ’ reads lower on the page than in the measuring; the D itself is on the row's middle (768.0 of 767.5) |  |  |
| today › !! Finish the lock screenOverdue since 28 Dec · Wo | AJKNX | 12 | 222 |  |  |  |
| today › 10° OvercastAthens · 13° / 8° · 28% rain | DE | 4 | 206 |  |  |  |
| today › 10° OvercastAthens · 13° / 8° · 28% rain › More | DE | 2 | 20 | measured off, but right: Mono's ° is lower on the page than in the measuring: °C, km/h beside it, on the same line, is even |  |  |
| today › 10° OvercastAthens · 13° / 8° · 28% rain › Places | DE | 2 | 30 |  |  |  |
| today › 11° ClearAthens · 14° / 4° | C | 3 | 164 |  |  |  |
| today › 11° ClearAthens · 14° / 4° › Feels like, 9°, by the hour | C | 1 | 64 |  |  |  |
| today › 11° ClearAthens · 14° / 4° › Fri 1, by the hour | C | 2 | 182 |  |  |  |
| today › 11° ClearAthens · 14° / 4° › Humidity, 62%, by the hour | C | 1 | 40 |  |  |  |
| today › 11° ClearAthens · 14° / 4° › Mon 4, by the hour | C | 2 | 182 |  |  |  |
| today › 11° ClearAthens · 14° / 4° › More | C | 1 | 9 |  |  |  |
| today › 11° ClearAthens · 14° / 4° › Places | C | 1 | 15 |  |  |  |
| today › 11° ClearAthens · 14° / 4° › Refresh | C | 3 | 162 |  |  |  |
| today › 11° ClearAthens · 14° / 4° › Sat 2, by the hour | C | 2 | 182 |  |  |  |
| today › 11° ClearAthens · 14° / 4° › Sun 3, by the hour | C | 2 | 182 |  |  |  |
| today › 11° ClearAthens · 14° / 4° › Thu 31, by the hour | C | 2 | 182 |  |  |  |
| today › 11° ClearAthens · 14° / 4° › Tomorrow, by the hour | C | 2 | 182 |  |  |  |
| today › 11° ClearAthens · 14° / 4° › Wind, 3 km/h, by the hour | C | 1 | 64 |  |  |  |
| today › 11° RainAthens · 13° / 11° · 100% rain | I | 2 | 81 |  |  |  |
| today › 11° RainAthens · 13° / 11° · 100% rain › More | I | 1 | 9 |  |  |  |
| today › 11° RainAthens · 13° / 11° · 100% rain › Places | I | 1 | 14 |  |  |  |
| today › 13° RainAthens · 13° / 11° · 100% rain | MO | 5 | 185 |  |  |  |
| today › 13° RainAthens · 13° / 11° · 98% rain | FLbd | 12 | 296 |  |  |  |
| today › 13° RainAthens · 13° / 11° · 98% rain › More | Fbd | 3 | 27 |  |  |  |
| today › 13° RainAthens · 13° / 11° · 98% rain › Places | Fbd | 8 | 94 |  |  |  |
| today › 13° RainAthens · 13° / 11° · 98% rain › Refresh | d | 4 | 67 |  |  |  |
| today › 24 moreOpen To-Do to see them all | O | 6 | 151 |  |  |  |
| today › 50 min2 sessions todayStart | ACDEGIJKLMNWX`bc | 33 | 875 |  |  |  |
| today › 50 min2 sessions todayStart › Do not disturb | C | 1 | 4 |  |  |  |
| today › 50 min2 sessions todayStart › Focus | C | 2 | 61 |  |  |  |
| today › 50 min2 sessions todayStart › Skip | C | 2 | 61 |  |  |  |
| today › 50 min2 sessions todayStart › Start | C | 2 | 61 |  |  |  |
| today › 50 min2 sessions todayStart › Timer lengths | C | 1 | 15 |  |  |  |
| today › 5° ClearAthens · 14° / 4° | AJKNRXYa | 26 | 1130 |  |  |  |
| today › 9° OvercastAthens · 13° / 8° · 85% rain | Wc | 8 | 235 |  |  |  |
| today › Add | Mb | 9 | 120 |  |  |  |
| today › Add: buy milk, or dentist friday 10:00 | ACEFGIJKLMOY | 65 | 3548 |  |  |  |
| today › Add: buy milk, or dentist friday 10:00 › !! Finish the lock screenOverdue since 26 Dec · Wo | C | 2 | 44 |  |  |  |
| today › Add: buy milk, or dentist friday 10:00 › 11° ClearAthens · 14° / 4° | C | 3 | 164 |  |  |  |
| today › Add: buy milk, or dentist friday 10:00 › 50 min2 sessions todayStart | C | 2 | 61 |  |  |  |
| today › Add: buy milk, or dentist friday 10:00 › Add | C | 4 | 82 |  |  |  |
| today › Add: buy milk, or dentist friday 10:00 › Clean the bicyclePersonal | C | 2 | 44 |  |  |  |
| today › Add: buy milk, or dentist friday 10:00 › Dinner with Maria20:00 – 22:00 · The old harbour | C | 1 | 12 |  |  |  |
| today › Add: buy milk, or dentist friday 10:00 › Pip waits to see what you do next.Day 13 together | C | 1 | 18 |  |  |  |
| today › Add: buy milk, or dentist friday 10:00 › Read 20 minutes6-day streak | C | 1 | 15 |  |  |  |
| today › Add: buy milk, or dentist friday 10:00 › Read 30 pagesToday · Every day · Personal | C | 2 | 42 |  |  |  |
| today › Add: buy milk, or dentist friday 10:00 › Review 5 highlights5 new · about 2 minutes | C | 1 | 12 |  |  |  |
| today › Add: buy milk, or dentist friday 10:00 › Team standup09:30 – 10:00 | C | 1 | 12 |  |  |  |
| today › Add: buy milk, or dentist friday 10:00 › The Left Hand of Darkness55% · about 24 days left | EGI | 3 | 0 |  |  |  |
| today › Add: buy milk, or dentist friday 10:00 › Written · GoodUp early. Wrote for an hour before t | C | 2 | 23 |  |  |  |
| today › Clean the bicycle that goes on for much longer tha | Lb | 5 | 69 |  |  |  |
| today › Clean the bicyclePersonal | ACDEGIJKMNWX`c | 34 | 591 | measured off, but right: Mono's ’ reads lower on the page than in the measuring; the D itself is on the row's middle (768.0 of 767.5) |  |  |
| today › Clean the bicyclePersonal › + New list | C | 1 | 48 |  |  |  |
| today › Clean the bicyclePersonal › Delete | C | 1 | 3 |  |  |  |
| today › Clean the bicyclePersonal › Doesn’t repeat | C | 1 | 24 |  |  |  |
| today › Clean the bicyclePersonal › Due: No date | C | 1 | 55 |  |  |  |
| today › Clean the bicyclePersonal › Next week | C | 2 | 44 |  |  |  |
| today › Clean the bicyclePersonal › None | C | 2 | 44 |  |  |  |
| today › Clean the bicyclePersonal › Save | C | 3 | 64 |  |  |  |
| today › Clean the bicyclePersonal › Today | C | 2 | 44 |  |  |  |
| today › Clean the bicyclePersonal › Tomorrow | C | 2 | 44 |  |  |  |
| today › Clean the bicyclePersonal › What needs doing? | C | 3 | 163 |  |  |  |
| today › Dentist friday 10:00 | DNRWX`abcd | 57 | 2934 | measured off, but right: a fact of its own, whole on its line; the dot stays with the one before it (ui.line) |  |  |
| today › Dentist friday 10:00 › Add | d | 6 | 51 |  |  |  |
| today › Dentist friday 10:00 › Team standup 1709:30 – 10:00 | d | 1 | 8 |  |  |  |
| today › Dentist friday 10:00 › The Left Hand of Darkness55% · about 22 days left | D | 1 | 0 |  |  |  |
| today › Dinner with Maria 1020:00 – 22:00 · The old harbou | Od | 2 | 20 |  |  |  |
| today › Dinner with Maria 1020:00 – 22:00 · The old harbou › Delete | d | 1 | 3 |  |  |  |
| today › Dinner with Maria 1020:00 – 22:00 · The old harbou › Thursday, 24 December20:00 – 22:00 · Today | d | 1 | 8 |  |  |  |
| today › Dinner with Maria 1420:00 – 22:00 · The old harbou | Od | 2 | 20 |  |  |  |
| today › Dinner with Maria 1420:00 – 22:00 · The old harbou › Delete | d | 1 | 3 |  |  |  |
| today › Dinner with Maria 1420:00 – 22:00 · The old harbou › Thursday, 24 December20:00 – 22:00 · Today | d | 1 | 8 |  |  |  |
| today › Dinner with Maria 1820:00 – 22:00 · The old harbou | Od | 2 | 20 |  |  |  |
| today › Dinner with Maria 1820:00 – 22:00 · The old harbou › Delete | d | 1 | 3 |  |  |  |
| today › Dinner with Maria 220:00 – 22:00 · The old harbour | Od | 2 | 20 |  |  |  |
| today › Dinner with Maria 220:00 – 22:00 · The old harbour › Delete | d | 1 | 3 |  |  |  |
| today › Dinner with Maria 220:00 – 22:00 · The old harbour › Thursday, 24 December20:00 – 22:00 · Today | d | 1 | 8 |  |  |  |
| today › Dinner with Maria 620:00 – 22:00 · The old harbour | O | 1 | 12 |  |  |  |
| today › Dinner with Maria that goes on for much longer tha | Lb | 3 | 26 |  |  |  |
| today › Dinner with Maria20:00 – 22:00 · The old harbour | ACDEGIJKMNWX`c | 14 | 160 |  |  |  |
| today › Dinner with Maria20:00 – 22:00 · The old harbour › Delete | CDEGI` | 6 | 18 |  |  |  |
| today › Next page | MYc | 11 | 183 |  |  |  |
| today › No focus yet25 minutes eachStart | a | 2 | 43 |  |  |  |
| today › No focus yetA session is 25 minutesStart | FRY | 3 | 90 |  |  |  |
| today › No habits yet | FRYa | 5 | 66 |  |  |  |
| today › Not written yetWhat does rest look like for you ri | RYa | 6 | 65 |  |  |  |
| today › Not written yetWhat drained your energy today, and | F | 2 | 23 |  |  |  |
| today › Nothing due today | FRYa | 5 | 61 |  |  |  |
| today › Nothing due today › Add a task… | F | 1 | 53 |  |  |  |
| today › Nothing due today › Filter | F | 1 | 18 |  |  |  |
| today › Nothing due today › New task | F | 2 | 37 |  |  |  |
| today › Nothing scheduled today | FRYa | 8 | 185 | measured off, but right: a heading at the left margin that can be tapped, not a box: its room is the same above and below |  |  |
| today › Nothing scheduled today › Next month | F | 2 | 46 |  |  |  |
| today › Nothing scheduled today › Previous month | F | 2 | 44 |  |  |  |
| today › Nothing scheduled today › Subscribed calendars | F | 1 | 15 |  |  |  |
| today › Pip waits to see what you do next.Day 13 together | ACJKNX | 6 | 93 |  |  |  |
| today › Pip waits to see what you do next.Day 13 together › About | C | 1 | 13 |  |  |  |
| today › Pip waits to see what you do next.Day 13 together › Feed | C | 1 | 33 |  |  |  |
| today › Pip waits to see what you do next.Day 13 together › How it is | C | 1 | 12 |  |  |  |
| today › Pip waits to see what you do next.Day 13 together › Its book | C | 1 | 5 |  |  |  |
| today › Pip waits to see what you do next.Day 13 together › Its places | C | 1 | 6 |  |  |  |
| today › Pip waits to see what you do next.Day 13 together › Its things | C | 6 | 84 |  |  |  |
| today › Pip waits to see what you do next.Day 13 together › Play | C | 1 | 6 |  |  |  |
| today › Pip waits to see what you do next.Day 13 together › Stroke Pip | C | 1 | 18 |  |  |  |
| today › Pip waits to see what you do next.Day 13 together › The lamp | C | 1 | 18 |  |  |  |
| today › Pip waits to see what you do next.Day 13 together › Tickle Pip | C | 1 | 18 |  |  |  |
| today › Pip waits to see what you do next.Day 13 together › Wash | C | 1 | 4 |  |  |  |
| today › Pip waits to see what you do next.Day 13 together › What lies on the floor | C | 1 | 18 |  |  |  |
| today › Pip waits to see what you do next.Day 13 together › hold Stroke Pip | C | 1 | 18 |  |  |  |
| today › Pip: A question | AJKNX | 5 | 82 |  |  |  |
| today › Read 20 minutes 16-day streak | O | 6 | 84 |  |  |  |
| today › Read 20 minutes that goes on for much longer than | Lb | 3 | 28 |  |  |  |
| today › Read 20 minutes6-day streak | ACDEGIJKMNWX`c | 19 | 233 |  |  |  |
| today › Read 20 minutes6-day streak › New habit | C | 3 | 172 |  |  |  |
| today › Read 30 pages that goes on for much longer than an | Lb | 5 | 66 |  |  |  |
| today › Read 30 pagesToday · Every day · Personal | ACDEGIJKMNWX`c | 34 | 561 |  |  |  |
| today › Read 30 pagesToday · Every day · Personal › + New list | C | 1 | 48 |  |  |  |
| today › Read 30 pagesToday · Every day · Personal › Delete | C | 1 | 3 |  |  |  |
| today › Read 30 pagesToday · Every day · Personal › Due: Tue 29 Dec | C | 1 | 55 |  |  |  |
| today › Read 30 pagesToday · Every day · Personal › Every dayThe next one is added when this is done | C | 1 | 24 |  |  |  |
| today › Read 30 pagesToday · Every day · Personal › Next week | C | 2 | 42 |  |  |  |
| today › Read 30 pagesToday · Every day · Personal › None | C | 2 | 42 |  |  |  |
| today › Read 30 pagesToday · Every day · Personal › Tomorrow | C | 2 | 42 |  |  |  |
| today › Read 30 pagesToday · Every day · Personal › What needs doing? | C | 3 | 159 |  |  |  |
| today › Review 5 highlights5 new · about 2 minutes | ACDEGIJKLMNWX`bc | 16 | 180 |  |  |  |
| today › Review 5 highlights5 new · about 2 minutes › AgainTomorrow | C | 1 | 12 |  |  |  |
| today › Review 5 highlights5 new · about 2 minutes › More | C | 1 | 9 |  |  |  |
| today › Team standup 109:30 – 10:00 | Od | 2 | 20 |  |  |  |
| today › Team standup 109:30 – 10:00 › Delete | Od | 2 | 6 |  |  |  |
| today › Team standup 109:30 – 10:00 › Edit | Od | 5 | 61 |  |  |  |
| today › Team standup 109:30 – 10:00 › Thursday, 24 December09:30 – 10:00 · Today | d | 1 | 8 |  |  |  |
| today › Team standup 1309:30 – 10:00 | Od | 2 | 20 |  |  |  |
| today › Team standup 1309:30 – 10:00 › Delete | d | 1 | 3 |  |  |  |
| today › Team standup 1309:30 – 10:00 › Thursday, 24 December09:30 – 10:00 · Today | d | 1 | 8 |  |  |  |
| today › Team standup 1709:30 – 10:00 | Od | 2 | 20 |  |  |  |
| today › Team standup 1709:30 – 10:00 › Delete | d | 1 | 3 |  |  |  |
| today › Team standup that goes on for much longer than any | Lb | 3 | 28 |  |  |  |
| today › Team standup09:30 – 10:00 | ACDEGIJKMNWX`c | 14 | 160 |  |  |  |
| today › Team standup09:30 – 10:00 › Delete | CDEGI` | 6 | 18 |  |  |  |
| today › Team standup09:30 – 10:00 › Edit | CDEGI` | 13 | 220 |  |  |  |
| today › The Left Hand of Darkness55% · about 22 days left | ADJKNRWXYac | 11 | 12 |  |  |  |
| today › The Left Hand of Darkness55% · about 24 days left | CEFGILM`b | 9 | 12 |  |  |  |
| today › The forecast comes with Wi‑Fi | ` | 2 | 26 |  |  |  |
| today › The forecast comes with Wi‑Fi › More | ` | 1 | 9 |  |  |  |
| today › The forecast comes with Wi‑Fi › Places | ` | 1 | 10 |  |  |  |
| today › The forecast needs Wi‑Fi | G | 1 | 17 |  |  |  |
| today › The forecast needs Wi‑Fi › More | G | 1 | 9 |  |  |  |
| today › The forecast needs Wi‑Fi › Places | G | 1 | 14 |  |  |  |
| today › Walk that goes on for much longer than anybody wou | L | 1 | 12 |  |  |  |
| today › Week in review | ACDEFGIJKLMNORWXY`abcd | 75 | 1279 |  |  |  |
| today › Week in review › Last week | CDEFGILMO`bd | 43 | 726 |  |  |  |
| today › Week in review › Next page | M | 2 | 49 |  |  |  |
| today › Week in review › Nothing ticked off | DEGILM`bd | 16 | 269 |  |  |  |
| today › Week in review › Save as a note | DEFGIL`b | 13 | 182 |  |  |  |
| today › Week in review › This week | CLd | 11 | 164 |  |  |  |
| today › Written · GoodUp early. Wrote for an hour before t | ACDEGIJKLMNWX`bc | 38 | 392 |  |  |  |
| today › Written · GoodUp early. Wrote for an hour before t › 1 year ago · GreatThe first snow of the winter. | C | 2 | 23 |  |  |  |
| today › Written · GoodUp early. Wrote for an hour before t › Bad | C | 2 | 23 |  |  |  |
| today › Written · GoodUp early. Wrote for an hour before t › History | C | 1 | 8 |  |  |  |
| today › Written · GoodUp early. Wrote for an hour before t › Write as much or as little as you like… | C | 2 | 96 |  |  |  |

## todo

Last swept 2026-12-30 06:04 (UTC). 80 more taps were left out (the limit of taps for one app).

| Screen | Looks | Pictures | Controls measured | Fault | Mended | On the Kindle |
|---|---|---|---|---|---|---|
| todo | ACDEFIJLMNOWXabcd | 33 | 599 | measured off, but right: a fact of its own, whole on its line; the dot stays with the one before it (ui.line) |  | 25 Dec: 100 %, 140 % serif, 140 % Mono |
| todo › !! Finish the lock screen 1Overdue since 21 Dec · | Od | 5 | 69 |  |  |  |
| todo › !! Finish the lock screen 1Overdue since 21 Dec · › + New list | d | 1 | 48 |  |  |  |
| todo › !! Finish the lock screen 1Overdue since 21 Dec · › Delete | d | 1 | 3 |  |  |  |
| todo › !! Finish the lock screen 1Overdue since 21 Dec · › Doesn’t repeat | d | 2 | 28 |  |  |  |
| todo › !! Finish the lock screen 1Overdue since 21 Dec · › Due: Mon 21 Dec | d | 1 | 55 |  |  |  |
| todo › !! Finish the lock screen 1Overdue since 21 Dec · › Next week | d | 3 | 29 |  |  |  |
| todo › !! Finish the lock screen 1Overdue since 21 Dec · › Today | d | 3 | 29 |  |  |  |
| todo › !! Finish the lock screen 1Overdue since 21 Dec · › Tomorrow | d | 3 | 29 |  |  |  |
| todo › !! Finish the lock screen 1Overdue since 21 Dec · › What needs doing? | d | 6 | 307 |  |  |  |
| todo › !! Finish the lock screen that goes on for much lo | Lb | 5 | 69 |  |  |  |
| todo › !! Finish the lock screen that goes on for much lo › + New list | b | 1 | 48 |  |  |  |
| todo › !! Finish the lock screen that goes on for much lo › Delete | b | 1 | 3 |  |  |  |
| todo › !! Finish the lock screen that goes on for much lo › Doesn’t repeat | b | 2 | 28 |  |  |  |
| todo › !! Finish the lock screen that goes on for much lo › Due: Mon 21 Dec | b | 1 | 55 |  |  |  |
| todo › !! Finish the lock screen that goes on for much lo › Next week | b | 3 | 29 |  |  |  |
| todo › !! Finish the lock screen that goes on for much lo › Today | b | 3 | 29 |  |  |  |
| todo › !! Finish the lock screen that goes on for much lo › Tomorrow | b | 3 | 29 |  |  |  |
| todo › !! Finish the lock screen that goes on for much lo › What needs doing? | b | 6 | 307 |  |  |  |
| todo › !! Finish the lock screenOverdue since 21 Dec · Wo | CEIJM | 10 | 208 |  |  |  |
| todo › !! Finish the lock screenOverdue since 21 Dec · Wo › + New list | CEI | 3 | 144 |  |  |  |
| todo › !! Finish the lock screenOverdue since 21 Dec · Wo › Delete | CEI | 3 | 9 |  |  |  |
| todo › !! Finish the lock screenOverdue since 21 Dec · Wo › Doesn’t repeat | CEI | 3 | 73 |  |  |  |
| todo › !! Finish the lock screenOverdue since 21 Dec · Wo › Due: Mon 21 Dec | CEI | 3 | 166 |  |  |  |
| todo › !! Finish the lock screenOverdue since 21 Dec · Wo › Next week | CEI | 6 | 124 |  |  |  |
| todo › !! Finish the lock screenOverdue since 21 Dec · Wo › Today | CEI | 6 | 124 |  |  |  |
| todo › !! Finish the lock screenOverdue since 21 Dec · Wo › Tomorrow | CEI | 6 | 124 |  |  |  |
| todo › !! Finish the lock screenOverdue since 21 Dec · Wo › What needs doing? | CEI | 9 | 493 |  |  |  |
| todo › !! Finish the lock screenOverdue since 22 Dec · Wo | DX | 5 | 75 |  |  |  |
| todo › !! Finish the lock screenOverdue since 22 Dec · Wo › + New list | X | 1 | 48 |  |  |  |
| todo › !! Finish the lock screenOverdue since 22 Dec · Wo › Delete | DX | 2 | 6 |  |  |  |
| todo › !! Finish the lock screenOverdue since 22 Dec · Wo › Doesn’t repeat | X | 2 | 30 |  |  |  |
| todo › !! Finish the lock screenOverdue since 22 Dec · Wo › Due: Tue 22 Dec | X | 1 | 56 |  |  |  |
| todo › !! Finish the lock screenOverdue since 22 Dec · Wo › Next week | X | 3 | 31 |  |  |  |
| todo › !! Finish the lock screenOverdue since 22 Dec · Wo › Today | X | 3 | 31 |  |  |  |
| todo › !! Finish the lock screenOverdue since 22 Dec · Wo › Tomorrow | X | 3 | 31 |  |  |  |
| todo › !! Finish the lock screenOverdue since 22 Dec · Wo › What needs doing? | DX | 9 | 474 |  |  |  |
| todo › !! Finish the lock screenOverdue since 23 Dec · Wo | Wc | 7 | 82 | measured off, but right: Mono's ’ reads lower on the page than in the measuring; the D itself is on the row's middle (768.0 of 767.5) |  |  |
| todo › !! Finish the lock screenOverdue since 27 Dec · Wo | AN | 5 | 75 |  |  |  |
| todo › !! Finish the lock screenOverdue since 27 Dec · Wo › + New list | N | 1 | 48 |  |  |  |
| todo › !! Finish the lock screenOverdue since 27 Dec · Wo › Delete | AN | 2 | 6 |  |  |  |
| todo › !! Finish the lock screenOverdue since 27 Dec · Wo › Doesn’t repeat | N | 2 | 30 |  |  |  |
| todo › !! Finish the lock screenOverdue since 27 Dec · Wo › Due: Sun 27 Dec | N | 1 | 56 |  |  |  |
| todo › !! Finish the lock screenOverdue since 27 Dec · Wo › Next week | N | 3 | 31 |  |  |  |
| todo › !! Finish the lock screenOverdue since 27 Dec · Wo › Today | N | 3 | 31 |  |  |  |
| todo › !! Finish the lock screenOverdue since 27 Dec · Wo › Tomorrow | N | 3 | 31 |  |  |  |
| todo › !! Finish the lock screenOverdue since 27 Dec · Wo › What needs doing? | AN | 9 | 470 |  |  |  |
| todo › Add a task… | ACDEFIJLMNOWXabcd | 49 | 2746 | measured off, but right: a fact of its own, whole on its line; the dot stays with the one before it (ui.line) |  |  |
| todo › Add a task… › !! Finish the lock screenOverdue since 27 Dec · Wo | AN | 5 | 75 |  |  |  |
| todo › Add a task… › Buy coffee beansErrands | A | 2 | 44 |  |  |  |
| todo › Add a task… › Clean the bicyclePersonal | AN | 5 | 75 |  |  |  |
| todo › Add a task… › Clear completed | AN | 2 | 6 |  |  |  |
| todo › Add a task… › Filter | N | 2 | 30 |  |  |  |
| todo › Add a task… › Read 30 pagesToday · Every day · Personal | AN | 5 | 69 |  |  |  |
| todo › Add a task… › Recently deleted | AN | 2 | 18 |  |  |  |
| todo › Buy coffee beansErrands | A | 2 | 44 |  |  |  |
| todo › Clean the bicycle 5Personal | Od | 5 | 69 |  |  |  |
| todo › Clean the bicycle that goes on for much longer tha | Lb | 5 | 69 |  |  |  |
| todo › Clean the bicyclePersonal | ACDEIJMNWXc | 27 | 440 | measured off, but right: Mono's ’ reads lower on the page than in the measuring; the D itself is on the row's middle (768.0 of 767.5) |  |  |
| todo › Clean the bicyclePersonal › Delete | IN | 2 | 6 |  |  |  |
| todo › Clean the bicyclePersonal › What needs doing? | IN | 9 | 470 |  |  |  |
| todo › Clear completed | ACDEIJLMNOWXbc | 14 | 42 |  |  |  |
| todo › Filter | ACDEFIJLMNOWXabcd | 24 | 413 |  |  |  |
| todo › Filter › All tasks | ACDEFIJLMNOXabd | 29 | 571 | measured off, but right: Measured in the picture (To-Do, 140 % with larger targets, 30 Dec): 45 px above the capitals and 48 below, 1.5 px from the middle: letters on whole pixels in a box that begins at a fraction |  |  |
| todo › Filter › Completed | ACDEFIJLMNOXabd | 18 | 272 |  |  |  |
| todo › Filter › Errands | ACDEIJLMNOXbd | 23 | 414 | measured off, but right: a task that is done, struck through and in gray: its line counts as ink (picture read 30 Dec); the rows around it pass |  |  |
| todo › Filter › Personal | ACDEFIJLMNOXabd | 27 | 496 | measured off, but right: a title with k or brackets: centred by its capitals |  |  |
| todo › Filter › Today | AN | 3 | 56 |  |  |  |
| todo › Filter › Upcoming | ACDEFIJLMNOXabd | 23 | 363 | measured off, but right: Measured in the picture (To-Do, 140 % with larger targets, 30 Dec): 45 or 46 px above the capitals and 48 below, by where the box begins: letters on whole pixels |  |  |
| todo › Filter › Work | ACDEFIJLMNOXabd | 19 | 288 |  |  |  |
| todo › New task | ACDEFIJLMNOWXabcd | 42 | 603 | measured off, but right: Mono's ’ reads lower on the page than in the measuring; the D itself is on the row's middle (768.0 of 767.5) |  |  |
| todo › New task › + New list | ACDEFINXabd | 11 | 528 |  |  |  |
| todo › New task › Add task | ACDEFINXabd | 27 | 360 |  |  |  |
| todo › New task › Doesn’t repeat | ACDEFILMNXabd | 18 | 335 |  |  |  |
| todo › New task › Due: No date | ACDEFILMNXabd | 13 | 717 |  |  |  |
| todo › New task › Next page | M | 1 | 27 |  |  |  |
| todo › New task › Next week | ACDEFILMNXabd | 31 | 454 |  |  |  |
| todo › New task › None | N | 3 | 28 |  |  |  |
| todo › New task › Normal | A | 1 | 25 |  |  |  |
| todo › New task › Today | ACDEFILMNXabd | 31 | 454 |  |  |  |
| todo › New task › Tomorrow | ACDEFILMNXabd | 31 | 454 |  |  |  |
| todo › New task › What needs doing? | ACDEFIJLMNOXabd | 59 | 3065 |  |  |  |
| todo › Next page | c | 1 | 18 |  |  |  |
| todo › Read 30 pages 2Today · Every day · Personal | Od | 5 | 66 |  |  |  |
| todo › Read 30 pages that goes on for much longer than an | Lb | 5 | 66 |  |  |  |
| todo › Read 30 pages that goes on for much longer than an › Delete | b | 1 | 3 |  |  |  |
| todo › Read 30 pages that goes on for much longer than an › What needs doing? | b | 6 | 307 |  |  |  |
| todo › Read 30 pagesToday · Every day · Personal | ACDEIJMNWXc | 27 | 419 |  |  |  |
| todo › Read 30 pagesToday · Every day · Personal › + New list | AD | 2 | 96 |  |  |  |
| todo › Read 30 pagesToday · Every day · Personal › Delete | ACDEX | 5 | 15 |  |  |  |
| todo › Read 30 pagesToday · Every day · Personal › Due: Fri 25 Dec | D | 1 | 56 |  |  |  |
| todo › Read 30 pagesToday · Every day · Personal › Due: Wed 30 Dec | A | 1 | 56 |  |  |  |
| todo › Read 30 pagesToday · Every day · Personal › Every dayThe next one is added when this is done | AD | 2 | 50 |  |  |  |
| todo › Read 30 pagesToday · Every day · Personal › Next week | AD | 4 | 84 |  |  |  |
| todo › Read 30 pagesToday · Every day · Personal › None | AD | 4 | 84 |  |  |  |
| todo › Read 30 pagesToday · Every day · Personal › Normal | A | 1 | 25 |  |  |  |
| todo › Read 30 pagesToday · Every day · Personal › Save | A | 1 | 25 |  |  |  |
| todo › Read 30 pagesToday · Every day · Personal › Today | A | 2 | 42 |  |  |  |
| todo › Read 30 pagesToday · Every day · Personal › Tomorrow | AD | 4 | 84 |  |  |  |
| todo › Read 30 pagesToday · Every day · Personal › What needs doing? | ACDEX | 18 | 954 |  |  |  |
| todo › Recently deleted | ACDEIJLMNOWXbc | 14 | 133 |  |  |  |

## wall

Last swept 2026-12-30 06:04 (UTC). 12 more taps were left out (the limit of taps for one app). The thermostat's − and + off centre with larger targets.

| Screen | Looks | Pictures | Controls measured | Fault | Mended | On the Kindle |
|---|---|---|---|---|---|---|
| wall | ACDEGIJMNWX`c | 31 | 66 | The thermostat's − and + off centre with larger targets. | Centred by their ink. | 25 Dec: 100 %, 140 % serif, 140 % Mono |
| wall › Kitchen light: On | ACDEGIJMNWX`c | 26 | 64 |  |  |  |
| wall › Kitchen light: On › Lower Thermostat | GI` | 4 | 11 |  |  |  |
| wall › Kitchen light: On › More | A | 1 | 10 |  |  |  |
| wall › Kitchen light: On › Movie night: Run | EGJN` | 7 | 13 |  |  |  |
| wall › Kitchen light: On › Next page | M | 1 | 7 |  |  |  |
| wall › Kitchen light: On › Previous page | c | 3 | 11 |  |  |  |
| wall › Lower Thermostat | ACDEGIJMNWX`c | 16 | 60 |  |  |  |
| wall › Lower Thermostat › Kitchen light: Off | N | 2 | 6 |  |  |  |
| wall › Lower Thermostat › More | ADEGIJN`c | 9 | 83 |  |  |  |
| wall › Lower Thermostat › Movie night: Run | ADEGIJM | 7 | 19 |  |  |  |
| wall › Lower Thermostat › Next page | c | 1 | 7 |  |  |  |
| wall › Lower Thermostat › Previous page | c | 2 | 9 |  |  |  |
| wall › Lower Thermostat › Raise Thermostat | ADc | 3 | 15 |  |  |  |
| wall › More | ACDEGIJMNWX`c | 13 | 119 |  |  |  |
| wall › More › Edit the wall | ADEGIN`c | 20 | 186 |  |  |  |
| wall › More › Leave the wall | ADEGIN`c | 33 | 409 |  |  |  |
| wall › More › Refresh the screen | EG | 2 | 7 |  |  |  |
| wall › Movie night: Run | ACDEGIJMNWX`c | 18 | 45 |  |  |  |
| wall › Movie night: Run › Kitchen light: On | DI | 2 | 4 |  |  |  |
| wall › Movie night: Run › Lower Thermostat | AEIMN`c | 7 | 24 |  |  |  |
| wall › Movie night: Run › More | M | 1 | 7 |  |  |  |
| wall › Movie night: Run › Next page | c | 1 | 7 |  |  |  |
| wall › Movie night: Run › Previous page | Mc | 5 | 20 |  |  |  |
| wall › Movie night: Run › Raise Thermostat | ADEJN`c | 7 | 19 |  |  |  |
| wall › Next page | Mc | 3 | 16 |  |  |  |
| wall › Next page › Lower Thermostat | Mc | 2 | 14 |  |  |  |
| wall › Next page › More | Mc | 2 | 14 |  |  |  |
| wall › Next page › Movie night: Run | Mc | 3 | 16 |  |  |  |
| wall › Next page › Raise Thermostat | Mc | 2 | 14 |  |  |  |
| wall › Raise Thermostat | ACDEGIJMNWX`c | 16 | 60 |  |  |  |
| wall › Raise Thermostat › Kitchen light: Off | E | 1 | 4 |  |  |  |
| wall › Raise Thermostat › Lower Thermostat | I | 1 | 3 |  |  |  |
| wall › Raise Thermostat › More | ADEGIN` | 7 | 67 |  |  |  |
| wall › Raise Thermostat › Movie night: Run | AG` | 4 | 7 |  |  |  |

## wallet

Last swept 2026-12-30 06:04 (UTC). 17 more taps were left out (the limit of taps for one app).

| Screen | Looks | Pictures | Controls measured | Fault | Mended | On the Kindle |
|---|---|---|---|---|---|---|
| wallet | ACDEFIJLMNOWXabcd | 32 | 379 |  |  | 25 Dec: 100 %, 140 % serif, 140 % Mono |
| wallet › Concert 54QR code · Ended Sat 19 Dec | O | 2 | 26 |  |  |  |
| wallet › Concert 57QR code · Ended Sat 19 Dec | O | 2 | 26 |  |  |  |
| wallet › Concert 60QR code · Ended Sat 19 Dec | O | 2 | 26 |  |  |  |
| wallet › Concert that goes on for much longer than anybody | Lb | 4 | 43 |  |  |  |
| wallet › Concert that goes on for much longer than anybody › Brighter for the scanner | Lb | 3 | 33 |  |  |  |
| wallet › Concert that goes on for much longer than anybody › Edit | Lb | 4 | 48 |  |  |  |
| wallet › ConcertQR code · Ended Fri 25 Dec | AN | 4 | 44 |  |  |  |
| wallet › ConcertQR code · Ended Fri 25 Dec › Brighter for the scanner | AN | 4 | 44 |  |  |  |
| wallet › ConcertQR code · Ended Fri 25 Dec › Edit | AN | 4 | 48 |  |  |  |
| wallet › ConcertQR code · Ended Sat 19 Dec | CEIJMc | 12 | 152 |  |  |  |
| wallet › ConcertQR code · Ended Sat 19 Dec › Brighter for the scanner | CEIJMc | 12 | 152 |  |  |  |
| wallet › ConcertQR code · Ended Sat 19 Dec › Edit | CEIJMc | 13 | 191 |  |  |  |
| wallet › ConcertQR code · Ended Sat 19 Dec › Next page | Mc | 2 | 28 |  |  |  |
| wallet › ConcertQR code · Ended Sun 20 Dec | DWX | 6 | 62 |  |  |  |
| wallet › ConcertQR code · Ended Sun 20 Dec › Brighter for the scanner | DWX | 6 | 62 |  |  |  |
| wallet › ConcertQR code · Ended Sun 20 Dec › Edit | DWX | 6 | 65 |  |  |  |
| wallet › Library card 10Barcode · City library | O | 1 | 13 |  |  |  |
| wallet › Library card 13Barcode · City library | O | 1 | 13 |  |  |  |
| wallet › Library card 1Barcode · City library | Od | 3 | 31 |  |  |  |
| wallet › Library card 1Barcode · City library › Brighter for the scanner | d | 2 | 18 |  |  |  |
| wallet › Library card 1Barcode · City library › Edit | d | 2 | 17 |  |  |  |
| wallet › Library card that goes on for much longer than any | Lb | 4 | 45 |  |  |  |
| wallet › Library card that goes on for much longer than any › Brighter for the scanner | Lb | 3 | 39 |  |  |  |
| wallet › Library card that goes on for much longer than any › Edit | Lb | 4 | 49 |  |  |  |
| wallet › Library cardBarcode · City library | ACDEIJMNWXc | 15 | 170 |  |  |  |
| wallet › Library cardBarcode · City library › Brighter for the scanner | ACDEIJMNWXc | 15 | 170 |  |  |  |
| wallet › Library cardBarcode · City library › Edit | ACDEIJMNWXc | 23 | 308 |  |  |  |
| wallet › Library cardBarcode · City library › Next page | c | 1 | 13 |  |  |  |
| wallet › New pass | ACDEFIJLMNOWXabcd | 51 | 2516 |  |  |  |
| wallet › New pass › Add pass | ACDEFIJLMNOWXabcd | 35 | 413 |  |  |  |
| wallet › New pass › Barcode | ACDEFIJLMNOWXabcd | 35 | 420 |  |  |  |
| wallet › New pass › Code | c | 4 | 201 |  |  |  |
| wallet › New pass › EAN-13 | ACDEFIJLMNOWXabcd | 35 | 413 |  |  |  |
| wallet › New pass › Next page | M | 1 | 19 |  |  |  |
| wallet › New pass › Note | Mc | 5 | 257 |  |  |  |
| wallet › New pass › Number | ACDEFIJLMNOWXabcd | 35 | 421 |  |  |  |
| wallet › New pass › QR | ACDEFIJLMNOWXabcd | 35 | 413 |  |  |  |
| wallet › New pass › Valid until: No end date | ACDEFIJLMNOWXabcd | 17 | 933 |  |  |  |
| wallet › Next page | c | 1 | 11 |  |  |  |
| wallet › Train to Porto 11QR code · Until Tue 29 Dec · Coac | Od | 4 | 46 |  |  |  |
| wallet › Train to Porto 11QR code · Until Tue 29 Dec · Coac › Brighter for the scanner | Od | 4 | 46 |  |  |  |
| wallet › Train to Porto 11QR code · Until Tue 29 Dec · Coac › Edit | Od | 4 | 48 |  |  |  |
| wallet › Train to Porto 14QR code · Until Tue 29 Dec · Coac | Od | 4 | 46 |  |  |  |
| wallet › Train to Porto 14QR code · Until Tue 29 Dec · Coac › Brighter for the scanner | Od | 4 | 46 |  |  |  |
| wallet › Train to Porto 17QR code · Until Tue 29 Dec · Coac | Od | 4 | 46 |  |  |  |
| wallet › Train to Porto 17QR code · Until Tue 29 Dec · Coac › Brighter for the scanner | Od | 4 | 46 |  |  |  |
| wallet › Train to Porto 2QR code · Until Tue 29 Dec · Coach | Od | 4 | 46 |  |  |  |
| wallet › Train to Porto 2QR code · Until Tue 29 Dec · Coach › Brighter for the scanner | d | 2 | 20 |  |  |  |
| wallet › Train to Porto 5QR code · Until Tue 29 Dec · Coach | Od | 4 | 46 |  |  |  |
| wallet › Train to Porto 5QR code · Until Tue 29 Dec · Coach › Brighter for the scanner | d | 2 | 20 |  |  |  |
| wallet › Train to Porto 8QR code · Until Tue 29 Dec · Coach | Od | 4 | 46 |  |  |  |
| wallet › Train to Porto 8QR code · Until Tue 29 Dec · Coach › Brighter for the scanner | d | 2 | 20 |  |  |  |
| wallet › Train to Porto that goes on for much longer than a | Lb | 4 | 42 |  |  |  |
| wallet › Train to Porto that goes on for much longer than a › Brighter for the scanner | Lb | 2 | 24 |  |  |  |
| wallet › Train to Porto that goes on for much longer than a › Edit | Lb | 4 | 48 |  |  |  |
| wallet › Train to PortoQR code · Until Mon 4 Jan 2027 · Coa | AN | 4 | 46 |  |  |  |
| wallet › Train to PortoQR code · Until Mon 4 Jan 2027 · Coa › Brighter for the scanner | AN | 4 | 46 |  |  |  |
| wallet › Train to PortoQR code · Until Mon 4 Jan 2027 · Coa › Edit | AN | 4 | 48 |  |  |  |
| wallet › Train to PortoQR code · Until Tue 29 Dec · Coach 4 | CEIJMc | 12 | 154 |  |  |  |
| wallet › Train to PortoQR code · Until Tue 29 Dec · Coach 4 › Brighter for the scanner | CEIJMc | 12 | 154 |  |  |  |
| wallet › Train to PortoQR code · Until Tue 29 Dec · Coach 4 › Edit | CEIJMc | 13 | 191 |  |  |  |
| wallet › Train to PortoQR code · Until Tue 29 Dec · Coach 4 › Next page | Mc | 2 | 29 |  |  |  |
| wallet › Train to PortoQR code · Until Wed 30 Dec · Coach 4 | DWX | 6 | 66 |  |  |  |
| wallet › Train to PortoQR code · Until Wed 30 Dec · Coach 4 › Brighter for the scanner | DWX | 6 | 66 |  |  |  |
| wallet › Train to PortoQR code · Until Wed 30 Dec · Coach 4 › Edit | DWX | 6 | 65 |  |  |  |

## weather

Last swept 2026-12-30 06:04 (UTC). 47 more taps were left out (the limit of taps for one app). Hours crowded in Mono and at 140%; yesterday's forecast shown as today's without Wi‑Fi.

| Screen | Looks | Pictures | Controls measured | Fault | Mended | On the Kindle |
|---|---|---|---|---|---|---|
| weather | ACDEGIJMNWX`c | 36 | 1306 | Hours crowded in Mono and at 140%; yesterday's forecast shown as today's without Wi‑Fi. | Every second hour; the saved week goes on by the clock. | 25 Dec: 100 %, 140 % serif, 140 % Mono |
| weather › A clear night: Pip looks at the stars. | ACN | 3 | 48 |  |  |  |
| weather › A clear night: Pip looks at the stars. › About | A | 1 | 14 |  |  |  |
| weather › A clear night: Pip looks at the stars. › Feed | ACN | 5 | 114 |  |  |  |
| weather › A clear night: Pip looks at the stars. › Heal | ACN | 3 | 11 |  |  |  |
| weather › A clear night: Pip looks at the stars. › How it is | ACN | 4 | 41 | measured off, but right: Measured in the picture (the Companion, How it is, 140 %, 30 Dec): its capitals stand on the middle of the row as "Fine" and "A bit dusty" above it; the y hangs below |  |  |
| weather › A clear night: Pip looks at the stars. › Its book | A | 1 | 6 |  |  |  |
| weather › A clear night: Pip looks at the stars. › Its places | A | 1 | 7 |  |  |  |
| weather › A clear night: Pip looks at the stars. › Its things | AN | 12 | 137 |  |  |  |
| weather › A clear night: Pip looks at the stars. › More | N | 1 | 10 |  |  |  |
| weather › A clear night: Pip looks at the stars. › Play | ACN | 4 | 22 |  |  |  |
| weather › A clear night: Pip looks at the stars. › Stroke Pip | AN | 2 | 30 |  |  |  |
| weather › A clear night: Pip looks at the stars. › The lamp | ACN | 3 | 48 |  |  |  |
| weather › A clear night: Pip looks at the stars. › Tickle Pip | ACN | 3 | 48 |  |  |  |
| weather › A clear night: Pip looks at the stars. › Wash | ACN | 4 | 18 |  |  |  |
| weather › A clear night: Pip looks at the stars. › What lies on the floor | ACN | 3 | 48 |  |  |  |
| weather › A clear night: Pip looks at the stars. › hold Stroke Pip | AN | 2 | 30 |  |  |  |
| weather › Feels like, 1°, by the hour | A | 2 | 182 |  |  |  |
| weather › Feels like, 1°, by the hour › Humidity | A | 2 | 110 |  |  |  |
| weather › Feels like, 1°, by the hour › Rain | A | 2 | 182 |  |  |  |
| weather › Feels like, 1°, by the hour › Temperature | A | 2 | 182 |  |  |  |
| weather › Feels like, 1°, by the hour › The day after | A | 2 | 182 |  |  |  |
| weather › Feels like, 1°, by the hour › The day before | A | 2 | 182 |  |  |  |
| weather › Feels like, 1°, by the hour › Wind | A | 2 | 182 |  |  |  |
| weather › Feels like, 9°, by the hour | C | 1 | 64 |  |  |  |
| weather › Feels like, 9°, by the hour › Humidity | C | 1 | 40 |  |  |  |
| weather › Feels like, 9°, by the hour › Rain | C | 1 | 64 |  |  |  |
| weather › Feels like, 9°, by the hour › The day after | C | 2 | 182 |  |  |  |
| weather › Feels like, 9°, by the hour › The day before | C | 1 | 64 |  |  |  |
| weather › Feels like, 9°, by the hour › Wind | C | 1 | 64 |  |  |  |
| weather › Feels, 1°, by the hour | N | 4 | 126 |  |  |  |
| weather › Feels, 9°, by the hour | WXc | 6 | 165 |  |  |  |
| weather › Feels, 9°, by the hour › Next page | c | 1 | 35 |  |  |  |
| weather › Feels, 9°, by the hour › Rain | WXc | 6 | 165 |  |  |  |
| weather › Fri 1, by the hour | ACN | 8 | 490 |  |  |  |
| weather › Fri 1, by the hour › Humidity | C | 2 | 110 |  |  |  |
| weather › Fri 1, by the hour › Rain | C | 2 | 182 |  |  |  |
| weather › Fri 1, by the hour › The day after | C | 2 | 182 |  |  |  |
| weather › Fri 1, by the hour › Wind | C | 2 | 182 |  |  |  |
| weather › Humidity, 62%, by the hour | C | 1 | 40 |  |  |  |
| weather › Humidity, 84%, by the hour | AN | 5 | 176 |  |  |  |
| weather › Humidity, 84%, by the hour › The day after | A | 2 | 110 |  |  |  |
| weather › Humidity, 84%, by the hour › The day before | A | 2 | 110 |  |  |  |
| weather › Humidity, 91%, by the hour | WXc | 6 | 114 |  |  |  |
| weather › Humidity, 91%, by the hour › Next page | c | 1 | 23 |  |  |  |
| weather › Humidity, 91%, by the hour › The day after | WXc | 13 | 300 |  |  |  |
| weather › Mon 28, by the hour | WXc | 13 | 414 |  |  |  |
| weather › Mon 28, by the hour › Humidity | WX | 8 | 180 |  |  |  |
| weather › Mon 28, by the hour › Rain | WX | 8 | 246 |  |  |  |
| weather › Mon 28, by the hour › Wind | WX | 8 | 246 |  |  |  |
| weather › Mon 4, by the hour | ACN | 8 | 490 |  |  |  |
| weather › Mon 4, by the hour › Humidity | C | 2 | 110 |  |  |  |
| weather › Mon 4, by the hour › Rain | C | 2 | 182 |  |  |  |
| weather › Mon 4, by the hour › The day after | C | 2 | 182 |  |  |  |
| weather › Mon 4, by the hour › Wind | C | 2 | 182 |  |  |  |
| weather › More | ACDEGIJMNWX`c | 13 | 117 | measured off, but right: Mono's ° is lower on the page than in the measuring: °C, km/h beside it, on the same line, is even |  |  |
| weather › More › Change home city | ACDEGIJMNWX`c | 13 | 624 |  |  |  |
| weather › More › Saved places | ACN | 3 | 41 |  |  |  |
| weather › More › Use °F and mph | ACDEGIJMNWX`c | 36 | 1223 |  |  |  |
| weather › Next page | Mc | 5 | 140 |  |  |  |
| weather › Next page › More | Mc | 2 | 11 |  |  |  |
| weather › Places | ACDEGIJMNWX`c | 13 | 170 |  |  |  |
| weather › Places › Add place | ACDEGIJMNWX`c | 13 | 624 |  |  |  |
| weather › Places › AthensHome city | ACN | 10 | 443 |  |  |  |
| weather › Places › LisbonLisbon, Portugal | ACDEGIJMNWX`c | 34 | 1109 | measured off, but right: Measured in the picture (Weather, the week at 140 % with larger targets, 30 Dec): between its lines the ink of Sat 2 has 54 px above and 53 below, as Sun 3 under it |  |  |
| weather › Places › OsloOslo, Norway | ACDEGIJMNWX`c | 34 | 1200 | measured off, but right: Measured in the picture (Weather, the week at 140 % with larger targets, 30 Dec): between its lines the ink of Sat 2 has 54 px above and 53 below, as Sun 3 under it |  |  |
| weather › Places › Remove | ACDEGIJMNWX`c | 13 | 39 |  |  |  |
| weather › Refresh | N | 4 | 113 |  |  |  |
| weather › Refresh › A clear night: Pip looks at the stars. | N | 1 | 4 |  |  |  |
| weather › Refresh › Fri 1, by the hour | N | 4 | 126 |  |  |  |
| weather › Refresh › Mon 4, by the hour | N | 4 | 126 |  |  |  |
| weather › Refresh › More | N | 1 | 10 |  |  |  |
| weather › Refresh › Sat 2, by the hour | N | 4 | 126 |  |  |  |
| weather › Refresh › Sun 3, by the hour | N | 4 | 126 |  |  |  |
| weather › Refresh › Today, by the hour | N | 4 | 126 |  |  |  |
| weather › Refresh › Tomorrow, by the hour | N | 4 | 126 |  |  |  |
| weather › Refresh › Tue 5, by the hour | N | 4 | 126 |  |  |  |
| weather › Refresh › Wind, 5 km/h, by the hour | N | 4 | 127 |  |  |  |
| weather › Sat 2, by the hour | ACN | 8 | 490 |  |  |  |
| weather › Sat 2, by the hour › Humidity | C | 2 | 110 |  |  |  |
| weather › Sat 2, by the hour › Rain | C | 2 | 182 |  |  |  |
| weather › Sat 2, by the hour › The day after | C | 2 | 182 |  |  |  |
| weather › Sat 2, by the hour › Wind | C | 2 | 182 |  |  |  |
| weather › Sun 27, by the hour | WXc | 13 | 414 |  |  |  |
| weather › Sun 27, by the hour › Humidity | WX | 8 | 180 |  |  |  |
| weather › Sun 27, by the hour › Rain | WX | 8 | 246 |  |  |  |
| weather › Sun 27, by the hour › Wind | WX | 8 | 246 |  |  |  |
| weather › Sun 3, by the hour | ACN | 8 | 490 |  |  |  |
| weather › Sun 3, by the hour › Humidity | C | 2 | 110 |  |  |  |
| weather › Sun 3, by the hour › Rain | C | 2 | 182 |  |  |  |
| weather › Sun 3, by the hour › Wind | C | 2 | 182 |  |  |  |
| weather › Thu 31, by the hour | CWXc | 15 | 596 |  |  |  |
| weather › Thu 31, by the hour › Humidity | C | 2 | 110 |  |  |  |
| weather › Thu 31, by the hour › Rain | C | 2 | 182 |  |  |  |
| weather › Thu 31, by the hour › Temperature | C | 2 | 182 |  |  |  |
| weather › Thu 31, by the hour › The day after | C | 2 | 182 |  |  |  |
| weather › Thu 31, by the hour › Wind | C | 2 | 182 |  |  |  |
| weather › Tomorrow, by the hour | ACNWXc | 21 | 904 |  |  |  |
| weather › Tomorrow, by the hour › Humidity | C | 2 | 110 |  |  |  |
| weather › Tomorrow, by the hour › Rain | ACWX | 13 | 647 |  |  |  |
| weather › Tomorrow, by the hour › The day after | A | 2 | 182 |  |  |  |
| weather › Tue 29, by the hour | WXc | 13 | 414 |  |  |  |
| weather › Tue 5, by the hour | AN | 6 | 308 |  |  |  |
| weather › Wed 30, by the hour | WXc | 13 | 414 |  |  |  |
| weather › Wind, 3 km/h, by the hour | C | 1 | 64 |  |  |  |
| weather › Wind, 3 km/h, by the hour › The day after | C | 2 | 182 |  |  |  |
| weather › Wind, 4 km/h, by the hour | WXc | 6 | 147 |  |  |  |
| weather › Wind, 4 km/h, by the hour › Next page | c | 1 | 35 |  |  |  |
| weather › Wind, 4 km/h, by the hour › The day after | WXc | 13 | 402 |  |  |  |
| weather › Wind, 5 km/h, by the hour | AN | 6 | 309 |  |  |  |
| weather › Wind, 5 km/h, by the hour › Rain | A | 2 | 182 |  |  |  |
| weather › Wind, 5 km/h, by the hour › The day after | A | 2 | 182 |  |  |  |
| weather › Wind, 5 km/h, by the hour › The day before | A | 2 | 182 |  |  |  |

## web

Last swept 2026-12-30 06:04 (UTC). 19 more taps were left out (the limit of taps for one app).

| Screen | Looks | Pictures | Controls measured | Fault | Mended | On the Kindle |
|---|---|---|---|---|---|---|
| web | ACDEFGIJLMNOWX`abcd | 27 | 339 |  |  | 25 Dec: 100 %, 140 % serif, 140 % Mono |
| web › A page long enough for more than one part, with a | ACDEGIJLMNOWX`bcd | 102 | 870 |  |  |  |
| web › A page long enough for more than one part, with a › Bookmark this page | A | 6 | 60 |  |  |  |
| web › A page long enough for more than one part, with a › More | ACDEGINWX`bd | 18 | 282 |  |  |  |
| web › Harbour Gazette127.0.0.1 | ACDEGIJLMNOWX`bcd | 82 | 764 |  |  |  |
| web › Harbour Gazette127.0.0.1 › More | ACDEGILMNOWX`bd | 21 | 332 |  |  |  |
| web › Harbour Gazette127.0.0.1 › Next page | M | 3 | 39 |  |  |  |
| web › Harbour Gazette127.0.0.1 › Remove the bookmark | ACDEGILMNOWX`bd | 71 | 649 |  |  |  |
| web › Harbour Gazette127.0.0.1 › Search the Gazette | ACDEGILMNOWX`bd | 72 | 3560 |  |  |  |
| web › More | ACDEFGIJLMNOWX`abcd | 19 | 117 |  |  |  |
| web › More › Clear browsing data | ACDEFGIJLMNOWX`abd | 18 | 54 |  |  |  |
| web › More › Pictures in pages: on | ACDEFGIJLMNOWX`abd | 24 | 290 |  |  |  |
| web › Next page | c | 2 | 25 |  |  |  |
| web › Options for Harbour Gazette | ACDEGIJLMNOWX`bcd | 17 | 105 |  |  |  |
| web › Options for Harbour Gazette › Remove | ACDEGIJLMNOWX`bd | 22 | 259 |  |  |  |
| web › Options for Harbour Gazette › Rename | ACDGIJLMNOWX`bd | 15 | 720 |  |  |  |
| web › Options for The storm - Harbour Gazette | ACDEGIJLMNOWX`bcd | 17 | 105 |  |  |  |
| web › Options for The storm - Harbour Gazette › Remove | ACDEGILMNOWX`bd | 21 | 246 |  |  |  |
| web › Options for The storm - Harbour Gazette › Rename | E | 1 | 48 |  |  |  |
| web › Search or an address | ADNWXc | 18 | 929 |  |  |  |
| web › Search or an address › A page long enough for more than one part, with a | AN | 12 | 96 |  |  |  |
| web › Search or an address › Harbour Gazette127.0.0.1 | AN | 10 | 101 |  |  |  |
| web › Search or an address › More | AN | 2 | 14 |  |  |  |
| web › Search or an address › Options for Harbour Gazette | AN | 2 | 14 |  |  |  |
| web › Search or an address › Options for The storm - Harbour Gazette | AN | 2 | 14 |  |  |  |
| web › Search or an address › Sign in127.0.0.1 | AN | 4 | 50 | measured off, but right: its middle is 1.6 px above the button's: letters of 55.2 px on whole pixels |  |  |
| web › Search or an address › The storm - Harbour Gazette127.0.0.1 | AN | 10 | 88 |  |  |  |
| web › Search, or type an address | CEFGIJLMO`abd | 28 | 1441 |  |  |  |
| web › Search, or type an address › Harbour Gazette127.0.0.1 | M | 3 | 39 |  |  |  |
| web › Sign in127.0.0.1 | ACDEGIJLMNOWX`bcd | 35 | 417 | measured off, but right: its middle is 1.6 px above the button's: letters of 55.2 px on whole pixels |  |  |
| web › Sign in127.0.0.1 › A note | ACDEGINWX`bd | 24 | 1236 | measured off, but right: its middle is 1.6 px above the button's: letters of 55.2 px on whole pixels |  |  |
| web › Sign in127.0.0.1 › Bookmark this page | ACDEGILNOWX`bd | 28 | 316 | measured off, but right: its middle is 1.6 px above the button's: letters of 55.2 px on whole pixels |  |  |
| web › Sign in127.0.0.1 › Language: English | ACDEGINWX`bd | 12 | 78 |  |  |  |
| web › Sign in127.0.0.1 › More | ACDEGINWX`bd | 18 | 282 |  |  |  |
| web › Sign in127.0.0.1 › Name | ADEGINWX`bd | 34 | 1731 | measured off, but right: its middle is 1.6 px above the button's: letters of 55.2 px on whole pixels |  |  |
| web › Sign in127.0.0.1 › Password | C | 2 | 102 |  |  |  |
| web › Sign in127.0.0.1 › Sign in | N | 6 | 43 |  |  |  |
| web › The storm - Harbour Gazette127.0.0.1 | ACDEGIJLMNOWX`bcd | 82 | 759 |  |  |  |
| web › The storm - Harbour Gazette127.0.0.1 › More | ACDEGILNOWX`bd | 20 | 318 |  |  |  |
| web › The storm - Harbour Gazette127.0.0.1 › Remove the bookmark | ACDEGILNOWX`bd | 64 | 566 |  |  |  |
| web › The storm - Harbour Gazette127.0.0.1 › Show the article alone | ACDEGILNOWX`bd | 61 | 527 |  |  |  |

## welcome

Last swept 2026-12-30 06:04 (UTC).

| Screen | Looks | Pictures | Controls measured | Fault | Mended | On the Kindle |
|---|---|---|---|---|---|---|
| welcome | ACDEIJMNWXc | 12 | 24 |  |  |  |
| welcome › Get started | ACDEIJMNWXc | 11 | 33 |  |  |  |
| welcome › Get started › Continue | ACDEIJMNWXc | 12 | 107 |  |  |  |
| welcome › Get started › Your name | ACDEIJMNWXc | 11 | 524 |  |  |  |

## wiki

Last swept 2026-12-30 06:04 (UTC). 63 more taps were left out (the limit of taps for one app). Facts broken in two (“300–/400”), formulas gone, contents that didn't scroll.

| Screen | Looks | Pictures | Controls measured | Fault | Mended | On the Kindle |
|---|---|---|---|---|---|---|
| wiki | ACDEFGIJLMNOWX`abcd | 55 | 692 | Facts broken in two (“300–/400”), formulas gone, contents that didn't scroll. | All three. | 25 Dec: 100 %, 140 % serif, 140 % Mono |
| wiki › 10 more from this day | ACDEFIJLMNWXabc | 63 | 602 |  |  |  |
| wiki › 10 more from this day › 1914The Royal Navy armed trawler Night Hawk sank a | DX | 12 | 108 |  |  |  |
| wiki › 10 more from this day › 1914World War I: British and German soldiers inter | CEI | 18 | 192 |  |  |  |
| wiki › 10 more from this day › 1918Forces united in the Kingdom of Serbs, Croats | CEI | 18 | 198 |  |  |  |
| wiki › 10 more from this day › 1925Winnie-the-Pooh first appeared by name in a ch | CEI | 18 | 196 |  |  |  |
| wiki › 10 more from this day › 1927The Việt Nam Quốc Dân Đảng, a revolutionary so | DX | 12 | 108 | measured off, but right: a title with k or brackets: centred by its capitals |  |  |
| wiki › 10 more from this day › 1935Second Italo-Ethiopian War: In retaliation for | AN | 12 | 108 |  |  |  |
| wiki › 10 more from this day › 1940The Arroyo Seco Parkway, one of the first free | AN | 12 | 108 |  |  |  |
| wiki › 10 more from this day › 1953A railway bridge at Tangiwai on New Zealand's | CEI | 18 | 196 |  |  |  |
| wiki › 10 more from this day › 1954The Finnish National Bureau of Investigation w | AN | 12 | 108 |  |  |  |
| wiki › 10 more from this day › 1955According to legend, the NORAD Tracks Santa pr | CEI | 18 | 198 |  |  |  |
| wiki › 10 more from this day › 1958The Guatemalan Air Force fired on Mexican fish | AN | 12 | 108 |  |  |  |
| wiki › 10 more from this day › 1964The Viet Cong bombed the Brinks Hotel in Saigo | CEI | 18 | 198 |  |  |  |
| wiki › 10 more from this day › 1968Apollo 8, with the astronauts Jim Lovell, Will | CEI | 18 | 196 |  |  |  |
| wiki › 10 more from this day › 1968Families of striking Dalit workers were massac | DX | 12 | 108 |  |  |  |
| wiki › 10 more from this day › 1973The U.S. Congress granted home rule to Washing | CEFI | 24 | 258 |  |  |  |
| wiki › 10 more from this day › 1979The Soviet government deployed troops in Afgha | CEFI | 24 | 258 |  |  |  |
| wiki › 10 more from this day › 1989Romanian Revolution: Communist dictator Nicola | DX | 12 | 108 |  |  |  |
| wiki › 10 more from this day › 1990British computer programmer Tim Berners-Lee in | DX | 12 | 108 |  |  |  |
| wiki › 10 more from this day › 1991In a nationally televised speech, Mikhail Gorb | DX | 12 | 106 |  |  |  |
| wiki › 10 more from this day › 1999Jihadists linked to al-Qaeda hijacked Indian A | CEFI | 24 | 262 |  |  |  |
| wiki › 10 more from this day › 2000A series of bombings around Metro Manila in th | AN | 12 | 108 |  |  |  |
| wiki › 10 more from this day › 2000Russian president Vladimir Putin signed into l | DX | 12 | 104 |  |  |  |
| wiki › 10 more from this day › 2005Tropical Storm Zeta (pictured) became a tropic | AN | 12 | 108 |  |  |  |
| wiki › 10 more from this day › 2006Basque nationalist group ETA detonated a van b | AN | 12 | 108 |  |  |  |
| wiki › 10 more from this day › 2006Saddam Hussein, the former president of Iraq, | AN | 12 | 108 |  |  |  |
| wiki › 10 more from this day › 2006The Indonesian ferry MV Senopati Nusantara san | AN | 12 | 108 |  |  |  |
| wiki › 10 more from this day › 2007A tiger at the San Francisco Zoo escaped from | DX | 12 | 108 |  |  |  |
| wiki › 10 more from this day › 2008The Lord's Resistance Army, a Ugandan rebel gr | CFI | 18 | 194 |  |  |  |
| wiki › 10 more from this day › 2009A fire destroyed Longford's 19th-century St Me | DX | 12 | 108 |  |  |  |
| wiki › 10 more from this day › 2009Aboard Northwest Airlines Flight 253, Umar Far | DX | 12 | 104 | measured off, but right: a title with k or brackets: centred by its capitals |  |  |
| wiki › 10 more from this day › 2009Due to a rupture of the Lanzhou–Zhengzhou–Chan | A | 4 | 44 |  |  |  |
| wiki › 10 more from this day › 2009Pro-government counter-demonstrators held rall | AN | 12 | 108 |  |  |  |
| wiki › 10 more from this day › 2013Supporters of Congolese religious leader Paul- | A | 6 | 60 |  |  |  |
| wiki › 10 more from this day › 2021Burmese military forces killed at least 40 civ | I | 6 | 66 |  |  |  |
| wiki › 2008The Lord's Resistance Army, a Ugandan rebel gr | CEFIJLMc | 48 | 520 |  |  |  |
| wiki › 2008The Lord's Resistance Army, a Ugandan rebel gr › Contents | I | 3 | 0 |  |  |  |
| wiki › 2008The Lord's Resistance Army, a Ugandan rebel gr › Save for reading offline | I | 6 | 66 |  |  |  |
| wiki › 2008The Lord's Resistance Army, a Ugandan rebel gr › Text size | CEI | 3 | 10 |  |  |  |
| wiki › 2009Due to a rupture of the Lanzhou–Zhengzhou–Chan | AN | 10 | 86 |  |  |  |
| wiki › 2009Due to a rupture of the Lanzhou–Zhengzhou–Chan › Contents | AN | 2 | 9 |  |  |  |
| wiki › 2009Due to a rupture of the Lanzhou–Zhengzhou–Chan › Save for reading offline | AN | 10 | 86 |  |  |  |
| wiki › 2009Due to a rupture of the Lanzhou–Zhengzhou–Chan › Text size | AN | 2 | 8 |  |  |  |
| wiki › 2013Supporters of Congolese religious leader Paul- | AN | 12 | 96 |  |  |  |
| wiki › 2013Supporters of Congolese religious leader Paul- › Text size | AN | 2 | 8 |  |  |  |
| wiki › 2015A violent tornado moved through several suburb | Wab | 18 | 126 |  |  |  |
| wiki › 2016A Tupolev Tu-154 of the Russian Ministry of De | DX | 12 | 108 |  |  |  |
| wiki › 2016A Tupolev Tu-154 of the Russian Ministry of De › Save for reading offline | X | 6 | 42 |  |  |  |
| wiki › 2016A Tupolev Tu-154 of the Russian Ministry of De › Text size | DX | 2 | 8 |  |  |  |
| wiki › 2021Burmese military forces killed at least 40 civ | CEFIJLMc | 48 | 522 |  |  |  |
| wiki › 2021Burmese military forces killed at least 40 civ › Contents | Cc | 10 | 12 |  |  |  |
| wiki › 2021Burmese military forces killed at least 40 civ › Next page | c | 6 | 54 |  |  |  |
| wiki › 2021Burmese military forces killed at least 40 civ › Text size | EI | 2 | 7 |  |  |  |
| wiki › 2024After the loss of aircraft systems, Azerbaijan | DX | 12 | 108 |  |  |  |
| wiki › 2024After the loss of aircraft systems, Azerbaijan › Contents | DX | 6 | 37 |  |  |  |
| wiki › 2024After the loss of aircraft systems, Azerbaijan › Save for reading offline | DX | 12 | 108 |  |  |  |
| wiki › 2024After the loss of aircraft systems, Azerbaijan › Text size | DX | 2 | 8 |  |  |  |
| wiki › 2025Israel recognises Somaliland as an independent | Wab | 18 | 126 |  |  |  |
| wiki › Articles you read show here | F | 2 | 27 |  |  |  |
| wiki › Articles you read show here › More | F | 1 | 6 |  |  |  |
| wiki › Articles you read show here › Search Wikipedia | F | 3 | 153 |  |  |  |
| wiki › Featured todayDowntown LineMass Rapid Transit line | Wb | 12 | 84 | measured off, but right: a title with k or brackets: centred by its capitals |  |  |
| wiki › Featured todayLove, Inc. (TV series)American telev | AN | 12 | 104 |  |  |  |
| wiki › Featured todayLove, Inc. (TV series)American telev › Contents | AN | 3 | 19 |  |  |  |
| wiki › Featured todayLove, Inc. (TV series)American telev › Save for reading offline | A | 6 | 66 |  |  |  |
| wiki › Featured todayLove, Inc. (TV series)American telev › Text size | AN | 2 | 8 |  |  |  |
| wiki › Featured todayNativity (Christus)Oil on wood panel | CILMOc | 36 | 394 |  |  |  |
| wiki › Featured todayNativity (Christus)Oil on wood panel › Contents | C | 1 | 0 |  |  |  |
| wiki › Featured todayNativity (Christus)Oil on wood panel › Next page | c | 6 | 54 |  |  |  |
| wiki › Featured todayNativity (Christus)Oil on wood panel › Save for reading offline | C | 6 | 66 |  |  |  |
| wiki › Featured todayNativity (Christus)Oil on wood panel › Text size | CILOc | 5 | 13 |  |  |  |
| wiki › Featured todayUnser Mund sei voll Lachens, BWV 110 | DX | 12 | 108 | measured off, but right: a title with k or brackets: centred by its capitals |  |  |
| wiki › Featured todayUnser Mund sei voll Lachens, BWV 110 › Text size | DX | 2 | 8 |  |  |  |
| wiki › Lisbon 1Capital city of Portugal · 39 min read | Od | 3 | 37 |  |  |  |
| wiki › Lisbon 1Capital city of Portugal · 39 min read › Remove from Saved | Od | 12 | 157 |  |  |  |
| wiki › Lisbon 1Capital city of Portugal · 39 min read › Text size | Od | 2 | 6 |  |  |  |
| wiki › Lisbon 2Capital city of Portugal · 39 min read | O | 1 | 15 |  |  |  |
| wiki › Lisbon 2Capital city of Portugal · 39 min read › Remove from Saved | O | 6 | 101 |  |  |  |
| wiki › Lisbon 2Capital city of Portugal · 39 min read › Text size | O | 1 | 3 |  |  |  |
| wiki › Lisbon 3Capital city of Portugal · 39 min read | O | 1 | 15 |  |  |  |
| wiki › Lisbon 3Capital city of Portugal · 39 min read › Remove from Saved | O | 6 | 101 |  |  |  |
| wiki › Lisbon 3Capital city of Portugal · 39 min read › Text size | O | 1 | 3 |  |  |  |
| wiki › Lisbon that goes on for much longer than anybody w | Lb | 3 | 34 |  |  |  |
| wiki › Lisbon that goes on for much longer than anybody w › Remove from Saved | L | 2 | 28 |  |  |  |
| wiki › Lisbon that goes on for much longer than anybody w › Text size | L | 1 | 3 |  |  |  |
| wiki › LisbonCapital city of Portugal | ACDEJMNXc | 54 | 540 |  |  |  |
| wiki › LisbonCapital city of Portugal · 39 min read | ACDEGIJMNWX`c | 69 | 679 |  |  |  |
| wiki › LisbonCapital city of Portugal · 39 min read › Contents | ACDNXc | 36 | 170 |  |  |  |
| wiki › LisbonCapital city of Portugal · 39 min read › Next page | c | 6 | 54 |  |  |  |
| wiki › LisbonCapital city of Portugal · 39 min read › Remove from Saved | ACDEc | 30 | 318 |  |  |  |
| wiki › LisbonCapital city of Portugal · 39 min read › Text size | ACDEGINX`c | 10 | 33 |  |  |  |
| wiki › LisbonCapital city of Portugal › Remove from Saved | C | 6 | 66 |  |  |  |
| wiki › LisbonCapital city of Portugal › Text size | A | 1 | 4 |  |  |  |
| wiki › More | ACDEFGIJLMNOWX`abcd | 19 | 165 |  |  |  |
| wiki › More › Clear recent articles | ACDEGIJLMNOX`cd | 43 | 543 |  |  |  |
| wiki › More › Language: English | ACDEFGIJLMNX`cd | 31 | 679 |  |  |  |
| wiki › More › Offline packs | ACDEFGIJLMNOX`cd | 21 | 247 |  |  |  |
| wiki › Next page | Mc | 4 | 50 |  |  |  |
| wiki › Next page › LisbonCapital city of Portugal · 39 min read | c | 6 | 54 |  |  |  |
| wiki › Next page › More | c | 1 | 5 |  |  |  |
| wiki › Next page › Random article | c | 4 | 38 |  |  |  |
| wiki › Next page › TramVehicle running on rails along streets | c | 6 | 54 |  |  |  |
| wiki › Previous page | M | 2 | 34 |  |  |  |
| wiki › Random article | ACDEFGIJLMNOWX`abcd | 69 | 624 |  |  |  |
| wiki › Random article › Contents | CEOXd | 9 | 24 |  |  |  |
| wiki › Random article › Next page | Mc | 10 | 108 |  |  |  |
| wiki › Random article › Previous page | Mc | 12 | 134 |  |  |  |
| wiki › Random article › Save for reading offline | ACDIJLMXd | 38 | 370 | measured off, but right: a title with k or brackets: centred by its capitals |  |  |
| wiki › Random article › Text size | CEFIJLMXd | 9 | 27 |  |  |  |
| wiki › Save an article to read it without Wi‑Fi | a | 3 | 29 |  |  |  |
| wiki › Search Wikipedia | ACDEFGIJLMNOWX`abcd | 81 | 4170 |  |  |  |
| wiki › Search Wikipedia › 10 more from this day | AN | 9 | 88 |  |  |  |
| wiki › Search Wikipedia › 2008The Lord's Resistance Army, a Ugandan rebel gr | CE | 12 | 132 |  |  |  |
| wiki › Search Wikipedia › 2009Due to a rupture of the Lanzhou–Zhengzhou–Chan | AN | 10 | 86 |  |  |  |
| wiki › Search Wikipedia › 2013Supporters of Congolese religious leader Paul- | AN | 12 | 96 |  |  |  |
| wiki › Search Wikipedia › 2016A Tupolev Tu-154 of the Russian Ministry of De | D | 6 | 66 |  |  |  |
| wiki › Search Wikipedia › 2021Burmese military forces killed at least 40 civ | EL | 12 | 132 |  |  |  |
| wiki › Search Wikipedia › 2024After the loss of aircraft systems, Azerbaijan | X | 6 | 42 |  |  |  |
| wiki › Search Wikipedia › Featured todayLove, Inc. (TV series)American telev | A | 6 | 66 |  |  |  |
| wiki › Search Wikipedia › Featured todayNativity (Christus)Oil on wood panel | Ccd | 18 | 162 |  |  |  |
| wiki › Search Wikipedia › Featured todayUnser Mund sei voll Lachens, BWV 110 | DX | 12 | 108 | measured off, but right: a title with k or brackets: centred by its capitals |  |  |
| wiki › Search Wikipedia › Lisbon 2Capital city of Portugal · 39 min read | d | 2 | 22 |  |  |  |
| wiki › Search Wikipedia › Lisbon 3Capital city of Portugal · 39 min read | d | 2 | 22 |  |  |  |
| wiki › Search Wikipedia › LisbonCapital city of Portugal | ACDMNc | 36 | 370 |  |  |  |
| wiki › Search Wikipedia › LisbonCapital city of Portugal · 39 min read | AIJMXc | 36 | 366 |  |  |  |
| wiki › Search Wikipedia › More | AEFN | 4 | 39 |  |  |  |
| wiki › Search Wikipedia › Random article | ACDEFIJLMNOXcd | 63 | 622 |  |  |  |
| wiki › Search Wikipedia › TramVehicle running on rails along streets | ADINXc | 36 | 336 |  |  |  |
| wiki › Tram that goes on for much longer than anybody wou | Lb | 3 | 28 |  |  |  |
| wiki › Tram that goes on for much longer than anybody wou › Text size | L | 1 | 3 |  |  |  |
| wiki › TramVehicle running on rails along streets | ACDEGIJMNWX`c | 69 | 681 |  |  |  |
| wiki › TramVehicle running on rails along streets › Contents | CN | 12 | 28 |  |  |  |
| wiki › TramVehicle running on rails along streets › Next page | c | 6 | 54 |  |  |  |
| wiki › TramVehicle running on rails along streets › Save for reading offline | CN | 12 | 108 |  |  |  |
| wiki › TramVehicle running on rails along streets › Text size | ACDEGINX`c | 10 | 33 |  |  |  |
