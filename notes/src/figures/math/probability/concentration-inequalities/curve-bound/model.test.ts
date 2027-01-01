import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { ALERT, EXACT, LAST, N, P, RANGE, average, logF, type Curve, type Family } from "./model.ts";
import { PEAK, formula, power, view } from "./render.ts";

const root = new URL("../../../../../../", import.meta.url);
const reference = JSON.parse(readFileSync(new URL("content/math/probability/probability-expectation-concentration-experiments/curve-bounds.json", root), "utf8"));
const near = (a: number, b: number, tolerance = 1e-9) => assert.ok(Math.abs(a / b - 1) < tolerance, `${a} is not ${b}`);
const every = (family: Family): Curve[] => {
  const { min, max, step } = RANGE[family];
  return Array.from({ length: Math.round((max - min) / step) + 1 }, (_, i) => ({ family, value: min + i * step }));
};
const all = (["line", "parabola", "exponential"] as Family[]).flatMap(every);

test("bounds and means agree with SciPy", () => {
  near(EXACT, reference.exact);
  for (const c of reference.cases) {
    const a = average(c);
    near(a.bound, c.bound);
    near(a.mean, c.mean);
  }
});

test("the closed form of the exponential's average, and of its reweighted mean", () => {
  for (const { value: s } of every("exponential")) {
    const a = average({ family: "exponential", value: s });
    near(a.bound, Math.exp(N * Math.log(1 - P + P * Math.exp(s)) - s * ALERT));
    near(a.mean, (N * P * Math.exp(s)) / (1 - P + P * Math.exp(s)));
  }
});

test("every curve on offer is above the step, so every bound holds", () => {
  for (const c of all) {
    for (let x = 0; x <= N; x++) assert.ok(logF(c, x) >= (x >= ALERT ? -1e-12 : -Infinity), `${c.family} ${c.value} at ${x}`);
    assert.ok(average(c).bound >= EXACT);
  }
});

test("the lowest settings", () => {
  const best = (f: Family) => every(f).map((c) => ({ c, b: average(c).bound })).sort((a, b) => a.b - b.b)[0];
  assert.equal(best("line").c.value, 1);
  assert.equal(best("parabola").c.value, 49);
  assert.ok(Math.abs(best("exponential").c.value - Math.log(19 / 9)) < 0.006);
  assert.equal(power(best("exponential").b), "1.1 × 10<sup>−9</sup>");
  assert.equal(power(average({ family: "parabola", value: 50 }).bound), "0.019");
  assert.equal(power(average({ family: "exponential", value: 1.5 }).bound), "35,906");
});

test("nothing leaves the drawing", () => {
  for (const c of all) {
    const a = average(c);
    assert.ok(Math.max(...a.share) <= PEAK, `${c.family} ${c.value}: ${Math.max(...a.share)}`);
    assert.ok(a.share.slice(LAST).reduce((s, v) => s + v, 0) < 0.001);
    const v = view(c);
    for (const p of [v.bound, v.mean]) assert.ok(p >= 0 && p <= 100, `${c.family} ${c.value}`);
    assert.doesNotMatch(v.curve + v.hump, /NaN|Infinity/);
  }
  assert.equal(formula({ family: "line", value: 1 }), "x / 100");
});
