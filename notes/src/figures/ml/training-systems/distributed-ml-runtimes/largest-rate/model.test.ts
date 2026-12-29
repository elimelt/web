import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { RUNS, againstStep, limit, runShare, share } from "./model.ts";

/** Follows the delayed descent itself and says whether it settles. */
function settles(rate: number, late: number): boolean {
  const w = new Array<number>(late + 1).fill(1);
  for (let t = 0; t < 60000; t++) {
    w.push(w[w.length - 1] - rate * w[w.length - 1 - late]);
    if (Math.abs(w[w.length - 1]) > 1e6) return false;
  }
  return Math.max(...w.slice(-200).map(Math.abs)) < 0.5;
}

test("the curve is where delayed descent stops settling", () => {
  for (const late of [0, 1, 2, 3, 7, 15]) {
    assert.ok(settles(limit(late) * 0.99, late), `${late} below`);
    assert.ok(!settles(limit(late) * 1.01, late), `${late} above`);
  }
});

test("the marks are the recorded runs", () => {
  const file = new URL("../../../../../../content/ml/training-systems/distributed-ml-runtimes-experiments/stale-limit.json", import.meta.url);
  const rows = JSON.parse(readFileSync(file, "utf8")).filter((r: { learns: boolean }) => r.learns);
  assert.deepEqual(rows.map((r: { delay: number; rate: number }) => [r.delay, r.rate]), RUNS);
});

test("numbers in the text", () => {
  assert.equal(limit(0), 2);
  assert.equal(limit(3).toFixed(3), "0.445");
  assert.equal(Math.round(share(3) * 100), 22);
  assert.equal(Math.round(runShare(RUNS[3][1]) * 100), 25);
  assert.equal(Math.round(share(15) * 100), 5);
  assert.equal(Math.round(runShare(RUNS[7][1]) * 100), 5);
});

test("a late gradient against one of an averaged step", () => {
  assert.equal(Math.round(againstStep(4) * 100), 89);
  assert.equal(Math.round(againstStep(16) * 100), 81);
  assert.ok(Math.abs(againstStep(1e6) - Math.PI / 4) < 1e-6);
  for (let n = 2; n < 5000; n++) assert.ok(againstStep(n) > Math.PI / 4);
});

test("the dots are at most 36% above the curve", () => {
  for (const [late, rate] of RUNS) assert.ok(runShare(rate) / share(late) < 1.37, `${late}`);
});
