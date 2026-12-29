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
  assert.deepEqual([at(plain, "fit", 10), at(one, "fit", 120), at(floor, "fit", 120)].map((v) => r(100 * Math.exp(v))), [18, 18, 20]);
  assert.deepEqual([at(plain, "happy", 10), at(plain, "good", 10)].map(r), [66, -7]);
  const last = plain.steps.length - 1;
  assert.deepEqual([r(plain.good_trained_on[last][0]), r(plain.bad_trained_on[last][0])], [-76, -143]);
});

test("the loss over whole sets of pairs, and the ties at the start, as the text gives them", () => {
  const read = (name: string) => readFileSync(new URL(`../${name}`, DIR), "utf8");
  const last = /^ +120 +([\d.]+) \[.*?\] +([\d.]+) \[.*?\] +([\d.]+) \[.*?\] +([\d.]+)/m.exec(read("heldloss.txt"))!.slice(1).map(Number);
  assert.equal(last[0].toFixed(2), "0.01");
  assert.equal(last[2].toFixed(2), "0.49");
  assert.ok(Math.abs(100 - last[3] - 20) < 2);
  const tied = (line: RegExp) => [...read("overlap.txt").matchAll(line)].reduce((n, m) => n + Number(m[1]), 0);
  assert.equal(tied(/^start.*temperature 0\.5,.*positive in (\d+) of 60/gm), 106);
  assert.equal(tied(/^step +0: positive in (\d+) of 60/gm), 30);
  assert.equal(tied(/^step +20: positive in (\d+) of 60/gm), 59);
});
