package main

// A small chess engine for the Chess app in the Store.
//
// The rules are complete: castling, en passant, promotion, check, mate,
// stalemate, threefold repetition, the 50-move rule and bare-minor draws.
// The search is alpha-beta (negamax) with iterative deepening, a
// transposition table, null-move pruning, killer and history move ordering
// and a capture-only quiescence search, bounded by a time limit so it stays
// polite on the Kindle's CPU. The evaluation is material plus
// piece-square tables blended from middlegame to endgame, with a few pawn,
// rook and mating terms.
//
// POST /api/chess/play is stateless: the app sends the whole game as moves
// from a start position; the kernel replays and checks them, and answers with
// the position, the legal replies, the moves in notation and the status.
// With think it also plays the engine's move; with hint it only suggests one.

import (
	"context"
	"errors"
	"math/rand"
	"net/http"
	"sort"
	"strconv"
	"strings"
	"sync"
	"time"
)

const (
	pPawn   = 1
	pKnight = 2
	pBishop = 3
	pRook   = 4
	pQueen  = 5
	pKing   = 6
	pBlack  = 8 // color bit: piece = color<<3 | type

	mCapture = 1
	mEP      = 2
	mCastle  = 4
	mDouble  = 8

	chessStart = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1"
	mateScore  = 30000
	infScore   = 32000
)

type cmove struct{ from, to, promo, flags int8 }

func (m cmove) uci() string {
	s := sqName(m.from) + sqName(m.to)
	if m.promo != 0 {
		s += string("  nbrq"[m.promo])
	}
	return s
}

// chessPos is a position; squares run a1=0, b1=1 … h8=63.
type chessPos struct {
	b      [64]int8
	side   int8 // 0 white, 1 black
	castle int8 // 1 K, 2 Q, 4 k, 8 q
	ep     int8 // en-passant target square or -1
	half   int  // half-move clock (50-move rule)
	full   int
	hash   uint64
	king   [2]int8
}

func sqName(s int8) string { return string(rune('a'+s%8)) + string(rune('1'+s/8)) }

func sqParse(s string) (int8, bool) {
	if len(s) != 2 || s[0] < 'a' || s[0] > 'h' || s[1] < '1' || s[1] > '8' {
		return 0, false
	}
	return int8(s[1]-'1')*8 + int8(s[0]-'a'), true
}

// ---- tables

var (
	zPiece     [16][64]uint64
	zSide      uint64
	zCastle    [16]uint64
	zEP        [8]uint64
	knightTo   [64][]int8
	kingTo     [64][]int8
	rays       [64][8][]int8 // 0-3 straight, 4-7 diagonal
	castleMask [64]int8
)

func init() {
	x := uint64(0x9E3779B97F4A7C15)
	next := func() uint64 { x ^= x << 13; x ^= x >> 7; x ^= x << 17; return x }
	for p := range zPiece {
		for s := range zPiece[p] {
			zPiece[p][s] = next()
		}
	}
	zSide = next()
	for i := range zCastle {
		zCastle[i] = next()
	}
	for i := range zEP {
		zEP[i] = next()
	}
	kn := [8][2]int{{1, 2}, {2, 1}, {2, -1}, {1, -2}, {-1, -2}, {-2, -1}, {-2, 1}, {-1, 2}}
	dirs := [8][2]int{{1, 0}, {-1, 0}, {0, 1}, {0, -1}, {1, 1}, {1, -1}, {-1, 1}, {-1, -1}}
	for s := 0; s < 64; s++ {
		f, r := s%8, s/8
		for _, d := range kn {
			if nf, nr := f+d[0], r+d[1]; nf >= 0 && nf < 8 && nr >= 0 && nr < 8 {
				knightTo[s] = append(knightTo[s], int8(nr*8+nf))
			}
		}
		for i, d := range dirs {
			if nf, nr := f+d[0], r+d[1]; nf >= 0 && nf < 8 && nr >= 0 && nr < 8 {
				kingTo[s] = append(kingTo[s], int8(nr*8+nf))
			}
			for nf, nr := f+d[0], r+d[1]; nf >= 0 && nf < 8 && nr >= 0 && nr < 8; nf, nr = nf+d[0], nr+d[1] {
				rays[s][i] = append(rays[s][i], int8(nr*8+nf))
			}
		}
	}
	castleMask[0], castleMask[4], castleMask[7] = 2, 3, 1
	castleMask[56], castleMask[60], castleMask[63] = 8, 12, 4
}

// ---- FEN

