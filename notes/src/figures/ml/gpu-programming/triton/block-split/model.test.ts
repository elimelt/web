import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { N, SIZES, WARPS, loads, runs, threadOf, together, type Launch } from "./model.ts";
import { say } from "./render.ts";

interface Row { call: string; num_warps: number; block_size: number; together: number; thread5: number[]; loads: number; load_bytes: number }
const recorded = JSON.parse(readFileSync(new URL("../../../../../../content/ml/gpu-programming/triton-experiments/compiled.json", import.meta.url), "utf8")) as { triton: Row[] };
const rows = recorded.triton.filter((r) => r.call !== "slice");

test("agrees with what Triton compiled, for every setting", () => {
  let settings = 0;
  for (const r of rows) {
    const l: Launch = { size: r.block_size, warps: r.num_warps, even: r.call === "even" };
    assert.equal(together(l), r.together);
    assert.deepEqual(runs(l, 5).flatMap(([a, b]) => Array.from({ length: b - a + 1 }, (_, i) => a + i)), r.thread5);
    // Both inputs are loaded the same way.
    assert.equal(2 * loads(l, 5).length, r.loads);
    const [a, b] = loads(l, 5)[0];
    assert.equal(4 * (b - a + 1), r.load_bytes);
    if (SIZES.includes(l.size)) settings++;
  }
  assert.equal(settings, 2 * SIZES.length * WARPS.length);
});

test("every element has one thread", () => {
  for (const size of SIZES)
    for (const warps of WARPS) {
      const l = { size, warps, even: true };
      const owner = new Array(size).fill(-1);
      for (let t = 0; t < 32 * warps; t++) for (const [a, b] of runs(l, t)) for (let e = a; e <= b; e++) {
        assert.equal(owner[e], -1);
        owner[e] = t;
      }
      owner.forEach((t, e) => assert.equal(threadOf(l, e), t));
    }
});

test("the two n are what they are called", () => {
  assert.equal(N.even % 16, 0);
  assert.equal(N.odd, N.even + 1);
});

test("says the default in words", () => {
  assert.match(say({ size: 1024, warps: 4, even: true }, 5).replace(/<[^>]+>/g, ""), /20–23 and 532–535/);
  assert.match(say({ size: 128, warps: 4, even: true }, 5), /element <b>5<\/b>/);
});
