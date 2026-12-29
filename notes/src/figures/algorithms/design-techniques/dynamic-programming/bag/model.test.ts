import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { W, WEIGHTS, count, layers, weight } from "./model.ts";

// Written by dp-harness/leftovers.py, which counts with sets and a bare recursion.
const ref = JSON.parse(readFileSync(new URL("../../../../../../content/algorithms/design-techniques/dp-harness/leftovers.json", import.meta.url), "utf8")).knapsack;

test("counts are the script's", () => {
  assert.deepEqual(ref["six that meet"].weights, WEIGHTS);
  for (const name of ["six that meet", "six that never meet"]) {
    const { weights, W: bag, reached, unmerged } = ref[name];
    assert.equal(bag, W);
    assert.deepEqual(count(weights), { ways: unmerged, problems: reached });
  }
});

test("every selection that fits is counted once, at the space it leaves", () => {
  let s = 3;
  const next = () => (s = (s * 48271) % 2147483647);
  for (let t = 0; t < 300; t++) {
    const weights = Array.from({ length: 6 }, () => 1 + (next() % W));
    layers(weights).forEach((layer, i) => {
      const want = new Map<number, number>();
      for (let set = 0; set < 1 << i; set++) {
        const space = weights.reduce((left, w, j) => left - (set & (1 << j) ? w : 0), W);
        if (space >= 0) want.set(space, (want.get(space) ?? 0) + 1);
      }
      assert.deepEqual(new Map([...layer].sort()), new Map([...want].sort()));
    });
  }
});

test("only whole weights that could fit are taken", () => {
  assert.deepEqual(["", " ", "0", "59", "1e9", "2.5", "x", "58", "7"].map(weight), [null, null, null, null, null, null, null, 58, 7]);
});
