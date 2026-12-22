// Checks the graph-cut segmentation figure: its push-relabel cut against
// graph-cut-seg.fixture.json, written by graph-cut-seg.gen.py (capacities
// rebuilt in Python and solved with Dinic's algorithm) on the 48 x 48 crop;
// against brute force over all 512 labellings of random 3 x 3 images; and
// the property that the cut's capacity, the sum of the three terms of
// q'(A, B), equals the flow value.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { load } from "./load.mjs";

const m = await load("components/graph-cut-seg/model.ts");
const r = await load("components/graph-cut-seg/render.ts");
const cases = JSON.parse(readFileSync(new URL("./graph-cut-seg.fixture.json", import.meta.url), "utf8"));
const N = r.IMG.w * r.IMG.h;

function rng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const seedsOf = (cs) => {
  const seeds = new Uint8Array(N);
  for (const i of cs.fg_seeds) seeds[i] = 1;
  for (const i of cs.bg_seeds) seeds[i] = 2;
  return seeds;
};

test("flow value and labelling match the Python Dinic reference on the photograph", () => {
  for (const cs of cases) {
    const seg = m.segment(r.IMG, seedsOf(cs), cs.lambda);
    assert.equal(seg.cut.flow, cs.flow, cs.name);
    const fg = [...seg.cut.fg].map((v, i) => (v ? i : -1)).filter((i) => i >= 0);
    assert.deepEqual(fg, cs.fg, cs.name);
    const t = seg.terms;
    assert.equal(t.dataA + t.dataB + t.smooth, seg.cut.flow, `${cs.name}: cut capacity equals flow`);
    // Seeds stay on their side.
    for (const i of cs.fg_seeds) assert.equal(seg.cut.fg[i], 1);
    for (const i of cs.bg_seeds) assert.equal(seg.cut.fg[i], 0);
  }
});

test("the figure's starting strokes rasterize to the seeds the Python reference painted", () => {
  const seeds = m.presetSeeds(r.IMG.w, r.IMG.h);
  for (const cs of cases.filter((c) => c.preset)) assert.deepEqual([...seeds], [...seedsOf(cs)]);
});

test("on random 3 x 3 grids the cut is a minimum over all 512 labellings", () => {
  const rand = rng(11);
  for (let k = 0; k < 400; k++) {
    const caps = { w: 3, h: 3, a: new Float64Array(9), b: new Float64Array(9), right: new Float64Array(9), down: new Float64Array(9) };
    for (let i = 0; i < 9; i++) {
      caps.a[i] = Math.floor(rand() * 20);
      caps.b[i] = Math.floor(rand() * 20);
      if (i % 3 < 2) caps.right[i] = Math.floor(rand() * 12);
      if (i < 6) caps.down[i] = Math.floor(rand() * 12);
    }
    let best = Infinity;
    for (let lab = 0; lab < 512; lab++) {
      const fg = Uint8Array.from({ length: 9 }, (_, i) => (lab >> i) & 1);
      const t = m.terms(caps, fg);
      best = Math.min(best, t.dataA + t.dataB + t.smooth);
    }
    const cut = m.minCut(caps);
    const t = m.terms(caps, cut.fg);
    assert.equal(cut.flow, best);
    assert.equal(t.dataA + t.dataB + t.smooth, best);
  }
});

test("random strokes on the photograph: cut capacity equals flow value", () => {
  const rand = rng(5);
  for (let k = 0; k < 15; k++) {
    const seeds = new Uint8Array(N);
    for (let s = 0; s < 4; s++) {
      const p = () => [Math.floor(rand() * 48), Math.floor(rand() * 48)];
      m.paintLine(seeds, 48, 48, p(), p(), 1, 1 + Math.floor(rand() * 2));
    }
    const seg = m.segment(r.IMG, seeds, Math.floor(rand() * 21));
    assert.equal(seg.terms.dataA + seg.terms.dataB + seg.terms.smooth, seg.cut.flow);
  }
});

test("render returns the finished figure with its controls disabled", () => {
  const html = r.render({});
  assert.match(html, /^<figure class="gcs"/);
  assert.match(html, /<input type="range" name="lambda"[^>]* disabled>/);
  const buttons = html.match(/<button[^>]*>/g);
  assert.equal(buttons.length, 5);
  for (const b of buttons) assert.match(b, /disabled/);
  assert.match(html, /aria-disabled="true"/);
  assert.match(html, /39,433/);
  assert.match(html, /data:image\/png;base64,/);
});
