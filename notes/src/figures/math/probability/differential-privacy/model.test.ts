import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { DELTA, belief, binomial, millionBound, noiseChance, noiseSd, noiseSize, quantile, rightGuess, sharedEps } from "./model.ts";

const root = new URL("../../../../../", import.meta.url);
const reference = JSON.parse(readFileSync(new URL("content/math/probability/differential-privacy-experiments/reference.json", root), "utf8"));
const near = (a: number, b: number, tolerance = 1e-9) => assert.ok(Math.abs(a - b) <= tolerance * Math.max(1, Math.abs(b)), `${a} is not ${b}`);
const add = (x: number[]) => x.reduce((a, b) => a + b, 0);

test("integer noise: total, spread, average size, and the same ratio on either side", () => {
  for (const eps of [0.1, 0.5, 1]) {
    const z = Array.from({ length: 2001 }, (_, i) => i - 1000);
    near(add(z.map((v) => noiseChance(v, eps))), 1);
    near(Math.sqrt(add(z.map((v) => noiseChance(v, eps) * v * v))), noiseSd(eps));
    near(add(z.map((v) => noiseChance(v, eps) * Math.abs(v))), noiseSize(eps));
    for (const s of [30, 39, 40]) near(noiseChance(s - 40, eps) / noiseChance(s - 41, eps), Math.exp(eps));
    for (const s of [41, 42, 60]) near(noiseChance(s - 41, eps) / noiseChance(s - 40, eps), Math.exp(eps));
  }
});

test("right guesses, medians and bounds agree with SciPy", () => {
  for (const r of reference.binom) {
    near(rightGuess(r.k, r.eps), r.right);
    near(millionBound(r.k, r.eps), Math.min(r.k * r.eps, r.hoeffding));
    assert.ok(r.tail <= millionBound(r.k, r.eps) + 1e-9, "the exact tail stays within the bound");
    const median = quantile(binomial(r.k, belief(r.eps)), r.eps, 0.5);
    assert.ok(Math.abs(median - r.eps * (2 * r.median - r.k)) <= r.eps * 1.001, `median ${median}`);
  }
});

test("a budget is used up exactly", () => {
  for (const k of [1, 20, 500, 2000]) near(millionBound(k, sharedEps(k, 1)), 1, 1e-6);
  assert.equal(DELTA, 1e-6);
});
