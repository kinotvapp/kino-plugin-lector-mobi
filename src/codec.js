import { MAX_TEXT } from "./constants.js";

// ---------------------------------------------------------------- bytes

export const B64 = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
export const B64_INDEX = (() => {
  const t = new Int16Array(128).fill(-1);
  for (let i = 0; i < 64; i++) t[B64.charCodeAt(i)] = i;
  return t;
})();

/** base64 to bytes. */
export function b64decode(s) {
  let n = s.length;
  while (n > 0 && s.charCodeAt(n - 1) === 61) n--; // '=' padding
  const out = new Uint8Array(Math.floor((n * 3) / 4));
  let o = 0;
  let acc = 0;
  let bits = 0;
  for (let i = 0; i < n; i++) {
    const c = s.charCodeAt(i);
    const v = c < 128 ? B64_INDEX[c] : -1;
    if (v < 0) continue; // line breaks and the like
    acc = (acc << 6) | v;
    bits += 6;
    if (bits >= 8) {
      bits -= 8;
      out[o++] = (acc >> bits) & 0xff;
    }
  }
  return out.subarray(0, o);
}

export const u16 = (b, o) => (b[o] << 8) | b[o + 1];
export const u32 = (b, o) => b[o] * 16777216 + ((b[o + 1] << 16) | (b[o + 2] << 8) | b[o + 3]);
export const le16 = (b, o) => b[o] | (b[o + 1] << 8);
export const le32 = (b, o) => (b[o] | (b[o + 1] << 8) | (b[o + 2] << 16)) + b[o + 3] * 16777216;

/** UTF-8 bytes to a string (no TextDecoder in the sandbox). Bad sequences become U+FFFD. */
export function utf8(b, start = 0, end = b.length) {
  const parts = [];
  let chunk = [];
  let i = start;
  while (i < end) {
    const c = b[i++];
    let cp = c;
    if (c >= 0xf0 && i + 2 < end) { cp = ((c & 7) << 18) | ((b[i] & 63) << 12) | ((b[i + 1] & 63) << 6) | (b[i + 2] & 63); i += 3; }
    else if (c >= 0xe0 && i + 1 < end) { cp = ((c & 15) << 12) | ((b[i] & 63) << 6) | (b[i + 1] & 63); i += 2; }
    else if (c >= 0xc0 && i < end) { cp = ((c & 31) << 6) | (b[i] & 63); i += 1; }
    else if (c >= 0x80) cp = 0xfffd;
    if (cp > 0xffff) { cp -= 0x10000; chunk.push(0xd800 + (cp >> 10), 0xdc00 + (cp & 1023)); } else chunk.push(cp);
    if (chunk.length >= 4096) { parts.push(String.fromCharCode.apply(null, chunk)); chunk = []; }
  }
  if (chunk.length) parts.push(String.fromCharCode.apply(null, chunk));
  return parts.join("");
}

/** Windows-1252 bytes to a string (the older MOBI books). */
export function cp1252(b, start, end) {
  const map = [0x20ac, 0x81, 0x201a, 0x192, 0x201e, 0x2026, 0x2020, 0x2021, 0x2c6, 0x2030, 0x160, 0x2039, 0x152, 0x8d, 0x17d, 0x8f, 0x90, 0x2018, 0x2019, 0x201c, 0x201d, 0x2022, 0x2013, 0x2014, 0x2dc, 0x2122, 0x161, 0x203a, 0x153, 0x9d, 0x17e, 0x178];
  const parts = [];
  for (let i = start; i < end; i += 4096) {
    const chunk = [];
    for (let j = i; j < Math.min(end, i + 4096); j++) { const c = b[j]; chunk.push(c >= 0x80 && c < 0xa0 ? map[c - 0x80] : c); }
    parts.push(String.fromCharCode.apply(null, chunk));
  }
  return parts.join("");
}

// ---------------------------------------------------------------- DEFLATE (an EPUB is a ZIP)

export const LBASE = [3, 4, 5, 6, 7, 8, 9, 10, 11, 13, 15, 17, 19, 23, 27, 31, 35, 43, 51, 59, 67, 83, 99, 115, 131, 163, 195, 227, 258];
export const LEXT = [0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 2, 2, 2, 2, 3, 3, 3, 3, 4, 4, 4, 4, 5, 5, 5, 5, 0];
export const DBASE = [1, 2, 3, 4, 5, 7, 9, 13, 17, 25, 33, 49, 65, 97, 129, 193, 257, 385, 513, 769, 1025, 1537, 2049, 3073, 4097, 6145, 8193, 12289, 16385, 24577];
export const DEXT = [0, 0, 0, 0, 1, 1, 2, 2, 3, 3, 4, 4, 5, 5, 6, 6, 7, 7, 8, 8, 9, 9, 10, 10, 11, 11, 12, 12, 13, 13];
export const CL_ORDER = [16, 17, 18, 0, 8, 7, 9, 6, 10, 5, 11, 4, 12, 3, 13, 2, 14, 1, 15];

