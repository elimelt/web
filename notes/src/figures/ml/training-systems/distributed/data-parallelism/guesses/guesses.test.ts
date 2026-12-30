import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { guesses } from "./guesses.ts";

const r = JSON.parse(readFileSync("content/ml/training-systems/distributed/data-parallelism/results-mini.json", "utf8"));

test("what is called the same is the same to rounding, and the rest is not", () => {
  const e = r.changes;
  for (const k of ["ln", "average_then_clip", "contrastive_gathered", "microbatches_by_total"]) assert.ok(e[k] < 1e-14, k);
  for (const k of ["bn", "contrastive", "clip_then_average", "microbatches_each_averaged"]) assert.ok(e[k] > 0.3, k);
  assert.ok(e.norms.every((n: number) => n > e.clip_threshold && Math.abs(n / e.norm_of_average - 2) < 0.2));
  assert.deepEqual(guesses(e).map((g) => g.verdict.match(/\d+/)?.[0] ?? ""), ["", "42", "36", "51", "", ""]);
  assert.equal(r.bits_equal_after_1000_steps, true);
  assert.ok(r.equal[1] < 1e-14 && r.unequal.step_fixed < 1e-14);
  assert.equal(Math.round(r.unequal.step * 100), 23);
});
