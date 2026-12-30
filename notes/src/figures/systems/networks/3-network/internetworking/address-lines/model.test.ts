import assert from "node:assert/strict";
import { test } from "node:test";
import { LINES, bars, containing, cover, covers, dotted, name, octets, parseAddress, parsePrefix, size, type Route } from "./model.ts";
import { START, TABLE, answerHtml, lineHtml, render, solve } from "./render.ts";

/** The rule the other way round: cut the address to L bits, longest L first, and look it up by text. */
const byBits = new Map(TABLE.map((r) => [r.start.toString(2).padStart(32, "0").slice(0, r.len) + "/", r]));
const reference = (a: number): Route => {
  const b = a.toString(2).padStart(32, "0");
  for (let l = 32; ; l--) {
    const r = byBits.get(b.slice(0, l) + "/");
    if (r) return r;
  }
};

const edges = TABLE.flatMap((r) => [r.start - 1, r.start, r.start + size(r.len) - 1, r.start + size(r.len)]).filter((a) => a >= 0 && a < 2 ** 32);
let seed = 7;
const rnd = () => (seed = (seed * 1103515245 + 12345) % 2 ** 31) / 2 ** 31;
const some = [...edges, ...Array.from({ length: 5000 }, () => 145 * 2 ** 24 + Math.floor(rnd() * 2 ** 24))];

test("the narrowest containing stretch is the longest matching prefix", () => {
  assert.equal(TABLE.length, 377);
  for (const a of some) assert.equal(containing(TABLE, a).at(-1), reference(a), dotted(a));
});

test("two stretches are nested or apart, never partly over each other", () => {
  for (const p of TABLE) for (const q of TABLE) {
    const over = p.start < q.start + size(q.len) && q.start < p.start + size(p.len);
    const nested = (covers(p, q.start) && covers(p, q.start + size(q.len) - 1)) || (covers(q, p.start) && covers(q, p.start + size(p.len) - 1));
    assert.equal(over, nested);
  }
});

test("a bar lies under the address's mark exactly when its route contains the address", () => {
  for (const a of some.slice(0, 3000)) {
    const under = [0, 1, 2, 3].flatMap((k) => bars(TABLE, a, k).filter((b) => octets(a)[k] >= b.x && octets(a)[k] < b.x + b.w).map((b) => b.route));
    assert.deepEqual(new Set(under), new Set(containing(TABLE, a)));
  }
});

test("a line's top bar, or a bar under the mark on it, is the best route so far", () => {
  for (const a of some.slice(0, 1000)) {
    const hits = containing(TABLE, a);
    for (const k of [1, 2, 3]) assert.equal(cover(hits, k), hits.filter((r) => r.len < LINES[k][0]).pop());
  }
  // The last line shows the added /24 as a bar over all of it, above the /27 that beats it.
  const last = lineHtml(START, 3);
  assert.match(last, /^<div class="al-gutter"[^>]*><span style="top:0">\/24<\/span><span[^>]*>\/27<\/span>/);
  assert.match(last, /class="al-mine" x="0" y="1.5" width="256"/);
  assert.ok(last.includes("added") && last.includes("AS59524"));
  assert.match(lineHtml({ address: "145.128.14.40", mine: "" }, 3), /class="al-win" x="0" y="1.5" width="256"/);
});

test("reading what people type", () => {
  assert.equal(parseAddress("1.2.3"), null);
  assert.equal(parseAddress("1.2.3.256"), null);
  assert.equal(parsePrefix("1.2.3.4/33"), null);
  assert.equal(parsePrefix("nonsense"), null);
  assert.deepEqual(parsePrefix(" 145.128.14.9/28 "), { start: parseAddress("145.128.14.0"), len: 28, moved: true });
  assert.equal(parsePrefix("255.255.255.255/0")!.start, 0);
  assert.match(answerHtml({ address: "<b>", mine: "" }), /&lt;b&gt;/);
});

test("what the text says about the figure", () => {
  const win = (address: string, mine = "") => { const w = solve({ address, mine }).winner!; return `${w.to} ${name(w)}`; };
  assert.equal(win(START.address, START.mine), "AS59524 145.128.14.0/27");
  assert.equal(win("145.128.14.40", START.mine), "the added route 145.128.14.0/24");
  assert.equal(win(START.address, "145.128.14.0/28"), "the added route 145.128.14.0/28");
  assert.equal(win("145.128.14.40"), "AS59524 145.128.0.0/20");
  assert.equal(win("8.8.8.8"), "the default 0.0.0.0/0");
  assert.deepEqual(containing(TABLE, parseAddress(START.address)!).map((r) => r.len), [0, 10, 16, 17, 20, 27]);
  assert.match(answerHtml({ address: START.address, mine: "145.128.14.0/27" }), /tie/);
  assert.ok(render().includes("AS59524"));
});
