package main

import (
	"bytes"
	"encoding/binary"
	"fmt"
	"strings"
	"unicode/utf16"
)

// What Windows shows of a program (its icon, its name and version, what it
// needs) are "resources": a tree of kinds, numbers and languages, with the
// data after it. Go's linker takes them from an object file (.syso), which is
// made here, so that no other tool is needed.

type res struct {
	kind, id int
	data     []byte
}

func le(b *bytes.Buffer, v ...any) {
	for _, x := range v {
		_ = binary.Write(b, binary.LittleEndian, x)
	}
}

func resources(version string, icons map[int][]byte) []byte {
	var all []res // (sorted by kind and number: the tree wants it so)
	var group bytes.Buffer
	sizes := []int{16, 32, 48, 256}
	le(&group, uint16(0), uint16(1), uint16(len(sizes)))
	for i, n := range sizes {
		all = append(all, res{3, i + 1, icons[n]})
		le(&group, uint8(n), uint8(n), uint8(0), uint8(0), uint16(1), uint16(32), uint32(len(icons[n])), uint16(i+1)) // (256 is written 0)
	}
	all = append(all, res{14, 1, group.Bytes()}, res{16, 1, versionInfo(version)}, res{24, 1, []byte(manifest)})
	return object(all)
}

const manifest = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<assembly xmlns="urn:schemas-microsoft-com:asm.v1" manifestVersion="1.0">
<trustInfo xmlns="urn:schemas-microsoft-com:asm.v3"><security><requestedPrivileges><requestedExecutionLevel level="asInvoker" uiAccess="false"/></requestedPrivileges></security></trustInfo>
<compatibility xmlns="urn:schemas-microsoft-com:compatibility.v1"><application><supportedOS Id="{8e0f7a12-bfb3-4fe8-b9a5-48fd50a15a9a}"/></application></compatibility>
<application xmlns="urn:schemas-microsoft-com:asm.v3"><windowsSettings><dpiAware xmlns="http://schemas.microsoft.com/SMI/2005/WindowsSettings">true</dpiAware><longPathAware xmlns="http://schemas.microsoft.com/SMI/2016/WindowsSettings">true</longPathAware></windowsSettings></application>
</assembly>`

func wide(s string) []uint16 { return append(utf16.Encode([]rune(s)), 0) }

func pad(b *bytes.Buffer, to int) {
	for b.Len()%to != 0 {
		b.WriteByte(0)
	}
}

// block is one part of the version: its length, its value's length, whether
// that is text, its name, the value, and the parts in it.
func block(name string, text bool, value []byte, valueLen int, parts ...[]byte) []byte {
	var b bytes.Buffer
	kind := uint16(0)
	if text {
		kind = 1
	}
	le(&b, uint16(0), uint16(valueLen), kind, wide(name))
	pad(&b, 4)
	b.Write(value)
	for _, p := range parts {
		pad(&b, 4)
		b.Write(p)
	}
	out := b.Bytes()
	binary.LittleEndian.PutUint16(out, uint16(len(out)))
	return out
}

func versionInfo(version string) []byte {
	var n [4]uint16
	plain, _, _ := strings.Cut(version, "-")
	_, _ = fmt.Sscanf(plain, "%d.%d.%d", &n[0], &n[1], &n[2])
	var fixed bytes.Buffer
	ms, ls := uint32(n[0])<<16|uint32(n[1]), uint32(n[2])<<16
	le(&fixed, uint32(0xFEEF04BD), uint32(0x10000), ms, ls, ms, ls, uint32(0x3F), uint32(0), uint32(0x40004), uint32(1), uint32(0), uint32(0), uint32(0))
	var strs [][]byte
	for _, kv := range [][2]string{{"CompanyName", "KindleOS"}, {"FileDescription", "KindleOS bridge"}, {"FileVersion", version}, {"InternalName", "kosbridge"},
		{"OriginalFilename", "kosbridge.exe"}, {"ProductName", "KindleOS"}, {"ProductVersion", version}} {
		var v bytes.Buffer
		w := wide(kv[1])
		le(&v, w)
		strs = append(strs, block(kv[0], true, v.Bytes(), len(w)))
	}
	return block("VS_VERSION_INFO", false, fixed.Bytes(), fixed.Len(),
		block("StringFileInfo", true, nil, 0, block("040904b0", true, nil, 0, strs...)),
		block("VarFileInfo", true, nil, 0, block("Translation", false, []byte{0x09, 0x04, 0xB0, 0x04}, 4)))
}

// object is a COFF file for amd64 with one section, .rsrc.
func object(all []res) []byte {
	var kinds []int
	of := map[int][]res{}
	for _, r := range all {
		if of[r.kind] == nil {
			kinds = append(kinds, r.kind)
		}
		of[r.kind] = append(of[r.kind], r)
	}
	// where everything lies: the kinds, their numbers, the languages, the
	// entries, the data
	const dir, ent = 16, 8
	numbers := dir + ent*len(kinds)
	langs := numbers + dir*len(kinds) + ent*len(all)
	entries := langs + (dir+ent)*len(all)
	data := entries + 16*len(all)
	var tree, blob bytes.Buffer
	head := func(n int) { le(&tree, uint32(0), uint32(0), uint16(0), uint16(0), uint16(0), uint16(n)) }
	const more = 0x80000000
	head(len(kinds))
	at := numbers
	for _, k := range kinds {
		le(&tree, uint32(k), uint32(at)|more)
		at += dir + ent*len(of[k])
	}
	i := 0
	for _, k := range kinds {
		head(len(of[k]))
		for _, r := range of[k] {
			le(&tree, uint32(r.id), uint32(langs+i*(dir+ent))|more)
			i++
		}
	}
	for i := range all {
		head(1)
		le(&tree, uint32(0x409), uint32(entries+i*16))
	}
	var fix []uint32 // the entries' addresses are only known to the linker
	for _, r := range all {
		pad(&blob, 8)
		fix = append(fix, uint32(tree.Len()))
		le(&tree, uint32(data+blob.Len()), uint32(len(r.data)), uint32(0), uint32(0))
		blob.Write(r.data)
	}
	pad(&blob, 8)
	tree.Write(blob.Bytes())

	const file, section = 20, 40
	var b bytes.Buffer
	relocs := file + section + tree.Len()
	symbols := relocs + 10*len(fix)
	le(&b, uint16(0x8664), uint16(1), uint32(0), uint32(symbols), uint32(1), uint16(0), uint16(4)) // (4: no line numbers)
	b.WriteString(".rsrc\x00\x00\x00")
	le(&b, uint32(0), uint32(0), uint32(tree.Len()), uint32(file+section), uint32(relocs), uint32(0), uint16(len(fix)), uint16(0), uint32(0x40000040))
	b.Write(tree.Bytes())
	for _, f := range fix {
		le(&b, f, uint32(0), uint16(3)) // the address, from the program's beginning
	}
	b.WriteString(".rsrc\x00\x00\x00")
	le(&b, uint32(0), int16(1), uint16(0), uint8(3), uint8(0))
	le(&b, uint32(4)) // no long names
	return b.Bytes()
}
