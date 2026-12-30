// planner.ts against planner.py, a separate implementation, on the published
// configurations and a seeded grid. test_planner.py checks planner.py itself
// against simulations and counts.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { plan, type Axis } from "./planner.ts";

const fixtures = JSON.parse(readFileSync(new URL("../../../../../../../content/ml/training-systems/distributed/composing-parallelism/planner-fixtures.json", import.meta.url), "utf8"));

// The fixtures keep six significant digits.
const close = (got: number | null | undefined, want: number | null, tag: string) => {
  if (want === null) return assert.equal(got ?? null, null, tag);
  assert.ok(Math.abs(got! - want) <= 5e-6 * Math.abs(want) + 1e-12, `${tag}: got ${got}, want ${want}`);
};

test("every output matches planner.py", () => {
  assert.equal(fixtures.length, 94);
  for (const { name, cfg, out } of fixtures) {
    const r = plan(cfg);
    for (const k of ["ok", "dp", "microbatches", "memory_stage", "oom"] as const) assert.equal(r[k], out[k], `${name} ${k}`);
    assert.equal(r.errors.length, out.n_errors, `${name} errors`);
    for (const k of ["weights", "grads", "optimizer", "activations", "total"] as const) close(r.memory[k], out.memory[k], `${name} memory.${k}`);
    assert.deepEqual(Object.keys(r.comm).sort(), Object.keys(out.comm).sort(), name);
    for (const axis of Object.keys(out.comm) as Axis[]) {
      assert.equal(r.comm[axis]!.link, out.comm[axis].link, `${name} ${axis}`);
      for (const k of ["bytes", "time", "exposed"] as const) close(r.comm[axis]![k], out.comm[axis][k], `${name} ${axis}.${k}`);
    }
    for (const k of Object.keys(out.time) as (keyof typeof r.time)[]) close(r.time[k], out.time[k], `${name} time.${k}`);
    for (const k of ["mfu", "hfu", "tokens_per_s", "ep_comm_to_compute"] as const) close(r[k], out[k], `${name} ${k}`);
  }
});
