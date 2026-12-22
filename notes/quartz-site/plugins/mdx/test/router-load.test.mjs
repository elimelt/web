// The router load figure's model against an independent numpy implementation
// (content/ml/serving-systems/mixture-of-experts/figure_check.py) on the same
// recorded Switch-Base routing: pool shares exactly, the exact independent-token
// drop rate against scipy's binomial sum, and the whole-sequence drop rate
// against numpy's Monte Carlo estimate. Then properties of batches, the grids
// against the numbers the note quotes, and the build-time markup.

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { load } from "./load.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const dir = path.join(here, "../../../../content/ml/serving-systems/mixture-of-experts");
const expected = JSON.parse(readFileSync(path.join(dir, "figure-check.json"), "utf8"));
const m = await load("components/router-load/model.ts");
const render = await load("components/router-load/render.ts");
const draw = await load("components/router-load/draw.ts");
const routes = (model, layer) => m.loadRoutes(JSON.parse(readFileSync(path.join(dir, `router-${model}-layer${layer}.json`), "utf8")));

test("decodes every data file", () => {
  for (const model of ["e8", "e64"])
    for (const layer of [1, 7, 11]) {
      const r = routes(model, layer);
      assert.equal(r.N, model === "e8" ? 8 : 64);
      assert.equal(r.layer, layer);
      for (const d of m.DOMAINS) assert.equal(r.choices[d].length, 8192);
    }
});

for (const e of expected) {
  const name = `${e.model} block ${e.layer + 1}, ${e.traffic}, B=${e.batch}, c=${e.cf}`;
  test(`matches the numpy reference: ${name}`, () => {
    const r = routes(e.model, e.layer);
    const f = m.poolLoad(r, e.traffic);
    e.pool.forEach((v, i) => assert.ok(Math.abs(f[i] - v) < 1e-12, `share of expert ${i}`));
    assert.equal(m.capacity(e.cf, e.batch, r.N), e.C);
    // both sides are exact sums of the same binomial terms
    const tok = m.exactTokenDrop(f, e.batch, e.cf);
    assert.ok(Math.abs(tok - e.tokensDrop) < 1e-10, `tokens: ${tok} vs scipy ${e.tokensDrop}`);
    // whole sequences: the same sampler the grids use, against numpy's Monte Carlo mean
    const R = e.batch >= 1024 ? 3000 : 20000;
    const rand = mulberry(11 + e.batch);
    const ws = m.pool(r, e.traffic);
    const C = m.capacity(e.cf, e.batch, r.N);
    let sum = 0;
    for (let k = 0; k < R; k++) sum += m.dropped(m.counts(m.sampleBatch(ws, e.batch, "sequences", rand), r.N), C) / e.batch;
    const seq = sum / R;
    const R0 = e.batch >= 1024 ? 4000 : 20000;
    const tol = 5 * Math.hypot(e.sequencesSE, e.sequencesSE * Math.sqrt(R0 / R)) + 1e-4;
    assert.ok(Math.abs(seq - e.sequencesDrop) < tol, `sequences: ${seq} vs numpy ${e.sequencesDrop} ± ${tol}`);
  });
}

function mulberry(seed) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

test("the exact expectation agrees with sampling independent tokens", () => {
  const r = routes("e8", 11);
  const f = m.poolLoad(r, "math");
  const ws = m.pool(r, "math");
  const rand = mulberry(3);
  for (const [B, c] of [[16, 1.25], [256, 1.5], [1024, 1]]) {
    const R = 6000;
    const C = m.capacity(c, B, r.N);
    let sum = 0;
    for (let k = 0; k < R; k++) sum += m.dropped(m.counts(m.sampleBatch(ws, B, "tokens", rand), r.N), C) / B;
    assert.ok(Math.abs(sum / R - m.exactTokenDrop(f, B, c)) < 0.006, `B=${B} c=${c}`);
  }
  // a uniform router with 8 experts, 16 tokens and c = 1.25 drops 9.2% in expectation (the note's figure)
  assert.ok(Math.abs(m.exactTokenDrop(new Float64Array(8).fill(1 / 8), 16, 1.25) - 0.092) < 0.0005);
  assert.equal(m.exactTokenDrop([0.5, 0.5], 64, 2), 0, "no drops when one expert can hold the whole batch");
  assert.ok(Math.abs(m.exactTokenDrop([1, 0], 10, 1) - 0.5) < 1e-15);
});

test("one batch: counts add up, drops fall as capacity rises, none when C >= B", () => {
  const r = routes("e64", 11);
  for (const mode of ["tokens", "sequences"])
    for (const B of m.BATCHES) {
      const b = m.sampleBatch(m.pool(r, "mixed"), B, mode, () => 0.37);
      const n = m.counts(b, r.N);
      assert.equal(n.reduce((a, v) => a + v, 0), B);
      let prev = Infinity;
      for (let c = 1; c <= 3.001; c += 0.05) {
        const d = m.dropped(n, m.capacity(c, B, r.N));
        assert.ok(d <= prev);
        prev = d;
      }
      assert.equal(m.dropped(n, m.capacity(r.N, B, r.N)), 0);
    }
});