func parseFEN(fen string) (*chessPos, error) {
	f := strings.Fields(fen)
	if len(f) < 4 {
		return nil, errors.New("that position isn't valid FEN")
	}
	p := &chessPos{ep: -1, full: 1, king: [2]int8{-1, -1}}
	r, c := 7, 0
	for _, ch := range f[0] {
		switch {
		case ch == '/':
			if c != 8 {
				return nil, errors.New("that position isn't valid FEN")
			}
			r, c = r-1, 0
		case ch >= '1' && ch <= '8':
			c += int(ch - '0')
		default:
			t := strings.IndexRune(" pnbrqk", ch|0x20)
			if t < 1 || r < 0 || c > 7 {
				return nil, errors.New("that position isn't valid FEN")
			}
			pc := int8(t)
			if ch >= 'a' {
				pc |= pBlack
			}
			s := int8(r*8 + c)
			p.b[s] = pc
			if t == pKing {
				p.king[pc>>3] = s
			}
			c++
		}
		if c > 8 {
			return nil, errors.New("that position isn't valid FEN")
		}
	}
	if r != 0 || c != 8 || p.king[0] < 0 || p.king[1] < 0 {
		return nil, errors.New("that position isn't valid FEN")
	}
	if f[1] == "b" {
		p.side = 1
	}
	for _, ch := range f[2] {
		switch ch {
		case 'K':
			p.castle |= 1
		case 'Q':
			p.castle |= 2
		case 'k':
			p.castle |= 4
		case 'q':
			p.castle |= 8
		}
	}
	if s, ok := sqParse(f[3]); ok {
		p.ep = s
	}
	if len(f) > 4 {
		p.half, _ = strconv.Atoi(f[4])
	}
	if len(f) > 5 {
		if n, err := strconv.Atoi(f[5]); err == nil && n > 0 {
			p.full = n
		}
	}
	p.hash = p.computeHash()
	return p, nil
}

func (p *chessPos) fen() string {
	var sb strings.Builder
	for r := 7; r >= 0; r-- {
		empty := 0
		for c := 0; c < 8; c++ {
			pc := p.b[r*8+c]
			if pc == 0 {
				empty++
				continue
			}
			if empty > 0 {
				sb.WriteByte(byte('0' + empty))
				empty = 0
			}
			ch := " pnbrqk"[pc&7]
			if pc&pBlack == 0 {
				ch -= 32
			}
			sb.WriteByte(ch)
		}
		if empty > 0 {
			sb.WriteByte(byte('0' + empty))
		}
		if r > 0 {
			sb.WriteByte('/')
		}
	}
	sb.WriteString(" " + string("wb"[p.side]) + " ")
	cs := ""
	for i, ch := range "KQkq" {
		if p.castle&(1<<i) != 0 {
			cs += string(ch)
		}
	}
	if cs == "" {
		cs = "-"
	}
	ep := "-"
	if p.ep >= 0 {
		ep = sqName(p.ep)
	}
	sb.WriteString(cs + " " + ep + " " + strconv.Itoa(p.half) + " " + strconv.Itoa(p.full))
	return sb.String()
}

// epLive: an en-passant square only counts (for repetition) when a pawn can take.
func (p *chessPos) epLive() bool {
	if p.ep < 0 {
		return false
	}
	f := p.ep % 8
	from := p.ep - 8 // white to move takes from rank 5
	pawn := int8(pPawn)
	if p.side == 1 {
		from, pawn = p.ep+8, pPawn|pBlack
	}
	return (f > 0 && p.b[from-1] == pawn) || (f < 7 && p.b[from+1] == pawn)
}

func (p *chessPos) computeHash() uint64 {
	var h uint64
	for s, pc := range p.b {
		if pc != 0 {
			h ^= zPiece[pc][s]
		}
	}
	if p.side == 1 {
		h ^= zSide
	}
	h ^= zCastle[p.castle]
	if p.epLive() {
		h ^= zEP[p.ep%8]
	}
	return h
}

// ---- rules

// attacked reports whether square s is attacked by side by.
func (p *chessPos) attacked(s int8, by int8) bool {
	f, r := s%8, s/8
	pawn := int8(pPawn) | by<<3
	pr := r - 1 // white pawns attack upwards, so they sit one rank below
	if by == 1 {
		pr = r + 1
	}
	if pr >= 0 && pr < 8 {
		if f > 0 && p.b[pr*8+f-1] == pawn {
			return true
		}
		if f < 7 && p.b[pr*8+f+1] == pawn {
			return true
		}
	}
	kn, kg := int8(pKnight)|by<<3, int8(pKing)|by<<3
	for _, t := range knightTo[s] {
		if p.b[t] == kn {
			return true
		}
	}
	for _, t := range kingTo[s] {
		if p.b[t] == kg {
			return true
		}
	}
	rk, bs, qn := int8(pRook)|by<<3, int8(pBishop)|by<<3, int8(pQueen)|by<<3
	for d := 0; d < 8; d++ {
		for _, t := range rays[s][d] {
			pc := p.b[t]
			if pc == 0 {
				continue
			}
			if pc == qn || (d < 4 && pc == rk) || (d >= 4 && pc == bs) {
				return true
			}
			break
		}
	}
	return false
}

