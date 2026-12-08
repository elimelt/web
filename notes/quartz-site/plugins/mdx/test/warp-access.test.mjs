// Checks the warp memory-access figure against warp_rules.py
// (notes/content/ml/gpu-programming/optimizing-gpu-kernels-experiments/),
// an independent NumPy implementation of the same CUDA rules, which wrote
// warp-access.fixture.json, and against closed forms.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { load } from "./load.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const fx = JSON.parse(readFileSync(path.join(here, "warp-access.fixture.json"), "utf8"));
const m = await load("components/warp-access/model.ts");
const r = await load("components/warp-access/render.ts");

const gcd = (a, b) => (b ? gcd(b, a % b) : a);

test("global sectors and segments match the reference for every stride and offset", () => {
  assert.equal(fx.stride.length, 32 * 32);
  for (const [stride, offset, sectors, segments] of fx.stride) {
    const g = m.globalCost(m.stridePattern(stride, offset));
    assert.equal(g.sectors, sectors, `stride ${stride} offset ${offset}`);
    assert.equal(g.segments, segments, `stride ${stride} offset ${offset}`);
  }
});

test("global sectors in closed form for aligned strides", () => {
  for (let s = 1; s <= 32; s++) {
    const g = m.globalCost(m.stridePattern(s, 0));
    // 32 lanes span 32*s words; below 8 words apart lanes share sectors
    assert.equal(g.sectors, s >= 8 ? 32 : 4 * s);
    assert.equal(g.ideal, 4);
  }
  // Best Practices Guide: a misaligned contiguous warp touches 5 sectors
  assert.equal(m.globalCost(m.stridePattern(1, 1)).sectors, 5);
  // Programming Guide: 32-byte-apart accesses use 128 / 1024 = 12.5%
  assert.equal(m.globalCost(m.stridePattern(8, 0)).efficiency, 0.125);
});

test("shared wavefronts match the reference on random requests with broadcasts", () => {
  assert.equal(fx.random.length, 300);
  for (const c of fx.random) {
    assert.equal(m.sharedCost(c.words).wavefronts, c.wavefronts);
    assert.equal(m.globalCost(c.words).sectors, c.sectors);
  }
});

test("tile accesses: rows never conflict, a column conflicts gcd(pitch, 32) ways", () => {
  for (const [pitch, access, wavefronts] of fx.tile) {
    assert.equal(m.sharedCost(m.tilePattern(pitch, access)).wavefronts, wavefronts);
    assert.equal(wavefronts, access === "row" ? 1 : gcd(pitch, 32));
  }
  assert.equal(m.sharedCost(m.tilePattern(32, "col")).wavefronts, 32);
  assert.equal(m.sharedCost(m.tilePattern(33, "col")).wavefronts, 1);
});

test("reduction steps match the reference", () => {
  assert.equal(fx.reduction.length, 21);
  for (const [kernel, step, s, active, warps, wavefronts] of fx.reduction) {
    const st = m.reductionStep(kernel, step);
    const where = `kernel ${kernel} step ${step}`;
    assert.equal(st.s, s, where);
    assert.equal(st.activeLanes, active, where);
    assert.equal(st.warpsIssuing, warps, where);
    assert.equal(m.sharedCost(st.words).wavefronts, wavefronts, where);
  }
});

test("every preset and control state renders a complete figure", () => {
  for (const preset of ["stride", "tile", "reduction"]) {
    const html = r.render({ preset });
    assert.match(html, /<figure class="wa" data-preset="/);
    assert.doesNotMatch(html, /NaN|undefined/);
    const rows = m.PRESETS[preset].rows;
    assert.equal((html.match(/h9v8.5h-9z/g) || []).length, rows * 32);
    for (const control of html.match(/<(input|button)[^>]*>/g)) assert.match(control, /disabled/);
  }
  assert.equal(r.render({ preset: "bogus" }), r.render({ preset: "stride" }));
  const base = m.PRESETS.reduction.state;
  for (const kernel of [1, 2, 3]) {
    for (let step = 1; step <= 7; step++) {
      const text = r.readout("reduction", { ...base, kernel, step });
      assert.doesNotMatch(text, /NaN|undefined|\b1 lanes\b|\b1 banks\b|\b1 wavefronts\b|\b1 of 4 warps execute\b/);
    }
  }
  for (let stride = 1; stride <= 32; stride++) {
    for (let offset = 0; offset <= 31; offset++) {
      const st = { ...m.PRESETS.stride.state, stride, offset };
      assert.doesNotMatch(r.readout("stride", st), /\b1 sectors\b|\b1 segments\b/);
      // every word the warp touches fits in the 32 drawn rows
      for (const w of m.stridePattern(stride, offset)) assert.ok(w < 32 * 32);
    }
  }
  for (let pitch = 32; pitch <= 36; pitch++) {
    for (const w of m.tilePattern(pitch, "col")) assert.ok(w < m.PRESETS.tile.rows * 32);
    assert.ok(32 * pitch <= m.PRESETS.tile.rows * 32);
  }
});

test("the default states match the paragraphs they sit beside", () => {
  assert.match(r.readout("stride", m.PRESETS.stride.state), /32 sectors in 8 segments; 1,024 bytes move and 12.5% of them are used/);
  assert.match(r.readout("tile", m.PRESETS.tile.state), /32 wavefronts \(a 32-way conflict\)/);
  assert.match(r.readout("reduction", m.PRESETS.reduction.state), /2 wavefronts \(a 2-way conflict\)/);
});

test("both shared-memory figures draw bank bars on the same scale", () => {
  const height = (html) => [...html.matchAll(/<rect class="wa-(?:hit|conflict)"[^>]* height="([\d.]+)"/g)].map((x) => Number(x[1]));
  const tile = (pitch, access) => ({ ...m.PRESETS.tile.state, pitch, access });
  const red = (kernel, step) => ({ ...m.PRESETS.reduction.state, kernel, step });
  // a lone word is a quarter of the bar area in both presets
  assert.deepEqual(new Set(height(r.barsHtml("tile", tile(33, "col")))), new Set([9.5]));
  assert.deepEqual(new Set(height(r.barsHtml("tile", tile(35, "row")))), new Set([9.5]));
  assert.ok(height(r.barsHtml("reduction", red(1, 1))).every((h) => h === 9.5));
  // the scale grows only for the 32-way column read, whose one bar fills it
  for (let pitch = 32; pitch <= 36; pitch++) {
    for (const access of ["row", "col"]) {
      const want = pitch === 32 && access === "col" ? 32 : 4;
      assert.equal(r.barScale("tile", tile(pitch, access)), want, `pitch ${pitch} ${access}`);
    }
  }
  assert.deepEqual(height(r.barsHtml("tile", tile(32, "col"))), [38]);
  assert.deepEqual(new Set(height(r.barsHtml("tile", tile(36, "col")))), new Set([38]));
  for (const kernel of [1, 2, 3]) for (let step = 1; step <= 7; step++) assert.equal(r.barScale("reduction", red(kernel, step)), 4);
  assert.equal(r.barScaleText(4), "lines at 1, 2, 3, 4 words");
  assert.equal(r.barScaleText(32), "lines at 8, 16, 24, 32 words");
  assert.match(r.render({ preset: "tile" }), /data-part="bars-scale">lines at 8, 16, 24, 32 words</);
  assert.equal(r.barScale("stride", m.PRESETS.stride.state), 0);
});
