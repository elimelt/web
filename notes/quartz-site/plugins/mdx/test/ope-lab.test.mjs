// The off-policy evaluation figure's model against three references: the
// independent numpy implementation (bias-and-marketplace-effects-experiments/
// ope.py) on fixed logs, exact expectations by enumerating every possible log
// of a tiny problem, and the numpy harness's 1,000-log Monte Carlo summaries.

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { load } from "./load.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const dir = path.join(here, "../../../../content/ml/recommender-systems/bias-and-marketplace-effects-experiments");
const data = JSON.parse(readFileSync(path.join(dir, "ope-digits.json"), "utf8"));
const grid = JSON.parse(readFileSync(path.join(dir, "results-grid.json"), "utf8"));
const fixture = JSON.parse(readFileSync(path.join(here, "ope-lab.fixture.json"), "utf8"));
const m = await load("components/ope-lab/model.ts");
const render = await load("components/ope-lab/render.ts");
const { mulberry32 } = await load("shared/random.ts");
const P = m.loadProblem(data);

test("decodes the recorded digits problem", () => {
  assert.equal(P.N, 899);
  assert.equal(P.D1, 9);
  let hit = 0;
  for (let i = 0; i < P.N; i++) hit += P.cand[i] === P.y[i] ? 1 : 0;
  assert.equal(P.V, hit / 899);
  assert.ok(Math.abs(P.V - 0.9433) < 1e-4);
  assert.ok(Math.abs(P.accProd - 0.7976) < 1e-4);
  assert.equal(P.phi[P.D1 - 1], 1);
  for (const c of grid.grid) assert.ok(Math.abs(c.V - P.V) < 1e-12);
});

test("Cholesky solve", () => {
  const G = new Float64Array([4, 2, 0, 2, 5, 1, 0, 1, 3]);
  const x = m.solveSpd(G, new Float64Array([2, 1, 4]), 3);
  const b = [0, 1, 2].map((i) => G[i * 3] * x[0] + G[i * 3 + 1] * x[1] + G[i * 3 + 2] * x[2]);
  assert.deepEqual(b.map((v) => +v.toFixed(12)), [2, 1, 4]);
});

test("matches the numpy estimators on fixed logs", () => {
  for (const c of fixture) {
    const e = m.estimate(P, c.eps, { ctx: Int32Array.from(c.ctx), act: Uint8Array.from(c.act) });
    for (const k of ["naive", "ips", "snips", "dm", "dr", "neff"]) {
      assert.ok(Math.abs(e[k] - c[k]) <= 1e-9 * Math.max(1, Math.abs(c[k])), `eps ${c.eps} ${k}: ${e[k]} vs ${c[k]}`);
    }
  }
});

// A tiny problem with every log enumerated: 2 contexts, 3 rows, 10 actions.
function tiny() {
  const phi = new Float64Array([0.5, 1, -1.25, 1]);
  const y = Uint8Array.from([3, 7]);
  const prod = Uint8Array.from([3, 2]);
  const cand = Uint8Array.from([3, 7]);
  return { N: 2, D1: 2, y, prod, cand, phi, V: 1, accProd: 0.5 };
}

function exact(T, eps, n) {
  // every sequence of n (context, action) rows, with its probability
  const outcomes = [];
  for (let i = 0; i < T.N; i++)
    for (let a = 0; a < 10; a++) {
      const p = (1 / T.N) * m.propensity(T, eps, i, a);
      if (p > 0) outcomes.push([i, a, p]);
    }
  const E = { naive: 0, ips: 0, dr: 0, ips2: 0 };
  const rec = (rows, p) => {
    if (rows.length === n) {
      const e = m.estimate(T, eps, { ctx: Int32Array.from(rows.map((r) => r[0])), act: Uint8Array.from(rows.map((r) => r[1])) });
      E.naive += p * e.naive;
      E.ips += p * e.ips;
      E.ips2 += p * e.ips * e.ips;
      E.dr += p * e.dr;
      return;
    }
    for (const o of outcomes) rec([...rows, o], p * o[2]);
  };
  rec([], 1);
  return E;
}

test("IPS and cross-fitted DR are exactly unbiased when every target action has support", () => {
  const T = tiny();
  for (const eps of [0.05, 0.3, 1]) {
    const E = exact(T, eps, 3);
    assert.ok(Math.abs(E.ips - T.V) < 1e-12, `IPS eps ${eps}: ${E.ips}`);
    assert.ok(Math.abs(E.dr - T.V) < 1e-12, `DR eps ${eps}: ${E.dr}`);
    // the naive mean estimates the logging policy instead
    assert.ok(Math.abs(E.naive - m.loggingValue(T, eps)) < 1e-12);
    // closed-form variance of IPS: Var(w r) / n with E[(w r)^2] = mean_x 1/pi0(cand(x)|x)
    let ew2 = 0;
    for (let i = 0; i < 2; i++) ew2 += 0.5 / m.propensity(T, eps, i, T.cand[i]);
    assert.ok(Math.abs(E.ips2 - E.ips ** 2 - (ew2 - 1) / 3) < 1e-12, `Var IPS eps ${eps}`);
  }
});

