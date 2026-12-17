export const GUTENBERG = "https://www.gutenberg.org";
export const ARCHIVE = "https://archive.org";

/** The shelf: Project Gutenberg public-domain books, by their ebook number. */
/** About how many characters one page holds: what fits a TV screen without scrolling, and a phone reads comfortably. */
export const PAGE_CHARS = 650;
/** How many characters a page holds at each text size (the bigger the letter, the fewer fit). */
export const PAGE_LIMITS = [650, 520, 400];
/** Times PAGE_LIMITS grows by window, so the text fills the screen (a TV needs less: it is read from afar). Without size info the factor is 1. */
export const PAGE_FACTOR = { tv: 1.5, phoneLandscape: 1.2, phonePortrait: 2.2, tabletPortrait: 3, tabletLandscape: 2.4 };
/** Chapters listed, results of a search in the book and bookmarks kept: never more than these. */
export const MAX_CHAPTERS = 400;
export const MAX_FOUND = 40;
export const MAX_MARKS = 100;
export const MAX_NOTES = 200;
export const NOTE_CHARS = 600;
export const MAX_CATS = 6;
/** The characters of downloaded text kept in the storage (16 MB, shared); the books read longest ago lose their text first, never their notes. */
export const TEXT_BUDGET = 8_000_000;
export const PAGE_SEP = "\u0002";
export const HEADING = "\u0001";
/** Whatever the book, never more than this many characters of text are kept (a runaway file cannot fill the storage). */
export const MAX_TEXT = 3_000_000;
/** The biggest piece of a file kept whole: it is downloaded in pieces (kino.fetch answers at most 5 MB at once) and kept as base64 in the 16 MB storage meanwhile. A MOBI is cut before its pictures; a big EPUB is read by parts. */
export const MAX_FILE = 9_000_000;
/** One piece of a download. */
export const CHUNK = 1_500_000;
/** How long one tap may spend downloading before it keeps what it has and asks the person to tap again. */
export const DOWNLOAD_BUDGET_MS = 20_000;
/** How many archive.org books stay on the shelf (the oldest is forgotten, with its text). */
export const MAX_SHELF = 8;

/** `{ [bookKey]: { title, n, sz, fav, cat, last, cached } }`: every book the person has opened, kept for good (small). */
export const LIB = "lib4";
export const CATS = "cats4";
export const parasKey = (key) => "paras4:" + key;
export const posKey = (key) => "pos4:" + key;
export const bmKey = (key) => "bm4:" + key;
export const noteKey = (key) => "nt4:" + key;
export const coverKey = (key) => "cover:" + key;
export const BOOK_KEY = /^(gb:\d{1,8}|ia:[A-Za-z0-9][A-Za-z0-9._-]{0,100}|lf:[A-Za-z0-9]{1,64})$/;
export const DEFAULT_CATS = ["Novela", "Ensayo", "Poesía", "Infantil"];

export const clamp = (n, lo, hi) => Math.max(lo, Math.min(hi, n));
export const message = (e) => (e && e.message ? String(e.message) : e && e.code ? `Error: ${e.code}` : "No se pudo abrir el libro");

export const SLICE_CHARS = 150_000;
/** One step of getting a book ready takes about this long at most (an event call may last 20 s, and a phone is slow). */
export const STEP_MS = 7_000;
export const prepKey = (key) => "prep4:" + key;
export const htmlKey = (key, i) => `html4:${key}:${i}`;
export const rawKey = (key, i) => `raw4:${key}:${i}`;
