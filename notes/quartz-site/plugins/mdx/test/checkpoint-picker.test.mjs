// Checks the checkpoint picker against independent references:
// - segments.json: for equal segments the model's peak equals the recorded
//   model column (k*beta + (L/k)*alpha) exactly, and the measured peaks
//   exceed it by one constant once any layer is checkpointed;
// - checkpoint-picker.gen.py, a separate Python simulation of live tensors,
//   for random placements (peak and recomputed layers);
// - the same simulation's brute force over all 2^16 placements, for the
//   lowest peak at every checkpoint count, which the dynamic program must
//   reach with a placement that has exactly that many checkpoints.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { load } from "./load.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const fixture = JSON.parse(readFileSync(path.join(here, "checkpoint-picker.fixture.json"), "utf8"));
const m = await load("components/checkpoint-picker/model.ts");
const view = await load("components/checkpoint-picker/render.ts");
const marksOf = (s) => [...s].map((c) => c === "1");

test("equal segments reproduce the recorded model column", () => {
  assert.equal(m.L, 16);
  for (const r of m.DATA.rows) {
    const s = m.summarize(m.uniform(r.k));
    assert.equal(s.peak, r.model, `k=${r.k}`);
    assert.equal(m.peakFormula(m.uniform(r.k)), r.model);
    assert.equal(s.checkpoints, r.k);
  }
});

test("measured peaks exceed the model by one constant when checkpointing", () => {
  const off = m.DATA.rows.filter((r) => r.k > 0).map((r) => r.peak - r.model);
  for (const o of off) assert.ok(Math.abs(o - off[0]) < 1024, `offset ${o} vs ${off[0]}`);
  assert.ok(Math.abs(m.measuredOffset() - off[0]) < 1024);
});

test("random placements match the separate Python simulation", () => {
  assert.ok(fixture.cases.length >= 100);
  for (const c of fixture.cases) {
    const marks = marksOf(c.marks);
    const s = m.summarize(marks);
    assert.equal(s.peak, c.peak, c.marks);
    assert.equal(m.peakFormula(marks), c.peak, c.marks);
    assert.equal(s.recomputed, c.recomputed, c.marks);
  }
});

test("the curve returns to zero and never goes negative", () => {
  for (const c of fixture.cases) {
    const curve = m.curve(marksOf(c.marks));
    assert.equal(curve[curve.length - 1].bytes, 0);
    for (const st of curve) assert.ok(st.bytes >= 0);
    assert.equal(curve.length, 2 * m.L + m.summarize(marksOf(c.marks)).recomputed);
  }
});

test("the best placement matches brute force over all subsets", () => {
  for (let c = 0; c <= m.L; c++) {
    const b = m.best(c);
    assert.equal(b.peak, fixture.lowest[c], `c=${c}`);
    assert.equal(b.marks.filter(Boolean).length, c, `c=${c} count`);
    assert.equal(m.summarize(b.marks).peak, b.peak, `c=${c} placement`);
  }
});

test("render returns the finished figure with controls disabled", () => {
  const html = view.render({});
  assert.match(html, /^<figure class="ckp"/);
  const buttons = html.match(/<button[^>]*>/g);
  assert.equal(buttons.filter((b) => /name="layer"/.test(b)).length, 16);
  for (const b of buttons) assert.match(b, /disabled/);
  assert.match(html, /86\.2 MiB/);
  assert.equal((html.match(/<svg class="ckp-chart"/g) || []).length, 2);
  assert.match(view.render({ k: 16 }), /36\.5 MiB/);
});
