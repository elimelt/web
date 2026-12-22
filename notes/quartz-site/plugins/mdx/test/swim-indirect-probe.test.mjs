// Checks the SWIM figure's simulation against closed forms. Detection time:
// with every live member picking a target uniformly among the n - 1 others,
// a crashed member is first picked after a geometric number of periods with
// success probability 1 - (1 - 1/(n-1))^live (Das, Gupta and Motivala 2002,
// section 3.1). False suspicions: with independent loss p on every message,
// a probe of a live member fails with probability
// (1 - (1-p)^2) (1 - (1-p)^4)^k, the direct exchange and all k indirect ones
// failing. For arbitrary per-link losses the exact expectation is computed
// by enumerating every set of helpers, and compared with the simulation.
import assert from "node:assert/strict";
import { test } from "node:test";
import { load } from "./load.mjs";

const m = await load("components/swim-indirect-probe/model.ts");
const r = await load("components/swim-indirect-probe/render.ts");

function subsets(xs, k) {
  if (k === 0) return [[]];
  if (xs.length < k) return [];
  const [h, ...t] = xs;
  return [...subsets(t, k - 1).map((s) => [h, ...s]), ...subsets(t, k)];
}

/** Exact false suspicions per 100 periods for each member, by enumeration. */
function exact(net, k) {
  const n = net.crashed.length;
  const q = (a, b) => 1 - m.loss(net, a, b);
  const live = [...Array(n).keys()].filter((i) => !net.crashed[i]);
  const out = new Array(n).fill(0);
  for (const i of live)
    for (const j of live) {
      if (i === j) continue;
      const pool = live.filter((x) => x !== i && x !== j);
      const sets = subsets(pool, Math.min(k, pool.length));
      let failAll = 0;
      for (const s of sets) failAll += s.reduce((acc, h) => acc * (1 - q(i, h) ** 2 * q(h, j) ** 2), 1);
      failAll /= sets.length;
      out[j] += (100 * (1 - q(i, j) ** 2) * failAll) / (live.length - 1);
    }
  return out;
}

test("mean and 95th percentile of detection time match the geometric closed form", () => {
  for (const crash of [[6], [0, 3], [1, 2, 5, 7]]) {
    let net = m.emptyNet();
    for (const c of crash) net = m.toggleCrash(net, c);
    const live = m.N - crash.length;
    const d = m.simulateDetection(net, 20000, 5);
    const want = m.expectedDetection(m.N, live);
    const p = 1 / want;
    const sd = Math.sqrt((1 - p) / (p * p)) / Math.sqrt(20000 * crash.length);
    assert.ok(Math.abs(d.mean - want) < 4 * sd, `${crash}: ${d.mean} vs ${want}`);
    // 95th percentile of a geometric distribution: smallest t with 1 - (1-p)^t >= 0.95.
    const p95 = Math.ceil(Math.log(0.05) / Math.log(1 - p));
    assert.ok(Math.abs(d.p95 - p95) <= 1, `${crash}: p95 ${d.p95} vs ${p95}`);
  }
  // For a large group the paper's limit is e / (e - 1) periods.
  assert.ok(Math.abs(m.expectedDetection(10001, 10000) - Math.E / (Math.E - 1)) < 1e-3);
});

test("uniform loss: false suspicions match (1 - (1-p)^2)(1 - (1-p)^4)^k per probe", () => {
  for (const p of [0.1, 0.3, 0.5]) {
    for (const k of [0, 1, 3]) {
      const net = m.emptyNet();
      // Every link "lossy", with the lossy rate set to p for this check.
      const saved = m.LOSS.lossy;
      m.LOSS.lossy = p;
      const lossy = { ...net, links: net.links.map((row) => row.map(() => "lossy")) };
      const sim = m.simulateFalse(lossy, k, 40000, 3).group / 100 / m.N;
      m.LOSS.lossy = saved;
      const want = (1 - (1 - p) ** 2) * (1 - (1 - p) ** 4) ** k;
      const sd = Math.sqrt((want * (1 - want)) / (40000 * m.N));
      assert.ok(Math.abs(sim - want) < 5 * sd + 1e-9, `p=${p} k=${k}: ${sim} vs ${want}`);
    }
  }
});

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

test("random link states and crashes: simulated per-member rates match exact enumeration", () => {
  const rand = rng(17);
  for (let trial = 0; trial < 25; trial++) {
    let net = m.emptyNet();
    for (let i = 0; i < m.N; i++)
      for (let j = i + 1; j < m.N; j++) {
        const x = rand();
        if (x < 0.2) net = m.setLink(net, i, j, "lossy");
        else if (x < 0.3) net = m.setLink(net, i, j, "cut");
      }
    if (rand() < 0.5) net = m.toggleCrash(net, Math.floor(rand() * m.N));
    const k = 1 + Math.floor(rand() * 4);
    for (const kk of [0, k]) {
      const periods = 20000;
      const sim = m.simulateFalse(net, kk, periods, 100 + trial);
      const want = exact(net, kk);
      want.forEach((w, j) => {
        // Each member is probed about `periods` times in all; binomial error.
        const pj = w / 100;
        const sd = 100 * Math.sqrt(Math.max(pj, 1e-4) / periods);
        assert.ok(Math.abs(sim.member[j] - w) < 5 * sd + 0.05, `trial ${trial} k=${kk} member ${j}: ${sim.member[j]} vs ${w}`);
      });
    }
  }
});

test("ping-req never raises false suspicions, and crashes are always suspected when probed", () => {
  const net = m.startNet();
  const exact0 = exact(net, 0).reduce((a, b) => a + b, 0);
  for (let k = 1; k <= 4; k++) assert.ok(exact(net, k).reduce((a, b) => a + b, 0) <= exact0);
  const rand = rng(3);
  for (let t = 0; t < 100; t++) assert.equal(m.probe(net, 0, 6, 4, [0, 1, 2, 3, 4, 5, 7], rand), false);
});

test("render: the finished figure, controls disabled, SVG controls out of the tab order", () => {
  const html = r.render();
  assert.match(html, /^<figure class="swim-indirect-probe">/);
  assert.equal((html.match(/class="swim-indirect-probe-link /g) ?? []).length, 28);
  assert.equal((html.match(/data-node="/g) ?? []).length, 8);
  for (const t of html.matchAll(/<(button|select|input)\b[^>]*>/g)) assert.match(t[0], /\sdisabled/, t[0]);
  for (const t of html.matchAll(/tabindex="(-?\d+)"/g)) assert.equal(t[1], "-1");
  assert.ok(!/\sid=|undefined|NaN/.test(html));
  assert.match(html, /cuts false suspicions by a factor of/);
});
