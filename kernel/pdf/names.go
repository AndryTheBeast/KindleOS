package pdf

import (
	"strconv"
	"strings"
	"sync"

	"golang.org/x/text/encoding/charmap"
	"golang.org/x/text/unicode/norm"
)

// the names every CFF font knows, by number
var cffNames = strings.Fields(`.notdef space exclam quotedbl numbersign dollar percent ampersand quoteright parenleft parenright asterisk plus comma hyphen period slash zero one two three four five six seven eight nine colon semicolon less equal greater question at A B C D E F G H I J K L M N O P Q R S T U V W X Y Z bracketleft backslash bracketright asciicircum underscore quoteleft a b c d e f g h i j k l m n o p q r s t u v w x y z braceleft bar braceright asciitilde
exclamdown cent sterling fraction yen florin section currency quotesingle quotedblleft guillemotleft guilsinglleft guilsinglright fi fl endash dagger daggerdbl periodcentered paragraph bullet quotesinglbase quotedblbase quotedblright guillemotright ellipsis perthousand questiondown grave acute circumflex tilde macron breve dotaccent dieresis ring cedilla hungarumlaut ogonek caron emdash AE ordfeminine Lslash Oslash OE ordmasculine ae dotlessi lslash oslash oe germandbls
onesuperior logicalnot mu trademark Eth onehalf plusminus Thorn onequarter divide brokenbar degree thorn threequarters twosuperior registered minus eth multiply threesuperior copyright Aacute Acircumflex Adieresis Agrave Aring Atilde Ccedilla Eacute Ecircumflex Edieresis Egrave Iacute Icircumflex Idieresis Igrave Ntilde Oacute Ocircumflex Odieresis Ograve Otilde Scaron Uacute Ucircumflex Udieresis Ugrave Yacute Ydieresis Zcaron aacute acircumflex adieresis agrave aring atilde ccedilla eacute ecircumflex edieresis egrave iacute icircumflex idieresis igrave ntilde oacute ocircumflex odieresis ograve otilde scaron uacute ucircumflex udieresis ugrave yacute ydieresis zcaron
exclamsmall Hungarumlautsmall dollaroldstyle dollarsuperior ampersandsmall Acutesmall parenleftsuperior parenrightsuperior twodotenleader onedotenleader zerooldstyle oneoldstyle twooldstyle threeoldstyle fouroldstyle fiveoldstyle sixoldstyle sevenoldstyle eightoldstyle nineoldstyle commasuperior threequartersemdash periodsuperior questionsmall asuperior bsuperior centsuperior dsuperior esuperior isuperior lsuperior msuperior nsuperior osuperior rsuperior ssuperior tsuperior ff ffi ffl parenleftinferior parenrightinferior Circumflexsmall hyphensuperior Gravesmall Asmall Bsmall Csmall Dsmall Esmall Fsmall Gsmall Hsmall Ismall Jsmall Ksmall Lsmall Msmall Nsmall Osmall Psmall Qsmall Rsmall Ssmall Tsmall Usmall Vsmall Wsmall Xsmall Ysmall Zsmall colonmonetary onefitted rupiah Tildesmall exclamdownsmall centoldstyle Lslashsmall Scaronsmall Zcaronsmall Dieresissmall Brevesmall Caronsmall Dotaccentsmall Macronsmall figuredash hypheninferior Ogoneksmall Ringsmall Cedillasmall questiondownsmall oneeighth threeeighths fiveeighths seveneighths onethird twothirds zerosuperior foursuperior fivesuperior sixsuperior sevensuperior eightsuperior ninesuperior zeroinferior oneinferior twoinferior threeinferior fourinferior fiveinferior sixinferior seveninferior eightinferior nineinferior centinferior dollarinferior periodinferior commainferior
Agravesmall Aacutesmall Acircumflexsmall Atildesmall Adieresissmall Aringsmall AEsmall Ccedillasmall Egravesmall Eacutesmall Ecircumflexsmall Edieresissmall Igravesmall Iacutesmall Icircumflexsmall Idieresissmall Ethsmall Ntildesmall Ogravesmall Oacutesmall Ocircumflexsmall Otildesmall Odieresissmall OEsmall Oslashsmall Ugravesmall Uacutesmall Ucircumflexsmall Udieresissmall Yacutesmall Thornsmall Ydieresissmall 001.000 001.001 001.002 001.003 Black Bold Book Light Medium Regular Roman Semibold`)

