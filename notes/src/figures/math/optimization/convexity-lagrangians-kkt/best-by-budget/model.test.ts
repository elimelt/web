import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { CURVES, PRICES, bestJobs, bestPower, line, parse, type Kind } from "./model.ts";
import { moving, reading, render } from "./render.ts";

// Written by check_numbers.py with general solvers.
const ref = JSON.parse(readFileSync(new URL("../../../../../../content/math/optimization/convexity-lagrangians-kkt-experiments/reference.json", import.meta.url), "utf8"));
const near = (a: number, b: number, tol = 1e-6) => assert.ok(Math.abs(a - b) <= tol, `${a} is not ${b}`);
const steps = (from: number, to: number, n = 200) => Array.from({ length: n + 1 }, (_, k) => from + ((to - from) * k) / n);
const kinds: Kind[] = ["power", "jobs"];

test("the best total for a budget agrees with the solver", () => {
  for (const [b, v] of Object.entries<number>(ref.budgets)) near(bestPower(Number(b)), v);
  assert.equal(bestPower(0), 0);
  assert.deepEqual([0, 0.59, 0.6, 1, 1.2, 3].map(bestJobs), [0, 0, 5, 5, 10, 10]);
});

test("no curve crosses the line of any price, and each line touches where power or time is bought", () => {
  for (const of of kinds)
    for (const price of steps(PRICES[of].min, PRICES[of].max)) {
      for (const b of steps(0, 4)) assert.ok(CURVES[of].best(b) <= line(of, price, b) + 1e-9, `${of} ${price} ${b}`);
      // At the fair price, a slider's rounding away, the jobs' line touches three corners.
      for (const b of CURVES[of].touches(price)) near(CURVES[of].best(b), line(of, price, b), 0.007);
    }
});

test("the lowest price draws the lowest line over the budget we have", () => {
  for (const of of kinds) {
    const low = CURVES[of].ceiling(PRICES[of].lowest);
    for (const price of steps(PRICES[of].min, PRICES[of].max, 1000)) assert.ok(CURVES[of].ceiling(price) >= low - 1e-9);
  }
  near(CURVES.power.ceiling(PRICES.power.lowest), ref.best.carried);
  near(CURVES.jobs.ceiling(PRICES.jobs.lowest), ref.jobs.lowest);
  assert.equal(bestJobs(1), ref.jobs.best);
});

test("the power curve never sags below its chords, and the staircase does", () => {
  const sags = (f: (b: number) => number) => steps(0, 3, 40).some((a) => steps(0, 3, 40).some((b) => f((a + b) / 2) < (f(a) + f(b)) / 2 - 1e-9));
  assert.equal(sags(bestPower), false);
  assert.equal(sags(bestJobs), true);
});

test("the drawing says what the text claims", () => {
  assert.match(reading("power", parse("power", "1.05")), /with 1\.00 unit .*bound is 1\.612, equal/);
  assert.match(reading("power", parse("power", "0.6")), /with 3\.00 units.*bound is 1\.952/);
  assert.match(reading("jobs", parse("jobs", "8.33")), /three corners.*bound is 8\.33, 3\.33 above/);
  assert.match(reading("jobs", 6), /both jobs.*bound is 8\.80/);
  assert.match(reading("jobs", 11), /no job.*bound is 11\.00, 6\.00 above/);
  assert.match(reading("jobs", PRICES.jobs.start), /bound is 8\.33, 3\.33 above/);
  for (const of of kinds) {
    assert.doesNotMatch(render(of), /NaN|undefined|Infinity/);
    for (const price of steps(PRICES[of].min, PRICES[of].max)) assert.doesNotMatch(moving(of, price), /NaN|undefined|Infinity/);
  }
});