test("without exploration IPS misses exactly the unsupported contexts' value", () => {
  const T = tiny();
  const E = exact(T, 0, 3);
  // context 1: target picks 7, logger always picks 2, so its reward 1 never appears
  assert.ok(Math.abs(E.ips - 0.5) < 1e-12);
});

test("simulations agree with the numpy harness's 1,000-log summaries", () => {
  for (const [ei, ni] of [[0, 3], [3, 1], [3, 3], [5, 2], [7, 3]]) {
    const eps = m.EPS_STEPS[ei];
    const n = m.N_STEPS[ni];
    const ref = grid.grid.find((c) => c.eps === eps && c.n === n);
    const sim = m.simulate(P, eps, n, m.REPS, mulberry32(m.seedFor(ei, ni, 1)));
    for (const k of m.NAMES) {
      const se = Math.sqrt(sim.stats[k].sd ** 2 / sim.reps + ref[k].sd ** 2 / ref.reps);
      assert.ok(Math.abs(sim.stats[k].mean - ref[k].mean) < 4.5 * se + 1e-9, `eps ${eps} n ${n} ${k}: ${sim.stats[k].mean} vs ${ref[k].mean}`);
      const ratio = sim.stats[k].sd / ref[k].sd;
      assert.ok(ratio > 0.6 && ratio < 1.6, `eps ${eps} n ${n} ${k}: sd ratio ${ratio}`);
    }
  }
});

test("summary statistics decompose: rmse^2 = bias^2 + sd^2", () => {
  const x = Float64Array.from([0.2, 0.5, NaN, 0.9, 1.4]);
  const s = m.stat(x, 0.6);
  const ok = [0.2, 0.5, 0.9, 1.4];
  const mean = ok.reduce((a, b) => a + b) / 4;
  assert.equal(s.undefined, 1);
  assert.ok(Math.abs(s.sd - Math.sqrt(ok.reduce((a, v) => a + (v - mean) ** 2, 0) / 4)) < 1e-12);
  assert.ok(Math.abs(s.rmse ** 2 - s.bias ** 2 - s.sd ** 2) < 1e-12);
  const sim = m.simulate(P, 0.05, 1000, 40, mulberry32(3));
  for (const k of m.NAMES) assert.ok(sim.stats[k].rmse >= sim.stats[k].sd - 1e-12, `${k}: rmse below sd`);
});

test("rare rows: counted exactly, and logs without one occur at the closed-form rate", () => {
  // supportRows against a direct count on a hand-made log
  const log = { ctx: Int32Array.from([0, 1, 2, 3, 4, 5]), act: Uint8Array.from([0, 0, 0, 0, 0, 0]) };
  let want = 0;
  for (let t = 0; t < 6; t++) if (log.act[t] === P.cand[t] && P.cand[t] !== P.prod[t]) want++;
  assert.equal(m.supportRows(P, log), want);
  // P(row is rare) = P(disagree) * eps / K, so P(a log of n rows has none) = (1 - q)^n
  let dis = 0;
  for (let i = 0; i < P.N; i++) dis += P.cand[i] !== P.prod[i] ? 1 : 0;
  const sims = render.simulations();
  assert.deepEqual(sims.map((s) => s.eps), m.SHOWN_EPS.map((ei) => m.EPS_STEPS[ei]));
  for (const sim of sims) {
    const q = (dis / P.N) * (sim.eps / m.K);
    const p0 = (1 - q) ** sim.n;
    const got = render.unsupported(sim) / sim.reps;
    const se = Math.sqrt((p0 * (1 - p0)) / sim.reps);
    assert.ok(Math.abs(got - p0) <= 4.5 * se + 1e-12, `eps ${sim.eps}: ${got} vs ${p0}`);
    // a log with no rare row gives IPS no weight on the disagreement contexts, so it misses their value
    if (sim.eps > 0 && sim.eps < 1) {
      let lo = 0, c0 = 0, hi = 0, c1 = 0;
      sim.values.ips.forEach((v, r) => (sim.support[r] ? ((hi += v), c1++) : ((lo += v), c0++)));
      assert.ok(lo / c0 < sim.V && hi / c1 > sim.V, `eps ${sim.eps}: ${lo / c0} vs ${hi / c1}`);
    }
  }
});

test("renders the static figure: one strip per estimator and rate, no controls", () => {
  const html = render.render();
  assert.match(html, /<figure class="ope">/);
  assert.equal((html.match(/class="ope-cell"/g) || []).length, 5 * m.SHOWN_EPS.length);
  assert.equal((html.match(/class="ope-col"/g) || []).length, m.SHOWN_EPS.length);
  assert.doesNotMatch(html, /<input|<button|NaN|undefined|Infinity/);
  // every strip carries one tick per log that falls on the axis
  const strips = html.match(/<svg class="ope-strip"[\s\S]*?<\/svg>/g);
  assert.equal(strips.length, 15);
  const sims = render.simulations();
  strips.forEach((sv, i) => {
    const sim = sims[i % sims.length];
    const k = m.NAMES[Math.floor(i / sims.length)];
    const onAxis = Array.from(sim.values[k]).filter((v) => v >= render.XMIN && v <= render.XMAX).length;
    assert.equal((sv.match(/M[\d.]+ 9V31/g) || []).length, onAxis, `strip ${i}`);
  });
});
