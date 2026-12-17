import { PAGE_LIMITS, PAGE_FACTOR, MAX_CATS, TEXT_BUDGET, LIB, CATS, parasKey, posKey, bmKey, noteKey, coverKey, BOOK_KEY, DEFAULT_CATS, SLICE_CHARS, STEP_MS, prepKey, htmlKey, rawKey } from "./constants.js";
import { coverDataUrl, parseBook, rawLines, finishLines, paginateIdx } from "./book.js";
import { download } from "./sources.js";

/** What the reader keeps in memory about the book on show, so a page turn does not read the storage again. */
export const EMPTY_LIVE = { key: "", paras: null, size: 0, limit: 0, pages: null, starts: null };
let live = EMPTY_LIVE;

/** A storage value holds at most 2 MB: the text of a long book is kept in pieces of this many characters. */
export const CHUNK_CHARS = 700_000;

export async function readParas(key) {
  const n = Number(await kino.storage.get(parasKey(key)));
  if (!Number.isInteger(n) || n < 1) return null;
  const parts = [];
  for (let i = 0; i < n; i++) {
    const c = await kino.storage.get(`${parasKey(key)}:${i}`);
    if (typeof c !== "string") return null;
    parts.push(c);
  }
  return parts.join("");
}

export async function removeParas(key) {
  const n = Number(await kino.storage.get(parasKey(key)));
  for (let i = 0; i < (Number.isInteger(n) ? n : 0); i++) await kino.storage.remove(`${parasKey(key)}:${i}`);
  await kino.storage.remove(parasKey(key));
}

export async function writeParas(key, text) {
  await removeParas(key);
  const n = Math.ceil(text.length / CHUNK_CHARS);
  try {
    for (let i = 0; i < n; i++) await kino.storage.set(`${parasKey(key)}:${i}`, text.slice(i * CHUNK_CHARS, (i + 1) * CHUNK_CHARS));
    await kino.storage.set(parasKey(key), String(n));
  } catch (e) {
    for (let i = 0; i < n; i++) await kino.storage.remove(`${parasKey(key)}:${i}`);
    throw new Error("No cabe en el almacenamiento del plugin: borra algún libro de tu biblioteca");
  }
}

export async function libraryMap() {
  try {
    const m = JSON.parse((await kino.storage.get(LIB)) || "{}");
    const out = {};
    if (m && typeof m === "object") for (const [k, v] of Object.entries(m)) if (BOOK_KEY.test(k) && v && v.title) out[k] = v;
    return out;
  } catch { return {}; }
}

export const saveLibrary = (m) => kino.storage.set(LIB, JSON.stringify(m));

/** The library, the last book read first: `{ key, title, n, fav, cat, cached, last }`. */
export async function shelf() {
  return Object.entries(await libraryMap()).map(([key, v]) => ({ key, ...v })).sort((a, b) => (b.last || 0) - (a.last || 0));
}

export async function categories() {
  try {
    const c = JSON.parse((await kino.storage.get(CATS)) || "null");
    if (Array.isArray(c)) return c.filter((x) => typeof x === "string" && x).slice(0, MAX_CATS);
  } catch { /* the defaults */ }
  return DEFAULT_CATS;
}

/** Drops a book from the library, with its text, place, bookmarks, notes and cover. */
export async function forget(key) {
  await removeParas(key);
  for (const k of [posKey(key), bmKey(key), noteKey(key), coverKey(key)]) await kino.storage.remove(k);
  const m = await libraryMap();
  delete m[key];
  await saveLibrary(m);
  if (live.key === key) live = EMPTY_LIVE;
}

/** Only the downloaded text goes (the book stays in the library with its notes and place, and downloads again when opened). */
export async function dropText(key) {
  await removeParas(key);
  const m = await libraryMap();
  if (m[key]) { m[key].cached = false; m[key].sz = 0; await saveLibrary(m); }
  if (live.key === key) live = EMPTY_LIVE;
}

/**
 * The book is open now: it goes first in the library (added if new), keeps its favourite mark and category, and when the texts
 * kept pass [TEXT_BUDGET] characters the ones read longest ago are dropped (never this one).
 */
export async function touchLibrary(key, title, n, size) {
  const m = await libraryMap();
  const old = m[key] || {};
  m[key] = { title: title || old.title || key, n, sz: size, fav: !!old.fav, cat: old.cat || "", last: Date.now(), cached: true };
  const byAge = Object.entries(m).filter(([k, v]) => k !== key && v.cached).sort((a, b) => (a[1].last || 0) - (b[1].last || 0));
  let total = Object.values(m).reduce((t, v) => t + (v.cached ? v.sz || 0 : 0), 0);
  for (const [k, v] of byAge) {
    if (total <= TEXT_BUDGET) break;
    await removeParas(k);
    total -= v.sz || 0;
    m[k] = { ...v, cached: false, sz: 0 };
  }
  await saveLibrary(m);
}

export async function patchBook(key, patch) {
  const m = await libraryMap();
  if (!m[key]) return false;
  m[key] = { ...m[key], ...patch };
  await saveLibrary(m);
  return true;
}

/** The paragraphs of book [key], from the storage or downloaded and read now (a heading starts with U+0001). */
export async function parasOf(key) {
  if (live.key === key && live.paras) return { paras: live.paras, size: live.size };
  const kept = await readParas(key);
  if (typeof kept !== "string" || kept.length === 0) return null;
  const paras = kept.split("\n");
  live = { key, paras, size: kept.length, limit: 0, pages: null, starts: null };
  return { paras, size: kept.length };
}

/** The book's text, for a screen that shows it: kept already, or a friendly error (the person opens it again from the library). */
export async function parasNow(key) {
  const got = await parasOf(key);
  if (!got) throw new Error("El texto de este libro ya no está guardado: ábrelo otra vez desde tu biblioteca");
  return got;
}