func (p *chessPos) inCheck() bool { return p.attacked(p.king[p.side], p.side^1) }

// gen appends pseudo-legal moves (only captures and queen promotions when noisy).
func (p *chessPos) gen(list []cmove, noisy bool) []cmove {
	us := p.side
	them := us ^ 1
	for s := int8(0); s < 64; s++ {
		pc := p.b[s]
		if pc == 0 || pc>>3 != us {
			continue
		}
		switch pc & 7 {
		case pPawn:
			fwd, start, last := int8(8), int8(1), int8(7)
			if us == 1 {
				fwd, start, last = -8, 6, 0
			}
			to := s + fwd
			if p.b[to] == 0 {
				if to/8 == last {
					list = appendPromos(list, s, to, 0, noisy)
				} else if !noisy {
					list = append(list, cmove{s, to, 0, 0})
					if s/8 == start && p.b[to+fwd] == 0 {
						list = append(list, cmove{s, to + fwd, 0, mDouble})
					}
				}
			}
			for _, df := range [2]int8{-1, 1} {
				f := s%8 + df
				if f < 0 || f > 7 {
					continue
				}
				t := to + df
				if c := p.b[t]; c != 0 && c>>3 == them {
					if t/8 == last {
						list = appendPromos(list, s, t, mCapture, noisy)
					} else {
						list = append(list, cmove{s, t, 0, mCapture})
					}
				} else if t == p.ep {
					list = append(list, cmove{s, t, 0, mCapture | mEP})
				}
			}
		case pKnight, pKing:
			tos := knightTo[s]
			if pc&7 == pKing {
				tos = kingTo[s]
			}
			for _, t := range tos {
				c := p.b[t]
				if c == 0 {
					if !noisy {
						list = append(list, cmove{s, t, 0, 0})
					}
				} else if c>>3 == them {
					list = append(list, cmove{s, t, 0, mCapture})
				}
			}
		default:
			d0, d1 := 0, 8
			if pc&7 == pRook {
				d1 = 4
			} else if pc&7 == pBishop {
				d0 = 4
			}
			for d := d0; d < d1; d++ {
				for _, t := range rays[s][d] {
					c := p.b[t]
					if c == 0 {
						if !noisy {
							list = append(list, cmove{s, t, 0, 0})
						}
						continue
					}
					if c>>3 == them {
						list = append(list, cmove{s, t, 0, mCapture})
					}
					break
				}
			}
		}
	}
	if !noisy {
		list = p.genCastles(list)
	}
	return list
}

func appendPromos(list []cmove, s, t, flags int8, noisy bool) []cmove {
	list = append(list, cmove{s, t, pQueen, flags})
	if !noisy {
		list = append(list, cmove{s, t, pKnight, flags}, cmove{s, t, pRook, flags}, cmove{s, t, pBishop, flags})
	}
	return list
}

func (p *chessPos) genCastles(list []cmove) []cmove {
	us, them := p.side, p.side^1
	base := int8(0)
	kRight, qRight := int8(1), int8(2)
	if us == 1 {
		base, kRight, qRight = 56, 4, 8
	}
	rook := int8(pRook) | us<<3
	if p.b[base+4] != int8(pKing)|us<<3 || p.castle&(kRight|qRight) == 0 || p.attacked(base+4, them) {
		return list
	}
	if p.castle&kRight != 0 && p.b[base+7] == rook && p.b[base+5] == 0 && p.b[base+6] == 0 &&
		!p.attacked(base+5, them) && !p.attacked(base+6, them) {
		list = append(list, cmove{base + 4, base + 6, 0, mCastle})
	}
	if p.castle&qRight != 0 && p.b[base] == rook && p.b[base+1] == 0 && p.b[base+2] == 0 && p.b[base+3] == 0 &&
		!p.attacked(base+3, them) && !p.attacked(base+2, them) {
		list = append(list, cmove{base + 4, base + 2, 0, mCastle})
	}
	return list
}

