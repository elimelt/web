// Checks the fan-out tree's exact grid computation against an independent
// Monte Carlo simulation of the same trees that samples the same recorded
// histogram; checks that a flat fan-out of k reduces to F(t)^k evaluated on
// the recorded histogram; checks the flat cases against the independent
// predictions recorded in tail-latency-fanout/results.json; and checks the
// expected-call count, hedges included, against the simulation's count.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { load } from "./load.mjs";

const m = await load("components/fanout-tree/model.ts");
const { render } = await load("components/fanout-tree/render.ts");
const here = path.dirname(fileURLToPath(import.meta.url));
const data = JSON.parse(readFileSync(path.join(here, "../../../../content/systems/performance/tail-latency-fanout/fanout-figure.json"), "utf8"));
const results = JSON.parse(readFileSync(path.join(here, "../../../../content/systems/performance/tail-latency-fanout/results.json"), "utf8"));

// ---- An independent Monte Carlo of the same tree.

function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function drawFrom(counts, rand) {
  const cum = [];
  let c = 0;
  for (const v of counts) cum.push((c += v));
  return () => {
    const u = rand() * c;
    let i = cum.findIndex((x) => x > u);
    return data.lo * 10 ** ((i + rand()) / data.perDecade);
  };
}

function monteCarlo(tiers, delays, n, seed) {
  const rand = rng(seed);
  const draw = drawFrom(data.fanouts["1"].leaf, rand);
  let calls = 0;
  const serve = (d) => {
    calls++;
    const own = draw();
    return d === tiers.length - 1 ? own : own + slowest(d + 1);
  };
  const call = (d) => {
    const first = serve(d);
    if (delays[d] === null || first <= delays[d]) return first;
    return Math.min(first, delays[d] + serve(d));
  };
  const slowest = (d) => {
    let mx = 0;
    for (let i = 0; i < tiers[d].k; i++) mx = Math.max(mx, call(d));
    return mx;
  };
  const out = new Float64Array(n);
  for (let i = 0; i < n; i++) out[i] = slowest(0);
  out.sort();
  return { q: (p) => out[Math.min(n - 1, Math.floor(p * n))], calls: calls / n };
}

const x = m.leafCdf(m.LEAVES[1]);

test("the grid computation matches a Monte Carlo of the same tree", () => {
  const trees = [
    [{ k: 16, hedge: null }],
    [{ k: 4, hedge: null }, { k: 4, hedge: null }],
    [{ k: 2, hedge: null }, { k: 3, hedge: null }, { k: 2, hedge: null }],
    [{ k: 4, hedge: null }, { k: 4, hedge: 0.95 }],
    [{ k: 3, hedge: 0.9 }, { k: 4, hedge: null }],
    [{ k: 1, hedge: 0.95 }],
  ];
  trees.forEach((tiers, i) => {
    const r = m.evaluate(tiers, x);
    const mc = monteCarlo(tiers, r.tiers.map((t) => t.delay), 40000, 11 + i);
    for (const [p, tol] of [[0.5, 0.03], [0.9, 0.04], [0.99, 0.08]]) {
      const a = m.quantile(r.root, p);
      const b = mc.q(p);
      assert.ok(Math.abs(a - b) / b < tol, `${JSON.stringify(tiers)} p${p * 100}: grid ${a.toFixed(1)} vs MC ${b.toFixed(1)}`);
    }
    assert.ok(Math.abs(r.calls - mc.calls) / mc.calls < 0.01, `calls ${r.calls} vs ${mc.calls}`);
  });
});

test("a flat fan-out of k is F(t)^k on the recorded histogram", () => {
  for (const k of [1, 2, 4, 16, 64]) {
    const r = m.evaluate([{ k, hedge: null }], x);
    for (const p of [0.5, 0.9, 0.99]) {
      // Invert F(t)^k = p on the histogram by bisection.
      let lo = 1;
      let hi = 30000;
      for (let it = 0; it < 60; it++) {
        const mid = (lo + hi) / 2;
        if (m.histCdf(m.LEAVES[1], mid) ** k < p) lo = mid;
        else hi = mid;
      }
      const a = m.quantile(r.root, p);
      assert.ok(Math.abs(a - lo) <= m.DT + 0.01 * lo, `k=${k} p=${p}: ${a} vs ${lo}`);
    }
  }
});

test("flat fan-outs agree with the independent predictions recorded in results.json", () => {
  const mean = (xs) => xs.reduce((a, b) => a + b, 0) / xs.length;
  const sd = (xs) => Math.sqrt(xs.reduce((a, b) => a + (b - mean(xs)) ** 2, 0) / (xs.length - 1));
  for (const k of [1, 4, 16, 64]) {
    const seeds = results.groups[`k${k}`].seeds;
    const r = m.evaluate([{ k, hedge: null }], x);
    const p50 = seeds.map((s) => s.pred_k1[0]);
    const p99 = seeds.map((s) => s.pred_k1[3]);
    assert.ok(Math.abs(m.quantile(r.root, 0.5) - mean(p50)) / mean(p50) < 0.05, `k=${k} p50`);
    assert.ok(Math.abs(m.quantile(r.root, 0.99) - mean(p99)) <= Math.max(0.1 * mean(p99), sd(p99)), `k=${k} p99`);
  }
});

test("hedging an edge lowers the tail and costs about 1 - q extra calls on that edge", () => {
  const r = m.evaluate([{ k: 16, hedge: 0.95 }], x);
  const plain = m.evaluate([{ k: 16, hedge: null }], x);
  assert.ok(m.quantile(r.root, 0.999) < m.quantile(plain.root, 0.999));
  assert.ok(Math.abs(r.calls / plain.calls - 1 - 0.05) < 0.005);
  assert.equal(plain.calls, 16);
  assert.equal(m.evaluate([{ k: 8, hedge: null }, { k: 8, hedge: null }], x).calls, 72);
});

test("render returns the finished figure with its controls disabled", () => {
  const html = render();
  assert.match(html, /<figure class="fanout-tree"/);
  for (const tag of html.match(/<(button|select)\b[^>]*>/g)) assert.match(tag, /disabled/, tag);
  assert.equal((html.match(/<tr class="fanout-tree-row-/g) ?? []).length, 3);
  assert.match(html, /Flat, 64 leaves/);
  assert.match(html, /<path class="fanout-tree-tree" d="M/);
});
