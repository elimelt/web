// Checks the water-filling figure against an independent reference: a
// bisection on the water level (the note's own method), the KKT conditions
// of Boyd and Vandenberghe Example 5.2 checked as residuals, optimality
// against random feasible allocations, and the sensitivity result that the
// optimal value grows at rate nu per unit of budget.
import assert from "node:assert/strict";
import { test } from "node:test";
import { load } from "./load.mjs";

const m = await load("components/water-filling/model.ts");
const r = await load("components/water-filling/render.ts");

function bisect(alpha, budget) {
  const water = (L) => alpha.reduce((s, a) => s + Math.max(0, L - a), 0);
  let lo = Math.min(...alpha);
  let hi = lo + budget;
  for (let i = 0; i < 200; i++) {
    const mid = (lo + hi) / 2;
    if (water(mid) > budget) hi = mid;
    else lo = mid;
  }
  return (lo + hi) / 2;
}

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

function randomCase(rand) {
  const n = 1 + Math.floor(rand() * 6);
  const alpha = Array.from({ length: n }, () => 0.05 + rand() * 2.5);
  const budget = 0.05 + rand() * 3;
  return { alpha, budget };
}

test("the note's example: level 0.95, two channels dry", () => {
  const s = m.waterfill([0.3, 0.6, 1.1, 2.0], 1);
  assert.ok(Math.abs(s.level - 0.95) < 1e-12);
  assert.deepEqual(s.x.map((v) => Math.round(v * 1e4) / 1e4), [0.65, 0.35, 0, 0]);
  assert.ok(Math.abs(s.lambda[2] - (1 / 0.95 - 1 / 1.1)) < 1e-12);
  assert.ok(Math.abs(s.lambda[3] - (1 / 0.95 - 1 / 2.0)) < 1e-12);
});

test("the water level matches bisection", () => {
  const rand = rng(1);
  for (let k = 0; k < 2000; k++) {
    const { alpha, budget } = randomCase(rand);
    assert.ok(Math.abs(m.waterfill(alpha, budget).level - bisect(alpha, budget)) < 1e-9);
  }
});

test("the solution satisfies every KKT condition", () => {
  const rand = rng(2);
  for (let k = 0; k < 2000; k++) {
    const { alpha, budget } = randomCase(rand);
    const s = m.waterfill(alpha, budget);
    const total = s.x.reduce((a, b) => a + b, 0);
    assert.ok(Math.abs(total - budget) < 1e-9, "budget");
    alpha.forEach((a, i) => {
      assert.ok(s.x[i] >= 0, "primal feasibility");
      assert.ok(s.lambda[i] >= 0, "dual feasibility");
      assert.ok(Math.abs(s.lambda[i] * s.x[i]) < 1e-12, "complementary slackness");
      assert.ok(Math.abs(-1 / (a + s.x[i]) - s.lambda[i] + s.nu) < 1e-9, "stationarity");
    });
  }
});

test("no random feasible allocation does better", () => {
  const rand = rng(3);
  for (let k = 0; k < 300; k++) {
    const { alpha, budget } = randomCase(rand);
    const best = m.waterfill(alpha, budget).value;
    for (let j = 0; j < 50; j++) {
      const w = alpha.map(() => -Math.log(rand() + 1e-12));
      const sum = w.reduce((a, b) => a + b, 0);
      const v = alpha.reduce((acc, a, i) => acc + Math.log(a + (budget * w[i]) / sum), 0);
      assert.ok(v <= best + 1e-12);
    }
  }
});

test("the optimal value grows at rate nu per unit of budget", () => {
  const rand = rng(4);
  for (let k = 0; k < 500; k++) {
    const { alpha, budget } = randomCase(rand);
    const h = 1e-6;
    const slope = (m.waterfill(alpha, budget + h).value - m.waterfill(alpha, budget - h).value) / (2 * h);
    assert.ok(Math.abs(slope - m.waterfill(alpha, budget).nu) < 1e-4);
  }
});

test("the build renders a finished figure with disabled controls", () => {
  const html = r.render({});
  assert.match(html, /<figure class="wf">/);
  assert.match(html, /disabled/);
  assert.match(html, /1\/ν\* = 0\.950/);
  assert.equal((html.match(/class="wf-water"/g) || []).length, 2);
});

test("dragging maps back to the same noise level", () => {
  const s = m.waterfill([1.2, 0.4], 1);
  const svg = r.chart([1.2, 0.4], s, true);
  const yAttr = Number(svg.match(/class="wf-ground" x="[^"]+" y="([^"]+)"/)[1]);
  assert.ok(Math.abs(r.alphaAt(yAttr) - 1.2) < 1e-9);
});
