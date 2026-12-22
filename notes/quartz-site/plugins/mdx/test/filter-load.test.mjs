// The construction-threshold figure against an independent Python
// implementation of the same builds (content/algorithms/probabilistic/
// filter-experiments/figure_ref.py), which also checks peeling against a
// repeated-scan 2-core and ribbon against dense GF(2) elimination, and against
// the same builds run in C on the pageview keys.

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { load } from "./load.mjs";
import { overflow, overlaps, texts, viewBox } from "./svg-text.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const ref = JSON.parse(readFileSync(path.join(here, "../../../../content/algorithms/probabilistic/filter-experiments/figure-check.json"), "utf8"));
const m = await load("components/filter-load/model.ts");
const r = await load("components/filter-load/render.ts");
const d = await load("components/filter-load/data.ts");

test("fmix32 and the seed stream match the reference", () => {
  for (const x of ref.mix) assert.equal(m.fmix32(x.x >>> 0), x.fmix32);
  for (const [s, want] of Object.entries(ref.seeds)) assert.deepEqual(m.seeds(Number(s)), want);
});

test("binary fuse segment layout matches the reference", () => {
  for (const f of ref.fuse) assert.deepEqual(m.fuseLayout(f.n, f.S), { seg: f.seg, count: f.count }, `n=${f.n} S=${f.S}`);
});

test("126 builds match the reference exactly: keys placed, success and the per-layout statistic", () => {
  assert.equal(ref.cases.length, 126);
  for (const c of ref.cases) {
    const run = m.build(c.kind, c.S, c.n, c.seed);
    const what = `${c.kind} S=${c.S} n=${c.n} seed=${c.seed}`;
    assert.equal(run.placed, c.placed, `${what} placed`);
    assert.equal(run.ok, c.ok, `${what} ok`);
    assert.equal(run.stat, c.stat, `${what} stat`);
    if (c.used !== undefined && c.ok) assert.equal(run.cells.reduce((a, v) => a + (v ? 1 : 0), 0), c.used, `${what} used slots`);
  }
});

test("success rates on integer keys agree with the C builds on the pageview keys", () => {
  const S = ref.pageview.S;
  for (const k of m.KINDS) {
    for (const want of ref.pageview.runs[k.id]) {
      const li = m.LOADS.findIndex((a) => Math.abs(a - want.load) < 1e-9);
      assert.ok(li >= 0);
      const got = m.measure(k.id, S, li, 7, 48);
      const p1 = got.ok / got.trials;
      const p2 = want.ok / want.trials;
      const pbar = (got.ok + want.ok) / (got.trials + want.trials);
      const tol = 4.5 * Math.sqrt(pbar * (1 - pbar) * (1 / got.trials + 1 / want.trials)) + 0.03;
      assert.ok(Math.abs(p1 - p2) <= tol, `${k.id} load ${want.load}: ${got.ok}/${got.trials} against ${want.ok}/${want.trials}`);
    }
  }
});

test("xor filters switch from success to failure around load 0.818 at 65,536 slots", () => {
  const at = (load) => m.measure("xor", 65536, m.LOADS.findIndex((a) => Math.abs(a - load) < 1e-9), 3, 6).ok;
  assert.equal(at(0.8), 6);
  assert.equal(at(0.84), 0);
});

test("a failed build marks its failure in the drawn cells", () => {
  const x = m.build("xor", 256, Math.round(0.95 * 256), 1);
  assert.equal(x.ok, false);
  assert.ok(x.cells.some((v) => v === 2));
  const c = m.build("cuckoo2", 256, 256, 1);
  assert.equal(c.ok, false);
  assert.equal(c.cells.filter((v) => v === 2).length, 4);
  const rb = m.build("ribbon32", 256, 256, 1);
  assert.equal(rb.ok, false);
  assert.equal(rb.fail.length, 32);
});

test("data.ts holds measure() at the figure's seed: every load at 256 and 4,096 slots, and a sample at 65,536", () => {
  assert.deepEqual(Object.keys(d.OK), m.KINDS.map((k) => k.id));
  for (const { id } of m.KINDS) {
    assert.deepEqual(Object.keys(d.OK[id]).map(Number), m.FIGURE_SIZES);
    for (const S of [256, 4096]) {
      assert.deepEqual(d.OK[id][S], m.LOADS.map((_, li) => m.measure(id, S, li, m.FIGURE_SEED).ok), `${id} S=${S}`);
    }
    // the largest table near its transition, where a wrong count would show
    const big = d.OK[id][65536];
    const mid = Math.max(0, big.findIndex((c) => c * 2 < m.TRIALS));
    for (const li of [mid - 2, mid, mid + 2].filter((i) => i >= 0 && i < m.LOADS.length)) {
      assert.equal(big[li], m.measure(id, 65536, li, m.FIGURE_SEED).ok, `${id} S=65536 load ${m.LOADS[li]}`);
    }
  }
});

test("the recorded transitions sharpen with size for the peeled layouts", () => {
  // width of the band where between 10% and 90% of builds succeed, in steps of 0.01
  const width = (id, S) => d.OK[id][S].filter((c) => c > 0.1 * m.TRIALS && c < 0.9 * m.TRIALS).length;
  for (const id of ["xor", "fuse", "cuckoo2"]) assert.ok(width(id, 65536) < width(id, 256), `${id}: ${width(id, 256)} -> ${width(id, 65536)}`);
});

test("each panel's map shows a failing build at the first load where most 256-slot builds fail", () => {
  for (const { id } of m.KINDS) {
    const { run, li } = r.failingBuild(id);
    assert.equal(run.ok, false, id);
    assert.ok(d.OK[id][256][li] * 2 < m.TRIALS && d.OK[id][256].slice(0, li).every((c) => c * 2 >= m.TRIALS), id);
    assert.ok(run.cells.some((v) => v === 2), `${id} marks its failure`);
  }
});

test("render: a static figure with one panel per layout, three series each, limits only where one exists", () => {
  const html = r.render({});
  assert.doesNotMatch(html, /<(button|input|select)\b|disabled/);
  assert.equal((html.match(/<svg /g) || []).length, m.KINDS.length);
  assert.equal((html.match(/class="fl-line /g) || []).length, 3 * m.KINDS.length);
  assert.equal((html.match(/class="fl-th"/g) || []).length, 4);
  assert.match(html, />0\.818</);
  assert.doesNotMatch(r.chart("ribbon64").join(""), /fl-th"/);
  assert.match(r.chart("cuckoo4").join(""), />0\.980</);
  assert.ok(!html.includes("NaN"));
});

test("panel labels stay inside each SVG and apart at the desktop and phone sizes of style.scss", () => {
  const SIZES = { desktop: { "fl-tick": 15, "fl-note": 15, "fl-title": 16, "fl-thlabel": 13 }, phone: { "fl-tick": 18, "fl-note": 17, "fl-title": 19, "fl-thlabel": 18 } };
  for (const svg of r.render({}).match(/<svg[\s\S]*?<\/svg>/g)) {
    for (const [size, sizes] of Object.entries(SIZES)) {
      const boxes = texts(svg, sizes);
      assert.deepEqual(overflow(boxes, viewBox(svg)), [], size);
      assert.deepEqual(overlaps(boxes), [], size);
    }
  }
});
