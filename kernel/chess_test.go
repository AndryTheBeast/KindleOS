package main

import (
	"context"
	"math/rand"
	"testing"
	"time"
)

func perft(p *chessPos, depth int) int {
	if depth == 0 {
		return 1
	}
	n := 0
	for _, m := range p.legal() {
		c := p.play(m)
		n += perft(&c, depth-1)
	}
	return n
}

// Standard perft counts (chessprogramming.org) check every rule of move generation.
func TestChessPerft(t *testing.T) {
	cases := []struct {
		fen   string
		depth int
		want  int
	}{
		{chessStart, 4, 197281},
		{"r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq - 0 1", 3, 97862},
		{"8/2p5/3p4/KP5r/1R3p1k/8/4P1P1/8 w - - 0 1", 4, 43238},
		{"r3k2r/Pppp1ppp/1b3nbN/nP6/BBP1P3/q4N2/Pp1P2PP/R2Q1RK1 w kq - 0 1", 3, 9467},
		{"rnbq1k1r/pp1Pbppp/2p5/8/2B5/8/PPP1NnPP/RNBQK2R w KQ - 1 8", 3, 62379},
		{"r4rk1/1pp1qppp/p1np1n2/2b1p1B1/2B1P1b1/P1NP1N2/1PP1QPPP/R4RK1 w - - 0 10", 3, 89890},
	}
	for _, c := range cases {
		p, err := parseFEN(c.fen)
		if err != nil {
			t.Fatal(err)
		}
		if got := perft(p, c.depth); got != c.want {
			t.Errorf("perft(%s, %d) = %d, want %d", c.fen, c.depth, got, c.want)
		}
	}
}

func TestChessHashIncremental(t *testing.T) {
	p, _ := parseFEN("r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq - 0 1")
	var walk func(p *chessPos, d int)
	walk = func(p *chessPos, d int) {
		if p.hash != p.computeHash() {
			t.Fatalf("hash drifted at %s", p.fen())
		}
		if d == 0 {
			return
		}
		for _, m := range p.legal() {
			n := p.play(m)
			walk(&n, d-1)
		}
	}
	walk(p, 2)
	// FEN round trip
	for _, f := range []string{chessStart, "8/2p5/3p4/KP5r/1R3p1k/8/4P1P1/8 w - - 0 1", "rnbq1k1r/pp1Pbppp/2p5/8/2B5/8/PPP1NnPP/RNBQK2R w KQ - 1 8"} {
		q, _ := parseFEN(f)
		if q.fen() != f {
			t.Errorf("fen round trip: %q -> %q", f, q.fen())
		}
	}
}

func TestChessSANAndStatus(t *testing.T) {
	g, err := replayChess("", []string{"e2e4", "e7e5", "d1h5", "b8c6", "f1c4", "g8f6", "h5f7"})
	if err != nil {
		t.Fatal(err)
	}
	want := []string{"e4", "e5", "Qh5", "Nc6", "Bc4", "Nf6", "Qxf7#"}
	for i := range want {
		if g.sans[i] != want[i] {
			t.Errorf("san %d = %q, want %q", i, g.sans[i], want[i])
		}
	}
	if st, w := g.status(); st != "checkmate" || w != "w" {
		t.Errorf("status = %s %s", st, w)
	}
	// castling, en passant, promotion and disambiguation
	g, err = replayChess("r3k2r/8/8/3pP3/8/2N3N1/1p6/R3K2R w KQkq d6 0 1", []string{"e5d6", "e8c8", "e1g1", "b2a1q", "g3e2"})
	if err != nil {
		t.Fatal(err)
	}
	want = []string{"exd6", "O-O-O", "O-O", "bxa1=Q", "Nge2"}
	if len(g.sans) != len(want) {
		t.Fatalf("sans = %v", g.sans)
	}
	for i := range want {
		if g.sans[i] != want[i] {
			t.Errorf("sans = %v, want %v", g.sans, want)
		}
	}
	if false {
		t.Errorf("sans = %v, want %v", g.sans, want)
	}
	if _, err := replayChess("", []string{"e2e5"}); err == nil {
		t.Error("an illegal move was accepted")
	}
	// stalemate, bare kings, repetition
	g, _ = replayChess("7k/5Q2/6K1/8/8/8/8/8 b - - 0 1", nil)
	if st, _ := g.status(); st != "stalemate" {
		t.Errorf("stalemate: %s", st)
	}
	g, _ = replayChess("8/8/4k3/8/8/3NK3/8/8 w - - 0 1", nil)
	if st, _ := g.status(); st != "material" {
		t.Errorf("K+N v K: %s", st)
	}
	g, _ = replayChess("", []string{"g1f3", "g8f6", "f3g1", "f6g8", "g1f3", "g8f6", "f3g1", "f6g8"})
	if st, _ := g.status(); st != "repetition" {
		t.Errorf("threefold: %s", st)
	}
}

