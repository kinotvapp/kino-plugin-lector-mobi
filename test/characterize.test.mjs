// Pins what the plugin does today (1.4.0): the parsers on fixed inputs and the screen trees. The split into src/ must not change a byte.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, writeFileSync, existsSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { createKino } from "../sdk/kino-shim.mjs";
import { checkScreenTree } from "../sdk/screen.mjs";
import * as P from "../plugin.js";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const manifest = JSON.parse(readFileSync(join(root, "kino-plugin.json"), "utf8"));
const enc = new TextEncoder();

let dir;
let n = 0;
test.before(() => { dir = mkdtempSync(join(tmpdir(), "lector-")); });
test.after(() => { delete globalThis.kino; rmSync(dir, { recursive: true, force: true }); });

/** A kino with an empty storage and no network. */
function fresh() {
  const fetchImpl = async () => { throw new Error("no network in tests"); };
  const { kino } = createKino(manifest, { fetchImpl, storageFile: join(dir, `s${n++}.json`) });
  globalThis.kino = kino;
  return kino;
}

/** A ZIP with stored (uncompressed) entries, in the `{ raw, rec }` shape buildZip takes. */
function entry(name, text) {
  const nm = enc.encode(name), data = enc.encode(text);
  const rec = new Uint8Array(30 + nm.length + data.length);
  rec.set([0x50, 0x4b, 3, 4], 0);
  rec[26] = nm.length; rec.set(nm, 30); rec.set(data, 30 + nm.length);
  const raw = new Uint8Array(46 + nm.length);
  raw.set([0x50, 0x4b, 1, 2], 0);
  const w32 = (o, v) => { raw[o] = v & 255; raw[o + 1] = (v >> 8) & 255; raw[o + 2] = (v >> 16) & 255; raw[o + 3] = (v >>> 24) & 255; };
  w32(20, data.length); w32(24, data.length); raw[28] = nm.length; raw.set(nm, 46);
  return { raw, rec };
}
function epub() {
  return P.buildZip([
    entry("META-INF/container.xml", '<container><rootfiles><rootfile full-path="OEBPS/content.opf"/></rootfiles></container>'),
    entry("OEBPS/content.opf", '<package><metadata><dc:title>El libro de prueba</dc:title></metadata><manifest><item id="c1" href="c1.xhtml" media-type="application/xhtml+xml"/><item id="c2" href="c2.xhtml" media-type="application/xhtml+xml"/></manifest><spine><itemref idref="c1"/><itemref idref="c2"/></spine></package>'),
    entry("OEBPS/c1.xhtml", "<html><body><h1>Capítulo 1</h1><p>Primer párrafo del libro.</p><p>Segundo párrafo &amp; más.</p></body></html>"),
    entry("OEBPS/c2.xhtml", "<html><body><h1>Capítulo 2</h1><p>Otro párrafo.</p></body></html>"),
  ]);
}

const snap = (name, value) => {
  const file = join(root, "test", "snapshots", name + ".json");
  const text = JSON.stringify(value, null, 2) + "\n";
  if (process.env.UPDATE_SNAPSHOTS || !existsSync(file)) writeFileSync(file, text);
  assert.equal(text, readFileSync(file, "utf8"), `snapshot ${name} changed`);
};

test("an EPUB round-trips through parseBook, paragraphs, paginate and chaptersOf", () => {
  const book = P.parseBook(epub());
  assert.equal(book.title, "El libro de prueba");
  const paras = P.paragraphs(book.html);
  assert.deepEqual(paras, ["\u0001Capítulo 1", "Primer párrafo del libro.", "Segundo párrafo & más.", "\u0001Capítulo 2", "Otro párrafo."]);
  assert.deepEqual(P.paginate(paras), ["\u0001Capítulo 1\n\nPrimer párrafo del libro.\n\nSegundo párrafo & más.\n\n\u0001Capítulo 2\n\nOtro párrafo."]);
  assert.deepEqual(P.paginateIdx(paras, 40), P.paginateIdx(paras, 40));
  snap("paginate-40", P.paginateIdx(paras, 40));
  assert.deepEqual(P.chaptersOf(paras), [{ t: "Capítulo 1", p: 0 }, { t: "Capítulo 2", p: 3 }]);
  assert.deepEqual(P.findInBook(paras, "PARRAFO").map((f) => f.p), [1, 2, 4]);
  assert.equal(P.pageOf([0, 3], 4), 1);
});

