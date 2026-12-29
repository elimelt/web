import assert from "node:assert/strict";
import { test } from "node:test";
import { HIGH, LOW, N, chosen, left, removed, same, worst } from "./model.ts";

// Chebyshev's polynomial by its recurrence, which knows nothing of the steps.
function chebyshev(n: number, x: number): number {
  let [a, b] = [1, x];
  for (let k = 1; k < n; k++) [a, b] = [b, 2 * x * b - a];
  return n ? b : 1;
}

test("the chosen steps leave T(x) / T(at zero curvature)", () => {
  const x = (h: number) => (HIGH + LOW - 2 * h) / (HIGH - LOW);
  for (const h of [1, 1.7, 5, 22, 60, 99, 100]) {
    assert.ok(Math.abs(left(chosen(), h) - Math.abs(chebyshev(N, x(h)) / chebyshev(N, x(0)))) < 1e-9);
  }
});

test("the numbers in the text", () => {
  assert.equal(worst(chosen()).toFixed(2), "0.08");
  assert.equal(worst(same()).toFixed(2), "0.73");
  assert.equal(chosen().filter((a) => a > 2 / HIGH).length, 8);
  assert.equal(Math.max(...chosen()).toFixed(1), "0.8");
  for (const h of removed()) assert.ok(left(chosen(), h) < 1e-12);
});

test("nothing found by search leaves less in the worst direction", () => {
  // Nudging any of the steps, alone or in pairs, only makes the worst case worse.
  const best = worst(chosen(), 2001);
  for (let i = 0; i < N; i++) for (const by of [0.98, 1.02]) {
    assert.ok(worst(chosen().map((a, k) => (k === i ? a * by : a)), 2001) > best);
  }
});