// the other names in use, and the letter each is
const moreNames = `space=20 nbspace=A0 nonbreakingspace=A0 exclam=21 quotedbl=22 numbersign=23 dollar=24 percent=25 ampersand=26 quotesingle=27 parenleft=28 parenright=29 asterisk=2A plus=2B comma=2C hyphen=2D period=2E slash=2F zero=30 one=31 two=32 three=33 four=34 five=35 six=36 seven=37 eight=38 nine=39 colon=3A semicolon=3B less=3C equal=3D greater=3E question=3F at=40 bracketleft=5B backslash=5C bracketright=5D asciicircum=5E underscore=5F grave=60 braceleft=7B bar=7C braceright=7D asciitilde=7E
exclamdown=A1 cent=A2 sterling=A3 currency=A4 yen=A5 brokenbar=A6 section=A7 dieresis=A8 copyright=A9 ordfeminine=AA guillemotleft=AB guillemetleft=AB logicalnot=AC sfthyphen=AD softhyphen=AD registered=AE macron=AF overscore=AF degree=B0 plusminus=B1 twosuperior=B2 threesuperior=B3 acute=B4 mu=B5 paragraph=B6 periodcentered=B7 middot=B7 cedilla=B8 onesuperior=B9 ordmasculine=BA guillemotright=BB guillemetright=BB onequarter=BC onehalf=BD threequarters=BE questiondown=BF AE=C6 Eth=D0 multiply=D7 Oslash=D8 Thorn=DE germandbls=DF ae=E6 eth=F0 divide=F7 oslash=F8 thorn=FE
Dcroat=110 dcroat=111 Dslash=110 Hbar=126 hbar=127 dotlessi=131 IJ=132 ij=133 kgreenlandic=138 Ldot=13F ldot=140 Lslash=141 lslash=142 napostrophe=149 Eng=14A eng=14B OE=152 oe=153 Tbar=166 tbar=167 longs=17F florin=192 circumflex=2C6 caron=2C7 breve=2D8 dotaccent=2D9 ring=2DA ogonek=2DB tilde=2DC hungarumlaut=2DD
Alpha=391 Beta=392 Gamma=393 Delta=394 Epsilon=395 Zeta=396 Eta=397 Theta=398 Iota=399 Kappa=39A Lambda=39B Mu=39C Nu=39D Xi=39E Omicron=39F Pi=3A0 Rho=3A1 Sigma=3A3 Tau=3A4 Upsilon=3A5 Phi=3A6 Chi=3A7 Psi=3A8 Omega=3A9 alpha=3B1 beta=3B2 gamma=3B3 delta=3B4 epsilon=3B5 zeta=3B6 eta=3B7 theta=3B8 iota=3B9 kappa=3BA lambda=3BB nu=3BD xi=3BE omicron=3BF pi=3C0 rho=3C1 sigma1=3C2 sigmafinal=3C2 sigma=3C3 tau=3C4 upsilon=3C5 phi=3C6 chi=3C7 psi=3C8 omega=3C9 theta1=3D1 Upsilon1=3D2 phi1=3D5 omega1=3D6 epsilon1=3F5 rho1=3F1
endash=2013 emdash=2014 horizontalbar=2015 underscoredbl=2017 quoteleft=2018 quoteright=2019 quotesinglbase=201A quotereversed=201B quotedblleft=201C quotedblright=201D quotedblbase=201E dagger=2020 daggerdbl=2021 bullet=2022 onedotenleader=2024 twodotenleader=2025 ellipsis=2026 perthousand=2030 minute=2032 second=2033 guilsinglleft=2039 guilsinglright=203A exclamdbl=203C fraction=2044 figuredash=2012 zerosuperior=2070 foursuperior=2074 fivesuperior=2075 sixsuperior=2076 sevensuperior=2077 eightsuperior=2078 ninesuperior=2079 nsuperior=207F zeroinferior=2080 oneinferior=2081 twoinferior=2082 threeinferior=2083 fourinferior=2084 fiveinferior=2085 sixinferior=2086 seveninferior=2087 eightinferior=2088 nineinferior=2089 franc=20A3 lira=20A4 peseta=20A7 Euro=20AC euro=20AC trademark=2122 estimated=212E Ifraktur=2111 Rfraktur=211C weierstrass=2118 aleph=2135 oneeighth=215B threeeighths=215C fiveeighths=215D seveneighths=215E onethird=2153 twothirds=2154
arrowleft=2190 arrowup=2191 arrowright=2192 arrowdown=2193 arrowboth=2194 arrowupdn=2195 carriagereturn=21B5 arrowdblleft=21D0 arrowdblup=21D1 arrowdblright=21D2 arrowdbldown=21D3 arrowdblboth=21D4 universal=2200 partialdiff=2202 existential=2203 emptyset=2205 increment=2206 gradient=2207 element=2208 notelement=2209 suchthat=220B product=220F summation=2211 minus=2212 asteriskmath=2217 bulletoperator=2219 radical=221A proportional=221D infinity=221E orthogonal=221F angle=2220 logicaland=2227 logicalor=2228 intersection=2229 union=222A integral=222B therefore=2234 similar=223C congruent=2245 approxequal=2248 notequal=2260 equivalence=2261 lessequal=2264 greaterequal=2265 propersubset=2282 propersuperset=2283 notsubset=2284 reflexsubset=2286 reflexsuperset=2287 circleplus=2295 circlemultiply=2297 perpendicular=22A5 dotmath=22C5 angleleft=2329 angleright=232A lozenge=25CA circle=25CB triagup=25B2 triagdn=25BC triagrt=25BA triaglf=25C4 filledbox=25A0 H22073=25A1 H18533=25AA H18543=25AA H11911=25CF openbullet=25E6 spade=2660 club=2663 heart=2665 diamond=2666 checkmark=2713
ff=FB00 fi=FB01 fl=FB02 ffi=FB03 ffl=FB04 afii61352=2116 afii00208=2015 colonmonetary=20A1 rupiah=20A8 commaaccent=326 dong=20AB`