// play returns the position after m (which must be pseudo-legal).
func (p *chessPos) play(m cmove) chessPos {
	n := *p
	us := p.side
	pc, capd := n.b[m.from], n.b[m.to]
	if p.epLive() {
		n.hash ^= zEP[p.ep%8]
	}
	n.hash ^= zPiece[pc][m.from]
	n.b[m.from] = 0
	if capd != 0 {
		n.hash ^= zPiece[capd][m.to]
	}
	if m.flags&mEP != 0 {
		cs := m.to - 8
		if us == 1 {
			cs = m.to + 8
		}
		n.hash ^= zPiece[n.b[cs]][cs]
		n.b[cs] = 0
	}
	placed := pc
	if m.promo != 0 {
		placed = m.promo | us<<3
	}
	n.b[m.to] = placed
	n.hash ^= zPiece[placed][m.to]
	if pc&7 == pKing {
		n.king[us] = m.to
		if m.flags&mCastle != 0 {
			rf, rt := m.from+3, m.from+1
			if m.to < m.from {
				rf, rt = m.from-4, m.from-1
			}
			r := n.b[rf]
			n.b[rf], n.b[rt] = 0, r
			n.hash ^= zPiece[r][rf] ^ zPiece[r][rt]
		}
	}
	n.hash ^= zCastle[n.castle]
	n.castle &^= castleMask[m.from] | castleMask[m.to]
	n.hash ^= zCastle[n.castle]
	n.ep = -1
	if m.flags&mDouble != 0 {
		n.ep = (m.from + m.to) / 2
	}
	if pc&7 == pPawn || capd != 0 {
		n.half = 0
	} else {
		n.half++
	}
	if us == 1 {
		n.full++
	}
	n.side ^= 1
	n.hash ^= zSide
	if n.epLive() {
		n.hash ^= zEP[n.ep%8]
	}
	return n
}

// legal is every legal move.
func (p *chessPos) legal() []cmove {
	var out []cmove
	for _, m := range p.gen(make([]cmove, 0, 64), false) {
		n := p.play(m)
		if !n.attacked(n.king[p.side], n.side) {
			out = append(out, m)
		}
	}
	return out
}

// insufficient: neither side can mate (bare kings, or one knight or bishop).
func (p *chessPos) insufficient() bool {
	minors := 0
	for _, pc := range p.b {
		switch pc & 7 {
		case pPawn, pRook, pQueen:
			return false
		case pKnight, pBishop:
			minors++
		}
	}
	return minors <= 1
}

// san writes m in standard notation; legal is the list m came from.
func (p *chessPos) san(m cmove, legal []cmove) string {
	pc := p.b[m.from] & 7
	var s string
	switch {
	case m.flags&mCastle != 0 && m.to > m.from:
		s = "O-O"
	case m.flags&mCastle != 0:
		s = "O-O-O"
	case pc == pPawn:
		if m.flags&mCapture != 0 {
			s = sqName(m.from)[:1] + "x"
		}
		s += sqName(m.to)
		if m.promo != 0 {
			s += "=" + string(" PNBRQK"[m.promo])
		}
	default:
		s = string(" PNBRQK"[pc])
		sameFile, sameRank, other := false, false, false
		for _, o := range legal {
			if o.to == m.to && o.from != m.from && p.b[o.from]&7 == pc {
				other = true
				if o.from%8 == m.from%8 {
					sameFile = true
				}
				if o.from/8 == m.from/8 {
					sameRank = true
				}
			}
		}
		if other {
			switch {
			case !sameFile:
				s += sqName(m.from)[:1]
			case !sameRank:
				s += sqName(m.from)[1:]
			default:
				s += sqName(m.from)
			}
		}
		if m.flags&mCapture != 0 {
			s += "x"
		}
		s += sqName(m.to)
	}
	n := p.play(m)
	if n.inCheck() {
		if len(n.legal()) == 0 {
			s += "#"
		} else {
			s += "+"
		}
	}
	return s
}

// ---- evaluation

var pieceValue = [7]int{0, 100, 320, 330, 500, 900, 0}

// Piece-square tables from white's side, a8 first (as printed).
var pst = [7][64]int{
	{},
	{0, 0, 0, 0, 0, 0, 0, 0, 50, 50, 50, 50, 50, 50, 50, 50, 10, 10, 20, 30, 30, 20, 10, 10, 5, 5, 10, 25, 25, 10, 5, 5,
		0, 0, 0, 20, 20, 0, 0, 0, 5, -5, -10, 0, 0, -10, -5, 5, 5, 10, 10, -20, -20, 10, 10, 5, 0, 0, 0, 0, 0, 0, 0, 0},
	{-50, -40, -30, -30, -30, -30, -40, -50, -40, -20, 0, 0, 0, 0, -20, -40, -30, 0, 10, 15, 15, 10, 0, -30, -30, 5, 15, 20, 20, 15, 5, -30,
		-30, 0, 15, 20, 20, 15, 0, -30, -30, 5, 10, 15, 15, 10, 5, -30, -40, -20, 0, 5, 5, 0, -20, -40, -50, -40, -30, -30, -30, -30, -40, -50},
	{-20, -10, -10, -10, -10, -10, -10, -20, -10, 0, 0, 0, 0, 0, 0, -10, -10, 0, 5, 10, 10, 5, 0, -10, -10, 5, 5, 10, 10, 5, 5, -10,
		-10, 0, 10, 10, 10, 10, 0, -10, -10, 10, 10, 10, 10, 10, 10, -10, -10, 5, 0, 0, 0, 0, 5, -10, -20, -10, -10, -10, -10, -10, -10, -20},
	{0, 0, 0, 0, 0, 0, 0, 0, 5, 10, 10, 10, 10, 10, 10, 5, -5, 0, 0, 0, 0, 0, 0, -5, -5, 0, 0, 0, 0, 0, 0, -5,
		-5, 0, 0, 0, 0, 0, 0, -5, -5, 0, 0, 0, 0, 0, 0, -5, -5, 0, 0, 0, 0, 0, 0, -5, 0, 0, 0, 5, 5, 0, 0, 0},
	{-20, -10, -10, -5, -5, -10, -10, -20, -10, 0, 0, 0, 0, 0, 0, -10, -10, 0, 5, 5, 5, 5, 0, -10, -5, 0, 5, 5, 5, 5, 0, -5,
		0, 0, 5, 5, 5, 5, 0, -5, -10, 5, 5, 5, 5, 5, 0, -10, -10, 0, 5, 0, 0, 0, 0, -10, -20, -10, -10, -5, -5, -10, -10, -20},
	{-30, -40, -40, -50, -50, -40, -40, -30, -30, -40, -40, -50, -50, -40, -40, -30, -30, -40, -40, -50, -50, -40, -40, -30, -30, -40, -40, -50, -50, -40, -40, -30,
		-20, -30, -30, -40, -40, -30, -30, -20, -10, -20, -20, -20, -20, -20, -20, -10, 20, 20, 0, 0, 0, 0, 20, 20, 20, 30, 10, 0, 0, 10, 30, 20},
}

