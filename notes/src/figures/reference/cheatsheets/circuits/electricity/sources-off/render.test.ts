import assert from "node:assert/strict";
import { test } from "node:test";
import { render, seen, volts } from "./render.ts";

const near = (a: number, b: number): void => assert.ok(Math.abs(a - b) < 1e-9, `${a} is not ${b}`);
const beside = (a: number, b: number): number => (a * b) / (a + b);

test("dividers worked by hand give the same volts", () => {
  near(volts(9, 0), (9 * beside(2, 2)) / (1 + beside(2, 2)));
  near(volts(0, 5), (5 * beside(1, 2)) / (2 + beside(1, 2)));
  near(volts(9, 0) + volts(0, 5), volts(9, 5));
  near(volts(9, 5), 5.75);
  // Thevenin's pair, with the resistor put back.
  near(seen(), 2000 / 3);
  near((volts(9, 5, null) * 2000) / (2000 + seen()), 5.75);
  assert.doesNotMatch(render(), /NaN|undefined/);
  for (const v of ["4.5 V", "1.25 V", "7.67 V", "667 Ω"]) assert.ok(render().includes(v), v);
});
