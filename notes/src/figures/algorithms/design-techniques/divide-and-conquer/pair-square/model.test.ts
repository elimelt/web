import assert from "node:assert/strict";
import { test } from "node:test";
import { N, blocks, items, pairs } from "./model.ts";

test("every pair lies in exactly one rectangle, wherever the cut is", () => {
  for (let cut = 1; cut < N; cut++) {
    const seen = new Map<string, number>();
    for (const b of blocks(cut)) {
      for (let i = b.lo; i < b.lo + b.left; i++) for (let j = b.lo + b.left; j < b.lo + b.size; j++) seen.set(`${i},${j}`, (seen.get(`${i},${j}`) ?? 0) + 1);
    }
    assert.equal(seen.size, (N * (N - 1)) / 2);
    assert.ok([...seen.values()].every((v) => v === 1));
    assert.equal(pairs(blocks(cut)), 2016);
  }
});

test("the text's numbers", () => {
  assert.equal(items(blocks(32)), 384);
  assert.equal(items(blocks(8)), 634);
  assert.equal(items(blocks(1)), 2079);
  // 64 items looked at by the first merge settle 1,024 pairs, or 63.
  assert.equal(pairs(blocks(32).slice(0, 1)), 1024);
  assert.equal(pairs(blocks(1).slice(0, 1)), 63);
  // No cut costs less than the middle.
  for (let cut = 1; cut < N; cut++) assert.ok(items(blocks(cut)) >= 384);
});

test("a thousand items", () => {
  assert.equal(pairs(blocks(500, 1000)), 499500);
  assert.equal(items(blocks(500, 1000)), 9976);
});
