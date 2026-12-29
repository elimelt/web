import assert from "node:assert/strict";
import { test } from "node:test";
import { N, closest } from "./model.ts";

const subsets = Array.from({ length: 2 ** N }, (_, m) => Array.from({ length: N }, (_, i) => i).filter((i) => m & (1 << i)));

test("the pair shown shares as little as any two majorities do", () => {
  for (const x of subsets) {
    if (!x.length) continue;
    for (const y of subsets) {
      if (!y.length) continue;
      const { a, b, shared, need } = closest(x, y);
      assert.ok(a.length === need[0] && a.every((s) => x.includes(s)) && 2 * a.length > x.length);
      assert.ok(b.length === need[1] && b.every((s) => y.includes(s)) && 2 * b.length > y.length);
      // Brute force over all pairs of majorities, for the smaller sets.
      if (x.length > 5 || y.length > 5) continue;
      let least = N;
      for (const p of subsets) {
        if (2 * p.length <= x.length || !p.every((s) => x.includes(s))) continue;
        for (const q of subsets) if (2 * q.length > y.length && q.every((s) => y.includes(s))) least = Math.min(least, p.filter((s) => q.includes(s)).length);
      }
      assert.equal(shared.length, least, `${x} ${y}`);
    }
  }
});

test("claims in the text", () => {
  const share = (x: number[], y: number[]) => closest(x, y).shared.length;
  assert.equal(share([0, 1, 2], [0, 1, 2, 3, 4]), 0);
  assert.equal(share([0, 1, 2, 3, 4], [1, 2, 3]), 0);
  // One server more or less never separates two majorities.
  for (const x of subsets) for (let s = 0; s < N; s++) if (x.length && !x.includes(s)) assert.ok(share(x, [...x, s]) > 0 && share([...x, s], x) > 0);
});