/** A canonical Huffman table from code lengths: how many codes of each length, and the symbols in code order. */
export function huffman(lengths, n) {
  const count = new Uint16Array(16);
  const offs = new Uint16Array(16);
  const symbols = new Uint16Array(n);
  for (let i = 0; i < n; i++) count[lengths[i]]++;
  count[0] = 0;
  for (let i = 1; i < 16; i++) offs[i] = offs[i - 1] + count[i - 1];
  for (let i = 0; i < n; i++) if (lengths[i]) symbols[offs[lengths[i]]++] = i;
  return { count, symbols };
}

let FIXED = null;
export function fixedTables() {
  if (FIXED) return FIXED;
  const l = new Uint8Array(288);
  for (let i = 0; i < 144; i++) l[i] = 8;
  for (let i = 144; i < 256; i++) l[i] = 9;
  for (let i = 256; i < 280; i++) l[i] = 7;
  for (let i = 280; i < 288; i++) l[i] = 8;
  FIXED = { lit: huffman(l, 288), dist: huffman(new Uint8Array(30).fill(5), 30) };
  return FIXED;
}

/** Raw DEFLATE data to bytes ([sizeHint]: the expected size, so the buffer rarely grows). */
export function inflate(src, sizeHint = 0) {
  let pos = 0;
  let bitBuf = 0;
  let bitCnt = 0;
  let out = new Uint8Array(Math.max(sizeHint, 1024));
  let o = 0;
  const room = (n) => {
    if (o + n <= out.length) return;
    if (o + n > MAX_TEXT * 3) throw new Error("Archivo comprimido demasiado grande");
    const bigger = new Uint8Array(Math.max(out.length * 2, o + n));
    bigger.set(out.subarray(0, o));
    out = bigger;
  };
  const bits = (n) => {
    while (bitCnt < n) {
      if (pos >= src.length) throw new Error("Archivo comprimido truncado");
      bitBuf |= src[pos++] << bitCnt;
      bitCnt += 8;
    }
    const v = bitBuf & ((1 << n) - 1);
    bitBuf >>>= n;
    bitCnt -= n;
    return v;
  };
  const decode = (h) => {
    let code = 0;
    let first = 0;
    let index = 0;
    for (let len = 1; len < 16; len++) {
      code |= bits(1);
      const c = h.count[len];
      if (code - c < first) return h.symbols[index + (code - first)];
      index += c;
      first += c;
      first <<= 1;
      code <<= 1;
    }
    throw new Error("Archivo comprimido corrupto");
  };
  const codes = (lit, dist) => {
    for (;;) {
      const sym = decode(lit);
      if (sym < 256) { room(1); out[o++] = sym; continue; }
      if (sym === 256) return;
      const s = sym - 257;
      if (s >= 29) throw new Error("Archivo comprimido corrupto");
      const len = LBASE[s] + bits(LEXT[s]);
      const ds = decode(dist);
      if (ds >= 30) throw new Error("Archivo comprimido corrupto");
      const d = DBASE[ds] + bits(DEXT[ds]);
      if (d > o) throw new Error("Archivo comprimido corrupto");
      room(len);
      for (let k = 0; k < len; k++) { out[o] = out[o - d]; o++; }
    }
  };
  let last;
  do {
    last = bits(1);
    const type = bits(2);
    if (type === 0) {
      bitBuf = 0;
      bitCnt = 0;
      const len = le16(src, pos);
      pos += 4;
      room(len);
      out.set(src.subarray(pos, pos + len), o);
      o += len;
      pos += len;
    } else if (type === 1) {
      const t = fixedTables();
      codes(t.lit, t.dist);
    } else if (type === 2) {
      const nlen = bits(5) + 257;
      const ndist = bits(5) + 1;
      const ncode = bits(4) + 4;
      const lens = new Uint8Array(320);
      for (let i = 0; i < ncode; i++) lens[CL_ORDER[i]] = bits(3);
      const cl = huffman(lens.subarray(0, 19), 19);
      const all = new Uint8Array(nlen + ndist);
      let i = 0;
      while (i < nlen + ndist) {
        const sym = decode(cl);
        if (sym < 16) { all[i++] = sym; continue; }
        let prev = 0;
        let rep;
        if (sym === 16) { if (i === 0) throw new Error("Archivo comprimido corrupto"); prev = all[i - 1]; rep = 3 + bits(2); }
        else if (sym === 17) rep = 3 + bits(3);
        else rep = 11 + bits(7);
        if (i + rep > nlen + ndist) throw new Error("Archivo comprimido corrupto");
        while (rep--) all[i++] = prev;
      }
      codes(huffman(all.subarray(0, nlen), nlen), huffman(all.subarray(nlen), ndist));
    } else {
      throw new Error("Archivo comprimido corrupto");
    }
  } while (!last);
  return out.subarray(0, o);
}

