import assert from "node:assert/strict";
import { test } from "node:test";
import { ALONE, BEST, CELLS, PAIRS, attacks, dark, free } from "./model.ts";

test("trying every set of cells: twelve is the most, in one way only, and most dead ends are smaller", () => {
  const n = CELLS.length;
  assert.equal(n, 20);
  // Knight moves counted by hand from offsets, not from attacks().
  const at = (i: number) => [Math.floor(CELLS[i] / 5), CELLS[i] % 5];
  const near = CELLS.map((_, i) => CELLS.reduce((m, _c, j) => {
    const [dr, dc] = [Math.abs(at(i)[0] - at(j)[0]), Math.abs(at(i)[1] - at(j)[1])];
    return (dr === 1 && dc === 2) || (dr === 2 && dc === 1) ? m | (1 << j) : m;
  }, 0));
  const full = 2 ** n - 1;
  const stuck = new Map<number, number>();
  const twelves: number[][] = [];
  for (let m = 1; m <= full; m++) {
    let covered = m;
    let size = 0;
    for (let x = m; x; x &= x - 1) {
      const i = 31 - Math.clz32(x & -x);
      if (near[i] & m) { size = -1; break; }
      covered |= near[i];
      size++;
    }
    if (size < 0) continue;
    assert.ok(size <= 12);
    if (covered === full) stuck.set(size, (stuck.get(size) ?? 0) + 1);
    if (size === 12) twelves.push(CELLS.filter((_, i) => (m >> i) & 1));
  }
  assert.deepEqual(twelves, [BEST]);
  assert.deepEqual([...stuck].sort((a, b) => a[0] - b[0]), [[4, 1], [5, 1], [7, 1], [8, 1], [9, 12], [10, 21], [11, 9], [12, 1]]);
});

test("the pairs attack, share no cell, and leave four alone", () => {
  for (const [p, q] of PAIRS) assert.ok(attacks(p, q));
  assert.equal(new Set(PAIRS.flat()).size, 16);
  assert.equal(PAIRS.length + ALONE.length, 12);
  for (const pair of PAIRS) assert.equal(pair.filter((c) => BEST.includes(c)).length, 1);
  for (const c of ALONE) assert.ok(BEST.includes(c));
});

test("ten on either colour leave every empty cell attacked", () => {
  for (const side of [true, false]) {
    const ten = CELLS.filter((c) => dark(c) === side);
    assert.equal(ten.length, 10);
    assert.deepEqual(free(ten), []);
  }
});

test("once the four cells in no pair are filled, the attacks leave no choice", () => {
  const set = new Set(ALONE);
  for (let grew = true; grew; ) {
    grew = false;
    for (const [p, q] of PAIRS) for (const [x, y] of [[p, q], [q, p]]) {
      if (!set.has(x) && [...set].some((k) => attacks(k, y))) { set.add(x); grew = true; }
    }
  }
  assert.deepEqual([...set].sort((a, b) => a - b), BEST);
});
