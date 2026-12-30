import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { run } from "./model.ts";
import { SIZES, WINDOW, done, taken } from "./render.ts";

const ref = JSON.parse(readFileSync(new URL("../../../../../../../content/systems/scheduling/2-parallel-and-multiprocessor/multiprocessor-scheduling-experiments/turns.json", import.meta.url), "utf8")) as { company: [number, number][] };

test("the slowdown agrees with turns.py on every number of CPUs", () => {
  assert.deepEqual(ref.company.map(([n]) => n), SIZES);
  for (const [cpus, slower] of ref.company) {
    const long = WINDOW * 10;
    assert.equal(run(cpus, long, false).steps / run(cpus, long, true).steps, slower);
  }
});

test("what the figure says", () => {
  assert.deepEqual(SIZES.map(taken), ["25%", "13%", "6.3%", "3.1%"]);
  assert.deepEqual(SIZES.map(done), Array(4).fill("12 of 24"));
});

test("the share taken is the area drawn, and nobody works while the other thread holds its CPU", () => {
  for (const cpus of SIZES) {
    const { blocks } = run(cpus, WINDOW, true);
    const other = blocks.filter((b) => b.who === "other");
    const area = other.reduce((sum, b) => sum + b.to - b.from, 0);
    assert.equal(area / (cpus * WINDOW), 0.5 / cpus);
    for (const b of blocks) if (b.who === "program") for (const o of other) assert.ok(b.to <= o.from + 20 || b.from >= o.to, "at most the step under way");
  }
});
