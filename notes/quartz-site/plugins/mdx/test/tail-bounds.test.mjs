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

test("chart labels stay inside the viewBox and apart", () => {
  // On a phone each panel is drawn at about its viewBox width, wider than on
  // the page, so the page sizes are the smallest the labels get.
  const sizes = { "tb-tick": 11, "tb-axis": 11.5, "tb-title": 12, "tb-mlabel": 11 };
  const charts = [...r.TAILS.map((t) => r.tailChart(r.scene(t.dist, t.n), t.eps, "Rare event, p = 0.05, n = 1000")), r.ratioChart()];
  for (const [k, svg] of charts.entries()) {
    const boxes = texts(svg, sizes, []);
    assert.deepEqual(overflow(boxes, viewBox(svg)), [], `chart ${k}: label outside the viewBox`);
    assert.deepEqual(overlaps(boxes, 2), [], `chart ${k}: labels collide`);
  }
});

test("the ratio panel divides each bound by the exact tail, n by n", () => {
  const series = r.ratioSeries();
  assert.equal(series.length, 100);
  for (const { n, r: ratios } of series) {
    const d = m.DISTS.coin;
    const v = m.valuesAt(d, n, m.exactTail(d, n), 0.1);
    close(ratios.chernoff, (v.chernoff - v.exact) / Math.LN10, 1e-12, `n=${n}`);
    // The exact tail is P(S >= 0.6 n) for a Binomial(n, 1/2): check it by direct summation in BigInt.
    if (n <= 200) {
      let num = 0n;
      const choose = (a, b) => {
        let c = 1n;
        for (let i = 0n; i < BigInt(b); i++) c = (c * (BigInt(a) - i)) / (i + 1n);
        return c;
      };
      for (let k = (6 * n) / 10; k <= n; k++) num += choose(n, k);
      const want = Math.log(Number((num * 10n ** 30n) / 2n ** BigInt(n))) - 30 * Math.LN10;
      close(v.exact, want, 1e-9, `exact n=${n}`);
    }
    for (const b of ["markov", "chebyshev", "chernoff", "hoeffding"]) assert.ok(ratios[b] >= -1e-9, `${b} below the tail at n=${n}`);
  }
  // The values the text quotes: Chernoff 4.7 and 13 times the tail at n = 100 and 1000.
  const at = (n) => series.find((s) => s.n === n).r.chernoff;
  assert.equal(r.ratio(at(100) * Math.LN10), "4.7×");
  assert.equal(r.ratio(at(1000) * Math.LN10), "13×");
});

test("render draws three panels and the table of values the text quotes, with no controls", () => {
  const html = r.render({});
  assert.equal((html.match(/<svg class="tb-chart"/g) ?? []).length, 3);
  assert.doesNotMatch(html, /<button|<input|disabled|undefined|NaN/);
  // One table row per curve; six curves on each tail panel and five on the ratio panel.
  assert.equal((html.match(/<tr class="tb-row-/g) ?? []).length, r.CURVES.length);
  assert.equal((html.match(/class="tb-line tb-/g) ?? []).length, 2 * 6 + 6);
  for (const s of ["0.028", "4.7×", "8.4 × 10⁻¹¹", "1.1 × 10⁻⁹", "0.0067", "2.0 × 10⁻¹³"]) assert.ok(html.includes(s), s);
  assert.ok(html.includes("8.0 × 10⁷×"), "Hoeffding 8e7 times the rare tail");
});
