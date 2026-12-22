// The Count-Min figure against a NumPy recomputation of the same sketch on the
// same hourly Wikipedia counts (content/algorithms/probabilistic/
// sketch-experiments/figure_check.py), plus the guarantees of Theorem 1 that
// hold deterministically (no underestimates).

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { load } from "./load.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const ref = JSON.parse(readFileSync(path.join(here, "../../../../content/algorithms/probabilistic/sketch-experiments/figure-check.json"), "utf8")).cms;
const m = await load("components/count-min-lab/model.ts");
const r = await load("components/count-min-lab/render.ts");
const counts = m.expandCounts();

test("decodes the hourly counts", () => {
  assert.equal(counts.length, ref.pages);
  let N = 0;
  for (const c of counts) N += c;
  assert.equal(N, ref.views);
  assert.equal(counts[0], 216595);
  assert.equal(counts[counts.length - 1], 1);
});

test("fmix32 matches MurmurHash3's finalizer", () => {
  assert.equal(m.fmix32(0), 0);
  assert.equal(m.fmix32(1), 0x514e28b7);
});

test("summary statistics match the NumPy reference exactly", () => {
  for (const c of ref.cases) {
    const s = m.analyze(counts, c.logw, c.d, c.seed, [0, 1, 2]);
    assert.ok(Math.abs(s.meanErr - c.meanErr) < 1e-6, `meanErr ${s.meanErr} vs ${c.meanErr}`);
    assert.equal(s.exceed, c.exceed);
    assert.equal(s.exact, c.exact);
    assert.equal(s.medianSingle, c.medianSingle);
    assert.ok(Math.abs(s.top100Rel - c.top100Rel) < 1e-9);
  }
});

test("never underestimates", () => {
  const est = m.sketch(counts, 9, 3, 11);
  for (let i = 0; i < counts.length; i++) assert.ok(est[i] >= counts[i]);
});

test("one row's mean error is close to N/w", () => {
  const s = m.analyze(counts, 12, 1, 3, [0]);
  const N = ref.views;
  assert.ok(Math.abs(s.meanErr / (N / 4096) - 1) < 0.1, `${s.meanErr} vs ${N / 4096}`);
});

test("a page's counters: their minimum is the sketch's estimate, and their parts add up", () => {
  for (const [logW, d, seed] of [[10, 4, 1], [8, 3, 5], [12, 1, 2]]) {
    const est = m.sketch(counts, logW, d, seed);
    for (const i of [0, 1, 57, 4000, 900000, counts.length - 1]) {
      const cs = m.cells(counts, logW, d, seed, i);
      assert.equal(cs.length, d);
      assert.equal(Math.min(...cs.map((c) => c.value)), est[i], `w=2^${logW} d=${d} page ${i}`);
      for (const c of cs) {
        assert.equal(c.own, counts[i]);
        assert.equal(c.own + c.topViews + c.restViews, c.value);
        assert.equal(c.bucket, m.bucket(i, m.rowSeeds(seed, d)[c.row], logW));
      }
    }
  }
});

test("the largest other page in a counter, checked by grouping a whole row", () => {
  // An independent route: group every page of row 0 by counter, then read the
  // picked page's counter from the groups.
  const logW = 9, seed = 3;
  const s = m.rowSeeds(seed, 1)[0];
  const groups = new Map();
  for (let k = 0; k < counts.length; k++) {
    const b = m.bucket(k, s, logW);
    if (!groups.has(b)) groups.set(b, []);
    groups.get(b).push(k);
  }
  for (const i of [3, 777, 123456]) {
    const [c] = m.cells(counts, logW, 1, seed, i);
    const others = groups.get(c.bucket).filter((k) => k !== i);
    const top = others.reduce((best, k) => (counts[k] > counts[best] ? k : best), others[0]);
    assert.equal(c.topViews, counts[top]);
    assert.equal(c.restPages, others.length - 1);
    assert.equal(c.value, groups.get(c.bucket).reduce((t, k) => t + counts[k], 0));
  }
});

test("renders the scatter, the picked page's counters and disabled selects", () => {
  const html = r.render({});
  assert.match(html, /<figure class="cml"/);
  assert.match(html, /<select name="logw" disabled>/);
  assert.match(html, /<select name="d" disabled>/);
  assert.doesNotMatch(html, /type="range"|<button/);
  assert.equal((html.match(/class="cml-r[ "]/g) || []).length, 4, "one bar per row");
  assert.equal((html.match(/cml-min/g) || []).length, 1, "one row marked as the minimum");
  assert.equal((html.match(/class="cml-ring"/g) || []).length, 1);
  assert.match(html, /1,370,576/);
  const sample = m.analyze(counts, 10, 4, 1, m.sampleIndices(m.PAGES)).sample;
  assert.equal(sample[r.defaultPick(sample)].a, 1);
  assert.equal((r.render({ d: 7 }).match(/class="cml-r[ "]/g) || []).length, 7);
});
