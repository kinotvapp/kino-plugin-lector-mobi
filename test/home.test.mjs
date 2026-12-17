import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, mkdtempSync, rmSync } from "node:fs";
import { inflateSync } from "node:zlib";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { createKino } from "../sdk/kino-shim.mjs";
import { checkScreenTree } from "../sdk/screen.mjs";
import { classicsUrl } from "../src/home-data.js";
import { MAX_SHELF } from "../src/constants.js";
import * as P from "../plugin.js";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const manifest = JSON.parse(readFileSync(join(root, "kino-plugin.json"), "utf8"));
const dump = JSON.parse(readFileSync(join(root, "test/fixtures/lib-1.4.0.json"), "utf8"));
const dir = mkdtempSync(join(tmpdir(), "homeui-"));
test.after(() => { delete globalThis.kino; rmSync(dir, { recursive: true, force: true }); });

let n = 0;
const fetched = [];
let failing = false;
const GUT = { next: "x", results: [1, 2, 3].map((i) => ({ id: i, title: `Libro ${i}`, authors: [{ name: "Autor, Un" }], languages: ["es"], formats: { "application/epub+zip": "u", "image/jpeg": `https://www.gutenberg.org/c${i}.jpg` } })) };
async function fresh(seed = {}) {
  fetched.length = 0; failing = false;
  const fetchImpl = async (url) => {
    fetched.push(String(url));
    if (failing || !String(url).startsWith("https://gutendex.com/")) throw new Error("sin red");
    return new Response(JSON.stringify(GUT), { status: 200, headers: { "content-type": "application/json" } });
  };
  const { kino } = createKino(manifest, { fetchImpl, storageFile: join(dir, `s${n++}.json`) });
  globalThis.kino = kino;
  for (const [k, v] of Object.entries(seed)) await kino.storage.set(k, v);
  return kino;
}
const walk = (x, f) => { if (x && typeof x === "object") { f(x); Object.values(x).forEach((y) => walk(y, f)); } };
const count = (t) => { let c = 0; walk(t, (x) => { if (typeof x.type === "string") c++; }); return c; };
const find = (t, pred) => { const out = []; walk(t, (x) => { if (pred(x)) out.push(x); }); return out; };
const texts = (t) => find(t, (x) => x.type === "Text").map((x) => x.text);
const draw = async (state, ctx = {}) => { const t = await P.screen({ state, ...ctx }); assert.ok(checkScreenTree(t).tree); return t; };
const body = (t) => find(t, (x) => x.key === "libScroll")[0].children.find((c) => String(c.key).startsWith("content")).children;

test("empty library: pin card, welcome, classics skeleton; screen() never fetches, classicsLoad fills", async () => {
  await fresh();
  const t = await draw({});
  assert.deepEqual(fetched, []);
  const home = body(t);
  assert.deepEqual(home.slice(0, 2).map((c) => c.key), ["pin", "welcome"]);
  assert.ok(!texts(t).includes("SEGUIR LEYENDO"));
  assert.ok(texts(t).includes("Clásicos en español"));
  assert.ok(find(t, (x) => x.type === "Skeleton").length > 0);
  assert.ok(find(t, (x) => x.type === "Chips" && x.key === "topics").length === 1);
  const out = await P.screenEvent({ name: "classicsLoad", state: {}, lang: "es" });
  assert.deepEqual(fetched, [classicsUrl("es", "all", 1)]);
  assert.equal(out.state.cl.items.length, 3);
  const t2 = await draw(out.state);
  assert.ok(texts(t2).includes("Libro 1") || find(t2, (x) => x.title === "Libro 1").length === 1);
});

test("fixture library: seguir leyendo, estante, cont, seeAll", async () => {
  await fresh(dump);
  const t = await draw({});
  const tx = texts(t);
  assert.ok(tx.includes("SEGUIR LEYENDO"));
  assert.ok(tx.includes("Sin texto"));
  assert.ok(tx.includes("55 % leído"));
  assert.ok(!tx.some((x) => /página|Capítulo/.test(x)));
  const shelfRow = find(t, (x) => x.key === "shelfRow")[0];
  assert.ok(shelfRow.children.length <= MAX_SHELF);
  assert.equal(shelfRow.children.length, 4);
  assert.equal(shelfRow.children[0].key, "sh-gb~2"); // the book in the hero is on the shelf too, as in the design
  assert.ok(shelfRow.children.every((c) => c.children.some((k) => k.type === "LinearProgressIndicator")));
  const c = await P.screenEvent({ name: "cont", state: {} });
  const o = await P.screenEvent({ name: "openBook", arg: "gb:2", state: {} });
  assert.deepEqual(c, o);
  const all = await P.screenEvent({ name: "seeAll", state: {} });
  const t2 = await draw(all.state);
  assert.ok(find(t2, (x) => x.type === "Chips" && x.key === "lf").length === 1);
  assert.ok(find(t2, (x) => x.type === "ListTile").length === 4);
});

