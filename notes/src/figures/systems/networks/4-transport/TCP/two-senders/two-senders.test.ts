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

test("the start's own share is what add and subtract keeps, on average", () => {
  const { mean } = walk([70, 12], "add", "subtract");
  assert.deepEqual(mean, [70, 12]);
});

test("multiply and halve keeps the ratio", () => {
  for (const s of [[70, 12], [12, 70], [50, 50]] as Point[]) for (const [a, b] of walk(s, "multiply", "halve").path) assert.ok(Math.abs(a / b - s[0] / s[1]) < 1e-9 * (s[0] / s[1]));
});

test("only one of the four pairs evens out the start on the page", () => {
  const even = (["add", "multiply"] as const).flatMap((up) => (["subtract", "halve"] as const).filter((down) => Math.abs(shares({ ...FIRST, up, down })[0] - 50) <= 1).map((down) => `${up} ${down}`));
  assert.deepEqual(even, ["add halve"]);
  // Shares are averages over a round. At the bottom of the saw, just after a cut, add and subtract would read 97.
  const a = (up: "add" | "multiply", down: "subtract" | "halve") => shares({ ...FIRST, up, down })[0];
  assert.deepEqual([a("add", "subtract"), a("multiply", "halve"), a("add", "halve")], [85, 85, 50]);
  assert.ok(a("multiply", "subtract") > 95);
  // The page opens on the pair that converges.
  assert.ok(render().includes("A sends <b>50%</b> of the traffic and B <b>50%</b>"));
});
