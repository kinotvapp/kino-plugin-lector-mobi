// Lector de libros (prototype): reads DRM-free .mobi and .epub books inside a Kino plugin screen.
//
// Books come from Project Gutenberg (a small shelf) and from archive.org (a search box). The plugin downloads the file with
// kino.fetch (bytes as base64) and reads it here in JavaScript: a .mobi is a Palm database with PalmDOC-compressed HTML, an
// .epub is a ZIP of XHTML files listed by a spine. Both end as paragraphs, cut into pages and kept in kino.storage, so a
// book is downloaded once. The screen shows one page at a time with Previous / Next and remembers the page you were on.
//
// Not supported on purpose: books with DRM (Kindle encryption, Adobe/LCP EPUB), the old Huffman MOBI compression and images.


import { MAX_MARKS, MAX_NOTES, NOTE_CHARS, MAX_CATS, HEADING, CATS, posKey, bmKey, noteKey, coverKey, BOOK_KEY, clamp, message } from "./constants.js";
import { pageOf, findInBook } from "./book.js";
import { searchUrl, searchResults, gutenberg } from "./sources.js";
import { readLibrary, readMarks, continueBook, shelfBooks, allMarks, classicsUrl, classicsResults, classicsLang } from "./home-data.js";
import { libraryMap, shelf, categories, forget, dropText, touchLibrary, patchBook, parasOf, parasNow, prepClear, prepare, pagesFor, pageLimit, seeWindow, lastWindow, marksOf, notesOf, placeOf } from "./library.js";
import { TABS, NAVS, EXPLORE_TABS, hasFiles, TOC_TABS, SIZES, fontOf, spanOf } from "./ui/shared.js";
import { library } from "./ui/library.js";
import { reader } from "./ui/reader.js";
import { contents } from "./ui/contents.js";
import { noteScreen } from "./ui/note.js";
import { categoryScreen, bookMenu } from "./ui/menus.js";

/** The library screen for state [s]: reads only what the section on show draws. [ctx] = { device, lang }. */
async function libraryScreen(s, ctx) {
  const nav = NAVS.includes(s.nav) ? s.nav : "biblioteca";
  const all = nav === "biblioteca" && s.tab === "mine";
  const mine = await shelf();
  const x = { tv: ctx.device === "tv", immersive: ctx.device !== "tv" && ctx.immersive === true, top: ctx.top, bottom: ctx.bottom, lang: classicsLang(ctx.lang || kino.lang) };
  const covers = {};
  const places = {};
  if (nav === "biblioteca" && !all) {
    const lib = await readLibrary();
    x.cont = continueBook(lib);
    x.shelf = shelfBooks(lib);
    try { x.pin = !x.tv && (await kino.storage.get("pin1")) !== "1"; } catch { x.pin = false; }
    return library(s, mine, x);
  }
  if (nav === "marcadores") {
    const lib = await libraryMap();
    const { marks, notes } = await readMarks(lib, 30);
    x.marks = allMarks(lib, marks, notes, 60);
    return library(s, mine, x);
  }
  let fileList = [];
  if (nav === "explorar" && s.tab === "files" && hasFiles()) { try { fileList = await kino.files.list({ kinds: ["book"] }); } catch { fileList = []; } }
  const keys = nav === "explorar"
    ? [...(s.gb && s.gb.items ? s.gb.items.map((b) => "gb:" + b.id) : []), ...(Array.isArray(s.results) ? s.results : []).map((r) => "ia:" + r.id)]
    : mine.map((m) => m.key);
  for (const k of keys) { const c = await kino.storage.get(coverKey(k)); if (typeof c === "string" && c) covers[k] = c; }
  if (all) for (const m of mine) places[m.key] = await placeOf(m.key);
  return library({ ...s, covers, places, fileList }, mine, x);
}

export async function screen({ state, device, lang, size, insets, caps }) {
  const s = state && typeof state === "object" ? state : {};
  const ctx = { device, lang, immersive: Array.isArray(caps) && caps.includes("immersive"), top: insets && insets.top, bottom: insets && insets.bottom };
  if (s.view === "category" && s.target) return categoryScreen(s);
  if ((s.view === "read" || s.view === "toc" || s.view === "note") && s.key) {
    try {
      const { paras } = await parasNow(s.key);
      await seeWindow({ device, size });
      const book = pagesFor(paras, pageLimit({ device, size }, fontOf(s)));
      if (s.view === "toc") return contents(s, book, paras, await marksOf(s.key), await notesOf(s.key));
      if (s.view === "note") return noteScreen(s, book, await notesOf(s.key));
      return reader(s, book, await marksOf(s.key), await notesOf(s.key), paras);
    } catch (e) { return libraryScreen({ ...s, view: "lib", error: message(e) }, ctx); }
  }
  return libraryScreen(s, ctx);
}

