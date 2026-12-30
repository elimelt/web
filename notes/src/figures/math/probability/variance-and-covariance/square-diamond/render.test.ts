import assert from "node:assert/strict";
import { test } from "node:test";
import { HIGH, N, waits } from "./render.ts";

const mean = (v: number[]) => v.reduce((s, x) => s + x, 0) / v.length;

test("the drawn waits: sum and difference are nearly uncorrelated, and a large sum forces a small difference", () => {
  const w = waits(), sum = w.map(([a, b]) => a + b), less = w.map(([a, b]) => a - b);
  assert.equal(w.length, N);
  const cov = mean(sum.map((s, k) => (s - mean(sum)) * (less[k] - mean(less))));
  // The correlation of 400 unrelated pairs is off by about 0.05.
  assert.ok(Math.abs(cov / (1 / 6)) < 0.1, `${cov * 6}`);
  const high = w.filter(([a, b]) => a + b > HIGH);
  assert.ok(high.length > 15);
  for (const [a, b] of high) assert.ok(Math.abs(a - b) < 2 - HIGH);
});
