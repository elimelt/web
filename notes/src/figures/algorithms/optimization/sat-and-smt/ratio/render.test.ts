import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { RATIOS, SIZES, chart, render } from "./render.ts";

const data = JSON.parse(readFileSync(new URL("../../../../../../content/algorithms/optimization/sat-and-smt-experiments/random.json", import.meta.url), "utf8"));

test("the numbers drawn are the measured ones", () => {
  assert.deepEqual(RATIOS, data.ratios);
  for (const s of SIZES) assert.deepEqual({ satisfiable: s.satisfiable, conflicts: s.conflicts }, data.sizes[s.n]);
});

test("both drawings hold every point, inside the frame", () => {
  for (const [name, width] of [["wide", 620], ["narrow", 340]] as const) {
    const dots = [...chart(name, width).matchAll(/cx="([\d.]+)" cy="([\d.]+)"/g)];
    assert.equal(dots.length, 2 * SIZES.length * RATIOS.length);
    for (const [, x, y] of dots) assert.ok(+x >= 40 && +x <= width - 8 && +y >= 22 && +y <= 288);
  }
  assert.doesNotMatch(render(), /NaN|undefined/);
});
