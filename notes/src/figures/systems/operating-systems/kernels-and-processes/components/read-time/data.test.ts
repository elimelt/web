import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { POINTS } from "./render.ts";

const FILE = new URL("../../../../../../../content/systems/operating-systems/kernels-and-processes/components-experiments/wall.jsonl", import.meta.url);
const median = (v: number[]): number => [...v].sort((a, b) => a - b)[v.length >> 1];

test("the drawn times are the medians of the recorded repetitions", () => {
  const runs = readFileSync(FILE, "utf8").trim().split("\n").map((l) => JSON.parse(l));
  assert.deepEqual([...new Set(runs.map((r) => r.bytes))], POINTS.map((p) => p.bytes));
  for (const p of POINTS)
    for (const where of ["kernel", "process"] as const) {
      const reps = runs.filter((r) => r.bytes === p.bytes && r.where === where).map((r) => r.median_ns);
      assert.equal(reps.length, 5);
      assert.equal(p[where], median(reps));
    }
});