/** Cuts [html] into pieces of about [size] characters, each ending at the end of a paragraph, division or break where one is near. */
export function sliceHtml(html, size = SLICE_CHARS) {
  const out = [];
  let at = 0;
  while (at < html.length) {
    let end = Math.min(html.length, at + size);
    if (end < html.length) {
      let cut = -1;
      for (const t of ["</p>", "</div>", "<br/>", "<br>", "<br />"]) {
        const k = html.indexOf(t, end);
        if (k >= 0 && k - end < 20_000 && (cut < 0 || k + t.length < cut)) cut = k + t.length;
      }
      if (cut < 0) { const m = html.indexOf(">", end); cut = m >= 0 ? m + 1 : html.length; }
      end = cut;
    }
    out.push(html.slice(at, end));
    at = end;
  }
  return out;
}

export async function prepClear(key) {
  let meta = null;
  try { meta = JSON.parse((await kino.storage.get(prepKey(key))) || "null"); } catch { /* none */ }
  for (let i = 0; i < (meta ? meta.n : 0); i++) { await kino.storage.remove(htmlKey(key, i)); await kino.storage.remove(rawKey(key, i)); }
  await kino.storage.remove(prepKey(key));
}

/**
 * One step of getting book [key] ready to read. Returns `{ paras, size }` when it is, else `{ pct }` and the next step goes on
 * from what was kept: first the download and the file's reading (cut into pieces of HTML), then each piece into its paragraphs
 * (a few per step), then the pieces joined, the licence cut off and the text kept. Throws an Error with `partial` while the
 * download itself is not finished.
 */
export async function prepare(key) {
  const started = Date.now();
  let meta = null;
  try { meta = JSON.parse((await kino.storage.get(prepKey(key))) || "null"); } catch { /* a fresh start */ }
  if (!meta) {
    const { html, cover } = parseBook(await download(key));
    const slices = sliceHtml(html);
    for (let i = 0; i < slices.length; i++) await kino.storage.set(htmlKey(key, i), slices[i]);
    const coverUrl = coverDataUrl(cover);
    if (coverUrl) await kino.storage.set(coverKey(key), coverUrl);
    meta = { n: slices.length, i: 0 };
    await kino.storage.set(prepKey(key), JSON.stringify(meta));
    return { pct: 0 };
  }
  while (meta.i < meta.n && Date.now() - started < STEP_MS) {
    const html = (await kino.storage.get(htmlKey(key, meta.i))) || "";
    await kino.storage.set(rawKey(key, meta.i), rawLines(html).join("\n"));
    await kino.storage.remove(htmlKey(key, meta.i));
    meta.i++;
    await kino.storage.set(prepKey(key), JSON.stringify(meta));
  }
  if (meta.i < meta.n) return { pct: Math.round((meta.i / meta.n) * 100) };
  const lines = [];
  for (let i = 0; i < meta.n; i++) for (const l of ((await kino.storage.get(rawKey(key, i))) || "").split("\n")) if (l) lines.push(l);
  const paras = finishLines(lines);
  if (paras.length === 0) { await prepClear(key); throw new Error("El libro no tiene texto"); }
  const joined = paras.join("\n");
  await writeParas(key, joined);
  await prepClear(key);
  live = { key, paras, size: joined.length, limit: 0, pages: null, starts: null };
  return { paras, size: joined.length };
}

/** Characters a page holds at text size [fs] in the window [ctx] = { device, size } (no size: the old fixed budget). */
export function pageLimit(ctx, fs) {
  const z = ctx && ctx.size;
  let f = 1;
  if (ctx && ctx.device === "tv") f = PAGE_FACTOR.tv;
  else if (z) {
    const portrait = z.orientation === "portrait";
    if (z.heightClass === "compact") f = PAGE_FACTOR.phoneLandscape;
    else if (z.widthClass === "compact") f = PAGE_FACTOR.phonePortrait;
    else f = portrait ? PAGE_FACTOR.tabletPortrait : PAGE_FACTOR.tabletLandscape;
  }
  return Math.round(PAGE_LIMITS[fs] * f);
}

/** The window of the last drawn screen: events carry no size, so the page they turn must be cut like the one on show. */
let seen = null;
export async function seeWindow(ctx) {
  const json = JSON.stringify({ device: ctx.device, size: ctx.size });
  if (!ctx.size && !ctx.device) return;
  seen = json;
  try { if ((await kino.storage.get("win1")) !== json) await kino.storage.set("win1", json); } catch { /* the memory copy serves */ }
}
export async function lastWindow() {
  try { return JSON.parse(seen || (await kino.storage.get("win1")) || "{}"); } catch { return {}; }
}

/** The pages of the book on show with [limit] characters a page, and where each starts. */
export function pagesFor(paras, limit) {
  if (live.paras === paras && live.limit === limit && live.pages) return live;
  const { pages, starts } = paginateIdx(paras, limit);
  live = { ...live, limit, pages, starts };
  return live;
}

/** A list the person keeps for a book (bookmarks or notes), from the storage: `{ p, t }` sorted by place. */
export async function listOf(key, storageKey) {
  try {
    const m = JSON.parse((await kino.storage.get(storageKey(key))) || "[]");
    return Array.isArray(m) ? m.filter((x) => x && Number.isInteger(x.p)).sort((a, b) => a.p - b.p) : [];
  } catch { return []; }
}
export const marksOf = (key) => listOf(key, bmKey);
export const notesOf = (key) => listOf(key, noteKey);

export async function placeOf(key) {
  const p = Number(await kino.storage.get(posKey(key)));
  return Number.isInteger(p) && p > 0 ? p : 0;
}
