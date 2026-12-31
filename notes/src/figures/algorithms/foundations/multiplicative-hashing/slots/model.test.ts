import assert from "node:assert/strict";
import { test } from "node:test";
import { RANDOM, SIZE, fill, slot, type State } from "./model.ts";
import { START, cells, words } from "./render.ts";

const counts = (step: number, constant: State["constant"], end: State["end"]) => {
  const t = fill({ step, constant, end });
  assert.equal(t.load.reduce((a, b) => a + b, 0), SIZE);
  return [t.used, t.fullest];
};

test("the same counts as check.py", () => {
  assert.deepEqual(counts(1, "golden", "top"), [897, 2]);
  assert.deepEqual(counts(8, "golden", "top"), [450, 4]);
  assert.deepEqual(counts(4096, "golden", "top"), [663, 2]);
  assert.deepEqual(counts(10946, "golden", "top"), [43, 24]);
  assert.deepEqual(counts(4096, "sparse", "top"), [3, 512]);
  assert.deepEqual(counts(8, "golden", "low"), [128, 8]);
  assert.deepEqual(counts(4096, "golden", "low"), [1, 1024]);
  assert.equal(Math.round(RANDOM), 647);
});

test("low bits collide exactly when the keys' own low bits agree", () => {
  for (const step of [1, 8, 4096, 10946]) {
    const own = new Set(Array.from({ length: SIZE }, (_, i) => (i * step) % SIZE)).size;
    assert.equal(counts(step, "golden", "low")[0], own);
    assert.equal(counts(step, "sparse", "low")[0], own);
  }
});

test("bits above the 64th are dropped", () => assert.equal(slot((1n << 64n) + 5n, "golden", "top"), slot(5n, "golden", "top")));

test("what the reader sees first", () => {
  assert.match(words(fill(START)), /<b>897<\/b> of 1,024 slots are used, and the fullest holds 2 keys\./);
  assert.equal(cells(fill(START)).split("M").length - 1, SIZE);
});