test("topic fetches that topic; a failure shows Reintentar and the home stays; en language", async () => {
  await fresh();
  const out = await P.screenEvent({ name: "topic", value: "poesia", state: {}, lang: "es" });
  assert.deepEqual(fetched, [classicsUrl("es", "poesia", 1)]);
  assert.equal(out.state.topic, "poesia");
  failing = true;
  const bad = await P.screenEvent({ name: "topic", value: "teatro", state: out.state, lang: "es" });
  assert.ok(bad.state.cl.error);
  const t = await draw(bad.state);
  assert.equal(find(t, (x) => x.key === "cl-retry")[0].onTap, "classicsLoad");
  assert.ok(find(t, (x) => x.key === "welcome").length === 1);
  failing = false;
  fetched.length = 0;
  const en = await P.screenEvent({ name: "classicsLoad", state: {}, lang: "en-US" });
  assert.deepEqual(fetched, [classicsUrl("en", "all", 1)]);
  const te = await draw(en.state, { lang: "en" });
  assert.ok(find(te, (x) => x.type === "Text" && x.textEn === "Classics in English").length === 1);
  const other = await draw({}, { lang: "fr" });
  assert.ok(texts(other).includes("Clásicos"));
});

test("classics cache is bounded (6) and state keeps at most 32", async () => {
  await fresh();
  const ev = (name, value, state = {}) => P.screenEvent({ name, value, state, lang: "pt" });
  for (const tp of ["all", "novela", "poesia", "teatro", "cuentos", "infantil", "all"]) await ev("topic", tp);
  assert.equal(fetched.length, 6); // the seventh was cached
  const more = await ev("classicsMore", undefined, { cl: { page: 1, items: [], more: true } }); // a 7th key pushes "all" out
  assert.equal(fetched.length, 7);
  await ev("topic", "all");
  assert.equal(fetched.length, 8);
  const many = Array.from({ length: 31 }, (_, i) => ({ id: String(i), title: "t", author: "", cover: "" }));
  const capped = await ev("classicsMore", undefined, { cl: { page: 1, items: many, more: true }, clShown: 31 });
  assert.equal(capped.state.cl.items.length, 32);
  assert.ok(more.state.cl.items.length <= 32);
});

test("navigation bar, nav reads arg or value, Marcadores opens the book at that paragraph", async () => {
  await fresh(dump);
  const t = await draw({});
  assert.deepEqual(find(t, (x) => x.key === "navRow")[0].children.map((i) => i.onTap.arg), ["biblioteca", "explorar", "marcadores"]);
  const a = await P.screenEvent({ name: "nav", value: "marcadores", state: {} });
  assert.equal(a.state.nav, "marcadores");
  const b = await P.screenEvent({ name: "nav", arg: "explorar", state: {} });
  assert.equal(b.state.nav, "explorar");
  assert.deepEqual(fetched, [P.gutendexUrl("", "es", 1)]);
  const tm = await draw(a.state);
  const tiles = find(tm, (x) => x.type === "ListTile");
  assert.deepEqual(tiles.map((x) => x.onTap.arg), ["gb:2|3", "gb:1|5", "gb:1|8"]);
  await kino.storage.set("paras4:gb:1", "1");
  await kino.storage.set("paras4:gb:1:0", Array.from({ length: 41 }, (_, i) => "p" + i).join("\n"));
  const opened = await P.screenEvent({ name: "openMark", arg: "gb:1|5", state: a.state });
  assert.equal(opened.state.view, "read");
  assert.equal(opened.state.p, 5);
  assert.equal(opened.state.key, "gb:1");
});

