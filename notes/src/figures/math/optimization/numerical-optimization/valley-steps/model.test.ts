import assert from "node:assert/strict";
import { test } from "node:test";
import { DIRECTIONS, GOAL, OPENING, SIZES, errors, land, merged, parse, taken, trail } from "./model.ts";
import { num, render } from "./render.ts";

// The same descent without knowing the directions: a full 3 by 3 matrix in
// turned axes, whose slope is measured by differences of the height itself.
function descend(sizes: number[]): number[] {
  const u = [[1, 2, 2], [2, 1, -2], [2, -2, 1]].map((r) => r.map((x) => x / 3)); // orthogonal rows
  const h = DIRECTIONS.map((d) => d.h);
  const J = (p: number[]) => u.reduce((sum, row, i) => sum + 0.5 * h[i] * row.reduce((t, r, j) => t + r * p[j], 0) ** 2, 0);
  let p = [0, 1, 2].map((j) => u.reduce((t, row) => t + row[j], 0)); // error 1 in every direction
  for (const a of sizes) {
    const slope = p.map((_, j) => (J(p.map((x, k) => x + (k === j ? 1e-3 : 0))) - J(p.map((x, k) => x - (k === j ? 1e-3 : 0)))) / 2e-3);
    p = p.map((x, j) => x - a * slope[j]);
  }
  return u.map((row) => row.reduce((t, r, j) => t + r * p[j], 0));
}

test("each direction multiplies its error, whatever axes the slope is measured in", () => {
  for (const sizes of [[0.015, 0.015, 0.015], [0.01, 1], [1, 0.01], [0.01, 1, 0.1], [0.021, 0.3, 0.004, 0.02]]) {
    const want = descend(sizes);
    const got = errors({ dirs: 3, runs: sizes.map((size) => ({ size, times: 1 })), next: 1 });
    got.forEach((x, i) => assert.ok(Math.abs(x - want[i]) < 1e-6 * Math.max(1, ...sizes.map((_, k) => Math.abs(descend(sizes.slice(0, k + 1))[1]))), `${sizes}: ${x} ${want[i]}`));
  }
});

test("no single step does it, and one pair of sizes does, in either order", () => {
  const done = (sizes: number[], dirs: number) => DIRECTIONS.slice(0, dirs).every(({ h }) => Math.abs(sizes.reduce((x, a) => land(x, a, h), 1)) < GOAL);
  assert.equal(SIZES.filter((a) => done([a], 2)).length, 0);
  const pairs = SIZES.flatMap((a) => SIZES.map((b) => [a, b]));
  assert.deepEqual(pairs.filter((p) => done(p, 2)), [[0.01, 1], [1, 0.01]]);
  assert.equal(pairs.filter((p) => done(p, 3)).length, 0);
  assert.ok(done([0.01, 1, 0.1], 3));
});

test("what the text says about the figure's states", () => {
  assert.deepEqual(errors(parse("2:0.01,1")), [0, 0]);
  assert.deepEqual(trail(parse("2:1").runs, 100), [1, -99]);
  assert.equal(errors(parse("3:0.01,1"))[2].toFixed(1), "-8.1");
  assert.equal(errors(parse("2:0.01x100"))[0].toFixed(2), "0.37");
  assert.equal(errors(parse("2:0.02x9"))[1], -1);
  assert.ok(errors(parse("2:0.021x100"))[1] > 13_000);
  assert.deepEqual(parse("2:0.015x10"), OPENING);
  const [along, across] = errors(OPENING);
  assert.ok(along > 0.85 && Math.abs(across) < GOAL);
});

test("runs are read, counted and joined", () => {
  assert.equal(taken(OPENING.runs), 10);
  assert.deepEqual(merged([{ size: 1, times: 1 }, { size: 1, times: 100 }, { size: 0.1, times: 1 }]), [{ size: 1, times: 101 }, { size: 0.1, times: 1 }]);
  assert.deepEqual(parse("2:").runs, []);
});

test("numbers fit their place at any size", () => {
  assert.deepEqual([0, 1, -0.5, 0.8597, -99, -8.1, 13780.6, -0.0009765].map(num), ["0", "1", "−0.5", "0.86", "−99", "−8.1", "13,781", "−0.00098"]);
  assert.equal(num(-3.72e-9), "−3.7 × 10<sup>−9</sup>");
  assert.ok(render().includes("0.86"));
});