var kingEnd = [64]int{-50, -40, -30, -20, -20, -30, -40, -50, -30, -20, -10, 0, 0, -10, -20, -30, -30, -10, 20, 30, 30, 20, -10, -30, -30, -10, 30, 40, 40, 30, -10, -30,
	-30, -10, 30, 40, 40, 30, -10, -30, -30, -10, 20, 30, 30, 20, -10, -30, -30, -30, 0, 0, 0, 0, -30, -30, -50, -30, -30, -30, -30, -30, -30, -50}

var passedBonus = [8]int{0, 5, 10, 20, 35, 60, 100, 0}

func absI(x int) int {
	if x < 0 {
		return -x
	}
	return x
}

// eval scores the position for the side to move, in centipawns.
func (p *chessPos) eval() int {
	var score [2]int
	var mat, pawnsN, bishops [2]int
	var pawnFiles [2][8]int
	var kingPST [2][2]int // [side][mg, eg]
	phase := 0
	for s := 0; s < 64; s++ {
		pc := p.b[s]
		if pc == 0 {
			continue
		}
		c, t := int(pc>>3), int(pc&7)
		idx := (7-s/8)*8 + s%8 // table index for white
		if c == 1 {
			idx = s
		}
		switch t {
		case pKing:
			kingPST[c] = [2]int{pst[pKing][idx], kingEnd[idx]}
			continue
		case pPawn:
			pawnsN[c]++
			pawnFiles[c][s%8]++
		case pBishop:
			bishops[c]++
		}
		if t != pPawn {
			phase += pieceValue[t]
			mat[c] += pieceValue[t]
		}
		score[c] += pieceValue[t] + pst[t][idx]
	}
	if phase > 6400 {
		phase = 6400
	}
	for c := 0; c < 2; c++ {
		score[c] += (kingPST[c][0]*phase + kingPST[c][1]*(6400-phase)) / 6400
		if bishops[c] >= 2 {
			score[c] += 30
		}
		for f := 0; f < 8; f++ {
			if pawnFiles[c][f] > 1 {
				score[c] -= 15 * (pawnFiles[c][f] - 1)
			}
		}
	}
	// passed pawns and rooks on open files
	for s := 0; s < 64; s++ {
		pc := p.b[s]
		c, t := int(pc>>3), int(pc&7)
		f, r := s%8, s/8
		switch t {
		case pPawn:
			passed := true
			for df := -1; df <= 1 && passed; df++ {
				ff := f + df
				if ff < 0 || ff > 7 {
					continue
				}
				for rr := r + 1 - 2*c; rr >= 0 && rr < 8; rr += 1 - 2*c {
					if p.b[rr*8+ff] == int8(pPawn)|int8(1-c)<<3 {
						passed = false
						break
					}
				}
			}
			if passed {
				adv := r
				if c == 1 {
					adv = 7 - r
				}
				score[c] += passedBonus[adv] * (6400 - phase/2) / 6400
			}
		case pRook:
			if pawnFiles[c][f] == 0 {
				score[c] += 10
				if pawnFiles[1-c][f] == 0 {
					score[c] += 10
				}
			}
		}
	}
	// mating help: drive a bare king to the edge and bring ours close
	for c := 0; c < 2; c++ {
		o := 1 - c
		if pawnsN[o] == 0 && mat[o] == 0 && mat[c] >= 500 {
			ok, mk := int(p.king[o]), int(p.king[c])
			center := absI(2*(ok%8)-7) + absI(2*(ok/8)-7)
			dist := absI(ok%8-mk%8) + absI(ok/8-mk/8)
			score[c] += 10*center + 4*(14-dist)
		}
	}
	v := score[0] - score[1]
	if p.side == 1 {
		v = -v
	}
	return v
}

