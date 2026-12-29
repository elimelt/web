import assert from "node:assert/strict";
import { test } from "node:test";
import { AMPS, OHMS, VOLTS, WATTS, phoneAmps, render, resistorAmps } from "./render.ts";

test("the numbers printed in the note and on the drawing", () => {
  const ma = (a: number): number => Math.round(a * 1e5) / 100;
  assert.deepEqual([ma(AMPS), Math.round(OHMS), Math.round(WATTS * 1e4) / 10], [7.55, 503, 28.7]);
  assert.deepEqual([ma(resistorAmps(3.4)), ma(phoneAmps(3.4))], [6.76, 8.44]);
  assert.doesNotMatch(render(), /NaN|undefined/);
});

test("at the crossing the two slopes are opposite", () => {
  const h = 1e-5;
  const slope = (f: (v: number) => number): number => (f(VOLTS + h) - f(VOLTS - h)) / (2 * h);
  assert.ok(Math.abs(slope(phoneAmps) + slope(resistorAmps)) < 1e-9);
});
