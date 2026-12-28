#include "textflag.h"

// func dotNEON(w *int8, x *int16, n int) int32
//
// The sum of w[i]*x[i] for n numbers, n a multiple of 16 and at least 16.
// Go's assembler for 32-bit ARM knows no NEON, so each instruction is given
// as the word it is; its name stands beside it. Only d0 to d13 are used:
// registers Go itself knows and takes for free at every call.
//
// A row of 1536 of the largest numbers (127 × 8191) sums to 1.6 thousand
// million, which a 32-bit sum still holds: the same bound as the plain loop.
TEXT ·dotNEON(SB), NOSPLIT, $0-16
	MOVW w+0(FP), R0
	MOVW x+4(FP), R1
	MOVW n+8(FP), R2
	WORD $0xF30AA15A // veor      q5, q5, q5
	WORD $0xF30CC15C // veor      q6, q6, q6
loop:
	WORD $0xF4200A0D // vld1.8    {d0, d1}, [r0]!     16 weights
	WORD $0xF4212A4D // vld1.16   {d2, d3}, [r1]!     8 numbers
	WORD $0xF4214A4D // vld1.16   {d4, d5}, [r1]!     8 more
	WORD $0xF2886A10 // vmovl.s8  q3, d0              weights 0-7, widened
	WORD $0xF2888A11 // vmovl.s8  q4, d1              weights 8-15
	WORD $0xF296A802 // vmlal.s16 q5, d6, d2
	WORD $0xF297C803 // vmlal.s16 q6, d7, d3
	WORD $0xF298A804 // vmlal.s16 q5, d8, d4
	WORD $0xF299C805 // vmlal.s16 q6, d9, d5
	SUB.S $16, R2
	BGT  loop
	WORD $0xF22AA84C // vadd.i32  q5, q5, q6
	WORD $0xF22A0B1B // vpadd.i32 d0, d10, d11
	WORD $0xF2200B10 // vpadd.i32 d0, d0, d0
	WORD $0xEE100B10 // vmov.32   r0, d0[0]
	MOVW R0, ret+12(FP)
	RET
