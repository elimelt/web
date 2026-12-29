import assert from "node:assert/strict";
import { test } from "node:test";
import { bigger, walk, type Point } from "./model.ts";
import { FIRST, render, shares } from "./render.ts";

const starts: Point[] = [[70, 12], [12, 70], [1, 1], [98, 1], [50, 50], [30, 5]];

test("add and halve ends equal from anywhere: each halving halves the gap", () => {
  for (const s of starts) {
    const { end } = walk(s, "add", "halve");
    assert.ok(Math.abs(Math.abs(end[0] - end[1]) - Math.abs(s[0] - s[1]) / 2 ** 12) < 1e-9);
    assert.ok(bigger(end) < 51);
  }
});

test("add and subtract keeps the gap, until one has nothing left to give", () => {
  const { path } = walk([60, 40], "add", "subtract");
  for (const [a, b] of path) assert.ok(Math.abs(a - b - 20) < 1e-9);
});

test("multiply and halve keeps the ratio", () => {
  for (const s of [[70, 12], [12, 70], [50, 50]] as Point[]) for (const [a, b] of walk(s, "multiply", "halve").path) assert.ok(Math.abs(a / b - s[0] / s[1]) < 1e-9 * (s[0] / s[1]));
});

test("only one of the four pairs evens out the start on the page", () => {
  const even = (["add", "multiply"] as const).flatMap((up) => (["subtract", "halve"] as const).filter((down) => Math.abs(shares({ ...FIRST, up, down })[0] - 50) <= 1).map((down) => `${up} ${down}`));
  assert.deepEqual(even, ["add halve"]);
  assert.match(render(), /97%/);
});
