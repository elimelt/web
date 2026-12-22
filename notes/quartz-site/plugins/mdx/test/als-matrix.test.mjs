// Checks the ALS figure against a NumPy implementation of the same
// alternating least squares (als-matrix.fixture.json), and checks properties
// that hold for any input: each half-step is the closed-form ridge solution
// (its gradient vanishes), and the objective never increases across sweeps.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { load } from "./load.mjs";

const m = await load("components/als-matrix/model.ts");
const r = await load("components/als-matrix/render.ts");
const fixture = JSON.parse(readFileSync(new URL("./als-matrix.fixture.json", import.meta.url)));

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

const randomMatrix = (rand) => {
  const nu = 2 + Math.floor(rand() * 7);
  const ni = 2 + Math.floor(rand() * 9);
  return Array.from({ length: nu }, () => Array.from({ length: ni }, () => (rand() < 0.55 ? 1 + Math.floor(rand() * 5) : 0)));
};

function sweeps(R, p, n) {
  let F = { ...m.init(R.length, R[0].length), mu: p.biases ? m.meanRating(R) : 0 };
  for (let s = 0; s < n; s++) F = m.itemStep(R, m.userStep(R, F, p), p);
  return F;
}

const near = (a, b, tol, what) => assert.ok(Math.abs(a - b) <= tol, `${what}: ${a} vs ${b}`);

test("factors and predictions match the NumPy ALS from the same start", () => {
  assert.ok(fixture.cases.length >= 30);
  for (const c of fixture.cases) {
    const p = { lambda: c.lambda, biases: c.biases };
    const F = sweeps(c.R, p, c.sweeps);
    F.X.forEach((row, u) => row.forEach((x, f) => near(x, c.X[u][f], 1e-8, "X")));
    F.Y.forEach((row, i) => row.forEach((y, f) => near(y, c.Y[i][f], 1e-8, "Y")));
    if (c.biases) {
      F.bu.forEach((b, u) => near(b, c.bu[u], 1e-8, "bu"));
      F.bi.forEach((b, i) => near(b, c.bi[i], 1e-8, "bi"));
    }
    m.predictions(F, p).forEach((row, u) => row.forEach((x, i) => near(x, c.pred[u][i], 1e-8, "pred")));
  }
});

test("each half-step is the ridge solution: the block gradient is zero", () => {
  const rand = rng(11);
  for (let trial = 0; trial < 200; trial++) {
    const R = randomMatrix(rand);
    const p = { lambda: 0.05 + rand() * 4, biases: rand() < 0.5 };
    const F0 = { ...m.init(R.length, R[0].length), mu: p.biases ? m.meanRating(R) : 0 };
    const F = m.userStep(R, F0, p);
    R.forEach((row, u) => {
      // d/d(x_u) of the objective, and d/d(b_u) with biases
      const g = new Array(m.K).fill(0);
      let gb = 0;
      row.forEach((rui, i) => {
        if (!rui) return;
        const e = rui - m.predict(F, p, u, i);
        for (let f = 0; f < m.K; f++) g[f] += -2 * e * F.Y[i][f];
        gb += -2 * e;
      });
      for (let f = 0; f < m.K; f++) near(g[f] + 2 * p.lambda * F.X[u][f], 0, 1e-9, "grad x");
      if (p.biases) near(gb + 2 * p.lambda * F.bu[u], 0, 1e-9, "grad b");
    });
  }
});

test("the objective never increases across half-steps", () => {
  const rand = rng(23);
  for (let trial = 0; trial < 100; trial++) {
    const R = randomMatrix(rand);
    const p = { lambda: 0.02 + rand() * 3, biases: rand() < 0.5 };
    let F = { ...m.init(R.length, R[0].length), mu: p.biases ? m.meanRating(R) : 0 };
    let prev = m.objective(R, F, p);
    for (let s = 0; s < 30; s++) {
      for (const step of [m.userStep, m.itemStep]) {
        F = step(R, F, p);
        const obj = m.objective(R, F, p);
        assert.ok(obj <= prev + 1e-9 * Math.max(1, prev), `${obj} > ${prev}`);
        prev = obj;
      }
    }
  }
});

test("fit converges, and a warm start reaches a solution as good as a cold one", () => {
  const v = r.initialView();
  const again = m.fit(v.R, v.p, v.F);
  assert.ok(again.sweeps <= 2);
  near(again.objective, m.objective(v.R, v.F, v.p), 1e-9, "objective");
  // one new rating changes predictions in cells nobody touched
  const R2 = v.R.map((row) => [...row]);
  R2[1][0] = 5;
  const next = m.fit(R2, v.p, v.F);
  const before = m.predictions(v.F, v.p);
  const after = m.predictions(next.F, v.p);
  let moved = 0;
  after.forEach((row, u) => row.forEach((x, i) => {
    if (!R2[u][i] && Math.abs(x - before[u][i]) > m.MOVED) moved += 1;
  }));
  assert.ok(moved >= 1, "a single edit moves some untouched predictions");
});

test("the goodbooks matrix: 8 users, 10 books, about half observed", () => {
  const R = r.DATA.ratings;
  assert.equal(R.length, 8);
  assert.equal(R[0].length, 10);
  const n = R.flat().filter((x) => x > 0).length;
  assert.ok(n >= 32 && n <= 56, `${n}`);
  for (const row of R) for (const x of row) assert.ok(Number.isInteger(x) && x >= 0 && x <= 5);
});

test("render: finished figure with its controls disabled", () => {
  const html = r.render({});
  assert.match(html, /^<figure class="als-matrix">/);
  assert.equal((html.match(/class="alm-cell/g) || []).length, 80);
  for (const control of html.match(/<(input|button)\b[^>]*>/g)) assert.match(control, /disabled/, control);
  assert.match(html, /<div class="alm-picker" data-part="picker" hidden>/);
  assert.match(html, /ALS converged in \d+ sweeps/);
  assert.doesNotMatch(html, /\bid="/);
  assert.doesNotMatch(html, /—/);
});
