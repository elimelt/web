import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { CUTS, MS, cell, piece, products } from "./model.ts";

const summary = JSON.parse(readFileSync(new URL("../../../../../../content/algorithms/design-techniques/divide-and-conquer-experiments/summary.json", import.meta.url), "utf8"));

test("times are the recorded medians", () => {
  const recorded: { cutoff: number; median: number }[] = summary.pure_python.cutoffs;
  assert.equal(recorded.length, CUTS + 1);
  for (const r of recorded) assert.equal(+(MS[Math.log2(2048 / r.cutoff)] / 1000).toFixed(7), +r.median.toFixed(7));
});

test("the picture keeps as large a share of the square as the recursion multiplies", () => {
  const count = (n: number, stop: number): number => (n <= stop ? n * n : 3 * count(n / 2, stop));
  for (let k = 0; k <= CUTS; k++) assert.equal(products(k), count(2048, piece(k)));
  for (let k = 0; k <= 7; k++) {
    let kept = 0;
    for (let r = 0; r < 2 ** k; r++) for (let c = 0; c < 2 ** k; c++) kept += Number(cell(r, c, k).kept);
    assert.equal(kept, 3 ** k);
  }
});

test("the text's numbers", () => {
  assert.equal(products(0), 4194304);
  assert.equal(products(11), 177147);
  assert.equal(MS.indexOf(Math.min(...MS)), 7);
  assert.equal(piece(7), 16);
  assert.equal(3 ** 9, 19683);
  assert.equal(piece(9), 4);
  // For five cuts time follows the products to within a tenth, and is 8% ahead of them after four.
  const ratio = (k: number) => MS[k] / MS[0] / (products(k) / products(0));
  for (let k = 0; k <= 5; k++) assert.ok(Math.abs(ratio(k) - 1) < 0.1);
  assert.equal(ratio(4).toFixed(2), "0.92");
  assert.ok(MS[7] / MS[0] - products(7) / products(0) > 0.04);
});
