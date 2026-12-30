import assert from "node:assert/strict";
import { test } from "node:test";
import { PAIRS, SIDES, TOLERANCE, pairs, render } from "./render.ts";

test("each curve has area 1 and the mean that is written on it", () => {
  for (const s of SIDES) {
    let area = 0;
    let mean = 0;
    for (let x = 0.0005; x < 20; x += 0.001) {
      area += s.density(x) * 0.001;
      mean += x * s.density(x) * 0.001;
    }
    assert.ok(Math.abs(area - 1) < 1e-4 && Math.abs(mean - s.mean) < 1e-4, `${s.name} ${area} ${mean}`);
  }
});
test("the marked pairs average about what the curves say", () => {
  for (const s of SIDES) {
    const x = pairs.filter(([a, b]) => s.picks(a, b)).map(([a]) => a);
    const mean = x.reduce((a, b) => a + b, 0) / x.length;
    assert.ok(Math.abs(mean - s.mean) < 0.2, `${s.name}: ${x.length} pairs, mean ${mean}`);
  }
  const wide = pairs.filter(([a, b]) => SIDES[0].picks(a, b)).length / PAIRS;
  assert.ok(Math.abs(wide - (1 - Math.exp(-TOLERANCE))) < 0.03);
});
test("nothing drawn is broken", () => assert.doesNotMatch(render(), /NaN|Infinity|undefined/));
