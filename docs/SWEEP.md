# The sweep

Every screen of KindleOS that the machine could reach, looked at and measured on its drawn ink (item 64). Made by `node tools/sweep-table.js write` from the runs of `tools/page-sweep.js`; a screen without a line here was **not** checked.

2846 screens, 30681 pictures, 523083 controls measured, 27 faults open.

**Looks:** A = 100%; B = 140%; C = 100%, ink; D = 100%, mono; E = 100%, serif; F = 100%, no data; G = 100%, offline; H = 140%, no data; I = 100%, contrast; J = 100%, one hand; K = 100%, long names; L = 100%, page by page; M = 140% large targets; N = 100%, lots of data; O = 100%, ink, no data; P = 100% large targets; Q = 100%, no data, mono; R = 100%, serif, no data; S = 140% large targets, ink; T = 100%, contrast, no data; U = 140% large targets, mono; V = 140% large targets, serif; W = 100%, no data, page by page; X = 140% large targets, no data; Y = 140% large targets, contrast; Z = 140% large targets, long names; [ = 140% large targets, lots of data; \ = 140% large targets, page by page; ] = 140% large targets, serif, offline; ^ = 140% large targets, serif, no data; _ = 140% large targets, serif, long names; ` = 140% large targets, serif, page by page; a = 140% large targets, serif, lots of data; b = 140% large targets, contrast, lots of data.

**On the Kindle** is empty where a screen was seen in the simulator only.

## Not checked

- dialogs opened over the keyboard, other than the ones an app opens itself (they are in the tests: 87-rest, 30-keyboard)
- only in three looks (100%; 140% serif and Mono), by script (tools/scenes/): the PIN page and locked widgets, the running Kids profile, the timer while it runs, the world clock's row menu, the alarm's screen, the Wall's editing, pictures of several sizes, the desk clock, Claude's questions, the end of a Focus session, an app that crashed
- in five looks (100%; 140% serif and Mono with larger targets; ink; High contrast), by script, 28 Dec 2026: Local AI’s chat while an answer goes on (“Still writing…”), with a sentence of the Kindle’s own (“This Kindle”), an event asked for with its end and its place, and the event put right (“was 08:30 – 19:30”; too thin in High contrast at first, mended) (tools/scenes/computer.js), and the question before Remote testing is turned on, with 4, 8 or 12 hours chosen (tools/scenes/remote.js): nothing off
- KOReader itself and Amazon's reader: other programs
- everything that only the real Kindle has: its own menu, the light's hardware, USB storage, sleep

## aikindle

Last swept 2026-12-26 23:45 (UTC).

| Screen | Looks | Pictures | Controls measured | Fault | Mended | On the Kindle |
|---|---|---|---|---|---|---|
| aikindle | ABCIV | 12 | 125 |  |  |  |
| aikindle › Get a model | ABCIV | 7 | 85 |  |  |  |
| aikindle › Get a model › Meanings, damaged on the wayA download whose check | ABCIV | 5 | 19 |  |  |  |
| aikindle › Get a model › Meanings, smallFinds notes, tasks and events by wh | ABCIV | 5 | 4 |  |  |  |
| aikindle › Get a model › Talker, gone from the serverA download that is not | ABCIV | 5 | 19 |  |  |  |
| aikindle › Get a model › Talker, smallWrites short answers on the Kindle it | ABCIV | 5 | 19 |  |  |  |
| aikindle › What it makes of a sentenceSuch as “remind me to c | B | 2 | 17 |  |  |  |
| aikindle › What it makes of a sentenceSuch as “remind me to c › Write a request | B | 3 | 148 |  |  |  |
| aikindle › Write a request | ACIV | 13 | 659 |  |  |  |
| aikindle › made-up-wordsFinds by meaning · 1 KB | ABCIV | 5 | 19 |  |  |  |
| aikindle › made-up-wordsFinds by meaning · 1 KB › Remove it | ABCIV | 5 | 15 |  |  |  |

## aiset

Last swept 2026-12-26 23:45 (UTC). 27 more taps were left out (the limit of taps for one app).

| Screen | Looks | Pictures | Controls measured | Fault | Mended | On the Kindle |
|---|---|---|---|---|---|---|
| aiset | ABCIV | 15 | 160 |  |  |  |
| aiset › Ask it a test questionHow long your computer takes | ABCIV | 11 | 102 |  |  |  |
| aiset › Ask it a test questionHow long your computer takes › Translate intoAsked the first time | ABCI | 24 | 192 | measured off, but right: its accents stand two high above the letters; the letters themselves are on the row's middle, as in the rows around it; measured off, but right: Hangul fills its square higher and lower than Latin letters do; it stands on the same line as the rows around it; measured off, bu |  |  |
| aiset › ClaudeNot paired with kosbridge on your computer | ABCIV | 12 | 151 |  |  |  |
| aiset › ClaudeNot paired with kosbridge on your computer › 123456 | ABCIV | 11 | 529 |  |  |  |
| aiset › ClaudeNot paired with kosbridge on your computer › Connect | ABCIV | 6 | 81 |  |  |  |
| aiset › ClaudeNot paired with kosbridge on your computer › Type the address | ABCIV | 10 | 122 |  |  |  |
| aiset › GeminiNo API key yet | ABCIV | 8 | 132 |  |  |  |
| aiset › GeminiNo API key yet › A name for the boat21:37 | A | 1 | 11 |  |  |  |
| aiset › GeminiNo API key yet › A name for the boat21:38 | B | 1 | 7 |  |  |  |
| aiset › GeminiNo API key yet › A name for the boat21:40 | V | 1 | 7 |  |  |  |
| aiset › GeminiNo API key yet › A name for the boat21:41 | C | 1 | 11 |  |  |  |
| aiset › GeminiNo API key yet › A name for the boat21:43 | I | 1 | 10 |  |  |  |
| aiset › GeminiNo API key yet › Make a backgroundA picture for your lock screen | ABCIV | 8 | 110 |  |  |  |
| aiset › GeminiNo API key yet › More | ABCIV | 5 | 34 |  |  |  |
| aiset › GeminiNo API key yet › New chat | ABCIV | 5 | 65 |  |  |  |
| aiset › GeminiNo API key yet › Paste API key | ABCIV | 5 | 240 |  |  |  |
| aiset › GeminiNo API key yet › Settings | ABCIV | 11 | 143 | measured off, but right: its l's are drawn taller than its capitals: the letters' middle is right |  |  |
| aiset › This KindleUnderstands a request, finds by meaning | ABCIV | 12 | 127 |  |  |  |
| aiset › This KindleUnderstands a request, finds by meaning › Get a model | ABCIV | 7 | 85 |  |  |  |
| aiset › This KindleUnderstands a request, finds by meaning › Write a request | ABCIV | 16 | 807 |  |  |  |
| aiset › This KindleUnderstands a request, finds by meaning › made-up-wordsFinds by meaning · 1 KB | ABCIV | 5 | 19 |  |  |  |
| aiset › Translate intoAsked the first time | ABCIV | 30 | 223 | measured off, but right: its accents stand two high above the letters; the letters themselves are on the row's middle, as in the rows around it; measured off, but right: Hangul fills its square higher and lower than Latin letters do; it stands on the same line as the rows around it; measured off, bu |  |  |
| aiset › Translate intoAsked the first time › Afrikaans | ABCIV | 13 | 138 |  |  |  |
| aiset › Translate intoAsked the first time › Bahasa Indonesia | ABCIV | 13 | 138 |  |  |  |
| aiset › Translate intoAsked the first time › Català | ABCIV | 13 | 138 |  |  |  |
| aiset › Translate intoAsked the first time › Dansk | ABCIV | 13 | 138 |  |  |  |
| aiset › Translate intoAsked the first time › Deutsch | ABCIV | 13 | 138 |  |  |  |
| aiset › Translate intoAsked the first time › Eesti | ABCIV | 13 | 138 |  |  |  |
| aiset › Translate intoAsked the first time › English | ABCIV | 13 | 138 |  |  |  |
| aiset › Translate intoAsked the first time › Español | ABCIV | 13 | 138 |  |  |  |
| aiset › Translate intoAsked the first time › Esperanto | ABCIV | 13 | 138 |  |  |  |
| aiset › Translate intoAsked the first time › Français | ABCIV | 13 | 138 |  |  |  |
| aiset › Translate intoAsked the first time › Gaeilge | ABCIV | 13 | 138 |  |  |  |
| aiset › Translate intoAsked the first time › Galego | ABCIV | 13 | 138 |  |  |  |
| aiset › Translate intoAsked the first time › Hrvatski | ABCIV | 13 | 138 |  |  |  |
| aiset › Translate intoAsked the first time › Italiano | ABCIV | 13 | 138 |  |  |  |
| aiset › Translate intoAsked the first time › Kiswahili | ACIV | 10 | 119 |  |  |  |
| aiset › Translate intoAsked the first time › Latina | V | 3 | 19 |  |  |  |
| aiset › Translate intoAsked the first time › Nederlands | ABCIV | 13 | 138 |  |  |  |
| aiset › Translate intoAsked the first time › Português (Brasil) | ABCIV | 13 | 138 |  |  |  |
| aiset › Translate intoAsked the first time › Português (Portugal) | ABCIV | 13 | 138 |  |  |  |
| aiset › Translate intoAsked the first time › Íslenska | ABCIV | 13 | 138 |  |  |  |
| aiset › Translate intoAsked the first time › Čeština | ABCIV | 13 | 138 |  |  |  |
| aiset › Translate intoAsked the first time › Ελληνικά | ABCIV | 13 | 138 |  |  |  |
| aiset › Your computerNot connected yet | ABCIV | 10 | 152 |  |  |  |
| aiset › Your computerNot connected yet › Connect | ABCIV | 13 | 168 |  |  |  |
| aiset › Your computerNot connected yet › New chat | ABCIV | 5 | 65 |  |  |  |
| aiset › Your computerNot connected yet › Settings | ABCIV | 9 | 112 | measured off, but right: a title with k or brackets: centred by its capitals |  |  |

## calculator

Last swept 2026-12-25 04:25 (UTC). 61 more taps were left out (the limit of taps for one app). Raised signs in another font; unit names cut at the largest text.

| Screen | Looks | Pictures | Controls measured | Fault | Mended | On the Kindle |
|---|---|---|---|---|---|---|
| calculator | ACDEIJLMUV]` | 12 | 413 | Raised signs in another font; unit names cut at the largest text. | Drawn from the keys' own letters; shorter names where they don't fit. | 25 Dec: 100 %, 140 % serif, 140 % Mono |
| calculator › Currency | ACDEIJLMUV]` | 13 | 287 | measured off, but right: a title with k or brackets: centred by its capitals; measured off, but right: the converter's figures stand on the middle of their unit's box (472.0 of 472.5, 627.5 of 627); the cell measured here is a little taller below |  |  |
| calculator › Currency › British pound | ADIMUV` | 7 | 167 | measured off, but right: a title with k or brackets: centred by its capitals; measured off, but right: the converter's figures stand on the middle of their unit's box (472.0 of 472.5, 627.5 of 627); the cell measured here is a little taller below |  |  |
| calculator › Currency › Canadian dollar | AD | 2 | 54 | measured off, but right: a title with k or brackets: centred by its capitals |  |  |
| calculator › Currency › Chinese yuan | ACD | 3 | 79 | measured off, but right: a title with k or brackets: centred by its capitals |  |  |
| calculator › Currency › Euro, the unit to convert | ACDUV | 30 | 485 |  |  |  |
| calculator › Currency › Japanese yen | ADI | 3 | 79 | measured off, but right: a title with k or brackets: centred by its capitals |  |  |
| calculator › Currency › New rates | ACDMUV | 6 | 94 | measured off, but right: a title with k or brackets: centred by its capitals; measured off, but right: the converter's figures stand on the middle of their unit's box (472.0 of 472.5, 627.5 of 627); the cell measured here is a little taller below |  |  |
| calculator › Currency › Swiss franc | ADUV` | 5 | 121 | measured off, but right: a title with k or brackets: centred by its capitals; measured off, but right: the converter's figures stand on the middle of their unit's box (472.0 of 472.5, 627.5 of 627); the cell measured here is a little taller below |  |  |
| calculator › Everyday sums | ACDEIJL | 14 | 266 |  |  |  |
| calculator › Everyday sums › Average of a listAnd its middle, sum and spread | ADE | 3 | 24 |  |  |  |
| calculator › Everyday sums › Convert unitsSuch as 10 km in miles | ACDEI | 5 | 40 |  |  |  |
| calculator › Everyday sums › DiscountThe price after a percentage off | ADEIJL | 6 | 53 |  |  |  |
| calculator › Everyday sums › Fuel for a tripLitres and what they cost | ACDEIL | 6 | 57 |  |  |  |
| calculator › Everyday sums › In proportionIf 3 cost 7.50, what do 5 cost | ACDEJL | 6 | 56 |  |  |  |
| calculator › Everyday sums › LoanWhat it costs each month | ADE | 3 | 33 |  |  |  |
| calculator › Everyday sums › SavingsWhat it grows to | ADEL | 4 | 44 |  |  |  |
| calculator › Everyday sums › TaxVAT added, or already in it | ADE | 3 | 30 |  |  |  |
| calculator › Everyday sums › Tip and splitWhat each person pays | ACDEL | 5 | 49 |  |  |  |
| calculator › Everyday sums › Up or down by how muchThe change, in % | ACDEL | 5 | 46 |  |  |  |
| calculator › Everyday sums › What percent is itA part of a whole | ADEI | 4 | 38 |  |  |  |
| calculator › Graph | ACDEIJLMUV]` | 17 | 279 | measured off, but right: the widest line ends in a thin letter; the text block itself is centred |  |  |
| calculator › Graph › Add a function | MUV]` | 5 | 250 |  |  |  |
| calculator › Graph › Examples | CIMUV` | 30 | 304 |  |  |  |
| calculator › Graph › History | CIMUV]` | 12 | 40 |  |  |  |
| calculator › Graph › Next page | ` | 1 | 14 |  |  |  |
| calculator › History | ACDEIJL | 7 | 24 |  |  |  |
| calculator › History › 1.4142135624√(2) = | ACDIL | 5 | 190 |  |  |  |
| calculator › History › 8412×7 = | ACDIL | 5 | 190 |  |  |  |
| calculator › History › Clear history | ACD | 3 | 9 |  |  |  |
| calculator › History › x = −3, x = 3x² = 9 | ACD | 6 | 107 |  |  |  |
| calculator › History › y = sin(x)Graph | ADIL | 4 | 116 |  |  |  |
| calculator › More | ACDEIJLMUV]` | 12 | 113 |  |  |  |
| calculator › More › Constants | AD | 8 | 8 |  |  |  |
| calculator › More › Everyday sums | UV` | 10 | 111 |  |  |  |
| calculator › More › History | MUV] | 8 | 28 |  |  |  |
| calculator › More › How numbers are shown | ADI | 3 | 38 |  |  |  |
| calculator › More › More… | UV` | 3 | 29 |  |  |  |
| calculator › More › This number, other ways | ACDI | 8 | 4 |  |  |  |
| calculator › Scientific | ACDEIJLMUV]` | 12 | 665 |  |  |  |
| calculator › Scientific › History | AD | 2 | 8 |  |  |  |
| calculator › Scientific › More | MUV]` | 5 | 47 |  |  |  |
| calculator › Solve | ACDEIJLMUV]` | 12 | 627 |  |  |  |
| calculator › Solve › Examples | ] | 6 | 43 |  |  |  |
| calculator › Units | ACDEIJLMUV]` | 12 | 337 |  |  |  |
| calculator › Units › Area | ACDUV] | 6 | 176 | measured off, but right: the converter's figures stand on the middle of their unit's box (472.0 of 472.5, 627.5 of 627); the cell measured here is a little taller below |  |  |
| calculator › Units › Data | ADUV` | 5 | 152 |  |  |  |
| calculator › Units › Energy | ADIUV` | 6 | 176 |  |  |  |
| calculator › Units › Fuel | ACDUV] | 6 | 176 |  |  |  |
| calculator › Units › Power | ADIMUV] | 7 | 208 |  |  |  |
| calculator › Units › Pressure | ACDUV | 5 | 144 |  |  |  |
| calculator › Units › Speed | ADUV | 4 | 120 |  |  |  |
| calculator › Units › Temperature | ADEIUV] | 7 | 202 | measured off, but right: the converter's figures stand on the middle of their unit's box (472.0 of 472.5, 627.5 of 627); the cell measured here is a little taller below |  |  |
| calculator › Units › Time | ADUV` | 5 | 152 |  |  |  |
| calculator › Units › Volume | ACDMUV | 6 | 176 |  |  |  |
| calculator › Units › Weight | ADEIUV` | 7 | 202 |  |  |  |

## calendar

Last swept 2026-12-25 04:07 (UTC). 67 more taps were left out (the limit of taps for one app).

| Screen | Looks | Pictures | Controls measured | Fault | Mended | On the Kindle |
|---|---|---|---|---|---|---|
| calendar | ACDEFGIJKLMNUV]^_`a | 51 | 799 |  |  | 25 Dec: 100 %, 140 % serif, 140 % Mono |
| calendar › Agenda | ACDEFGIJKLMNUV]^_`a | 57 | 734 |  |  |  |
| calendar › Agenda › Dentist that goes on for much longer than anybody | _ | 1 | 7 |  |  |  |
| calendar › Agenda › Dentist10:00 – 10:45 | ACDEGIMUV]` | 11 | 101 |  |  |  |
| calendar › Agenda › Maria’s birthday that goes on for much longer than | _ | 2 | 16 |  |  |  |
| calendar › Agenda › Maria’s birthdayAll day · Every year | ACDEGIMUV]` | 11 | 112 |  |  |  |
| calendar › Agenda › Next page | ` | 3 | 32 |  |  |  |
| calendar › Dinner with Maria 1020:00 – 22:00 · The old harbou | Na | 2 | 20 |  |  |  |
| calendar › Dinner with Maria 1020:00 – 22:00 · The old harbou › Delete | a | 1 | 3 |  |  |  |
| calendar › Dinner with Maria 1420:00 – 22:00 · The old harbou | Na | 2 | 20 |  |  |  |
| calendar › Dinner with Maria 1820:00 – 22:00 · The old harbou | Na | 2 | 20 |  |  |  |
| calendar › Dinner with Maria 220:00 – 22:00 · The old harbour | Na | 2 | 20 |  |  |  |
| calendar › Dinner with Maria 620:00 – 22:00 · The old harbour | N | 1 | 12 |  |  |  |
| calendar › Dinner with Maria that goes on for much longer tha | K_ | 3 | 26 |  |  |  |
| calendar › Dinner with Maria that goes on for much longer tha › Delete | _ | 1 | 3 |  |  |  |
| calendar › Dinner with Maria20:00 – 22:00 · The old harbour | ACDEGIJLMUV]` | 13 | 135 |  |  |  |
| calendar › Dinner with Maria20:00 – 22:00 · The old harbour › Delete | ACDEGIMUV]` | 11 | 33 |  |  |  |
| calendar › Go to a date | ACDEFGIJKLMNUV]^_`a | 19 | 1023 |  |  |  |
| calendar › Go to a date › December 2026 | ACDEGIMUV]^_`a | 14 | 240 |  |  |  |
| calendar › Go to a date › Earlier | ACDEGIMUV]^_`a | 14 | 756 |  |  |  |
| calendar › Go to a date › Later | ACDEGIMUV]^_`a | 14 | 756 |  |  |  |
| calendar › More | MUV]^_`a | 8 | 46 |  |  |  |
| calendar › More › Next month | MUV]^_`a | 17 | 231 |  |  |  |
| calendar › More › Previous month | MUV]^_`a | 17 | 235 |  |  |  |
| calendar › New event | ACDEFGIJKLMNUV]^_`a | 74 | 3745 |  |  |  |
| calendar › New event › Add event | ACDEGIMUV]^_a | 33 | 393 |  |  |  |
| calendar › New event › All day | ACDEGIMUV]^_a | 33 | 414 |  |  |  |
| calendar › New event › Date: Fri 25 Dec | ADUV | 4 | 220 |  |  |  |
| calendar › New event › Date: Thu 24 Dec | CEGIKM]^_`a | 11 | 590 |  |  |  |
| calendar › New event › Ends: 03:00 | DU | 2 | 84 |  |  |  |
| calendar › New event › Ends: 06:00 | AV | 2 | 84 |  |  |  |
| calendar › New event › Ends: 10:00 | G | 1 | 41 |  |  |  |
| calendar › New event › Ends: 14:00 | CI | 2 | 82 |  |  |  |
| calendar › New event › Ends: 15:00 | _ | 1 | 41 |  |  |  |
| calendar › New event › Ends: 16:00 | ^`a | 3 | 118 |  |  |  |
| calendar › New event › Ends: 17:00 | ] | 1 | 41 |  |  |  |
| calendar › New event › Ends: 21:00 | M | 1 | 41 |  |  |  |
| calendar › New event › Ends: 23:00 | E | 1 | 42 |  |  |  |
| calendar › New event › Once | ` | 3 | 30 |  |  |  |
| calendar › New event › Previous page | ` | 4 | 40 |  |  |  |
| calendar › New event › Starts: 02:00 | DU | 2 | 82 |  |  |  |
| calendar › New event › Starts: 05:00 | AV | 2 | 82 |  |  |  |
| calendar › New event › Starts: 09:00 | G | 1 | 40 |  |  |  |
| calendar › New event › Starts: 13:00 | CI | 2 | 80 |  |  |  |
| calendar › New event › Starts: 14:00 | _ | 1 | 40 |  |  |  |
| calendar › New event › Starts: 15:00 | ^`a | 3 | 115 |  |  |  |
| calendar › New event › Starts: 16:00 | ] | 1 | 40 |  |  |  |
| calendar › New event › Starts: 20:00 | M | 1 | 40 |  |  |  |
| calendar › New event › Starts: 22:00 | E | 1 | 41 |  |  |  |
| calendar › New event › Where? (optional) | ` | 4 | 204 |  |  |  |
| calendar › Next month | ACDEFGIJKLN | 22 | 511 |  |  |  |
| calendar › Next month › Go to a date | ACDEFGIKLN | 10 | 540 |  |  |  |
| calendar › Next month › New event | ACDEFGIKLN | 30 | 1563 |  |  |  |
| calendar › Next month › Team standup09:30 – 10:00 · Every week | AD | 2 | 24 |  |  |  |
| calendar › Next page | L` | 3 | 41 |  |  |  |
| calendar › Next page › More | ` | 1 | 2 |  |  |  |
| calendar › Previous month | ACDEFGIJKLN | 22 | 487 |  |  |  |
| calendar › Previous month › Go to a date | ACDEFGIJKLN | 11 | 594 |  |  |  |
| calendar › Previous month › New event | ACDEFGIJKLN | 33 | 1718 |  |  |  |
| calendar › Previous month › Next page | L | 1 | 19 |  |  |  |
| calendar › Subscribed calendars | ACDEFGIJKLMNUV]^_`a | 27 | 317 |  |  |  |
| calendar › Subscribed calendars › Add calendar | ACDEFGIJKLMUV]^_`a | 18 | 855 |  |  |  |
| calendar › Subscribed calendars › Next page | ` | 1 | 12 |  |  |  |
| calendar › Team standup 109:30 – 10:00 · Every week | Na | 2 | 20 |  |  |  |
| calendar › Team standup 109:30 – 10:00 · Every week › Delete | a | 1 | 3 |  |  |  |
| calendar › Team standup 109:30 – 10:00 · Every week › Edit | a | 3 | 22 |  |  |  |
| calendar › Team standup 1309:30 – 10:00 · Every week | Na | 2 | 20 |  |  |  |
| calendar › Team standup 1309:30 – 10:00 · Every week › Delete | a | 1 | 3 |  |  |  |
| calendar › Team standup 1709:30 – 10:00 · Every week | Na | 2 | 20 |  |  |  |
| calendar › Team standup 1709:30 – 10:00 · Every week › Delete | a | 1 | 3 |  |  |  |
| calendar › Team standup that goes on for much longer than any | K_ | 3 | 28 |  |  |  |
| calendar › Team standup that goes on for much longer than any › Delete | _ | 1 | 3 |  |  |  |
| calendar › Team standup that goes on for much longer than any › Edit | _ | 3 | 22 |  |  |  |
| calendar › Team standup09:30 – 10:00 · Every week | ACDEGIJLMUV]` | 13 | 135 |  |  |  |
| calendar › Team standup09:30 – 10:00 · Every week › Delete | ACDEGIMUV]` | 11 | 33 |  |  |  |
| calendar › Team standup09:30 – 10:00 · Every week › Edit | ACDEGIMUV]` | 28 | 367 |  |  |  |

## cards

Last swept 2026-12-25 04:13 (UTC). 39 more taps were left out (the limit of taps for one app).

| Screen | Looks | Pictures | Controls measured | Fault | Mended | On the Kindle |
|---|---|---|---|---|---|---|
| cards | ACDEFIJKLMNUV^_`a | 42 | 554 |  |  | 25 Dec: 100 %, 140 % serif, 140 % Mono |
| cards › An empty deck 30 cards | Na | 3 | 39 |  |  |  |
| cards › An empty deck 30 cards › Add a card | a | 2 | 9 |  |  |  |
| cards › An empty deck 30 cards › More | a | 1 | 9 |  |  |  |
| cards › An empty deck 60 cards | Na | 3 | 39 |  |  |  |
| cards › An empty deck 60 cards › Add a card | a | 2 | 9 |  |  |  |
| cards › An empty deck 60 cards › More | a | 1 | 9 |  |  |  |
| cards › An empty deck 90 cards | Na | 3 | 39 |  |  |  |
| cards › An empty deck that goes on for much longer than an | K_ | 3 | 35 |  |  |  |
| cards › An empty deck that goes on for much longer than an › Add a card | K_ | 3 | 18 |  |  |  |
| cards › An empty deck that goes on for much longer than an › More | K_ | 2 | 18 |  |  |  |
| cards › An empty deck0 cards | ACDEIJLMUV` | 15 | 205 | measured off, but right: the widest line ends in a comma or a thin letter; the text block itself is centred |  |  |
| cards › An empty deck0 cards › Add a card | ACDEILMUV` | 14 | 96 |  |  |  |
| cards › An empty deck0 cards › More | ACDEILMUV` | 10 | 91 |  |  |  |
| cards › An empty deck0 cards › Next page | ` | 1 | 15 |  |  |  |
| cards › Capitals of Europe 16 cards · 6 new | Na | 5 | 38 |  |  |  |
| cards › Capitals of Europe 16 cards · 6 new › Add a card | Na | 3 | 18 |  |  |  |
| cards › Capitals of Europe 16 cards · 6 new › FranceParis | a | 2 | 11 |  |  |  |
| cards › Capitals of Europe 16 cards · 6 new › More | Na | 2 | 24 |  |  |  |
| cards › Capitals of Europe 16 cards · 6 new › PortugalLisbon | N | 1 | 10 |  |  |  |
| cards › Capitals of Europe 16 cards · 6 new › Review6 cards6 new · about 1 minute | Na | 2 | 14 |  |  |  |
| cards › Capitals of Europe 46 cards · 6 new | Na | 5 | 38 |  |  |  |
| cards › Capitals of Europe 46 cards · 6 new › Add a card | a | 2 | 9 |  |  |  |
| cards › Capitals of Europe 46 cards · 6 new › FranceParis | a | 2 | 11 |  |  |  |
| cards › Capitals of Europe 46 cards · 6 new › More | a | 1 | 12 |  |  |  |
| cards › Capitals of Europe 76 cards · 6 new | Na | 5 | 38 |  |  |  |
| cards › Capitals of Europe 76 cards · 6 new › Add a card | a | 2 | 9 |  |  |  |
| cards › Capitals of Europe 76 cards · 6 new › FranceParis | a | 2 | 11 |  |  |  |
| cards › Capitals of Europe 76 cards · 6 new › More | a | 1 | 12 |  |  |  |
| cards › Capitals of Europe that goes on for much longer th | K_ | 5 | 38 |  |  |  |
| cards › Capitals of Europe that goes on for much longer th › Add a card | K_ | 3 | 18 |  |  |  |
| cards › Capitals of Europe that goes on for much longer th › France that goes on for much longer than anybody  | K | 1 | 10 |  |  |  |
| cards › Capitals of Europe that goes on for much longer th › More | K_ | 2 | 24 |  |  |  |
| cards › Capitals of Europe that goes on for much longer th › Portugal that goes on for much longer than anybod | _ | 2 | 11 |  |  |  |
| cards › Capitals of Europe that goes on for much longer th › Review6 cards6 new · about 1 minute | K_ | 3 | 19 |  |  |  |
| cards › Capitals of Europe6 cards · 6 new | ACDEIJLMUV` | 25 | 223 |  |  |  |
| cards › Capitals of Europe6 cards · 6 new › Add a card | ACDEIJLMUV` | 15 | 104 |  |  |  |
| cards › Capitals of Europe6 cards · 6 new › FranceParis | ACDEIJLMUV` | 15 | 119 |  |  |  |
| cards › Capitals of Europe6 cards · 6 new › More | ACDEIJLMUV` | 11 | 129 |  |  |  |
| cards › Capitals of Europe6 cards · 6 new › Next page | ` | 2 | 18 |  |  |  |
| cards › Capitals of Europe6 cards · 6 new › Review6 cards6 new · about 1 minute | ACDEIJLMUV` | 11 | 82 |  |  |  |
| cards › Italian verbs 23 cards · 3 new | Na | 3 | 22 |  |  |  |
| cards › Italian verbs 23 cards · 3 new › Add a card | Na | 3 | 18 |  |  |  |
| cards › Italian verbs 23 cards · 3 new › More | Na | 2 | 24 |  |  |  |
| cards › Italian verbs 23 cards · 3 new › Review3 cards3 new · about 1 minute | Na | 2 | 14 |  |  |  |
| cards › Italian verbs 23 cards · 3 new › to eatmangiare | Na | 3 | 21 |  |  |  |
| cards › Italian verbs 53 cards · 3 new | Na | 3 | 22 |  |  |  |
| cards › Italian verbs 53 cards · 3 new › Add a card | a | 2 | 9 |  |  |  |
| cards › Italian verbs 53 cards · 3 new › More | a | 1 | 12 |  |  |  |
| cards › Italian verbs 53 cards · 3 new › to eatmangiare | a | 2 | 11 |  |  |  |
| cards › Italian verbs 83 cards · 3 new | Na | 3 | 22 |  |  |  |
| cards › Italian verbs that goes on for much longer than an | K_ | 3 | 22 |  |  |  |
| cards › Italian verbs that goes on for much longer than an › Add a card | K_ | 3 | 18 |  |  |  |
| cards › Italian verbs that goes on for much longer than an › More | K_ | 2 | 24 |  |  |  |
| cards › Italian verbs that goes on for much longer than an › Review3 cards3 new · about 1 minute | K_ | 3 | 19 |  |  |  |
| cards › Italian verbs that goes on for much longer than an › to eat that goes on for much longer than anybody  | K_ | 3 | 21 |  |  |  |
| cards › Italian verbs3 cards · 3 new | ACDEIJLMUV` | 15 | 128 |  |  |  |
| cards › Italian verbs3 cards · 3 new › Add a card | ACDEILMUV` | 14 | 96 |  |  |  |
| cards › Italian verbs3 cards · 3 new › More | ACDEILMUV` | 10 | 121 |  |  |  |
| cards › Italian verbs3 cards · 3 new › Next page | ` | 1 | 10 |  |  |  |
| cards › Italian verbs3 cards · 3 new › Review3 cards3 new · about 1 minute | ACDEILMUV` | 10 | 74 |  |  |  |
| cards › Italian verbs3 cards · 3 new › to eatmangiare | ACDEILMUV` | 14 | 110 |  |  |  |
| cards › Less | ACDEIJKLMUV_` | 22 | 329 |  |  |  |
| cards › Less › New deck | ACDEIKMUV_` | 11 | 67 |  |  |  |
| cards › Less › Next page | ` | 1 | 12 |  |  |  |
| cards › Less › Previous page | ` | 3 | 33 |  |  |  |
| cards › More | ACDEIJKLMUV_` | 22 | 329 |  |  |  |
| cards › More › New deck | ACDEIMUV_` | 10 | 61 |  |  |  |
| cards › More › Next page | ` | 1 | 12 |  |  |  |
| cards › More › Previous page | ` | 3 | 33 |  |  |  |
| cards › New deck | ACDEFIJKLMNUV^_`a | 17 | 99 |  |  |  |
| cards › New deck › Make one card by card | ACDEFIJKLMNUV^_`a | 17 | 815 |  |  |  |
| cards › New deck › Paste a list of cards | ACDEFIJKLMNUV^_`a | 25 | 165 |  |  |  |
| cards › Next page | L` | 3 | 43 |  |  |  |
| cards › Next page › New deck | ` | 1 | 2 |  |  |  |
| cards › Review10 cards10 new · about 2 minutes | Na | 2 | 14 |  |  |  |
| cards › Review10 cards10 new · about 2 minutes › Show the answer | Na | 2 | 18 |  |  |  |
| cards › Review9 cards9 new · about 2 minutes | ACDEIJKLMUV_` | 14 | 101 |  |  |  |
| cards › Review9 cards9 new · about 2 minutes › Show the answer | ACDEIJKLMUV_` | 15 | 136 |  |  |  |

## claude

Last swept 2026-12-26 06:52 (UTC).

| Screen | Looks | Pictures | Controls measured | Fault | Mended | On the Kindle |
|---|---|---|---|---|---|---|
| claude | ACDEGIJLMUV]` | 32 | 335 |  |  | 25 Dec: 100 %, 140 % serif, 140 % Mono |
| claude › 123456 | ACUV` | 10 | 475 |  |  |  |
| claude › 192.168.1.20:8018 | EGIJLM]` | 21 | 1052 |  |  |  |
| claude › 192.168.1.20:8018 › 123456 | M] | 4 | 184 |  |  |  |
| claude › 192.168.1.20:8018 › 3It prints an address and a 6‑digit code. Enter bo | ` | 2 | 18 |  |  |  |
| claude › 2It shows a 6‑digit code: type it here. Both on th | C | 2 | 36 |  |  |  |
| claude › Connect | ACDEGIJLMUV]` | 15 | 175 |  |  |  |
| claude › Connect › 123456 | A` | 4 | 193 |  |  |  |
| claude › Connect › 192.168.1.20:8018 | DEGIJLM]` | 21 | 1051 |  |  |  |
| claude › Connect › A computer127.0.0.1:8018, no code yet | A | 1 | 19 |  |  |  |
| claude › Connect › Next page | L` | 2 | 28 |  |  |  |
| claude › Connect › Type the address | A | 1 | 16 |  |  |  |
| claude › Next page | L` | 4 | 45 |  |  |  |
| claude › Next page › 192.168.1.20:8018 | L | 2 | 105 |  |  |  |
| claude › Type the address | ACUV | 8 | 92 |  |  |  |
| claude › Type the address › 192.168.1.20:8018 | A | 2 | 102 |  |  |  |
| claude › Type the address › Connect | A | 1 | 16 |  |  |  |

## clock

Last swept 2026-12-26 06:29 (UTC). 27 more taps were left out (the limit of taps for one app).

| Screen | Looks | Pictures | Controls measured | Fault | Mended | On the Kindle |
|---|---|---|---|---|---|---|
| clock | ACDEFGIJKLMNUV^_`a | 25 | 347 |  |  | 25 Dec: 100 %, 140 % serif, 140 % Mono |
| clock › Alarm | ACDEFGIJKLMNUV^_`a | 34 | 550 |  |  |  |
| clock › Alarm › 07:00Work that goes on for much longer than anybod | K_ | 5 | 103 |  |  |  |
| clock › Alarm › 07:00Work · Weekdays · Sunrise 20 min | ACDEGIJLMUV`a | 32 | 708 |  |  |  |
| clock › Alarm › 09:30Once · No sunrise | ACDEGIJKLM_`a | 31 | 715 |  |  |  |
| clock › Alarm › New alarm | ACDEFGIJKLMNUV^_`a | 43 | 913 |  |  |  |
| clock › Alarm › Next page | ` | 1 | 13 |  |  |  |
| clock › Next page | ` | 1 | 12 |  |  |  |
| clock › Stopwatch | ACDEFGIJKLMNUV^_`a | 25 | 351 |  |  |  |
| clock › Stopwatch › Next page | ` | 1 | 13 |  |  |  |
| clock › Stopwatch › Start | ACDEFGIMN^_`a | 18 | 301 | measured off, but right: the stopwatch was running: the picture is a second younger than the measuring |  |  |
| clock › Stopwatch › Timer | M | 1 | 20 |  |  |  |
| clock › Timer | ACDEFGIJKLMNUV^_`a | 25 | 546 |  |  |  |
| clock › Timer › 1 h | ADEGN^_`a | 13 | 236 |  |  |  |
| clock › Timer › 1 min | ACDEGIKLMN^_`a | 18 | 352 |  |  |  |
| clock › Timer › 3 min | ACDEGIKLMN^_`a | 18 | 352 |  |  |  |
| clock › Timer › 5 min | ACDEGIMN^_`a | 16 | 304 |  |  |  |
| clock › Timer › Less | ADEG | 4 | 108 |  |  |  |
| clock › Timer › More | ADEG | 4 | 108 |  |  |  |
| clock › Timer › Next page | ` | 1 | 19 |  |  |  |
| clock › Timer › Start timer | ADEG | 4 | 96 |  |  |  |
| clock › World | ACDEFGIJKLMNUV^_`a | 33 | 365 |  |  |  |
| clock › World › Add city | ACDEFGIJKLM^_`a | 15 | 89 |  |  |  |
| clock › World › New York that goes on for much longer than anybody | K_ | 2 | 12 |  |  |  |
| clock › World › New YorkToday · −5 h · UTC−501:28 | A | 1 | 7 |  |  |  |
| clock › World › Next page | ` | 1 | 9 |  |  |  |
| clock › World › Tokyo that goes on for much longer than anybody wo | K_ | 2 | 6 |  |  |  |
| clock › World › TokyoToday · +9 h · UTC+915:28 | A | 1 | 4 |  |  |  |

## computer

Last swept 2026-12-28 18:09 (UTC).

| Screen | Looks | Pictures | Controls measured | Fault | Mended | On the Kindle |
|---|---|---|---|---|---|---|
| computer | ABCDEILM | 16 | 268 |  |  |  |
| computer › Connect | ABCDEILM | 19 | 266 |  |  |  |
| computer › Connect › 123456 | ABCDEILM | 17 | 837 | OPEN: OFF key "Key ?" 136x105: content 20x31, gaps L56 R56 T33 B37 <- top 33 vs bottom 37 |  |  |
| computer › Connect › 2It shows a 6‑digit code: type it here. Both on th | I | 2 | 32 |  |  |  |
| computer › Connect › Connect | ABCDEILM | 10 | 157 |  |  |  |
| computer › Connect › Next page | L | 1 | 21 |  |  |  |
| computer › Connect › Type the address | ABCDEILM | 16 | 215 |  |  |  |
| computer › New chat | ABCDDEILM | 9 | 130 |  |  |  |
| computer › New chat › Ask your computer… | ABCDEILM | 17 | 886 |  |  |  |
| computer › New chat › Chat options | ABCDEILM | 8 | 79 |  |  |  |
| computer › New chat › Connect | D | 2 | 33 |  |  |  |
| computer › New chat › Send | ABCDDEILM | 9 | 114 |  |  |  |
| computer › Next page | L | 1 | 20 |  |  |  |
| computer › Settings | ABCDEILM | 13 | 202 |  |  |  |
| computer › Settings › Delete all chats | ABCDEILM | 11 | 164 |  |  |  |
| computer › Settings › Look again | ABCDEILM | 13 | 186 |  |  |  |
| computer › Settings › Next page | L | 1 | 21 |  |  |  |
| computer › Settings › PersonaDefault | ABCDEILM | 10 | 175 |  |  |  |

## cook

Last swept 2026-12-26 07:09 (UTC). 13 more taps were left out (the limit of taps for one app).

| Screen | Looks | Pictures | Controls measured | Fault | Mended | On the Kindle |
|---|---|---|---|---|---|---|
| cook | ACDEGIJLMUV` | 12 | 127 |  |  | 25 Dec: 100 %, 140 % serif, 140 % Mono |
| cook › Add a recipe | ACDEGIJLMUV` | 12 | 78 |  |  |  |
| cook › Add a recipe › From a link | ACDEGIJLMUV | 11 | 527 |  |  |  |
| cook › Add a recipe › Type or paste it | ACDEGIJLMUV | 25 | 212 |  |  |  |
| cook › Lemon PancakesServes 2 · 20 min · 3 steps | ACDEGIJLMUV` | 29 | 490 |  |  |  |
| cook › Lemon PancakesServes 2 · 20 min · 3 steps › Beam to another Kindle | ACDEGILMUV | 24 | 1182 |  |  |  |
| cook › Lemon PancakesServes 2 · 20 min · 3 steps › Edit | ACDEGILMUV | 23 | 217 |  |  |  |
| cook › Lemon PancakesServes 2 · 20 min · 3 steps › Less | ACDEGILMUV | 23 | 402 |  |  |  |
| cook › Lemon PancakesServes 2 · 20 min · 3 steps › More | ACDEGILMUV | 23 | 402 |  |  |  |
| cook › Lemon PancakesServes 2 · 20 min · 3 steps › Start cooking | ACDEGILMUV | 10 | 132 | measured off, but right: a title with k or brackets: centred by its capitals |  |  |
| cook › Lemon PancakesServes 2 · 20 min · 3 steps › To the shopping list | ACDEGIMUV | 17 | 283 |  |  |  |
| cook › Tomato & Basil SoupServes 4 · 35 min · 3 steps · e | ACDEGIJLMUV` | 33 | 510 |  |  |  |
| cook › Tomato & Basil SoupServes 4 · 35 min · 3 steps · e › Beam to another Kindle | ACDEGIJLMUV | 26 | 1281 |  |  |  |
| cook › Tomato & Basil SoupServes 4 · 35 min · 3 steps · e › Edit | ACDEGIJLMUV | 25 | 237 |  |  |  |
| cook › Tomato & Basil SoupServes 4 · 35 min · 3 steps · e › Less | ACDEGIJLMUV | 28 | 446 |  |  |  |
| cook › Tomato & Basil SoupServes 4 · 35 min · 3 steps · e › More | ACDEGIJLMUV | 28 | 446 |  |  |  |
| cook › Tomato & Basil SoupServes 4 · 35 min · 3 steps · e › Next page | L | 1 | 19 |  |  |  |
| cook › Tomato & Basil SoupServes 4 · 35 min · 3 steps · e › Start cooking | ACDEGIJLMUV | 12 | 189 | measured off, but right: a title with k or brackets: centred by its capitals |  |  |
| cook › Tomato & Basil SoupServes 4 · 35 min · 3 steps · e › To the shopping list | ACDEGIJLMUV | 14 | 185 |  |  |  |

## dict

Last swept 2026-12-25 04:25 (UTC).

| Screen | Looks | Pictures | Controls measured | Fault | Mended | On the Kindle |
|---|---|---|---|---|---|---|
| dict | ACDEFGIJKLMNUV]^_`a | 36 | 409 |  |  | 25 Dec: 100 %, 140 % serif, 140 % Mono |
| dict › Look up a word | ACDEFGIJKLMNUV]^_`a | 54 | 2738 |  |  |  |
| dict › Look up a word › lantern 1light in a transparent protective case | a | 2 | 22 |  |  |  |
| dict › Look up a word › lantern 2light in a transparent protective case | a | 2 | 22 |  |  |  |
| dict › Look up a word › lantern that goes on for much longer than anybody | K | 1 | 15 |  |  |  |
| dict › Look up a word › lanternlight in a transparent protective case | AU | 8 | 62 |  |  |  |
| dict › More | ACDEFGIJKLMNUV]^_`a | 19 | 109 |  |  |  |
| dict › More › Clear recent words | ACDEGIJKLMNUV]_`a | 27 | 302 |  |  |  |
| dict › More › Dictionaries | ACDEGIJKLMNUV]_`a | 24 | 267 |  |  |  |
| dict › Next page | ` | 1 | 11 |  |  |  |
| dict › Next page › More | ` | 1 | 2 |  |  |  |
| dict › Without Wi‑FiGet a dictionaryPick your languages. | F^ | 3 | 34 |  |  |  |
| dict › Without Wi‑FiGet a dictionaryPick your languages. › Choose a language | F^ | 3 | 34 |  |  |  |
| dict › lantern 1light in a transparent protective case | Na | 3 | 37 |  |  |  |
| dict › lantern 1light in a transparent protective case › Look up in Wikipedia | Na | 8 | 100 |  |  |  |
| dict › lantern 1light in a transparent protective case › Remove from Saved | Na | 12 | 148 |  |  |  |
| dict › lantern 2light in a transparent protective case | Na | 3 | 37 |  |  |  |
| dict › lantern 2light in a transparent protective case › Look up in Wikipedia | Na | 8 | 100 |  |  |  |
| dict › lantern 2light in a transparent protective case › Remove from Saved | Na | 12 | 148 |  |  |  |
| dict › lantern 3light in a transparent protective case | Na | 3 | 37 |  |  |  |
| dict › lantern 3light in a transparent protective case › Look up in Wikipedia | Na | 8 | 100 |  |  |  |
| dict › lantern 3light in a transparent protective case › Remove from Saved | Na | 12 | 148 |  |  |  |
| dict › lantern that goes on for much longer than anybody | K_ | 3 | 33 |  |  |  |
| dict › lantern that goes on for much longer than anybody › Look up in Wikipedia | K_ | 2 | 20 |  |  |  |
| dict › lantern that goes on for much longer than anybody › Remove from Saved | K_ | 3 | 28 |  |  |  |
| dict › lanternlight in a transparent protective case | ACDEGIJLMUV]` | 45 | 390 |  |  |  |
| dict › lanternlight in a transparent protective case › Look up in Wikipedia | ACDEIJLMUV]` | 42 | 650 |  |  |  |
| dict › lanternlight in a transparent protective case › Next page | L` | 7 | 66 |  |  |  |
| dict › light that goes on for much longer than anybody wo | K_ | 3 | 28 |  |  |  |
| dict › light that goes on for much longer than anybody wo › Look up in Wikipedia | K_ | 8 | 100 |  |  |  |
| dict › lightelectromagnetic radiation that can produce a | ACDEGIJLMUV]` | 18 | 158 |  |  |  |
| dict › lightelectromagnetic radiation that can produce a › Look up in Wikipedia | ACDEGIJLMUV` | 38 | 632 |  |  |  |
| dict › lightelectromagnetic radiation that can produce a › Next page | ` | 1 | 11 |  |  |  |
| dict › lightelectromagnetic radiation that can produce a › See it in Wiktionary too | ACDEGIJLMUV]` | 63 | 418 |  |  |  |

## files

Last swept 2026-12-28 08:35 (UTC). 10 more taps were left out (the limit of taps for one app). Folder names cut by the ⋯ at 140%.

| Screen | Looks | Pictures | Controls measured | Fault | Mended | On the Kindle |
|---|---|---|---|---|---|---|
| files | ABCDEFIJKLMNUV]^_`a | 19 | 191 | Folder names cut by the ⋯ at 140%. | They end with … before it; the whole name is on its page. | 25 Dec: 100 %, 140 % serif, 140 % Mono |
| files › More | ABCDEFIJKLMNUV]^_`a | 19 | 180 |  |  |  |
| files › More › Screenshots | ABCDEFIJKLMNUV]^_`a | 19 | 210 |  |  |  |
| files › More › Show hidden files | CIL | 3 | 36 |  |  |  |
| files › New | ABCDEFIJKLMNUV]^_`a | 19 | 123 |  |  |  |
| files › New › New folder | ABCDEFIJKLMNUV]^_`a | 19 | 912 |  |  |  |
| files › New › New text file | ABCDEFIJKLMNUV]^_`a | 19 | 912 |  |  |  |
| files › Options | ABCDEFIJKLMNUV]^_`a | 19 | 123 |  |  |  |
| files › Options › Info | ABCDEFIKLMNV]^_`a | 17 | 8 |  |  |  |
| files › Options › Open folder | I | 1 | 24 |  |  |  |
| files › documentsFolder · Today 04:32 | U | 3 | 36 |  |  |  |
| files › documentsFolder · Today 04:32 › More | U | 1 | 13 |  |  |  |
| files › documentsFolder · Today 04:32 › New | U | 1 | 7 |  |  |  |
| files › documentsFolder · Today 08:29 | ACD | 3 | 72 |  |  |  |
| files › documentsFolder · Today 08:29 › More | AD | 2 | 26 |  |  |  |
| files › documentsFolder · Today 08:29 › New | ACD | 3 | 20 |  |  |  |
| files › documentsFolder · Today 08:29 › NotesFolder · Today 08:29 | CD | 2 | 28 |  |  |  |
| files › documentsFolder · Today 08:29 › Options | AC | 2 | 25 |  |  |  |
| files › documentsFolder · Today 08:29 › The Left Hand of Darkness - Ursula K. Le Guin.epub | CD | 2 | 0 |  |  |  |
| files › documentsFolder · Today 08:29 › Tides of the harbour.pdfBook (PDF) · 8 B · Today 0 | AC | 2 | 8 |  |  |  |
| files › documentsFolder · Today 08:29 › photo.pngImage · 70 B · Today 08:29 | ACD | 3 | 30 |  |  |  |
| files › documentsFolder · Today 08:29 › readme.logText (LOG) · 27 B · Today 08:29 | D | 1 | 8 |  |  |  |
| files › documentsFolder · Today 08:32 | BLM | 6 | 88 |  |  |  |
| files › documentsFolder · Today 08:32 › A Winter Story - Ada Finch.txtText (TXT) · 8.4 KB | LM | 12 | 84 |  |  |  |
| files › documentsFolder · Today 08:32 › More | BLM | 3 | 39 |  |  |  |
| files › documentsFolder · Today 08:32 › New | BLM | 3 | 21 |  |  |  |
| files › documentsFolder · Today 08:32 › NotesFolder · Today 08:32 | BLM | 3 | 34 |  |  |  |
| files › documentsFolder · Today 08:32 › Options | BL | 2 | 26 |  |  |  |
| files › documentsFolder · Today 08:32 › The Left Hand of Darkness - Ursula K. Le Guin.epub | L | 1 | 0 |  |  |  |
| files › documentsFolder · Today 08:32 › Tides of the harbour.pdfBook (PDF) · 8 B · Today 0 | BLM | 3 | 12 |  |  |  |
| files › documentsFolder · Today 08:32 › Walden - Henry David Thoreau.mobiBook (MOBI) · 8 B | BL | 2 | 5 |  |  |  |
| files › documentsFolder · Today 08:32 › photo.pngImage · 70 B · Today 08:32 | BLM | 3 | 22 |  |  |  |
| files › documentsFolder · Today 08:32 › readme.logText (LOG) · 27 B · Today 08:32 | BLM | 3 | 16 |  |  |  |
| files › documentsFolder · Today 08:33 | E | 1 | 24 |  |  |  |
| files › documentsFolder · Today 08:33 › A Winter Story - Ada Finch.txtText (TXT) · 8.4 KB | E | 6 | 48 |  |  |  |
| files › documentsFolder · Today 08:33 › More | E | 1 | 13 |  |  |  |
| files › documentsFolder · Today 08:33 › New | E | 1 | 7 |  |  |  |
| files › documentsFolder · Today 08:33 › Tides of the harbour.pdfBook (PDF) · 8 B · Today 0 | E | 1 | 4 |  |  |  |
| files › documentsFolder · Today 08:33 › photo.pngImage · 70 B · Today 08:32 | E | 1 | 10 |  |  |  |
| files › documentsFolder · Today 14:01 | _ | 3 | 36 |  |  |  |
| files › documentsFolder · Today 14:01 › A Winter Story and Other Stories of the Sea, the H | _ | 6 | 24 |  |  |  |
| files › documentsFolder · Today 14:01 › More | _ | 1 | 12 |  |  |  |
| files › documentsFolder · Today 14:01 › New | _ | 1 | 6 |  |  |  |
| files › documentsFolder · Today 14:01 › NotesFolder · Today 14:01 | _ | 1 | 10 |  |  |  |
| files › documentsFolder · Today 14:01 › Options | _ | 1 | 12 |  |  |  |
| files › documentsFolder · Today 14:01 › The Left Hand of Darkness and Other Stories of the | _ | 1 | 0 |  |  |  |
| files › documentsFolder · Today 14:01 › Tides of the harbour and Other Stories of the Sea, | _ | 2 | 20 |  |  |  |
| files › documentsFolder · Today 14:01 › Walden and Other Stories of the Sea, the Harbour a | _ | 2 | 19 |  |  |  |
| files › documentsFolder · Today 14:01 › photo.pngImage · 70 B · Today 14:01 | _ | 1 | 6 |  |  |  |
| files › documentsFolder · Today 14:01 › readme.logText (LOG) · 27 B · Today 14:01 | _ | 1 | 4 |  |  |  |
| files › documentsFolder · Today 14:12 | ^ | 1 | 8 |  |  |  |
| files › documentsFolder · Today 14:12 › More | ^ | 1 | 12 |  |  |  |
| files › documentsFolder · Today 14:12 › My Clippings.txtText (TXT) · 0 B · Today 14:12 | ^ | 1 | 4 |  |  |  |
| files › documentsFolder · Today 14:12 › New | ^ | 1 | 6 |  |  |  |
| files › documentsFolder · Today 14:12 › Options | ^ | 1 | 15 |  |  |  |
| files › documentsFolder · Today 14:24 | a | 6 | 72 |  |  |  |
| files › documentsFolder · Today 14:24 › A Winter Story - Ada Finch.txtText (TXT) · 8.4 KB | a | 6 | 24 |  |  |  |
| files › documentsFolder · Today 14:24 › Book number 11 - Some Author.txtText (TXT) · 8.4 K | a | 6 | 24 |  |  |  |
| files › documentsFolder · Today 14:24 › Book number 12 - Some Author.epubBook (EPUB) · 10 | a | 1 | 0 |  |  |  |
| files › documentsFolder · Today 14:24 › Book number 15 - Some Author.txtText (TXT) · 8.4 K | a | 6 | 24 |  |  |  |
| files › documentsFolder · Today 14:24 › Book number 16 - Some Author.epubBook (EPUB) · 10 | a | 1 | 0 |  |  |  |
| files › documentsFolder · Today 14:24 › Book number 19 - Some Author.txtText (TXT) · 8.4 K | a | 6 | 24 |  |  |  |
| files › documentsFolder · Today 14:24 › New | a | 1 | 6 |  |  |  |
| files › documentsFolder · Today 14:24 › NotesFolder · Today 14:24 | a | 1 | 10 |  |  |  |
| files › documentsFolder · Today 14:48 | ` | 3 | 41 |  |  |  |
| files › documentsFolder · Today 14:48 › A Winter Story - Ada Finch.txtText (TXT) · 8.4 KB | ` | 6 | 36 |  |  |  |
| files › documentsFolder · Today 14:48 › More | ` | 1 | 8 |  |  |  |
| files › documentsFolder · Today 14:48 › New | ` | 1 | 2 |  |  |  |
| files › documentsFolder · Today 14:48 › Next page | ` | 2 | 28 |  |  |  |
| files › documentsFolder · Today 14:48 › NotesFolder · Today 14:48 | ` | 1 | 10 |  |  |  |
| files › documentsFolder · Today 14:48 › Options | ` | 1 | 8 |  |  |  |
| files › documentsFolder · Today 14:48 › The Left Hand of Darkness - Ursula K. Le Guin.epub | ` | 1 | 0 |  |  |  |
| files › documentsFolder · Today 14:48 › Tides of the harbour.pdfBook (PDF) · 8 B · Today 1 | ` | 2 | 25 |  |  |  |
| files › documentsFolder · Today 14:48 › Walden - Henry David Thoreau.mobiBook (MOBI) · 8 B | ` | 1 | 12 |  |  |  |
| files › documentsFolder · Today 14:48 › photo.pngImage · 70 B · Today 14:48 | ` | 1 | 6 |  |  |  |
| files › documentsFolder · Today 14:48 › readme.logText (LOG) · 27 B · Today 14:48 | ` | 1 | 4 |  |  |  |
| files › documentsFolder · Today 15:06 | ] | 3 | 36 |  |  |  |
| files › documentsFolder · Today 15:06 › A Winter Story - Ada Finch.txtText (TXT) · 8.4 KB | ] | 6 | 24 |  |  |  |
| files › documentsFolder · Today 15:06 › More | ] | 1 | 12 |  |  |  |
| files › documentsFolder · Today 15:06 › New | ] | 1 | 6 |  |  |  |
| files › documentsFolder · Today 15:06 › NotesFolder · Today 15:06 | ] | 1 | 10 |  |  |  |
| files › documentsFolder · Today 15:06 › Options | ] | 1 | 12 |  |  |  |
| files › documentsFolder · Today 15:06 › The Left Hand of Darkness - Ursula K. Le Guin.epub | ] | 1 | 0 |  |  |  |
| files › documentsFolder · Today 15:06 › Tides of the harbour.pdfBook (PDF) · 8 B · Today 1 | ] | 2 | 21 |  |  |  |
| files › documentsFolder · Today 15:06 › Walden - Henry David Thoreau.mobiBook (MOBI) · 8 B | ] | 2 | 21 |  |  |  |
| files › documentsFolder · Today 15:06 › photo.pngImage · 70 B · Today 15:06 | ] | 1 | 6 |  |  |  |
| files › documentsFolder · Today 15:06 › readme.logText (LOG) · 27 B · Today 15:06 | ] | 1 | 4 |  |  |  |
| files › documentsFolder · Today 15:17 | K | 1 | 24 |  |  |  |
| files › documentsFolder · Today 15:17 › A Winter Story and Other Stories of the Sea, the H | K | 6 | 48 |  |  |  |
| files › documentsFolder · Today 15:17 › More | K | 1 | 12 |  |  |  |
| files › documentsFolder · Today 15:17 › New | K | 1 | 6 |  |  |  |
| files › documentsFolder · Today 15:17 › NotesFolder · Today 15:17 | K | 1 | 14 |  |  |  |
| files › documentsFolder · Today 15:17 › Options | K | 1 | 12 |  |  |  |
| files › documentsFolder · Today 15:17 › The Left Hand of Darkness and Other Stories of the | K | 1 | 0 |  |  |  |
| files › documentsFolder · Today 15:17 › Tides of the harbour and Other Stories of the Sea, | K | 1 | 20 |  |  |  |
| files › documentsFolder · Today 15:17 › Walden and Other Stories of the Sea, the Harbour a | K | 1 | 20 |  |  |  |
| files › documentsFolder · Today 15:17 › photo.pngImage · 70 B · Today 15:17 | K | 1 | 10 |  |  |  |
| files › documentsFolder · Today 15:17 › readme.logText (LOG) · 27 B · Today 15:17 | K | 1 | 8 |  |  |  |
| files › documentsFolder · Today 15:25 | F | 1 | 12 |  |  |  |
| files › documentsFolder · Today 15:25 › More | F | 1 | 12 |  |  |  |
| files › documentsFolder · Today 15:25 › My Clippings.txtText (TXT) · 0 B · Today 15:25 | F | 1 | 8 |  |  |  |
| files › documentsFolder · Today 15:25 › New | F | 1 | 6 |  |  |  |
| files › documentsFolder · Today 15:25 › Options | F | 1 | 18 |  |  |  |
| files › documentsFolder · Today 15:38 | N | 6 | 147 |  |  |  |
| files › documentsFolder · Today 15:38 › A Winter Story - Ada Finch.txtText (TXT) · 8.4 KB | N | 6 | 48 |  |  |  |
| files › documentsFolder · Today 15:38 › Book number 11 - Some Author.txtText (TXT) · 8.4 K | N | 6 | 48 |  |  |  |
| files › documentsFolder · Today 15:38 › Book number 12 - Some Author.epubBook (EPUB) · 10 | N | 1 | 0 |  |  |  |
| files › documentsFolder · Today 15:38 › Book number 15 - Some Author.txtText (TXT) · 8.4 K | N | 6 | 48 |  |  |  |
| files › documentsFolder · Today 15:38 › Book number 19 - Some Author.txtText (TXT) · 8.4 K | N | 6 | 48 |  |  |  |
| files › documentsFolder · Today 15:38 › Book number 20 - Some Author.epubBook (EPUB) · 10 | N | 1 | 0 |  |  |  |
| files › documentsFolder · Today 15:38 › New | N | 1 | 6 |  |  |  |
| files › documentsFolder · Today 15:38 › NotesFolder · Today 15:38 | N | 1 | 14 |  |  |  |
| files › documentsFolder · Today 16:01 | J | 1 | 23 |  |  |  |
| files › documentsFolder · Today 16:01 › New | J | 1 | 6 |  |  |  |
| files › documentsFolder · Today 16:01 › NotesFolder · Today 16:01 | J | 1 | 13 |  |  |  |
| files › documentsFolder · Today 16:01 › Options | J | 1 | 12 |  |  |  |
| files › documentsFolder · Today 16:01 › The Left Hand of Darkness - Ursula K. Le Guin.epub | J | 1 | 0 |  |  |  |
| files › documentsFolder · Today 16:01 › Tides of the harbour.pdfBook (PDF) · 8 B · Today 1 | J | 1 | 21 |  |  |  |
| files › documentsFolder · Today 16:01 › photo.pngImage · 70 B · Today 16:00 | J | 1 | 9 |  |  |  |
| files › documentsFolder · Today 23:23 | V | 3 | 36 |  |  |  |
| files › documentsFolder · Today 23:23 › A Winter Story - Ada Finch.txtText (TXT) · 8.4 KB | V | 6 | 24 |  |  |  |
| files › documentsFolder · Today 23:23 › More | V | 1 | 13 |  |  |  |
| files › documentsFolder · Today 23:23 › New | V | 1 | 7 |  |  |  |
| files › documentsFolder · Today 23:23 › NotesFolder · Today 23:23 | V | 1 | 10 |  |  |  |
| files › documentsFolder · Today 23:23 › Options | V | 1 | 13 |  |  |  |
| files › documentsFolder · Today 23:23 › The Left Hand of Darkness - Ursula K. Le Guin.epub | V | 1 | 0 |  |  |  |
| files › documentsFolder · Today 23:23 › Tides of the harbour.pdfBook (PDF) · 8 B · Today 2 | V | 2 | 21 |  |  |  |
| files › documentsFolder · Today 23:23 › Walden - Henry David Thoreau.mobiBook (MOBI) · 8 B | V | 2 | 21 |  |  |  |
| files › documentsFolder · Today 23:23 › photo.pngImage · 70 B · Today 23:23 | V | 1 | 6 |  |  |  |
| files › documentsFolder · Today 23:23 › readme.logText (LOG) · 27 B · Today 23:23 | V | 1 | 4 |  |  |  |

## find

Last swept 2026-12-28 08:57 (UTC).

| Screen | Looks | Pictures | Controls measured | Fault | Mended | On the Kindle |
|---|---|---|---|---|---|---|
| find | ABCDEFIJKLMNUV]^_`a | 32 | 1572 |  |  |  |
| find › Ask Pip, or search everything | E | 1 | 50 |  |  |  |
| find › Finish the lock screenTo-Do · due 25 December | BE | 5 | 82 |  |  |  |
| find › Finish the lock screenTo-Do · due 25 December › + New list | B | 1 | 48 |  |  |  |
| find › Finish the lock screenTo-Do · due 25 December › Doesn’t repeat | B | 2 | 36 |  |  |  |
| find › Finish the lock screenTo-Do · due 25 December › Due: Fri 25 Dec | BE | 2 | 112 |  |  |  |
| find › Finish the lock screenTo-Do · due 25 December › None | B | 3 | 38 |  |  |  |
| find › Finish the lock screenTo-Do · due 25 December › Save | B | 2 | 36 |  |  |  |
| find › Finish the lock screenTo-Do · due 25 December › What needs doing? | B | 5 | 259 |  |  |  |
| find › Not this kind againSettings › Companion brings it | E | 1 | 12 |  |  |  |
| find › Previous page | ` | 2 | 20 |  |  |  |
| find › Previous page › Next page | ` | 1 | 11 |  |  |  |

## focus

Last swept 2026-12-25 04:46 (UTC). 15 more taps were left out (the limit of taps for one app).

| Screen | Looks | Pictures | Controls measured | Fault | Mended | On the Kindle |
|---|---|---|---|---|---|---|
| focus | ACDEIJLMUV` | 23 | 608 |  |  | 25 Dec: 100 %, 140 % serif, 140 % Mono |
| focus › Do not disturb | ACDEIJLMUV` | 11 | 35 |  |  |  |
| focus › Next page | L` | 3 | 81 |  |  |  |
| focus › Next page › Do not disturb | L` | 2 | 5 |  |  |  |
| focus › Next page › Reset | ` | 2 | 44 |  |  |  |
| focus › Next page › Skip | ` | 2 | 39 |  |  |  |
| focus › Next page › Start | L | 1 | 37 |  |  |  |
| focus › Next page › Timer lengths | L` | 4 | 39 |  |  |  |
| focus › Reset | ` | 2 | 44 |  |  |  |
| focus › Reset › Next page | ` | 1 | 22 |  |  |  |
| focus › Reset › Previous page | ` | 3 | 60 |  |  |  |
| focus › Reset › Skip | ` | 2 | 39 |  |  |  |
| focus › Reset › Start | ` | 2 | 44 |  |  |  |
| focus › Reset › Timer lengths | ` | 3 | 28 |  |  |  |
| focus › Skip | ACDEIJLMUV` | 23 | 586 |  |  |  |
| focus › Skip › Do not disturb | CDEIJLM` | 8 | 21 |  |  |  |
| focus › Skip › Next page | L` | 3 | 76 |  |  |  |
| focus › Skip › Reset | CIL` | 8 | 213 |  |  |  |
| focus › Skip › Start | CEIJLM` | 15 | 387 |  |  |  |
| focus › Skip › Timer lengths | CDEIJLM` | 11 | 123 |  |  |  |
| focus › Start | ACDEIJLMUV` | 23 | 608 |  |  |  |
| focus › Start › Do not disturb | DEJLMUV` | 8 | 23 |  |  |  |
| focus › Start › Focus | CEJ | 6 | 181 |  |  |  |
| focus › Start › Pause | CEL | 6 | 189 |  |  |  |
| focus › Start › Timer lengths | CDEILM` | 10 | 119 |  |  |  |
| focus › Timer lengths | ACDEIJLMUV` | 16 | 190 |  |  |  |
| focus › Timer lengths › Less | CDEIJLMUV` | 15 | 174 |  |  |  |
| focus › Timer lengths › More | CDEIJLMUV` | 15 | 174 |  |  |  |
| focus › Timer lengths › Next page | ` | 2 | 21 |  |  |  |
| focus › Timer lengths › Reset session count | CDEIJLMUV` | 11 | 110 |  |  |  |

## gemini

Last swept 2026-12-25 04:34 (UTC). 22 more taps were left out (the limit of taps for one app).

| Screen | Looks | Pictures | Controls measured | Fault | Mended | On the Kindle |
|---|---|---|---|---|---|---|
| gemini | ACDEFGIJKLMNUV]^_`a | 38 | 615 |  |  | 25 Dec: 100 %, 140 % serif, 140 % Mono |
| gemini › A name for the boat 112:28 | a | 1 | 9 |  |  |  |
| gemini › A name for the boat 112:28 › Chat options | a | 1 | 9 |  |  |  |
| gemini › A name for the boat 112:28 › Message Gemini… | a | 3 | 153 |  |  |  |
| gemini › A name for the boat 112:28 › Paste API key | a | 1 | 48 |  |  |  |
| gemini › A name for the boat 112:28 › Send | a | 1 | 7 |  |  |  |
| gemini › A name for the boat 113:40 | N | 1 | 16 |  |  |  |
| gemini › A name for the boat 113:40 › Chat options | N | 1 | 9 |  |  |  |
| gemini › A name for the boat 113:40 › Message Gemini… | N | 2 | 104 |  |  |  |
| gemini › A name for the boat 113:40 › Paste API key | N | 1 | 48 |  |  |  |
| gemini › A name for the boat 113:40 › Send | N | 1 | 14 |  |  |  |
| gemini › A name for the boat 212:28 | a | 1 | 9 |  |  |  |
| gemini › A name for the boat 212:28 › Chat options | a | 1 | 9 |  |  |  |
| gemini › A name for the boat 212:28 › Message Gemini… | a | 3 | 153 |  |  |  |
| gemini › A name for the boat 212:28 › Paste API key | a | 1 | 48 |  |  |  |
| gemini › A name for the boat 212:28 › Send | a | 1 | 7 |  |  |  |
| gemini › A name for the boat 213:40 | N | 1 | 16 |  |  |  |
| gemini › A name for the boat 213:40 › Chat options | N | 1 | 9 |  |  |  |
| gemini › A name for the boat 213:40 › Message Gemini… | N | 2 | 104 |  |  |  |
| gemini › A name for the boat 213:40 › Paste API key | N | 1 | 48 |  |  |  |
| gemini › A name for the boat 312:28 | a | 1 | 9 |  |  |  |
| gemini › A name for the boat 312:28 › Chat options | a | 1 | 9 |  |  |  |
| gemini › A name for the boat 312:28 › Message Gemini… | a | 3 | 153 |  |  |  |
| gemini › A name for the boat 312:28 › Paste API key | a | 1 | 48 |  |  |  |
| gemini › A name for the boat 312:28 › Send | a | 1 | 7 |  |  |  |
| gemini › A name for the boat 313:40 | N | 1 | 16 |  |  |  |
| gemini › A name for the boat that goes on for much longer t | K_ | 2 | 16 |  |  |  |
| gemini › A name for the boat that goes on for much longer t › Chat options | K_ | 2 | 24 |  |  |  |
| gemini › A name for the boat that goes on for much longer t › Message Gemini… | K_ | 5 | 245 |  |  |  |
| gemini › A name for the boat that goes on for much longer t › Message options | K_ | 2 | 18 |  |  |  |
| gemini › A name for the boat that goes on for much longer t › Send | K_ | 2 | 16 |  |  |  |
| gemini › A name for the boat00:14 | D | 1 | 11 |  |  |  |
| gemini › A name for the boat00:14 › Chat options | D | 1 | 13 |  |  |  |
| gemini › A name for the boat00:14 › Message Gemini… | D | 2 | 100 |  |  |  |
| gemini › A name for the boat00:14 › Message options | D | 1 | 10 |  |  |  |
| gemini › A name for the boat00:14 › Send | D | 1 | 11 |  |  |  |
| gemini › A name for the boat02:24 | A | 1 | 11 |  |  |  |
| gemini › A name for the boat02:24 › Chat options | A | 1 | 13 |  |  |  |
| gemini › A name for the boat02:24 › Message Gemini… | A | 2 | 100 |  |  |  |
| gemini › A name for the boat02:24 › Message options | A | 1 | 10 |  |  |  |
| gemini › A name for the boat02:24 › Send | A | 1 | 11 |  |  |  |
| gemini › A name for the boat02:25 | V | 1 | 7 |  |  |  |
| gemini › A name for the boat02:25 › Chat options | V | 1 | 13 |  |  |  |
| gemini › A name for the boat02:25 › Message Gemini… | V | 3 | 148 |  |  |  |
| gemini › A name for the boat02:25 › Message options | V | 1 | 10 |  |  |  |
| gemini › A name for the boat02:25 › Send | V | 1 | 7 |  |  |  |
| gemini › A name for the boat02:32 | U | 1 | 6 |  |  |  |
| gemini › A name for the boat06:23 | G | 1 | 10 |  |  |  |
| gemini › A name for the boat06:23 › Chat options | G | 1 | 12 |  |  |  |
| gemini › A name for the boat06:23 › Message Gemini… | G | 2 | 98 |  |  |  |
| gemini › A name for the boat06:23 › Message options | G | 1 | 9 |  |  |  |
| gemini › A name for the boat06:23 › Send | G | 1 | 10 |  |  |  |
| gemini › A name for the boat10:25 | C | 1 | 10 |  |  |  |
| gemini › A name for the boat10:25 › Chat options | C | 1 | 12 |  |  |  |
| gemini › A name for the boat10:25 › Message Gemini… | C | 2 | 98 |  |  |  |
| gemini › A name for the boat10:25 › Message options | C | 1 | 9 |  |  |  |
| gemini › A name for the boat10:25 › Send | C | 1 | 10 |  |  |  |
| gemini › A name for the boat10:44 | I | 1 | 10 |  |  |  |
| gemini › A name for the boat10:44 › Chat options | I | 1 | 12 |  |  |  |
| gemini › A name for the boat10:44 › Message Gemini… | I | 2 | 98 |  |  |  |
| gemini › A name for the boat10:44 › Message options | I | 1 | 9 |  |  |  |
| gemini › A name for the boat10:44 › Send | I | 1 | 10 |  |  |  |
| gemini › A name for the boat12:55 | ` | 2 | 18 |  |  |  |
| gemini › A name for the boat12:55 › Chat options | ` | 1 | 8 |  |  |  |
| gemini › A name for the boat12:55 › Message Gemini… | ` | 5 | 255 |  |  |  |
| gemini › A name for the boat12:55 › Message options | ` | 1 | 5 |  |  |  |
| gemini › A name for the boat12:55 › Next page | ` | 1 | 10 |  |  |  |
| gemini › A name for the boat12:55 › Send | ` | 2 | 18 |  |  |  |
| gemini › A name for the boat13:11 | ] | 1 | 6 |  |  |  |
| gemini › A name for the boat13:11 › Chat options | ] | 1 | 12 |  |  |  |
| gemini › A name for the boat13:11 › Message Gemini… | ] | 3 | 147 |  |  |  |
| gemini › A name for the boat13:11 › Message options | ] | 1 | 9 |  |  |  |
| gemini › A name for the boat13:11 › Send | ] | 1 | 6 |  |  |  |
| gemini › A name for the boat13:53 | L | 1 | 10 |  |  |  |
| gemini › A name for the boat13:53 › Chat options | L | 1 | 12 |  |  |  |
| gemini › A name for the boat13:53 › Message Gemini… | L | 2 | 104 |  |  |  |
| gemini › A name for the boat13:53 › Message options | L | 1 | 9 |  |  |  |
| gemini › A name for the boat13:53 › Send | L | 1 | 10 |  |  |  |
| gemini › A name for the boat14:04 | J | 1 | 9 |  |  |  |
| gemini › A name for the boat18:12 | M | 1 | 6 |  |  |  |
| gemini › A name for the boat18:12 › Chat options | M | 1 | 12 |  |  |  |
| gemini › A name for the boat18:12 › Message Gemini… | M | 3 | 147 |  |  |  |
| gemini › A name for the boat18:12 › Message options | M | 1 | 9 |  |  |  |
| gemini › A name for the boat18:12 › Send | M | 1 | 6 |  |  |  |
| gemini › A name for the boat21:33 | E | 1 | 11 |  |  |  |
| gemini › A name for the boat21:33 › Chat options | E | 1 | 13 |  |  |  |
| gemini › A name for the boat21:33 › Message Gemini… | E | 2 | 100 |  |  |  |
| gemini › A name for the boat21:33 › Message options | E | 1 | 10 |  |  |  |
| gemini › A name for the boat21:33 › Send | E | 1 | 11 |  |  |  |
| gemini › Make a backgroundA picture for your lock screen | ACDEFGIJKLMUV]^_` | 26 | 314 |  |  |  |
| gemini › Make a backgroundA picture for your lock screen › Make it | ACDEFGIMV]^_` | 16 | 198 |  |  |  |
| gemini › Make a backgroundA picture for your lock screen › Next page | ` | 2 | 26 |  |  |  |
| gemini › Make a backgroundA picture for your lock screen › What the picture shows | ACDEFGIKLMV]^_` | 44 | 2272 |  |  |  |
| gemini › More | ACDEGIJKLMNUV]_`a | 17 | 103 |  |  |  |
| gemini › More › Delete | ACDEGIKLMNV]_`a | 15 | 45 |  |  |  |
| gemini › More › Rename | ACDEGIKLMNV]_`a | 15 | 719 |  |  |  |
| gemini › New chat | ACDEFGIJKLMNUV]^_`a | 21 | 271 |  |  |  |
| gemini › New chat › Chat options | ACDEFIJKLMNV]^_`a | 17 | 153 |  |  |  |
| gemini › New chat › Message Gemini… | ACDEFGIJKLMNV]^_`a | 46 | 2380 |  |  |  |
| gemini › New chat › Next page | ` | 2 | 24 |  |  |  |
| gemini › New chat › Paste API key | ACDEFGIJKLMNV]^_`a | 18 | 863 |  |  |  |
| gemini › New chat › Send | ACDEFGIJKLMNV]^_`a | 20 | 227 |  |  |  |
| gemini › Next page | ` | 1 | 14 |  |  |  |
| gemini › Paste API key | ACDEFGIJKLMNUV]^_`a | 19 | 911 |  |  |  |
| gemini › Paste API key › Cancel | G | 1 | 3 |  |  |  |
| gemini › Settings | ACDEFGIJKLMNUV]^_`a | 46 | 552 | measured off, but right: its l's are drawn taller than its capitals: the letters' middle is right |  |  |
| gemini › Settings › Delete all chats | ACDEFGIJKLMNV]^_`a | 19 | 78 | measured off, but right: its l's are drawn taller than its capitals: the letters' middle is right |  |  |
| gemini › Settings › Next page | L` | 3 | 41 | measured off, but right: its l's are drawn taller than its capitals: the letters' middle is right |  |  |
| gemini › Settings › No key yetNeeded to chatAdd | ACDEFGIJKLMNUV]^_`a | 19 | 911 |  |  |  |
| gemini › Settings › PersonaDefault | ACDEFGIJKLMNUV]^_`a | 27 | 424 |  |  |  |
| gemini › Settings › gemini-3.8-flashTap to choose another | ACDEFGIJKLMNUV]^_`a | 27 | 365 |  |  |  |

## habits

Last swept 2026-12-25 04:13 (UTC). 5 more taps were left out (the limit of taps for one app).

| Screen | Looks | Pictures | Controls measured | Fault | Mended | On the Kindle |
|---|---|---|---|---|---|---|
| habits | ACDEFIJKLMNUV^_`a | 33 | 364 |  |  | 25 Dec: 100 %, 140 % serif, 140 % Mono |
| habits › New habit | ACDEFIJKLMNUV^_`a | 66 | 3332 |  |  |  |
| habits › New habit › Add habit | ACDEFIKLMNUV^_`a | 39 | 485 |  |  |  |
| habits › New habit › Book | E | 2 | 59 |  |  |  |
| habits › New habit › Habit | ACDFIJKLMNUV^_`a | 39 | 475 |  |  |  |
| habits › New habit › Less | ACDEFIKLMNUV^_`a | 24 | 292 |  |  |  |
| habits › New habit › More | ` | 2 | 20 |  |  |  |
| habits › New habit › No, I tick it | ACDEFIKLMNUV^_`a | 16 | 237 |  |  |  |
| habits › Next page | ` | 1 | 11 |  |  |  |

## highlights

Last swept 2026-12-25 04:20 (UTC).

| Screen | Looks | Pictures | Controls measured | Fault | Mended | On the Kindle |
|---|---|---|---|---|---|---|
| highlights | ACDEFGIJKLMNUV^_`a | 42 | 470 |  |  | 25 Dec: 100 %, 140 % serif, 140 % Mono |
| highlights › FrankensteinMary Shelley · 1 highlight | ACDEGIJKLMNUV_`a | 16 | 103 |  |  |  |
| highlights › Jane EyreCharlotte Brontë · 1 highlight | ADUV | 4 | 24 |  |  |  |
| highlights › MeditationsMarcus Aurelius · 2 highlights | CEGIJKLMN_`a | 13 | 89 |  |  |  |
| highlights › MeditationsMarcus Aurelius · 2 highlights › Next page | ` | 1 | 8 |  |  |  |
| highlights › Next page | L` | 4 | 48 |  |  |  |
| highlights › Next page › FrankensteinMary Shelley · 1 highlight | L` | 2 | 12 |  |  |  |
| highlights › Next page › Previous page | L | 2 | 32 |  |  |  |
| highlights › Pride and PrejudiceJane Austen · 1 highlight | ACDEGIJKLMNUV_`a | 16 | 103 |  |  |  |
| highlights › Review5 highlights5 new · about 2 minutes | ACDEGIJKLMNUV_`a | 16 | 167 |  |  |  |
| highlights › Review5 highlights5 new · about 2 minutes › AgainTomorrow | ACDEGIJKLMNUV_`a | 22 | 221 |  |  |  |
| highlights › Review5 highlights5 new · about 2 minutes › More | ACDEGIJKLMNUV_`a | 16 | 149 |  |  |  |
| highlights › WaldenHenry David Thoreau · 2 highlights | ACDEGIJKLMNUV_`a | 22 | 133 |  |  |  |
| highlights › WaldenHenry David Thoreau · 2 highlights › Next page | ` | 1 | 8 |  |  |  |
| highlights › “I am no bird; and no net ensnares me: I am a free | CEGIJKLMN_`a | 12 | 79 |  |  |  |
| highlights › “Very little is needed to make a happy life; it is | ADUV | 4 | 24 |  |  |  |

## home

Last swept 2026-12-29 16:44 (UTC). 440 more taps were left out (the limit of taps for one app). The greeting pushed the date; widgets' small lines cut at the largest text; the last row of apps under the page buttons.

| Screen | Looks | Pictures | Controls measured | Fault | Mended | On the Kindle |
|---|---|---|---|---|---|---|
| home | ABCDEFIJKLMNSUV]^_`ab | 96 | 936 | The greeting pushed the date; widgets' small lines cut at the largest text; the last row of apps under the page buttons. | All three, each with a test. | 25 Dec: 100 %, 140 % serif, 140 % Mono |
| home › All | ABCDEFIJKLMNUV]^_`ab | 30 | 538 |  |  |  |
| home › All › AI | ABCDEILM]^_` | 12 | 93 |  |  |  |
| home › All › All | ABCDEILM]_` | 48 | 531 |  |  |  |
| home › All › Edit categories | ABCDEILM]^_` | 31 | 493 |  |  |  |
| home › All › Essentials | ABCDEILM]^_` | 23 | 194 |  |  |  |
| home › All › Next page | ` | 1 | 14 |  |  |  |
| home › All › Previous page | ` | 2 | 27 |  |  |  |
| home › All › Productivity | ABCDEILM]^_` | 29 | 237 |  |  |  |
| home › All › Reading | ABCDEILM]^_` | 23 | 167 |  |  |  |
| home › All › System | ABCDEILM]^_` | 19 | 178 |  |  |  |
| home › All › Tools | ACDEILM]^_` | 11 | 91 |  |  |  |
| home › Athens10° Partly cloudy13° / 6° | BEIL | 12 | 583 |  |  |  |
| home › Athens10° Partly cloudy13° / 6° › Feels like, 8°, by the hour | EL | 2 | 128 |  |  |  |
| home › Athens10° Partly cloudy13° / 6° › Feels, 8°, by the hour | B | 2 | 54 |  |  |  |
| home › Athens10° Partly cloudy13° / 6° › Fri 1, by the hour | BEL | 8 | 450 |  |  |  |
| home › Athens10° Partly cloudy13° / 6° › Humidity, 65%, by the hour | BEL | 4 | 122 |  |  |  |
| home › Athens10° Partly cloudy13° / 6° › More | BEL | 3 | 26 |  |  |  |
| home › Athens10° Partly cloudy13° / 6° › Next page | L | 2 | 141 |  |  |  |
| home › Athens10° Partly cloudy13° / 6° › No umbrella today, says Pip. | L | 1 | 18 |  |  |  |
| home › Athens10° Partly cloudy13° / 6° › Places | BEL | 3 | 41 |  |  |  |
| home › Athens10° Partly cloudy13° / 6° › Refresh | EL | 6 | 356 |  |  |  |
| home › Athens10° Partly cloudy13° / 6° › Sat 2, by the hour | BEL | 8 | 450 |  |  |  |
| home › Athens10° Partly cloudy13° / 6° › Sun 3, by the hour | BEL | 8 | 450 |  |  |  |
| home › Athens10° Partly cloudy13° / 6° › Thu 31, by the hour | BEL | 8 | 450 |  |  |  |
| home › Athens10° Partly cloudy13° / 6° › Tomorrow, by the hour | BEL | 8 | 450 |  |  |  |
| home › Athens10° Partly cloudy13° / 6° › Wed 30, by the hour | BEL | 8 | 450 |  |  |  |
| home › Athens10° Partly cloudy13° / 6° › Wind, 2 km/h, by the hour | BEL | 4 | 182 |  |  |  |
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
| home › Athens11° Clear14° / 4° | CM | 7 | 276 |  |  |  |
| home › Athens11° Clear14° / 4° › Feels like, 9°, by the hour | C | 1 | 64 |  |  |  |
| home › Athens11° Clear14° / 4° › Feels, 10°, by the hour | M | 3 | 90 |  |  |  |
| home › Athens11° Clear14° / 4° › Fri 1, by the hour | CM | 6 | 308 |  |  |  |
| home › Athens11° Clear14° / 4° › Humidity, 60%, by the hour | M | 2 | 42 |  |  |  |
| home › Athens11° Clear14° / 4° › Humidity, 62%, by the hour | C | 1 | 40 |  |  |  |
| home › Athens11° Clear14° / 4° › Mon 4, by the hour | CM | 6 | 308 |  |  |  |
| home › Athens11° Clear14° / 4° › More | CM | 2 | 19 |  |  |  |
| home › Athens11° Clear14° / 4° › Places | CM | 2 | 26 |  |  |  |
| home › Athens11° Clear14° / 4° › Sat 2, by the hour | CM | 6 | 308 |  |  |  |
| home › Athens11° Clear14° / 4° › Sun 3, by the hour | CM | 6 | 308 |  |  |  |
| home › Athens11° Clear14° / 4° › Thu 31, by the hour | CM | 6 | 308 |  |  |  |
| home › Athens11° Clear14° / 4° › Tomorrow, by the hour | CM | 6 | 308 |  |  |  |
| home › Athens11° Clear14° / 4° › Wind, 3 km/h, by the hour | CM | 4 | 154 |  |  |  |
| home › Athens11° Rain13° / 11° · 100% rain | _ | 4 | 67 |  |  |  |
| home › Athens11° Rain13° / 11° · 100% rain › More | _ | 1 | 9 |  |  |  |
| home › Athens11° Rain13° / 11° · 100% rain › Places | _ | 1 | 10 |  |  |  |
| home › Athens12° Clear14° / 4° | A | 3 | 166 |  |  |  |
| home › Athens12° Clear14° / 4° › Feels like, 10°, by the hour | A | 1 | 64 |  |  |  |
| home › Athens12° Clear14° / 4° › Fri 1, by the hour | A | 2 | 182 |  |  |  |
| home › Athens12° Clear14° / 4° › Humidity, 57%, by the hour | A | 1 | 40 |  |  |  |
| home › Athens12° Clear14° / 4° › Mon 4, by the hour | A | 2 | 182 |  |  |  |
| home › Athens12° Clear14° / 4° › More | A | 1 | 10 |  |  |  |
| home › Athens12° Clear14° / 4° › Places | A | 1 | 15 |  |  |  |
| home › Athens12° Clear14° / 4° › Sat 2, by the hour | A | 2 | 182 |  |  |  |
| home › Athens12° Clear14° / 4° › Sun 3, by the hour | A | 2 | 182 |  |  |  |
| home › Athens12° Clear14° / 4° › Thu 31, by the hour | A | 2 | 182 |  |  |  |
| home › Athens12° Clear14° / 4° › Tomorrow, by the hour | A | 2 | 182 |  |  |  |
| home › Athens12° Clear14° / 4° › Wind, 3 km/h, by the hour | A | 1 | 64 |  |  |  |
| home › Athens13° Rain13° / 11° · 100% rain | JN | 4 | 160 |  |  |  |
| home › Athens13° Rain13° / 11° · 98% rain | FK^` | 12 | 302 |  |  |  |
| home › Athens13° Rain13° / 11° · 98% rain › More | ^` | 2 | 14 |  |  |  |
| home › Athens13° Rain13° / 11° · 98% rain › Next page | ` | 3 | 58 |  |  |  |
| home › Athens13° Rain13° / 11° · 98% rain › Places | ^` | 3 | 31 |  |  |  |
| home › Athens9° Overcast13° / 8° | U | 4 | 117 |  |  |  |
| home › Athens9° Overcast13° / 8° · 85% rain | Vab | 12 | 351 |  |  |  |
| home › AthensNo forecastIt comes with Wi‑Fi | ] | 2 | 26 |  |  |  |
| home › AthensNo forecastIt comes with Wi‑Fi › More | ] | 1 | 9 |  |  |  |
| home › AthensNo forecastIt comes with Wi‑Fi › Places | ] | 1 | 10 |  |  |  |
| home › Browser | ABCDEFIKLMNUV_`ab | 27 | 343 |  |  |  |
| home › Calculator | ABCDEFIJKLMNUV]^_`ab | 20 | 680 |  |  |  |
| home › Calculator › Basic | C | 1 | 37 |  |  |  |
| home › Calculator › Currency | ABCDEILM | 8 | 208 |  |  |  |
| home › Calculator › Cursor right | L | 1 | 37 |  |  |  |
| home › Calculator › Everyday sums | ABCDEIL | 15 | 323 |  |  |  |
| home › Calculator › Graph | ABCDEILM | 10 | 176 | measured off, but right: the widest line ends in a thin letter; the text block itself is centred |  |  |
| home › Calculator › History | ACDEIL | 6 | 23 |  |  |  |
| home › Calculator › More | ABCDEILM | 8 | 76 |  |  |  |
| home › Calculator › Scientific | ABCDEILM | 8 | 453 |  |  |  |
| home › Calculator › Solve | ABCDEILM | 8 | 424 |  |  |  |
| home › Calculator › Units | ACDEILM | 7 | 190 |  |  |  |
| home › Calendar | EJ | 4 | 74 |  |  |  |
| home › Calendar › Agenda | E | 2 | 38 |  |  |  |
| home › Calendar › Dinner with Maria20:00 – 22:00 · The old harbour | E | 1 | 12 |  |  |  |
| home › Calendar › Go to a date | E | 1 | 55 |  |  |  |
| home › Calendar › New event | E | 3 | 156 |  |  |  |
| home › Calendar › Next month | E | 2 | 48 |  |  |  |
| home › Calendar › Previous month | E | 2 | 46 |  |  |  |
| home › Calendar › Subscribed calendars | E | 1 | 15 |  |  |  |
| home › Calendar › Team standup09:30 – 10:00 · Every week | E | 1 | 12 |  |  |  |
| home › CalendarFree dayNo upcoming events | F^ | 4 | 72 |  |  |  |
| home › CalendarFree dayNo upcoming events › Agenda | ^ | 2 | 24 |  |  |  |
| home › CalendarFree dayNo upcoming events › Go to a date | ^ | 1 | 54 |  |  |  |
| home › CalendarFree dayNo upcoming events › More | ^ | 1 | 6 |  |  |  |
| home › CalendarFree dayNo upcoming events › New event | ^ | 5 | 245 |  |  |  |
| home › CalendarFree dayNo upcoming events › Subscribed calendars | ^ | 2 | 19 |  |  |  |
| home › Claude | ABCEFIJKLMNUV]^_ab | 46 | 490 |  |  |  |
| home › Claude › 123456 | ABCILM | 14 | 689 |  |  |  |
| home › Claude › 1On your computer, download kosbridge from the Kin | CI | 4 | 66 |  |  |  |
| home › Claude › A computer127.0.0.1:8018, no code yet | L | 3 | 60 |  |  |  |
| home › Claude › Connect | ABCILM | 8 | 129 |  |  |  |
| home › Claude › Next page | L | 1 | 21 |  |  |  |
| home › Claude › Type the address | ABCEILM | 14 | 188 |  |  |  |
| home › Clock | ABCDEFIJKLMNUV]^_`ab | 30 | 393 |  |  |  |
| home › Clock › Alarm | ABCDEILM | 9 | 150 |  |  |  |
| home › Clock › Clock | CI | 2 | 36 |  |  |  |
| home › Clock › Show secondsUpdates the screen every second | B | 2 | 22 |  |  |  |
| home › Clock › Stopwatch | ABCDEILM | 8 | 132 |  |  |  |
| home › Clock › Timer | ABCDEILM | 10 | 241 |  |  |  |
| home › Clock › World | ABCDEILM | 8 | 120 |  |  |  |
| home › Companion | ABCDEILM | 8 | 104 |  |  |  |
| home › Companion › About | AC | 2 | 27 |  |  |  |
| home › Companion › Feed | ABCDEM | 8 | 152 |  |  |  |
| home › Companion › Heal | EM | 2 | 8 |  |  |  |
| home › Companion › How it is | ABCDEM | 8 | 85 | OPEN: OFF box "Close to you " 267x237: content 246x33, gaps L10 R11 T100 B104 <- top 100 vs bottom 104 |  |  |
| home › Companion › Its book | A | 1 | 6 |  |  |  |
| home › Companion › Its places | AC | 2 | 13 |  |  |  |
| home › Companion › Its things | ACM | 18 | 221 |  |  |  |
| home › Companion › More | M | 1 | 10 |  |  |  |
| home › Companion › Play | ABCDEM | 8 | 46 |  |  |  |
| home › Companion › Sleep | DE | 2 | 36 |  |  |  |
| home › Companion › Stroke Pip | ACM | 3 | 48 |  |  |  |
| home › Companion › The lamp | ACM | 3 | 48 |  |  |  |
| home › Companion › Tickle Pip | ACM | 3 | 48 |  |  |  |
| home › Companion › Wash | ACDEM | 6 | 41 |  |  |  |
| home › Companion › What lies on the floor | ACM | 3 | 48 |  |  |  |
| home › Companion › hold Stroke Pip | ACM | 3 | 48 |  |  |  |
| home › Cooking | ABCDEFIKLMNUV]^_`ab | 35 | 411 |  |  |  |
| home › Cooking › Add a recipe | B | 1 | 7 |  |  |  |
| home › Cooking › Lemon PancakesServes 2 · 20 min · 3 steps | B | 3 | 41 |  |  |  |
| home › Cooking › Tomato & Basil SoupServes 4 · 35 min · 3 steps · e | B | 3 | 40 |  |  |  |
| home › Dictionary | ABCDEFIKLMNUV]^_`ab | 48 | 532 |  |  |  |
| home › Files | ABCDEFIJKLMNUV]^_ab | 19 | 191 |  |  |  |
| home › Files › More | ABCDEILM | 8 | 79 |  |  |  |
| home › Files › New | ABCDEILM | 8 | 55 |  |  |  |
| home › Files › Options | ABCDEILM | 8 | 55 |  |  |  |
| home › Files › documentsFolder · Today 15:11 | A | 1 | 24 |  |  |  |
| home › Files › documentsFolder · Today 15:31 | M | 3 | 36 |  |  |  |
| home › Files › documentsFolder · Today 16:02 | C | 1 | 24 |  |  |  |
| home › Files › documentsFolder · Today 17:37 | DI | 2 | 48 |  |  |  |
| home › Files › documentsFolder · Today 17:49 | L | 1 | 24 |  |  |  |
| home › Files › documentsFolder · Today 17:54 | E | 1 | 24 |  |  |  |
| home › Flashcards | ABCDEFIKLMNUV_`ab | 46 | 643 |  |  |  |
| home › Focus | ABCDEFIKLMNUV_`ab | 34 | 829 |  |  |  |
| home › Gemini | ABCDEFIJKLMNUV]^_`ab | 44 | 683 |  |  |  |
| home › Gemini › A name for the boat13:11 | A | 1 | 11 |  |  |  |
| home › Gemini › A name for the boat13:31 | M | 1 | 7 |  |  |  |
| home › Gemini › A name for the boat14:02 | C | 1 | 11 |  |  |  |
| home › Gemini › A name for the boat15:37 | DI | 2 | 22 |  |  |  |
| home › Gemini › A name for the boat15:49 | L | 1 | 11 |  |  |  |
| home › Gemini › A name for the boat15:54 | E | 1 | 11 |  |  |  |
| home › Gemini › Make a backgroundA picture for your lock screen | ACDEILM | 10 | 170 |  |  |  |
| home › Gemini › More | ACDEILM | 7 | 48 |  |  |  |
| home › Gemini › New chat | ACDEILLM | 8 | 121 |  |  |  |
| home › Gemini › Paste API key | ACDEILM | 7 | 336 |  |  |  |
| home › Gemini › Settings | ACDEILM | 15 | 232 |  |  |  |
| home › Habits | ABCDEFIJKLMNUV]^_`ab | 43 | 494 |  |  |  |
| home › Habits › New habit | DE | 6 | 344 |  |  |  |
| home › Highlights | ACDELUV_`ab | 29 | 338 |  |  |  |
| home › Journal | ABCDEFIJKLMNUV]^_`ab | 48 | 449 |  |  |  |
| home › Journal › Awful | D | 2 | 23 |  |  |  |
| home › Journal › Good | D | 2 | 23 |  |  |  |
| home › Journal › History | D | 1 | 8 |  |  |  |
| home › Journal › Write as much or as little as you like… | D | 2 | 96 |  |  |  |
| home › Library | ABCDEFIJKLMNUV]^_`ab | 53 | 912 | measured off, but right: a fact of its own, whole on its line; the dot stays with the one before it (ui.line) |  |  |
| home › Library › A Winter StoryAda Finch · TXT | ABCDEIM | 42 | 330 |  |  |  |
| home › Library › All 4 | CDEI | 7 | 186 |  |  |  |
| home › Library › Continue readingThe Left Hand of Darkness55% · abo | ABCDILM | 7 | 0 |  |  |  |
| home › Library › EPUB 1 | ABCDELM | 8 | 159 |  |  |  |
| home › Library › MOBI 1 | ACDEILM | 7 | 150 |  |  |  |
| home › Library › Next page | L | 1 | 31 |  |  |  |
| home › Library › Options | ABCDEILM | 8 | 99 |  |  |  |
| home › Library › PDF 1 | ABCDEILM | 9 | 181 |  |  |  |
| home › Library › Reading6-day streak · 3 in progress | ABCDEIM | 16 | 456 |  |  |  |
| home › Library › Receive from your phone | ABCDEILM | 10 | 101 |  |  |  |
| home › Library › Refresh | ABCDEILM | 17 | 387 |  |  |  |
| home › Library › Search titles, authors | ABCDEILM | 22 | 1281 |  |  |  |
| home › Library › Sort | ABCDEILM | 8 | 78 |  |  |  |
| home › Library › TXT 1 | ABCDEILM | 8 | 167 |  |  |  |
| home › Library › The Keeper of the LightAda Finch · EPUB · 55% | ABCDEM | 6 | 0 |  |  |  |
| home › Library › Tides of the harbourPDF | ABCDEILM | 8 | 32 |  |  |  |
| home › Library › WaldenHenry David Thoreau · MOBI | ABCDEIM | 7 | 28 |  |  |  |
| home › Library › Where I look | ACM | 4 | 39 |  |  |  |
| home › Local AI | ABCDEILM | 16 | 271 |  |  |  |
| home › Local AI › Connect | BDEILM | 14 | 190 |  |  |  |
| home › Local AI › New chat | BDEILM | 6 | 82 |  |  |  |
| home › Local AI › Settings | BDEILM | 11 | 166 |  |  |  |
| home › News | ABCDEFIKLMNUV_`ab | 48 | 469 |  |  |  |
| home › Next page | L` | 8 | 110 |  |  |  |
| home › Notes | ABCDEFIJKLMNUV]^_`ab | 44 | 569 |  |  |  |
| home › Notes › A note without a title, about the Left Hand of Dar | ABCEILM | 7 | 69 |  |  |  |
| home › Notes › Ideas for the garden#home #ideas · Tomatoes along | ABCDEILM | 8 | 102 |  |  |  |
| home › Notes › New note | ABCDEILM | 8 | 454 |  |  |  |
| home › Notes › Packing list#travel · Passport, charger, the Kindl | ABCDEILM | 8 | 104 |  |  |  |
| home › Notes › Recently deleted | ABCDEILM | 8 | 80 |  |  |  |
| home › Notes › Search notes | ABCDEILM | 19 | 1000 |  |  |  |
| home › Notes › Trip to Lisbon#travel · Flights on the 12th, back | ABCDEILM | 10 | 160 |  |  |  |
| home › Receive | ACDEILUV_`ab | 20 | 187 |  |  |  |
| home › Self-test | ACDEL | 27 | 426 |  |  |  |
| home › Settings | ACDEIL | 25 | 627 |  |  |  |
| home › Sketch | ABCDEFIJKLMNUV]^_`ab | 41 | 420 |  |  |  |
| home › Sketch › New sketch | ABCDEILM | 8 | 160 |  |  |  |
| home › Sketch › Options | ABCDEILM | 8 | 79 |  |  |  |
| home › Sketch › Plan of the garden25 Dec · 1 stroke | BDEIL | 5 | 101 |  |  |  |
| home › Sketch › Plan of the garden26 Dec · 1 stroke | ACM | 3 | 59 |  |  |  |
| home › Sketch › The harbour27 Dec · 3 strokes | BDEIL | 5 | 101 |  |  |  |
| home › Sketch › The harbour28 Dec · 3 strokes | ACM | 3 | 59 |  |  |  |
| home › Store | ACDEIL` | 20 | 400 |  |  |  |
| home › Tasks5 open2 due · Finish the lock screen | ABCDEIJLMUV]` | 19 | 355 | measured off, but right: a fact of its own, whole on its line; the dot stays with the one before it (ui.line) |  |  |
| home › Tasks5 open2 due · Finish the lock screen that goe | K_ | 3 | 47 |  |  |  |
| home › Tasks5 open2 due · Finish the lock screen that goe › !! Finish the lock screen that goes on for much lo | _ | 3 | 29 |  |  |  |
| home › Tasks5 open2 due · Finish the lock screen that goe › Add a task… | _ | 3 | 157 |  |  |  |
| home › Tasks5 open2 due · Finish the lock screen that goe › Clean the bicycle that goes on for much longer tha | _ | 3 | 29 |  |  |  |
| home › Tasks5 open2 due · Finish the lock screen that goe › Clear completed | _ | 1 | 3 |  |  |  |
| home › Tasks5 open2 due · Finish the lock screen that goe › Filter | _ | 2 | 28 |  |  |  |
| home › Tasks5 open2 due · Finish the lock screen that goe › New task | _ | 3 | 26 |  |  |  |
| home › Tasks5 open2 due · Finish the lock screen that goe › Read 30 pages that goes on for much longer than an | _ | 3 | 26 |  |  |  |
| home › Tasks5 open2 due · Finish the lock screen that goe › Recently deleted | _ | 1 | 7 |  |  |  |
| home › Tasks5 open2 due · Finish the lock screen › !! Finish the lock screenOverdue since 25 Dec · Wo | BDEIL | 11 | 218 |  |  |  |
| home › Tasks5 open2 due · Finish the lock screen › !! Finish the lock screenOverdue since 26 Dec · Wo | ACM | 7 | 119 |  |  |  |
| home › Tasks5 open2 due · Finish the lock screen › Add | D | 1 | 25 |  |  |  |
| home › Tasks5 open2 due · Finish the lock screen › Add a task… | ABCDEILM | 18 | 1072 |  |  |  |
| home › Tasks5 open2 due · Finish the lock screen › Buy coffee beansErrands | EI | 4 | 88 |  |  |  |
| home › Tasks5 open2 due · Finish the lock screen › Clean the bicyclePersonal | ABCDLM | 14 | 249 |  |  |  |
| home › Tasks5 open2 due · Finish the lock screen › Clear completed | ABCDEILM | 8 | 24 |  |  |  |
| home › Tasks5 open2 due · Finish the lock screen › Filter | ABCDEILM | 10 | 197 |  |  |  |
| home › Tasks5 open2 due · Finish the lock screen › New task | ABCDEILM | 18 | 319 |  |  |  |
| home › Tasks5 open2 due · Finish the lock screen › Read 30 pagesToday · Every day · Personal | ABCDEILM | 18 | 316 |  |  |  |
| home › Tasks5 open2 due · Finish the lock screen › Recently deleted | ABCDEILM | 8 | 80 |  |  |  |
| home › Tasks50 open20 due · Finish the lock screen 1 | Nab | 18 | 359 |  |  |  |
| home › TasksAll doneNothing to do | F^ | 3 | 33 |  |  |  |
| home › TasksAll doneNothing to do › Add a task… | ^ | 2 | 102 |  |  |  |
| home › TasksAll doneNothing to do › Filter | ^ | 2 | 28 |  |  |  |
| home › TasksAll doneNothing to do › New task | ^ | 3 | 25 |  |  |  |
| home › To-Do | I | 1 | 25 |  |  |  |
| home › Today | ACDEIL` | 26 | 512 |  |  |  |
| home › TodayDinner with Maria 1020:00 | N | 5 | 99 |  |  |  |
| home › TodayDinner with Maria that goes on for much longe | K_ | 5 | 69 |  |  |  |
| home › TodayDinner with Maria that goes on for much longe › Subscribed calendars | _ | 2 | 19 |  |  |  |
| home › TodayDinner with Maria20:00 | ABCDEIJLM]` | 24 | 404 |  |  |  |
| home › TodayDinner with Maria20:00 › Agenda | ABCDILM] | 21 | 306 |  |  |  |
| home › TodayDinner with Maria20:00 › Dinner with Maria20:00 – 22:00 · The old harbour | ABCDILM] | 8 | 84 |  |  |  |
| home › TodayDinner with Maria20:00 › Go to a date | ABCDILM] | 8 | 435 |  |  |  |
| home › TodayDinner with Maria20:00 › Month | CL | 4 | 86 |  |  |  |
| home › TodayDinner with Maria20:00 › More | M] | 2 | 13 |  |  |  |
| home › TodayDinner with Maria20:00 › New event | ABCDILM]` | 36 | 1841 |  |  |  |
| home › TodayDinner with Maria20:00 › Next month | ABCIL | 10 | 230 |  |  |  |
| home › TodayDinner with Maria20:00 › Next page | L | 1 | 21 |  |  |  |
| home › TodayDinner with Maria20:00 › Previous month | ABCDIL | 12 | 260 |  |  |  |
| home › TodayDinner with Maria20:00 › Subscribed calendars | ABCDILM]` | 13 | 156 |  |  |  |
| home › TodayDinner with Maria20:00 › Team standup09:30 – 10:00 · Every week | ABCDILM] | 8 | 84 |  |  |  |
| home › TodayTeam standup 109:30 | ab | 12 | 176 | measured off, but right: a heading at the left margin that can be tapped, not a box: its room is the same above and below |  |  |
| home › TodayTeam standup09:30 | UV | 6 | 80 | measured off, but right: a heading at the left margin that can be tapped, not a box: its room is the same above and below |  |  |
| home › Wall | ABCDEFIKLMNUV_`ab | 41 | 105 |  |  |  |
| home › Wallet | ABCDEFIKLMNUV]^_`ab | 43 | 521 |  |  |  |
| home › Wallet › ConcertQR code · Ended Wed 23 Dec | B | 2 | 18 |  |  |  |
| home › Wallet › Library cardBarcode · City library | B | 1 | 9 |  |  |  |
| home › Wallet › New pass | B | 4 | 196 |  |  |  |
| home › Wallet › Train to PortoQR code · Until Sat 2 Jan 2027 · Coa | B | 2 | 20 |  |  |  |
| home › Weather | I^` | 13 | 297 |  |  |  |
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
| home › Wikipedia | ABCDEFIKLMNUV]^_`ab | 58 | 719 |  |  |  |
| home › hold Athens10° Partly cloudy13° / 6° | BEIL | 4 | 36 |  |  |  |
| home › hold Athens10° Partly cloudy13° / 6° › Change to another widget | BEL | 11 | 127 | measured off, but right: the icon and the block of words beside it have the same middle (532.5 and 532.5; 1347.5 and 1347.5); measured off, but right: the icon and the block of words beside it have the same middle, as in Storage's row of the same sheet; the box measured is taller below (picture read |  |  |
| home › hold Athens10° Partly cloudy13° / 6° › Move right | BEL | 10 | 95 |  |  |  |
| home › hold Athens10° Partly cloudy13° / 6° › Remove from Home | BEL | 12 | 158 |  |  |  |
| home › hold Athens10°Partly cloudy 13° / 6° | D | 1 | 10 |  |  |  |
| home › hold Athens10°Partly cloudy 13° / 6° › Change to another widget | D | 3 | 38 |  |  |  |
| home › hold Athens10°Partly cloudy 13° / 6° › Move right | D | 3 | 58 |  |  |  |
| home › hold Athens10°Partly cloudy 13° / 6° › Remove from Home | D | 3 | 61 |  |  |  |
| home › hold Athens11° Clear14° / 4° | CM | 2 | 19 |  |  |  |
| home › hold Athens11° Clear14° / 4° › Change to another widget | CM | 8 | 72 | measured off, but right: the icon and the block of words beside it have the same middle (532.5 and 532.5; 1347.5 and 1347.5); measured off, but right: the icon and the block of words beside it have the same middle, as in Storage's row of the same sheet; the box measured is taller below (picture read |  |  |
| home › hold Athens11° Clear14° / 4° › Move right | CM | 9 | 85 |  |  |  |
| home › hold Athens11° Clear14° / 4° › Remove from Home | CM | 9 | 88 |  |  |  |
| home › hold Athens11° Rain13° / 11° · 100% rain | _ | 1 | 9 |  |  |  |
| home › hold Athens11° Rain13° / 11° · 100% rain › Change to another widget | _ | 5 | 30 |  |  |  |
| home › hold Athens11° Rain13° / 11° · 100% rain › Move right | _ | 6 | 30 |  |  |  |
| home › hold Athens11° Rain13° / 11° · 100% rain › Remove from Home | _ | 6 | 30 |  |  |  |
| home › hold Athens12° Clear14° / 4° | A | 1 | 10 |  |  |  |
| home › hold Athens12° Clear14° / 4° › Change to another widget | A | 3 | 38 |  |  |  |
| home › hold Athens12° Clear14° / 4° › Move right | A | 3 | 55 |  |  |  |
| home › hold Athens12° Clear14° / 4° › Remove from Home | A | 3 | 58 |  |  |  |
| home › hold Athens13° Rain13° / 11° · 100% rain | JN | 2 | 18 |  |  |  |
| home › hold Athens13° Rain13° / 11° · 98% rain | FK^` | 4 | 32 |  |  |  |
| home › hold Athens13° Rain13° / 11° · 98% rain › Change to another widget | ^` | 10 | 54 |  |  |  |
| home › hold Athens13° Rain13° / 11° · 98% rain › Move right | ^` | 12 | 96 |  |  |  |
| home › hold Athens13° Rain13° / 11° · 98% rain › Remove from Home | ^` | 12 | 96 |  |  |  |
| home › hold Athens9° Overcast13° / 8° | U | 1 | 10 |  |  |  |
| home › hold Athens9° Overcast13° / 8° · 85% rain | Vab | 3 | 30 |  |  |  |
| home › hold AthensNo forecastIt comes with Wi‑Fi | ] | 1 | 9 |  |  |  |
| home › hold AthensNo forecastIt comes with Wi‑Fi › Change to another widget | ] | 5 | 30 |  |  |  |
| home › hold AthensNo forecastIt comes with Wi‑Fi › Move right | ] | 6 | 30 |  |  |  |
| home › hold AthensNo forecastIt comes with Wi‑Fi › Remove from Home | ] | 6 | 30 |  |  |  |
| home › hold Clock | ABCDEFIJKLMNUV]^_`ab | 20 | 104 |  |  |  |
| home › hold Clock › CategoryEssentials | ABCDEILM] | 20 | 441 |  |  |  |
| home › hold Clock › Put on the bottom bar | ABCDEILM] | 36 | 399 |  |  |  |
| home › hold Companion | ABCDEILM | 8 | 44 |  |  |  |
| home › hold Companion › CategoryEssentials | BDE | 6 | 144 |  |  |  |
| home › hold Companion › Put on the bottom bar | DE | 4 | 66 |  |  |  |
| home › hold Cooking | BM | 2 | 12 |  |  |  |
| home › hold Dictionary | UV]^_`ab | 8 | 40 |  |  |  |
| home › hold Files | BMUV]^_`ab | 10 | 52 |  |  |  |
| home › hold Files › CategoryTools | BM | 5 | 80 |  |  |  |
| home › hold Files › Put on the bottom bar | BM | 12 | 44 |  |  |  |
| home › hold Journal | FKNUV]^_`ab | 11 | 55 |  |  |  |
| home › hold News | ACDEIL | 6 | 32 |  |  |  |
| home › hold Sketch | BMUV]^_`ab | 10 | 52 |  |  |  |
| home › hold Sketch › CategoryEssentials | BM | 5 | 80 |  |  |  |
| home › hold Sketch › Put on the bottom bar | BM | 12 | 44 |  |  |  |
| home › hold Wall | ` | 1 | 1 |  |  |  |

## journal

Last swept 2026-12-25 04:13 (UTC). 10 more taps were left out (the limit of taps for one app).

| Screen | Looks | Pictures | Controls measured | Fault | Mended | On the Kindle |
|---|---|---|---|---|---|---|
| journal | ACDEFIJKLMNUV^_`a | 39 | 372 |  |  | 25 Dec: 100 %, 140 % serif, 140 % Mono |
| journal › 1 year ago · GreatThe first snow of the winter. | ACDEIJLMNUV`a | 28 | 281 | measured off, but right: a title with k or brackets: centred by its capitals |  |  |
| journal › 1 year ago · GreatThe first snow of the winter. th | K_ | 5 | 43 |  |  |  |
| journal › 1 year ago · GreatThe first snow of the winter. th › Awful | K_ | 5 | 43 |  |  |  |
| journal › 1 year ago · GreatThe first snow of the winter. th › Delete entry | K_ | 2 | 6 |  |  |  |
| journal › 1 year ago · GreatThe first snow of the winter. th › Write as much or as little as you like… | K | 2 | 96 |  |  |  |
| journal › 1 year ago · GreatThe first snow of the winter. th › Write what you like… | _ | 3 | 144 |  |  |  |
| journal › 1 year ago · GreatThe first snow of the winter. › Awful | ACDEILMNUV`a | 26 | 260 | measured off, but right: a title with k or brackets: centred by its capitals |  |  |
| journal › 1 year ago · GreatThe first snow of the winter. › Delete entry | ACDEILMNUV`a | 12 | 36 |  |  |  |
| journal › 1 year ago · GreatThe first snow of the winter. › Next page | ` | 2 | 16 |  |  |  |
| journal › 1 year ago · GreatThe first snow of the winter. › Write as much or as little as you like… | ACDEIN | 12 | 576 | measured off, but right: a title with k or brackets: centred by its capitals |  |  |
| journal › 1 year ago · GreatThe first snow of the winter. › Write what you like… | MUVa | 9 | 432 | measured off, but right: an f leans over to the right: the word is centred by its width, like its neighbours |  |  |
| journal › Awful | ACDEFIJKLMUV^_`a | 37 | 349 |  |  |  |
| journal › Awful › History | ACDEFIJKLMUV^_`a | 22 | 129 |  |  |  |
| journal › Awful › Next page | L` | 3 | 29 |  |  |  |
| journal › Awful › Write as much or as little as you like… | ACDEFIJK | 16 | 768 |  |  |  |
| journal › Awful › Write what you like… | MUV_`a | 22 | 1070 |  |  |  |
| journal › Bad | N | 2 | 23 |  |  |  |
| journal › Bad › History | N | 1 | 8 |  |  |  |
| journal › Bad › Write as much or as little as you like… | N | 2 | 96 |  |  |  |
| journal › History | ACDEFIJKLMNUV^_`a | 23 | 143 |  |  |  |
| journal › History › Friday 25Up early. Wrote for an hour before the ot | ADUV | 8 | 76 | measured off, but right: a title with k or brackets: centred by its capitals |  |  |
| journal › History › Next page | ` | 1 | 8 |  |  |  |
| journal › History › Thursday 24A slow, good day. Finished the first pa | ADUV | 8 | 76 | measured off, but right: a title with k or brackets: centred by its capitals |  |  |
| journal › History › Thursday 24Up early. Wrote for an hour before the | CEIJKLMN_`a | 25 | 248 |  |  |  |
| journal › History › Tuesday 22Rain all day; tea and the garden plans. | K_ | 5 | 43 |  |  |  |
| journal › History › Tuesday 22Rain all day; tea and the garden plans.O | CEIJLMN`a | 20 | 205 |  |  |  |
| journal › History › Wednesday 23A slow, good day. Finished the first p | CEIJKLMN_`a | 25 | 248 |  |  |  |
| journal › History › Wednesday 23Rain all day; tea and the garden plans | ADUV | 8 | 76 | measured off, but right: a title with k or brackets: centred by its capitals |  |  |
| journal › Next page | L` | 3 | 29 |  |  |  |
| journal › Write as much or as little as you like… | ACDEFIJKN | 18 | 864 |  |  |  |
| journal › Write as much or as little as you like… › History | F | 1 | 8 |  |  |  |
| journal › Write what you like… | MUV^_`a | 25 | 1214 |  |  |  |
| journal › Write what you like… › History | ^ | 1 | 4 |  |  |  |

## library

Last swept 2026-12-28 08:13 (UTC). 103 more taps were left out (the limit of taps for one app). A long title cut on the black card; “Best streak” against its frame.

| Screen | Looks | Pictures | Controls measured | Fault | Mended | On the Kindle |
|---|---|---|---|---|---|---|
| library | ABCDEFGIJKLMNUV]^_`a | 48 | 843 | A long title cut on the black card; “Best streak” against its frame. | Two lines; smaller letters at the largest text. | 25 Dec: 100 %, 140 % serif, 140 % Mono |
| library › A Winter StoryAda Finch · TXT | ABDEGILMUV]` | 72 | 528 |  |  |  |
| library › A Winter StoryAda Finch · TXT › Text size | ABEM | 4 | 16 |  |  |  |
| library › All 4 | ABCDE] | 9 | 194 |  |  |  |
| library › All 4 › A Winter StoryAda Finch · TXT | C | 6 | 54 |  |  |  |
| library › All 4 › Continue readingThe Left Hand of Darkness55% · abo | BE | 2 | 0 |  |  |  |
| library › All 4 › EPUB 1 | AC] | 3 | 60 |  |  |  |
| library › All 4 › Options | ] | 1 | 12 |  |  |  |
| library › All 4 › PDF 1 | E | 1 | 22 |  |  |  |
| library › All 4 › Reading6-day streak · 3 in progress | CD | 4 | 133 |  |  |  |
| library › All 4 › Receive from your phone | ABCDE] | 8 | 79 |  |  |  |
| library › All 4 › Refresh | ACDE] | 7 | 153 |  |  |  |
| library › All 4 › Search titles, authors | E | 2 | 121 |  |  |  |
| library › All 4 › Sort | AD | 2 | 14 |  |  |  |
| library › All 4 › TXT 1 | ] | 1 | 16 |  |  |  |
| library › All 4 › The Keeper of the LightAda Finch · EPUB · 55% | AC | 2 | 0 |  |  |  |
| library › All 4 › Tides of the harbourPDF | A | 1 | 4 |  |  |  |
| library › All 4 › WaldenHenry David Thoreau · MOBI · in the Kindle’s | ] | 1 | 11 |  |  |  |
| library › Continue readingThe Left Hand of Darkness55% · abo | ABEFGIJKLMNUV]^_`a | 18 | 17 |  |  |  |
| library › EPUB 1 | ABCDEGJKLMUV]_` | 16 | 298 |  |  |  |
| library › EPUB 1 › All 4 | C | 2 | 53 |  |  |  |
| library › EPUB 1 › Continue readingThe Left Hand of Darkness55% · abo | BC | 2 | 0 |  |  |  |
| library › EPUB 1 › EPUB 1 | E_ | 2 | 38 |  |  |  |
| library › EPUB 1 › MOBI 1 | L | 1 | 22 |  |  |  |
| library › EPUB 1 › Options | ABCDELMU_ | 9 | 115 |  |  |  |
| library › EPUB 1 › PDF 1 | C | 1 | 22 |  |  |  |
| library › EPUB 1 › Reading6-day streak · 3 in progress | BM | 6 | 121 |  |  |  |
| library › EPUB 1 › Receive from your phone | ABCDELMUV]_ | 18 | 163 |  |  |  |
| library › EPUB 1 › Refresh | ACDEU | 5 | 101 |  |  |  |
| library › EPUB 1 › Search titles and authors | _ | 2 | 111 |  |  |  |
| library › EPUB 1 › Search titles, authors | ABCDELMUV | 18 | 1023 |  |  |  |
| library › EPUB 1 › Sort | ABCDELMUV]_ | 11 | 74 |  |  |  |
| library › EPUB 1 › TXT 1 | M | 1 | 15 |  |  |  |
| library › EPUB 1 › The Keeper of the LightAda Finch · EPUB · 55% | BCDM | 4 | 0 |  |  |  |
| library › EPUB 21 | a | 6 | 83 |  |  |  |
| library › MOBI 1 | ABCDEGIJKLMUV]_` | 17 | 316 |  |  |  |
| library › MOBI 1 › All 4 | AI | 4 | 106 |  |  |  |
| library › MOBI 1 › Continue readingThe Left Hand of Darkness55% · abo | ABG | 3 | 0 |  |  |  |
| library › MOBI 1 › MOBI 1 | _ | 1 | 15 |  |  |  |
| library › MOBI 1 › Options | ABCDEILM | 8 | 103 |  |  |  |
| library › MOBI 1 › Reading6-day streak · 3 in progress | IL | 4 | 135 |  |  |  |
| library › MOBI 1 › Receive from your phone | ABCDEGILM_ | 13 | 126 |  |  |  |
| library › MOBI 1 › Refresh | ABCILM | 7 | 128 |  |  |  |
| library › MOBI 1 › Search titles and authors | _ | 2 | 107 |  |  |  |
| library › MOBI 1 › Search titles, authors | ABCDEIM | 14 | 796 |  |  |  |
| library › MOBI 1 › Sort | ABCDEGILM_ | 10 | 67 |  |  |  |
| library › MOBI 21 | a | 6 | 79 |  |  |  |
| library › My ClippingsTXT | F^ | 2 | 16 |  |  |  |
| library › My ClippingsTXT › Text size | ^ | 1 | 3 |  |  |  |
| library › Next page | L` | 3 | 66 |  |  |  |
| library › Next page › Previous page | L | 2 | 58 |  |  |  |
| library › Next page › Reading6-day streak · 3 in progress | L | 2 | 69 |  |  |  |
| library › Next page › Receive from your phone | L | 1 | 11 |  |  |  |
| library › Next page › Refresh | L | 1 | 29 |  |  |  |
| library › Next page › Search titles, authors | L | 3 | 186 |  |  |  |
| library › Next page › Sort | L | 1 | 3 |  |  |  |
| library › Options | BCDEFGIJKLMUV]^_`a | 18 | 217 |  |  |  |
| library › Options › About this book | BCDEILM^ | 8 | 6 |  |  |  |
| library › Options › Beam to another Kindle | BCDEILM^ | 19 | 934 |  |  |  |
| library › Options › Delete | BCDEILM^ | 8 | 24 |  |  |  |
| library › Options › Read | I | 6 | 54 |  |  |  |
| library › PDF 1 | ABCDEGIJKLMUV]_` | 17 | 320 |  |  |  |
| library › PDF 1 › All 4 | EI | 4 | 106 |  |  |  |
| library › PDF 1 › Continue readingThe Left Hand of Darkness55% · abo | ADL | 3 | 0 |  |  |  |
| library › PDF 1 › EPUB 1 | DI | 2 | 44 |  |  |  |
| library › PDF 1 › MOBI 1 | AI | 2 | 44 |  |  |  |
| library › PDF 1 › Options | ABCDEILM | 8 | 103 |  |  |  |
| library › PDF 1 › Reading6-day streak · 3 in progress | I | 2 | 66 |  |  |  |
| library › PDF 1 › Receive from your phone | ABCDEIL | 8 | 84 |  |  |  |
| library › PDF 1 › Refresh | ACE | 3 | 66 |  |  |  |
| library › PDF 1 › Search titles, authors | ABCDEILM | 16 | 918 |  |  |  |
| library › PDF 1 › Sort | ABCDEILM | 8 | 55 |  |  |  |
| library › PDF 1 › TXT 1 | BI | 2 | 39 |  |  |  |
| library › PDF 1 › Tides of the harbourPDF | I | 1 | 4 |  |  |  |
| library › PDF 21 | a | 6 | 79 |  |  |  |
| library › Reading6-day streak · 3 in progress | ABDEFGJKLMNUV]^_`a | 47 | 1119 |  |  |  |
| library › Reading6-day streak · 3 in progress › A Brief History of TimeStephen Hawking · 3% | ABDEFGLMNUV]^ | 13 | 52 |  |  |  |
| library › Reading6-day streak · 3 in progress › MeditationsMarcus Aurelius · 33% · about 87 days l | ABDELMUV | 8 | 28 |  |  |  |
| library › Reading6-day streak · 3 in progress › MeditationsMarcus Aurelius · 33% · about 93 days l | FGN]^_ | 6 | 12 |  |  |  |
| library › Reading6-day streak · 3 in progress › Next page | L | 1 | 19 |  |  |  |
| library › Reading6-day streak · 3 in progress › Refresh | AEUV | 11 | 257 |  |  |  |
| library › Reading6-day streak · 3 in progress › The HobbitJ. R. R. Tolkien · Finished | ABDEFGLMNUV]^ | 13 | 52 |  |  |  |
| library › Reading6-day streak · 3 in progress › The Left Hand of DarknessUrsula K. Le Guin · 55% · | U | 1 | 0 |  |  |  |
| library › Receive from your phone | ABCDEFGIJKLMNUV]^_`a | 31 | 286 |  |  |  |
| library › Receive from your phone › Nothing yetBooks go to the Library, notes to Notes | BCDEFGIJKLMNUV]^_a | 19 | 166 |  |  |  |
| library › Refresh | ABDEFGIJKLMNUV]^_`a | 51 | 920 |  |  |  |
| library › Refresh › A Winter StoryAda Finch · TXT | Na | 12 | 84 |  |  |  |
| library › Refresh › All 4 | EGIKLV | 12 | 282 |  |  |  |
| library › Refresh › All 84 | Na | 12 | 233 |  |  |  |
| library › Refresh › Book number 10Some Author · PDF · in the Kindle’s | a | 6 | 77 |  |  |  |
| library › Refresh › Book number 18Some Author · PDF · in the Kindle’s | a | 6 | 77 |  |  |  |
| library › Refresh › Continue readingThe Left Hand of Darkness55% · abo | ADMV^_ | 6 | 8 |  |  |  |
| library › Refresh › EPUB 1 | ABDEGIKMUV]_ | 12 | 212 |  |  |  |
| library › Refresh › EPUB 21 | Na | 10 | 180 |  |  |  |
| library › Refresh › MOBI 1 | ADEGIKLMU]_ | 13 | 234 |  |  |  |
| library › Refresh › MOBI 21 | Na | 10 | 176 |  |  |  |
| library › Refresh › My ClippingsTXT | F^ | 2 | 16 |  |  |  |
| library › Refresh › Next page | L | 1 | 29 |  |  |  |
| library › Refresh › Options | ADEFGILN]_a | 11 | 133 |  |  |  |
| library › Refresh › PDF 1 | BDEGIKLMU]_ | 11 | 197 |  |  |  |
| library › Refresh › PDF 21 | Na | 10 | 176 |  |  |  |
| library › Refresh › Reading6-day streak · 3 in progress | ABDEFGIKLMNUV]^ | 37 | 861 |  |  |  |
| library › Refresh › Receive from your phone | ABDEFGIKLMNUV]^_a | 26 | 222 |  |  |  |
| library › Refresh › Search titles and authors | FGKN^ | 14 | 777 |  |  |  |
| library › Refresh › Search titles, authors | ABDEIL | 16 | 927 |  |  |  |
| library › Refresh › Sort | ADEFGIKMNUV]^_a | 15 | 97 |  |  |  |
| library › Refresh › TXT 1 | BDEGILMUV]_ | 11 | 192 |  |  |  |
| library › Refresh › TXT 21 | Na | 10 | 180 |  |  |  |
| library › Refresh › The Keeper of the LightAda Finch · EPUB · 55% | ABDEGIMV | 8 | 0 |  |  |  |
| library › Refresh › Tides of the harbourPDF | ABDEL | 5 | 20 |  |  |  |
| library › Refresh › WaldenHenry David Thoreau · MOBI | LM | 2 | 7 |  |  |  |
| library › Refresh › WaldenHenry David Thoreau · MOBI · in the Kindle’s | U | 1 | 11 |  |  |  |
| library › Search titles and authors | FGJKN]^_a | 30 | 1669 |  |  |  |
| library › Search titles and authors › A Winter StoryAda Finch · TXT | G | 6 | 54 |  |  |  |
| library › Search titles and authors › Receive from your phone | FG^a | 6 | 54 |  |  |  |
| library › Search titles and authors › Sort | a | 1 | 6 |  |  |  |
| library › Search titles and authors › The Keeper of the LightAda Finch · EPUB · 55% | G | 1 | 0 |  |  |  |
| library › Search titles and authors › WaldenHenry David Thoreau · MOBI · in the Kindle’s | G | 1 | 24 |  |  |  |
| library › Search titles, authors | ABCDEILMUV` | 36 | 2042 |  |  |  |
| library › Search titles, authors › A Winter StoryAda Finch · TXT | ABCDEILMV | 54 | 426 |  |  |  |
| library › Search titles, authors › Continue readingThe Left Hand of Darkness55% · abo | ACDI | 4 | 0 |  |  |  |
| library › Search titles, authors › MOBI 1 | C | 1 | 22 |  |  |  |
| library › Search titles, authors › Options | DL | 2 | 22 |  |  |  |
| library › Search titles, authors › PDF 1 | D | 1 | 22 |  |  |  |
| library › Search titles, authors › Reading6-day streak · 3 in progress | C | 2 | 67 |  |  |  |
| library › Search titles, authors › Receive from your phone | ABCDEILMUV | 15 | 140 |  |  |  |
| library › Search titles, authors › Refresh | L | 2 | 55 |  |  |  |
| library › Search titles, authors › Sort | CMU | 3 | 20 |  |  |  |
| library › Search titles, authors › The Keeper of the LightAda Finch · EPUB · 55% | ACDEV | 5 | 0 |  |  |  |
| library › Search titles, authors › Tides of the harbourPDF | B | 1 | 1 |  |  |  |
| library › Search titles, authors › Tides of the harbourPDF · in the Kindle’s reader | V | 1 | 11 |  |  |  |
| library › Search titles, authors › WaldenHenry David Thoreau · MOBI · in the Kindle’s | V | 1 | 11 |  |  |  |
| library › Sort | ABCEFGIJKLMNUV]^_`a | 19 | 115 |  |  |  |
| library › Sort › Recently added | IJK]_a | 14 | 221 |  |  |  |
| library › Sort › Title (A–Z) | ACEFGIJKLMN] | 26 | 596 |  |  |  |
| library › TXT 1 | ABCDEGJKLMUV]_` | 15 | 284 |  |  |  |
| library › TXT 1 › All 4 | D | 2 | 51 |  |  |  |
| library › TXT 1 › Continue readingThe Left Hand of Darkness55% · abo | C | 1 | 0 |  |  |  |
| library › TXT 1 › MOBI 1 | CEM | 3 | 59 |  |  |  |
| library › TXT 1 › Options | ABCDELM | 7 | 90 |  |  |  |
| library › TXT 1 › PDF 1 | M | 2 | 30 |  |  |  |
| library › TXT 1 › Receive from your phone | ABCDELM | 9 | 90 |  |  |  |
| library › TXT 1 › Refresh | ACD | 3 | 66 |  |  |  |
| library › TXT 1 › Search titles, authors | ABCDELM | 14 | 801 |  |  |  |
| library › TXT 1 › Sort | ABCDELM | 7 | 48 |  |  |  |
| library › TXT 1 › TXT 1 | AL | 2 | 44 |  |  |  |
| library › TXT 21 | a | 6 | 83 |  |  |  |
| library › The Keeper of the LightAda Finch · EPUB · 55% | DEGILMUV` | 9 | 1 |  |  |  |
| library › Tides of the harbourPDF | BCDEILM` | 8 | 32 |  |  |  |
| library › Tides of the harbourPDF · in the Kindle’s reader | GJUV | 7 | 121 |  |  |  |
| library › WaldenHenry David Thoreau · MOBI | ABCDEILM` | 9 | 36 |  |  |  |
| library › WaldenHenry David Thoreau · MOBI · in the Kindle’s | GUV] | 4 | 59 |  |  |  |

## news

Last swept 2026-12-25 04:20 (UTC). 159 more taps were left out (the limit of taps for one app).

| Screen | Looks | Pictures | Controls measured | Fault | Mended | On the Kindle |
|---|---|---|---|---|---|---|
| news | ACDEFGIJKLMNUV]^_`a | 47 | 483 |  |  | 25 Dec: 100 %, 140 % serif, 140 % Mono |
| news › A year at the lighthouseTue 22 Dec · Harbour Gazet | N | 4 | 40 |  |  |  |
| news › A year at the lighthouseYesterday · Lamp & Sea | N | 4 | 40 |  |  |  |
| news › All | ACDEGIJKLMNUV]_`a | 50 | 512 |  |  |  |
| news › All › A year at the lighthouse06:18 · Harbour Gazette | C | 4 | 40 |  |  |  |
| news › All › A year at the lighthouse06:37 · Harbour Gazette | I | 4 | 40 |  |  |  |
| news › All › A year at the lighthouseYesterday · Harbour Gazett | A | 4 | 42 |  |  |  |
| news › All › Bread, salt and a good oven01:11 · Lamp & Sea | A | 4 | 42 |  |  |  |
| news › All › Bread, salt and a good oven09:18 · Lamp & Sea | C | 4 | 40 |  |  |  |
| news › All › Bread, salt and a good oven09:37 · Lamp & Sea | I | 4 | 40 |  |  |  |
| news › All › Kept | C | 1 | 14 |  |  |  |
| news › All › Look for news | GIM] | 10 | 102 |  |  |  |
| news › All › More | ACDEGIMUV] | 10 | 95 |  |  |  |
| news › Bread, salt and a good oven01:11 · Lamp & Sea | A | 4 | 42 |  |  |  |
| news › Bread, salt and a good oven01:13 · Lamp & Sea | V | 6 | 36 |  |  |  |
| news › Bread, salt and a good oven05:32 · Lamp & Sea | G | 4 | 40 |  |  |  |
| news › Bread, salt and a good oven09:18 · Lamp & Sea | C | 4 | 40 |  |  |  |
| news › Bread, salt and a good oven09:37 · Lamp & Sea | I | 4 | 40 |  |  |  |
| news › Bread, salt and a good oven11:24 · Lamp & Sea | a | 6 | 36 |  |  |  |
| news › Bread, salt and a good oven11:48 · Lamp & Sea | ` | 6 | 48 |  |  |  |
| news › Bread, salt and a good oven12:06 · Lamp & Sea | ] | 6 | 36 |  |  |  |
| news › Bread, salt and a good oven12:38 · Lamp & Sea | N | 4 | 40 |  |  |  |
| news › Bread, salt and a good oven12:50 · Lamp & Sea | L | 4 | 50 |  |  |  |
| news › Bread, salt and a good oven13:00 · Lamp & Sea | J | 4 | 36 |  |  |  |
| news › Bread, salt and a good oven20:24 · Lamp & Sea | E | 4 | 41 |  |  |  |
| news › Bread, salt and a good ovenTue 22 Dec · Lamp & Sea | Na | 10 | 76 |  |  |  |
| news › Bread, salt and a good ovenYesterday · Harbour Gaz | Na | 10 | 76 |  |  |  |
| news › Bread, salt and a good ovenYesterday · Lamp & Sea | DU | 10 | 77 | measured off, but right: a title with k or brackets: centred by its capitals |  |  |
| news › Fewer gulls, more terns: the winter count01:24 · L | a | 2 | 12 |  |  |  |
| news › Fewer gulls, more terns: the winter count01:48 · L | ` | 2 | 18 |  |  |  |
| news › Fewer gulls, more terns: the winter count02:06 · L | ] | 2 | 12 |  |  |  |
| news › Fewer gulls, more terns: the winter count02:38 · L | N | 1 | 10 |  |  |  |
| news › Fewer gulls, more terns: the winter count07:01 · L | M | 1 | 6 |  |  |  |
| news › Fewer gulls, more terns: the winter count10:24 · L | E | 1 | 11 |  |  |  |
| news › Fewer gulls, more terns: the winter countMon 21 De | N | 4 | 40 |  |  |  |
| news › Fewer gulls, more terns: the winter countTue 22 De | N | 4 | 40 |  |  |  |
| news › Fewer gulls, more terns: the winter countYesterday | ADGUV | 7 | 60 | measured off, but right: a title with k or brackets: centred by its capitals |  |  |
| news › Follow a site | ACDEGIJKLMNUV]_`a | 42 | 630 |  |  |  |
| news › Follow a site › A site, like nasa.gov | ADUV | 17 | 877 |  |  |  |
| news › Follow a site › A site’s address, like nasa.gov | CEGIKLM]_`a | 44 | 2289 |  |  |  |
| news › Follow a site › ANSANews in Italian | ACDEGIKMUV]_`a | 26 | 354 |  |  |  |
| news › Follow a site › Ars TechnicaTechnology | ACDEGIKMUV]_`a | 26 | 354 |  |  |  |
| news › Follow a site › BBC NewsWorld news | ACDEGIKMUV]_`a | 32 | 401 |  |  |  |
| news › Follow a site › Follow ANSA | CKU | 6 | 96 |  |  |  |
| news › Follow a site › Follow Ars Technica | DM_ | 6 | 75 |  |  |  |
| news › Follow a site › Follow BBC News | K] | 3 | 41 |  |  |  |
| news › Follow a site › Follow Hacker News | U` | 4 | 47 |  |  |  |
| news › Follow a site › Follow NPR | U` | 5 | 49 |  |  |  |
| news › Follow a site › Follow Nature | EIMU | 4 | 56 |  |  |  |
| news › Follow a site › Follow Quanta Magazine | AKM | 6 | 96 |  |  |  |
| news › Follow a site › Hacker NewsWhat programmers read | ACDEGIKMV]_`a | 25 | 364 |  |  |  |
| news › Follow a site › NASASpace | ACDEGIMUV]_`a | 13 | 156 |  |  |  |
| news › Follow a site › NPRNews from the US | ADEMUV | 15 | 196 |  |  |  |
| news › Follow a site › NPRNews from the United States | CGIK]_`a | 17 | 209 |  |  |  |
| news › Follow a site › NatureScience | ACDEGIKMUV]_`a | 14 | 172 |  |  |  |
| news › Follow a site › Next page | ` | 3 | 40 |  |  |  |
| news › Follow a site › Quanta MagazineScience and mathematics | CDEGIMUV]_`a | 21 | 262 |  |  |  |
| news › How a clockmaker reads the tide05:24 · Lamp & Sea | E | 3 | 30 |  |  |  |
| news › How a clockmaker reads the tideTue 22 Dec · Lamp & | N | 4 | 40 |  |  |  |
| news › How a clockmaker reads the tideYesterday · Harbour | a | 6 | 36 |  |  |  |
| news › How a clockmaker reads the tideYesterday · Lamp & | ACDGLUV | 29 | 252 | measured off, but right: a title with k or brackets: centred by its capitals |  |  |
| news › Kept | ACDEGIJKLMNUV]_`a | 17 | 209 |  |  |  |
| news › Kept › Look for news | EM]_ | 4 | 44 |  |  |  |
| news › Kept › More | DEGMUV]_` | 9 | 85 |  |  |  |
| news › Kept › The oldest map of the coast is on show again, and | _ | 6 | 36 |  |  |  |
| news › Kept › The oldest map of the coast is on show again12:01 | M | 6 | 36 |  |  |  |
| news › Kept › The oldest map of the coast is on show again15:24 | E | 3 | 30 |  |  |  |
| news › Kept › The oldest map of the coast is on show againYester | DUV | 16 | 112 | measured off, but right: a title with k or brackets: centred by its capitals |  |  |
| news › Look for news | ACDEFGIJKLMNUV]^_`a | 50 | 525 |  |  |  |
| news › Look for news › A site’s address, like nasa.gov | F^ | 8 | 412 |  |  |  |
| news › Look for news › All | ACDEGIJLMUV]_`a | 45 | 465 |  |  |  |
| news › Look for news › Ars TechnicaTechnology | F^ | 4 | 57 |  |  |  |
| news › Look for news › BBC NewsWorld news | F^ | 5 | 65 |  |  |  |
| news › Look for news › Bread, salt and a good oven, and everything else t | _ | 6 | 36 |  |  |  |
| news › Look for news › Fewer gulls, more terns: the winter count, and eve | _ | 2 | 12 |  |  |  |
| news › Look for news › Fewer gulls, more terns: the winter count02:50 · L | L | 1 | 10 |  |  |  |
| news › Look for news › Fewer gulls, more terns: the winter countYesterday | CI | 2 | 20 |  |  |  |
| news › Look for news › Follow a site | a | 3 | 28 |  |  |  |
| news › Look for news › How a clockmaker reads the tide02:01 · Lamp & Sea | M | 6 | 36 |  |  |  |
| news › Look for news › How a clockmaker reads the tideYesterday · Lamp & | ` | 6 | 48 |  |  |  |
| news › Look for news › More | ACDEGIJLMUV]_`a | 15 | 140 |  |  |  |
| news › Look for news › NPRNews from the United States | F^ | 5 | 66 |  |  |  |
| news › Look for news › New | ACELUV_a | 24 | 245 |  |  |  |
| news › Look for news › Next page | ` | 2 | 20 |  |  |  |
| news › Look for news › The bridge is closed on Friday01:18 · Harbour Gaze | C | 1 | 10 |  |  |  |
| news › Look for news › The bridge is closed on Friday01:37 · Harbour Gaze | I | 1 | 10 |  |  |  |
| news › Look for news › The bridge is closed on Friday04:50 · Harbour Gaze | L | 1 | 10 |  |  |  |
| news › Look for news › The bridge is closed on Friday09:01 · Harbour Gaze | M | 1 | 6 |  |  |  |
| news › Look for news › The oldest map of the coast is on show again04:37 | I | 3 | 30 |  |  |  |
| news › Look for news › The oldest map of the coast is on show again07:50 | L | 4 | 50 |  |  |  |
| news › Look for news › What the new ferry timetable means for the islands | M_ | 12 | 72 |  |  |  |
| news › More | ACDEFGIJKLMNUV]^_`a | 19 | 166 |  |  |  |
| news › More › Mark all as read | ACDEGILMUV]_`a | 19 | 241 |  |  |  |
| news › More › Options | ACDEFGILMUV]^_`a | 16 | 84 |  |  |  |
| news › More › Sites | ACDEFGILMUV]^`a | 16 | 178 |  |  |  |
| news › Next page | ` | 2 | 20 |  |  |  |
| news › The Quarterly Review of Lighthouses, Harbours and | K_ | 2 | 22 |  |  |  |
| news › The Quarterly Review of Lighthouses, Harbours and › Harbour Gazettegazette.example · 4 articles | _ | 2 | 8 |  |  |  |
| news › The bridge is closed on Friday, and everything els | K | 1 | 10 |  |  |  |
| news › The bridge is closed on Friday03:24 · Harbour Gaze | a | 1 | 6 |  |  |  |
| news › The bridge is closed on Friday03:48 · Harbour Gaze | ` | 2 | 18 |  |  |  |
| news › The bridge is closed on Friday04:06 · Harbour Gaze | ] | 1 | 6 |  |  |  |
| news › The bridge is closed on Friday04:38 · Harbour Gaze | N | 1 | 10 |  |  |  |
| news › The bridge is closed on Friday12:24 · Harbour Gaze | E | 1 | 11 |  |  |  |
| news › The bridge is closed on FridayYesterday · Harbour | ADGUV | 5 | 46 |  |  |  |
| news › The bridge is closed on FridayYesterday · Lamp & S | N | 4 | 40 |  |  |  |
| news › The oldest map of the coast is on show again, and | _ | 6 | 36 |  |  |  |
| news › The oldest map of the coast is on show again00:32 | G | 3 | 30 |  |  |  |
| news › The oldest map of the coast is on show again04:18 | C | 4 | 40 |  |  |  |
| news › The oldest map of the coast is on show again04:37 | I | 4 | 40 |  |  |  |
| news › The oldest map of the coast is on show again06:24 | a | 6 | 36 |  |  |  |
| news › The oldest map of the coast is on show again06:48 | ` | 6 | 48 |  |  |  |
| news › The oldest map of the coast is on show again07:06 | ] | 6 | 36 |  |  |  |
| news › The oldest map of the coast is on show again07:38 | N | 3 | 30 |  |  |  |
| news › The oldest map of the coast is on show again07:50 | L | 4 | 50 |  |  |  |
| news › The oldest map of the coast is on show again08:00 | J | 4 | 36 |  |  |  |
| news › The oldest map of the coast is on show again15:24 | E | 4 | 41 |  |  |  |
| news › The oldest map of the coast is on show againMon 21 | N | 4 | 40 |  |  |  |
| news › The oldest map of the coast is on show againTue 22 | a | 6 | 36 |  |  |  |
| news › The oldest map of the coast is on show againYester | ADUVa | 26 | 190 | measured off, but right: a title with k or brackets: centred by its capitals |  |  |
| news › The storm passes the harbour and every boat is saf | ACDEGIJKLMNUV]_`a | 82 | 673 |  |  |  |
| news › What the new ferry timetable means for the islands | ACDEGIJKLNUV]a | 64 | 553 |  |  |  |

## notes

Last swept 2026-12-28 18:09 (UTC). 77 more taps were left out (the limit of taps for one app). A line cut by the title bar while writing; list numbers off the page.

| Screen | Looks | Pictures | Controls measured | Fault | Mended | On the Kindle |
|---|---|---|---|---|---|---|
| notes | ABCDEFIJKLMNUV]^_`a | 38 | 487 | A line cut by the title bar while writing; list numbers off the page. | Both, in every font. | 25 Dec: 100 %, 140 % serif, 140 % Mono |
| notes › A note without a title, about the Left Hand of Dar | ABCDEIJKLMUV]_` | 15 | 136 |  |  |  |
| notes › A note without a title, about the Left Hand of Dar › More | ABCDEILMUV]_ | 18 | 337 |  |  |  |
| notes › A note without a title, about the Left Hand of Dar › Pin | ABCDEILMUV]_ | 12 | 108 |  |  |  |
| notes › A note without a title, about the Left Hand of Dar › Write | ABCDEILMUV]_ | 12 | 198 |  |  |  |
| notes › Ideas for the garden 11#home #ideas · Tomatoes alo | N | 1 | 13 |  |  |  |
| notes › Ideas for the garden 15#home #ideas · Tomatoes alo | N | 1 | 13 |  |  |  |
| notes › Ideas for the garden 19#home #ideas · Tomatoes alo | N | 1 | 13 |  |  |  |
| notes › Ideas for the garden 3#home #ideas · Tomatoes alon | N | 1 | 13 |  |  |  |
| notes › Ideas for the garden 7#home #ideas · Tomatoes alon | N | 1 | 13 |  |  |  |
| notes › Ideas for the garden that goes on for much longer | K_ | 3 | 29 | measured off, but right: a tag too long for its chip ends in "…": the room after it is what no further letter filled |  |  |
| notes › Ideas for the garden that goes on for much longer › More | _ | 2 | 24 |  |  |  |
| notes › Ideas for the garden that goes on for much longer › Pin | _ | 2 | 16 | measured off, but right: a tag too long for its chip ends in "…": the room after it is what no further letter filled |  |  |
| notes › Ideas for the garden that goes on for much longer › Write | K_ | 2 | 33 |  |  |  |
| notes › Ideas for the garden#home #ideas · Tomatoes along | ABCDEIJLMUV]` | 13 | 144 |  |  |  |
| notes › Ideas for the garden#home #ideas · Tomatoes along › #home | D | 1 | 13 |  |  |  |
| notes › Ideas for the garden#home #ideas · Tomatoes along › More | ABCDEILMUV] | 16 | 309 |  |  |  |
| notes › Ideas for the garden#home #ideas · Tomatoes along › Pin | ABCDEILMUV] | 11 | 123 |  |  |  |
| notes › Ideas for the garden#home #ideas · Tomatoes along › Write | ABCDEILMUV] | 11 | 185 |  |  |  |
| notes › New note | ABCDEFIJKLMNUV]^_`a | 19 | 1040 |  |  |  |
| notes › New note › Checklist | ACDEFIJKLN | 10 | 199 |  |  |  |
| notes › New note › Done | ABCEFIJKLMNUV]^_a | 17 | 239 |  |  |  |
| notes › New note › Link | ACDEFIJKLN | 19 | 926 |  |  |  |
| notes › New note › More | ABCDEFIJKLMNUV]^_a | 22 | 403 |  |  |  |
| notes › New note › Pin | ABCDEFIJKLMNUV]^_a | 18 | 303 |  |  |  |
| notes › New note › Sketch | ACDEFIJKLN | 10 | 209 |  |  |  |
| notes › Next page | ` | 2 | 27 |  |  |  |
| notes › Packing list 10#travel · Passport, charger, the Ki | Na | 2 | 20 |  |  |  |
| notes › Packing list 10#travel · Passport, charger, the Ki › More | a | 2 | 34 |  |  |  |
| notes › Packing list 10#travel · Passport, charger, the Ki › Pin | a | 1 | 8 |  |  |  |
| notes › Packing list 14#travel · Passport, charger, the Ki | Na | 2 | 20 |  |  |  |
| notes › Packing list 18#travel · Passport, charger, the Ki | Na | 2 | 20 |  |  |  |
| notes › Packing list 2#travel · Passport, charger, the Kin | Na | 2 | 20 |  |  |  |
| notes › Packing list 2#travel · Passport, charger, the Kin › More | a | 2 | 34 |  |  |  |
| notes › Packing list 2#travel · Passport, charger, the Kin › Pin | a | 1 | 8 |  |  |  |
| notes › Packing list 2#travel · Passport, charger, the Kin › Write | a | 1 | 13 |  |  |  |
| notes › Packing list 6#travel · Passport, charger, the Kin | Na | 2 | 20 |  |  |  |
| notes › Packing list 6#travel · Passport, charger, the Kin › #travel | a | 1 | 8 |  |  |  |
| notes › Packing list 6#travel · Passport, charger, the Kin › More | a | 2 | 34 |  |  |  |
| notes › Packing list 6#travel · Passport, charger, the Kin › Pin | a | 1 | 8 |  |  |  |
| notes › Packing list that goes on for much longer than any | K_ | 3 | 27 | measured off, but right: the same |  |  |
| notes › Packing list that goes on for much longer than any › More | K_ | 3 | 48 |  |  |  |
| notes › Packing list that goes on for much longer than any › Pin | K_ | 3 | 27 | measured off, but right: the same |  |  |
| notes › Packing list that goes on for much longer than any › Write | K_ | 2 | 33 |  |  |  |
| notes › Packing list#travel · Passport, charger, the Kindl | ABCEIJLMUV]` | 12 | 141 |  |  |  |
| notes › Packing list#travel · Passport, charger, the Kindl › #travel | CEI | 3 | 42 |  |  |  |
| notes › Packing list#travel · Passport, charger, the Kindl › More | ABCEILMUV] | 15 | 281 |  |  |  |
| notes › Packing list#travel · Passport, charger, the Kindl › Pin | ABCEILMUV] | 10 | 112 |  |  |  |
| notes › Packing list#travel · Passport, charger, the Kindl › Write | ABCEILMUV] | 10 | 165 |  |  |  |
| notes › Recently deleted | ABCDEIJKLMUV]_` | 15 | 136 |  |  |  |
| notes › Recently deleted › Empty | ABCDEILMUV]_ | 12 | 36 |  |  |  |
| notes › Recently deleted › Old shopping listDeleted 2 days ago · 28 days left | ABCDEILMUV]_ | 12 | 81 |  |  |  |
| notes › Recently deleted › Options | BI | 2 | 14 |  |  |  |
| notes › Search notes | ABCDEFIJKLMNUV]^_`a | 61 | 3128 |  |  |  |
| notes › Search notes › A note without a title, about the Left Hand of Dar | CDEI | 4 | 44 |  |  |  |
| notes › Search notes › Ideas for the garden that goes on for much longer | K | 1 | 13 |  |  |  |
| notes › Search notes › Ideas for the garden#home #ideas · Tomatoes along | CE | 2 | 26 |  |  |  |
| notes › Search notes › Packing list that goes on for much longer than any | K | 1 | 12 |  |  |  |
| notes › Search notes › Packing list#travel · Passport, charger, the Kindl | D | 1 | 14 |  |  |  |
| notes › Search notes › Recently deleted | DK | 2 | 22 |  |  |  |
| notes › Search notes › Trip to Lisbon 21#travel · Flights on the 12th, ba | a | 2 | 20 |  |  |  |
| notes › Search notes › Trip to Lisbon that goes on for much longer than a | K | 2 | 30 |  |  |  |
| notes › Trip to Lisbon 1#travel · Flights on the 12th, bac | Na | 3 | 35 |  |  |  |
| notes › Trip to Lisbon 1#travel · Flights on the 12th, bac › More | Na | 3 | 58 |  |  |  |
| notes › Trip to Lisbon 1#travel · Flights on the 12th, bac › Pin | Na | 3 | 34 |  |  |  |
| notes › Trip to Lisbon 1#travel · Flights on the 12th, bac › Write | Na | 5 | 79 |  |  |  |
| notes › Trip to Lisbon 13#travel · Flights on the 12th, ba | Na | 3 | 35 |  |  |  |
| notes › Trip to Lisbon 13#travel · Flights on the 12th, ba › More | a | 2 | 34 |  |  |  |
| notes › Trip to Lisbon 13#travel · Flights on the 12th, ba › Pin | a | 2 | 19 |  |  |  |
| notes › Trip to Lisbon 17#travel · Flights on the 12th, ba | Na | 3 | 35 |  |  |  |
| notes › Trip to Lisbon 17#travel · Flights on the 12th, ba › #travel | a | 2 | 20 |  |  |  |
| notes › Trip to Lisbon 17#travel · Flights on the 12th, ba › More | a | 2 | 34 |  |  |  |
| notes › Trip to Lisbon 17#travel · Flights on the 12th, ba › Pin | a | 2 | 19 |  |  |  |
| notes › Trip to Lisbon 21#travel · Flights on the 12th, ba | Na | 3 | 35 |  |  |  |
| notes › Trip to Lisbon 21#travel · Flights on the 12th, ba › More | a | 2 | 34 |  |  |  |
| notes › Trip to Lisbon 21#travel · Flights on the 12th, ba › Pin | a | 2 | 19 |  |  |  |
| notes › Trip to Lisbon 5#travel · Flights on the 12th, bac | Na | 3 | 35 |  |  |  |
| notes › Trip to Lisbon 5#travel · Flights on the 12th, bac › #travel | a | 2 | 20 |  |  |  |
| notes › Trip to Lisbon 5#travel · Flights on the 12th, bac › More | a | 2 | 34 |  |  |  |
| notes › Trip to Lisbon 5#travel · Flights on the 12th, bac › Pin | a | 2 | 19 |  |  |  |
| notes › Trip to Lisbon 9#travel · Flights on the 12th, bac | Na | 3 | 35 |  |  |  |
| notes › Trip to Lisbon 9#travel · Flights on the 12th, bac › #travel | a | 2 | 20 |  |  |  |
| notes › Trip to Lisbon 9#travel · Flights on the 12th, bac › More | a | 2 | 34 |  |  |  |
| notes › Trip to Lisbon 9#travel · Flights on the 12th, bac › Pin | a | 2 | 19 |  |  |  |
| notes › Trip to Lisbon that goes on for much longer than a | K_ | 5 | 57 | measured off, but right: the same |  |  |
| notes › Trip to Lisbon that goes on for much longer than a › More | K_ | 3 | 48 |  |  |  |
| notes › Trip to Lisbon that goes on for much longer than a › Pin | K_ | 5 | 57 | measured off, but right: the same |  |  |
| notes › Trip to Lisbon that goes on for much longer than a › Write | K_ | 5 | 79 |  |  |  |
| notes › Trip to Lisbon#travel · Flights on the 12th, back | ABCDEIJLMUV]` | 19 | 271 |  |  |  |
| notes › Trip to Lisbon#travel · Flights on the 12th, back › #travel | EJ | 2 | 32 |  |  |  |
| notes › Trip to Lisbon#travel · Flights on the 12th, back › More | ABCDEIJLMUV] | 17 | 330 |  |  |  |
| notes › Trip to Lisbon#travel · Flights on the 12th, back › Pin | ABCDEIJLMUV] | 17 | 235 |  |  |  |
| notes › Trip to Lisbon#travel · Flights on the 12th, back › Write | ABCDEIJLMUV] | 28 | 466 |  |  |  |

## pet

Last swept 2026-12-29 16:44 (UTC). 11 more taps were left out (the limit of taps for one app).

| Screen | Looks | Pictures | Controls measured | Fault | Mended | On the Kindle |
|---|---|---|---|---|---|---|
| pet | ABCDEFHIJKLMNOPQRSTUVWXYZ[\^ | 40 | 482 |  |  |  |
| pet › About | ACEIJKLNP | 10 | 131 |  |  |  |
| pet › About › Around KindleOS6 places | EIKLN | 15 | 199 |  |  |  |
| pet › About › Around KindleOS7 places | AC | 6 | 78 |  |  |  |
| pet › About › Rename | ACEIJKN | 7 | 336 |  |  |  |
| pet › About › Say goodbye | ACEIJNP | 7 | 21 |  |  |  |
| pet › About › What I know about you | ACEIJKLN | 8 | 71 |  |  |  |
| pet › About › Your birthday14 March | ACEIKLP | 7 | 265 |  |  |  |
| pet › About › Your birthday29 February | N | 1 | 36 | measured off, but right: Measured in the picture (the Companion, Your birthday, lots of data): the ink of 10 stands on the rows of 8, 9 and 11 to 14 beside it (880 to 906, 27 high, as every other day), and those pass; the day under a finger, 29, has 39 above and 40 below. One cell measured 2 px off  |  |  |
| pet › Bookworm | FHOQRTWX^ | 9 | 33 |  |  |  |
| pet › Bookworm › Choose the bookworm | FHOQRTWX^ | 9 | 432 |  |  |  |
| pet › Cat | HOQRTWX^ | 8 | 29 |  |  |  |
| pet › Cat › Choose the cat | HOQRTWX^ | 8 | 384 |  |  |  |
| pet › Feed | ABDEIJKMNPSUY[ | 21 | 285 |  |  |  |
| pet › Feed › Apple, likes it | ABEKMPSUY[ | 10 | 142 |  |  |  |
| pet › Feed › Banana, not tried | AM | 2 | 30 |  |  |  |
| pet › Feed › Berries, loves it | ABEJMNY[ | 8 | 119 |  |  |  |
| pet › Feed › Biscuit, not tried | ABEIKMPSUY | 10 | 148 |  |  |  |
| pet › Feed › Cake, not tried | AEKMPSUY[ | 9 | 130 |  |  |  |
| pet › Feed › Carrot, not tried | ABEJKMNPSUY[ | 12 | 177 |  |  |  |
| pet › Feed › Cheese, likes it | ABEJKMNY[ | 9 | 137 |  |  |  |
| pet › Feed › Fish, not tried | ABEJMNY[ | 8 | 119 |  |  |  |
| pet › Feed › Honey, not tried | ABEJKMNUY[ | 10 | 145 |  |  |  |
| pet › Feed › Melon, not tried | AM | 2 | 30 |  |  |  |
| pet › Feed › Mushroom, not tried | AM | 2 | 30 |  |  |  |
| pet › Feed › Nuts, not tried | AEJKMSUY[ | 9 | 130 |  |  |  |
| pet › Feed › Pancakes, not tried | AM | 2 | 30 |  |  |  |
| pet › Feed › Pizza, not tried | AM | 2 | 30 |  |  |  |
| pet › Feed › Porridge, likes it | ABEJMPSY[ | 9 | 130 |  |  |  |
| pet › Feed › Sandwich, not tried | AM | 2 | 29 |  |  |  |
| pet › Feed › Seeds, not tried | ABEJKMNPSUY | 11 | 162 |  |  |  |
| pet › Feed › Soup, not tried | ABEKMNPUY | 9 | 136 |  |  |  |
| pet › Fox | FHOQRTWX^ | 9 | 33 |  |  |  |
| pet › Fox › Choose the fox | FHOQRTWX^ | 9 | 432 |  |  |  |
| pet › Hamster | FHOQRTWX^ | 9 | 33 |  |  |  |
| pet › Hamster › Choose the hamster | FHOQRTWX^ | 9 | 432 |  |  |  |
| pet › Heal | ACDEIJKLMNPSUYZ[ | 16 | 61 |  |  |  |
| pet › Heal › MedicineOne spoon, against a cold | CDEIKMPSZ[ | 10 | 154 |  |  |  |
| pet › Heal › TeaWarm, and good for the tummy | CEIJKLMPSYZ[ | 12 | 184 |  |  |  |
| pet › Heal › ThermometerSee how it is | CEKLMSZ[ | 8 | 119 |  |  |  |
| pet › Hedgehog | HOQRTWX^ | 8 | 29 |  |  |  |
| pet › Hedgehog › Choose the hedgehog | HOQRTWX^ | 8 | 384 |  |  |  |
| pet › How it is | ABCDEIJKLMNSUVYZ[\ | 26 | 256 | OPEN: OFF box "Close to you " 287x237: content 267x33, gaps L10 R10 T100 B104 <- top 100 vs bottom 104; OPEN: OFF box "Close to you " 267x237: content 246x33, gaps L10 R11 T100 B104 <- top 100 vs bottom 104 |  |  |
| pet › How it is › FunFine | N | 1 | 13 |  |  |  |
| pet › Ink drop | FHOQRTWX^ | 9 | 33 |  |  |  |
| pet › Ink drop › Choose the ink drop | FHOQRTWX^ | 9 | 432 |  |  |  |
| pet › Its book | ACILNP | 6 | 35 |  |  |  |
| pet › Its book › Album29 pictures | N | 5 | 73 |  |  |  |
| pet › Its book › Album5 pictures | ACILP | 5 | 69 |  |  |  |
| pet › Its book › Collection23 of 77 | ILP | 9 | 132 |  |  |  |
| pet › Its book › Collection23 of 83 | AC | 6 | 88 |  |  |  |
| pet › Its book › Collection69 of 77 | N | 3 | 43 |  |  |  |
| pet › Its book › DiaryNothing written yet | ACILNP | 6 | 65 |  |  |  |
| pet › Its book › Growth29.7 cm · 2.6 kg | ACILP | 6 | 79 |  |  |  |
| pet › Its book › Growth40.0 cm · 5.0 kg | N | 1 | 14 |  |  |  |
| pet › Its book › Reading together214 pages | ACIP | 9 | 153 |  |  |  |
| pet › Its book › Reading together3460 pages | N | 4 | 49 |  |  |  |
| pet › Its places | ACIJLNP | 8 | 75 |  |  |  |
| pet › Its places › A friend’sOver to a Kindle you know, for an hour | ACJ | 3 | 23 |  |  |  |
| pet › Its places › Its roomPip is here | ACP | 3 | 53 |  |  |  |
| pet › Its places › The bathroomTub, towel and toothbrush | ACJP | 4 | 70 |  |  |  |
| pet › Its places › The gardenWinter | C | 1 | 18 |  |  |  |
| pet › Its places › The kitchenWhere it eats | ACJ | 3 | 53 |  |  |  |
| pet › Its places › The library4 books of yours | ACP | 3 | 53 |  |  |  |
| pet › Its places › Tickle Pip | N | 1 | 7 |  |  |  |
| pet › Its things | ABCEIJKMNPSY[\ | 84 | 996 |  |  |  |
| pet › Its things › Bell, its own | N[ | 2 | 8 |  |  |  |
| pet › Its things › Bell, on | ABCEIJKMPSY\ | 12 | 44 |  |  |  |
| pet › Its things › Blocks, 25 leaves | ACEIJKP | 7 | 27 |  |  |  |
| pet › Its things › Blocks, its own | N | 1 | 4 |  |  |  |
| pet › Its things › Cactus, in its room | ABCEIKMPSY | 10 | 38 |  |  |  |
| pet › Its things › Cactus, its own | [ | 1 | 4 |  |  |  |
| pet › Its things › Cap, its own | N[ | 2 | 8 |  |  |  |
| pet › Its things › Cap, on | ABCEIJKMSY | 10 | 38 |  |  |  |
| pet › Its things › Checked wallpaper, 35 leaves | MPY\ | 4 | 14 |  |  |  |
| pet › Its things › Checked wallpaper, its own | [ | 1 | 4 |  |  |  |
| pet › Its things › Clock, 45 leaves | ABCEIJKMPSY | 11 | 42 |  |  |  |
| pet › Its things › Clock, its own | N[ | 2 | 8 |  |  |  |
| pet › Its things › Crown, 120 leaves | BMSY\ | 5 | 17 |  |  |  |
| pet › Its things › Crown, its own | [ | 1 | 4 |  |  |  |
| pet › Its things › Cup, 60 leaves | ABCEIJKP | 8 | 31 |  |  |  |
| pet › Its things › Cup, in its room | N | 1 | 4 |  |  |  |
| pet › Its things › Curtains, in its room | ACEIJKP | 7 | 27 |  |  |  |
| pet › Its things › Curtains, its own | N | 1 | 4 |  |  |  |
| pet › Its things › Dotted rug, in its room | ACEIJKMPSY | 10 | 38 |  |  |  |
| pet › Its things › Dotted rug, its own | N[ | 2 | 8 |  |  |  |
| pet › Its things › Dotted wallpaper, 30 leaves | BMPSY\ | 6 | 21 |  |  |  |
| pet › Its things › Dotted wallpaper, its own | [ | 1 | 4 |  |  |  |
| pet › Its things › Flower, in spring | ABCEIJKMPSY\ | 12 | 10 |  |  |  |
| pet › Its things › Flower, its own | N[ | 2 | 8 |  |  |  |
| pet › Its things › Garland of leaves, in autumn | ABCEIJKMPSY\ | 12 | 10 |  |  |  |
| pet › Its things › Garland of leaves, its own | N[ | 2 | 8 |  |  |  |
| pet › Its things › Globe, 35 leaves | ABCEIKMPSY | 10 | 38 |  |  |  |
| pet › Its things › Globe, its own | N[ | 2 | 8 |  |  |  |
| pet › Its things › Half-moon glasses, 40 leaves | ABCEIJKMPSY\ | 12 | 44 |  |  |  |
| pet › Its things › Half-moon glasses, on | N[ | 2 | 8 |  |  |  |
| pet › Its things › Kerchief, 25 leaves | ABCEIJKMSY\ | 11 | 40 |  |  |  |
| pet › Its things › Kerchief, its own | N[ | 2 | 8 |  |  |  |
| pet › Its things › Key, 35 leaves | ABCEIJKMSY\ | 11 | 40 |  |  |  |
| pet › Its things › Key, its own | N[ | 2 | 8 |  |  |  |
| pet › Its things › Kite, its own | ACEIJNP | 7 | 27 |  |  |  |
| pet › Its things › Leaves | ABCEIJKMNPSY[ | 66 | 593 |  |  |  |
| pet › Its things › Monocle, 50 leaves | ACEJKMPSY\ | 10 | 36 |  |  |  |
| pet › Its things › Monocle, its own | N[ | 2 | 8 |  |  |  |
| pet › Its things › Next page | \ | 6 | 66 |  |  |  |
| pet › Its things › Nightcap, 25 leaves | ABCEIJKMPY | 10 | 39 |  |  |  |
| pet › Its things › Nightcap, its own | N[ | 2 | 8 |  |  |  |
| pet › Its things › Party hat, 15 leaves | ACEIJKMPSY\ | 11 | 40 |  |  |  |
| pet › Its things › Party hat, its own | N[ | 2 | 8 |  |  |  |
| pet › Its things › Scarf, 25 leaves | ACEIJKMPSY\ | 11 | 40 |  |  |  |
| pet › Its things › Scarf, on | N[ | 2 | 8 |  |  |  |
| pet › Its things › Square glasses, its own | ACEIMNPY[\ | 10 | 37 |  |  |  |
| pet › Its things › Star rug, 35 leaves | ABCEIJKMPSY | 11 | 42 |  |  |  |
| pet › Its things › Star rug, in its room | N[ | 2 | 8 |  |  |  |
| pet › Its things › Starry wallpaper, 45 leaves | ABCEIJKMPSY\ | 12 | 44 |  |  |  |
| pet › Its things › Starry wallpaper, in its room | N[ | 2 | 8 |  |  |  |
| pet › Its things › Straw hat, in summer | ABCEIJKMPSY\ | 12 | 10 |  |  |  |
| pet › Its things › Straw hat, its own | N | 1 | 4 |  |  |  |
| pet › Its things › String of lights, 35 leaves | ACEIJKP | 7 | 27 |  |  |  |
| pet › Its things › String of lights, in its room | N | 1 | 4 |  |  |  |
| pet › Its things › Striped rug, 25 leaves | ACEIJKMPSY | 10 | 38 |  |  |  |
| pet › Its things › Striped rug, its own | N[ | 2 | 8 |  |  |  |
| pet › Its things › Striped wallpaper, 30 leaves | MPSY\ | 5 | 17 |  |  |  |
| pet › Its things › Striped wallpaper, its own | [ | 1 | 4 |  |  |  |
| pet › Its things › Teddy, 40 leaves | ACEP | 4 | 15 |  |  |  |
| pet › Its things › Teddy, its own | N | 1 | 4 |  |  |  |
| pet › Its things › Top hat, 60 leaves | BMSY\ | 5 | 17 |  |  |  |
| pet › Its things › Top hat, its own | [ | 1 | 4 |  |  |  |
| pet › Its things › Wavy wallpaper, 40 leaves | ABCEIJKMPSY\ | 12 | 44 |  |  |  |
| pet › Its things › Wavy wallpaper, its own | N[ | 2 | 8 |  |  |  |
| pet › Its things › Window box, in spring | ACEIKP | 6 | 5 |  |  |  |
| pet › Its things › Window box, its own | N | 1 | 4 |  |  |  |
| pet › Its things › Winged glasses, 35 leaves | ABCEIJKMPSY\ | 12 | 44 |  |  |  |
| pet › Its things › Winged glasses, its own | [ | 1 | 4 |  |  |  |
| pet › Its things › Wizard’s hat, 80 leaves | BMSY\ | 5 | 17 |  |  |  |
| pet › Its things › Wizard’s hat, on | [ | 1 | 4 |  |  |  |
| pet › Its things › Woolly hat, 20 leaves | ABCEIMPSY\ | 10 | 36 |  |  |  |
| pet › Its things › Woolly hat, its own | N[ | 2 | 8 |  |  |  |
| pet › More | MSUY[\ | 6 | 62 |  |  |  |
| pet › More › About | MUY[ | 8 | 64 |  |  |  |
| pet › More › Its book | MSUY | 8 | 34 |  |  |  |
| pet › More › Its places | MY\ | 6 | 32 |  |  |  |
| pet › Next page | W | 1 | 16 |  |  |  |
| pet › Owl | FHOQRTWX^ | 9 | 33 |  |  |  |
| pet › Owl › Choose the owl | FHOQRTWX^ | 9 | 432 |  |  |  |
| pet › Play | ABCEIJKLMNPSUVYZ[ | 26 | 146 |  |  |  |
| pet › Play › BallA run after it: fun, and tiring | CELMNPSUYZ | 10 | 147 |  |  |  |
| pet › Play › BlocksA tower to build, and to topple | [ | 1 | 12 |  |  |  |
| pet › Play › Feed | V | 2 | 22 |  |  |  |
| pet › Play › GamesPairs, catch, hide and seek, a riddle a day… | CEIJKMPUYZ | 24 | 410 |  |  |  |
| pet › Play › KiteIts favourite game | CEMPYZ | 6 | 88 |  |  |  |
| pet › Play › PeekabooA quiet game | CEJKMNPSYZ[ | 11 | 165 |  |  |  |
| pet › Play › Pick upUp in the air, and close | KZ | 2 | 30 |  |  |  |
| pet › Play › The lamp | V | 1 | 12 |  |  |  |
| pet › Play › TickleA giggle | Z | 1 | 12 |  |  |  |
| pet › Rabbit | FHOQRTWX^ | 9 | 33 |  |  |  |
| pet › Rabbit › Choose the rabbit | FHOQRTWX^ | 9 | 432 |  |  |  |
| pet › Sleep | DEJNSZ | 6 | 85 |  |  |  |
| pet › Sleep › About | EJ | 2 | 28 |  |  |  |
| pet › Sleep › Feed | DENSZ | 7 | 81 |  |  |  |
| pet › Sleep › Heal | DEJNSZ | 6 | 22 |  |  |  |
| pet › Sleep › How it is | DEJSZ | 7 | 69 | OPEN: OFF box "Close to you " 267x237: content 246x33, gaps L10 R11 T100 B104 <- top 100 vs bottom 104 |  |  |
| pet › Sleep › Its book | EJN | 3 | 18 |  |  |  |
| pet › Sleep › Its places | EN | 2 | 14 |  |  |  |
| pet › Sleep › Its things | Z | 6 | 53 |  |  |  |
| pet › Sleep › More | SZ | 2 | 19 |  |  |  |
| pet › Sleep › Pip that goes on for muc, asleep | Z | 1 | 11 |  |  |  |
| pet › Sleep › Pip, asleep | EN | 2 | 36 |  |  |  |
| pet › Sleep › Play | DEJZ | 5 | 30 |  |  |  |
| pet › Sleep › The lamp | ENSZ | 4 | 59 |  |  |  |
| pet › Sleep › Wake | J | 1 | 17 |  |  |  |
| pet › Sleep › Wash | DENSZ | 7 | 31 |  |  |  |
| pet › Sleep › What lies on the floor | ESZ | 3 | 42 |  |  |  |
| pet › Songbird | FHOQRTWX^ | 9 | 33 |  |  |  |
| pet › Songbird › Choose the songbird | FHOQRTWX^ | 9 | 432 |  |  |  |
| pet › Stroke Pip | ABCEIJLMNPY[ | 12 | 190 |  |  |  |
| pet › Stroke Pip › About | ACEIJLNP | 9 | 117 |  |  |  |
| pet › Stroke Pip › Feed | ABCEIJLMNPY[ | 17 | 258 |  |  |  |
| pet › Stroke Pip › Heal | ABCEIJLMNPY[ | 12 | 47 |  |  |  |
| pet › Stroke Pip › How it is | ABCIJMPY[ | 13 | 130 | OPEN: OFF box "Close to you " 287x237: content 267x33, gaps L10 R10 T100 B104 <- top 100 vs bottom 104; OPEN: OFF box "Close to you " 267x237: content 246x33, gaps L10 R11 T100 B104 <- top 100 vs bottom 104 |  |  |
| pet › Stroke Pip › Its book | ACEIJ | 5 | 29 |  |  |  |
| pet › Stroke Pip › Its places | ACILNP | 7 | 46 |  |  |  |
| pet › Stroke Pip › More | BMY[ | 4 | 40 |  |  |  |
| pet › Stroke Pip › Play | ABCEIJLMNPY[ | 19 | 108 |  |  |  |
| pet › Stroke Pip › Sleep | P | 1 | 17 |  |  |  |
| pet › Stroke Pip › The lamp | I | 1 | 18 |  |  |  |
| pet › Stroke Pip › Tickle Pip | BEIPY | 5 | 77 |  |  |  |
| pet › Stroke Pip › Wash | ABCEIJMNPY[ | 14 | 66 |  |  |  |
| pet › Stroke Pip › What lies on the floor | I | 1 | 18 |  |  |  |
| pet › Stroke Pip › hold Stroke Pip | I | 1 | 18 |  |  |  |
| pet › The lamp | ACLMUY[ | 7 | 101 |  |  |  |
| pet › The lamp › About | ACL | 3 | 41 |  |  |  |
| pet › The lamp › Feed | ACLMUY[ | 12 | 193 |  |  |  |
| pet › The lamp › Heal | ACLMUY | 6 | 23 |  |  |  |
| pet › The lamp › How it is | ACLMY[ | 9 | 86 | OPEN: OFF box "Close to you " 287x237: content 267x33, gaps L10 R10 T100 B104 <- top 100 vs bottom 104; OPEN: OFF box "Close to you " 267x237: content 246x33, gaps L10 R11 T100 B104 <- top 100 vs bottom 104 |  |  |
| pet › The lamp › Its book | ACL | 3 | 17 |  |  |  |
| pet › The lamp › Its places | ACL | 3 | 20 |  |  |  |
| pet › The lamp › Its things | L | 6 | 96 |  |  |  |
| pet › The lamp › More | MUY | 3 | 33 |  |  |  |
| pet › The lamp › Pip, asleep | ACMUY | 5 | 71 |  |  |  |
| pet › The lamp › Play | ACLMUY | 9 | 47 |  |  |  |
| pet › The lamp › Wake | ACMY | 4 | 60 |  |  |  |
| pet › The lamp › Wash | ACLMUY | 9 | 41 |  |  |  |
| pet › The lamp › What lies on the floor | ACLMUY | 6 | 89 |  |  |  |
| pet › Tickle Pip | ACMSU[ | 6 | 83 |  |  |  |
| pet › Tickle Pip › About | AC | 2 | 27 |  |  |  |
| pet › Tickle Pip › Feed | ACMSU[ | 11 | 178 |  |  |  |
| pet › Tickle Pip › Heal | ACMSU | 5 | 18 |  |  |  |
| pet › Tickle Pip › How it is | ACMU[ | 8 | 73 | OPEN: OFF box "Close to you " 267x237: content 246x33, gaps L10 R11 T100 B104 <- top 100 vs bottom 104 |  |  |
| pet › Tickle Pip › Its book | AC | 2 | 11 |  |  |  |
| pet › Tickle Pip › Its places | AC | 2 | 13 |  |  |  |
| pet › Tickle Pip › More | MSU[ | 4 | 42 |  |  |  |
| pet › Tickle Pip › Play | ACMS[ | 9 | 42 |  |  |  |
| pet › Tickle Pip › Wash | ACMU[ | 8 | 36 |  |  |  |
| pet › Tortoise | FHOQRTWX^ | 9 | 33 |  |  |  |
| pet › Tortoise › Choose the tortoise | FHOQRTWX^ | 9 | 432 |  |  |  |
| pet › Wash | ACDEIJKLMNPSUVYZ[ | 24 | 110 |  |  |  |
| pet › Wash › BathSoap, rinse and a towel | ACEIJLMNPSUVY | 13 | 175 |  |  |  |
| pet › Wash › Brush teethBest after a meal | ACEIMNUYZ | 9 | 136 |  |  |  |
| pet › Wash › PottySome time after a meal | CDEMPSVYZ | 9 | 130 |  |  |  |
| pet › Wash › Tidy upSomething lies on the floor | DUZ | 3 | 41 |  |  |  |
| pet › What lies on the floor | ACEJLMNPY[ | 10 | 160 |  |  |  |
| pet › What lies on the floor › About | ACEJLN | 6 | 83 |  |  |  |
| pet › What lies on the floor › Feed | ACEJMNPY[ | 13 | 210 |  |  |  |
| pet › What lies on the floor › Heal | ACEJLMNPY[ | 10 | 39 |  |  |  |
| pet › What lies on the floor › How it is | ACEJMPY[ | 11 | 112 | OPEN: OFF box "Close to you " 287x237: content 267x33, gaps L10 R10 T100 B104 <- top 100 vs bottom 104; OPEN: OFF box "Close to you " 267x237: content 246x33, gaps L10 R11 T100 B104 <- top 100 vs bottom 104 |  |  |
| pet › What lies on the floor › Its book | ACEJNP | 6 | 35 |  |  |  |
| pet › What lies on the floor › Its places | ACEJLP | 7 | 46 |  |  |  |
| pet › What lies on the floor › More | MY[ | 3 | 30 |  |  |  |
| pet › What lies on the floor › Play | ACEJMNPY[ | 15 | 84 |  |  |  |
| pet › What lies on the floor › Tickle Pip | N | 1 | 18 |  |  |  |
| pet › What lies on the floor › Wash | CEJLMPY[ | 11 | 51 |  |  |  |
| pet › What lies on the floor › hold Stroke Pip | EL | 2 | 36 |  |  |  |
| pet › hold Stroke Pip | ABCJMNPSUY[ | 11 | 159 |  |  |  |
| pet › hold Stroke Pip › About | ACJNP | 6 | 75 |  |  |  |
| pet › hold Stroke Pip › Feed | ABCJMNSUY[ | 17 | 248 |  |  |  |
| pet › hold Stroke Pip › Heal | ABCJMNPSUY | 10 | 38 |  |  |  |
| pet › hold Stroke Pip › How it is | ABCJMPUY[ | 14 | 133 | OPEN: OFF box "Close to you " 287x237: content 267x33, gaps L10 R10 T100 B104 <- top 100 vs bottom 104; OPEN: OFF box "Close to you " 267x237: content 246x33, gaps L10 R11 T100 B104 <- top 100 vs bottom 104 |  |  |
| pet › hold Stroke Pip › Its book | ACJ | 3 | 17 |  |  |  |
| pet › hold Stroke Pip › Its places | ACJN | 4 | 27 |  |  |  |
| pet › hold Stroke Pip › More | BMSUY[ | 6 | 62 |  |  |  |
| pet › hold Stroke Pip › Play | ABCJMNSUY | 15 | 78 |  |  |  |
| pet › hold Stroke Pip › Sleep | B | 1 | 12 |  |  |  |
| pet › hold Stroke Pip › Tickle Pip | J | 1 | 17 |  |  |  |
| pet › hold Stroke Pip › Wash | ABCJMNPSUY | 14 | 63 |  |  |  |
| pet › hold Stroke Pip › What lies on the floor | BS | 2 | 24 |  |  |  |

## quick

Last swept 2026-12-28 08:29 (UTC). 33 more taps were left out (the limit of taps for one app).

| Screen | Looks | Pictures | Controls measured | Fault | Mended | On the Kindle |
|---|---|---|---|---|---|---|
| quick | ABCDEFIJKLMNOPQRSTUVWXYZ[\^_`a | 44 | 511 |  |  |  |
| quick › 2 notifications, 2 new | BD_` | 4 | 44 |  |  |  |
| quick › 2 notifications, 2 new › Clear all | BD_` | 4 | 12 |  |  |  |
| quick › 2 notifications, 2 new › Finish the lock screen that goes on for much longe | _ | 3 | 29 |  |  |  |
| quick › 2 notifications, 2 new › Finish the lock screenOverdue · 3 days | B | 3 | 38 |  |  |  |
| quick › 2 notifications, 2 new › Notification settings | B` | 10 | 90 |  |  |  |
| quick › 2 notifications, 2 new › Options | BD_` | 4 | 26 |  |  |  |
| quick › 2 notifications, 2 new › Read 30 pagesDue today | B | 3 | 34 |  |  |  |
| quick › 20 notifications, 20 new | a | 6 | 74 |  |  |  |
| quick › 20 notifications, 20 new › Clear all | a | 1 | 3 |  |  |  |
| quick › 20 notifications, 20 new › Notification settings | a | 4 | 31 |  |  |  |
| quick › 20 notifications, 20 new › Read 30 pages 14Due today | a | 3 | 26 |  |  |  |
| quick › Battery | ABCDEFIJKLMNOPQRSTUWXYZ[\^ | 60 | 639 |  |  |  |
| quick › Battery › Less | BCEFIJKLMOQRTUWXYZ[\^ | 28 | 308 |  |  |  |
| quick › Battery › More | BCEFIJKLMOQRTUWXYZ[\^ | 28 | 308 |  |  |  |
| quick › Battery › Next page | LW\ | 4 | 54 |  |  |  |
| quick › Battery › Stop the sunrise | P | 2 | 24 |  |  |  |
| quick › Battery › Turn Wi‑Fi back onWhen you use the Kindle again | ADEK[\^ | 13 | 149 |  |  |  |
| quick › Battery › Turn Wi‑Fi off when idleUntouched for the time bel | CDN\ | 8 | 98 |  |  |  |
| quick › Contrast | BCFJMORSTUVWY[\ | 23 | 259 |  |  |  |
| quick › Contrast › 2 notifications, 2 new | C | 1 | 14 |  |  |  |
| quick › Contrast › 20 notifications, 20 new | [ | 6 | 74 |  |  |  |
| quick › Contrast › Battery | COTV | 9 | 99 |  |  |  |
| quick › Contrast › Contrast | BCJMOSTUW[\ | 17 | 195 |  |  |  |
| quick › Contrast › Dark | BCFJORTUVWY[ | 17 | 190 |  |  |  |
| quick › Contrast › Kindle UI | CFJMORSTUVWY[\ | 14 | 42 | OPEN: OFF box "Leave KindleOS?" 916x94: content 356x32, gaps L280 R280 T29 B33 <- top 29 vs bottom 33 |  |  |
| quick › Contrast › Lock | CFJMORSTUVWY[\ | 14 | 0 |  |  |  |
| quick › Contrast › Next page | \ | 1 | 11 |  |  |  |
| quick › Contrast › Previous page | \ | 2 | 20 |  |  |  |
| quick › Contrast › Refresh | CFJMORSTUVWY[\ | 63 | 646 |  |  |  |
| quick › Contrast › Screenshot | CJOSTUVWY\ | 46 | 483 |  |  |  |
| quick › Contrast › Settings | BCFJMORSTUVWY[\ | 77 | 1288 | OPEN: its own words cut short: "Appearance"; OPEN: an explanation cut short: "Appearance" |  |  |
| quick › Contrast › Stay on top | BCFJMORSTUVWY[\ | 23 | 191 |  |  |  |
| quick › Contrast › Today | CFMTVW\ | 31 | 448 |  |  |  |
| quick › Contrast › Wi-Fi | CFJMORSTUVWY[\ | 21 | 243 |  |  |  |
| quick › Contrast › Wi-Fi saver | CFJMRSUVWY[\ | 19 | 170 |  |  |  |
| quick › Dark | BEIJKLNPSUXYZ^ | 21 | 225 |  |  |  |
| quick › Dark › 2 notifications, 2 new | B | 1 | 11 |  |  |  |
| quick › Dark › Battery | BJLNPSYZ | 19 | 190 |  |  |  |
| quick › Dark › Contrast | EIKLNUYZ^ | 13 | 157 |  |  |  |
| quick › Dark › Dark | JLNPUZ^ | 10 | 122 |  |  |  |
| quick › Dark › Kindle UI | BIJKLNPSUZ^ | 11 | 33 |  |  |  |
| quick › Dark › Lock | EINSUYZ^ | 8 | 0 |  |  |  |
| quick › Dark › Refresh | EIKLNSUYZ^ | 45 | 443 |  |  |  |
| quick › Dark › Screenshot | EIJLNYZ^ | 33 | 366 |  |  |  |
| quick › Dark › Settings | BEIJKLNPSUXYZ^ | 68 | 1121 |  |  |  |
| quick › Dark › Stay on top | BEIJLNSUXYZ^ | 19 | 144 |  |  |  |
| quick › Dark › Today | EIJKNSYZ | 40 | 636 |  |  |  |
| quick › Dark › Wi-Fi | EIJKLNYZ | 10 | 125 |  |  |  |
| quick › Dark › Wi-Fi saver | EIJLNPSUYZ^ | 16 | 150 |  |  |  |
| quick › Kindle UI | ABCDEFIJKLMNOPQRSTUVWXYZ[\^ | 27 | 81 | OPEN: OFF box "Leave KindleOS?" 916x94: content 356x32, gaps L280 R280 T29 B33 <- top 29 vs bottom 33 |  |  |
| quick › Kindle UI › Cancel | ABCDEFJKLMNORSTUVWXYZ[^ | 99 | 1051 |  |  |  |
| quick › Kindle UI › Leave | ABCDEFJKLMNOPQRSTUVWXYZ[^ | 53 | 403 |  |  |  |
| quick › Lock | ABCDEFIJKLMNOQRSTUVWXYZ\^ | 25 | 0 |  |  |  |
| quick › Next page | \` | 2 | 18 |  |  |  |
| quick › Next page › Kindle UI | \ | 1 | 3 |  |  |  |
| quick › Next page › Previous page | \` | 4 | 37 |  |  |  |
| quick › Next page › Screenshot | \ | 6 | 66 |  |  |  |
| quick › Next page › Settings | \ | 6 | 79 |  |  |  |
| quick › Next page › Stay on top | \ | 1 | 8 |  |  |  |
| quick › Previous page | \ | 2 | 21 |  |  |  |
| quick › Previous page › 2 notifications, 2 new | \ | 1 | 10 |  |  |  |
| quick › Previous page › Dark | \ | 2 | 19 |  |  |  |
| quick › Previous page › Kindle UI | \ | 1 | 3 |  |  |  |
| quick › Previous page › Lock | \ | 1 | 0 |  |  |  |
| quick › Previous page › Next page | \ | 1 | 11 |  |  |  |
| quick › Previous page › Refresh | \ | 6 | 66 |  |  |  |
| quick › Previous page › Screenshot | \ | 6 | 66 |  |  |  |
| quick › Previous page › Stay on top | \ | 2 | 17 |  |  |  |
| quick › Previous page › Today | \ | 6 | 82 |  |  |  |
| quick › Previous page › Wi-Fi | \ | 2 | 20 |  |  |  |
| quick › Refresh | ABCDEFIJLMNOPQRSTUWXYZ[\^ | 105 | 1180 |  |  |  |
| quick › Refresh › All | ABCDEFIJLMNOQRSTUWXYZ[\^ | 34 | 643 |  |  |  |
| quick › Refresh › Athens5° Clear12° / 5° | DEFLMNX | 22 | 997 | OPEN: OFF box "Sat 2" 143x147: content 122x38, gaps L10 R11 T56 B52 <- top 56 vs bottom 52; measured off, but right: Measured in the picture (Weather, the week at 140 % with larger targets, 28 Dec evening): between its row's dividing lines the ink of Sun 3 has 54 px above and 53 below, as the rows o |  |  |
| quick › Refresh › Athens5° Partly cloudy12° / 5° | ACI | 9 | 492 |  |  |  |
| quick › Refresh › Athens6° Clear13° / 5° | JOQRSTUW^ | 26 | 1076 | measured off, but right: Measured in the picture (Weather, the week at 140 % with larger targets, 28 Dec evening): between its row's dividing lines the ink of Sun 3 has 54 px above and 53 below, as the rows over it (54 and 54, 55 and 54, 55 and 53, 54 and 53); the measuring took the label's own cell |  |  |
| quick › Refresh › Athens7° Overcast13° / 5° | YZ[\ | 17 | 477 | measured off, but right: Measured in the picture (Weather, the week at 140 % with larger targets, 28 Dec evening): between its row's dividing lines the ink of Sun 3 has 54 px above and 53 below, as the rows over it (54 and 54, 55 and 54, 55 and 53, 54 and 53); the measuring took the label's own cell |  |  |
| quick › Refresh › Athens9° Overcast13° / 5° | B | 4 | 120 |  |  |  |
| quick › Refresh › Browser | ABCDEFIJLMOQRSTWXY[\^ | 28 | 370 |  |  |  |
| quick › Refresh › Calculator | ABCDEFIJLMOQRSTUWXYZ[\^ | 23 | 791 |  |  |  |
| quick › Refresh › Calendar | CDILOQUWXY[^ | 30 | 559 | measured off, but right: a heading at the left margin that can be tapped, not a box: its room is the same above and below |  |  |
| quick › Refresh › CalendarFree dayNo events | T | 2 | 51 |  |  |  |
| quick › Refresh › CalendarFree dayNo upcoming events | FORWX^ | 12 | 275 | measured off, but right: a heading at the left margin that can be tapped, not a box: its room is the same above and below |  |  |
| quick › Refresh › Claude | ABCDEFIJLMNOQRSTUWXY[\^ | 63 | 811 |  |  |  |
| quick › Refresh › Clock | ABCDEFIJLMNOQRSTUWXYZ[\^ | 34 | 469 | OPEN: OFF centred words "07:11" 954x403: content 852x281, gaps L48 R54 T63 B59 <- left 48 vs right 54 |  |  |
| quick › Refresh › Companion | ABCDEFIJLMNOQRSTUWXY[\^ | 35 | 419 |  |  |  |
| quick › Refresh › Cooking | ABCDEFIJLMNOQRSTUWXY[\^ | 35 | 474 |  |  |  |
| quick › Refresh › Dictionary | BCDEFIJLMNOQRSTUWX[\^ | 38 | 546 |  |  |  |
| quick › Refresh › Files | ABCDEFIJLMNORTWXY[\^ | 20 | 212 |  |  |  |
| quick › Refresh › Flashcards | ABCDEFIJLMNOQRSTUWY[\^ | 47 | 727 |  |  |  |
| quick › Refresh › Focus | ABCDEFIJLMNOQRSTUWXY[\^ | 42 | 1059 |  |  |  |
| quick › Refresh › Gemini | ABCDEFIJLMNOQRSTUWXY[\^ | 49 | 829 |  |  |  |
| quick › Refresh › Habits | ABCDEFIJLMNORSTUWXY[\^ | 40 | 525 |  |  |  |
| quick › Refresh › Highlights | ACDEFIJLNORTW | 21 | 327 |  |  |  |
| quick › Refresh › Journal | ABCDEFIJLMNOQRSTUWXY[\^ | 49 | 490 |  |  |  |
| quick › Refresh › Library | ABCDEFIJLMNOQRSTUWXY[\^ | 42 | 728 | measured off, but right: a fact of its own, whole on its line; the dot stays with the one before it (ui.line) |  |  |
| quick › Refresh › News | ABCDEFIJLMNOQRSTUWXY\^ | 42 | 488 | measured off, but right: Mono: the point at the widest line's end is as wide as an m and leaves white after itself; the block itself is centred (picture read 28 Dec) |  |  |
| quick › Refresh › Next page | LW\ | 10 | 154 |  |  |  |
| quick › Refresh › Notes | ABCDEFIJLMNOPQRSTUWXYZ[\^ | 45 | 655 |  |  |  |
| quick › Refresh › Previous page | LW\ | 12 | 200 |  |  |  |
| quick › Refresh › Receive | ACDEFIJLNRTW | 12 | 141 |  |  |  |
| quick › Refresh › Self-test | ACDEIJLOQRTW | 64 | 998 |  |  |  |
| quick › Refresh › Settings | ENT | 12 | 294 |  |  |  |
| quick › Refresh › Sketch | ABCDEFIJLMNOQRSTUWXYZ[\^ | 36 | 399 |  |  |  |
| quick › Refresh › Stop the sunrise | P | 3 | 52 |  |  |  |
| quick › Refresh › Store | ACDEIJLOQRTW | 36 | 774 |  |  |  |
| quick › Refresh › Tasks5 open2 due · Finish the lock screen | ABCDEIJLMSUY\ | 19 | 370 | measured off, but right: a fact of its own, whole on its line; the dot stays with the one before it (ui.line) |  |  |
| quick › Refresh › Tasks5 open2 due · Finish the lock screen that goe | Z | 2 | 31 |  |  |  |
| quick › Refresh › Tasks50 open20 due · Finish the lock screen 1 | N[ | 12 | 299 |  |  |  |
| quick › Refresh › TasksAll doneNothing to do | FOQRTWX^ | 10 | 122 |  |  |  |
| quick › Refresh › To-Do | ADIJNOPRWXZ[^ | 26 | 533 |  |  |  |
| quick › Refresh › Today | AEFIJOQT | 28 | 516 |  |  |  |
| quick › Refresh › TodayTeam standup 109:30 | N[ | 11 | 220 |  |  |  |
| quick › Refresh › TodayTeam standup that goes on for much longer tha | Z | 3 | 42 |  |  |  |
| quick › Refresh › TodayTeam standup09:30 | ABCDEIJLMSUY\ | 31 | 533 |  |  |  |
| quick › Refresh › Wall | ABCDEFIJLMNOQRSTUWXY[\^ | 47 | 98 | OPEN: OFF box "Updated 06:33" 313x165: content 291x33, gaps L12 R10 T64 B68 <- top 64 vs bottom 68 |  |  |
| quick › Refresh › Wallet | ABCDEFIJLMNORSTUWXY[\^ | 39 | 552 |  |  |  |
| quick › Refresh › Weather | ABCEJLMNOQTX[ | 40 | 1774 | OPEN: OFF box "Sat 2" 143x147: content 122x38, gaps L10 R11 T56 B52 <- top 56 vs bottom 52; measured off, but right: Measured in the picture (Weather, the week at 140 % with larger targets, 28 Dec evening): between its row's dividing lines the ink of Sun 3 has 54 px above and 53 below, as the rows o |  |  |
| quick › Refresh › Wikipedia | ABDEFIJLMNQRSTUWXY[\^ | 59 | 850 |  |  |  |
| quick › Refresh › Your computer | ABCDEFIJLMNOQRSTUWXY[\^ | 49 | 763 |  |  |  |
| quick › Refresh › hold Athens5° Clear12° / 5° | DEFLMNX | 7 | 66 |  |  |  |
| quick › Refresh › hold Athens5° Partly cloudy12° / 5° | ACI | 3 | 29 |  |  |  |
| quick › Refresh › hold Athens6° Clear13° / 5° | JOQRSTUW^ | 9 | 84 |  |  |  |
| quick › Refresh › hold Athens7° Overcast13° / 5° | YZ[\ | 4 | 36 |  |  |  |
| quick › Refresh › hold Athens9° Overcast13° / 5° | B | 1 | 10 |  |  |  |
| quick › Refresh › hold Clock | ABCDEFIJLMNOQRSTUWXYZ[\^ | 24 | 132 | measured off, but right: the icon and the two lines beside it have the same middle (1062 and 1062 on the picture of 28 Dec), as in the rows of Change widget; the box measured is taller below |  |  |
| quick › Refresh › hold Companion | ABCDEFIJLMNQRSTUWXY[\^ | 22 | 121 | measured off, but right: the icon and the two lines beside it have the same middle (1062 and 1062 on the picture of 28 Dec), as in the rows of Change widget; the box measured is taller below |  |  |
| quick › Refresh › hold Cooking | BMSUXY\^ | 8 | 44 | measured off, but right: the icon and the two lines beside it have the same middle (1062 and 1062 on the picture of 28 Dec), as in the rows of Change widget; the box measured is taller below |  |  |
| quick › Refresh › hold Files | BMSUXY[\^ | 9 | 50 | measured off, but right: the icon and the two lines beside it have the same middle (1062 and 1062 on the picture of 28 Dec), as in the rows of Change widget; the box measured is taller below |  |  |
| quick › Refresh › hold News | ACDEFIJLNOQRTW\ | 15 | 79 | measured off, but right: the icon and the two lines beside it have the same middle (1062 and 1062 on the picture of 28 Dec), as in the rows of Change widget; the box measured is taller below |  |  |
| quick › Refresh › hold Sketch | BMSUXZ[\^ | 9 | 50 | measured off, but right: the icon and the two lines beside it have the same middle (1062 and 1062 on the picture of 28 Dec), as in the rows of Change widget; the box measured is taller below |  |  |
| quick › Screenshot | ADEIKMNOSVXZ[^ | 64 | 601 |  |  |  |
| quick › Screenshot › All | ADEIKMNOSVXZ[^ | 21 | 305 |  |  |  |
| quick › Screenshot › Athens5° Clear12° / 5° | EKNX | 13 | 508 | OPEN: OFF box "Sat 2" 143x147: content 122x38, gaps L10 R11 T56 B52 <- top 56 vs bottom 52 |  |  |
| quick › Screenshot › Athens5° Partly cloudy12° / 5° | AIV | 10 | 384 |  |  |  |
| quick › Screenshot › Athens6° Clear13° / 5° | OS^ | 10 | 328 | measured off, but right: Measured in the picture (Weather, the week at 140 % with larger targets, 28 Dec evening): between its row's dividing lines the ink of Sun 3 has 54 px above and 53 below, as the rows over it (54 and 54, 55 and 54, 55 and 53, 54 and 53); the measuring took the label's own cell |  |  |
| quick › Screenshot › Athens7° Overcast13° / 5° | Z[ | 8 | 213 | measured off, but right: Measured in the picture (Weather, the week at 140 % with larger targets, 28 Dec evening): between its row's dividing lines the ink of Sun 3 has 54 px above and 53 below, as the rows over it (54 and 54, 55 and 54, 55 and 53, 54 and 53); the measuring took the label's own cell |  |  |
| quick › Screenshot › Browser | DIKO[ | 6 | 89 |  |  |  |
| quick › Screenshot › Calculator | AIKMNOXZ[^ | 10 | 256 |  |  |  |
| quick › Screenshot › Calendar | AKMNX[ | 20 | 374 |  |  |  |
| quick › Screenshot › CalendarFree dayNo upcoming events | O | 2 | 49 |  |  |  |
| quick › Screenshot › Claude | AIKMSVX[^ | 28 | 250 |  |  |  |
| quick › Screenshot › Clock | ADEIKMNOVXZ[ | 17 | 227 |  |  |  |
| quick › Screenshot › Companion | ADIKOX | 9 | 91 |  |  |  |
| quick › Screenshot › Cooking | KOVZ | 4 | 46 |  |  |  |
| quick › Screenshot › Dictionary | DIKOV | 6 | 82 |  |  |  |
| quick › Screenshot › Files | AKOSVZ[^ | 8 | 76 |  |  |  |
| quick › Screenshot › Flashcards | DIKNO | 14 | 272 |  |  |  |
| quick › Screenshot › Focus | DKMNO | 9 | 218 |  |  |  |
| quick › Screenshot › Gemini | AIKMSVX^ | 15 | 185 |  |  |  |
| quick › Screenshot › Habits | DIKMO | 6 | 78 |  |  |  |
| quick › Screenshot › Highlights | DIKNO | 9 | 138 |  |  |  |
| quick › Screenshot › Journal | DKMOSV | 12 | 114 |  |  |  |
| quick › Screenshot › Library | ADIKMNOSX[^ | 22 | 353 |  |  |  |
| quick › Screenshot › News | DNOS | 12 | 136 |  |  |  |
| quick › Screenshot › Notes | ADIKOVXZ | 11 | 149 |  |  |  |
| quick › Screenshot › Receive | DIKNO | 5 | 59 |  |  |  |
| quick › Screenshot › Self-test | DKNO | 16 | 241 |  |  |  |
| quick › Screenshot › Settings | IKO | 12 | 284 |  |  |  |
| quick › Screenshot › Sketch | ADIKMNOSX^ | 17 | 199 |  |  |  |
| quick › Screenshot › Store | DIKN | 12 | 247 |  |  |  |
| quick › Screenshot › Tasks5 open2 due · Finish the lock screen | ADEIMV | 8 | 154 |  |  |  |
| quick › Screenshot › Tasks5 open2 due · Finish the lock screen that goe | KZ | 3 | 53 |  |  |  |
| quick › Screenshot › Tasks50 open20 due · Finish the lock screen 1 | N | 6 | 189 |  |  |  |
| quick › Screenshot › TasksAll doneNothing to do | X | 2 | 18 |  |  |  |
| quick › Screenshot › To-Do | IKV[ | 10 | 102 |  |  |  |
| quick › Screenshot › Today | DIKNO | 21 | 424 |  |  |  |
| quick › Screenshot › TodayTeam standup 109:30 | N[ | 11 | 220 |  |  |  |
| quick › Screenshot › TodayTeam standup that goes on for much longer tha | KZ | 5 | 83 |  |  |  |
| quick › Screenshot › TodayTeam standup09:30 | ADEMV | 12 | 207 | measured off, but right: a heading at the left margin that can be tapped, not a box: its room is the same above and below |  |  |
| quick › Screenshot › Wall | DIKNO | 9 | 18 |  |  |  |
| quick › Screenshot › Wallet | DIKMOS | 8 | 100 |  |  |  |
| quick › Screenshot › Weather | AIKMO^ | 19 | 735 | measured off, but right: Measured in the picture (Weather, the week at 140 % with larger targets, 28 Dec evening): between its row's dividing lines the ink of Sun 3 has 54 px above and 53 below, as the rows over it (54 and 54, 55 and 54, 55 and 53, 54 and 53); the measuring took the label's own cell |  |  |
| quick › Screenshot › Wikipedia | DIOZ | 9 | 130 |  |  |  |
| quick › Screenshot › Your computer | AIKSVZ^ | 18 | 186 |  |  |  |
| quick › Screenshot › hold Athens5° Clear12° / 5° | EKMNX | 5 | 50 |  |  |  |
| quick › Screenshot › hold Athens5° Partly cloudy12° / 5° | AIV | 3 | 30 |  |  |  |
| quick › Screenshot › hold Athens6° Clear13° / 5° | OS^ | 3 | 28 |  |  |  |
| quick › Screenshot › hold Athens7° Overcast13° / 5° | Z[ | 2 | 20 |  |  |  |
| quick › Screenshot › hold Clock | ADEIKMNOVXZ | 11 | 65 |  |  |  |
| quick › Screenshot › hold Companion | DIKO[ | 5 | 29 |  |  |  |
| quick › Screenshot › hold Files | MXZ[^ | 5 | 30 |  |  |  |
| quick › Screenshot › hold News | DINO | 4 | 23 |  |  |  |
| quick › Screenshot › hold Sketch | MSXZ[^ | 6 | 35 |  |  |  |
| quick › Settings | ABCDEFIJKLMNOPQRSTUVWXYZ[\^ | 129 | 2319 |  |  |  |
| quick › Settings › AI assistants | ABCEFJKLNRTUVWXYZ^ | 50 | 567 |  |  |  |
| quick › Settings › About | ACEFKLNRTW | 20 | 430 |  |  |  |
| quick › Settings › Accessibility100% | ACDEFKLNORTW | 12 | 192 |  |  |  |
| quick › Settings › Accessibility100% · Left hand | J | 1 | 15 |  |  |  |
| quick › Settings › Accessibility140% | BUVXYZ[\^ | 19 | 160 |  |  |  |
| quick › Settings › Advanced | ACEFKLNQRTW | 22 | 348 |  |  |  |
| quick › Settings › App lockOff | ABCEFJKLNQRTUVWYZ^ | 21 | 221 |  |  |  |
| quick › Settings › AppearanceHigh contrast | TY | 3 | 38 |  |  |  |
| quick › Settings › AppearanceInk (dark) | CO | 2 | 32 |  |  |  |
| quick › Settings › AppearancePaper | ABDEFJKLMNQRUVWXZ[\^ | 28 | 367 |  |  |  |
| quick › Settings › Backup & restoreDaily | ACEFJKLNQRTUVWYZ | 21 | 257 |  |  |  |
| quick › Settings › Battery87% | V | 3 | 24 |  |  |  |
| quick › Settings › Companion6 places | ABCEFJKLNQRTUVWXYZ^ | 72 | 702 |  |  |  |
| quick › Settings › Date & time24-hour | ABCEFJKLNQRTUVWXYZ^ | 26 | 277 |  |  |  |
| quick › Settings › Display & refreshClean every 12 | ABCEFJKLNQRTUVWXYZ[\^ | 52 | 738 |  |  |  |
| quick › Settings › Home screen | ABCDEFJKLNOQRTUVWXYZ[\^ | 95 | 2317 |  |  |  |
| quick › Settings › KeyboardQWERTY | ABCDEFJKLNOQRTUVWXYZ[\^ | 56 | 595 |  |  |  |
| quick › Settings › Kids profileNot set up | ABCEFJKLNQRTUVWYZ^ | 84 | 1769 |  |  |  |
| quick › Settings › Known Kindles | ABCEFJKLNQRTUVWYZ^ | 23 | 208 |  |  |  |
| quick › Settings › Lock screenTab | ABCEFJKLNQRTUVWXYZ[\^ | 101 | 1359 |  |  |  |
| quick › Settings › Manage apps | ABCEFJKLNQRTUVWYZ^ | 86 | 1572 |  |  |  |
| quick › Settings › Manual | ACEFKLNQRTW | 66 | 2143 |  |  |  |
| quick › Settings › Markdown folderOff | ACEFJKLNQRTUVWYZ | 36 | 432 |  |  |  |
| quick › Settings › Name & device | ABCDEFJKLMNOQRTUVWXYZ[\^ | 24 | 176 |  |  |  |
| quick › Settings › Next page | LW\ | 14 | 312 |  |  |  |
| quick › Settings › Night lightOff | ABCEFJKLNQRTUVWXYZ^ | 27 | 330 |  |  |  |
| quick › Settings › NotificationsAll on | ACEFJKLNQRTUVWYZ | 42 | 549 |  |  |  |
| quick › Settings › Previous page | \ | 6 | 79 |  |  |  |
| quick › Settings › Recently deleted2 items | ACEKLNVY | 9 | 104 |  |  |  |
| quick › Settings › Recently deletedEmpty | FQRTW | 5 | 55 |  |  |  |
| quick › Settings › Stop the sunrise | P | 5 | 102 |  |  |  |
| quick › Settings › Store | ABCEFJKLNQRTUVWYZ^ | 19 | 162 |  |  |  |
| quick › Settings › Support | ACEFKLNQRTW | 11 | 165 |  |  |  |
| quick › Settings › Weather & locationAthens | ABCEFJKLNQRTUVWXYZ^ | 19 | 200 | measured off, but right: Mono's ° is lower on the page than in the measuring: °C, km/h beside it, on the same line, is even |  |  |
| quick › Settings › Wi‑FiOffline | ABFN | 5 | 59 |  |  |  |
| quick › Settings › Wi‑FiSimulator | CKQRTUW | 8 | 98 |  |  |  |
| quick › Stay on top | ABCDEFIJKLMNOPQRSTUVWXYZ[\^ | 38 | 334 |  |  |  |
| quick › Stay on top › 2 notifications, 2 new | BJP\ | 4 | 39 |  |  |  |
| quick › Stay on top › Battery | ABCDEFIJKMOPQRUVXYZ^ | 46 | 459 |  |  |  |
| quick › Stay on top › Contrast | ALMNOQRSVWZ[ | 12 | 115 |  |  |  |
| quick › Stay on top › Dark | ABDEJKLMNOPRSTVWYZ[\^ | 30 | 264 |  |  |  |
| quick › Stay on top › Kindle UI | ABCDEFIJKMNOPRSTUVXYZ[ | 22 | 64 | OPEN: OFF box "Leave KindleOS?" 916x94: content 356x32, gaps L280 R280 T29 B33 <- top 29 vs bottom 33 |  |  |
| quick › Stay on top › Lock | ABCDEFIJKLMNOPQRSUVWXYZ[^ | 25 | 0 |  |  |  |
| quick › Stay on top › Next page | \ | 1 | 8 |  |  |  |
| quick › Stay on top › Previous page | \ | 2 | 14 |  |  |  |
| quick › Stay on top › Refresh | ABCDEFIJKLNOPQRTUWXYZ[^ | 88 | 993 |  |  |  |
| quick › Stay on top › Screenshot | ABDIJKLMPQSTUVXYZ[\^ | 93 | 809 |  |  |  |
| quick › Stay on top › Settings | ABCDEFIJKNOPQRSTUVXY[^ | 101 | 1765 |  |  |  |
| quick › Stay on top › Stay on top | ABCDEFIJKLMNOPQRSTUVWXYZ\^ | 35 | 381 |  |  |  |
| quick › Stay on top › Today | ABCDEFJKMNOPRSTUVXYZ[\^ | 106 | 1480 | measured off, but right: a fact of its own, whole on its line; the dot stays with the one before it (ui.line) |  |  |
| quick › Stay on top › Wi-Fi | ABCDEFIJKLMNOPQRUVXYZ[\^ | 34 | 306 |  |  |  |
| quick › Stay on top › Wi-Fi saver | ABCDEFIJKLMNOQRSUVXYZ[\^ | 35 | 357 |  |  |  |
| quick › Today | ABCDEFIJKLMNOPQRSTUVWXYZ[\^ | 120 | 1779 | measured off, but right: a fact of its own, whole on its line; the dot stays with the one before it (ui.line) |  |  |
| quick › Today › !! Finish the lock screen that goes on for much lo | KZ | 5 | 75 |  |  |  |
| quick › Today › !! Finish the lock screenOverdue since 25 Dec · Wo | ABCDEIJLMSUV\ | 33 | 526 |  |  |  |
| quick › Today › 50 min2 sessions todayStart | BCDEJKMUVZ\ | 25 | 589 |  |  |  |
| quick › Today › 5° ClearAthens · 12° / 5° | DEFK | 11 | 577 |  |  |  |
| quick › Today › 5° Partly cloudyAthens · 12° / 5° | ACV | 10 | 439 |  |  |  |
| quick › Today › 6° ClearAthens · 13° / 5° | U | 4 | 113 |  |  |  |
| quick › Today › 7° OvercastAthens · 13° / 5° | YZ[ | 12 | 337 | measured off, but right: Measured in the picture (Weather, the week at 140 % with larger targets, 28 Dec evening): between its row's dividing lines the ink of Sun 3 has 54 px above and 53 below, as the rows over it (54 and 54, 55 and 54, 55 and 53, 54 and 53); the measuring took the label's own cell |  |  |
| quick › Today › Add | ACE | 12 | 236 |  |  |  |
| quick › Today › Add: buy milk, or dentist friday 10:00 | ACEFIJKLNORTW | 69 | 3763 |  |  |  |
| quick › Today › Buy coffee beans that goes on for much longer than | K | 2 | 44 |  |  |  |
| quick › Today › Buy coffee beansErrands | ABDEIJMY\ | 23 | 369 |  |  |  |
| quick › Today › Clean the bicycle that goes on for much longer tha | KZ | 5 | 75 |  |  |  |
| quick › Today › Clean the bicyclePersonal | ABCDEIJLMSUV\ | 33 | 526 |  |  |  |
| quick › Today › Dentist friday 10:00 | BDMQSUVXYZ[\^ | 76 | 3846 | measured off, but right: a fact of its own, whole on its line; the dot stays with the one before it (ui.line) |  |  |
| quick › Today › Dinner with Maria 1020:00 – 22:00 · The old harbou | [ | 1 | 8 |  |  |  |
| quick › Today › Dinner with Maria 1420:00 – 22:00 · The old harbou | [ | 1 | 8 |  |  |  |
| quick › Today › Dinner with Maria 1820:00 – 22:00 · The old harbou | [ | 1 | 8 |  |  |  |
| quick › Today › Dinner with Maria 220:00 – 22:00 · The old harbour | [ | 1 | 8 |  |  |  |
| quick › Today › Dinner with Maria that goes on for much longer tha | Z | 2 | 14 |  |  |  |
| quick › Today › Dinner with Maria20:00 – 22:00 · The old harbour | ABCDEIJLMUV\ | 12 | 123 |  |  |  |
| quick › Today › Next page | LW\ | 11 | 193 |  |  |  |
| quick › Today › No focus yet25 minutes eachStart | X | 2 | 43 |  |  |  |
| quick › Today › No focus yetA session is 25 minutesStart | QW | 2 | 60 |  |  |  |
| quick › Today › No habits yet | FQX^ | 6 | 72 |  |  |  |
| quick › Today › Not written yetWhat would make tomorrow a little b | T^ | 4 | 38 |  |  |  |
| quick › Today › Nothing due today | FT | 2 | 28 |  |  |  |
| quick › Today › Nothing scheduled today | Q | 2 | 54 |  |  |  |
| quick › Today › Pip that goes on for muc waits to see what you do | Z | 1 | 4 |  |  |  |
| quick › Today › Pip waits to see what you do next.Day 13 together | AEIJMSUV\ | 9 | 123 |  |  |  |
| quick › Today › Pip waits to see what you do next.Day 501 together | [ | 1 | 4 |  |  |  |
| quick › Today › Read 20 minutes that goes on for much longer than | KZ | 3 | 35 |  |  |  |
| quick › Today › Read 20 minutes6-day streak | ACEJLMVY | 11 | 134 |  |  |  |
| quick › Today › Read 30 pages that goes on for much longer than an | KZ | 5 | 69 |  |  |  |
| quick › Today › Read 30 pagesToday · Every day · Personal | ABCDEIJLMSUVY\ | 36 | 517 |  |  |  |
| quick › Today › Review 5 highlights5 new · about 2 minutes | ABCDEJKLMSUVYZ | 14 | 140 |  |  |  |
| quick › Today › Start | ADKRSVY | 14 | 345 |  |  |  |
| quick › Today › Stop the sunrise | P | 4 | 71 |  |  |  |
| quick › Today › Team standup 109:30 – 10:00 | [ | 1 | 8 |  |  |  |
| quick › Today › Team standup 1309:30 – 10:00 | [ | 1 | 8 |  |  |  |
| quick › Today › Team standup 1709:30 – 10:00 | [ | 1 | 8 |  |  |  |
| quick › Today › Team standup that goes on for much longer than any | Z | 2 | 16 |  |  |  |
| quick › Today › Team standup09:30 – 10:00 | ABCDEILMSUVY\ | 13 | 129 |  |  |  |
| quick › Today › The Left Hand of Darkness55% · about 22 days left | ABCDEFJKLMOQRSTUVWXZ^ | 21 | 40 |  |  |  |
| quick › Today › Walk2-day streak | CIM | 4 | 50 |  |  |  |
| quick › Today › Water that goes on for much longer than anybody wo | KZ | 3 | 35 |  |  |  |
| quick › Today › Water4-day streak | JV | 3 | 34 |  |  |  |
| quick › Today › Week in review | ABCDEFIJKLMNOQRSTUVWXYZ[\^ | 94 | 1610 |  |  |  |
| quick › Today › Written · GoodUp early. Wrote for an hour before t | ABCLVYZ\ | 18 | 170 |  |  |  |
| quick › Today › Your week in review0 tasks done | FWX | 7 | 157 |  |  |  |
| quick › Today › Your week in review0 tasks done · 2 h 5 min of foc | AEJKMVZ[\ | 39 | 562 |  |  |  |
| quick › Wi-Fi | ABDEFIJKLMOPQRSTUWXYZ[\^ | 34 | 410 |  |  |  |
| quick › Wi-Fi saver | ABCDEFIJKLMNOPQRSTUVWXYZ[\^ | 38 | 381 |  |  |  |
| quick › Wi-Fi saver › 2 notifications, 2 new | BIPU | 4 | 38 |  |  |  |
| quick › Wi-Fi saver › Battery | ABCDEFIKLMNOPQRSTUVWY[^ | 53 | 557 |  |  |  |
| quick › Wi-Fi saver › Contrast | ABDFLMNORUVWXY | 20 | 197 |  |  |  |
| quick › Wi-Fi saver › Dark | ACDIKLPRSTVWYZ[ | 20 | 203 |  |  |  |
| quick › Wi-Fi saver › Kindle UI | ACDEFIKLMNOPQSTUVWXYZ[^ | 23 | 69 |  |  |  |
| quick › Wi-Fi saver › Lock | ABCDEFIJKLMNPQRSTUVWXYZ[^ | 25 | 0 |  |  |  |
| quick › Wi-Fi saver › Next page | \ | 1 | 8 |  |  |  |
| quick › Wi-Fi saver › Refresh | ABCDFIJKLMNOPQRSTVWXYZ[^ | 97 | 990 |  |  |  |
| quick › Wi-Fi saver › Screenshot | ABDEILMNOPQTUVWY\ | 67 | 747 |  |  |  |
| quick › Wi-Fi saver › Settings | ABCDEFIJKLMNOPQRSTUVWXYZ[^ | 123 | 2185 |  |  |  |
| quick › Wi-Fi saver › Stay on top | ABCDFIJLMNOPRSTUWXYZ[\ | 30 | 256 |  |  |  |
| quick › Wi-Fi saver › Today | ABCDEFIJKLMNOQRSTUVYZ[\^ | 112 | 1658 | measured off, but right: a fact of its own, whole on its line; the dot stays with the one before it (ui.line) |  |  |
| quick › Wi-Fi saver › Wi-Fi | ABCDEIJKLMNOPQRSTUVWXYZ[\^ | 37 | 365 |  |  |  |
| quick › Wi-Fi saver › Wi-Fi saver | ABCDEFIJKLMNOPQRSTUVWXYZ[\^ | 38 | 396 |  |  |  |
| quick › Wi-Fi › 2 notifications, 2 new | MPZ | 3 | 25 |  |  |  |
| quick › Wi-Fi › 20 notifications, 20 new | [ | 6 | 74 |  |  |  |
| quick › Wi-Fi › Battery | ADFIMQRUW[\ | 26 | 288 |  |  |  |
| quick › Wi-Fi › Contrast | DFIJLOPRSTUWZ\^ | 20 | 248 |  |  |  |
| quick › Wi-Fi › Dark | FIJKLORSTY[\ | 16 | 185 |  |  |  |
| quick › Wi-Fi › Kindle UI | ABDEIJKMOQRSTUWXYZ[\ | 20 | 60 | OPEN: OFF box "Leave KindleOS?" 916x94: content 356x32, gaps L280 R280 T29 B33 <- top 29 vs bottom 33 |  |  |
| quick › Wi-Fi › Lock | ABDFIJKLOPQRSTUYZ[\ | 19 | 0 |  |  |  |
| quick › Wi-Fi › Next page | \ | 1 | 11 |  |  |  |
| quick › Wi-Fi › Refresh | ADFIJKLOPQRSTUW[\^ | 67 | 884 |  |  |  |
| quick › Wi-Fi › Screenshot | ABDFJKLOPQRSTWYZ[\ | 71 | 866 |  |  |  |
| quick › Wi-Fi › Settings | ADEILMORUWXY[^ | 70 | 1259 |  |  |  |
| quick › Wi-Fi › Stay on top | ABDFIJKLMOQRSTUWYZ[\ | 28 | 254 |  |  |  |
| quick › Wi-Fi › Today | ABDJKLMOPQRSUXZ[^ | 75 | 1039 | measured off, but right: a fact of its own, whole on its line; the dot stays with the one before it (ui.line) |  |  |
| quick › Wi-Fi › Wi-Fi | ABDFIJLQSTUYZ[\^ | 24 | 279 |  |  |  |
| quick › Wi-Fi › Wi-Fi saver | ABDEFIJKLMPQRSTUWXYZ[\^ | 33 | 318 |  |  |  |

## receive

Last swept 2026-12-25 04:25 (UTC).

| Screen | Looks | Pictures | Controls measured | Fault | Mended | On the Kindle |
|---|---|---|---|---|---|---|
| receive | ACDEIJLMUV` | 17 | 159 |  |  | 25 Dec: 100 %, 140 % serif, 140 % Mono |
| receive › Next page | ` | 2 | 20 |  |  |  |
| receive › Next page › Nothing yetBooks go to the Library, notes to Notes | ` | 2 | 20 |  |  |  |
| receive › Next page › Previous page | ` | 3 | 31 |  |  |  |
| receive › Nothing yetBooks go to the Library, notes to Notes | ACDEIJLMUV` | 13 | 118 |  |  |  |
| receive › Nothing yetBooks go to the Library, notes to Notes › Next page | ` | 1 | 10 |  |  |  |
| receive › Nothing yetBooks go to the Library, notes to Notes › Previous page | ` | 3 | 31 |  |  |  |
| receive › Previous page | ` | 3 | 31 |  |  |  |
| receive › Previous page › Next page | ` | 2 | 20 |  |  |  |
| receive › Previous page › Nothing yetBooks go to the Library, notes to Notes | ` | 2 | 20 |  |  |  |

## selftest

Last swept 2026-12-25 04:28 (UTC). 120 more taps were left out (the limit of taps for one app).

| Screen | Looks | Pictures | Controls measured | Fault | Mended | On the Kindle |
|---|---|---|---|---|---|---|
| selftest | ACDEIJLMUV` | 61 | 769 |  |  | 25 Dec: 100 %, 140 % serif, 140 % Mono |
| selftest › FBInk draws a picture on the screenSimulator | ` | 6 | 62 |  |  |  |
| selftest › KOReader progress is readSimulator | L | 4 | 73 |  |  |  |
| selftest › Next page | L` | 11 | 154 |  |  |  |
| selftest › Not run yetTest everythingOver 2½ hours: leave the | ACDEIJLMUV` | 26 | 229 |  |  |  |
| selftest › Not run yetTest everythingOver 2½ hours: leave the › FBInk is installed and knows the screen sizeSi | ` | 1 | 8 |  |  |  |
| selftest › Not run yetTest everythingOver 2½ hours: leave the › The screen refreshes (full, partial and fast)S | M | 1 | 2 |  |  |  |
| selftest › Receive can open and close its port (iptables)Simu | L | 3 | 55 |  |  |  |
| selftest › Remote testingClaude tests this Kindle from your c | ACDEIJLMUV` | 18 | 147 |  |  |  |
| selftest › Remote testingClaude tests this Kindle from your c › Next page | ` | 2 | 15 |  |  |  |
| selftest › Save as note | ACDEIJLMUV` | 61 | 758 |  |  |  |
| selftest › Save as note › FBInk draws a picture on the screenSimulator | ` | 6 | 61 |  |  |  |
| selftest › Save as note › Next page | ` | 6 | 60 |  |  |  |
| selftest › Save as note › Not run yetTest everythingOver 2½ hours: leave the | CDEIUV` | 7 | 14 |  |  |  |
| selftest › Save as note › Remote testingClaude tests this Kindle from your c | CDEIMUV` | 15 | 111 |  |  |  |
| selftest › Save as note › Sleep can be held off and allowed againSimulator | ` | 6 | 61 |  |  |  |
| selftest › The Kindle library is read (cc.db with sqlite3)Sim | ` | 6 | 62 |  |  |  |
| selftest › The wake-up alarm can be setSimulator | ` | 6 | 62 |  |  |  |
| selftest › The warm light changes and comes backSimulator | ` | 6 | 62 |  |  |  |

## settings

Last swept 2026-12-28 08:53 (UTC). 245 more taps were left out (the limit of taps for one app). Explanations cut in serif and Mono; “Serif” 3 px off right after it was chosen.

| Screen | Looks | Pictures | Controls measured | Fault | Mended | On the Kindle |
|---|---|---|---|---|---|---|
| settings | ABCDEGIJLMUV]` | 69 | 1146 | Explanations cut in serif and Mono; “Serif” 3 px off right after it was chosen. | They wrap; the words are centred again when the font changes. | 25 Dec: 100 %, 140 % serif, 140 % Mono |
| settings › AI assistants | ACDEGIJLMUV]` | 25 | 305 |  |  | 25 Dec: 100 %, 140 % serif, 140 % Mono |
| settings › AI assistants › Ask it a test questionHow long your computer takes | C | 2 | 26 |  |  |  |
| settings › AI assistants › ClaudeNot paired with kosbridge on your computer | E | 2 | 33 |  |  |  |
| settings › AI assistants › Only my computerNothing is ever sent to Gemini or | C | 2 | 32 |  |  |  |
| settings › AI assistants › Translate intoAsked the first time | C | 6 | 50 | measured off, but right: its accents stand two high above the letters; the letters themselves are on the row's middle, as in the rows around it; measured off, but right: Hangul fills its square higher and lower than Latin letters do; it stands on the same line as the rows around it |  |  |
| settings › AI assistants › Your computerNot connected yet | AE | 4 | 76 |  |  |  |
| settings › About | ABCDEGIL | 17 | 310 |  |  | 25 Dec: 100 %, 140 % serif, 140 % Mono |
| settings › Accessibility100% | ACDEGIL | 7 | 112 |  |  | 25 Dec: 100 %, 140 % serif, 140 % Mono |
| settings › Accessibility100% · Left hand | J | 1 | 15 |  |  |  |
| settings › Accessibility100% › Left hand | ACDEGIL | 7 | 105 |  |  |  |
| settings › Accessibility100% › Less | ACDEGIL | 7 | 112 |  |  |  |
| settings › Accessibility100% › More | ACDEGIL | 9 | 135 |  |  |  |
| settings › Accessibility100% › Right hand | ACDEGIL | 7 | 105 |  |  |  |
| settings › Accessibility140% | BMUV]` | 13 | 112 | measured off, but right: by its ink it is centred to one pixel (66 above, 64 below) |  | 25 Dec: 100 %, 140 % serif, 140 % Mono |
| settings › Accessibility140% › Left hand | BM] | 3 | 34 |  |  |  |
| settings › Accessibility140% › Less | BM] | 6 | 53 |  |  |  |
| settings › Accessibility140% › Right hand | B] | 2 | 23 |  |  |  |
| settings › Advanced | ABCDEGIL | 16 | 233 |  |  | 25 Dec: 100 %, 140 % serif, 140 % Mono |
| settings › App lockOff | ACDEGIJLMUV]` | 14 | 112 |  |  | 25 Dec: 100 %, 140 % serif, 140 % Mono |
| settings › AppearanceHigh contrast | I | 1 | 16 |  |  |  |
| settings › AppearanceInk (dark) | C | 1 | 16 |  |  |  |
| settings › AppearancePaper | ABDEGJLMUV]` | 17 | 220 |  |  | 25 Dec: 100 %, 140 % serif, 140 % Mono |
| settings › AppearancePaper › Contrast | E | 1 | 16 |  |  |  |
| settings › AppearancePaper › Sans | ] | 2 | 22 |  |  |  |
| settings › AppearancePaper › Serif | M | 2 | 22 |  |  |  |
| settings › Backup & restoreDaily | ABCDEGILMUV] | 21 | 221 |  |  | 25 Dec: 100 %, 140 % serif, 140 % Mono |
| settings › Battery87% | ABCDEGIJLMUV] | 31 | 327 |  |  | 25 Dec: 100 %, 140 % serif, 140 % Mono |
| settings › Companion6 places | ABCDEILM | 28 | 300 |  |  |  |
| settings › Date & time24-hour | ABCDEGIJLMUV]` | 20 | 205 |  |  | 25 Dec: 100 %, 140 % serif, 140 % Mono |
| settings › Date & time24-hour › The Kindle’s ownTap to choose another | ABCDILM | 42 | 561 |  |  |  |
| settings › Display & refreshClean every 12 | ABCDEGIJLMUV]` | 35 | 489 |  |  | 25 Dec: 100 %, 140 % serif, 140 % Mono |
| settings › Display & refreshClean every 12 › Follow finger | ABCDEILM] | 21 | 295 |  |  |  |
| settings › Display & refreshClean every 12 › Less | ABCDEILM] | 19 | 305 |  |  |  |
| settings › Display & refreshClean every 12 › More | ABCDEILM] | 19 | 305 |  |  |  |
| settings › Display & refreshClean every 12 › Page by page | ABCDEILM] | 23 | 357 |  |  |  |
| settings › Home screen | ABCDEGIJLMUV]` | 58 | 1369 |  |  | 25 Dec: 100 %, 140 % serif, 140 % Mono |
| settings › Home screen › Arrange apps | ABCDEILM | 37 | 1211 |  |  |  |
| settings › Home screen › Battery | BCELM | 18 | 458 |  |  |  |
| settings › Home screen › Calendar | DEIL | 8 | 351 |  |  |  |
| settings › Home screen › Clock | ABCDEILM | 19 | 612 |  |  |  |
| settings › Home screen › Edit categories | ABCDEILM | 18 | 342 |  |  |  |
| settings › Home screen › Journal | L | 2 | 94 |  |  |  |
| settings › Home screen › Latest note | ADI | 9 | 318 |  |  |  |
| settings › Home screen › Less | ABCDEGILM | 32 | 950 |  |  |  |
| settings › Home screen › More | ABCDEGILM | 32 | 950 |  |  |  |
| settings › Home screen › Next page | L | 2 | 94 |  |  |  |
| settings › Home screen › Notes | AC | 4 | 168 |  |  |  |
| settings › Home screen › Reset order | ABCDEILM | 10 | 257 |  |  |  |
| settings › Home screen › Weather | CI | 6 | 226 |  |  |  |
| settings › KeyboardQWERTY | ABCDEGIJLMUV]` | 35 | 363 | measured off, but right: a serif Q hangs below the line: centred by the other letters, as in print; measured off, but right: it stands on one line with Normal and Tall beside it: 63 px above their capitals, 61 below |  | 25 Dec: 100 %, 140 % serif, 140 % Mono |
| settings › KeyboardQWERTY › Compact | M | 3 | 19 |  |  |  |
| settings › KeyboardQWERTY › Next page | L | 1 | 15 |  |  |  |
| settings › KeyboardQWERTY › Try the keyboard here | ABCDEILM | 16 | 780 |  |  |  |
| settings › KeyboardQWERTY › Type here to try the keyboard | G] | 4 | 192 |  |  |  |
| settings › Kids profileNot set up | ABCDEGIJLMUV]` | 68 | 1267 |  |  | 25 Dec: 100 %, 140 % serif, 140 % Mono |
| settings › Known Kindles | ABCDEGIJLMUV]` | 19 | 168 |  |  | 25 Dec: 100 %, 140 % serif, 140 % Mono |
| settings › Lock screenTab | ABCDEGIJLMUV]` | 67 | 903 | measured off, but right: a serif Q hangs below the line: centred by the other letters, as in print |  | 25 Dec: 100 %, 140 % serif, 140 % Mono |
| settings › Lock screenTab › Big | BD | 9 | 122 |  |  |  |
| settings › Lock screenTab › Book | ABCDEILM | 25 | 371 |  |  |  |
| settings › Lock screenTab › Classic | ACEILM | 26 | 415 |  |  |  |
| settings › Lock screenTab › Days | ABCDEILM | 26 | 388 |  |  |  |
| settings › Lock screenTab › Habits | ABCDEILM | 25 | 371 |  |  |  |
| settings › Lock screenTab › Lock now | ABCDEILM | 8 | 0 |  |  |  |
| settings › Lock screenTab › Minimal | ABCDEILM | 27 | 387 |  |  |  |
| settings › Lock screenTab › Morning briefUntil noon, instead of the card: weat | L | 2 | 36 |  |  |  |
| settings › Lock screenTab › Next page | L | 3 | 58 |  |  |  |
| settings › Lock screenTab › Pet | ABCDEILM | 25 | 366 |  |  |  |
| settings › Lock screenTab › Picture | ABCDEILM | 18 | 281 |  |  |  |
| settings › Lock screenTab › Return QR code“If found, please return to…” | L | 1 | 18 |  |  |  |
| settings › Lock screenTab › Text | ABCDEILM | 25 | 370 |  |  |  |
| settings › Lock screenTab › Word | ABCDEILM | 27 | 387 |  |  |  |
| settings › Lock screenTab › e.g. Sam’s Kindle | ABDELM | 13 | 653 |  |  |  |
| settings › Manage apps | ABCDEGIJLMUV]` | 69 | 1100 |  |  | 25 Dec: 100 %, 140 % serif, 140 % Mono |
| settings › Manual | ABCDEGILV] | 60 | 1508 |  |  | 25 Dec: 100 %, 140 % serif, 140 % Mono |
| settings › Markdown folderOff | ABCDEGILMUV] | 28 | 302 |  |  | 25 Dec: 100 %, 140 % serif, 140 % Mono |
| settings › Name & device | ABCDEILMUV` | 11 | 79 |  |  |  |
| settings › Name & device › Save | ABCDEILM | 37 | 759 |  |  |  |
| settings › Name & device › Your name | ABCDEILM | 10 | 478 |  |  |  |
| settings › Name & device | GJ] | 3 | 22 |  |  | 25 Dec: 100 %, 140 % serif, 140 % Mono |
| settings › Name & device › Save | G] | 10 | 102 |  |  |  |
| settings › Name & device › Your name | G] | 3 | 143 |  |  |  |
| settings › Next page | L` | 10 | 198 |  |  |  |
| settings › Night lightOff | ABCDEGIJLMUV]` | 24 | 284 |  |  | 25 Dec: 100 %, 140 % serif, 140 % Mono |
| settings › Night lightOff › Custom | ABCDEILM | 17 | 285 |  |  |  |
| settings › Night lightOff › Off | E | 1 | 16 |  |  |  |
| settings › Night lightOff › Sunset to sunrise | ADEI | 5 | 80 |  |  |  |
| settings › Night lightOff › Wind-down30 min before bedtime: a reminder and a l | D | 2 | 32 |  |  |  |
| settings › NotificationsAll on | ABCDEGIJLMUV] | 37 | 431 |  |  | 25 Dec: 100 %, 140 % serif, 140 % Mono |
| settings › Recently deleted2 items | ABCDEGILMUV] | 13 | 144 |  |  | 25 Dec: 100 %, 140 % serif, 140 % Mono |
| settings › Store | ABCDEGIJLMUV]` | 14 | 115 |  |  | 25 Dec: 100 %, 140 % serif, 140 % Mono |
| settings › Store › Optional: a higher limit | M | 2 | 96 |  |  |  |
| settings › Store › Save token | M | 1 | 5 |  |  |  |
| settings › Support | ABCDEIL | 8 | 109 |  |  |  |
| settings › Weather & locationAthens | ABCDEGIJLMUV]` | 14 | 143 | measured off, but right: Mono's ° is lower on the page than in the measuring: °C, km/h beside it, on the same line, is even |  | 25 Dec: 100 %, 140 % serif, 140 % Mono |
| settings › Weather & locationAthens › City name | ABCDEIM | 9 | 444 | measured off, but right: Mono's ° is lower on the page than in the measuring: °C, km/h beside it, on the same line, is even |  |  |
| settings › Weather & locationAthens › Search | ABCDEIM | 7 | 76 | measured off, but right: Mono's ° is lower on the page than in the measuring: °C, km/h beside it, on the same line, is even |  |  |
| settings › Wi‑FiSimulator | ABCDEGIJLMUV]` | 19 | 193 |  |  | 25 Dec: 100 %, 140 % serif, 140 % Mono |
| settings › Wi‑FiSimulator › Share this Wi‑FiA QR code a phone scans to join | CDEIM | 6 | 75 |  |  |  |
| settings › Wi‑FiSimulator › Stay online while lockedNew weather, news and cale | M | 2 | 15 |  |  |  |
| settings › Wi‑FiSimulator › Wi‑FiConnected to Simulator | B | 2 | 15 |  |  |  |

## sketch

Last swept 2026-12-25 04:25 (UTC). 73 more taps were left out (the limit of taps for one app).

| Screen | Looks | Pictures | Controls measured | Fault | Mended | On the Kindle |
|---|---|---|---|---|---|---|
| sketch | ACDEFIJKLMNUV^_`a | 28 | 298 |  |  | 25 Dec: 100 %, 140 % serif, 140 % Mono |
| sketch › New sketch | ACDEFIJKLMNUV^_`a | 17 | 328 | measured off, but right: a title with k or brackets: centred by its capitals |  |  |
| sketch › New sketch › More | ACDEFIJKLMNUV^_`a | 17 | 209 |  |  |  |
| sketch › New sketch › Paper | ACDEFIJKLMNUV^_`a | 24 | 446 |  |  |  |
| sketch › Options | ACDEIJKLMNUV_`a | 15 | 140 |  |  |  |
| sketch › Options › Delete | ACDEIMUV_`a | 11 | 33 |  |  |  |
| sketch › Options › Export as SVG | ACDEIMUV_`a | 11 | 527 |  |  |  |
| sketch › Options › Rename | ACDEIMUV_`a | 11 | 527 |  |  |  |
| sketch › Plan of the garden 221 Dec · 1 stroke | N | 1 | 21 |  |  |  |
| sketch › Plan of the garden 421 Dec · 1 stroke | N | 1 | 21 |  |  |  |
| sketch › Plan of the garden 621 Dec · 1 stroke | N | 1 | 21 |  |  |  |
| sketch › Plan of the garden that goes on for much longer th | K_ | 2 | 38 |  |  |  |
| sketch › Plan of the garden that goes on for much longer th › More | _ | 2 | 24 |  |  |  |
| sketch › Plan of the garden that goes on for much longer th › Paper | _ | 2 | 28 |  |  |  |
| sketch › Plan of the garden21 Dec · 1 stroke | CEIJLM` | 7 | 138 |  |  |  |
| sketch › Plan of the garden21 Dec · 1 stroke › More | CEIM` | 5 | 76 |  |  |  |
| sketch › Plan of the garden21 Dec · 1 stroke › Paper | CEIM` | 7 | 132 |  |  |  |
| sketch › Plan of the garden22 Dec · 1 stroke | ADUV | 4 | 76 |  |  |  |
| sketch › Plan of the garden22 Dec · 1 stroke › More | AD | 2 | 32 |  |  |  |
| sketch › Plan of the garden22 Dec · 1 stroke › Paper | ADUV | 6 | 110 |  |  |  |
| sketch › The harbour 123 Dec · 3 strokes | Na | 2 | 38 |  |  |  |
| sketch › The harbour 123 Dec · 3 strokes › More | Na | 2 | 30 |  |  |  |
| sketch › The harbour 123 Dec · 3 strokes › Paper | a | 2 | 28 |  |  |  |
| sketch › The harbour 323 Dec · 3 strokes | Na | 2 | 38 |  |  |  |
| sketch › The harbour 323 Dec · 3 strokes › More | a | 1 | 15 |  |  |  |
| sketch › The harbour 323 Dec · 3 strokes › Paper | a | 2 | 28 |  |  |  |
| sketch › The harbour 523 Dec · 3 strokes | Na | 2 | 38 |  |  |  |
| sketch › The harbour 523 Dec · 3 strokes › More | a | 1 | 15 |  |  |  |
| sketch › The harbour that goes on for much longer than anyb | K_ | 2 | 38 |  |  |  |
| sketch › The harbour that goes on for much longer than anyb › More | K_ | 3 | 39 |  |  |  |
| sketch › The harbour that goes on for much longer than anyb › Paper | _ | 2 | 28 |  |  |  |
| sketch › The harbour23 Dec · 3 strokes | CEIJLM` | 7 | 138 |  |  |  |
| sketch › The harbour23 Dec · 3 strokes › More | CEIL` | 5 | 76 |  |  |  |
| sketch › The harbour23 Dec · 3 strokes › Paper | CEIM` | 7 | 132 |  |  |  |
| sketch › The harbour24 Dec · 3 strokes | ADUV | 4 | 76 |  |  |  |
| sketch › The harbour24 Dec · 3 strokes › More | UV | 2 | 32 |  |  |  |
| sketch › The harbour24 Dec · 3 strokes › Paper | ADUV | 6 | 110 |  |  |  |

## store

Last swept 2026-12-25 04:01 (UTC). 103 more taps were left out (the limit of taps for one app). Titles in two sizes, an empty page in other letters.

| Screen | Looks | Pictures | Controls measured | Fault | Mended | On the Kindle |
|---|---|---|---|---|---|---|
| store | ACDEGIJLMUV]` | 51 | 827 | Titles in two sizes, an empty page in other letters. | Both. | 25 Dec: 100 %, 140 % serif, 140 % Mono |
| store › 2048Slide and join numbered tiles until you make 2 | ACDEGIJLMUV]` | 63 | 534 | measured off, but right: a title with k or brackets: centred by its capitals |  |  |
| store › Categories | ACDEGIJLMUV]` | 17 | 263 |  |  |  |
| store › Categories › More | ACDEGIMUV]` | 11 | 166 |  |  |  |
| store › Categories › Next page | ` | 1 | 13 |  |  |  |
| store › ChessPlay chess against a built-in engine, from Be | ACDEGIJLMUV]` | 64 | 530 |  |  |  |
| store › Fun | ACDEGIJLMUV]` | 13 | 109 |  |  |  |
| store › Games | ACDEGIJLMUV]` | 23 | 303 | measured off, but right: a title with k or brackets: centred by its capitals |  |  |
| store › Installed | ACDEGIJLMUV]` | 18 | 288 |  |  |  |
| store › Installed › More | ACDEGIMUV]` | 11 | 166 |  |  |  |
| store › Installed › Next page | ` | 1 | 15 |  |  |  |
| store › KOReaderReads PDF, DjVu, comics and many more, bes | ACDEGILMUV] | 30 | 226 |  |  |  |
| store › MinesweeperClear the field without touching a mine | ACDEGIJLMUV]` | 66 | 549 |  |  |  |
| store › More | ACDEGIJLMUV]` | 13 | 192 |  |  |  |
| store › More › Live from your computer | ACDEGILMUV]` | 20 | 204 |  |  |  |
| store › More › Sources | ACDEGILMUV]` | 17 | 155 | measured off, but right: a title with k or brackets: centred by its capitals |  |  |
| store › News ReaderRead RSS and Atom news feeds page by pa | ACDEGILMUV]` | 59 | 495 |  |  |  |
| store › Next page | L` | 8 | 129 |  |  |  |
| store › NonogramsPicture logic puzzles with one answer you | ACDEGIJLMUV]` | 63 | 526 |  |  |  |
| store › Reading | ACDEGIJLMUV]` | 13 | 135 |  |  |  |
| store › Search | ACDEGIJLMUV]` | 19 | 941 |  |  |  |
| store › Search › Previous page | ` | 2 | 21 |  |  |  |
| store › SolitaireKlondike patience with draw-1 or draw-3 a | ACDEGIJLMV]` | 57 | 491 |  |  |  |
| store › Updates | ACDEGIJLMUV]` | 18 | 287 |  |  |  |
| store › Updates › More | ACDEGIMUV]` | 11 | 166 |  |  |  |
| store › Updates › Next page | ` | 1 | 15 |  |  |  |
| store › Word SearchFind hidden words in themed letter grid | ACDEGIJLMUV]` | 64 | 525 |  |  |  |
| store › st-ic | U | 6 | 32 |  |  |  |
| store › st-ic lg | ACDEGIJLMUV]` | 64 | 531 |  |  |  |
| store › st-ic lg › Install · 21 KB | ACGIMV | 6 | 34 |  |  |  |
| store › st-ic lg › Next pictures | AMV | 16 | 106 |  |  |  |
| store › st-ic lg › Version history4 releases | AMV | 5 | 24 |  |  |  |

## today

Last swept 2026-12-29 16:44 (UTC). 142 more taps were left out (the limit of taps for one app).

| Screen | Looks | Pictures | Controls measured | Fault | Mended | On the Kindle |
|---|---|---|---|---|---|---|
| today | ACDEFGIJKLMNUV]^_`a | 81 | 1132 | measured off, but right: a fact of its own, whole on its line; the dot stays with the one before it (ui.line) |  | 25 Dec: 100 %, 140 % serif, 140 % Mono |
| today › !! Finish the lock screen 7Overdue since 21 Dec · | N | 2 | 40 |  |  |  |
| today › !! Finish the lock screen that goes on for much lo | K_ | 5 | 69 |  |  |  |
| today › !! Finish the lock screenOverdue since 21 Dec · Wo | EGIJL] | 13 | 237 |  |  |  |
| today › !! Finish the lock screenOverdue since 21 Dec · Wo › Delete | EGI] | 4 | 12 |  |  |  |
| today › !! Finish the lock screenOverdue since 21 Dec · Wo › Due: Mon 21 Dec | ] | 1 | 55 |  |  |  |
| today › !! Finish the lock screenOverdue since 21 Dec · Wo › Next week | ] | 3 | 29 |  |  |  |
| today › !! Finish the lock screenOverdue since 21 Dec · Wo › Today | ] | 3 | 29 |  |  |  |
| today › !! Finish the lock screenOverdue since 21 Dec · Wo › Tomorrow | ] | 3 | 29 |  |  |  |
| today › !! Finish the lock screenOverdue since 21 Dec · Wo › What needs doing? | EGI] | 15 | 800 |  |  |  |
| today › !! Finish the lock screenOverdue since 22 Dec · Wo | DV | 5 | 75 |  |  |  |
| today › !! Finish the lock screenOverdue since 22 Dec · Wo › Delete | DV | 2 | 6 |  |  |  |
| today › !! Finish the lock screenOverdue since 22 Dec · Wo › Doesn’t repeat | V | 2 | 30 |  |  |  |
| today › !! Finish the lock screenOverdue since 22 Dec · Wo › Due: Tue 22 Dec | V | 1 | 56 |  |  |  |
| today › !! Finish the lock screenOverdue since 22 Dec · Wo › Next week | V | 3 | 31 |  |  |  |
| today › !! Finish the lock screenOverdue since 22 Dec · Wo › Today | V | 3 | 31 |  |  |  |
| today › !! Finish the lock screenOverdue since 22 Dec · Wo › Tomorrow | V | 3 | 31 |  |  |  |
| today › !! Finish the lock screenOverdue since 22 Dec · Wo › What needs doing? | DV | 9 | 474 |  |  |  |
| today › !! Finish the lock screenOverdue since 23 Dec · Wo | U` | 7 | 82 | measured off, but right: Mono's ’ reads lower on the page than in the measuring; the D itself is on the row's middle (768.0 of 767.5) |  |  |
| today › !! Finish the lock screenOverdue since 26 Dec · Wo | AM | 5 | 75 |  |  |  |
| today › !! Finish the lock screenOverdue since 26 Dec · Wo › + New list | AM | 2 | 96 |  |  |  |
| today › !! Finish the lock screenOverdue since 26 Dec · Wo › Delete | AM | 2 | 6 |  |  |  |
| today › !! Finish the lock screenOverdue since 26 Dec · Wo › Doesn’t repeat | AM | 3 | 55 |  |  |  |
| today › !! Finish the lock screenOverdue since 26 Dec · Wo › Due: Sat 26 Dec | AM | 2 | 112 |  |  |  |
| today › !! Finish the lock screenOverdue since 26 Dec · Wo › Next week | AM | 5 | 75 |  |  |  |
| today › !! Finish the lock screenOverdue since 26 Dec · Wo › None | M | 3 | 31 |  |  |  |
| today › !! Finish the lock screenOverdue since 26 Dec · Wo › Normal | AM | 3 | 52 |  |  |  |
| today › !! Finish the lock screenOverdue since 26 Dec · Wo › Save | AM | 7 | 111 |  |  |  |
| today › !! Finish the lock screenOverdue since 26 Dec · Wo › Today | AM | 5 | 75 |  |  |  |
| today › !! Finish the lock screenOverdue since 26 Dec · Wo › Tomorrow | AM | 5 | 75 |  |  |  |
| today › !! Finish the lock screenOverdue since 26 Dec · Wo › What needs doing? | AM | 9 | 470 |  |  |  |
| today › 10° OvercastAthens · 13° / 8° · 28% rain | DE | 4 | 206 |  |  |  |
| today › 10° OvercastAthens · 13° / 8° · 28% rain › More | DE | 2 | 20 | measured off, but right: Mono's ° is lower on the page than in the measuring: °C, km/h beside it, on the same line, is even |  |  |
| today › 10° OvercastAthens · 13° / 8° · 28% rain › Places | DE | 2 | 30 |  |  |  |
| today › 11° ClearAthens · 14° / 4° | CM | 7 | 276 |  |  |  |
| today › 11° ClearAthens · 14° / 4° › Feels like, 9°, by the hour | C | 1 | 64 |  |  |  |
| today › 11° ClearAthens · 14° / 4° › Feels, 10°, by the hour | M | 3 | 90 |  |  |  |
| today › 11° ClearAthens · 14° / 4° › Fri 1, by the hour | CM | 6 | 308 |  |  |  |
| today › 11° ClearAthens · 14° / 4° › Humidity, 60%, by the hour | M | 2 | 42 |  |  |  |
| today › 11° ClearAthens · 14° / 4° › Humidity, 62%, by the hour | C | 1 | 40 |  |  |  |
| today › 11° ClearAthens · 14° / 4° › Mon 4, by the hour | CM | 6 | 308 |  |  |  |
| today › 11° ClearAthens · 14° / 4° › More | CM | 2 | 19 |  |  |  |
| today › 11° ClearAthens · 14° / 4° › Places | CM | 2 | 26 |  |  |  |
| today › 11° ClearAthens · 14° / 4° › Refresh | C | 3 | 162 |  |  |  |
| today › 11° ClearAthens · 14° / 4° › Sat 2, by the hour | CM | 6 | 308 |  |  |  |
| today › 11° ClearAthens · 14° / 4° › Sun 3, by the hour | CM | 6 | 308 |  |  |  |
| today › 11° ClearAthens · 14° / 4° › Thu 31, by the hour | CM | 6 | 308 |  |  |  |
| today › 11° ClearAthens · 14° / 4° › Tomorrow, by the hour | CM | 6 | 308 |  |  |  |
| today › 11° ClearAthens · 14° / 4° › Wind, 3 km/h, by the hour | CM | 4 | 154 |  |  |  |
| today › 11° RainAthens · 13° / 11° · 100% rain | I | 2 | 81 |  |  |  |
| today › 11° RainAthens · 13° / 11° · 100% rain › More | I | 1 | 9 |  |  |  |
| today › 11° RainAthens · 13° / 11° · 100% rain › Places | I | 1 | 14 |  |  |  |
| today › 12° ClearAthens · 14° / 4° | A | 3 | 166 |  |  |  |
| today › 12° ClearAthens · 14° / 4° › Feels like, 10°, by the hour | A | 1 | 64 |  |  |  |
| today › 12° ClearAthens · 14° / 4° › Fri 1, by the hour | A | 2 | 182 |  |  |  |
| today › 12° ClearAthens · 14° / 4° › Humidity, 57%, by the hour | A | 1 | 40 |  |  |  |
| today › 12° ClearAthens · 14° / 4° › Mon 4, by the hour | A | 2 | 182 |  |  |  |
| today › 12° ClearAthens · 14° / 4° › More | A | 1 | 10 |  |  |  |
| today › 12° ClearAthens · 14° / 4° › Places | A | 1 | 15 |  |  |  |
| today › 12° ClearAthens · 14° / 4° › Sat 2, by the hour | A | 2 | 182 |  |  |  |
| today › 12° ClearAthens · 14° / 4° › Sun 3, by the hour | A | 2 | 182 |  |  |  |
| today › 12° ClearAthens · 14° / 4° › Thu 31, by the hour | A | 2 | 182 |  |  |  |
| today › 12° ClearAthens · 14° / 4° › Tomorrow, by the hour | A | 2 | 182 |  |  |  |
| today › 12° ClearAthens · 14° / 4° › Wind, 3 km/h, by the hour | A | 1 | 64 |  |  |  |
| today › 13° RainAthens · 13° / 11° · 100% rain | JLN | 7 | 264 |  |  |  |
| today › 13° RainAthens · 13° / 11° · 98% rain | FK^_a | 16 | 363 |  |  |  |
| today › 13° RainAthens · 13° / 11° · 98% rain › More | F^_a | 4 | 36 |  |  |  |
| today › 13° RainAthens · 13° / 11° · 98% rain › Places | F^_a | 10 | 115 |  |  |  |
| today › 13° RainAthens · 13° / 11° · 98% rain › Refresh | a | 4 | 67 |  |  |  |
| today › 24 moreOpen To-Do to see them all | N | 6 | 151 |  |  |  |
| today › 50 min2 sessions todayStart | ACDEGIJKLMUV]_` | 31 | 805 |  |  |  |
| today › 50 min2 sessions todayStart › Do not disturb | ACM | 3 | 12 |  |  |  |
| today › 50 min2 sessions todayStart › Focus | ACM | 6 | 159 |  |  |  |
| today › 50 min2 sessions todayStart › Skip | ACM | 6 | 159 |  |  |  |
| today › 50 min2 sessions todayStart › Start | ACM | 6 | 159 |  |  |  |
| today › 50 min2 sessions todayStart › Timer lengths | ACM | 4 | 51 |  |  |  |
| today › 9° OvercastAthens · 13° / 8° · 85% rain | U` | 8 | 235 |  |  |  |
| today › 9° Partly cloudyAthens · 13° / 8° · 20% rain | V | 4 | 107 |  |  |  |
| today › 9° Partly cloudyAthens · 13° / 8° · 20% rain › More | V | 1 | 10 |  |  |  |
| today › 9° Partly cloudyAthens · 13° / 8° · 20% rain › Places | V | 1 | 11 |  |  |  |
| today › Add | JL_ | 12 | 168 |  |  |  |
| today › Add: buy milk, or dentist friday 10:00 | ACEFGIJKLN | 53 | 2821 |  |  |  |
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
| today › Add: buy milk, or dentist friday 10:00 › The Left Hand of Darkness55% · about 24 days left | AEGI | 4 | 0 |  |  |  |
| today › Add: buy milk, or dentist friday 10:00 › Written · GoodUp early. Wrote for an hour before t | C | 2 | 23 |  |  |  |
| today › Clean the bicycle that goes on for much longer tha | K_ | 5 | 69 |  |  |  |
| today › Clean the bicyclePersonal | ACDEGIJLMUV]` | 32 | 513 | measured off, but right: Mono's ’ reads lower on the page than in the measuring; the D itself is on the row's middle (768.0 of 767.5) |  |  |
| today › Clean the bicyclePersonal › + New list | ACM | 3 | 144 |  |  |  |
| today › Clean the bicyclePersonal › Delete | ACM | 3 | 9 |  |  |  |
| today › Clean the bicyclePersonal › Doesn’t repeat | ACM | 4 | 79 |  |  |  |
| today › Clean the bicyclePersonal › Due: No date | ACM | 3 | 167 |  |  |  |
| today › Clean the bicyclePersonal › Next week | C | 2 | 44 |  |  |  |
| today › Clean the bicyclePersonal › None | AC | 4 | 88 |  |  |  |
| today › Clean the bicyclePersonal › Save | C | 3 | 64 |  |  |  |
| today › Clean the bicyclePersonal › Today | AC | 4 | 88 |  |  |  |
| today › Clean the bicyclePersonal › Tomorrow | AC | 4 | 88 |  |  |  |
| today › Clean the bicyclePersonal › What needs doing? | ACM | 12 | 633 |  |  |  |
| today › Dentist friday 10:00 | DMUV]^_`a | 53 | 2682 | measured off, but right: a fact of its own, whole on its line; the dot stays with the one before it (ui.line) |  |  |
| today › Dentist friday 10:00 › Add | a | 6 | 51 |  |  |  |
| today › Dentist friday 10:00 › Team standup 1709:30 – 10:00 | a | 1 | 8 |  |  |  |
| today › Dentist friday 10:00 › The Left Hand of Darkness55% · about 22 days left | D | 1 | 0 |  |  |  |
| today › Dinner with Maria 1020:00 – 22:00 · The old harbou | Na | 2 | 20 |  |  |  |
| today › Dinner with Maria 1020:00 – 22:00 · The old harbou › Delete | a | 1 | 3 |  |  |  |
| today › Dinner with Maria 1020:00 – 22:00 · The old harbou › Thursday, 24 December20:00 – 22:00 · Today | a | 1 | 8 |  |  |  |
| today › Dinner with Maria 1420:00 – 22:00 · The old harbou | Na | 2 | 20 |  |  |  |
| today › Dinner with Maria 1420:00 – 22:00 · The old harbou › Delete | a | 1 | 3 |  |  |  |
| today › Dinner with Maria 1420:00 – 22:00 · The old harbou › Thursday, 24 December20:00 – 22:00 · Today | a | 1 | 8 |  |  |  |
| today › Dinner with Maria 1820:00 – 22:00 · The old harbou | Na | 2 | 20 |  |  |  |
| today › Dinner with Maria 1820:00 – 22:00 · The old harbou › Delete | a | 1 | 3 |  |  |  |
| today › Dinner with Maria 220:00 – 22:00 · The old harbour | Na | 2 | 20 |  |  |  |
| today › Dinner with Maria 220:00 – 22:00 · The old harbour › Delete | a | 1 | 3 |  |  |  |
| today › Dinner with Maria 220:00 – 22:00 · The old harbour › Thursday, 24 December20:00 – 22:00 · Today | a | 1 | 8 |  |  |  |
| today › Dinner with Maria 620:00 – 22:00 · The old harbour | N | 1 | 12 |  |  |  |
| today › Dinner with Maria that goes on for much longer tha | K_ | 3 | 26 |  |  |  |
| today › Dinner with Maria20:00 – 22:00 · The old harbour | ACDEGIJLMUV]` | 13 | 135 |  |  |  |
| today › Dinner with Maria20:00 – 22:00 · The old harbour › Delete | ACDEGIMV] | 9 | 27 |  |  |  |
| today › Dinner with Maria20:00 – 22:00 · The old harbour › The old harbourPlace | M | 1 | 8 |  |  |  |
| today › Next page | L` | 9 | 141 |  |  |  |
| today › No focus yetA session is 25 minutesStart | F^ | 3 | 73 |  |  |  |
| today › No focus yetA session is 25 minutesStart › Do not disturb | ^ | 1 | 3 |  |  |  |
| today › No focus yetA session is 25 minutesStart › Skip | ^ | 2 | 34 |  |  |  |
| today › No focus yetA session is 25 minutesStart › Start | ^ | 2 | 43 |  |  |  |
| today › No focus yetA session is 25 minutesStart › Timer lengths | ^ | 2 | 18 |  |  |  |
| today › No habits yet | F^ | 3 | 36 |  |  |  |
| today › No habits yet › New habit | ^ | 5 | 240 |  |  |  |
| today › Not written yetWhat drained your energy today, and | F^ | 5 | 43 |  |  |  |
| today › Not written yetWhat drained your energy today, and › Awful | ^ | 3 | 20 |  |  |  |
| today › Not written yetWhat drained your energy today, and › History | ^ | 1 | 7 |  |  |  |
| today › Nothing due today | F^ | 3 | 33 |  |  |  |
| today › Nothing due today › Add a task… | F^ | 3 | 155 |  |  |  |
| today › Nothing due today › Filter | F^ | 3 | 46 |  |  |  |
| today › Nothing due today › New task | F^ | 5 | 62 |  |  |  |
| today › Nothing scheduled today | F^ | 4 | 72 |  |  |  |
| today › Nothing scheduled today › Agenda | ^ | 2 | 24 |  |  |  |
| today › Nothing scheduled today › Go to a date | ^ | 1 | 54 |  |  |  |
| today › Nothing scheduled today › More | ^ | 1 | 6 |  |  |  |
| today › Nothing scheduled today › New event | ^ | 5 | 245 |  |  |  |
| today › Nothing scheduled today › Next month | F | 2 | 46 |  |  |  |
| today › Nothing scheduled today › Previous month | F | 2 | 44 |  |  |  |
| today › Nothing scheduled today › Subscribed calendars | F^ | 3 | 34 |  |  |  |
| today › Pip waits to see what you do next.Day 13 together | ACM | 3 | 48 |  |  |  |
| today › Pip waits to see what you do next.Day 13 together › About | AC | 2 | 27 |  |  |  |
| today › Pip waits to see what you do next.Day 13 together › Feed | ACM | 5 | 114 |  |  |  |
| today › Pip waits to see what you do next.Day 13 together › Heal | AM | 2 | 8 |  |  |  |
| today › Pip waits to see what you do next.Day 13 together › How it is | ACM | 4 | 41 | OPEN: OFF box "Close to you " 267x237: content 246x33, gaps L10 R11 T100 B104 <- top 100 vs bottom 104 |  |  |
| today › Pip waits to see what you do next.Day 13 together › Its book | AC | 2 | 11 |  |  |  |
| today › Pip waits to see what you do next.Day 13 together › Its places | AC | 2 | 13 |  |  |  |
| today › Pip waits to see what you do next.Day 13 together › Its things | AC | 12 | 168 |  |  |  |
| today › Pip waits to see what you do next.Day 13 together › More | M | 1 | 10 |  |  |  |
| today › Pip waits to see what you do next.Day 13 together › Play | ACM | 4 | 22 |  |  |  |
| today › Pip waits to see what you do next.Day 13 together › Stroke Pip | ACM | 3 | 48 |  |  |  |
| today › Pip waits to see what you do next.Day 13 together › The lamp | ACM | 3 | 48 |  |  |  |
| today › Pip waits to see what you do next.Day 13 together › Tickle Pip | ACM | 3 | 48 |  |  |  |
| today › Pip waits to see what you do next.Day 13 together › Wash | ACM | 4 | 18 |  |  |  |
| today › Pip waits to see what you do next.Day 13 together › What lies on the floor | ACM | 3 | 48 |  |  |  |
| today › Pip waits to see what you do next.Day 13 together › hold Stroke Pip | ACM | 3 | 48 |  |  |  |
| today › Read 20 minutes 16-day streak | N | 6 | 84 |  |  |  |
| today › Read 20 minutes that goes on for much longer than | K_ | 3 | 28 |  |  |  |
| today › Read 20 minutes6-day streak | ACDEGIJLMUV]` | 18 | 207 |  |  |  |
| today › Read 20 minutes6-day streak › New habit | ACM | 11 | 596 |  |  |  |
| today › Read 30 pages that goes on for much longer than an | K_ | 5 | 66 |  |  |  |
| today › Read 30 pagesToday · Every day · Personal | ACDEGIJLMUV]` | 32 | 487 |  |  |  |
| today › Read 30 pagesToday · Every day · Personal › + New list | ACM | 3 | 144 |  |  |  |
| today › Read 30 pagesToday · Every day · Personal › Delete | ACM | 3 | 9 |  |  |  |
| today › Read 30 pagesToday · Every day · Personal › Due: Tue 29 Dec | ACM | 3 | 167 |  |  |  |
| today › Read 30 pagesToday · Every day · Personal › Every dayThe next one is added when this is done | ACM | 4 | 79 |  |  |  |
| today › Read 30 pagesToday · Every day · Personal › Next week | ACM | 7 | 111 |  |  |  |
| today › Read 30 pagesToday · Every day · Personal › None | ACM | 7 | 111 |  |  |  |
| today › Read 30 pagesToday · Every day · Personal › Today | AM | 5 | 69 |  |  |  |
| today › Read 30 pagesToday · Every day · Personal › Tomorrow | ACM | 7 | 111 |  |  |  |
| today › Read 30 pagesToday · Every day · Personal › What needs doing? | ACM | 12 | 624 |  |  |  |
| today › Review 5 highlights5 new · about 2 minutes | ACDEGIJKLMUV]_` | 15 | 155 |  |  |  |
| today › Review 5 highlights5 new · about 2 minutes › AgainTomorrow | ACM | 4 | 40 |  |  |  |
| today › Review 5 highlights5 new · about 2 minutes › More | ACM | 3 | 29 |  |  |  |
| today › Team standup 109:30 – 10:00 | Na | 2 | 20 |  |  |  |
| today › Team standup 109:30 – 10:00 › Delete | Na | 2 | 6 |  |  |  |
| today › Team standup 109:30 – 10:00 › Edit | Na | 5 | 61 |  |  |  |
| today › Team standup 109:30 – 10:00 › Thursday, 24 December09:30 – 10:00 · Today | a | 1 | 8 |  |  |  |
| today › Team standup 1309:30 – 10:00 | Na | 2 | 20 |  |  |  |
| today › Team standup 1309:30 – 10:00 › Delete | a | 1 | 3 |  |  |  |
| today › Team standup 1309:30 – 10:00 › Thursday, 24 December09:30 – 10:00 · Today | a | 1 | 8 |  |  |  |
| today › Team standup 1709:30 – 10:00 | Na | 2 | 20 |  |  |  |
| today › Team standup 1709:30 – 10:00 › Delete | a | 1 | 3 |  |  |  |
| today › Team standup that goes on for much longer than any | K_ | 3 | 28 |  |  |  |
| today › Team standup09:30 – 10:00 | ACDEGIJLMUV]` | 13 | 135 |  |  |  |
| today › Team standup09:30 – 10:00 › Delete | ACDEGIMV] | 9 | 27 |  |  |  |
| today › Team standup09:30 – 10:00 › Edit | ACDEGIMV] | 21 | 306 |  |  |  |
| today › The Left Hand of Darkness55% · about 22 days left | DUV` | 4 | 0 |  |  |  |
| today › The Left Hand of Darkness55% · about 24 days left | ACEFGIJKLM]^_ | 13 | 16 |  |  |  |
| today › The Left Hand of Darkness55% · about 24 days left › Go back | ^ | 4 | 32 |  |  |  |
| today › The forecast comes with Wi‑Fi | ] | 2 | 26 |  |  |  |
| today › The forecast comes with Wi‑Fi › More | ] | 1 | 9 |  |  |  |
| today › The forecast comes with Wi‑Fi › Places | ] | 1 | 10 |  |  |  |
| today › The forecast needs Wi‑Fi | G | 1 | 17 |  |  |  |
| today › The forecast needs Wi‑Fi › More | G | 1 | 9 |  |  |  |
| today › The forecast needs Wi‑Fi › Places | G | 1 | 14 |  |  |  |
| today › Walk that goes on for much longer than anybody wou | K | 1 | 12 |  |  |  |
| today › Week in review | ACDEFGIJKLMNUV]^_`a | 67 | 1082 |  |  |  |
| today › Week in review › Last week | ACDEFGIJKLMNV]^_a | 61 | 988 |  |  |  |
| today › Week in review › Next page | L | 2 | 49 |  |  |  |
| today › Week in review › Nothing ticked off | DEGIKLV]_a | 18 | 300 |  |  |  |
| today › Week in review › Save as a note | ADEFGIKMV]^_ | 17 | 228 |  |  |  |
| today › Week in review › This week | CKa | 11 | 164 |  |  |  |
| today › Written · GoodUp early. Wrote for an hour before t | ACDEGIJKLMUV]_` | 35 | 334 |  |  |  |
| today › Written · GoodUp early. Wrote for an hour before t › 1 year ago · GreatThe first snow of the winter. | ACM | 6 | 61 |  |  |  |
| today › Written · GoodUp early. Wrote for an hour before t › Awful | AM | 5 | 43 |  |  |  |
| today › Written · GoodUp early. Wrote for an hour before t › Bad | C | 2 | 23 |  |  |  |
| today › Written · GoodUp early. Wrote for an hour before t › History | ACM | 4 | 24 |  |  |  |
| today › Written · GoodUp early. Wrote for an hour before t › Write as much or as little as you like… | AC | 4 | 192 |  |  |  |
| today › Written · GoodUp early. Wrote for an hour before t › Write what you like… | M | 3 | 144 |  |  |  |

## todo

Last swept 2026-12-26 07:18 (UTC). 80 more taps were left out (the limit of taps for one app).

| Screen | Looks | Pictures | Controls measured | Fault | Mended | On the Kindle |
|---|---|---|---|---|---|---|
| todo | ACDEFIJKLMNUV^_`a | 33 | 594 | measured off, but right: a fact of its own, whole on its line; the dot stays with the one before it (ui.line) |  | 25 Dec: 100 %, 140 % serif, 140 % Mono |
| todo › !! Finish the lock screen 1Overdue since 21 Dec · | Na | 5 | 69 |  |  |  |
| todo › !! Finish the lock screen 1Overdue since 21 Dec · › + New list | a | 1 | 48 |  |  |  |
| todo › !! Finish the lock screen 1Overdue since 21 Dec · › Delete | a | 1 | 3 |  |  |  |
| todo › !! Finish the lock screen 1Overdue since 21 Dec · › Doesn’t repeat | a | 2 | 28 |  |  |  |
| todo › !! Finish the lock screen 1Overdue since 21 Dec · › Due: Mon 21 Dec | a | 1 | 55 |  |  |  |
| todo › !! Finish the lock screen 1Overdue since 21 Dec · › Next week | a | 3 | 29 |  |  |  |
| todo › !! Finish the lock screen 1Overdue since 21 Dec · › Today | a | 3 | 29 |  |  |  |
| todo › !! Finish the lock screen 1Overdue since 21 Dec · › Tomorrow | a | 3 | 29 |  |  |  |
| todo › !! Finish the lock screen 1Overdue since 21 Dec · › What needs doing? | a | 6 | 307 |  |  |  |
| todo › !! Finish the lock screen that goes on for much lo | K_ | 5 | 69 |  |  |  |
| todo › !! Finish the lock screen that goes on for much lo › + New list | _ | 1 | 48 |  |  |  |
| todo › !! Finish the lock screen that goes on for much lo › Delete | _ | 1 | 3 |  |  |  |
| todo › !! Finish the lock screen that goes on for much lo › Doesn’t repeat | _ | 2 | 28 |  |  |  |
| todo › !! Finish the lock screen that goes on for much lo › Due: Mon 21 Dec | _ | 1 | 55 |  |  |  |
| todo › !! Finish the lock screen that goes on for much lo › Next week | _ | 3 | 29 |  |  |  |
| todo › !! Finish the lock screen that goes on for much lo › Today | _ | 3 | 29 |  |  |  |
| todo › !! Finish the lock screen that goes on for much lo › Tomorrow | _ | 3 | 29 |  |  |  |
| todo › !! Finish the lock screen that goes on for much lo › What needs doing? | _ | 6 | 307 |  |  |  |
| todo › !! Finish the lock screenOverdue since 21 Dec · Wo | CEIJLM | 13 | 237 |  |  |  |
| todo › !! Finish the lock screenOverdue since 21 Dec · Wo › + New list | CEIM | 4 | 192 |  |  |  |
| todo › !! Finish the lock screenOverdue since 21 Dec · Wo › Delete | CEIM | 4 | 12 |  |  |  |
| todo › !! Finish the lock screenOverdue since 21 Dec · Wo › Doesn’t repeat | CEIM | 5 | 101 |  |  |  |
| todo › !! Finish the lock screenOverdue since 21 Dec · Wo › Due: Mon 21 Dec | CEIM | 4 | 221 |  |  |  |
| todo › !! Finish the lock screenOverdue since 21 Dec · Wo › Next week | CEIM | 9 | 153 |  |  |  |
| todo › !! Finish the lock screenOverdue since 21 Dec · Wo › Today | CEIM | 9 | 153 |  |  |  |
| todo › !! Finish the lock screenOverdue since 21 Dec · Wo › Tomorrow | CEIM | 9 | 153 |  |  |  |
| todo › !! Finish the lock screenOverdue since 21 Dec · Wo › What needs doing? | CEIM | 15 | 800 |  |  |  |
| todo › !! Finish the lock screenOverdue since 22 Dec · Wo | ADV | 7 | 119 |  |  |  |
| todo › !! Finish the lock screenOverdue since 22 Dec · Wo › + New list | AV | 2 | 96 |  |  |  |
| todo › !! Finish the lock screenOverdue since 22 Dec · Wo › Delete | ADV | 3 | 9 |  |  |  |
| todo › !! Finish the lock screenOverdue since 22 Dec · Wo › Doesn’t repeat | AV | 3 | 55 |  |  |  |
| todo › !! Finish the lock screenOverdue since 22 Dec · Wo › Due: Tue 22 Dec | AV | 2 | 112 |  |  |  |
| todo › !! Finish the lock screenOverdue since 22 Dec · Wo › Next week | AV | 5 | 75 |  |  |  |
| todo › !! Finish the lock screenOverdue since 22 Dec · Wo › Today | AV | 5 | 75 |  |  |  |
| todo › !! Finish the lock screenOverdue since 22 Dec · Wo › Tomorrow | AV | 5 | 75 |  |  |  |
| todo › !! Finish the lock screenOverdue since 22 Dec · Wo › What needs doing? | ADV | 12 | 641 |  |  |  |
| todo › !! Finish the lock screenOverdue since 23 Dec · Wo | U` | 7 | 82 | measured off, but right: Mono's ’ reads lower on the page than in the measuring; the D itself is on the row's middle (768.0 of 767.5) |  |  |
| todo › Add a task… | ACDEFIJKLMNUV^_`a | 49 | 2744 | measured off, but right: a fact of its own, whole on its line; the dot stays with the one before it (ui.line) |  |  |
| todo › Clean the bicycle 5Personal | Na | 5 | 69 |  |  |  |
| todo › Clean the bicycle that goes on for much longer tha | K_ | 5 | 69 |  |  |  |
| todo › Clean the bicyclePersonal | ACDEIJLMUV` | 27 | 438 | measured off, but right: Mono's ’ reads lower on the page than in the measuring; the D itself is on the row's middle (768.0 of 767.5) |  |  |
| todo › Clean the bicyclePersonal › Delete | I | 1 | 3 |  |  |  |
| todo › Clean the bicyclePersonal › What needs doing? | I | 3 | 163 |  |  |  |
| todo › Clear completed | ACDEIJKLMNUV_` | 14 | 42 |  |  |  |
| todo › Filter | ACDEFIJKLMNUV^_`a | 24 | 411 |  |  |  |
| todo › Filter › All tasks | ACDEFIJKLMNV^_a | 29 | 566 |  |  |  |
| todo › Filter › Completed | ACDEFIJKLMNV^_a | 18 | 271 |  |  |  |
| todo › Filter › Errands | ACDEIJKLMNV_a | 23 | 408 |  |  |  |
| todo › Filter › Personal | ACDEFIJKLMNV^_a | 27 | 488 | measured off, but right: a title with k or brackets: centred by its capitals |  |  |
| todo › Filter › Upcoming | ACDEFIJKLMNV^_a | 23 | 361 |  |  |  |
| todo › Filter › Work | ACDEFIJKLMNV^_a | 19 | 287 |  |  |  |
| todo › New task | ACDEFIJKLMNUV^_`a | 42 | 601 | measured off, but right: Mono's ’ reads lower on the page than in the measuring; the D itself is on the row's middle (768.0 of 767.5) |  |  |
| todo › New task › + New list | ACDEFIMV^_a | 11 | 528 |  |  |  |
| todo › New task › Add task | ACDEFIMV^_a | 27 | 358 |  |  |  |
| todo › New task › Doesn’t repeat | ACDEFIKLMV^_a | 18 | 333 |  |  |  |
| todo › New task › Due: No date | ACDEFIKLMV^_a | 13 | 716 |  |  |  |
| todo › New task › Next page | L | 1 | 27 |  |  |  |
| todo › New task › Next week | ACDEFIKLMV^_a | 31 | 452 |  |  |  |
| todo › New task › Today | ACDEFIKLMV^_a | 31 | 452 |  |  |  |
| todo › New task › Tomorrow | ACDEFIKLMV^_a | 31 | 452 |  |  |  |
| todo › New task › What needs doing? | ACDEFIJKLMNV^_a | 59 | 3069 |  |  |  |
| todo › Next page | ` | 1 | 18 |  |  |  |
| todo › Read 30 pages 2Today · Every day · Personal | Na | 5 | 66 |  |  |  |
| todo › Read 30 pages that goes on for much longer than an | K_ | 5 | 66 |  |  |  |
| todo › Read 30 pages that goes on for much longer than an › Delete | _ | 1 | 3 |  |  |  |
| todo › Read 30 pages that goes on for much longer than an › What needs doing? | _ | 6 | 307 |  |  |  |
| todo › Read 30 pagesToday · Every day · Personal | ACDEIJLMUV` | 27 | 418 |  |  |  |
| todo › Read 30 pagesToday · Every day · Personal › + New list | D | 1 | 48 |  |  |  |
| todo › Read 30 pagesToday · Every day · Personal › Delete | ACDEMV | 6 | 18 |  |  |  |
| todo › Read 30 pagesToday · Every day · Personal › Due: Fri 25 Dec | D | 1 | 56 |  |  |  |
| todo › Read 30 pagesToday · Every day · Personal › Every dayThe next one is added when this is done | D | 1 | 25 |  |  |  |
| todo › Read 30 pagesToday · Every day · Personal › Next week | D | 2 | 42 |  |  |  |
| todo › Read 30 pagesToday · Every day · Personal › None | D | 2 | 42 |  |  |  |
| todo › Read 30 pagesToday · Every day · Personal › Tomorrow | D | 2 | 42 |  |  |  |
| todo › Read 30 pagesToday · Every day · Personal › What needs doing? | ACDEMV | 24 | 1265 |  |  |  |
| todo › Recently deleted | ACDEIJKLMNUV_` | 14 | 133 |  |  |  |

## wall

Last swept 2026-12-26 07:08 (UTC). 12 more taps were left out (the limit of taps for one app). The thermostat's − and + off centre with larger targets.

| Screen | Looks | Pictures | Controls measured | Fault | Mended | On the Kindle |
|---|---|---|---|---|---|---|
| wall | ACDEGIJLMUV]` | 31 | 65 | The thermostat's − and + off centre with larger targets. | Centred by their ink. | 25 Dec: 100 %, 140 % serif, 140 % Mono |
| wall › Kitchen light: On | ACDEGIJLMUV]` | 26 | 63 |  |  |  |
| wall › Kitchen light: On › Lower Thermostat | GIM] | 6 | 16 |  |  |  |
| wall › Kitchen light: On › More | M | 1 | 9 |  |  |  |
| wall › Kitchen light: On › Movie night: Run | EGJ] | 5 | 9 |  |  |  |
| wall › Kitchen light: On › Next page | L | 1 | 7 |  |  |  |
| wall › Kitchen light: On › Previous page | ` | 3 | 11 |  |  |  |
| wall › Lower Thermostat | ACDEGIJLMUV]` | 16 | 59 |  |  |  |
| wall › Lower Thermostat › More | DEGIJ]` | 7 | 63 |  |  |  |
| wall › Lower Thermostat › Movie night: Run | DEGIJLM | 8 | 20 |  |  |  |
| wall › Lower Thermostat › Next page | ` | 1 | 7 |  |  |  |
| wall › Lower Thermostat › Previous page | ` | 2 | 9 |  |  |  |
| wall › Lower Thermostat › Raise Thermostat | D` | 2 | 11 |  |  |  |
| wall › More | ACDEGIJLMUV]` | 13 | 118 |  |  |  |
| wall › More › Edit the wall | DEGIM]` | 18 | 147 |  |  |  |
| wall › More › Leave the wall | DEGIM]` | 30 | 354 |  |  |  |
| wall › More › Refresh the screen | EG | 2 | 7 |  |  |  |
| wall › Movie night: Run | ACDEGIJLMUV]` | 18 | 44 |  |  |  |
| wall › Movie night: Run › Kitchen light: On | DI | 2 | 4 |  |  |  |
| wall › Movie night: Run › Lower Thermostat | EIL]` | 5 | 20 |  |  |  |
| wall › Movie night: Run › More | L | 1 | 7 |  |  |  |
| wall › Movie night: Run › Next page | ` | 1 | 7 |  |  |  |
| wall › Movie night: Run › Previous page | L` | 5 | 20 |  |  |  |
| wall › Movie night: Run › Raise Thermostat | DEJM]` | 6 | 17 |  |  |  |
| wall › Next page | L` | 3 | 16 |  |  |  |
| wall › Next page › Lower Thermostat | L` | 2 | 14 |  |  |  |
| wall › Next page › More | L` | 2 | 14 |  |  |  |
| wall › Next page › Movie night: Run | L` | 3 | 16 |  |  |  |
| wall › Next page › Raise Thermostat | L` | 2 | 14 |  |  |  |
| wall › Raise Thermostat | ACDEGIJLMUV]` | 16 | 59 |  |  |  |
| wall › Raise Thermostat › Kitchen light: Off | E | 1 | 4 |  |  |  |
| wall › Raise Thermostat › Lower Thermostat | I | 1 | 3 |  |  |  |
| wall › Raise Thermostat › More | DEGIM] | 6 | 56 |  |  |  |
| wall › Raise Thermostat › Movie night: Run | GM] | 5 | 8 |  |  |  |

## wallet

Last swept 2026-12-25 04:13 (UTC). 17 more taps were left out (the limit of taps for one app).

| Screen | Looks | Pictures | Controls measured | Fault | Mended | On the Kindle |
|---|---|---|---|---|---|---|
| wallet | ACDEFIJKLMNUV^_`a | 32 | 373 |  |  | 25 Dec: 100 %, 140 % serif, 140 % Mono |
| wallet › Concert 54QR code · Ended Sat 19 Dec | N | 2 | 26 |  |  |  |
| wallet › Concert 57QR code · Ended Sat 19 Dec | N | 2 | 26 |  |  |  |
| wallet › Concert 60QR code · Ended Sat 19 Dec | N | 2 | 26 |  |  |  |
| wallet › Concert that goes on for much longer than anybody | K_ | 4 | 43 |  |  |  |
| wallet › Concert that goes on for much longer than anybody › Brighter for the scanner | K_ | 3 | 33 |  |  |  |
| wallet › Concert that goes on for much longer than anybody › Edit | K_ | 4 | 48 |  |  |  |
| wallet › ConcertQR code · Ended Sat 19 Dec | CEIJLM` | 14 | 170 |  |  |  |
| wallet › ConcertQR code · Ended Sat 19 Dec › Brighter for the scanner | CEIJLM` | 14 | 170 |  |  |  |
| wallet › ConcertQR code · Ended Sat 19 Dec › Edit | CEIJLM` | 15 | 208 |  |  |  |
| wallet › ConcertQR code · Ended Sat 19 Dec › Next page | L` | 2 | 28 |  |  |  |
| wallet › ConcertQR code · Ended Sun 20 Dec | ADUV | 8 | 88 |  |  |  |
| wallet › ConcertQR code · Ended Sun 20 Dec › Brighter for the scanner | ADUV | 8 | 88 |  |  |  |
| wallet › ConcertQR code · Ended Sun 20 Dec › Edit | ADUV | 8 | 96 |  |  |  |
| wallet › Library card 10Barcode · City library | N | 1 | 13 |  |  |  |
| wallet › Library card 13Barcode · City library | N | 1 | 13 |  |  |  |
| wallet › Library card 1Barcode · City library | Na | 3 | 31 |  |  |  |
| wallet › Library card 1Barcode · City library › Brighter for the scanner | a | 2 | 18 |  |  |  |
| wallet › Library card 1Barcode · City library › Edit | a | 2 | 17 |  |  |  |
| wallet › Library card that goes on for much longer than any | K_ | 4 | 45 |  |  |  |
| wallet › Library card that goes on for much longer than any › Brighter for the scanner | K_ | 3 | 39 |  |  |  |
| wallet › Library card that goes on for much longer than any › Edit | K_ | 4 | 49 |  |  |  |
| wallet › Library cardBarcode · City library | ACDEIJLMUV` | 15 | 170 |  |  |  |
| wallet › Library cardBarcode · City library › Brighter for the scanner | ACDEIJLMUV` | 15 | 170 |  |  |  |
| wallet › Library cardBarcode · City library › Edit | ACDEIJLMUV` | 23 | 308 |  |  |  |
| wallet › Library cardBarcode · City library › Next page | ` | 1 | 13 |  |  |  |
| wallet › New pass | ACDEFIJKLMNUV^_`a | 51 | 2516 |  |  |  |
| wallet › New pass › Add pass | ACDEFIJKLMNUV^_`a | 35 | 413 |  |  |  |
| wallet › New pass › Barcode | ACDEFIJKLMNUV^_`a | 35 | 420 |  |  |  |
| wallet › New pass › Code | ` | 4 | 201 |  |  |  |
| wallet › New pass › EAN-13 | ACDEFIJKLMNUV^_`a | 35 | 413 |  |  |  |
| wallet › New pass › Next page | L | 1 | 19 |  |  |  |
| wallet › New pass › Note | L` | 5 | 257 |  |  |  |
| wallet › New pass › Number | ACDEFIJKLMNUV^_`a | 35 | 421 |  |  |  |
| wallet › New pass › QR | ACDEFIJKLMNUV^_`a | 35 | 413 |  |  |  |
| wallet › New pass › Valid until: No end date | ACDEFIJKLMNUV^_`a | 17 | 932 |  |  |  |
| wallet › Next page | ` | 1 | 11 |  |  |  |
| wallet › Train to Porto 11QR code · Until Tue 29 Dec · Coac | Na | 4 | 46 |  |  |  |
| wallet › Train to Porto 11QR code · Until Tue 29 Dec · Coac › Brighter for the scanner | Na | 4 | 46 |  |  |  |
| wallet › Train to Porto 11QR code · Until Tue 29 Dec · Coac › Edit | Na | 4 | 48 |  |  |  |
| wallet › Train to Porto 14QR code · Until Tue 29 Dec · Coac | Na | 4 | 46 |  |  |  |
| wallet › Train to Porto 14QR code · Until Tue 29 Dec · Coac › Brighter for the scanner | Na | 4 | 46 |  |  |  |
| wallet › Train to Porto 17QR code · Until Tue 29 Dec · Coac | Na | 4 | 46 |  |  |  |
| wallet › Train to Porto 17QR code · Until Tue 29 Dec · Coac › Brighter for the scanner | Na | 4 | 46 |  |  |  |
| wallet › Train to Porto 2QR code · Until Tue 29 Dec · Coach | Na | 4 | 46 |  |  |  |
| wallet › Train to Porto 2QR code · Until Tue 29 Dec · Coach › Brighter for the scanner | a | 2 | 20 |  |  |  |
| wallet › Train to Porto 5QR code · Until Tue 29 Dec · Coach | Na | 4 | 46 |  |  |  |
| wallet › Train to Porto 5QR code · Until Tue 29 Dec · Coach › Brighter for the scanner | a | 2 | 20 |  |  |  |
| wallet › Train to Porto 8QR code · Until Tue 29 Dec · Coach | Na | 4 | 46 |  |  |  |
| wallet › Train to Porto 8QR code · Until Tue 29 Dec · Coach › Brighter for the scanner | a | 2 | 20 |  |  |  |
| wallet › Train to Porto that goes on for much longer than a | K_ | 4 | 42 |  |  |  |
| wallet › Train to Porto that goes on for much longer than a › Brighter for the scanner | K_ | 2 | 24 |  |  |  |
| wallet › Train to Porto that goes on for much longer than a › Edit | K_ | 4 | 48 |  |  |  |
| wallet › Train to PortoQR code · Until Tue 29 Dec · Coach 4 | CEIJLM` | 14 | 174 |  |  |  |
| wallet › Train to PortoQR code · Until Tue 29 Dec · Coach 4 › Brighter for the scanner | CEIJLM` | 14 | 174 |  |  |  |
| wallet › Train to PortoQR code · Until Tue 29 Dec · Coach 4 › Edit | CEIJLM` | 15 | 208 |  |  |  |
| wallet › Train to PortoQR code · Until Tue 29 Dec · Coach 4 › Next page | L` | 2 | 29 |  |  |  |
| wallet › Train to PortoQR code · Until Wed 30 Dec · Coach 4 | ADUV | 8 | 92 |  |  |  |
| wallet › Train to PortoQR code · Until Wed 30 Dec · Coach 4 › Brighter for the scanner | ADUV | 8 | 92 |  |  |  |
| wallet › Train to PortoQR code · Until Wed 30 Dec · Coach 4 › Edit | ADUV | 8 | 96 |  |  |  |

## weather

Last swept 2026-12-29 16:44 (UTC). 47 more taps were left out (the limit of taps for one app). Hours crowded in Mono and at 140%; yesterday's forecast shown as today's without Wi‑Fi.

| Screen | Looks | Pictures | Controls measured | Fault | Mended | On the Kindle |
|---|---|---|---|---|---|---|
| weather | ACDEGIJLMUV]` | 36 | 1305 | Hours crowded in Mono and at 140%; yesterday's forecast shown as today's without Wi‑Fi. | Every second hour; the saved week goes on by the clock. | 25 Dec: 100 %, 140 % serif, 140 % Mono |
| weather › A clear day: Pip is out in its garden. | A | 1 | 18 |  |  |  |
| weather › A clear day: Pip is out in its garden. › About | A | 1 | 14 |  |  |  |
| weather › A clear day: Pip is out in its garden. › Feed | A | 1 | 34 |  |  |  |
| weather › A clear day: Pip is out in its garden. › Heal | A | 1 | 4 |  |  |  |
| weather › A clear day: Pip is out in its garden. › How it is | A | 1 | 13 |  |  |  |
| weather › A clear day: Pip is out in its garden. › Its book | A | 1 | 6 |  |  |  |
| weather › A clear day: Pip is out in its garden. › Its places | A | 1 | 7 |  |  |  |
| weather › A clear day: Pip is out in its garden. › Its things | A | 6 | 84 |  |  |  |
| weather › A clear day: Pip is out in its garden. › Play | A | 1 | 7 |  |  |  |
| weather › A clear day: Pip is out in its garden. › Stroke Pip | A | 1 | 18 |  |  |  |
| weather › A clear day: Pip is out in its garden. › The lamp | A | 1 | 18 |  |  |  |
| weather › A clear day: Pip is out in its garden. › Tickle Pip | A | 1 | 18 |  |  |  |
| weather › A clear day: Pip is out in its garden. › Wash | A | 1 | 5 |  |  |  |
| weather › A clear day: Pip is out in its garden. › What lies on the floor | A | 1 | 18 |  |  |  |
| weather › A clear day: Pip is out in its garden. › hold Stroke Pip | A | 1 | 18 |  |  |  |
| weather › A clear night: Pip looks at the stars. | CM | 2 | 30 |  |  |  |
| weather › A clear night: Pip looks at the stars. › Feed | CM | 4 | 80 |  |  |  |
| weather › A clear night: Pip looks at the stars. › Heal | CM | 2 | 7 |  |  |  |
| weather › A clear night: Pip looks at the stars. › How it is | CM | 3 | 28 | OPEN: OFF box "Close to you " 267x237: content 246x33, gaps L10 R11 T100 B104 <- top 100 vs bottom 104 |  |  |
| weather › A clear night: Pip looks at the stars. › More | M | 1 | 10 |  |  |  |
| weather › A clear night: Pip looks at the stars. › Play | CM | 3 | 15 |  |  |  |
| weather › A clear night: Pip looks at the stars. › Stroke Pip | M | 1 | 12 |  |  |  |
| weather › A clear night: Pip looks at the stars. › The lamp | CM | 2 | 30 |  |  |  |
| weather › A clear night: Pip looks at the stars. › Tickle Pip | CM | 2 | 30 |  |  |  |
| weather › A clear night: Pip looks at the stars. › Wash | CM | 3 | 13 |  |  |  |
| weather › A clear night: Pip looks at the stars. › What lies on the floor | CM | 2 | 30 |  |  |  |
| weather › A clear night: Pip looks at the stars. › hold Stroke Pip | M | 1 | 12 |  |  |  |
| weather › Feels like, 10°, by the hour | A | 1 | 64 |  |  |  |
| weather › Feels like, 10°, by the hour › Humidity | A | 1 | 40 |  |  |  |
| weather › Feels like, 10°, by the hour › Rain | A | 1 | 64 |  |  |  |
| weather › Feels like, 10°, by the hour › The day after | A | 2 | 182 |  |  |  |
| weather › Feels like, 10°, by the hour › The day before | A | 1 | 64 |  |  |  |
| weather › Feels like, 10°, by the hour › Wind | A | 1 | 64 |  |  |  |
| weather › Feels like, 9°, by the hour | C | 1 | 64 |  |  |  |
| weather › Feels like, 9°, by the hour › Humidity | C | 1 | 40 |  |  |  |
| weather › Feels like, 9°, by the hour › Rain | C | 1 | 64 |  |  |  |
| weather › Feels like, 9°, by the hour › The day after | C | 2 | 182 |  |  |  |
| weather › Feels like, 9°, by the hour › The day before | C | 1 | 64 |  |  |  |
| weather › Feels like, 9°, by the hour › Wind | C | 1 | 64 |  |  |  |
| weather › Feels, 10°, by the hour | M | 3 | 90 |  |  |  |
| weather › Feels, 10°, by the hour › Humidity | M | 2 | 42 |  |  |  |
| weather › Feels, 10°, by the hour › Rain | M | 3 | 90 |  |  |  |
| weather › Feels, 10°, by the hour › The day after | M | 4 | 126 |  |  |  |
| weather › Feels, 10°, by the hour › The day before | M | 3 | 90 |  |  |  |
| weather › Feels, 10°, by the hour › Wind | M | 3 | 90 |  |  |  |
| weather › Feels, 9°, by the hour | UV` | 6 | 165 |  |  |  |
| weather › Feels, 9°, by the hour › Next page | ` | 1 | 35 |  |  |  |
| weather › Feels, 9°, by the hour › Rain | UV` | 6 | 165 |  |  |  |
| weather › Fri 1, by the hour | ACM | 8 | 490 |  |  |  |
| weather › Fri 1, by the hour › Humidity | ACM | 8 | 310 |  |  |  |
| weather › Fri 1, by the hour › Rain | ACM | 8 | 490 |  |  |  |
| weather › Fri 1, by the hour › The day after | AC | 4 | 364 |  |  |  |
| weather › Fri 1, by the hour › Wind | ACM | 8 | 490 |  |  |  |
| weather › Humidity, 57%, by the hour | A | 1 | 40 |  |  |  |
| weather › Humidity, 57%, by the hour › The day after | A | 2 | 110 |  |  |  |
| weather › Humidity, 60%, by the hour | M | 2 | 42 |  |  |  |
| weather › Humidity, 60%, by the hour › The day after | M | 4 | 90 |  |  |  |
| weather › Humidity, 62%, by the hour | C | 1 | 40 |  |  |  |
| weather › Humidity, 91%, by the hour | UV` | 6 | 114 |  |  |  |
| weather › Humidity, 91%, by the hour › Next page | ` | 1 | 23 |  |  |  |
| weather › Humidity, 91%, by the hour › The day after | UV` | 13 | 300 |  |  |  |
| weather › Mon 28, by the hour | UV` | 13 | 414 |  |  |  |
| weather › Mon 28, by the hour › Humidity | UV | 8 | 180 |  |  |  |
| weather › Mon 28, by the hour › Rain | UV | 8 | 246 |  |  |  |
| weather › Mon 28, by the hour › Wind | UV | 8 | 246 |  |  |  |
| weather › Mon 4, by the hour | ACM | 8 | 490 |  |  |  |
| weather › Mon 4, by the hour › Humidity | ACM | 8 | 310 |  |  |  |
| weather › Mon 4, by the hour › Rain | ACM | 8 | 490 |  |  |  |
| weather › Mon 4, by the hour › The day after | C | 2 | 182 |  |  |  |
| weather › Mon 4, by the hour › Wind | ACM | 8 | 490 |  |  |  |
| weather › More | ACDEGIJLMUV]` | 13 | 117 | measured off, but right: Mono's ° is lower on the page than in the measuring: °C, km/h beside it, on the same line, is even |  |  |
| weather › More › Change home city | ACDEGIJLMUV]` | 13 | 624 |  |  |  |
| weather › More › Saved places | ACM | 3 | 41 |  |  |  |
| weather › More › Use °F and mph | ACDEGIJLMUV]` | 36 | 1220 |  |  |  |
| weather › Next page | L` | 5 | 140 |  |  |  |
| weather › Next page › More | L` | 2 | 11 |  |  |  |
| weather › Places | ACDEGIJLMUV]` | 13 | 170 |  |  |  |
| weather › Places › Add place | ACDEGIJLMUV]` | 13 | 624 |  |  |  |
| weather › Places › AthensHome city | ACM | 10 | 442 |  |  |  |
| weather › Places › LisbonLisbon, Portugal | ACDEGIJLMUV]` | 34 | 1094 | measured off, but right: Measured in the picture (Weather, the week at 140 % with larger targets, 28 Dec evening): between its row's dividing lines the ink of Sun 3 has 54 px above and 53 below, as the rows over it (54 and 54, 55 and 54, 55 and 53, 54 and 53); the measuring took the label's own cell |  |  |
| weather › Places › OsloOslo, Norway | ACDEGIJLMUV]` | 34 | 1182 | measured off, but right: Measured in the picture (Weather, the week at 140 % with larger targets, 28 Dec evening): between its row's dividing lines the ink of Sun 3 has 54 px above and 53 below, as the rows over it (54 and 54, 55 and 54, 55 and 53, 54 and 53); the measuring took the label's own cell |  |  |
| weather › Places › Remove | ACDEGIJLMUV]` | 13 | 39 |  |  |  |
| weather › Sat 2, by the hour | ACM | 8 | 490 |  |  |  |
| weather › Sat 2, by the hour › Humidity | ACM | 8 | 310 |  |  |  |
| weather › Sat 2, by the hour › Rain | ACM | 8 | 490 |  |  |  |
| weather › Sat 2, by the hour › Temperature | M | 4 | 126 |  |  |  |
| weather › Sat 2, by the hour › The day after | ACM | 8 | 490 |  |  |  |
| weather › Sat 2, by the hour › The day before | M | 4 | 126 |  |  |  |
| weather › Sat 2, by the hour › Wind | ACM | 8 | 490 |  |  |  |
| weather › Sun 27, by the hour | UV` | 13 | 414 |  |  |  |
| weather › Sun 27, by the hour › Humidity | UV | 8 | 180 |  |  |  |
| weather › Sun 27, by the hour › Rain | UV | 8 | 246 |  |  |  |
| weather › Sun 27, by the hour › Wind | UV | 8 | 246 |  |  |  |
| weather › Sun 3, by the hour | ACM | 8 | 490 |  |  |  |
| weather › Sun 3, by the hour › Humidity | ACM | 8 | 310 |  |  |  |
| weather › Sun 3, by the hour › Rain | ACM | 8 | 490 |  |  |  |
| weather › Sun 3, by the hour › The day after | AM | 6 | 308 |  |  |  |
| weather › Sun 3, by the hour › Wind | ACM | 8 | 490 |  |  |  |
| weather › Thu 31, by the hour | ACMUV` | 21 | 904 |  |  |  |
| weather › Thu 31, by the hour › Humidity | ACM | 8 | 310 |  |  |  |
| weather › Thu 31, by the hour › Rain | ACM | 8 | 490 |  |  |  |
| weather › Thu 31, by the hour › Temperature | CM | 6 | 308 |  |  |  |
| weather › Thu 31, by the hour › The day after | AC | 4 | 364 |  |  |  |
| weather › Thu 31, by the hour › Wind | ACM | 8 | 490 |  |  |  |
| weather › Tomorrow, by the hour | ACMUV` | 21 | 904 |  |  |  |
| weather › Tomorrow, by the hour › Humidity | C | 2 | 110 |  |  |  |
| weather › Tomorrow, by the hour › Rain | ACMUV | 17 | 773 |  |  |  |
| weather › Tomorrow, by the hour › The day after | AM | 6 | 308 |  |  |  |
| weather › Tue 29, by the hour | UV` | 13 | 414 |  |  |  |
| weather › Wed 30, by the hour | UV` | 13 | 414 |  |  |  |
| weather › Wind, 3 km/h, by the hour | ACM | 5 | 218 |  |  |  |
| weather › Wind, 3 km/h, by the hour › The day after | ACM | 8 | 490 |  |  |  |
| weather › Wind, 4 km/h, by the hour | UV` | 6 | 147 |  |  |  |
| weather › Wind, 4 km/h, by the hour › Next page | ` | 1 | 35 |  |  |  |
| weather › Wind, 4 km/h, by the hour › The day after | UV` | 13 | 402 |  |  |  |

## web

Last swept 2026-12-26 07:13 (UTC). 19 more taps were left out (the limit of taps for one app).

| Screen | Looks | Pictures | Controls measured | Fault | Mended | On the Kindle |
|---|---|---|---|---|---|---|
| web | ACDEFGIJKLMNUV]^_`a | 27 | 337 |  |  | 25 Dec: 100 %, 140 % serif, 140 % Mono |
| web › A page long enough for more than one part, with a | ACDEGIJKLMNUV]_`a | 102 | 870 |  |  |  |
| web › A page long enough for more than one part, with a › More | ACDEGIMUV]_a | 18 | 280 |  |  |  |
| web › Harbour Gazette127.0.0.1 | ACDEGIJKLMNUV]_`a | 82 | 753 |  |  |  |
| web › Harbour Gazette127.0.0.1 › More | ACDEGIKLMNUV]_a | 21 | 330 |  |  |  |
| web › Harbour Gazette127.0.0.1 › Next page | L | 3 | 39 |  |  |  |
| web › Harbour Gazette127.0.0.1 › Remove the bookmark | ACDEGIKLMNUV]_a | 71 | 638 |  |  |  |
| web › Harbour Gazette127.0.0.1 › Search the Gazette | ACDEGIKLMNUV]_a | 72 | 3559 |  |  |  |
| web › More | ACDEFGIJKLMNUV]^_`a | 19 | 116 |  |  |  |
| web › More › Clear browsing data | ACDEFGIJKLMNUV]^_a | 18 | 54 |  |  |  |
| web › More › Pictures in pages: on | ACDEFGIJKLMNUV]^_a | 24 | 288 |  |  |  |
| web › Next page | ` | 2 | 25 |  |  |  |
| web › Options for Harbour Gazette | ACDEGIJKLMNUV]_`a | 17 | 104 |  |  |  |
| web › Options for Harbour Gazette › Remove | ACDEGIJKLMNUV]_a | 22 | 256 |  |  |  |
| web › Options for Harbour Gazette › Rename | ACDGIJKLMNUV]_a | 15 | 720 |  |  |  |
| web › Options for The storm - Harbour Gazette | ACDEGIJKLMNUV]_`a | 17 | 104 |  |  |  |
| web › Options for The storm - Harbour Gazette › Remove | ACDEGIKLMNUV]_a | 21 | 243 |  |  |  |
| web › Options for The storm - Harbour Gazette › Rename | E | 1 | 48 |  |  |  |
| web › Search or an address | ADUV` | 15 | 778 |  |  |  |
| web › Search, or type an address | CEFGIJKLMN]^_a | 31 | 1590 |  |  |  |
| web › Search, or type an address › Harbour Gazette127.0.0.1 | L | 3 | 39 |  |  |  |
| web › Sign in127.0.0.1 | ACDEGIJKLMNUV]_`a | 35 | 415 | measured off, but right: its middle is 1.6 px above the button's: letters of 55.2 px on whole pixels |  |  |
| web › Sign in127.0.0.1 › A note | ACDEGIMUV]_a | 24 | 1234 | measured off, but right: its middle is 1.6 px above the button's: letters of 55.2 px on whole pixels |  |  |
| web › Sign in127.0.0.1 › Bookmark this page | ACDEGIKMNUV]_a | 28 | 314 | measured off, but right: its middle is 1.6 px above the button's: letters of 55.2 px on whole pixels |  |  |
| web › Sign in127.0.0.1 › Language: English | ACDEGIMUV]_a | 12 | 77 |  |  |  |
| web › Sign in127.0.0.1 › More | ACDEGIMUV]_a | 18 | 280 |  |  |  |
| web › Sign in127.0.0.1 › Name | ADEGIMUV]_a | 34 | 1728 | measured off, but right: its middle is 1.6 px above the button's: letters of 55.2 px on whole pixels |  |  |
| web › Sign in127.0.0.1 › Password | C | 2 | 102 |  |  |  |
| web › The storm - Harbour Gazette127.0.0.1 | ACDEGIJKLMNUV]_`a | 82 | 758 |  |  |  |
| web › The storm - Harbour Gazette127.0.0.1 › More | ACDEGIKMNUV]_a | 20 | 316 |  |  |  |
| web › The storm - Harbour Gazette127.0.0.1 › Remove the bookmark | ACDEGIKMNUV]_a | 64 | 565 |  |  |  |
| web › The storm - Harbour Gazette127.0.0.1 › Show the article alone | ACDEGIKMNUV]_a | 61 | 527 |  |  |  |

## welcome

Last swept 2026-12-25 04:28 (UTC).

| Screen | Looks | Pictures | Controls measured | Fault | Mended | On the Kindle |
|---|---|---|---|---|---|---|
| welcome | ACDEIJLMUV` | 12 | 24 |  |  |  |
| welcome › Get started | ACDEIJLMUV` | 11 | 33 |  |  |  |
| welcome › Get started › Continue | ACDEIJLMUV` | 12 | 107 |  |  |  |
| welcome › Get started › Your name | ACDEIJLMUV` | 11 | 524 |  |  |  |

## wiki

Last swept 2026-12-26 07:21 (UTC). 63 more taps were left out (the limit of taps for one app). Facts broken in two (“300–/400”), formulas gone, contents that didn't scroll.

| Screen | Looks | Pictures | Controls measured | Fault | Mended | On the Kindle |
|---|---|---|---|---|---|---|
| wiki | ACDEFGIJKLMNUV]^_`a | 54 | 667 | Facts broken in two (“300–/400”), formulas gone, contents that didn't scroll. | All three. | 25 Dec: 100 %, 140 % serif, 140 % Mono |
| wiki › 10 more from this day | CDEFIJKLMUV^_` | 60 | 549 |  |  |  |
| wiki › 10 more from this day › 1914The Royal Navy armed trawler Night Hawk sank a | DV | 12 | 108 |  |  |  |
| wiki › 10 more from this day › 1914World War I: British and German soldiers inter | CEIM | 24 | 234 |  |  |  |
| wiki › 10 more from this day › 1918Forces united in the Kingdom of Serbs, Croats | CEIM | 24 | 238 |  |  |  |
| wiki › 10 more from this day › 1925Winnie-the-Pooh first appeared by name in a ch | CEIM | 24 | 236 |  |  |  |
| wiki › 10 more from this day › 1927The Việt Nam Quốc Dân Đảng, a revolutionary so | DV | 12 | 108 | measured off, but right: a title with k or brackets: centred by its capitals |  |  |
| wiki › 10 more from this day › 1953A railway bridge at Tangiwai on New Zealand's | CEIM | 24 | 238 |  |  |  |
| wiki › 10 more from this day › 1955According to legend, the NORAD Tracks Santa pr | CEIM | 24 | 240 |  |  |  |
| wiki › 10 more from this day › 1964The Viet Cong bombed the Brinks Hotel in Saigo | CEIM | 24 | 240 |  |  |  |
| wiki › 10 more from this day › 1968Apollo 8, with the astronauts Jim Lovell, Will | CEIM | 24 | 236 |  |  |  |
| wiki › 10 more from this day › 1968Families of striking Dalit workers were massac | DV | 12 | 108 |  |  |  |
| wiki › 10 more from this day › 1973The U.S. Congress granted home rule to Washing | CEFIM | 30 | 298 |  |  |  |
| wiki › 10 more from this day › 1979The Soviet government deployed troops in Afgha | CEFIM | 30 | 300 |  |  |  |
| wiki › 10 more from this day › 1989Romanian Revolution: Communist dictator Nicola | DV | 12 | 108 |  |  |  |
| wiki › 10 more from this day › 1990British computer programmer Tim Berners-Lee in | DV | 12 | 108 |  |  |  |
| wiki › 10 more from this day › 1991In a nationally televised speech, Mikhail Gorb | DV | 12 | 106 |  |  |  |
| wiki › 10 more from this day › 1999Jihadists linked to al-Qaeda hijacked Indian A | CEFIM | 30 | 304 |  |  |  |
| wiki › 10 more from this day › 2000Russian president Vladimir Putin signed into l | DV | 12 | 104 |  |  |  |
| wiki › 10 more from this day › 2007A tiger at the San Francisco Zoo escaped from | DV | 12 | 108 |  |  |  |
| wiki › 10 more from this day › 2008The Lord's Resistance Army, a Ugandan rebel gr | CFI | 18 | 194 |  |  |  |
| wiki › 10 more from this day › 2009A fire destroyed Longford's 19th-century St Me | DV | 12 | 108 |  |  |  |
| wiki › 10 more from this day › 2009Aboard Northwest Airlines Flight 253, Umar Far | DV | 12 | 104 | measured off, but right: a title with k or brackets: centred by its capitals |  |  |
| wiki › 10 more from this day › 2021Burmese military forces killed at least 40 civ | I | 6 | 66 |  |  |  |
| wiki › 2008The Lord's Resistance Army, a Ugandan rebel gr | CEFIJKLM` | 54 | 562 |  |  |  |
| wiki › 2008The Lord's Resistance Army, a Ugandan rebel gr › Contents | I | 3 | 0 |  |  |  |
| wiki › 2008The Lord's Resistance Army, a Ugandan rebel gr › Save for reading offline | I | 6 | 66 |  |  |  |
| wiki › 2008The Lord's Resistance Army, a Ugandan rebel gr › Text size | CEIM | 4 | 13 |  |  |  |
| wiki › 2015A violent tornado moved through several suburb | U^_ | 18 | 126 |  |  |  |
| wiki › 2016A Tupolev Tu-154 of the Russian Ministry of De | DV | 12 | 108 |  |  |  |
| wiki › 2016A Tupolev Tu-154 of the Russian Ministry of De › Save for reading offline | V | 6 | 42 |  |  |  |
| wiki › 2016A Tupolev Tu-154 of the Russian Ministry of De › Text size | DV | 2 | 8 |  |  |  |
| wiki › 2021Burmese military forces killed at least 40 civ | CEFIJKLM` | 54 | 564 |  |  |  |
| wiki › 2021Burmese military forces killed at least 40 civ › Contents | C` | 10 | 12 |  |  |  |
| wiki › 2021Burmese military forces killed at least 40 civ › Next page | ` | 6 | 54 |  |  |  |
| wiki › 2021Burmese military forces killed at least 40 civ › Save for reading offline | M | 6 | 42 |  |  |  |
| wiki › 2021Burmese military forces killed at least 40 civ › Text size | EIM | 3 | 10 |  |  |  |
| wiki › 2024After the loss of aircraft systems, Azerbaijan | DV | 12 | 108 |  |  |  |
| wiki › 2024After the loss of aircraft systems, Azerbaijan › Contents | DV | 6 | 37 |  |  |  |
| wiki › 2024After the loss of aircraft systems, Azerbaijan › Save for reading offline | DV | 12 | 108 |  |  |  |
| wiki › 2024After the loss of aircraft systems, Azerbaijan › Text size | DV | 2 | 8 |  |  |  |
| wiki › 2025Israel recognises Somaliland as an independent | U^_ | 18 | 126 |  |  |  |
| wiki › Articles you read show here | F | 2 | 27 |  |  |  |
| wiki › Articles you read show here › More | F | 1 | 6 |  |  |  |
| wiki › Articles you read show here › Search Wikipedia | F | 3 | 153 |  |  |  |
| wiki › Featured todayDowntown LineMass Rapid Transit line | U_ | 12 | 84 | measured off, but right: a title with k or brackets: centred by its capitals |  |  |
| wiki › Featured todayNativity (Christus)Oil on wood panel | CIKLMN` | 42 | 436 |  |  |  |
| wiki › Featured todayNativity (Christus)Oil on wood panel › Contents | C | 1 | 0 |  |  |  |
| wiki › Featured todayNativity (Christus)Oil on wood panel › Next page | ` | 6 | 54 |  |  |  |
| wiki › Featured todayNativity (Christus)Oil on wood panel › Save for reading offline | C | 6 | 66 |  |  |  |
| wiki › Featured todayNativity (Christus)Oil on wood panel › Text size | CIKMN` | 6 | 16 |  |  |  |
| wiki › Featured todayUnser Mund sei voll Lachens, BWV 110 | DV | 12 | 108 | measured off, but right: a title with k or brackets: centred by its capitals |  |  |
| wiki › Featured todayUnser Mund sei voll Lachens, BWV 110 › Text size | DV | 2 | 8 |  |  |  |
| wiki › Lisbon 1Capital city of Portugal · 39 min read | Na | 3 | 37 |  |  |  |
| wiki › Lisbon 1Capital city of Portugal · 39 min read › Remove from Saved | Na | 12 | 157 |  |  |  |
| wiki › Lisbon 1Capital city of Portugal · 39 min read › Text size | Na | 2 | 6 |  |  |  |
| wiki › Lisbon 2Capital city of Portugal · 39 min read | N | 1 | 15 |  |  |  |
| wiki › Lisbon 2Capital city of Portugal · 39 min read › Remove from Saved | N | 6 | 101 |  |  |  |
| wiki › Lisbon 2Capital city of Portugal · 39 min read › Text size | N | 1 | 3 |  |  |  |
| wiki › Lisbon 3Capital city of Portugal · 39 min read | N | 1 | 15 |  |  |  |
| wiki › Lisbon 3Capital city of Portugal · 39 min read › Remove from Saved | N | 6 | 101 |  |  |  |
| wiki › Lisbon 3Capital city of Portugal · 39 min read › Text size | N | 1 | 3 |  |  |  |
| wiki › Lisbon that goes on for much longer than anybody w | K_ | 3 | 34 |  |  |  |
| wiki › Lisbon that goes on for much longer than anybody w › Remove from Saved | K | 2 | 28 |  |  |  |
| wiki › Lisbon that goes on for much longer than anybody w › Text size | K | 1 | 3 |  |  |  |
| wiki › LisbonCapital city of Portugal | ACDEJLV` | 48 | 498 |  |  |  |
| wiki › LisbonCapital city of Portugal · 39 min read | ACDEGIJLMUV]` | 69 | 679 |  |  |  |
| wiki › LisbonCapital city of Portugal · 39 min read › Contents | CDV` | 24 | 91 |  |  |  |
| wiki › LisbonCapital city of Portugal · 39 min read › Next page | ` | 6 | 54 |  |  |  |
| wiki › LisbonCapital city of Portugal · 39 min read › Remove from Saved | CDEM` | 30 | 294 |  |  |  |
| wiki › LisbonCapital city of Portugal · 39 min read › Text size | ACDEGIMV]` | 10 | 32 |  |  |  |
| wiki › LisbonCapital city of Portugal › Remove from Saved | C | 6 | 66 |  |  |  |
| wiki › More | ACDEFGIJKLMNUV]^_`a | 19 | 164 |  |  |  |
| wiki › More › Clear recent articles | ACDEGIJKLMNV]`a | 42 | 530 |  |  |  |
| wiki › More › Language: English | ACDEFGIJKLMV]`a | 31 | 677 |  |  |  |
| wiki › More › Offline packs | ACDEFGIJKLMNV]`a | 21 | 247 |  |  |  |
| wiki › Next page | L` | 4 | 50 |  |  |  |
| wiki › Next page › LisbonCapital city of Portugal · 39 min read | ` | 6 | 54 |  |  |  |
| wiki › Next page › More | ` | 1 | 5 |  |  |  |
| wiki › Next page › Random article | ` | 4 | 38 |  |  |  |
| wiki › Next page › TramVehicle running on rails along streets | ` | 6 | 54 |  |  |  |
| wiki › Previous page | L | 2 | 34 |  |  |  |
| wiki › Random article | ACDEFGIJKLMNUV]^_`a | 72 | 648 |  |  |  |
| wiki › Random article › Contents | CENVa | 9 | 24 |  |  |  |
| wiki › Random article › Next page | L` | 10 | 108 |  |  |  |
| wiki › Random article › Previous page | L` | 12 | 134 |  |  |  |
| wiki › Random article › Save for reading offline | ACDIJKLMVa | 44 | 412 | measured off, but right: a title with k or brackets: centred by its capitals |  |  |
| wiki › Random article › Text size | ACEFIJKLVa | 10 | 31 |  |  |  |
| wiki › Save an article to read it without Wi‑Fi | ^ | 3 | 29 |  |  |  |
| wiki › Search Wikipedia | ACDEFGIJKLMNUV]^_`a | 81 | 4166 |  |  |  |
| wiki › Search Wikipedia › 10 more from this day | A | 3 | 52 |  |  |  |
| wiki › Search Wikipedia › 2008The Lord's Resistance Army, a Ugandan rebel gr | CEM | 18 | 174 |  |  |  |
| wiki › Search Wikipedia › 2016A Tupolev Tu-154 of the Russian Ministry of De | AD | 12 | 132 |  |  |  |
| wiki › Search Wikipedia › 2021Burmese military forces killed at least 40 civ | EK | 12 | 132 |  |  |  |
| wiki › Search Wikipedia › 2024After the loss of aircraft systems, Azerbaijan | AV | 12 | 108 |  |  |  |
| wiki › Search Wikipedia › Featured todayNativity (Christus)Oil on wood panel | CM`a | 24 | 204 |  |  |  |
| wiki › Search Wikipedia › Featured todayUnser Mund sei voll Lachens, BWV 110 | DV | 12 | 108 | measured off, but right: a title with k or brackets: centred by its capitals |  |  |
| wiki › Search Wikipedia › Lisbon 2Capital city of Portugal · 39 min read | a | 2 | 22 |  |  |  |
| wiki › Search Wikipedia › Lisbon 3Capital city of Portugal · 39 min read | a | 2 | 22 |  |  |  |
| wiki › Search Wikipedia › LisbonCapital city of Portugal | CDLM` | 30 | 304 |  |  |  |
| wiki › Search Wikipedia › LisbonCapital city of Portugal · 39 min read | IJLMV` | 36 | 340 |  |  |  |
| wiki › Search Wikipedia › More | AEF | 3 | 29 |  |  |  |
| wiki › Search Wikipedia › Random article | ACDEFIJKLMNV`a | 61 | 612 |  |  |  |
| wiki › Search Wikipedia › TramVehicle running on rails along streets | DIMV` | 30 | 270 |  |  |  |
| wiki › Tram that goes on for much longer than anybody wou | K_ | 3 | 28 |  |  |  |
| wiki › Tram that goes on for much longer than anybody wou › Text size | K | 1 | 3 |  |  |  |
| wiki › TramVehicle running on rails along streets | ACDEGIJLMUV]` | 69 | 681 |  |  |  |
| wiki › TramVehicle running on rails along streets › Contents | C | 6 | 0 |  |  |  |
| wiki › TramVehicle running on rails along streets › Next page | ` | 6 | 54 |  |  |  |
| wiki › TramVehicle running on rails along streets › Save for reading offline | ACM | 18 | 174 |  |  |  |
| wiki › TramVehicle running on rails along streets › Text size | ACDEGIMV]` | 10 | 32 |  |  |  |