// ---- search

type ttEntry struct {
	key   uint64
	move  cmove
	score int32
	depth int8
	flag  int8 // 0 exact, 1 lower bound, 2 upper bound
}

type chessSearch struct {
	ctx      context.Context
	deadline time.Time
	nodes    int
	stopped  bool
	tt       []ttEntry
	killers  [128][2]cmove
	history  [2][64][64]int
	seen     map[uint64]int // positions of the game so far
	path     [128]uint64
}

const ttSize = 1 << 16

func newChessSearch(ctx context.Context, d time.Duration, seen map[uint64]int) *chessSearch {
	return &chessSearch{ctx: ctx, deadline: time.Now().Add(d), tt: make([]ttEntry, ttSize), seen: seen}
}

func (cs *chessSearch) tick() bool {
	cs.nodes++
	if cs.nodes&1023 == 0 {
		if time.Now().After(cs.deadline) || cs.ctx.Err() != nil {
			cs.stopped = true
		}
	}
	return cs.stopped
}

func (p *chessPos) scoreMoves(list []cmove, tt cmove, k [2]cmove, hist *[2][64][64]int) []int {
	sc := make([]int, len(list))
	for i, m := range list {
		switch {
		case m == tt:
			sc[i] = 1 << 30
		case m.flags&mCapture != 0:
			victim := pieceValue[pPawn]
			if m.flags&mEP == 0 {
				victim = pieceValue[p.b[m.to]&7]
			}
			sc[i] = 1<<28 + victim*16 - pieceValue[p.b[m.from]&7]/16
		case m.promo == pQueen:
			sc[i] = 1<<27 + 900
		case m == k[0]:
			sc[i] = 1 << 26
		case m == k[1]:
			sc[i] = 1<<26 - 1
		default:
			sc[i] = hist[p.side][m.from][m.to]
		}
	}
	return sc
}

// pickNext moves the best remaining move to position i (lazy selection sort).
func pickNext(list []cmove, sc []int, i int) {
	b := i
	for j := i + 1; j < len(list); j++ {
		if sc[j] > sc[b] {
			b = j
		}
	}
	list[i], list[b] = list[b], list[i]
	sc[i], sc[b] = sc[b], sc[i]
}

func (cs *chessSearch) quiesce(p *chessPos, ply int, alpha, beta int) int {
	if cs.tick() {
		return 0
	}
	stand := p.eval()
	if stand >= beta || ply >= 100 {
		return stand
	}
	if stand > alpha {
		alpha = stand
	}
	list := p.gen(make([]cmove, 0, 16), true)
	sc := p.scoreMoves(list, cmove{}, [2]cmove{}, &cs.history)
	for i := range list {
		pickNext(list, sc, i)
		m := list[i]
		if m.promo == 0 && m.flags&mEP == 0 && stand+pieceValue[p.b[m.to]&7]+200 < alpha {
			continue // delta pruning: even winning this can't raise alpha
		}
		n := p.play(m)
		if n.attacked(n.king[p.side], n.side) {
			continue
		}
		v := -cs.quiesce(&n, ply+1, -beta, -alpha)
		if cs.stopped {
			return 0
		}
		if v >= beta {
			return v
		}
		if v > alpha {
			alpha = v
		}
	}
	return alpha
}

