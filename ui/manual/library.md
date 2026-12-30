Your books, sorted and searchable.

- **Continue reading** at the top shows the book you’re in, with its real progress (from KindleOS’s own reader, the Kindle reader’s records and KOReader) and how long it will take at your pace over the last two weeks. Tap it to open the book. A book you delete is no longer offered there; put it back in its place and it is, where you stopped.
- **Reading** opens your reading page (below).
- **Search titles, authors** (and series), and the chips (**All**, EPUB, PDF and so on) filter the list.
- **Sort**: **Recently added**, **Title (A–Z)**, **Author**, **Series** (in their order) or **Folder**. The last three stand under their names.
- **Where I look** lists the folders the Library shows, each with a switch (below).
- **Refresh** looks for new books. The list opens as it was the last time, and looks again by itself.
- **Receive from your phone** opens Receive.

Tap a book to open it. KindleOS’s own reader opens EPUB, PDF, MOBI, AZW and AZW3, comics (CBZ), Word documents (`.docx`), FictionBook (`.fb2`), RTF and text files (`.txt`); from Files also Markdown and web pages (`.md`, `.html`). Books show by their own title and author; a file that has none shows by its name.

Your books may lie anywhere on the Kindle: in `documents`, or in a folder of your own beside it, with folders inside it. The Library finds them by itself. It leaves out the folders of the Kindle and of KindleOS, and a program’s folder (one with more program files than books, whose manuals aren’t your books). **Where I look** shows every folder it found, with how many books are in it; switch one off, switch a left-out one on, or choose **Add a folder**. A book that lies in two places is listed once, and **About this book** names both.

**What isn’t listed.** The Library lists the books KindleOS reads itself. Two kinds are left out: **locked** books (bought with DRM, or a PDF with a password), which only Amazon’s reader may open, and Amazon’s KFX. A line under the list says how many there are (**Where I look** → **Say what is left out** turns it off). They are still on the Kindle, in its own Library: leave KindleOS to read them there. KindleOS never starts Amazon’s reader by itself: doing so started all of Amazon’s programs, which took over a minute and left the Kindle slow. CBR comics and DjVu aren’t read yet either. In Files such a book is a file like any other: you can beam, rename or delete it, and a tap says why it doesn’t open.

A book’s line says how far it is read (**34%**, or **Finished**). **⋯** beside a book has **Read**, **Beam to another Kindle**, **About this book** (its kind, size, date and file) and **Delete**.

A book begun in the Kindle’s reader or in KOReader opens in KindleOS’s reader as far as you had read it. Articles saved with Receive open with their title, source and section headings; a text file has its own **Text size**.

**The book reader.** The book has the whole screen.

- With **Page by page**, tap the right side to turn the page, the left side to go back. Swipes and arrow keys turn too.
- With **Follow finger**, drag the text; it runs on into the next chapter. A tap on the right or the left side still moves a screenful.
- Tap the top for the menu: **Contents**, **Text**, the bookmark, and the arrows to the chapter before and after. Tap the page to close it.
- **The bookmark** keeps the page: a small ribbon hangs at its top. Tap it again to remove it.
- **Contents** has four parts: **Contents** (the chapters), **Bookmarks** (tap one to open its page, ✕ to remove it), **Highlights** and **Search**. Type a word there and tap Enter: every place it stands is listed as it is found, whatever its capitals and accents. Tapping one opens its page with the word marked; **‹ Back to where you were** at the foot of the page returns.
- **Text** has **Size**, **Font** (Bookerly, Ember, Palatino), **Lines**, **Margins** and **Right edge** (even or ragged) and **Under the page**. It is kept for every book.
- Hold a word for its meaning, Wikipedia or a card. **Find here** looks through the whole book.
- **To highlight**, hold a word, draw the mark over the passage and tap **Highlight**. Tap **Note** in the message that follows to write something on it. Tap highlighted words for their menu: the note, **Copy to Notes**, **Copy**, **Remove the highlight**. (In the page’s top lines, where a tap opens the reader’s own menu, hold a word of it and tap **Highlight**.) All of them come back in the Highlights app and its review.
- **How long it still takes** is in the menu at the bottom, for the chapter and for the book, from how fast you read. **Text → Under the page** puts the chapter’s time under the page, in place of the page number.
- Tap a note’s number and the note shows right there, over the page (a very long one opens in its place). A tap on any other link goes there; **Back to where you were** (**Back** with large text), at the bottom left, returns.
- A chapter starts on a fresh page, a title keeps the text that follows it, and no line is cut, also in books that are badly set.
- Your place is kept, and counts for Continue reading, the Reading page and the lock screen.

To add books, copy them to the Kindle over USB, into `documents` or a folder of your own, or send them with Receive.

PDFs and comics open as pages, as they were printed, with their empty margins cut off.

- Turn, scroll, bookmark and search them like any book. Hold a word on the page for its meaning, or highlight it: the mark lies on the page itself. A link in the page leads on, and **Back to where you were** returns.
- **View** in the menu has what a printed page needs: **Size** (100% to 300%), **At 100%** (**As wide as the screen** or **The whole page**), **Margins** (**Cut off** or **As printed**), **Print** (**As it is** or **Darker**, for pale scans) and **Under the page**.
- Two fingers drawn apart make the page larger, together smaller.
- **Shown as** → **Text** turns a PDF’s words into running text, in your own size and font, at the same place; **Pages** goes back. A scan is only pictures and has no text to show.
- **Contents** → **Go to a page** takes the number of the page.
- In the dark theme the paper is black and photos keep their own light.
- A few PDFs hold pictures of a kind KindleOS doesn’t know yet (JBIG2, some faxes). The page says so; the pages around it read as usual.

**The Reading page** shows your **Streak**, **Best streak** and **Finished** books, the **Last 4 weeks** of reading days, and every book **In progress** and **Finished**. A reading day is one where any book moved forward. Progress shows here within half an hour of reading. It is also on Home (the Continue reading widget) and on Today.

**KOReader**, another reader, is in the Store: it can be put on the Kindle and opened from Home. Your books open in KindleOS’s reader, not in KOReader.

Reading progress from the Kindle reader needs the `sqlite3` tool on the Kindle; without it, only KOReader’s and KindleOS’s own progress is read.
