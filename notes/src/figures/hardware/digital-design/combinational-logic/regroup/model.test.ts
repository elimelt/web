import assert from "node:assert/strict";
import test from "node:test";
import { joins, reach, rounds } from "./model.ts";

test("joins and rounds follow the formulas, and every span is contiguous", () => {
  for (const n of [2, 4, 8, 16, 64]) {
    const lg = Math.log2(n);
    const [chain, pairs, every] = (["chain", "pairs", "every"] as const).map((o) => joins(o, n));
    assert.deepEqual([chain.length, pairs.length, every.length], [n - 1, n - 1, n * lg - n + 1]);
    assert.deepEqual([rounds(chain), rounds(pairs), rounds(every)], [n - 1, lg, lg]);
    assert.ok(reach(chain, n).every((l) => l === 0));
    assert.ok(reach(every, n).every((l) => l === 0));
    assert.equal(reach(pairs, n)[n - 1], 0);
    assert.equal(reach(pairs, n).filter((l) => l === 0).length, lg + 1);
  }
});