func TestChessEngineFindsMates(t *testing.T) {
	rng := rand.New(rand.NewSource(1))
	for _, c := range []struct{ fen, want string }{
		{"6k1/5ppp/8/8/8/8/8/R5K1 w - - 0 1", "a1a8"},                                   // back-rank mate in 1
		{"r1bqkb1r/pppp1ppp/2n2n2/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR w KQkq - 4 4", "h5f7"}, // scholar's mate
		{"6k1/pp3ppp/8/8/8/8/5PPP/3R2K1 w - - 0 1", "d1d8"},
	} {
		p, _ := parseFEN(c.fen)
		m, score := p.best(context.Background(), chessLevels[3], map[uint64]int{}, rng)
		if m.uci() != c.want || score < mateScore-200 {
			t.Errorf("%s: played %s (%d), want %s", c.fen, m.uci(), score, c.want)
		}
	}
	// it takes a free queen and doesn't hang its own
	p, _ := parseFEN("4k3/8/8/3q4/8/8/3R4/4K3 w - - 0 1")
	if m, _ := p.best(context.Background(), chessLevels[3], map[uint64]int{}, rng); m.uci() != "d2d5" {
		t.Errorf("free queen: played %s", m.uci())
	}
	// mate in 2 at the hard level: 1. Nf6+ gxf6 2. Bxf7#
	p, _ = parseFEN("r2qkb1r/pp2nppp/3p4/2pNN1B1/2BnP3/3P4/PPP2PPP/R2bK2R w KQkq - 1 1")
	if m, score := p.best(context.Background(), chessLevels[4], map[uint64]int{}, rng); m.uci() != "d5f6" || score < mateScore-200 {
		t.Errorf("mate in 2: played %s (%d)", m.uci(), score)
	}
}

func TestChessAPI(t *testing.T) {
	rng := rand.New(rand.NewSource(2))
	out, err := playChess(context.Background(), chessReq{Moves: []string{"e2e4"}, Level: 1, Think: true}, rng)
	if err != nil {
		t.Fatal(err)
	}
	if out.Engine == "" || out.Turn != "w" || len(out.Moves) != 2 || len(out.SAN) != 2 || len(out.Legal) == 0 || out.Status != "playing" || len(out.Board) != 64 {
		t.Errorf("think: %+v", out)
	}
	out, _ = playChess(context.Background(), chessReq{Level: 2, Hint: true}, rng)
	if out.Hint == "" || out.HintSAN == "" || len(out.Moves) != 0 || out.Turn != "w" || len(out.Legal) != 20 {
		t.Errorf("hint: %+v", out)
	}
	// the time limit holds
	start := time.Now()
	lv := chessLevels[4]
	lv.time = 300 * time.Millisecond
	p, _ := parseFEN("r1bq1rk1/pp2bppp/2n1pn2/2pp4/3P4/2PBPN2/PP1N1PPP/R2QK2R w KQ - 0 8")
	p.best(context.Background(), lv, map[uint64]int{}, rng)
	if d := time.Since(start); d > time.Second {
		t.Errorf("search took %s", d)
	}
}