/** The keys older versions of this plugin kept (a book as one big value, a shelf and places of another shape) are dropped once. */
async function purgeOld() {
  for (const k of kino.storage.keys()) if (k === "shelf3" || k.startsWith("book3:") || k.startsWith("pos:")) await kino.storage.remove(k);
}

/** Opens book [key]: its text (got ready a step at a time, with a timer asking for the next step) and the place the person was at. */
async function openBook(s, key, title) {
  try {
    const got = (await parasOf(key)) || (await prepare(key));
    if (!got.paras) return { state: { ...s, view: "lib", error: "", prep: { key, title, pct: got.pct } } };
    await touchLibrary(key, title, got.paras.length, got.size);
    const fs = fontOf({ fs: Number(await kino.storage.get("fs")) || 0 });
    return { state: { ...s, view: "read", key, title, p: clamp(await placeOf(key), 0, got.paras.length - 1), fs, error: "", prep: null, askDrop: "" } };
  } catch (e) {
    return { state: { ...s, view: "lib", error: e && e.partial ? "" : message(e), prep: e && e.partial ? { key, title, text: message(e) } : null } };
  }
}

const titleOf = async (s, key) => {
  if (key.startsWith("lf:")) {
    try { return (await kino.files.info(key.slice(3))).name.replace(/\.[A-Za-z0-9]{2,5}$/, ""); } catch { return key; }
  }
  const gb = s.gb && s.gb.items ? s.gb.items.find((b) => "gb:" + b.id === key) : null;
  const cl = s.cl && s.cl.items ? s.cl.items.find((b) => "gb:" + b.id === key) : null;
  const ia = (Array.isArray(s.results) ? s.results : []).find((r) => "ia:" + r.id === key);
  const kept = (await shelf()).find((m) => m.key === key);
  return (gb && gb.title) || (cl && cl.title) || (ia && ia.title) || (kept && kept.title !== key && kept.title) || key; // a title equal to its key is old damage
};

export async function screenEvent(ev) {
  const out = await handle(ev);
  if (out && out.state) out.state.v = ((ev.state && ev.state.v) | 0) + 1; // fresh keys for the loading veil, so it never stays on
  return out;
}

/** Classics already fetched, by "lang|topic|page": a few, so a chip tapped twice costs nothing (the state keeps only what is shown). */
const CLASSICS = new Map();

async function classicsPage(lang, topic, page) {
  const k = `${lang}|${topic}|${page}`;
  if (CLASSICS.has(k)) return CLASSICS.get(k);
  const res = await kino.fetch(classicsUrl(lang, topic, page), { timeoutMs: 15000 }); // inside the 20 s a call has
  if (!res.ok) throw new Error(`El catálogo de Gutenberg no respondió (${res.status}). Prueba otra vez en un momento.`);
  const r = classicsResults(res.json());
  CLASSICS.set(k, r);
  if (CLASSICS.size > 6) CLASSICS.delete(CLASSICS.keys().next().value);
  return r;
}

/** Puts a page of classics in the state (page 1 replaces, later pages are added, at most 32 kept); a failure is a message with "Reintentar". */
async function classicsLoad(s, lang, topic, page) {
  const prev = page > 1 && s.cl && s.cl.items ? s.cl.items : [];
  try {
    const r = await classicsPage(lang, topic, page);
    return { state: { ...s, topic, cl: { page, items: [...prev, ...r.items].slice(0, 32), more: r.more } } };
  } catch (e) {
    // a failed page keeps the list already loaded; "Reintentar" asks for that same page again
    return { state: { ...s, topic, cl: { page: page - 1 || 1, items: prev, more: false, error: message(e), retry: page } } };
  }
}

