import assert from "node:assert/strict";
import { test } from "node:test";
import { END, REQUESTS, STATES, WINDOW, levels, place, sums, type Request } from "./model.ts";

/** A repeatable stream of whole numbers below n. */
function dice(seed: number): (n: number) => number {
  let x = seed;
  return (n) => {
    x = (x * 48271) % 2147483647;
    return x % n;
  };
}

// The law at one remove: hand out squares on a grid and count them both ways.
test("rows and columns count the same squares, whatever is dragged where", () => {
  const roll = dice(7);
  let rs: Request[] = REQUESTS;
  for (let k = 0; k < 5000; k++) {
    const i = roll(rs.length);
    const next = roll(2) ? place(rs[i], roll(40) - 5, rs[i].stay) : place(rs[i], rs[i].start, roll(30));
    rs = rs.map((r, j) => (j === i ? next : r));
    const grid = Array.from({ length: rs.length }, () => new Array<number>(END).fill(0));
    rs.forEach((r, j) => {
      assert.ok(r.start >= 0 && r.start < WINDOW && r.stay >= 1 && r.start + r.stay <= END, JSON.stringify(r));
      grid[j].fill(1, r.start, r.start + r.stay);
    });
    const s = sums(rs);
    const total = grid.flat().reduce((a, v) => a + v, 0);
    assert.equal(s.rows, total);
    assert.equal(s.columns + s.after, total);
    assert.ok(Math.abs(s.mean * WINDOW - (s.stay * rs.length - s.after)) < 1e-9);
  }
});

test("fallen squares fill each column from the ground without gaps", () => {
  for (const { rs } of [{ rs: REQUESTS }, ...Object.values(STATES)]) {
    const up = levels(rs);
    for (let t = 0; t < END; t++) {
      const at = rs.flatMap((r, i) => (t >= r.start && t < r.start + r.stay ? [up[i][t - r.start]] : [])).sort((a, b) => a - b);
      assert.deepEqual(at, at.map((_, k) => k));
    }
  }
});

test("the text's numbers", () => {
  const s = sums(REQUESTS);
  assert.deepEqual([s.rows, s.columns, s.stay, s.mean, s.peak], [36, 36, 4.5, 1.8, 3]);
  const b = sums(STATES.burst.rs);
  assert.deepEqual([b.columns, b.mean, b.peak], [36, 1.8, 8]);
  const l = sums(STATES.late.rs);
  assert.deepEqual([l.rows, l.columns, l.after], [36, 33, 3]);
});
