import assert from "node:assert/strict";
import { test } from "node:test";
import { CENTRE, RATES, standardError } from "./model.ts";

// Printed by experiments/analyze.py, which reads the raw py-spy text.
const ANALYZED = {
  10: { n: [54, 70, 57, 58, 67], apply: [24.1, 14.3, 28.1, 22.4, 28.4], ends: [14.8, 40.0, 22.8, 24.1, 14.9] },
  100: { n: [596, 646, 667, 630, 610], apply: [24.2, 23.5, 23.7, 22.1, 24.9], ends: [23.5, 23.1, 21.4, 21.6, 20.3] },
  1000: { n: [6971, 6848, 6956, 7062, 6805], apply: [22.0, 23.6, 22.9, 22.5, 22.1], ends: [20.1, 21.1, 22.0, 21.6, 21.8] },
} as const;

test("shares match analyze.py", () => {
  for (const { rate, recordings } of RATES) {
    const want = ANALYZED[rate as 10];
    assert.deepEqual(recordings.map((r) => r.samples), [...want.n]);
    recordings.forEach((r, i) => {
      assert.ok(Math.abs(100 * r.ends - want.ends[i]) <= 0.051);
      assert.ok(Math.abs(100 * r.apply - want.apply[i]) <= 0.051);
    });
  }
});

test("the leaders change places only at 10 Hz, in recordings 2 and 4", () => {
  const swapped = RATES.map(({ recordings }) => recordings.flatMap((r, i) => (r.ends > r.apply ? [i + 1] : [])));
  assert.deepEqual(swapped, [[2, 4], [], []]);
});

test("the formula against a direct simulation", () => {
  let seed = 7;
  const random = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
  const shares = Array.from({ length: 4000 }, () => {
    let hits = 0;
    for (let i = 0; i < 61; i++) hits += Number(random() < CENTRE);
    return hits / 61;
  });
  const mean = shares.reduce((a, b) => a + b) / shares.length;
  const sd = Math.sqrt(shares.reduce((a, b) => a + (b - mean) ** 2, 0) / shares.length);
  assert.ok(Math.abs(sd / standardError(CENTRE, 61) - 1) < 0.05);
});
