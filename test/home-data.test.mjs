import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { createKino } from "../sdk/kino-shim.mjs";
import { MAX_SHELF } from "../src/constants.js";
import { continueBook, shelfBooks, readLibrary, readMarks, allMarks, classicsUrl, classicsResults, classicsLang, TOPICS } from "../src/home-data.js";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const manifest = JSON.parse(readFileSync(join(root, "kino-plugin.json"), "utf8"));
const dump = JSON.parse(readFileSync(join(root, "test/fixtures/lib-1.4.0.json"), "utf8"));
const dir = mkdtempSync(join(tmpdir(), "home-"));
test.after(() => { delete globalThis.kino; rmSync(dir, { recursive: true, force: true }); });

async function loaded() {
  const { kino } = createKino(manifest, { fetchImpl: async () => { throw new Error("no network"); }, storageFile: join(dir, "s.json") });
  globalThis.kino = kino;
  for (const [k, v] of Object.entries(dump)) await kino.storage.set(k, v);
  return readLibrary();
}

test("a 1.4.0 library: continue is the newest, with its text dropped nothing is invented", async () => {
  const lib = await loaded();
  const c = continueBook(lib);
  assert.equal(c.key, "gb:2");
  assert.equal(c.title, "Sin texto");
  assert.equal(c.cached, false);
  assert.ok(Math.abs(c.fraction - 6 / 11) < 1e-9);
  assert.ok(!("page" in c) && !("pages" in c));
  assert.equal(c.chapter, null);
});

test("shelf: every book being read, newest first, the continue one too, capped", async () => {
  const lib = await loaded();
  assert.deepEqual(shelfBooks(lib).map((b) => b.key), [continueBook(lib).key, "ia:libro-b", "gb:1", "gb:3"]);
  const big = Object.fromEntries(Array.from({ length: 30 }, (_, i) => [`gb:${i + 1}`, { title: "t", last: i + 1 }]));
  assert.equal(shelfBooks(big).length, MAX_SHELF);
  assert.equal(shelfBooks(big)[0].key, continueBook(big).key);
  assert.equal(continueBook({}), null);
});

test("a book with its text shows place as page and fraction", async () => {
  const lib = await loaded();
  const b = shelfBooks(lib).find((x) => x.key === "gb:1");
  assert.equal(b.fraction, 10 / 40);
  assert.equal(b.cached, true);
  assert.equal(continueBook({ a: { title: "x", n: 1, cached: true, last: 1 } }).fraction, 0);
  assert.equal(continueBook({ a: { title: "x", n: 1, place: 1, cached: true, last: 1 } }).fraction, 1);
  assert.equal(continueBook({ a: { title: "x", n: 0, last: 1 } }).fraction, null);
});

test("allMarks: marks and notes of every book, capped", async () => {
  const lib = await loaded();
  const { marks, notes } = await readMarks(lib);
  const all = allMarks(lib, marks, notes, 10);
  assert.deepEqual(all.map((x) => [x.key, x.kind, x.text]), [["gb:2", "note", "Nota sin texto"], ["gb:1", "mark", "Marcador"], ["gb:1", "note", "Una nota"]]);
  assert.equal(allMarks(lib, marks, notes, 2).length, 2);
});

test("classics URLs", () => {
  assert.equal(classicsUrl("es", "poesia", 1), "https://gutendex.com/books/?languages=es&topic=poetry");
  assert.equal(classicsUrl("en", "cuentos", 2), "https://gutendex.com/books/?languages=en&topic=short%20stories&page=2");
  assert.equal(classicsUrl("es", "all", 1), "https://gutendex.com/books/?languages=es");
  assert.equal(TOPICS.length, 6);
});

test("classicsResults keeps EPUB/Kindle only and reads the cover", () => {
  const r = classicsResults({ next: "x", results: [
    { id: 1, title: "A", authors: [{ name: "Cervantes, Miguel" }], languages: ["es"], formats: { "application/epub+zip": "u", "image/jpeg": "c.jpg" } },
    { id: 2, title: "B", authors: [], formats: { "text/plain": "u" } },
    { id: 3, title: "C", authors: [], formats: { "application/x-mobipocket-ebook": "u" } },
  ] });
  assert.deepEqual(r.items, [{ id: "1", title: "A", author: "Miguel Cervantes", cover: "c.jpg" }, { id: "3", title: "C", author: "", cover: "" }]);
  assert.equal(r.more, true);
});

test("classicsLang", () => {
  assert.equal(classicsLang("en-US"), "en");
  assert.equal(classicsLang(""), "es");
  assert.equal(classicsLang(undefined), "es");
});
