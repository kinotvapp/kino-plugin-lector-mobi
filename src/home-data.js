import { MAX_SHELF, coverKey } from "./constants.js";
import { libraryMap, placeOf, marksOf, notesOf } from "./library.js";
import { gutendexItems, GUTENDEX } from "./sources.js";

// ---------------------------------------------------------------- the reader's own books (lib4 as 1.4.0 keeps it)

/** `{ key, title, author, cover, chapter, fraction, cached }`. fraction = place / last paragraph, also for a book whose text was dropped (n is kept); null when n is unknown. */
function card(key, v) {
  const n = Number(v.n) || 0;
  const place = Number(v.place) || 0;
  const fraction = n < 1 ? null : n === 1 ? (place >= 1 ? 1 : 0) : Math.min(1, Math.max(0, place / (n - 1)));
  // chapter: null, a chapter's name needs the text (the library keeps only the paragraph place)
  return { key, title: v.title, author: v.author || "", cover: v.cover || "", chapter: null, fraction, cached: !!v.cached };
}

const newest = (lib) => Object.entries(lib || {}).sort((a, b) => (b[1].last || 0) - (a[1].last || 0));

/** The book read most recently (`last`), or null for an empty library. */
export function continueBook(lib) {
  const [top] = newest(lib);
  return top ? card(top[0], top[1]) : null;
}

/** The books being read, newest first (the continue one too, as the design's shelf), at most [max]. */
export function shelfBooks(lib, max = MAX_SHELF) {
  return newest(lib).slice(0, max).map(([k, v]) => card(k, v));
}

/** The library for the home: place and cover are read only for the newest 1 + MAX_SHELF books (the rest are never shown). */
export async function readLibrary() {
  const lib = await libraryMap();
  for (const [key] of newest(lib).slice(0, 1 + MAX_SHELF)) {
    const cover = await kino.storage.get(coverKey(key));
    lib[key] = { ...lib[key], place: await placeOf(key), cover: typeof cover === "string" ? cover : "" };
  }
  return lib;
}

/** Marks and notes `{ [key]: [...] }`, read only for the [maxBooks] newest books (capped: older books' marks are not listed). */
export async function readMarks(lib, maxBooks = 30) {
  const marks = {};
  const notes = {};
  for (const [key] of newest(lib).slice(0, maxBooks)) { marks[key] = await marksOf(key); notes[key] = await notesOf(key); }
  return { marks, notes };
}

/** Marks and notes of all books (`para` is a paragraph index, not a page), the most recently read book first (they carry no date), capped at [max]. */
export function allMarks(lib, marksByBook, notesByBook, max) {
  const out = [];
  for (const [key, v] of newest(lib)) {
    for (const [kind, list] of [["mark", (marksByBook || {})[key]], ["note", (notesByBook || {})[key]]]) {
      for (const x of list || []) out.push({ key, title: v.title, para: x.p, kind, text: x.t || "" });
    }
  }
  return out.slice(0, max);
}

// ---------------------------------------------------------------- classics (Gutendex, one topic at a time)

export const TOPICS = [
  { key: "all", es: "Todos", en: "All" },
  { key: "novela", topic: "fiction", es: "Novela", en: "Novels" },
  { key: "poesia", topic: "poetry", es: "Poesía", en: "Poetry" },
  { key: "teatro", topic: "drama", es: "Teatro", en: "Plays" },
  { key: "cuentos", topic: "short stories", es: "Cuentos", en: "Short stories" },
  { key: "infantil", topic: "children", es: "Infantil", en: "Children" },
];

export function classicsUrl(lang, topicKey, page) {
  const t = TOPICS.find((x) => x.key === topicKey);
  let u = `${GUTENDEX}?languages=${encodeURIComponent(lang)}`;
  if (t && t.topic) u += `&topic=${encodeURIComponent(t.topic)}`;
  if ((page | 0) > 1) u += `&page=${page | 0}`;
  return u;
}

/** `{ items: { id, title, author, cover }[], more }`: reuses the Gutendex reading (only EPUB or Kindle) and adds the cover. */
export function classicsResults(json) {
  const { items, more } = gutendexItems(json);
  const byId = new Map((json.results || []).map((r) => [String(r.id), r]));
  return {
    items: items.map(({ id, title, author }) => ({ id, title, author, cover: String((byId.get(id).formats || {})["image/jpeg"] || "") })),
    more,
  };
}

/** Kino's language as 2 letters ("en-US" -> "en"); "es" when it is not known. */
export function classicsLang(kinoLang) {
  const m = /^[a-z]{2}/i.exec(String(kinoLang || ""));
  return m ? m[0].toLowerCase() : "es";
}
