import assert from "node:assert/strict";
import test from "node:test";
import { COUNTS, cliff, hill } from "./render.ts";

/** Width of the part that is at least half as high as the top. */
function width(f: (r: number, n: number) => number, n: number): number {
  let inside = 0;
  const step = 1e-5;
  for (let r = 0.2; r < 3; r += step) if (f(r, n) >= 0.5) inside += step;
  return inside;
}

test("the hill is the likelihood of exponential times", () => {
  const times = [0.3, 2.1, 0.7, 1.9, 0.5];
  const n = times.length;
  const rate = n / times.reduce((a, b) => a + b);
  const at = (l: number) => times.reduce((a, t) => a * l * Math.exp(-l * t), 1);
  for (const r of [0.5, 0.9, 1.4]) assert.ok(Math.abs(at(r * rate) / at(rate) - hill(r, n)) < 1e-12);
});

test("the cliff is the likelihood of serial numbers out of a large total", () => {
  // C(m, k) / C(rm, k) for m far above k
  const m = 1e7;
  const k = 5;
  let ratio = 1;
  for (let i = 0; i < k; i++) ratio *= (m - i) / (1.2 * m - i);
  assert.ok(Math.abs(ratio - cliff(1.2, k)) < 1e-5);
  assert.equal(cliff(0.99, k), 0);
});

test("four times the data: half the width on the hill, a quarter at the cliff", () => {
  for (let i = 1; i < COUNTS.length; i++) {
    assert.ok(Math.abs(width(hill, COUNTS[i - 1]) / width(hill, COUNTS[i]) - 2) < 0.03);
    assert.ok(Math.abs(width(cliff, COUNTS[i - 1]) / width(cliff, COUNTS[i]) - 4) < 0.25);
  }
});
