import assert from "node:assert/strict";
import { test } from "node:test";
import { levels } from "./model.ts";

test("the levels add up to what the recurrence T(n) = a T(n/2) + n gives, with T(1) = 1", () => {
  const T = (a: number, n: number): number => (n === 1 ? 1 : a * T(a, n / 2) + n);
  for (const a of [1, 2, 3, 4]) for (const cuts of [0, 1, 3, 6]) assert.ok(Math.abs(levels(a, cuts).reduce((t, l) => t + l.work * 2 ** cuts, 0) - T(a, 2 ** cuts)) < 1e-9);
});

test("a level's work is its pieces times their size", () => {
  for (const a of [1, 2, 3, 4]) for (const l of levels(a, 5)) assert.ok(Math.abs(l.pieces * l.size - l.work) < 1e-12);
});
