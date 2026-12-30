import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { cells, parts, type Run } from "./render.ts";

const file = new URL("../../../../../../../content/ml/nlp/reading/neural-networks-experiments/xor.json", import.meta.url);
const runs = JSON.parse(readFileSync(file, "utf8")) as Array<Run & { stuck_loss: Record<string, number>; stuck_and_separable_at_end: number; bend: string; solved_from_not: number; separable_at_start: number; solved_from_separable: number }>;

const main = runs.filter((r) => r.bend === "relu" && r.lr === 0.02 && r.steps === 5000);

/** Area of the closed paths, by the shoelace formula. */
function area(d: string): number {
  let total = 0;
  for (const m of d.matchAll(/M([\d.]+) ([\d.]+)h(-?[\d.]+)v(-?[\d.]+)h(-?[\d.]+)z/g)) total += +m[3] * +m[4];
  return total / 36;
}

test("the squares drawn are the runs counted", () => {
  for (const [a, b] of [[0, 7], [3, 9], [8, 12], [5, 137], [990, 1000], [0, 1000]]) assert.equal(area(cells(a, b)), b - a);
  for (const r of runs) {
    const p = parts(r);
    assert.equal(p.reduce((s, n) => s + n), r.n);
    assert.ok(p.every((n) => n >= 0));
  }
});

test("no stuck run has a line left to find", () => {
  for (const r of main) assert.equal(r.stuck_and_separable_at_end, 0);
});

test("the counts in the text", () => {
  const total = (rs: typeof runs, f: (r: (typeof runs)[0]) => number) => rs.reduce((s, r) => s + f(r), 0);
  assert.equal(total(main, (r) => r.n - r.solved), 6899);
  const two = main.filter((r) => r.h === 2);
  const good = total(two, (r) => r.separable_at_start);
  assert.equal(Math.round((100 * total(two, (r) => r.solved_from_separable)) / good), 37);
  assert.equal(Math.round((100 * total(two, (r) => r.solved_from_not)) / (3000 - good)), 14);
  const solved = (bend: string) => runs.filter((r) => r.bend === bend && r.steps === 5000).map((r) => r.solved);
  assert.deepEqual(solved("leaky relu"), [554, 560, 561]);
  // Three quarters of the successes began where no line fitted.
  assert.equal(Math.round((100 * total(two, (r) => r.solved_from_not)) / total(two, (r) => r.solved)), 74);
  // At 0.69, most runs have all four inputs on one point.
  assert.deepEqual(two.map((r) => [r.stuck_floors["0.69"], r.stuck_loss["0.69"]]), [[144, 207], [154, 212], [171, 226]]);
  // Leaky ReLU: one of 446 merges inputs with different answers, 53 leave a line, and time helps some.
  const [leaky, long] = runs.filter((r) => r.bend === "leaky relu" && r.seed === 0);
  assert.deepEqual([leaky.stuck_floors["0.0"], leaky.stuck_and_separable_at_end], [445, 53]);
  assert.deepEqual([long.steps, long.solved], [50000, 690]);
  assert.deepEqual(solved("tanh"), [458, 454, 476]);
});
