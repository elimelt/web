import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { parse, run, sensible } from "./model.ts";

const recorded = JSON.parse(readFileSync(new URL("../../../../../../../content/systems/operating-systems/memory/page-fault-experiments/step_faults_results.json", import.meta.url), "utf8"));
const faults = (p: string, pages = 8) => run(parse(p), pages).map((r) => r.faults);

test("every recorded program faults on the kernel as often as in the model", () => {
  const programs = Object.entries<number[]>(recorded.runs);
  assert.ok(programs.length > 500);
  for (const [p, real] of programs) {
    const model = faults(p, recorded.pages);
    assert.equal(model.length, real.length);
    // The process's own stack and data pages add one or two.
    model.forEach((n, i) => assert.ok(real[i] >= n && real[i] - n <= 2, `${p} step ${i}: kernel ${real[i]}, model ${n}`));
  }
});

test("the text's counts", () => {
  assert.deepEqual(faults("rawa"), [8, 8]);
  assert.deepEqual(faults("wara"), [8, 0]);
  assert.deepEqual(faults("wafxFxwa"), [8, 0, 0, 8]);
  const back = run(parse("wafxFxwa"), 8);
  assert.ok(back[3].parent.every((c) => c.fault === "unlock"));
  assert.equal(back[3].frames, 8);
  const both = run(parse("wafxWawa"), 8);
  assert.deepEqual(both.map((r) => r.faults), [8, 0, 8, 8]);
  assert.ok(both[2].child!.every((c) => c.fault === "copy") && both[3].parent.every((c) => c.fault === "unlock"));
});

test("a child's steps go when its fork goes", () => {
  assert.deepEqual(sensible(parse("waWaFxra")), parse("wara"));
  assert.deepEqual(sensible(parse("fxfxFxFx")), parse("fxFx"));
});
