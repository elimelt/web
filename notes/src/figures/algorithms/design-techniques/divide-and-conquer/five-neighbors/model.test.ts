import assert from "node:assert/strict";
import { test } from "node:test";
import { FULL, allowed, nearest, room, slide, type Pt } from "./model.ts";

const START: Pt[] = [{ x: -0.97, y: 0 }, { x: 0.45, y: 0.5 }];

const fits = (p: Pt[]): boolean => p.every((q, i) => allowed(q, p.filter((_, j) => j !== i)));

// Largest set of grid points in one side, pairwise at least M steps apart, by exhaustive search in whole numbers.
function most(M: number, rows: number): number {
  const grid = Array.from({ length: (M + 1) * rows }, (_, k) => [k % (M + 1), Math.floor(k / (M + 1))]);
  const grow = (from: number[][], size: number): number => {
    let best = size;
    from.forEach(([x, y], i) => {
      best = Math.max(best, grow(from.slice(i + 1).filter(([a, b]) => (a - x) ** 2 + (b - y) ** 2 >= M * M), size + 1));
    });
    return best;
  };
  return grow(grid, 0);
}

test("three points fit in a side lower than delta, and four only when it is delta high", () => {
  assert.equal(most(15, 15), 3); // heights 0..14 of 15: strictly below delta
  assert.equal(most(15, 16), 4); // heights 0..15: the four corners
});

test("both arrangements are legal, and the full one has no room left", () => {
  assert.ok(fits(START) && fits(FULL));
  assert.equal(FULL.length, 6);
  assert.equal(room(FULL).length, 0);
  // Removing points makes room again.
  for (let n = 1; n < FULL.length; n++) assert.ok(room(FULL.slice(0, n)).length > 0);
  assert.ok(room(START).length > 0);
  assert.ok(room(START).every((c) => c.x < 0)); // the middle of a side blocks all of it
});

test("random play never gets six above the lowest, and never leaves a point too close", () => {
  let seed = 1;
  const rand = () => ((seed = (seed * 48271) % 2147483647) / 2147483647);
  let best = 0;
  for (let game = 0; game < 300; game++) {
    const pts: Pt[] = [{ x: -rand() || -0.5, y: 0 }];
    for (let k = 0; k < 60; k++) {
      const i = Math.floor(rand() * (pts.length + 1));
      const others = pts.filter((_, j) => j !== i);
      const to = i === 0 ? slide(rand() * 2 - 1.5, others) : nearest({ x: rand() * 2.4 - 1.2, y: rand() * 1.2 - 0.1 }, others);
      if (to && (i < pts.length || allowed(to, pts))) pts[i] = to;
      assert.ok(fits(pts));
      best = Math.max(best, pts.length - 1);
    }
  }
  assert.equal(best, 5);
});

test("an empty list of corners means that no place on a fine grid is free", () => {
  for (const pts of [START, FULL, [START[0]], [START[0], { x: -0.3, y: 0.9 }]]) {
    for (let x = -1; x <= 1; x += 0.01) for (let y = 0; y < 0.999; y += 0.01) if (allowed({ x, y }, pts)) assert.ok(room(pts).some((c) => c.x >= 0 === x >= 0));
  }
});

test("no square of side delta/2 holds two points of the full arrangement", () => {
  const squares = FULL.map((p) => `${Math.floor(p.x * 2)},${Math.floor(p.y * 2)}`);
  assert.equal(new Set(squares).size, FULL.length);
});
