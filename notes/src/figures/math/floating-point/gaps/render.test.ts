import assert from "node:assert/strict";
import { test } from "node:test";
import { NUMBERS, render } from "./render.ts";

test("gaps double at each power of two and stay even below the lowest", () => {
  const gap = (v: number) => NUMBERS[NUMBERS.indexOf(v) + 1] - v;
  assert.deepEqual([0, 0.25, 0.5, 1, 2, 4].map(gap), [1 / 16, 1 / 16, 1 / 8, 1 / 4, 1 / 2, 1]);
  assert.equal(NUMBERS.at(-1), 14);
});

test("the drawing holds the numbers up to 4", () => {
  const n = NUMBERS.filter((v) => v <= 4).length;
  assert.equal(render().match(/V58/g)!.length, n);
  assert.doesNotMatch(render(), /NaN/);
});
