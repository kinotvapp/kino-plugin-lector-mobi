// 2.0.1: a page holds as much text as the window can show; the place (a paragraph) survives a change of window.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { createKino } from "../sdk/kino-shim.mjs";
import { checkScreenTree } from "../sdk/screen.mjs";
import { PAGE_LIMITS } from "../src/constants.js";
import { pageLimit } from "../src/library.js";
import * as P from "../plugin.js";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const manifest = JSON.parse(readFileSync(join(root, "kino-plugin.json"), "utf8"));
const dir = mkdtempSync(join(tmpdir(), "win-"));
test.after(() => { delete globalThis.kino; rmSync(dir, { recursive: true, force: true }); });

const PARAS = Array.from({ length: 300 }, (_, i) => `Párrafo ${i} de un libro largo: ${"palabra ".repeat(12)}fin.`); // ~110 chars each
const PHONE = { device: "phone", size: { widthClass: "compact", heightClass: "medium", orientation: "portrait" } };
const LAND = { device: "phone", size: { widthClass: "medium", heightClass: "compact", orientation: "landscape" } };
const TV = { device: "tv", size: { widthClass: "expanded", heightClass: "expanded", orientation: "landscape" } };
const TAB_P = { device: "phone", size: { widthClass: "medium", heightClass: "expanded", orientation: "portrait" } };
const TAB_L = { device: "phone", size: { widthClass: "expanded", heightClass: "medium", orientation: "landscape" } };

let n = 0;
async function open() {
  const { kino } = createKino(manifest, { fetchImpl: async () => { throw new Error("no net"); }, storageFile: join(dir, `s${n++}.json`) });
  globalThis.kino = kino;
  await kino.storage.set("paras4:gb:1", "1"); await kino.storage.set("paras4:gb:1:0", PARAS.join("\n"));
  await kino.storage.set("lib4", JSON.stringify({ "gb:1": { title: "L", n: PARAS.length, sz: 1, fav: false, cat: "", last: 1, cached: true } }));
  return kino;
}
const st = (p, fs = 0) => ({ view: "read", key: "gb:1", title: "L", fs, p });
const draw = async (state, win) => {
  const t = await P.screen({ state, ...win });
  const r = checkScreenTree(t);
  assert.ok(r.tree); assert.deepEqual(r.dropped, []);
  return t;
};
const pageText = (t) => JSON.stringify(t.body.children[0].children[0]);
const blocks = (t) => { try { return t.body.children[0].children[0].children; } catch { console.log(JSON.stringify(t).slice(0,400)); throw 1; } };

test("pageLimit: factors by window, whole chars", () => {
  assert.equal(pageLimit(PHONE, 0), 1430);
  assert.equal(pageLimit(PHONE, 2), 880);
  assert.equal(pageLimit(LAND, 0), 780);
  assert.equal(pageLimit(TV, 0), 975);
  assert.equal(pageLimit(TAB_P, 0), 1950);
  assert.equal(pageLimit(TAB_L, 0), 1560);
  assert.equal(pageLimit({ device: "phone" }, 1), PAGE_LIMITS[1]);
});

test("a portrait phone page holds ~2.2x the text; landscape and TV use their factors", async () => {
  await open();
  const chars = async (win) => blocks(await draw(st(0), win)).reduce((a, b) => a + b.text.length, 0);
  const phone = await chars(PHONE);
  assert.ok(phone > 1200 && phone <= 1430, String(phone));
  assert.ok((await chars(LAND)) <= 780);
  assert.ok((await chars(TV)) <= 975 && (await chars(TV)) > 650);
});

test("rotating keeps the same text; nav, slider and goP agree with the drawn page", async () => {
  await open();
  const first = async (t) => blocks(t)[0].text;
  const t1 = await draw(st(100), PHONE);
  const f1 = await first(t1);
  const num = (s) => Number(/Párrafo (\d+)/.exec(s)[1]);
  const at = num(f1);
  assert.ok(at <= 100 && at > 100 - 20);
  const t2 = await draw(st(100), LAND); // same place, new window
  assert.ok(num(await first(t2)) <= 100);
  // next then prev returns to the same page under the phone window
  await draw(st(100), PHONE);
  const nx = await P.screenEvent({ name: "nav", arg: "next", state: st(100) });
  assert.ok(nx.state.p > 100);
  const t3 = await draw(nx.state, PHONE);
  assert.equal(num(blocks(t3)[0].text), nx.state.p);
  const pv = await P.screenEvent({ name: "nav", arg: "prev", state: nx.state });
  assert.equal(num(blocks(await draw(pv.state, PHONE))[0].text), pv.state.p);
  assert.ok(pv.state.p <= 100);
  // slider: the last page
  const slider = JSON.stringify(t1).match(/"max":(\d+)/);
  const jump = await P.screenEvent({ name: "jump", value: Number(slider[1]), state: st(100) });
  assert.equal(num(blocks(await draw(jump.state, PHONE))[0].text), jump.state.p);
  // bookmark: mark here, then goP lands on a page starting at the mark
  await P.screenEvent({ name: "mark", state: st(100) });
  const m = JSON.parse(await globalThis.kino.storage.get("bm4:gb:1"));
  assert.equal(m.length, 1);
  const g = await P.screenEvent({ name: "goP", arg: String(m[0].p), state: st(0) });
  assert.equal(g.state.p, m[0].p);
  // the text area scrolls
  assert.equal(t1.body.children[0].type, "SingleChildScrollView");
});
