// Pictures for the tools: reads a PNG's grays (its red channel, 8 bits), and
// writes one in the Kindle's 16 grays.
'use strict';
const fs = require('fs'), zlib = require('zlib');

function readPng(f) {
  const b = Buffer.isBuffer(f) ? f : fs.readFileSync(f); let p = 8, w, h, ct, depth; const idat = [];
  while (p < b.length) {
    const len = b.readUInt32BE(p), type = b.toString('ascii', p + 4, p + 8), d = b.slice(p + 8, p + 8 + len);
    if (type === 'IHDR') { w = d.readUInt32BE(0); h = d.readUInt32BE(4); depth = d[8]; ct = d[9]; if (d[12]) throw new Error('interlaced PNG'); }
    if (type === 'IDAT') idat.push(d);
    p += 12 + len;
  }
  if (depth !== 8) throw new Error('only 8-bit PNGs');
  const raw = zlib.inflateSync(Buffer.concat(idat)), bpp = { 0: 1, 2: 3, 4: 2, 6: 4 }[ct], st = w * bpp, g = new Uint8Array(w * h);
  let prev = Buffer.alloc(st);
  for (let y = 0; y < h; y++) {
    const f = raw[y * (st + 1)], line = Buffer.from(raw.slice(y * (st + 1) + 1, (y + 1) * (st + 1)));
    for (let i = 0; i < st; i++) {
      const a = i >= bpp ? line[i - bpp] : 0, u = prev[i], c = i >= bpp ? prev[i - bpp] : 0;
      let v = line[i];
      if (f === 1) v += a; else if (f === 2) v += u; else if (f === 3) v += (a + u) >> 1;
      else if (f === 4) { const pp = a + u - c, pa = Math.abs(pp - a), pb = Math.abs(pp - u), pc = Math.abs(pp - c); v += (pa <= pb && pa <= pc) ? a : (pb <= pc ? u : c); }
      line[i] = v & 255;
    }
    for (let x = 0; x < w; x++) g[y * w + x] = line[x * bpp];
    prev = line;
  }
  return { w, h, g };
}

// {w, h, g} as a PNG of 4 bits a dot
function gray16(p) {
  const st = Math.ceil(p.w / 2), raw = Buffer.alloc((st + 1) * p.h);
  for (let y = 0; y < p.h; y++) for (let x = 0; x < p.w; x++) raw[y * (st + 1) + 1 + (x >> 1)] |= Math.round(p.g[y * p.w + x] / 17) << (x & 1 ? 0 : 4);
  const crcs = gray16.t || (gray16.t = Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1; return n >>> 0; }));
  const chunk = (type, d) => {
    const b = Buffer.concat([Buffer.alloc(4), Buffer.from(type), d, Buffer.alloc(4)]); b.writeUInt32BE(d.length, 0);
    let c = 0xffffffff; for (let i = 4; i < b.length - 4; i++) c = crcs[(c ^ b[i]) & 255] ^ (c >>> 8);
    b.writeUInt32BE((c ^ 0xffffffff) >>> 0, b.length - 4); return b;
  };
  const head = Buffer.alloc(13); head.writeUInt32BE(p.w, 0); head.writeUInt32BE(p.h, 4); head[8] = 4;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', head), chunk('IDAT', zlib.deflateSync(raw, { level: 9 })), chunk('IEND', Buffer.alloc(0))]);
}
module.exports = { readPng, gray16 };