var accents = []struct {
	name string
	mark rune
}{{"grave", 0x300}, {"acute", 0x301}, {"circumflex", 0x302}, {"tilde", 0x303}, {"macron", 0x304}, {"breve", 0x306}, {"dotaccent", 0x307}, {"dot", 0x307}, {"dieresis", 0x308}, {"ring", 0x30A}, {"hungarumlaut", 0x30B}, {"caron", 0x30C}, {"commaaccent", 0x327}, {"cedilla", 0x327}, {"ogonek", 0x328}, {"dotbelow", 0x323}}

var (
	namesOnce sync.Once
	nameRune  map[string]rune
	runeName  map[rune]string
)

func loadNames() {
	nameRune, runeName = map[string]rune{}, map[rune]string{}
	put := func(n string, r rune) {
		nameRune[n] = r
		if _, ok := runeName[r]; !ok {
			runeName[r] = n
		}
	}
	for _, f := range strings.Fields(moreNames) {
		n, h, _ := strings.Cut(f, "=")
		v, _ := strconv.ParseUint(h, 16, 32)
		put(n, rune(v))
	}
	for c := 'A'; c <= 'Z'; c++ {
		put(string(c), c)
		put(string(c+32), c+32)
	}
	for _, a := range accents {
		for c := 'A'; c <= 'z'; c++ {
			if c > 'Z' && c < 'a' {
				continue
			}
			if s := []rune(norm.NFC.String(string([]rune{c, a.mark}))); len(s) == 1 {
				put(string(c)+a.name, s[0])
			}
		}
	}
	for i := rune(0); i < 32; i++ { // Cyrillic, by its old numbers
		n := 10017 + int(i)
		if i >= 6 {
			n++
		}
		put("afii"+itoa(n), 0x410+i)
		put("afii"+itoa(n+48), 0x430+i)
	}
	put("afii10023", 0x401)
	put("afii10071", 0x451)
}

// runeOf is the letter a glyph's name stands for, 0 when it says nothing.
func runeOf(name string) rune {
	namesOnce.Do(loadNames)
	if r, ok := nameRune[name]; ok {
		return r
	}
	if base, _, ok := strings.Cut(name, "."); ok && base != "" { // a.sc, one.oldstyle
		return runeOf(base)
	}
	if h, ok := strings.CutPrefix(name, "uni"); ok && len(h) >= 4 {
		if v, err := strconv.ParseUint(h[:4], 16, 32); err == nil {
			return rune(v)
		}
	}
	if h, ok := strings.CutPrefix(name, "u"); ok && len(h) >= 4 && len(h) <= 6 {
		if v, err := strconv.ParseUint(h, 16, 32); err == nil && v < 0x110000 {
			return rune(v)
		}
	}
	for _, end := range []string{"small", "oldstyle", "superior", "inferior"} {
		if b, ok := strings.CutSuffix(name, end); ok && b != "" {
			if r := nameRune[b]; r != 0 {
				if end == "small" && len(b) == 1 {
					r += 32
				}
				return r
			}
			if end == "small" {
				if r := nameRune[strings.ToLower(b[:1])+b[1:]]; r != 0 {
					return r
				}
			}
		}
	}
	return 0
}

