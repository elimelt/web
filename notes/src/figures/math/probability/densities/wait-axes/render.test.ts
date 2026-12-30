import assert from "node:assert/strict";
import { test } from "node:test";
import { AXES, render, tenths } from "./render.ts";

test("every part holds a tenth on both axes", () => {
  for (const a of AXES) for (let k = 0; k < 9; k++) {
    const from = a.at(Math.max(tenths[k], 1e-9));
    const wide = a.at(tenths[k + 1]) - from;
    let area = 0;
    for (let i = 0; i < 20000; i++) {
      const place = from + ((i + 0.5) / 20000) * wide;
      area += a.density(a.peak ? Math.exp(place) : place) * (wide / 20000);
    }
    assert.ok(Math.abs(area - 0.1) < 1e-4, `${a.name} ${k} ${area}`);
  }
});
test("the density is highest where the label says", () => {
  for (const a of AXES) for (let t = 0; t < 8; t += 0.01) assert.ok(a.density(t) <= a.density(a.peak) + 1e-12);
});
test("nothing drawn is broken", () => assert.doesNotMatch(render(), /NaN|Infinity|undefined/));
