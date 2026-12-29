import assert from "node:assert/strict";
import { test } from "node:test";
import { BRUSH, HAIR, HARD, capacities, minCut, paintLine, presetSeeds, segment, terms, type Capacities } from "./model.ts";
import cases from "./reference.json" with { type: "json" };
import { IMG } from "./render.ts";

const seedsOf = (c: (typeof cases)[number]) => {
  const seeds = new Uint8Array(IMG.w * IMG.h);
  for (const i of c.fg_seeds) seeds[i] = 1;
  for (const i of c.bg_seeds) seeds[i] = 2;
  return seeds;
};

// reference.json: quartz-site/plugins/mdx/test/graph-cut-seg.gen.py, Dinic's algorithm in Python.
test("on the photo, flow and labels match a separate Python solver", () => {
  for (const c of cases) {
    const s = segment(IMG, seedsOf(c), c.lambda);
    assert.equal(s.cut.flow, c.flow, c.name);
    assert.deepEqual([...s.cut.fg].flatMap((v, i) => (v ? [i] : [])), c.fg, c.name);
    assert.equal(s.terms.dataA + s.terms.dataB + s.terms.smooth, s.cut.flow);
  }
});

test("on small images the wall is the cheapest of all 512", () => {
  let seed = 11;
  const rand = (n: number) => (seed = (seed * 48271) % 2147483647) % n;
  for (let k = 0; k < 200; k++) {
    const c: Capacities = { w: 3, h: 3, a: new Float64Array(9), b: new Float64Array(9), right: new Float64Array(9), down: new Float64Array(9) };
    for (let i = 0; i < 9; i++) {
      c.a[i] = rand(20);
      c.b[i] = rand(20);
      if (i % 3 < 2) c.right[i] = rand(12);
      if (i < 6) c.down[i] = rand(12);
    }
    const price = (fg: Uint8Array) => { const t = terms(c, fg); return t.dataA + t.dataB + t.smooth; };
    const all = Array.from({ length: 512 }, (_, m) => price(Uint8Array.from({ length: 9 }, (_, i) => (m >> i) & 1)));
    const cut = minCut(c);
    assert.equal(cut.flow, Math.min(...all));
    assert.equal(price(cut.fg), cut.flow);
  }
});

test("the counts in the text", () => {
  const pairs = (price: number) => segment(IMG, presetSeeds(IMG.w, IMG.h), price).terms.boundary;
  assert.deepEqual([0, 1, 2, 4, 8, 16].map(pairs), [588, 432, 301, 255, 184, 184]);
});

test("one stroke brings in the hair, by its brightness and by its neighbours", () => {
  const seeds = presetSeeds(IMG.w, IMG.h);
  const hair = (fg: Uint8Array) => { let n = 0; for (let y = 14; y <= 30; y++) for (let x = 36; x <= 43; x++) n += fg[y * IMG.w + x]; return n; };
  const before = segment(IMG, seeds, 8);
  paintLine(seeds, IMG.w, IMG.h, ...HAIR, BRUSH, 1);
  const after = segment(IMG, seeds, 8);
  assert.deepEqual([hair(before.cut.fg), hair(after.cut.fg), after.terms.boundary], [42, 136, 162]);
  // With the brightness prices as they were, the neighbours alone bring in 55 of the 94, the painted ones included.
  const old = presetSeeds(IMG.w, IMG.h);
  const caps = capacities(IMG, old, 8);
  seeds.forEach((s, i) => { if (s === 1) [caps.a[i], caps.b[i]] = [HARD, 0]; });
  assert.equal(hair(minCut(caps).fg), 97);
});