func nameOf(r rune) string {
	namesOnce.Do(loadNames)
	return runeName[r]
}

// ---------------------------------------------------------------- encodings

type encoding [256]string

var (
	encOnce            sync.Once
	encStd             encoding
	encWin, encMac     encoding
	symRunes, dingbats [256]rune
)

func loadEncodings() {
	run := func(from, to, sid int) {
		for c := from; c <= to; c++ {
			encStd[c] = cffNames[sid+c-from]
		}
	}
	for _, r := range [][3]int{{32, 126, 1}, {161, 175, 96}, {177, 180, 111}, {182, 189, 115}, {191, 191, 123}, {193, 200, 124}, {202, 203, 132}, {205, 208, 134}, {225, 225, 138}, {227, 227, 139}, {232, 235, 140}, {241, 241, 144}, {245, 245, 145}, {248, 251, 146}} {
		run(r[0], r[1], r[2])
	}
	for c := 32; c < 256; c++ {
		if n := nameOf(charmap.Windows1252.DecodeByte(byte(c))); n != "" {
			encWin[c] = n
		} else if c > 126 {
			encWin[c] = "bullet"
		}
		if n := nameOf(charmap.Macintosh.DecodeByte(byte(c))); n != "" {
			encMac[c] = n
		}
	}
	encWin[0xA0], encWin[0xAD], encMac[0xCA] = "space", "hyphen", "space"
	i := 0x20
	for _, r := range ` !∀#∃%&∋()∗+,−./0123456789:;<=>?≅ΑΒΧΔΕΦΓΗΙϑΚΛΜΝΟΠΘΡΣΤΥςΩΞΨΖ[∴]⊥_‾αβχδεφγηιϕκλμνοπθρστυϖωξψζ{|}∼` {
		symRunes[i] = r
		i++
	}
	i = 0xA0
	for _, r := range `€ϒ′≤⁄∞ƒ♣♦♥♠↔←↑→↓°±″≥×∝∂•÷≠≡≈…⏐⎯↵ℵℑℜ℘⊗⊕∅∩∪⊃⊇⊄⊂⊆∈∉∠∇®©™∏√⋅¬∧∨⇔⇐⇑⇒⇓◊〈®©™∑⎛⎜⎝⎡⎢⎣⎧⎨⎩⎪�〉∫⌠⎮⌡⎞⎟⎠⎤⎥⎦⎫⎬⎭` {
		symRunes[i] = r
		i++
	}
	for c := 0x21; c < 0xFF; c++ {
		dingbats[c] = rune(0x2700 + c - 0x20)
	}
	for c, r := range map[int]rune{0x20: ' ', 0x25: 0x260E, 0x2A: 0x261B, 0x2B: 0x261E, 0x48: 0x2605, 0x6C: 0x25CF, 0x6E: 0x25A0, 0x73: 0x25B2, 0x74: 0x25BC, 0x75: 0x25C6, 0x77: 0x25D7, 0xA8: 0x2663, 0xA9: 0x2666, 0xAA: 0x2665, 0xAB: 0x2660, 0xD5: 0x2192, 0xD6: 0x2194, 0xD7: 0x2195} {
		dingbats[c] = r
	}
	for c := 0xA1; c <= 0xA7; c++ {
		dingbats[c] = rune(0x2761 + c - 0xA1)
	}
	for c := 0xAC; c <= 0xB5; c++ {
		dingbats[c] = rune(0x2460 + c - 0xAC)
	}
	for c := 0xB6; c <= 0xD4; c++ {
		dingbats[c] = rune(0x2776 + c - 0xB6)
	}
}

func encodingNamed(n string) *encoding {
	encOnce.Do(loadEncodings)
	switch n {
	case "WinAnsiEncoding":
		return &encWin
	case "MacRomanEncoding":
		return &encMac
	case "StandardEncoding":
		return &encStd
	}
	return nil
}