test("whole sequences of 256 or more never repeat a window", () => {
  const r = routes("e8", 7);
  const ws = m.pool(r, "code");
  const b = m.sampleBatch(ws.map((w, i) => new Uint8Array(w.length).fill(i % 256)), 4096, "sequences", Math.random);
  const seen = new Set();
  for (let j = 0; j < 4096; j += 256) seen.add(b[j]);
  assert.equal(seen.size, 16);
});

const grids = render.allGrids();

test("the grids: drops fall with capacity, and the numbers the note quotes for block 12", () => {
  for (const t of Object.keys(grids))
    for (const mode of ["tokens", "sequences"]) {
      const g = grids[t][mode];
      assert.equal(g.length, m.CFS.length);
      for (let j = 0; j < m.BATCHES.length; j++)
        for (let i = 1; i < m.CFS.length; i++) assert.ok(g[i][j] <= g[i - 1][j] + 1e-12, `${t} ${mode} B=${m.BATCHES[j]}`);
    }
  const at = (t, mode, B, c) => grids[t][mode][m.CFS.indexOf(c)][m.BATCHES.indexOf(B)];
  // "independent tokens drop 9.7% and whole sequences 13.3%" at B = 256, c = 1.25
  assert.equal((at("mixed", "tokens", 256, 1.25) * 100).toFixed(1), "9.7");
  assert.equal((at("mixed", "sequences", 256, 1.25) * 100).toFixed(1), "13.3");
  // 16 tokens at c = 1.25: inside the 9.8% to 14.8% the note gives across layers
  const small = at("mixed", "tokens", 16, 1.25);
  assert.ok(small >= 0.098 && small <= 0.148, String(small));
  // at c = 2.0 and B >= 256, at most 1.8% over all layers
  for (const B of [256, 1024, 4096]) assert.ok(at("mixed", "tokens", B, 2) <= 0.018);
  // the sampled whole-sequence cells agree with numpy's estimate where both exist
  const e = expected.find((x) => x.model === "e8" && x.layer === 11 && x.traffic === "mixed" && x.batch === 256);
  assert.ok(Math.abs(at("mixed", "sequences", 256, 1.25) - e.sequencesDrop) < 5 * e.sequencesSE * Math.sqrt(20000 / 2000));
  assert.ok(Math.abs(at("mixed", "tokens", 256, 1.25) - e.tokensDrop) < 1e-6);
});

test("the strip is 20 batches of the selected size, the same on every call", () => {
  const r = routes("e8", 11);
  for (const mode of ["tokens", "sequences"]) {
    const a = m.strip(r, "code", 64, mode);
    assert.equal(a.length, m.STRIP);
    for (const n of a) assert.equal(n.reduce((s, v) => s + v, 0), 64);
    assert.deepEqual(m.strip(r, "code", 64, mode), a);
  }
  const html = draw.stripHtml(m.strip(r, "mixed", 256, "tokens"), 256, 1.25);
  assert.equal((html.match(/<li>/g) ?? []).length, 20);
  assert.equal((html.match(/class="rl-cap"/g) ?? []).length, 20);
  // every panel's capacity line sits at the same height: one y scale for the strip
  assert.equal(new Set([...html.matchAll(/class="rl-cap"[^>]*y1="([\d.]+)"/g)].map((x) => x[1])).size, 1);
});

test("build-time markup: the default cell, both grids, the strip, nothing operable yet", () => {
  const html = render.render({ base: "/x/" });
  assert.match(html, /^<figure class="rlod" data-base="\/x\/" data-grids="/);
  const cells = html.match(/<button type="button" class="rl-cell"[^>]*>/g);
  assert.equal(cells.length, 2 * m.CFS.length * m.BATCHES.length);
  for (const c of cells) assert.ok(c.includes(" disabled") && !c.includes("tabindex"), c);
  assert.match(html, /<select name="traffic" disabled>/);
  const pressed = cells.filter((c) => c.includes('aria-pressed="true"'));
  assert.equal(pressed.length, 1);
  assert.match(pressed[0], /data-mode="tokens" data-b="2" data-c="1"/);
  assert.match(html, /⌈cB\/N⌉ = 40 tokens/); // ceil(1.25 * 256 / 8)
  assert.match(html, /<strong>9\.7%<\/strong> of independent tokens/);
  assert.equal((html.match(/<li>/g) ?? []).length, 20);
  // the attribute carries every text's grids, and they parse back
  const attr = html.match(/data-grids="([^"]*)"/)[1].replace(/&quot;/g, '"').replace(/&amp;/g, "&");
  const parsed = JSON.parse(attr);
  assert.deepEqual(Object.keys(parsed).sort(), ["code", "math", "mixed", "prose", "shakespeare"]);
  assert.ok(!/name="(model|layer|batch|mode|resample|cf)"/.test(html), "no picker rows remain");
  // a live redraw has one tab stop per figure, on the selected cell
  const live = draw.grids(parsed.mixed, draw.DEFAULT_CELL, true);
  assert.equal((live.match(/tabindex="0"/g) ?? []).length, 1);
  assert.ok(!live.includes(" disabled"));
});
