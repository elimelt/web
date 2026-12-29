import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { cells, parts, type Run } from "./render.ts";

const file = new URL("../../../../../../../content/ml/nlp/reading/neural-networks-experiments/xor.json", import.meta.url);
const runs = JSON.parse(readFileSync(file, "utf8")) as Array<Run & { stuck_and_separable_at_end: number }>;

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
  for (const r of runs.filter((r) => r.lr === 0.02 && r.steps === 5000)) assert.equal(r.stuck_and_separable_at_end, 0);
});
