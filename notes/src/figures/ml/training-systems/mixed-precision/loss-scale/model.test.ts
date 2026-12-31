import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { ACTIVATIONS, WEIGHTS } from "./data.ts";
import { FIRST, MOST, TOTAL, fate, split } from "./model.ts";
import { bars, key, render, share, verdict } from "./render.ts";

const RESULTS = new URL("../../../../../../content/ml/training-systems/mixed-precision-experiments/results.txt", import.meta.url);

test("the counts are those of the recorded run", () => {
  const lines = readFileSync(RESULTS, "utf8").split("\n").filter((l) => l.startsWith("sizes of"));
  const read = (l: string) => l.split(":")[1].trim().split(" ").map(Number);
  assert.deepEqual(read(lines[0]), ACTIVATIONS);
  assert.deepEqual(read(lines[1]), WEIGHTS);
});

test("fates change where FP16's range does", () => {
  assert.deepEqual([-26, -25, -15, -14, 15, 16].map(fate), ["zero", "short", "short", "full", "full", "over"]);
});

test("the shares the page gives", () => {
  const p = (k: number, f: "zero" | "short") => ((100 * split(k)[f]) / TOTAL).toFixed(1);
  assert.equal(TOTAL, 339712);
  assert.equal(p(0, "zero"), "3.7");
  assert.equal(p(0, "short"), "34.9");
  assert.equal(p(16, "zero"), "0.3");
  assert.equal(p(16, "short"), "1.5");
  assert.equal(split(19).over, 0);
  assert.equal(split(20).over, 2);
});

test("no gradient is lost from the count, and nothing prints badly", () => {
  for (let k = 0; k <= MOST; k++) {
    const s = split(k);
    assert.equal(s.zero + s.short + s.full + s.over, TOTAL);
    assert.doesNotMatch(bars(k) + key(k) + verdict(k), /NaN|undefined|="-/);
  }
  assert.equal(share(0), "0");
  assert.equal(share(1), "under 0.1%");
  assert.match(render(), /65,536/);
  assert.ok(FIRST < -25);
});
