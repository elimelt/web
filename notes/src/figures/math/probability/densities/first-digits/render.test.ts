import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { SETS, STEPS, benford, shape, view, type Data } from "./render.ts";

const data = JSON.parse(readFileSync(new URL("../../../../../../content/math/probability/densities-experiments/digits.json", import.meta.url), "utf8")) as Data;

test("the counts are whole and the shares add up", () => {
  for (const { key } of SETS) {
    assert.equal(data[key].hist.reduce((a, b) => a + b, 0), data[key].n);
    assert.equal(data[key].shares.length, STEPS);
    for (const s of data[key].shares) assert.ok(Math.abs(s.reduce((a, b) => a + b, 0) - 1) < 1e-3);
  }
});
test("the blue area is close to the share that begins with 1", () => {
  // The bars don't end where the stripes do, so the two agree only roughly.
  for (const { key, top } of SETS) for (let k = 0; k <= STEPS; k++) {
    const gap = Math.abs(shape(data[key], k, top).area - data[key].shares[k % STEPS][0]);
    assert.ok(gap < (key === "sizes" ? 0.01 : 0.06), `${key} ${k} ${gap}`);
  }
});
test("Benford's shares add up to one, and nothing drawn is broken", () => {
  assert.ok(Math.abs([1, 2, 3, 4, 5, 6, 7, 8, 9].reduce((a, d) => a + benford(d), 0) - 1) < 1e-12);
  for (let k = 0; k <= STEPS; k++) assert.doesNotMatch(JSON.stringify(view(data, k)), /NaN|Infinity|undefined|null/);
});