func (cs *chessSearch) negamax(p *chessPos, depth, ply int, alpha, beta int, allowNull bool) int {
	if cs.tick() {
		return 0
	}
	cs.path[ply] = p.hash
	if ply > 0 {
		if p.half >= 100 || p.insufficient() || ply >= 120 {
			return 0
		}
		for i := ply - 2; i >= 0 && i >= ply-p.half; i -= 2 {
			if cs.path[i] == p.hash {
				return 0
			}
		}
		if cs.seen[p.hash] > 0 {
			return 0
		}
	}
	check := p.inCheck()
	if check && ply < 60 {
		depth++
	}
	if depth <= 0 {
		return cs.quiesce(p, ply, alpha, beta)
	}
	// transposition table
	e := &cs.tt[p.hash&(ttSize-1)]
	var ttMove cmove
	if e.key == p.hash {
		ttMove = e.move
		if ply > 0 && int(e.depth) >= depth {
			v := int(e.score)
			if v > mateScore-200 {
				v -= ply
			} else if v < -mateScore+200 {
				v += ply
			}
			if e.flag == 0 || (e.flag == 1 && v >= beta) || (e.flag == 2 && v <= alpha) {
				return v
			}
		}
	}
	// null move: if passing still beats beta, this line is too good to need searching
	if allowNull && !check && depth >= 3 && ply > 0 && beta < mateScore-200 && p.hasPieces() {
		n := *p
		if n.epLive() {
			n.hash ^= zEP[n.ep%8]
		}
		n.ep = -1
		n.side ^= 1
		n.hash ^= zSide
		n.half++
		v := -cs.negamax(&n, depth-3, ply+1, -beta, -beta+1, false)
		if cs.stopped {
			return 0
		}
		if v >= beta {
			return beta
		}
	}
	list := p.gen(make([]cmove, 0, 48), false)
	sc := p.scoreMoves(list, ttMove, cs.killers[ply], &cs.history)
	best, bestMove, legal := -infScore, cmove{}, 0
	origAlpha := alpha
	for i := range list {
		pickNext(list, sc, i)
		m := list[i]
		n := p.play(m)
		if n.attacked(n.king[p.side], n.side) {
			continue
		}
		legal++
		v := -cs.negamax(&n, depth-1, ply+1, -beta, -alpha, true)
		if cs.stopped {
			return 0
		}
		if v > best {
			best, bestMove = v, m
		}
		if v > alpha {
			alpha = v
		}
		if alpha >= beta {
			if m.flags&mCapture == 0 {
				if cs.killers[ply][0] != m {
					cs.killers[ply][1] = cs.killers[ply][0]
					cs.killers[ply][0] = m
				}
				cs.history[p.side][m.from][m.to] += depth * depth
			}
			break
		}
	}
	if legal == 0 {
		if check {
			return -mateScore + ply
		}
		return 0
	}
	flag := int8(0)
	if best <= origAlpha {
		flag = 2
	} else if best >= beta {
		flag = 1
	}
	store := best
	if store > mateScore-200 {
		store += ply
	} else if store < -mateScore+200 {
		store -= ply
	}
	*e = ttEntry{key: p.hash, move: bestMove, score: int32(store), depth: int8(depth), flag: flag}
	return best
}

func (p *chessPos) hasPieces() bool {
	for _, pc := range p.b {
		if pc != 0 && pc>>3 == p.side {
			if t := pc & 7; t != pPawn && t != pKing {
				return true
			}
		}
	}
	return false
}

// chessLevel: how hard the engine tries.
type chessLevel struct {
	depth int
	time  time.Duration
	noise int // random centipawns added to root moves, for variety and mistakes
}

var chessLevels = map[int]chessLevel{
	1: {1, 500 * time.Millisecond, 120},
	2: {2, time.Second, 45},
	3: {4, 2 * time.Second, 12},
	4: {64, 4 * time.Second, 0},
}

// best searches p and returns the move to play.
func (p *chessPos) best(ctx context.Context, lv chessLevel, seen map[uint64]int, rng *rand.Rand) (cmove, int) {
	root := p.legal()
	if len(root) == 0 {
		return cmove{}, 0
	}
	cs := newChessSearch(ctx, lv.time, seen)
	noise := make([]int, len(root))
	for i := range noise {
		if lv.noise > 0 {
			noise[i] = rng.Intn(2*lv.noise+1) - lv.noise
		}
	}
	scores := make([]int, len(root))
	order := make([]int, len(root))
	for i := range order {
		order[i] = i
	}
	cs.path[0] = p.hash
	bestIdx, bestScore := 0, -infScore
	for depth := 1; depth <= lv.depth; depth++ {
		iterBest, iterScore := -1, -infScore
		for _, i := range order {
			// a move only matters if its score plus its noise can beat the best so far
			lb := -infScore
			if iterBest >= 0 {
				lb = iterScore - noise[i]
			}
			n := p.play(root[i])
			v := -cs.negamax(&n, depth-1, 1, -infScore, -lb, true) + noise[i]
			if cs.stopped {
				break
			}
			scores[i] = v
			if v > iterScore {
				iterBest, iterScore = i, v
			}
		}
		// the previous best is searched first, so a part-done iteration still counts
		if iterBest >= 0 {
			bestIdx, bestScore = iterBest, iterScore
		}
		if cs.stopped {
			break
		}
		sort.SliceStable(order, func(a, b int) bool { return scores[order[a]] > scores[order[b]] })
		if bestScore > mateScore-200 {
			break // a forced mate: no need to look deeper
		}
	}
	return root[bestIdx], bestScore
}

// ---- the API

type chessGame struct {
	pos     *chessPos
	seen    map[uint64]int // position counts, for repetition
	sans    []string
	history []uint64
}

func replayChess(start string, moves []string) (*chessGame, error) {
	if start == "" {
		start = chessStart
	}
	p, err := parseFEN(start)
	if err != nil {
		return nil, err
	}
	g := &chessGame{pos: p, seen: map[uint64]int{p.hash: 1}}
	for i, u := range moves {
		m, ok := p.findMove(u)
		if !ok {
			return nil, errors.New("move " + strconv.Itoa(i+1) + " (" + u + ") isn't legal")
		}
		g.sans = append(g.sans, p.san(m, p.legal()))
		n := p.play(m)
		p = &n
		g.seen[p.hash]++
	}
	g.pos = p
	return g, nil
}

