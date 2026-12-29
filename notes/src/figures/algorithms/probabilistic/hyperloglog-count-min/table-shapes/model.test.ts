import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { PAGES, SHAPES, VIEWS, across } from "./model.ts";

const file = new URL("../../../../../../content/algorithms/probabilistic/sketch-experiments/en13_counts.txt", import.meta.url);

/** xorshift32, so the hashes here are not those of shape.py. */
function random(seed: number): (below: number) => number {
  let x = seed;
  return (below) => {
    x ^= x << 13;
    x ^= x >>> 17;
    x ^= x << 5;
    return Math.floor(((x >>> 0) / 2 ** 32) * below);
  };
}

test("shape.json agrees with a second Count-Min, written here", () => {
  const views: number[] = [];
  for (const line of readFileSync(file, "utf8").trim().split("\n")) {
    const [v, pages] = line.split(" ").map(Number);
    for (let i = 0; i < pages; i++) views.push(v);
  }
  assert.equal(views.length, PAGES);
  assert.equal(views.reduce((a, b) => a + b), VIEWS);
  for (const s of SHAPES) {
    const next = random(20260304 + s.rows);
    const best = new Float64Array(views.length).fill(Infinity);
    for (let r = 0; r < s.rows; r++) {
      const cells = views.map(() => next(s.width));
      const table = new Float64Array(s.width);
      cells.forEach((c, i) => (table[c] += views[i]));
      cells.forEach((c, i) => (best[i] = Math.min(best[i], table[c])));
    }
    const over = best.map((b, i) => b - views[i]).sort();
    assert.ok(over[0] >= 0, "never too low");
    const near = (got: number, want: number, share: number) => assert.ok(Math.abs(got / want - 1) < share, `${s.rows} rows: ${got}, shape.json ${want}`);
    near(over[PAGES >> 1], s.median, 0.03);
    near(over[Math.floor(PAGES * 0.99)], s.p99, 0.08);
    // The worst of 1.4 million pages varies much more from hash to hash.
    if (s.rows !== 2) near(over[PAGES - 1], s.worst, 0.35);
  }
});

test("more rows: a worse typical answer and a better worst one", () => {
  for (let i = 1; i < SHAPES.length; i++) assert.ok(SHAPES[i].median > SHAPES[i - 1].median);
  assert.equal(Math.min(...SHAPES.map((s) => s.worst)), SHAPES[2].worst);
  for (const s of SHAPES) assert.ok(across(s.median) > 0 && across(s.worst) < 100);
});