test("phone bottom bar: our own, the design's pictures, the selected one gold; a tap switches the section; immersive clears the gesture bar", async () => {
  await fresh(dump);
  const ICON = await import("../src/icons.js");
  for (const [nav, on] of [["biblioteca", ICON.navShelfOn], ["explorar", ICON.navCompassOn], ["marcadores", ICON.navBookmarkOn]]) {
    const t = await draw({ nav });
    assert.ok(!t.bottomNavigationBar && !find(t, (x) => x.type === "NavigationBar").length);
    assert.deepEqual(t.body.children.map((c) => c.key), ["libScroll", "navBar"]);
    assert.equal(t.body.children[0].flex, 1);
    const items = find(t, (x) => x.key === "navRow")[0].children;
    assert.equal(items.length, 3);
    const sel = items.find((i) => i.onTap.arg === nav);
    assert.equal(sel.children[0].url, on);
    assert.equal(sel.children[1].bold, true);
    assert.ok(items.filter((i) => i !== sel).every((i) => i.children[0].url.length && i.children[0].url !== on && !i.children[1].bold));
    assert.ok(items.every((i) => i.children[1].text && i.children[0].alt === i.children[1].text));
  }
  for (const arg of ["explorar", "marcadores", "biblioteca"]) {
    const out = await P.screenEvent({ name: "nav", arg, state: {} });
    assert.equal(out.state.nav, arg);
    const sel = find(await draw(out.state), (x) => x.key === "navRow")[0].children.find((i) => i.children[1].bold);
    assert.equal(sel.onTap.arg, arg);
  }
  const im = await draw({}, { caps: ["immersive"], insets: { top: 24, bottom: 20 } });
  assert.equal(find(im, (x) => x.key === "navBar")[0].children.at(-1).height, 24);
  assert.ok(!find(await draw({}, { caps: ["immersive"], insets: { top: 24 } }), (x) => x.key === "navInset").length);
  assert.ok(!find(await draw({}), (x) => x.key === "navInset").length);
});

test("pin card: pinYes asks the shortcut once, pinNo only remembers, never on TV", async () => {
  const k = await fresh();
  const yes = await P.screenEvent({ name: "pinYes", state: {} });
  assert.deepEqual(yes.go, { addShortcut: true });
  assert.ok(yes.state);
  assert.equal(await k.storage.get("pin1"), "1");
  assert.ok(!find(await draw({}), (x) => x.key === "pin").length);
  await k.storage.remove("pin1");
  const no = await P.screenEvent({ name: "pinNo", state: {} });
  assert.ok(!no.go && no.state);
  await k.storage.remove("pin1");
  assert.ok(find(await draw({}), (x) => x.key === "pin").length === 1);
  assert.ok(!find(await draw({}, { device: "tv" }), (x) => x.key === "pin").length);
});

test("TV: tabs on top, no bottom bar, buttons are real buttons", async () => {
  await fresh(dump);
  const t = await draw({}, { device: "tv" });
  assert.ok(!t.bottomNavigationBar);
  assert.ok(!find(t, (x) => x.key === "navBar").length);
  assert.equal(t.appBar.title.type, "TabBar");
  assert.equal(t.appBar.title.onChanged, "nav");
});

test("size: what the handlers RETURN with 150 books, 100 marks, 200 notes stays under 64 KB and 600 nodes", async () => {
  const lib = {};
  for (let i = 1; i <= 150; i++) lib["gb:" + i] = { title: "Libro " + i, n: 50, sz: 1, last: i, cached: false };
  await fresh({
    lib4: JSON.stringify(lib),
    "bm4:gb:150": JSON.stringify(Array.from({ length: 100 }, (_, i) => ({ p: i, t: "m" + i }))),
    "nt4:gb:150": JSON.stringify(Array.from({ length: 200 }, (_, i) => ({ p: i, t: "n" + i }))),
  });
  const big = { results: [], cl: { page: 1, more: true, items: Array.from({ length: 31 }, (_, i) => ({ id: String(i), title: "T".repeat(120), author: "A".repeat(60), cover: "https://www.gutenberg.org/cache/epub/1/pg1.cover.medium.jpg" })) } };
  const answers = [
    await P.screenEvent({ name: "open", state: {}, lang: "es" }),
    await P.screenEvent({ name: "classicsMore", state: { ...big, clShown: 31 }, lang: "es" }),
    await P.screenEvent({ name: "nav", arg: "marcadores", state: big }),
    await P.screenEvent({ name: "nav", arg: "explorar", state: big }),
    await P.screenEvent({ name: "seeAll", state: big }),
  ];
  for (const a of answers) {
    assert.ok(JSON.stringify(a.state).length < 64000, a.state.nav);
    assert.ok(count(await draw(a.state)) < 600, a.state.nav);
  }
});

