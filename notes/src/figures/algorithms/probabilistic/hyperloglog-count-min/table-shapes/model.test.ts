import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { LARGEST, PAGES, SHAPES, TABLES, VIEWS, across, met, piles } from "./model.ts";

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
    near(over[PAGES >> 1], s.typical, 0.03);
    // Another draw of hashes: its worst page is like that of one of the 20 tables.
    const worst = over[PAGES - 1];
    assert.ok(s.worst.some((w) => Math.abs(worst / w - 1) < 0.2), `${s.rows} rows: worst ${worst}`);
  }
});

test("what the note says about the shapes", () => {
  for (let i = 1; i < SHAPES.length; i++) assert.ok(SHAPES[i].typical > 1.9 * SHAPES[i - 1].typical);
  assert.deepEqual(SHAPES.map(met), [20, 7, 0, 0, 0]);
  // Pages that meet the Main Page in all rows, on average: 330, a third, one table in 800,000.
  const meet = SHAPES.map((s) => PAGES / s.width ** s.rows);
  assert.ok(Math.abs(meet[0] - 335) < 1 && Math.abs(meet[1] - 0.327) < 0.001 && Math.abs(1 / meet[2] - 802_000) < 1000);
  // Two rows: a gap between the tables where that happened and the others.
  const two = SHAPES[1].worst;
  assert.ok(two[12] < 24_000 && two[13] > LARGEST && two[19] < LARGEST + 2_000);
  assert.ok(SHAPES[2].worst[0] > 4_700 && SHAPES[2].worst[19] < 7_800);
  assert.ok(SHAPES[3].worst[0] > 7_000 && SHAPES[4].worst[0] > 13_000);
  // Four rows, all 20 tables: no answer beyond e N / w.
  assert.equal(SHAPES[2].over, 0);
});

test("the drawing: every table has a ring, and all is on the axis", () => {
  for (const s of SHAPES) {
    assert.equal(piles(s.worst).reduce((sum, p) => sum + p.size, 0), TABLES);
    assert.ok(across(s.typical) > 5 && across(s.worst.at(-1)!) < 95);
  }
});
