import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { arms, at, plain, seeds } from "./model.ts";

const DIR = new URL("../../../../../../content/ml/training-systems/peft-and-preference-optimization-experiments/dpo/results/", import.meta.url);
const runs = Array.from({ length: seeds }, (_, s) => JSON.parse(readFileSync(new URL(`seed${s}.json`, DIR), "utf8")));
const mean = (f: (r: any) => number): number => runs.reduce((n, r) => n + f(r), 0) / runs.length;

test("the drawn means are the recorded runs' means", () => {
  for (const [name, arm] of Object.entries(arms)) {
    arm.steps.forEach((s, i) => {
      const near = (a: number, f: (c: any) => number) => assert.ok(Math.abs(a - mean((r) => f(r.arms[name].checks[s]))) < 0.0051);
      near(arm.good[i][0], (c) => c.held[0]);
      near(arm.bad[i][0], (c) => c.held[1]);
      near(arm.happy[i][0], (c) => 100 * c.happy);
      near(arm.fit[i][0], (c) => c.fit);
    });
  }
});

test("the text's numbers", () => {
  const one = arms["1"];
  const floor = arms["0.1+floor"];
  const r = Math.round;
  assert.deepEqual([at(plain, "good", 120), at(plain, "bad", 120), at(one, "good", 120), at(floor, "good", 120)].map(r), [-93, -123, -6, -7]);
  assert.deepEqual([0, 20, 120].map((s) => r(at(plain, "happy", s))), [10, 80, 83]);
  assert.deepEqual([at(one, "happy", 120), at(floor, "happy", 120)].map(r), [68, 69]);
  // Probability of a typical token of the new stories under the starting model, in percent.
  assert.deepEqual([0, 20, 120].map((s) => r(100 * Math.exp(at(plain, "fit", s)))), [25, 12, 1]);
  assert.equal(r(100 * Math.exp(at(floor, "fit", 120))), 20);
  const last = plain.steps.length - 1;
  assert.deepEqual([r(plain.good_trained_on[last][0]), r(floor.good_trained_on[last][0])], [-76, 4]);
  assert.ok(plain.loss[last] < 0.01 && plain.loss[last - 1] < 0.01 && plain.loss[last - 2] > 0.01);
});
