import assert from "node:assert/strict";
import { test } from "node:test";
import { CELL, PATHS, PERIOD, arrival, maxDelay, minDelay, render } from "./render.ts";

// The text's numbers, by hand: max(1+6, 4) + 1 = 8 ns, 125 MHz; min(1+2, 0.3) = 0.3 < 0.5.
test("worked example", () => {
  assert.equal(maxDelay + CELL.setup, 8);
  assert.equal(PERIOD, 8);
  assert.equal(1000 / PERIOD, 125);
  assert.equal(minDelay, 0.3);
  assert.ok(minDelay < CELL.hold);
  assert.deepEqual(PATHS.map(arrival), [7, 4, 3, 0.3]);
  assert.doesNotMatch(render(), /NaN/);
});