/** Runs a Gutenberg query and puts what it says in the state's list; a failure is the state's error. */
async function gbList(s, q, lang, page) {
  try {
    const r = await gutenberg(q, lang, page);
    const items = page > 1 && s.gb && s.gb.items ? [...s.gb.items, ...r.items] : r.items;
    return { state: { ...s, error: "", gb: { q, lang, items, more: r.more, page } } };
  } catch (e) {
    return { state: { ...s, error: message(e), gb: { q, lang, items: s.gb && s.gb.items ? s.gb.items : [], more: false, page: 1 } } };
  }
}

/** Events of the library's own controls: they also work when a failed reader left view "read" in the state. */
const LIB_EVENTS = ["seeAll", "pinYes", "pinNo", "classicsLoad", "topic", "classicsMore"];

async function handle({ name, arg, value, state, lang: ctxLang }) {
  let s = state && typeof state === "object" ? state : {};
  const tabSwitch = name === "nav" && NAVS.includes(String(arg || value || ""));
  if (tabSwitch || LIB_EVENTS.includes(name)) s = { ...s, view: "lib" };
  const inputs = s.inputs || {};
  const lang = classicsLang(ctxLang || kino.lang);
  const topic = typeof s.topic === "string" ? s.topic : "all";
  if (name === "open") {
    await purgeOld();
    return classicsLoad(s, lang, topic, 1);
  }
  if (name === "classicsLoad") return classicsLoad(s, lang, topic, (s.cl && s.cl.retry) | 0 || 1);
  if (name === "topic") return classicsLoad({ ...s, clShown: 0 }, lang, String(value || arg || "all"), 1);
  if (name === "classicsMore") {
    const shown = (s.clShown | 0 || 8) + 8;
    if (s.cl && s.cl.items && shown > s.cl.items.length && s.cl.more) return classicsLoad({ ...s, clShown: shown }, lang, topic, (s.cl.page | 0) + 1);
    return { state: { ...s, clShown: shown } };
  }
  if (name === "pinYes" || name === "pinNo") {
    try { await kino.storage.set("pin1", "1"); } catch { /* asked anyway: the card may show again */ }
    return name === "pinYes" ? { state: { ...s, pinRev: 1 }, go: { addShortcut: true } } : { state: { ...s, pinRev: 1 } };
  }
  if (name === "seeAll") return { state: { ...s, nav: "biblioteca", tab: "mine", error: "" } };
  if (name === "cont") {
    const c = continueBook(await libraryMap());
    return c ? openBook(s, c.key, c.title) : null;
  }
  if (name === "openMark") {
    const [key, para] = String(arg || "").split("|");
    if (!BOOK_KEY.test(key)) return null;
    const old = await kino.storage.get(posKey(key));
    await kino.storage.set(posKey(key), String(Math.max(0, Number(para) | 0))); // openBook reads the place from here
    const out = await openBook(s, key, await titleOf(s, key));
    if (out.state.view !== "read" && !out.state.prep) { // it did not open: the old place stays
      if (old == null) await kino.storage.remove(posKey(key)); else await kino.storage.set(posKey(key), old);
    }
    return out;
  }
  if (tabSwitch) {
    const to = String(arg || value || "");
    const next = { ...s, nav: to, tab: to === "explorar" && EXPLORE_TABS.includes(s.tab) ? s.tab : "", error: "", askDrop: "" };
    return to === "explorar" && !s.gb ? gbList(next, "", "es", 1) : { state: next };
  }
  if (name === "lib") return { state: { ...s, view: "lib", error: "" } };
  if (name === "tab") return { state: { ...s, tab: TABS.includes(value) ? value : "gutenberg", error: "", askDrop: "" } };
  if (name === "cancel") {
    if (s.prep) await prepClear(s.prep.key);
    return { state: { ...s, error: "", prep: null } };
  }
  if (name === "prep") return s.prep ? openBook(s, s.prep.key, s.prep.title) : null;
  if (name === "openBook") {
    const key = String(arg || "");
    return BOOK_KEY.test(key) ? openBook(s, key, await titleOf(s, key)) : null;
  }
  // a book's menu: favourite, category, delete
  if (name === "bookMenu") return BOOK_KEY.test(String(arg)) ? bookMenu(s, String(arg)) : null;
  if (name === "favToggle" && BOOK_KEY.test(String(arg))) {
    const m = (await libraryMap())[String(arg)];
    if (m) await patchBook(String(arg), { fav: !m.fav });
    return { state: { ...s } };
  }
  if (name === "catMenu" && BOOK_KEY.test(String(arg))) {
    const key = String(arg);
    const list = await categories();
    const items = list.slice(0, 6).map((c) => ({ label: c, icon: "list", onTap: { event: "catSet", arg: key + "|" + c } }));
    if (list.length < MAX_CATS) items.push({ label: "Nueva categoría…", labelEn: "New category…", icon: "add", onTap: { event: "catNew", arg: key } });
    items.push({ label: "Sin categoría", labelEn: "No category", icon: "remove", onTap: { event: "catSet", arg: key + "|" } });
    return { state: s, menu: { title: "Categoría", titleEn: "Category", items: items.slice(0, 8) } };
  }
  if (name === "catSet") {
    const [key, cat] = String(arg || "").split("|");
    if (!BOOK_KEY.test(key)) return null;
    await patchBook(key, { cat: (cat || "").slice(0, 24) });
    return { state: { ...s } };
  }
  if (name === "catNew") return BOOK_KEY.test(String(arg)) ? { state: { ...s, view: "category", target: String(arg), back: s.view === "read" ? "read" : "lib" } } : null;
  if (name === "catBack") return { state: { ...s, view: s.back === "read" ? "read" : "lib", target: "" } };
  if (name === "catSave") {
    const text = String(value ?? inputs.cn ?? "").replace(/\s+/g, " ").trim().slice(0, 24);
    if (!text || !s.target) return { state: { ...s, view: s.back === "read" ? "read" : "lib", target: "" } };
    const list = await categories();
    if (!list.includes(text) && list.length < MAX_CATS) await kino.storage.set(CATS, JSON.stringify([...list, text]));
    await patchBook(s.target, { cat: text });
    return { state: { ...s, view: s.back === "read" ? "read" : "lib", target: "" } };
  }
  if (name === "textDrop" && BOOK_KEY.test(String(arg))) { await dropText(String(arg)); return { state: { ...s } }; }
  if (name === "askDrop") return BOOK_KEY.test(String(arg)) ? { state: { ...s, view: "lib", askDrop: String(arg) } } : null;
  if (name === "dropYes") {
    const key = String(arg || "");
    if (!BOOK_KEY.test(key)) return null;
    await forget(key);
    return { state: { ...s, askDrop: "" } };
  }
  if (name === "dismiss") return { state: { ...s, askDrop: "" } };
  // files on this device (kino.files)
  if (name === "pickBook") {
    if (!hasFiles()) return { state: { ...s, error: "Tu Kino aún no puede abrir archivos del aparato (llega con la 0.9.82)." } };
    try {
      await kino.files.pick({ kinds: ["book"], multiple: true });
      return { state: { ...s, tab: "files", error: "" } };
    } catch (e) {
      return { state: { ...s, error: e && e.code === "unavailable" ? "Este aparato no tiene un selector de archivos." : message(e) } };
    }
  }
  if (name === "fileMenu" && BOOK_KEY.test(String(arg))) {
    return { state: s, menu: { title: "Archivo", titleEn: "File", items: [{ label: "Quitar de mis archivos (no se borra del aparato)", labelEn: "Remove from my files (it stays on the device)", icon: "delete", onTap: { event: "fileForget", arg: String(arg) } }] } };
  }
  if (name === "fileForget" && String(arg).startsWith("lf:")) {
    try { await kino.files.forget(String(arg).slice(3)); } catch { /* it was already gone */ }
    return { state: { ...s } };
  }
  if (name === "libFilter") return { state: { ...s, filter: String(value || "all") } };
  // Project Gutenberg's catalogue
  if (name === "gbSearch") return gbList(s, String(value ?? inputs.gq ?? "").trim(), (s.gb && s.gb.lang) || "es", 1);
  if (name === "gbLang") return gbList(s, (s.gb && s.gb.q) || "", ["es", "en", "all"].includes(value) ? value : "es", 1);
  if (name === "gbMore") return s.gb ? gbList(s, s.gb.q || "", s.gb.lang || "es", (s.gb.page | 0) + 1) : null;
  // archive.org
  if (name === "search") {
    const q = String(value ?? inputs.q ?? "").trim();
    if (q.length < 2) return { state: { ...s, error: "Escribe al menos dos letras para buscar" } };
    try {
      const res = await kino.fetch(searchUrl(q), { timeoutMs: 30000 });
      if (!res.ok) throw new Error(`archive.org no respondió (${res.status})`);
      return { state: { ...s, results: searchResults(res.json()), error: "" } };
    } catch (e) {
      return { state: { ...s, error: message(e) } };
    }
  }
  // reading
  if (!s.key || (s.view !== "read" && s.view !== "toc" && s.view !== "note")) return null;
  const { paras } = await parasNow(s.key);
  const fs = fontOf(s);
  const book = pagesFor(paras, pageLimit(await lastWindow(), fs));
  const moveTo = async (p) => {
    const at = clamp(Math.round(p), 0, paras.length - 1);
    await kino.storage.set(posKey(s.key), String(at));
    return { state: { ...s, view: "read", p: at } };
  };
  const pageSpan = () => spanOf(book.starts, pageOf(book.starts, s.p | 0));
  if (name === "nav" || name === "jump") {
    const page = pageOf(book.starts, s.p | 0);
    const a = String(arg ?? "");
    const to = name === "jump" ? Number(value) || 0 : a === "next" ? page + 1 : a === "prev" ? page - 1 : Number(a) || 0;
    return moveTo(book.starts[clamp(Math.round(to), 0, book.starts.length - 1)]);
  }
  if (name === "font") {
    const next = clamp(fs + (Number(arg) || 0), 0, SIZES.length - 1);
    await kino.storage.set("fs", String(next));
    return { state: { ...s, fs: next } };
  }
  if (name === "mark") {
    const [from, to] = pageSpan();
    const marks = await marksOf(s.key);
    const kept = marks.filter((m) => m.p < from || m.p >= to);
    if (kept.length === marks.length) kept.push({ p: from, t: book.pages[pageOf(book.starts, from)].split("\n\n")[0].replace(HEADING, "").slice(0, 70) });
    await kino.storage.set(bmKey(s.key), JSON.stringify(kept.slice(0, MAX_MARKS)));
    return { state: { ...s } };
  }
  if (name === "markDel") {
    await kino.storage.set(bmKey(s.key), JSON.stringify((await marksOf(s.key)).filter((m) => m.p !== Number(arg))));
    return { state: { ...s } };
  }
  if (name === "noteOpen") return { state: { ...s, view: "note" } };
  if (name === "closeNote") return { state: { ...s, view: "read" } };
  if (name === "noteSave") {
    const text = String(value ?? inputs.nt ?? "").trim().slice(0, NOTE_CHARS);
    const [from, to] = pageSpan();
    const kept = (await notesOf(s.key)).filter((m) => m.p < from || m.p >= to);
    if (text) kept.push({ p: from, t: text });
    await kino.storage.set(noteKey(s.key), JSON.stringify(kept.slice(0, MAX_NOTES)));
    return { state: { ...s, view: "read" } };
  }
  if (name === "noteDel") {
    await kino.storage.set(noteKey(s.key), JSON.stringify((await notesOf(s.key)).filter((m) => m.p !== Number(arg))));
    return { state: { ...s, view: s.view === "note" ? "read" : s.view } };
  }
  if (name === "toc") return { state: { ...s, view: "toc", tocTab: "chapters", found: null } };
  if (name === "closeToc") return { state: { ...s, view: "read" } };
  if (name === "tocTab") return { state: { ...s, tocTab: TOC_TABS.includes(value) ? value : "chapters" } };
  if (name === "find") return { state: { ...s, found: findInBook(paras, String(value ?? inputs.fq ?? "")) } };
  if (name === "goP") return moveTo(Number(arg) || 0);
  return null;
}

// The 1.4.0 exports, still available to anyone who imports the bundle.
export { PAGE_CHARS, PAGE_LIMITS } from "./constants.js";
export { RANGED_MIN, searchUrl, searchResults, pickFile, mobiTextEnd, epubSpine, gutendexUrl, gutendexItems } from "./sources.js";
export { b64decode, utf8, inflate, openZip, b64encode, parseCentral, buildZip } from "./codec.js";
export { epubCoverHref, coverDataUrl, parseEpub, palmdoc, parseMobi, parseBook, rawLines, finishLines, paragraphs, isHeadingLine, paginate, paginateIdx, pageOf, chaptersOf, findInBook } from "./book.js";
export { sliceHtml } from "./library.js";
