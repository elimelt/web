import assert from "node:assert/strict";
import { test } from "node:test";
import { OHMS, PEAK, PERIOD, RMS, volts, watts } from "./model.ts";
import { render } from "./render.ts";

const N = 100_000;
const over = (f: (t: number) => number): number => Array.from({ length: N }, (_, i) => f(((i + 0.5) / N) * PERIOD)).reduce((a, b) => a + b) / N;
const near = (a: number, b: number): void => assert.ok(Math.abs(a - b) < 1e-3, `${a} is not ${b}`);

test("a 170 V peak heats like a steady 120 V, a 120 V peak half as much", () => {
  near(over(watts), RMS ** 2 / OHMS);
  near(over((t) => watts(t, RMS)), 720);
  assert.equal(Math.round(PEAK), 170);
  near(watts(0), 2880);
});

test("the tops above the average are as large as the gaps below it", () => {
  const above = over((t) => Math.max(0, watts(t) - 1440));
  const below = over((t) => Math.max(0, 1440 - watts(t)));
  near(above, below);
});

test("the voltage turns round and the heat does not", () => {
  near(volts(PERIOD / 2), -PEAK);
  near(watts(PERIOD / 2), watts(0));
  assert.doesNotMatch(render(), /NaN|undefined/);
});