test("tab switches work even when the state still says view read (a failed reader fell back to the library)", async () => {
  await fresh(dump);
  const stuck = { view: "read", key: "gb:1", p: 3, error: "x" };
  for (const [arg, value, nav] of [["marcadores", undefined, "marcadores"], [undefined, "explorar", "explorar"], ["biblioteca", undefined, "biblioteca"]]) {
    const out = await P.screenEvent({ name: "nav", arg, value, state: stuck });
    assert.equal(out.state.nav, nav);
    assert.equal(out.state.view, "lib");
  }
  assert.equal((await P.screenEvent({ name: "seeAll", state: stuck })).state.view, "lib");
  const turn = await P.screenEvent({ name: "nav", arg: "next", state: { view: "read", key: "gb:1", p: 0, fs: 0 } });
  assert.equal(turn.state.view, "read");
});

test("pin events never throw when the storage fails", async () => {
  const k = await fresh();
  globalThis.kino = { ...k, storage: { ...k.storage, set: async () => { throw new Error("full"); }, get: async () => { throw new Error("broken"); } } };
  const yes = await P.screenEvent({ name: "pinYes", state: {} });
  assert.deepEqual(yes.go, { addShortcut: true });
  assert.ok((await P.screenEvent({ name: "pinNo", state: {} })).state);
  assert.ok(!find(await draw({}), (x) => x.key === "pin").length);
});

test("a failed second page keeps the list and Reintentar asks for that page", async () => {
  await fresh();
  const first = await P.screenEvent({ name: "classicsLoad", state: {}, lang: "es" });
  const st = { ...first.state, topic: "cuentos", cl: { ...first.state.cl, more: true } };
  failing = true;
  const bad = await P.screenEvent({ name: "classicsMore", state: { ...st, clShown: 3 }, lang: "es" });
  assert.equal(bad.state.cl.items.length, 3);
  assert.ok(bad.state.cl.error);
  const t = await draw(bad.state);
  assert.equal(find(t, (x) => x.type === "ListTile" && x.key.startsWith("cl-")).length, 3);
  assert.ok(find(t, (x) => x.key === "cl-retry").length === 1);
  failing = false;
  fetched.length = 0;
  const ok = await P.screenEvent({ name: "classicsLoad", state: bad.state, lang: "es" });
  assert.deepEqual(fetched, [classicsUrl("es", "cuentos", 2)]);
  assert.equal(ok.state.cl.items.length, 6);
});

test("one book: it is in the hero AND on the shelf, under «Tu estante» with «Ver todo»; no book, no shelf", async () => {
  await fresh({ lib4: JSON.stringify({ "gb:1": { title: "Solo", n: 5, last: 1, cached: false } }) });
  const t = await draw({});
  assert.ok(texts(t).includes("SEGUIR LEYENDO"));
  const sth = find(t, (x) => x.key === "sth")[0];
  assert.ok(sth && texts(sth).includes("Tu estante"));
  const all = find(sth, (x) => x.type === "TextButton")[0];
  assert.equal(all.labelText, "Ver todo");
  assert.equal(all.onPressed, "seeAll");
  assert.deepEqual(find(t, (x) => x.key === "shelfRow")[0].children.map((c) => c.key), ["sh-gb~1"]);
  await fresh();
  assert.ok(!find(await draw({}), (x) => x.key === "sth" || x.key === "shelf").length);
});

test("classics: «Ver más» in the header (the bottom one's event), chips on one line in a sideways scroll", async () => {
  await fresh();
  const out = await P.screenEvent({ name: "classicsLoad", state: {}, lang: "es" });
  const t = await draw(out.state);
  const clh = find(t, (x) => x.key === "clh")[0];
  assert.ok(texts(clh).includes("Clásicos en español"));
  const more = find(clh, (x) => x.type === "TextButton")[0];
  assert.equal(more.labelText, "Ver más");
  assert.equal(more.onPressed, "classicsMore");
  assert.equal(find(t, (x) => x.key === "cl-more")[0].onTap, "classicsMore");
  const scroll = find(t, (x) => x.type === "SingleChildScrollView" && x.children && x.children.some((c) => c.key === "topics"))[0];
  assert.equal(scroll.direction, "horizontal"); // unbounded width: Kino's chips (a FlowRow) never wrap to a second line
  assert.equal(scroll.children.length, 1);
  assert.equal(find(t, (x) => x.type === "Chips" && x.key === "topics").length, 1);
  assert.ok(!find(await draw({}), (x) => x.key === "clh")[0].children.some((c) => c.type === "TextButton")); // nothing to load yet
});

