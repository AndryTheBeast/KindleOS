package main

import (
	"archive/zip"
	"bytes"
	"fmt"
	"strings"
)

// selftestStory is a small book with people in it: three chapters, and who
// comes up in each is known (bookwho_test.go, 70-petread.js). The Companion
// reads along with it: who is who up to the page reached, a quiz, the words.
var selftestStory = []string{
	`<h2>Chapter One</h2>
<p>It was late when Elizabeth Bennet came down the stairs. The house was quiet and the rain had stopped an hour ago.</p>
<p>“Then you have seen him,” said Elizabeth. She put the letter on the table and looked at her sister for a long while.</p>
<p>“I have,” Jane replied. “Mr. Darcy was at the gate this morning, and he would not come in.”</p>
<p>Elizabeth laughed. It was not like Mr. Darcy to stand at a gate, and she told Jane so before the candle went out.</p>
<p>Elizabeth and Jane walked to Meryton in the afternoon, and Meryton was full of soldiers with nothing to do.</p>
<p>Jane thought of the letter again that evening, and Elizabeth Bennet thought of nothing else at all.</p>`,
	`<h2>Chapter Two</h2>
<p>In the morning Mr. Darcy rode to Meryton alone. The road was wet, and the horse disliked every puddle of it.</p>
<p>“Will you not stay?” asked Jane. Elizabeth shook her head and gathered the umbrellas from the hallway.</p>
<p>Darcy said nothing to Elizabeth at the gate. Then he bowed, and Jane saw that he was smiling a little.</p>
<p>It rained again in Meryton that night, and Mrs. Bennet complained about the carriage until the lamps were lit.</p>
<p>Mrs. Bennet spoke of the carriage at breakfast too, and Mr. Bennet read his newspaper behind the teapot.</p>
<p>Mr. Bennet looked up only once. “Mrs. Bennet,” he said, “the carriage is in the stable, exactly where it was.”</p>`,
	`<h2>Chapter Three</h2>
<p>Nobody had expected Wickham. He arrived on a Thursday with a trunk, and Wickham smiled at everybody in the room.</p>
<p>“So this is Longbourn,” said Wickham. Elizabeth watched Wickham from the window and did not like what she saw.</p>
<p>Later Wickham told Jane a long story, and Wickham laughed at the end of it by himself.</p>` + storyRain() + `
<p>Then Charlotte came up the lane with a basket of eggs. “You are late,” said Charlotte, and nobody minded in the least.</p>
<p>All evening Charlotte talked of the flood, and Charlotte laughed more than anybody in the house.</p>`,
}

// storyRain is a fortnight of rain with nobody in it: the third chapter is
// longer than a page at every text size, and who comes after it (Charlotte)
// is not known on the chapter's first page.
func storyRain() string {
	var b strings.Builder
	for _, day := range []string{"first", "second", "third", "fourth", "fifth", "sixth", "seventh", "eighth", "ninth", "tenth", "eleventh", "twelfth", "thirteenth", "fourteenth"} {
		b.WriteString("\n<p>On the " + day + " day the rain went on over the fields, and the road to the village lay under water from the bridge to the mill. Nothing was said at dinner that had not been said the day before, and the clock in the hall was wound at ten.</p>")
	}
	return b.String()
}

// storyBook is selftestStory as a book: a file and a line of the contents
// for each chapter.
func storyBook() []byte {
	var buf bytes.Buffer
	zw := zip.NewWriter(&buf)
	w, _ := zw.CreateHeader(&zip.FileHeader{Name: "mimetype", Method: zip.Store})
	_, _ = w.Write([]byte("application/epub+zip"))
	put := func(name, s string) {
		w, _ := zw.Create(name)
		_, _ = w.Write([]byte(s))
	}
	var items, refs, toc strings.Builder
	names := []string{"One", "Two", "Three"}
	for i, ch := range selftestStory {
		put(fmt.Sprintf("c%d.xhtml", i+1), `<html xmlns="http://www.w3.org/1999/xhtml"><head><title/></head><body>`+ch+`</body></html>`)
		fmt.Fprintf(&items, `<item id="c%d" href="c%d.xhtml" media-type="application/xhtml+xml"/>`, i+1, i+1)
		fmt.Fprintf(&refs, `<itemref idref="c%d"/>`, i+1)
		fmt.Fprintf(&toc, `<li><a href="c%d.xhtml">Chapter %s</a></li>`, i+1, names[i%len(names)])
	}
	put("nav.xhtml", `<html xmlns:epub="http://www.idpf.org/2007/ops"><body><nav epub:type="toc"><ol>`+toc.String()+`</ol></nav></body></html>`)
	put("META-INF/container.xml", `<?xml version="1.0"?><container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container"><rootfiles><rootfile full-path="book.opf" media-type="application/oebps-package+xml"/></rootfiles></container>`)
	put("book.opf", `<?xml version="1.0"?><package xmlns="http://www.idpf.org/2007/opf" version="3.0"><metadata xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:title>Self-test People</dc:title><dc:creator>KindleOS</dc:creator><dc:language>en</dc:language></metadata><manifest>`+items.String()+`<item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/></manifest><spine>`+refs.String()+`</spine></package>`)
	_ = zw.Close()
	return buf.Bytes()
}
