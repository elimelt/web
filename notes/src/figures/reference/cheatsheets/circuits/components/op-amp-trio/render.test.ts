import assert from "node:assert/strict";
import { test } from "node:test";
import { solve } from "#lib/schematic.ts";
import { output, render } from "./render.ts";

const near = (a: number, b: number, by = 1e-6): void => assert.ok(Math.abs(a - b) < by, `${a} is not ${b}`);

test("a huge gain gives the textbook formulas", () => {
  near(output("inverting", 0.2), -2);
  near(output("plain", 0.2), 2.2);
  near(output("follower", 0.2), 0.2);
  // With the output held there, Kirchhoff puts the inverting input at 0 V.
  const at = (vin: number, vout: number): number =>
    solve([
      { id: "in", kind: "V", a: "i", b: "0", value: vin },
      { id: "out", kind: "V", a: "o", b: "0", value: vout },
      { id: "rin", kind: "R", a: "i", b: "n", value: 1e4 },
      { id: "rf", kind: "R", a: "n", b: "o", value: 1e5 },
    ]).at("n");
  near(at(0.2, -2), 0);
  // Stuck at −5 V with 1 V in, the inputs are 0.45 V apart.
  near(at(1, -5), 5 / 11);
  assert.doesNotMatch(render(), /NaN|undefined/);
});