func (p *chessPos) findMove(u string) (cmove, bool) {
	u = strings.ToLower(strings.TrimSpace(u))
	for _, m := range p.legal() {
		if m.uci() == u || (m.promo == pQueen && m.uci()[:4] == u) {
			return m, true
		}
	}
	return cmove{}, false
}

// status: playing, checkmate, stalemate, repetition, fifty, material.
func (g *chessGame) status() (string, string) {
	p := g.pos
	if len(p.legal()) == 0 {
		if p.inCheck() {
			return "checkmate", string("wb"[p.side^1])
		}
		return "stalemate", ""
	}
	if g.seen[p.hash] >= 3 {
		return "repetition", ""
	}
	if p.half >= 100 {
		return "fifty", ""
	}
	if p.insufficient() {
		return "material", ""
	}
	return "playing", ""
}

type chessReq struct {
	Start string   `json:"start"`
	Moves []string `json:"moves"`
	Level int      `json:"level"`
	Think bool     `json:"think"` // play the engine's move for the side to move
	Hint  bool     `json:"hint"`  // only suggest a move for the side to move
}

type chessResp struct {
	FEN     string   `json:"fen"`
	Turn    string   `json:"turn"`
	Moves   []string `json:"moves"`
	SAN     []string `json:"san"`
	Legal   []string `json:"legal"`
	Check   bool     `json:"check"`
	Status  string   `json:"status"`
	Winner  string   `json:"winner,omitempty"`
	Board   string   `json:"board"` // 64 chars, a8 … h1, letters as in FEN, '.' for empty
	Engine  string   `json:"engine,omitempty"`
	Hint    string   `json:"hint,omitempty"`
	HintSAN string   `json:"hintSan,omitempty"`
	Eval    int      `json:"eval"` // the engine's score for white, when it searched
}

var chessMu sync.Mutex // one search at a time: the Kindle has one core to spare

func (k *Kernel) chessRoutes(mux *routeMux) {
	mux.HandleFunc("/api/chess/play", func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodPost {
			writeErr(w, 405, errors.New("method not allowed"))
			return
		}
		var in chessReq
		if err := readJSON(r, &in); err != nil {
			writeErr(w, 400, err)
			return
		}
		if len(in.Moves) > 1000 {
			writeErr(w, 400, errors.New("that game is too long"))
			return
		}
		out, err := playChess(r.Context(), in, rand.New(rand.NewSource(time.Now().UnixNano())))
		if err != nil {
			writeErr(w, 400, err)
			return
		}
		writeJSON(w, out)
	})
}

func playChess(ctx context.Context, in chessReq, rng *rand.Rand) (*chessResp, error) {
	g, err := replayChess(in.Start, in.Moves)
	if err != nil {
		return nil, err
	}
	moves := append([]string{}, in.Moves...)
	lv, ok := chessLevels[in.Level]
	if !ok {
		lv = chessLevels[2]
	}
	out := &chessResp{}
	st, _ := g.status()
	if st == "playing" && (in.Think || in.Hint) {
		chessMu.Lock()
		if in.Hint {
			lv = chessLevels[3]
			lv.noise = 0
		}
		m, score := g.pos.best(ctx, lv, g.seen, rng)
		chessMu.Unlock()
		if ctx.Err() != nil {
			return nil, ctx.Err()
		}
		if g.pos.side == 1 {
			score = -score
		}
		out.Eval = score
		if in.Hint {
			out.Hint = m.uci()
			out.HintSAN = g.pos.san(m, g.pos.legal())
		} else {
			moves = append(moves, m.uci())
			out.Engine = m.uci()
			g.sans = append(g.sans, g.pos.san(m, g.pos.legal()))
			n := g.pos.play(m)
			g.pos = &n
			g.seen[n.hash]++
		}
	}
	p := g.pos
	out.FEN, out.Turn, out.Moves, out.SAN = p.fen(), string("wb"[p.side]), moves, g.sans
	if out.SAN == nil {
		out.SAN = []string{}
	}
	out.Legal = []string{}
	for _, m := range p.legal() {
		out.Legal = append(out.Legal, m.uci())
	}
	out.Check = p.inCheck()
	out.Status, out.Winner = g.status()
	if out.Status != "playing" {
		out.Legal = []string{}
	}
	var b strings.Builder
	for r := 7; r >= 0; r-- {
		for c := 0; c < 8; c++ {
			pc := p.b[r*8+c]
			if pc == 0 {
				b.WriteByte('.')
				continue
			}
			ch := " pnbrqk"[pc&7]
			if pc&pBlack == 0 {
				ch -= 32
			}
			b.WriteByte(ch)
		}
	}
	out.Board = b.String()
	return out, nil
}