test("Continuar: a compact primary pill at the start, under the progress", async () => {
  await fresh(dump);
  const t = await draw({});
  const col = find(t, (x) => x.key === "hero-c")[0];
  const keys = col.children.map((c) => c.key);
  assert.ok(keys.indexOf("hero-go") > keys.indexOf("hero-bar"));
  const go = find(t, (x) => x.key === "hero-go")[0];
  assert.equal(go.type, "Button");
  assert.equal(go.variant, "primary");
  assert.equal(go.borderRadius, "full");
  assert.equal(go.alignSelf, "start");
  assert.deepEqual(go.padding, { x: 16, y: 8 });
  assert.ok(!go.fill && !go.flex && !go.width);
  const hero = find(t, (x) => x.key === "hero")[0];
  assert.equal(hero.background, "surface"); // the theme's surface (#17271F); surfaceVariant is not repainted by the manifest theme
  assert.ok(!find(hero, (x) => x.type === "Image" && x.key === "hero-i").length);
});

test("header: immersive draws «Biblioteca» + a round search, room for Kino's Close; without it, one merged AppBar", async () => {
  await fresh(dump);
  const im = await draw({}, { caps: ["immersive"], insets: { top: 24 } });
  assert.equal(im.immersive, true);
  assert.ok(!im.appBar);
  const row = find(im, (x) => x.key === "irow")[0];
  assert.equal(find(row, (x) => x.key === "ititle")[0].text, "Biblioteca");
  const btn = find(row, (x) => x.key === "searchBtn")[0];
  assert.equal(btn.width, 40);
  assert.equal(btn.borderRadius, "full");
  assert.equal(btn.onTap.arg, "explorar");
  assert.equal(row.children.at(-1).key, "iclose");
  assert.ok(row.children.at(-1).width + row.padding.end >= 56); // Kino's floating Close is about 56 dp wide
  assert.ok(!find(im, (x) => x.icon === "close" || (x.onPressed && x.onPressed.close)).length);
  const plain = await draw({});
  assert.ok(!plain.immersive);
  assert.equal(plain.appBar.title, "Biblioteca");
  assert.equal(plain.appBar.mergeWithKinoBar, true); // our leading takes the place of Kino's Close: one X
  assert.equal(plain.appBar.leading.icon, "close");
  assert.deepEqual(plain.appBar.actions.map((a) => a.icon), ["search"]);
  assert.equal(find(plain, (x) => x.icon === "close").length, 1);
});

test("explorar's first Gutenberg load fits the 20 s call budget", async () => {
  const k = await fresh();
  const seen = [];
  globalThis.kino = { ...k, fetch: (u, op) => { seen.push(op && op.timeoutMs); return k.fetch(u, op); } };
  await P.screenEvent({ name: "nav", arg: "explorar", state: {} });
  assert.ok(seen.length && seen.every((x) => x <= 15000));
});

test("every tappable node on the TV is focusable by the kit's rule", async () => {
  await fresh(dump);
  const text = readFileSync(join(root, "contract.json"), "utf8");
  const widgets = JSON.parse("[" + /"focusableWidgets":\s*\[([^\]]*)\]/.exec(text)[1] + "]");
  const kinds = JSON.parse(/"types":\s*(\{[^}]*"Column": "col"[^}]*\})/.exec(text)[1]);
  const out = await P.screenEvent({ name: "classicsLoad", state: {}, lang: "es" });
  for (const st of [out.state, { ...out.state, nav: "marcadores" }]) {
    const t = await draw(st, { device: "tv" });
    const taps = find(t, (x) => x.onTap || x.onPressed || x.onChanged);
    assert.ok(taps.length > 1);
    for (const n of taps) assert.ok(widgets.includes(kinds[n.type] || n.type) || n.onTap || n.onLongPress, n.key);
  }
  const t = await draw(out.state, { device: "tv" });
  assert.ok(find(t, (x) => String(x.key).startsWith("sh-")).every((x) => x.onTap));
  assert.ok(find(t, (x) => String(x.key).startsWith("cl-") && x.type === "ListTile").every((x) => x.onTap));
});