test("codec helpers", () => {
  assert.equal(P.b64encode(enc.encode("Hola, ñandú")), Buffer.from("Hola, ñandú").toString("base64"));
  assert.equal(P.utf8(P.b64decode(Buffer.from("Hola, ñandú").toString("base64"))), "Hola, ñandú");
  assert.deepEqual(P.sliceHtml("<p>a</p><p>b</p><p>c</p>", 8), P.sliceHtml("<p>a</p><p>b</p><p>c</p>", 8));
  snap("slice-html", P.sliceHtml("<p>aaaa</p><p>bbbb</p><p>cccc</p>", 12));
});

test("URLs and result parsing", () => {
  assert.equal(P.gutendexUrl("cervantes", "es", 2), "https://gutendex.com/books/?search=cervantes&languages=es&page=2");
  assert.equal(P.searchUrl("quijote"), "https://archive.org/advancedsearch.php?q=(quijote)%20AND%20mediatype%3Atexts%20AND%20(format%3AEPUB%20OR%20format%3AKindle)%20AND%20-access-restricted-item%3Atrue&fl%5B%5D=identifier&fl%5B%5D=title&fl%5B%5D=creator&rows=12&sort%5B%5D=downloads+desc&output=json");
  assert.deepEqual(P.searchResults({ response: { docs: [{ identifier: "don-quijote", title: ["Don Quijote"], creator: "Cervantes" }, { title: "sin id" }] } }), [{ id: "don-quijote", title: "Don Quijote", author: "Cervantes" }]);
  const gj = { next: "https://gutendex.com/books/?page=2", results: [
    { id: 2000, title: "Don Quijote", authors: [{ name: "Cervantes Saavedra, Miguel de" }], languages: ["es"], formats: { "application/epub+zip": "x" } },
    { id: 5, title: "Sin formato", formats: {} },
  ] };
  assert.deepEqual(P.gutendexItems(gj), { items: [{ id: "2000", title: "Don Quijote", author: "Miguel de Cervantes Saavedra", lang: "es" }], more: true });
  assert.equal(P.pickFile({ files: [{ name: "a.pdf", format: "PDF" }, { name: "b.epub", format: "EPUB", size: "1000" }] })?.name, "b.epub");
});

const BOOK_A = ["\u0001Capítulo 1", ...Array.from({ length: 40 }, (_, i) => `Párrafo número ${i + 1} del primer libro, con texto suficiente para llenar una página entera de lectura.`)];
const BOOK_B = ["\u0001Uno", "Solo un párrafo."];

async function seed(kino) {
  const put = async (key, paras) => { await kino.storage.set(`paras4:${key}`, "1"); await kino.storage.set(`paras4:${key}:0`, paras.join("\n")); };
  await put("gb:1", BOOK_A);
  await put("ia:libro-b", BOOK_B);
  await kino.storage.set("lib4", JSON.stringify({
    "gb:1": { title: "Primer libro", n: BOOK_A.length, sz: 1, fav: true, cat: "Novela", last: 2000, cached: true },
    "ia:libro-b": { title: "Libro B", n: BOOK_B.length, sz: 1, fav: false, cat: "", last: 1000, cached: true },
  }));
  await kino.storage.set("pos4:gb:1", "10");
  await kino.storage.set("bm4:gb:1", JSON.stringify([{ p: 5, t: "Marcador" }]));
  await kino.storage.set("nt4:gb:1", JSON.stringify([{ p: 8, t: "Una nota" }]));
}

