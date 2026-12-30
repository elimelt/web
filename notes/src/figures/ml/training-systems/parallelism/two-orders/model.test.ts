import assert from "node:assert/strict";
import { test } from "node:test";
import { readFileSync } from "node:fs";
import { run, type Order } from "./model.ts";

interface Fixture { kind: string; p: number; m: number; makespan: number; peak: number[]; ops: string[] }
const file = new URL("../../../../../../content/ml/training-systems/parallelism/pipeline-fixtures.json", import.meta.url);
const fixtures = (JSON.parse(readFileSync(file, "utf8")) as Fixture[]).filter((f) => f.kind !== "interleaved");

test("every start agrees with the event-driven simulator in Python", () => {
  assert.ok(fixtures.length > 100);
  for (const f of fixtures) {
    const r = run(f.kind as Order, f.p, f.m);
    assert.equal(r.end, f.makespan);
    assert.deepEqual(r.held, f.peak);
    f.ops.forEach((ops, i) => {
      const mine = r.work.filter((w) => w.stage === i).map((w) => `${w.phase}${w.microbatch}.0@${w.start}`);
      assert.equal(mine.join(" "), ops, `${f.kind} p ${f.p} m ${f.m} stage ${i}`);
    });
  }
});

test("the step takes (m + p - 1) forward and backward passes in both orders", () => {
  for (const order of ["gpipe", "1f1b"] as const) for (let p = 1; p < 9; p++) for (let m = 1; m < 20; m++) assert.equal(run(order, p, m).end, 3 * (m + p - 1));
});
