import assert from "node:assert/strict";
import { test } from "node:test";
import { N, closePairs, countBy, gaps, multiplied, randomPoints } from "./model.ts";
import { POINTS, landscape, START } from "./render.ts";

const near = (a: number, b: number, tol: number, what = "") => assert.ok(Math.abs(a - b) <= tol, `${what} ${a} is not within ${tol} of ${b}`);

/** The definition: walk right from many evenly spread places and average. */
function walk(points: number[], places = 20_000): number {
  let sum = 0;
  for (let j = 0; j < places; j++) {
    const s = (j + 0.5) / places;
    const next = points.find((p) => p >= s) ?? points[0] + 1;
    sum += next - s;
  }
  return places / sum;
}

test("the count agrees with walking from every place", () => {
  for (const pts of [multiplied(0.618), multiplied(0.625), multiplied(0.71), multiplied(0.5), randomPoints()]) near(countBy(pts), walk(pts), countBy(pts) * 0.003);
});

test("numbers printed in the text", () => {
  assert.equal(Math.round(countBy(multiplied(0.618))), 115);
  near(countBy(multiplied(0.625)), 16, 1e-9);
  assert.equal(new Set(multiplied(0.625).map((x) => x.toFixed(9))).size, 8);
  assert.equal(closePairs(0.5), 992);
  assert.equal(START, 0.618);
  assert.equal(Math.round(countBy(POINTS)), 71);
});

test("never more than twice, at most three different gaps", () => {
  for (let k = 500; k <= 1000; k++) {
    const pts = multiplied(k / 1000);
    assert.ok(countBy(pts) <= 2 * N + 1e-9);
    const distinct = gaps(pts).filter((g) => g > 1e-9).map((g) => Math.round(g * 1e9));
    assert.ok(new Set(distinct).size <= 3, `${k}`);
  }
});

test("shares of multipliers, and the pairs that average out", () => {
  const M = 100_000;
  const c: number[] = [], p: number[] = [];
  for (let j = 0; j < M; j++) {
    const a = 0.5 + ((j + Math.SQRT1_2) / M) * 0.5;
    c.push(countBy(multiplied(a)));
    p.push(closePairs(a));
  }
  const share = (f: (x: number) => boolean) => c.filter(f).length / M;
  near(share((x) => Math.abs(x / N - 1) <= 0.1), 0.07, 0.005);
  near(share((x) => x > 1.1 * N), 0.7, 0.01);
  near(share((x) => x < 0.9 * N), 0.23, 0.005);
  near(p.reduce((s, x) => s + x, 0) / M, 63, 0.1);
  p.sort((x, y) => x - y);
  assert.equal(p[M / 2], 45);
});

test("adding b moves every key and no gap", () => {
  const g = gaps(multiplied(0.618)).map((x) => x.toFixed(9)).sort();
  const moved = multiplied(0.618).map((x) => (x + 0.3) % 1).sort((x, y) => x - y);
  assert.deepEqual(gaps(moved).map((x) => x.toFixed(9)).sort(), g);
});

test("the drawn curve passes through the slider's values", () => {
  const pts = landscape();
  for (const a of [0.5, 0.618, 0.625, 0.75, 1]) near(pts.find(([x]) => Math.abs(x - a) < 1e-9)![1], countBy(multiplied(a)), 1e-9);
});