// ---------------------------------------------------------------- ZIP and EPUB

/** The files of a ZIP: `{ names, read(name) }`, read through the central directory (stored or deflated entries only). */
export function openZip(b) {
  let e = -1;
  for (let i = b.length - 22; i >= Math.max(0, b.length - 65557); i--) {
    if (b[i] === 0x50 && b[i + 1] === 0x4b && b[i + 2] === 5 && b[i + 3] === 6) { e = i; break; }
  }
  if (e < 0) throw new Error("No es un archivo EPUB (ZIP)");
  const count = le16(b, e + 10);
  let p = le32(b, e + 16);
  const entries = new Map();
  for (let i = 0; i < count; i++) {
    if (le32(b, p) !== 0x02014b50) break;
    const flags = le16(b, p + 8);
    const method = le16(b, p + 10);
    const csize = le32(b, p + 20);
    const usize = le32(b, p + 24);
    const nlen = le16(b, p + 28);
    const xlen = le16(b, p + 30);
    const clen = le16(b, p + 32);
    const off = le32(b, p + 42);
    entries.set(utf8(b, p + 46, p + 46 + nlen), { flags, method, csize, usize, off });
    p += 46 + nlen + xlen + clen;
  }
  const read = (name) => {
    const en = entries.get(name);
    if (!en) return null;
    if (en.flags & 1) throw new Error("Este libro tiene DRM (cifrado) y no se puede leer");
    if (en.usize > MAX_TEXT) throw new Error("Un capítulo es demasiado grande");
    const start = en.off + 30 + le16(b, en.off + 26) + le16(b, en.off + 28);
    const data = b.subarray(start, start + en.csize);
    if (en.method === 0) return data;
    if (en.method === 8) return inflate(data, en.usize);
    throw new Error("Método de compresión del EPUB no soportado");
  };
  return { names: [...entries.keys()], read };
}

/** base64 of bytes. */
export function b64encode(b) {
  const parts = [];
  for (let i = 0; i < b.length; i += 3) {
    const n = (b[i] << 16) | ((b[i + 1] || 0) << 8) | (b[i + 2] || 0);
    parts.push(B64[n >> 18] + B64[(n >> 12) & 63] + (i + 1 < b.length ? B64[(n >> 6) & 63] : "=") + (i + 2 < b.length ? B64[n & 63] : "="));
  }
  return parts.join("");
}

/** The entries of a ZIP's central directory bytes: name → { flags, method, csize, usize, off, nlen, xlen, raw }. */
export function parseCentral(cd, count) {
  const entries = new Map();
  let p = 0;
  for (let i = 0; i < count; i++) {
    if (p + 46 > cd.length || le32(cd, p) !== 0x02014b50) break;
    const nlen = le16(cd, p + 28);
    const xlen = le16(cd, p + 30);
    const clen = le16(cd, p + 32);
    entries.set(utf8(cd, p + 46, p + 46 + nlen), {
      flags: le16(cd, p + 8), method: le16(cd, p + 10), csize: le32(cd, p + 20), usize: le32(cd, p + 24),
      off: le32(cd, p + 42), nlen, xlen, raw: cd.subarray(p, p + 46 + nlen + xlen + clen),
    });
    p += 46 + nlen + xlen + clen;
  }
  return entries;
}

/** A ZIP made of only the given `{ raw, rec }` entries (the central directory bytes and the local record bytes of each). */
export function buildZip(list) {
  let size = 22;
  for (const e of list) size += e.rec.length + e.raw.length;
  const out = new Uint8Array(size);
  const offs = [];
  let o = 0;
  for (const e of list) { offs.push(o); out.set(e.rec, o); o += e.rec.length; }
  const cdStart = o;
  list.forEach((e, i) => {
    out.set(e.raw, o);
    out[o + 42] = offs[i] & 255; out[o + 43] = (offs[i] >> 8) & 255; out[o + 44] = (offs[i] >> 16) & 255; out[o + 45] = (offs[i] >>> 24) & 255;
    o += e.raw.length;
  });
  const cdSize = o - cdStart;
  const eocd = [0x50, 0x4b, 5, 6, 0, 0, 0, 0, list.length & 255, list.length >> 8, list.length & 255, list.length >> 8,
    cdSize & 255, (cdSize >> 8) & 255, (cdSize >> 16) & 255, (cdSize >>> 24) & 255,
    cdStart & 255, (cdStart >> 8) & 255, (cdStart >> 16) & 255, (cdStart >>> 24) & 255, 0, 0];
  out.set(eocd, o);
  return out;
}