const tree = async (state) => {
  const t = await P.screen({ state });
  assert.ok(checkScreenTree(t).tree); // the kit reads it (its key warnings, for "t:gb:1" keys, are Task 2's)
  return t;
};

test("screen: empty library", async () => {
  fresh();
  snap("screen-empty-gutenberg", await tree({}));
  snap("screen-empty-mine", await tree({ tab: "mine" }));
});

test("screen: a library with two books", async () => {
  const kino = fresh();
  await seed(kino);
  snap("screen-library-two", await tree({ tab: "mine" }));
  snap("screen-library-filter-fav", await tree({ tab: "mine", filter: "fav" }));
});

test("screen: every node key in the library fits the kit's charset", async () => {
  const kino = fresh();
  await seed(kino);
  const keys = [];
  const walk = (x) => { if (x && typeof x === "object") { if (typeof x.key === "string") keys.push(x.key); Object.values(x).forEach(walk); } };
  walk(await tree({ tab: "mine" }));
  assert.ok(keys.some((k) => k.startsWith("t-gb")));
  for (const k of keys) assert.match(k, /^[A-Za-z0-9._~-]{1,128}$/);
});

test("screen: the reader on page 3, contents and note", async () => {
  const kino = fresh();
  await seed(kino);
  const base = { view: "read", key: "gb:1", title: "Primer libro", fs: 0 };
  const s = { ...base, p: 0 };
  const pages = P.paginateIdx(BOOK_A, P.PAGE_LIMITS[0]);
  const reader = { ...base, p: pages.starts[2] };
  snap("screen-reader-page3", await tree(reader));
  snap("screen-contents-chapters", await tree({ ...reader, view: "toc" }));
  snap("screen-contents-marks", await tree({ ...reader, view: "toc", tocTab: "marks" }));
  snap("screen-contents-notes", await tree({ ...reader, view: "toc", tocTab: "notes" }));
  snap("screen-note", await tree({ ...reader, view: "note" }));
  snap("screen-category", await tree({ view: "category", target: "gb:1", back: "lib" }));
  assert.ok(s);
});

test("screenEvent: paging, marks and menus keep their behavior", async () => {
  const kino = fresh();
  await seed(kino);
  const base = { view: "read", key: "gb:1", title: "Primer libro", fs: 0, p: 0 };
  const next = await P.screenEvent({ name: "nav", arg: "next", state: base });
  const pages = P.paginateIdx(BOOK_A, P.PAGE_LIMITS[0]);
  assert.equal(next.state.p, pages.starts[1]);
  assert.equal(next.state.v, 1);
  assert.equal(await kino.storage.get("pos4:gb:1"), String(pages.starts[1]));
  await P.screenEvent({ name: "mark", state: base });
  assert.deepEqual(JSON.parse(await kino.storage.get("bm4:gb:1")), []); // the page held the mark at 5: it goes
  await P.screenEvent({ name: "mark", state: base });
  assert.deepEqual(JSON.parse(await kino.storage.get("bm4:gb:1")), [{ p: 0, t: "Capítulo 1" }]);
  const menu = await P.screenEvent({ name: "bookMenu", arg: "gb:1", state: { tab: "mine" } });
  snap("event-book-menu", menu);
  const find = await P.screenEvent({ name: "find", value: "número 7 ", state: { ...base, view: "toc" } });
  snap("event-find", find);
  assert.equal(await P.screenEvent({ name: "openBook", arg: "not a key", state: {} }), null);
});

test("screenEvent: opening a kept book stamps it as the last read", async () => {
  const kino = fresh();
  await seed(kino);
  const real = Date.now;
  Date.now = () => 5000;
  try {
    const out = await P.screenEvent({ name: "openBook", arg: "ia:libro-b", state: { tab: "mine" } });
    assert.equal(out.state.view, "read");
    assert.equal(out.state.p, 0);
    assert.equal(JSON.parse(await kino.storage.get("lib4"))["ia:libro-b"].last, 5000);
  } finally { Date.now = real; }
});
