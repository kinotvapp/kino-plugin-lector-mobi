import { PAGE_CHARS, MAX_CHAPTERS, MAX_FOUND, HEADING, MAX_TEXT } from "./constants.js";
import { u16, u32, utf8, cp1252, openZip, b64encode } from "./codec.js";

export const attr = (tag, name) => {
  const m = new RegExp(`\\b${name}\\s*=\\s*("([^"]*)"|'([^']*)')`, "i").exec(tag);
  return m ? (m[2] !== undefined ? m[2] : m[3]) : "";
};
export const dirOf = (path) => (path.includes("/") ? path.slice(0, path.lastIndexOf("/") + 1) : "");
export const decodePath = (s) => { try { return decodeURIComponent(s); } catch { return s; } };

/** The path of an EPUB's cover picture in its package [opf] (base folder [base]), or "". */
export function epubCoverHref(opf, base) {
  const items = [];
  for (const m of opf.match(/<item\b[^>]*>/gi) || []) items.push({ id: attr(m, "id"), href: attr(m, "href"), type: attr(m, "media-type"), props: attr(m, "properties") });
  const image = (i) => /^image\/(png|jpeg|gif|webp)$/i.test(i.type);
  const metaCover = attr((/<meta\b[^>]*name\s*=\s*["']cover["'][^>]*>/i.exec(opf) || [""])[0], "content");
  const it = items.find((i) => image(i) && /\bcover-image\b/.test(i.props)) || items.find((i) => image(i) && metaCover && i.id === metaCover);
  return it ? base + it.href.split("#")[0] : "";
}

/** A picture's bytes as a `data:` url Kino's Image takes (png, jpeg, gif or webp by what the first bytes say), or "" when it is none or too big. */
export function coverDataUrl(b) {
  if (!b || b.length < 12 || b.length > 140_000) return "";
  const mime = b[0] === 0x89 && b[1] === 0x50 ? "png" : b[0] === 0xff && b[1] === 0xd8 ? "jpeg" : b[0] === 0x47 && b[1] === 0x49 ? "gif" : b[0] === 0x52 && b[1] === 0x49 && b[8] === 0x57 ? "webp" : "";
  return mime ? `data:image/${mime};base64,${b64encode(b)}` : "";
}

/** An .epub file's bytes to `{ title, html, cover }`: the spine's XHTML files, in reading order, joined. */
export function parseEpub(b) {
  const zip = openZip(b);
  const text = (name) => { const d = zip.read(name); return d ? utf8(d) : ""; };
  const enc = text("META-INF/encryption.xml");
  if (enc && /<(\w+:)?EncryptedData/i.test(enc) && !/idpf\.org\/2008\/embedding|ns\.adobe\.com\/pdf\/enc#RC|fontobfuscation/i.test(enc)) {
    throw new Error("Este libro tiene DRM (cifrado) y no se puede leer");
  }
  const container = text("META-INF/container.xml");
  const rootPath = attr((/<rootfile\b[^>]*>/i.exec(container) || [""])[0], "full-path");
  if (!rootPath) throw new Error("EPUB sin contenido (falta el paquete)");
  const opf = text(rootPath);
  const base = dirOf(rootPath);
  const items = new Map();
  for (const m of opf.match(/<item\b[^>]*>/gi) || []) items.set(attr(m, "id"), { href: attr(m, "href"), type: attr(m, "media-type"), props: attr(m, "properties") });
  const titleM = /<dc:title[^>]*>([\s\S]*?)<\/dc:title>/i.exec(opf);
  const title = titleM ? titleM[1].replace(/<[^>]+>/g, "").trim() : "";
  const parts = [];
  let size = 0;
  for (const m of opf.match(/<itemref\b[^>]*>/gi) || []) {
    const it = items.get(attr(m, "idref"));
    if (!it || !/x?html/i.test(it.type)) continue;
    const href = it.href.split("#")[0];
    const d = zip.read(base + href) || zip.read(base + decodePath(href));
    if (!d) continue;
    parts.push(utf8(d));
    size += d.length;
    if (size >= MAX_TEXT) break;
  }
  if (parts.length === 0) throw new Error("El EPUB no tiene capítulos de texto");
  let cover = null;
  try { const href = epubCoverHref(opf, base); if (href) cover = zip.read(href) || zip.read(base + decodePath(href.slice(base.length))); } catch { /* a book without a readable cover */ }
  return { title, html: parts.join("\n"), cover };
}

// ---------------------------------------------------------------- the MOBI format

/** One PalmDOC record decompressed (the LZ77 variant MOBI uses). [out] is the shared output buffer, [at] where it is filled to. */
export function palmdoc(inp, out, at) {
  let i = 0;
  let o = at;
  const n = inp.length;
  while (i < n) {
    const c = inp[i++];
    if (c === 0 || (c >= 9 && c <= 0x7f)) {
      out[o++] = c;
    } else if (c <= 8) {
      for (let k = 0; k < c && i < n; k++) out[o++] = inp[i++];
    } else if (c >= 0xc0) {
      out[o++] = 0x20;
      out[o++] = c ^ 0x80;
    } else {
      if (i >= n) break;
      const v = ((c << 8) | inp[i++]) & 0x3fff;
      const len = (v & 7) + 3;
      const dist = v >> 3;
      if (dist === 0 || dist > o - at) break; // a broken back-reference: stop this record
      for (let k = 0; k < len; k++) { out[o] = out[o - dist]; o++; }
    }
  }
  return o;
}

/** How many bytes of trailing data a record carries (the book's extra-data flags say which kinds). */
export function trailingSize(rec, flags) {
  let num = 0;
  let f = flags >> 1;
  while (f) {
    if (f & 1) {
      let size = 0;
      let bit = 0;
      let p = rec.length - num;
      while (p > 0) {
        const v = rec[p - 1];
        size |= (v & 0x7f) << bit;
        bit += 7;
        p--;
        if ((v & 0x80) || bit >= 28) break;
      }
      num += size;
    }
    f >>= 1;
  }
  if (flags & 1) num += (rec[rec.length - num - 1] & 3) + 1; // a character cut by the record boundary
  return num;
}

/** A .mobi file's bytes to `{ title, html }`. Throws an Error whose message says why a book cannot be read. */
export function parseMobi(b) {
  if (b.length < 100) throw new Error("El archivo es demasiado corto");
  const magic = String.fromCharCode(b[60], b[61], b[62], b[63], b[64], b[65], b[66], b[67]);
  if (magic !== "BOOKMOBI" && magic !== "TEXtREAd") throw new Error("No es un libro .mobi");
  const records = u16(b, 76);
  const offsets = [];
  for (let i = 0; i < records; i++) offsets.push(u32(b, 78 + i * 8));
  offsets.push(b.length);
  const rec = (i) => b.subarray(offsets[i], offsets[i + 1]);
  const r0 = offsets[0];
  const compression = u16(b, r0);
  const textLength = u32(b, r0 + 4);
  const textRecords = u16(b, r0 + 8);
  if (u16(b, r0 + 12) !== 0) throw new Error("Este libro tiene DRM (cifrado) y no se puede leer");
  if (compression !== 1 && compression !== 2) throw new Error("Compresión no soportada (HUFF/CDIC)");
  const hasMobi = String.fromCharCode(b[r0 + 16], b[r0 + 17], b[r0 + 18], b[r0 + 19]) === "MOBI";
  const headerLength = hasMobi ? u32(b, r0 + 20) : 0;
  const encoding = hasMobi ? u32(b, r0 + 28) : 1252;
  const flags = hasMobi && headerLength >= 0xe4 + 2 ? u16(b, r0 + 0xf2) : 0;
  let title = "";
  if (hasMobi) {
    const off = u32(b, r0 + 0x54);
    const len = u32(b, r0 + 0x58);
    if (off > 0 && len > 0 && r0 + off + len <= b.length) title = utf8(b, r0 + off, r0 + off + len);
  }
  const out = new Uint8Array(Math.min(textLength, MAX_TEXT) + 8192);
  let o = 0;
  for (let i = 1; i <= textRecords && i < records; i++) {
    const r = rec(i);
    const body = r.subarray(0, Math.max(0, r.length - (flags ? trailingSize(r, flags) : 0)));
    if (compression === 1) { out.set(body.subarray(0, Math.max(0, out.length - o)), o); o += Math.min(body.length, Math.max(0, out.length - o)); }
    else o = palmdoc(body, out, o);
    if (o >= MAX_TEXT) break;
  }
  const html = encoding === 65001 ? utf8(out, 0, o) : cp1252(out, 0, o);
  return { title, html };
}

/** Any supported book file to `{ title, html }`, by what its first bytes say it is. */
export function parseBook(b) {
  if (b.length > 4 && b[0] === 0x50 && b[1] === 0x4b) return parseEpub(b);
  return parseMobi(b);
}

// ---------------------------------------------------------------- text and pages

export const ENTITIES = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", hellip: "…", mdash: "—", ndash: "–", lsquo: "‘", rsquo: "’", ldquo: "“", rdquo: "”", laquo: "«", raquo: "»" };

/** The book's HTML as paragraphs; a heading is a paragraph that starts with U+0001. */
export function rawLines(html) {
  let s = html.replace(/<head[\s\S]*?<\/head>/gi, "").replace(/<(script|style)[\s\S]*?<\/\1>/gi, "");
  // The file's own line breaks are only its source wrapping (an EPUB is cut at 80 columns): paragraphs come from the tags.
  s = s.replace(/\s+/g, " ");
  // A heading is one line: the line breaks inside it (a title split by <br/>) are spaces.
  s = s.replace(/<h([1-3])[^>]*>([\s\S]*?)<\/h\1>/gi, (m, n, inner) => "\n" + HEADING + inner.replace(/<br\s*\/?>/gi, " ") + "\n").replace(/<\/h[1-6]>/gi, "\n");
  s = s.replace(/<\/(p|div|li|tr|blockquote)>|<br\s*\/?>|<mbp:pagebreak\s*\/?>|<p\b[^>]*>/gi, "\n");
  s = s.replace(/<[^>]+>/g, "");
  s = s.replace(/&(#x?[0-9a-f]+|[a-z]+);/gi, (m, e) => {
    if (e[0] === "#") {
      const cp = e[1] === "x" || e[1] === "X" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      return cp > 0 && cp < 0x110000 ? String.fromCodePoint(cp) : "";
    }
    return Object.hasOwn(ENTITIES, e.toLowerCase()) ? ENTITIES[e.toLowerCase()] : m;
  });
  return s.split("\n").map((l) => l.replace(/\s+/g, " ").trim()).filter((l) => l.length > 0 && l !== HEADING);
}

/** The whole book's lines as its paragraphs: the licence cut off, and the lines that are chapter titles marked. */
export function finishLines(lines) {
  // A Project Gutenberg file wraps the book in a licence: start at the book, end with it.
  const first = lines.findIndex((l) => l.includes("*** START OF"));
  const last = lines.findIndex((l) => l.includes("*** END OF"));
  const from = first >= 0 ? first + 1 : 0;
  const to = last > from ? last : lines.length;
  // A file with no heading tags (a Kindle one) still has lines like "CHAPTER IV." or "Libro primero": they are headings too.
  return lines.slice(from, to).map((l) => (l[0] !== HEADING && isHeadingLine(l) ? HEADING + l : l));
}

/** A book's HTML as its paragraphs (a heading starts with U+0001), in one go. */
export function paragraphs(html) {
  return finishLines(rawLines(html));
}

export const NUMBER = "(?:[ivxlcdm]{1,8}|\\d{1,3}|uno|dos|tres|cuatro|cinco|seis|siete|ocho|nueve|diez|primero|primera|segundo|segunda|tercero|tercera|cuarto|quinto|sexto|one|two|three|four|five|six|seven|eight|nine|ten|first|second|third|fourth|fifth)";
export const HEADING_WORDS = new RegExp("^(?:(?:chapter|cap[ií]tulo|libro|book|parte|part|canto|acto|act|tratado|treatise|section|secci[óo]n)\\s+" + NUMBER + "\\b[.:]?(?:\\s.{0,60})?|pr[óo]logo|prologue|ep[ií]logo|epilogue|prefacio|preface|introducci[óo]n|introduction)$", "i");

/** Whether a short line is a chapter title: "Chapter 3", "LIBRO PRIMERO", "Prólogo", or only a Roman numeral ("XVI."). */
export function isHeadingLine(l) {
  return l.length <= 80 && (HEADING_WORDS.test(l) || /^[IVXLCDM]{1,8}\.$/.test(l));
}

/** Paragraphs cut into pages of about [limit] characters; a long paragraph is cut at a sentence end. Each page is a string; paragraphs are split by a blank line. */
export function paginate(paras, limit = PAGE_CHARS) {
  return paginateIdx(paras, limit).pages;
}

/** The pages of [paras] (each is its pieces joined by a blank line) and, for each, the index of the paragraph it starts at. */
export function paginateIdx(paras, limit = PAGE_CHARS) {
  const pieces = [];
  paras.forEach((p, idx) => {
    if (p.length <= limit || p[0] === HEADING) { pieces.push({ t: p, at: idx }); return; }
    let rest = p;
    while (rest.length > limit) {
      let cut = rest.lastIndexOf(". ", limit);
      if (cut < limit / 3) cut = rest.lastIndexOf(" ", limit);
      if (cut < limit / 3) cut = limit;
      pieces.push({ t: rest.slice(0, cut + 1).trim(), at: idx });
      rest = rest.slice(cut + 1).trim();
    }
    if (rest) pieces.push({ t: rest, at: idx });
  });
  const pages = [];
  const starts = [];
  let cur = [];
  let len = 0;
  let from = 0;
  for (const piece of pieces) {
    if (len > 0 && len + piece.t.length > limit) { pages.push(cur.join("\n\n")); starts.push(from); cur = []; len = 0; }
    if (cur.length === 0) from = piece.at;
    cur.push(piece.t);
    len += piece.t.length;
  }
  if (cur.length) { pages.push(cur.join("\n\n")); starts.push(from); }
  return { pages, starts };
}

/** The index of the page that holds paragraph [p]. */
export function pageOf(starts, p) {
  let lo = 0;
  let hi = starts.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (starts[mid] <= p) lo = mid; else hi = mid - 1;
  }
  return lo;
}

/**
 * The headings of the book, as chapters: `{ t, p }` (title, paragraph). A run of five or more headings with hardly any text
 * between them whose titles come back later is a table of contents, and is left out (the chapters themselves are what is listed).
 */
export function chaptersOf(paras) {
  const all = [];
  for (let i = 0; i < paras.length; i++) {
    if (paras[i][0] !== HEADING) continue;
    const t = paras[i].slice(1).replace(/\s+/g, " ").trim().slice(0, 80);
    if (t && (all.length === 0 || all[all.length - 1].t !== t)) all.push({ t, p: i });
  }
  const out = [];
  let i = 0;
  while (i < all.length) {
    let j = i;
    while (j + 1 < all.length && all[j + 1].p - all[j].p <= 2) j++;
    const run = all.slice(i, j + 1);
    const later = new Set(all.slice(j + 1).map((c) => c.t));
    const isToc = run.length >= 5 && run.filter((c) => later.has(c.t)).length * 2 >= run.length;
    if (!isToc) out.push(...run);
    i = j + 1;
  }
  return out.slice(0, MAX_CHAPTERS);
}

export const plain = (s) => s.replace(/[áàäâ]/g, "a").replace(/[éèëê]/g, "e").replace(/[íìïî]/g, "i").replace(/[óòöô]/g, "o").replace(/[úùüû]/g, "u").replace(/ñ/g, "n");

/** Where [query] is in the book (case and accents aside): up to [MAX_FOUND] `{ p, t }` with a bit of the text around it. */
export function findInBook(paras, query) {
  const q = plain(String(query).toLowerCase().trim());
  if (q.length < 3) return [];
  const out = [];
  for (let i = 0; i < paras.length && out.length < MAX_FOUND; i++) {
    const text = paras[i][0] === HEADING ? paras[i].slice(1) : paras[i];
    const at = plain(text.toLowerCase()).indexOf(q);
    if (at < 0) continue;
    const from = Math.max(0, at - 30);
    out.push({ p: i, t: (from > 0 ? "…" : "") + text.slice(from, from + 90) });
  }
  return out;
}
