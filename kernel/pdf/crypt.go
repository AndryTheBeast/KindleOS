package pdf

import (
	"bytes"
	"crypto/aes"
	"crypto/cipher"
	"crypto/md5"
	"crypto/rc4"
	"crypto/sha256"
	"crypto/sha512"
	"encoding/binary"
)

// Many PDFs are encrypted with an empty password: they open everywhere, and
// here. One that asks for a password doesn't open.

type crypt struct {
	key     []byte
	str     string // "", "RC4", "AES", "AES256": how strings and streams are packed
	stm     string
	plainMD bool
	self    int // the object with the key's own strings
}

var padding = []byte("\x28\xBF\x4E\x5E\x4E\x75\x8A\x41\x64\x00\x4E\x56\xFF\xFA\x01\x08\x2E\x2E\x00\xB6\xD0\x68\x3E\x80\x2F\x0C\xA9\xFE\x64\x53\x69\x7A")

func (d *Doc) unlock() error {
	d.crypt = nil
	if d.Trailer["Encrypt"] == nil {
		return nil
	}
	e, _ := d.get(d.Trailer["Encrypt"]).(Dict)
	if e == nil {
		return nil
	}
	if d.name(e["Filter"]) != "Standard" {
		return ErrPassword // a shop's own lock
	}
	v, r := d.int(e["V"]), d.int(e["R"])
	bits := d.int(e["Length"])
	if bits < 40 || bits > 256 {
		bits = 40
	}
	c := &crypt{str: "RC4", stm: "RC4"}
	if ref, ok := d.Trailer["Encrypt"].(Ref); ok {
		c.self = ref.N
	}
	if m, ok := d.get(e["EncryptMetadata"]).(bool); ok && !m {
		c.plainMD = true
	}
	if v >= 4 {
		cf := d.dict(e["CF"])
		how := func(k string) string {
			n := d.name(e[k])
			if n == "" || n == "Identity" {
				return ""
			}
			f := d.dict(cf[n])
			switch d.name(f["CFM"]) {
			case "V2":
				return "RC4"
			case "AESV2":
				return "AES"
			case "AESV3":
				return "AES256"
			}
			return ""
		}
		c.str, c.stm = how("StrF"), how("StmF")
		bits = 128
	}
	O, _ := d.get(e["O"]).(Str)
	U, _ := d.get(e["U"]).(Str)
	if r >= 5 {
		return d.unlock256(c, e, r, []byte(U))
	}
	if len(O) < 32 || len(U) < 16 {
		return ErrBad
	}
	if r == 2 || v == 1 {
		bits = 40
	}
	n := bits / 8
	h := md5.New()
	h.Write(padding)
	h.Write([]byte(O[:32]))
	_ = binary.Write(h, binary.LittleEndian, uint32(int32(d.float(e["P"]))))
	id := d.arr(d.Trailer["ID"])
	if len(id) > 0 {
		s, _ := d.get(id[0]).(Str)
		h.Write([]byte(s))
	}
	if r >= 4 && c.plainMD {
		h.Write([]byte{0xff, 0xff, 0xff, 0xff})
	}
	k := h.Sum(nil)
	if r >= 3 {
		for i := 0; i < 50; i++ {
			s := md5.Sum(k[:n])
			k = s[:]
		}
	}
	c.key = append([]byte(nil), k[:n]...)
	// does the empty password open it?
	var u []byte
	if r == 2 {
		u = append([]byte(nil), padding...)
		s, _ := rc4.NewCipher(c.key)
		s.XORKeyStream(u, u)
		if !bytes.Equal(u, []byte(U)[:min(32, len(U))]) {
			return ErrPassword
		}
	} else {
		h := md5.New()
		h.Write(padding)
		if len(id) > 0 {
			s, _ := d.get(id[0]).(Str)
			h.Write([]byte(s))
		}
		u = h.Sum(nil)
		for i := 0; i < 20; i++ {
			k := make([]byte, n)
			for j := range k {
				k[j] = c.key[j] ^ byte(i)
			}
			s, _ := rc4.NewCipher(k)
			s.XORKeyStream(u, u)
		}
		if !bytes.Equal(u[:16], []byte(U)[:16]) {
			return ErrPassword
		}
	}
	d.crypt = c
	d.objs = map[int]any{}
	return nil
}

func (d *Doc) unlock256(c *crypt, e Dict, r int, U []byte) error {
	ue, _ := d.get(e["UE"]).(Str)
	if len(U) < 48 || len(ue) < 32 {
		return ErrBad
	}
	hash := func(salt []byte) []byte {
		if r == 5 {
			s := sha256.Sum256(salt)
			return s[:]
		}
		return hash2B(salt)
	}
	if !bytes.Equal(hash(U[32:40]), U[:32]) {
		return ErrPassword
	}
	b, err := aes.NewCipher(hash(U[40:48]))
	if err != nil {
		return ErrBad
	}
	c.key = make([]byte, 32)
	cipher.NewCBCDecrypter(b, make([]byte, 16)).CryptBlocks(c.key, []byte(ue[:32]))
	d.crypt = c
	d.objs = map[int]any{}
	return nil
}

func hash2B(in []byte) []byte {
	s := sha256.Sum256(in)
	k := s[:]
	for i := 0; ; i++ {
		k1 := bytes.Repeat(k, 64)
		b, _ := aes.NewCipher(k[:16])
		cipher.NewCBCEncrypter(b, k[16:32]).CryptBlocks(k1, k1)
		m := 0
		for _, c := range k1[:16] {
			m += int(c)
		}
		switch m % 3 {
		case 0:
			s := sha256.Sum256(k1)
			k = s[:]
		case 1:
			s := sha512.Sum384(k1)
			k = s[:]
		default:
			s := sha512.Sum512(k1)
			k = s[:]
		}
		if i >= 63 && int(k1[len(k1)-1]) <= i-31 {
			return k[:32]
		}
	}
}

func (c *crypt) bytes(b []byte, how string, n, g int) []byte {
	if how == "" || len(b) == 0 {
		return b
	}
	key := c.key
	if how != "AES256" {
		h := md5.New()
		h.Write(c.key)
		h.Write([]byte{byte(n), byte(n >> 8), byte(n >> 16), byte(g), byte(g >> 8)})
		if how == "AES" {
			h.Write([]byte("sAlT"))
		}
		key = h.Sum(nil)[:min(16, len(c.key)+5)]
	}
	if how == "RC4" {
		s, err := rc4.NewCipher(key)
		if err != nil {
			return b
		}
		out := make([]byte, len(b))
		s.XORKeyStream(out, b)
		return out
	}
	if len(b) < 32 {
		return nil
	}
	k, err := aes.NewCipher(key)
	if err != nil {
		return b
	}
	body := b[16 : 16+(len(b)-16)/16*16]
	out := make([]byte, len(body))
	cipher.NewCBCDecrypter(k, b[:16]).CryptBlocks(out, body)
	if p := int(out[len(out)-1]); p >= 1 && p <= 16 {
		out = out[:len(out)-p]
	}
	return out
}

// open unpacks the strings of an object; its stream is unpacked when it is read.
func (c *crypt) open(v any, n, g int) any {
	if n == c.self {
		return v
	}
	switch t := v.(type) {
	case Str:
		return Str(c.bytes([]byte(t), c.str, n, g))
	case Arr:
		for i := range t {
			t[i] = c.open(t[i], n, g)
		}
	case Dict:
		for k := range t {
			t[k] = c.open(t[k], n, g)
		}
	case *Stream:
		c.open(t.D, n, g)
	}
	return v
}