test("final review: no drops (off-scale) or repeated keys on any tab, phone and TV, books also in classics", async () => {
  await fresh(dump);
  const out = await P.screenEvent({ name: "classicsLoad", state: {}, lang: "es" }); // classics gb:1..3 are also in the library
  const gb = { q: "", lang: "es", more: true, page: 1, items: [{ id: 1, title: "Libro 1", author: "A", cover: "" }] };
  const states = [out.state, { ...out.state, nav: "marcadores" }, { ...out.state, nav: "biblioteca", tab: "mine" }, { ...out.state, nav: "explorar", tab: "gutenberg", gb }, { ...out.state, nav: "explorar", tab: "archive", results: [{ id: "x", title: "X" }] }, { ...out.state, nav: "explorar", tab: "files" }];
  const ctxs = [{ device: "phone" }, { device: "phone", caps: ["immersive"], insets: { top: 24, bottom: 20 } }, { device: "tv" }];
  for (const c of ctxs) for (const st of states) {
    const r = checkScreenTree(await P.screen({ state: st, ...c }));
    assert.deepEqual(r.dropped, [], `${c.device} ${c.caps} ${st.nav} ${st.tab}`);
  }
});

test("final review: opening a classic from the home saves its real title; a damaged title is healed", async () => {
  await fresh();
  for (const k of ["gb:2"]) { await kino.storage.set("paras4:" + k, "1"); await kino.storage.set("paras4:" + k + ":0", "a\nb\nc"); }
  const st = (await P.screenEvent({ name: "classicsLoad", state: {}, lang: "es" })).state;
  const o = await P.screenEvent({ name: "openBook", arg: "gb:2", state: st });
  assert.equal(o.state.title, "Libro 2");
  assert.equal(JSON.parse(await kino.storage.get("lib4"))["gb:2"].title, "Libro 2");
  await kino.storage.set("lib4", JSON.stringify({ "gb:2": { title: "gb:2", n: 1, last: 1, cached: false } }));
  assert.equal((await P.screenEvent({ name: "openBook", arg: "gb:2", state: st })).state.title, "Libro 2");
});

test("final review: openMark keeps the old place when the book cannot open; Continuar has the veil", async () => {
  await fresh(dump);
  await kino.storage.set("pos4:gb:999", "6");
  const bad = await P.screenEvent({ name: "openMark", arg: "gb:999|3", state: {} });
  assert.notEqual(bad.state.view, "read");
  assert.equal(await kino.storage.get("pos4:gb:999"), "6");
  const hero = find(await draw({}), (x) => x.key === "hero-go")[0];
  assert.equal(hero.onPressed.event, "cont");
  assert.ok(Array.isArray(hero.onPressed.ui));
});

test("icons: data:image/png constants fit Kino's picture rule", async () => {
  const ICON = await import("../src/icons.js");
  const names = Object.keys(ICON);
  assert.ok(names.length >= 7);
  for (const n of names) {
    assert.match(ICON[n], /^data:image\/png;base64,[A-Za-z0-9+/]+={0,2}$/, n);
    assert.ok(ICON[n].length < 200000 && ICON[n].length < 3000, n);
    assert.ok(visiblePixels(ICON[n]) > 50, `${n} is an empty picture`);
  }
});

/** The pixels of a data:image/png (8-bit RGBA or gray+alpha, not interlaced) whose alpha is above 0. */
function visiblePixels(uri) {
  const png = Buffer.from(uri.slice(uri.indexOf(",") + 1), "base64");
  let at = 8, w = 0, h = 0, type = 0;
  const idat = [];
  while (at < png.length) {
    const len = png.readUInt32BE(at), kind = png.toString("latin1", at + 4, at + 8), data = png.subarray(at + 8, at + 8 + len);
    if (kind === "IHDR") { w = data.readUInt32BE(0); h = data.readUInt32BE(4); assert.equal(data[8], 8); type = data[9]; assert.equal(data[12], 0); }
    if (kind === "IDAT") idat.push(data);
    at += 12 + len;
  }
  const bpp = { 6: 4, 4: 2 }[type];
  assert.ok(bpp, "color type " + type);
  const raw = inflateSync(Buffer.concat(idat));
  const stride = w * bpp;
  let prev = Buffer.alloc(stride), seen = 0;
  for (let y = 0; y < h; y++) {
    const f = raw[y * (stride + 1)], line = Buffer.from(raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1)));
    for (let i = 0; i < stride; i++) {
      const a = i >= bpp ? line[i - bpp] : 0, b = prev[i], c = i >= bpp ? prev[i - bpp] : 0;
      const p = a + b - c, pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c);
      const add = f === 1 ? a : f === 2 ? b : f === 3 ? (a + b) >> 1 : f === 4 ? (pa <= pb && pa <= pc ? a : pb <= pc ? b : c) : 0;
      line[i] = (line[i] + add) & 255;
    }
    for (let x = bpp - 1; x < stride; x += bpp) if (line[x] > 0) seen++;
    prev = line;
  }
  return seen;
}
