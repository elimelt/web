// The tail-bound figure against an independent Python reference
// (content/math/probability/probability-expectation-concentration-experiments/
// figure_check.py): scipy's binomial log-tail, exact integer counts for dice,
// a scipy minimization for Chernoff, and scipy's normal tail. Plus the
// orderings the theory guarantees and the chart's label layout.

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { load } from "./load.mjs";
import { overflow, overlaps, texts, viewBox } from "./svg-text.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const ref = JSON.parse(
  readFileSync(path.join(here, "../../../../content/math/probability/probability-expectation-concentration-experiments/figure-check.json"), "utf8"),
);
const m = await load("components/tail-bounds/model.ts");
const r = await load("components/tail-bounds/render.ts");

const close = (got, want, rel, what) =>
  assert.ok(Math.abs(got - want) <= rel * Math.max(1, Math.abs(want)), `${what}: ${got} vs ${want}`);

test("exact tails and bounds match the Python reference", () => {
  const tails = new Map();
  for (const c of ref) {
    const d = m.DISTS[c.dist];
    const key = `${c.dist}:${c.n}`;
    if (!tails.has(key)) tails.set(key, m.exactTail(d, c.n));
    const v = m.valuesAt(d, c.n, tails.get(key), c.eps);
    const what = `${c.dist} n=${c.n} eps=${c.eps}`;
    close(v.exact, c.exact, 1e-9, `${what} exact`);
    close(v.chernoff, c.chernoff, 1e-6, `${what} chernoff`);
    close(v.hoeffding, c.hoeffding, 1e-12, `${what} hoeffding`);
    close(v.chebyshev, c.chebyshev, 1e-12, `${what} chebyshev`);
    close(v.markov, c.markov, 1e-12, `${what} markov`);
    close(v.normal, c.normal, 2e-6, `${what} normal`);
  }
  assert.ok(ref.length >= 45);
});

test("Chernoff for a Bernoulli mean equals exp(-n KL(p + eps || p)) (Hoeffding 1963, Theorem 1)", () => {
  for (const p of [0.5, 0.05]) {
    const d = p === 0.5 ? m.DISTS.coin : m.DISTS.rare;
    for (const n of [10, 300]) {
      for (const eps of [0.01, 0.1, 0.3]) {
        const a = p + eps;
        if (a >= 1) continue;
        const kl = a * Math.log(a / p) + (1 - a) * Math.log((1 - a) / (1 - p));
        close(m.chernoff(d, n, eps), -n * kl, 1e-8, `p=${p} n=${n} eps=${eps}`);
      }
    }
  }
});

test("every bound lies above the exact tail, and Chernoff below Hoeffding", () => {
  for (const name of Object.keys(m.DISTS)) {
    for (const n of m.NS) {
      const s = r.scene(name, n);
      for (let i = 0; i <= 50; i++) {
        const eps = (i / 50) * s.xmax;
        const v = m.valuesAt(s.dist, n, s.tail, eps);
        for (const b of ["markov", "chebyshev", "chernoff", "hoeffding"]) {
          assert.ok(v[b] >= v.exact - 1e-9, `${name} n=${n} eps=${eps}: ${b} ${v[b]} < exact ${v.exact}`);
        }
        assert.ok(v.chernoff <= v.hoeffding + 1e-9, `${name} n=${n} eps=${eps}: chernoff above hoeffding`);
      }
    }
  }
});

test("the exact tails start at 1 and end at the probability of the largest sum", () => {
  const t = m.exactTail(m.DISTS.die, 20);
  assert.equal(t.lo, 20);
  assert.equal(t.hi, 120);
  assert.equal(t.logSf[0], 0);
  close(Math.exp(t.logSf[t.hi - t.lo]), 6 ** -20, 1e-9, "P(all sixes)");
  const b = m.exactTail(m.DISTS.rare, 1000);
  close(b.logSf[1000], 1000 * Math.log(0.05), 1e-9, "P(all ones)");
});

test("the window ends at the support or where the exact tail reaches 1e-30", () => {
  const coin10 = r.scene("coin", 10);
  assert.equal(coin10.xmax, 0.5);
  assert.equal(coin10.ymin, -4);
  const coin1000 = r.scene("coin", 1000);
  assert.equal(coin1000.ymin, -30);
  const v = m.exactAt(coin1000.dist, 1000, coin1000.tail, coin1000.xmax) / Math.LN10;
  assert.ok(v <= -30 && v > -31.5, `tail at xmax ${v}`);
});

test("probability and ratio formatting", () => {
  assert.equal(r.prob(Math.log(0.0283)), "0.028");
  assert.equal(r.prob(Math.log(2.84e-5)), "2.8 × 10⁻⁵");
  assert.equal(r.prob(Math.log(9.97e-6)), "1.0 × 10⁻⁵");
  assert.equal(r.ratio(Math.log(5.8)), "5.8×");
  assert.equal(r.ratio(Math.log(2047)), "2,047×");
  assert.equal(r.ratio(Math.log(0.25)), "0.25×");
  assert.equal(r.ratio(Math.log(0.0024)), "0.0024×");
  assert.equal(r.ratio(Math.log(1.2e-6)), "1.2\u202f×\u202f10⁻⁶×");
});

test("chart labels stay inside the viewBox and apart, on desktop and phone", () => {
  for (const name of Object.keys(m.DISTS)) {
    for (const n of m.NS) {
      const s = r.scene(name, n);
      const svg = r.chart(s, s.xmax * 0.3);
      for (const [sizes, hidden, what] of [
        [{ "tb-tick": 11, "tb-axis": 12 }, [], "desktop"],
        [{ "tb-tick": 18, "tb-axis": 19 }, ["tb-minor"], "phone"],
      ]) {
        const boxes = texts(svg, sizes, hidden);
        assert.deepEqual(overflow(boxes, viewBox(svg)), [], `${name} n=${n} ${what}: label outside the viewBox`);
        assert.deepEqual(overlaps(boxes, 2), [], `${name} n=${n} ${what}: labels collide`);
      }
    }
  }
});

test("render honours presets and falls back to defaults", () => {
  const html = r.render({ dist: "rare", n: 500, eps: 0.05 });
  assert.match(html, /data-dist="rare"/);
  assert.match(html, /name="rare" aria-pressed="true"/);
  assert.match(html, /value="5" disabled/);
  assert.match(html, /n = 500/);
  assert.match(html, /data-eps="0.05"/);
  assert.match(html, /At ε = 0\.050/);
  const d = r.render({ dist: "nope", n: 7 });
  assert.match(d, /data-dist="coin"/);
  assert.match(d, /n = 100/);
});
