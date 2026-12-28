package tiny_test

import (
	"testing"

	"github.com/AndryTheBeast/KindleOS/kernel/tiny"
	"github.com/AndryTheBeast/KindleOS/kernel/tiny/gen"
)

// The models inside kosd are those that the sentences, the kinds and the
// features of today give. When this fails: cd kernel && go run ./cmd/tinytrain
func TestModelsAreOfToday(t *testing.T) {
	_, print, err := tiny.Own()
	if err != nil {
		t.Fatal(err)
	}
	if want := gen.Print(gen.TrainN, gen.IntentBits, gen.TagBits, gen.Passes); print != want {
		t.Fatalf("the models in tiny/models were made from other sentences or features (%016x, today %016x): cd kernel && go run ./cmd/tinytrain", print, want)
	}
}

// Every kind of request has ways of saying it in both languages, and the
// maker gives parts that lie where it says.
func TestMadeUpSentences(t *testing.T) {
	seen := map[string]int{}
	for _, s := range gen.Sentences(5, 60) {
		seen[tiny.Intents[s.Intent]+"/"+s.Lang]++
		if s.Text == "" || len(s.Toks) == 0 || len(s.Toks) != len(s.Tags) {
			t.Fatalf("%q: %d words, %d parts", s.Text, len(s.Toks), len(s.Tags))
		}
		if len(s.Text) > 200 {
			t.Errorf("a made-up request of %d letters: %q", len(s.Text), s.Text)
		}
	}
	for _, k := range tiny.Intents {
		for _, l := range []string{"en", "pt"} {
			if seen[k+"/"+l] < 8 {
				t.Errorf("%s in %s: only %d of 60 sentences", k, l, seen[k+"/"+l])
			}
		}
	}
	// the same seed, the same sentences
	a, b := gen.Sentences(9, 3), gen.Sentences(9, 3)
	for i := range a {
		if a[i].Text != b[i].Text {
			t.Fatalf("one seed, two sentences: %q and %q", a[i].Text, b[i].Text)
		}
	}
}

// How well the models understand what a person typed. said.txt is the set to
// work with; said2.txt is kept apart and nothing is ever mended to make one of
// its lines pass: its figure is the one that is told.
func TestUnderstandsWhatIsSaid(t *testing.T) {
	u, _, err := tiny.Own()
	if err != nil {
		t.Fatal(err)
	}
	for _, f := range []struct {
		path        string
		kind, parts float64 // at least this much right, in %
	}{{"testdata/said.txt", 97, 95}, {"testdata/said2.txt", 95, 90}} {
		rows, err := tiny.ReadSaid(f.path)
		if err != nil {
			t.Fatal(err)
		}
		r := tiny.Measure(u, rows)
		kind, parts := 100*float64(r.Kind)/float64(r.N), 100*float64(r.Parts)/float64(r.PartsN)
		t.Logf("%s: %d of %d kinds right (%.1f %%), %d of %d parts (%.1f %%); below 60 %% sure: %d right ones, %d wrong ones above", f.path, r.Kind, r.N, kind, r.Parts, r.PartsN, parts, r.Asked[2], r.Slips[2])
		if kind < f.kind || parts < f.parts {
			t.Errorf("%s: %.1f %% of the kinds and %.1f %% of the parts are right, not %v and %v:", f.path, kind, parts, f.kind, f.parts)
			for _, w := range r.Wrong {
				t.Log("  " + w)
			}
		}
		// every kind is in the set, in both languages
		have := map[string]int{}
		for _, s := range rows {
			have[s.Intent+"/"+tiny.Speaks(tiny.Tokens(s.Text))]++
		}
		for _, k := range tiny.Intents {
			if have[k+"/en"] == 0 || have[k+"/pt"] == 0 {
				t.Errorf("%s has no %s request in English or in Portuguese (%d, %d)", f.path, k, have[k+"/en"], have[k+"/pt"])
			}
		}
	}
	// fresh made-up sentences, of a seed the models never saw
	fresh := gen.Sentences(gen.Seed+99, 40)
	ok := 0
	for _, s := range fresh {
		if u.Understand(s.Text).Intent == tiny.Intents[s.Intent] {
			ok++
		}
	}
	if 100*ok < 98*len(fresh) {
		t.Errorf("only %d of %d fresh made-up sentences are understood", ok, len(fresh))
	}
}

// The odd ones: nothing, one letter, a very long text, signs only, another
// script. An answer comes for each, quickly, and never a crash.
func TestUnderstandOdd(t *testing.T) {
	u, _, _ := tiny.Own()
	long := ""
	for i := 0; i < 3000; i++ {
		long += "remind me to call Ana tomorrow at 8 and "
	}
	for _, text := range []string{"", " ", "?", "a", "'", "\x00\xff", "🙂🙂🙂", "напомни мне завтра", "明日の天気", "1 2 3 4 5 6 7 8 9", "%%%%", long} {
		got := u.Understand(text)
		if got.Intent == "" || got.Second == "" || got.Sure < 0 || got.Sure > 1 {
			t.Errorf("%.20q: %+v", text, got)
		}
	}
	if got := u.Understand(""); got.Intent != "chat" || got.Sure != 0 {
		t.Errorf("nothing said: %+v", got)
	}
	// the parts are words of the request itself, as they were written
	got := u.Understand("Remind me to call Ana tomorrow at 8")
	if got.Intent != "task" || got.What != "call Ana" || got.When != "tomorrow at 8" || got.In != "en" {
		t.Errorf("%+v", got)
	}
	got = u.Understand("lembra-me de ligar à Ana amanhã às 8")
	if got.Intent != "task" || got.What != "ligar à Ana" || got.When != "amanhã às 8" || got.In != "pt" {
		t.Errorf("%+v", got)
	}
}

func BenchmarkUnderstand(b *testing.B) {
	u, _, _ := tiny.Own()
	for i := 0; i < b.N; i++ {
		u.Understand("remind me to call the dentist tomorrow morning at 8")
	}
}
