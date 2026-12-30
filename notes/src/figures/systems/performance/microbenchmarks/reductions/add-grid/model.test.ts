import assert from "node:assert/strict";
import { test } from "node:test";
import { ELEMENTS, SHAPES, cycles, fold, limit, schedule, type Shape } from "./model.ts";

/** Runs a schedule cycle by cycle on real numbers. */
function run(s: Shape, a: bigint[]): bigint {
  const adds = schedule(s, a.length);
  const part = Array<bigint>(s.sums * s.lanes).fill(0n);
  for (let c = 0; c < cycles(adds); c++) {
    const now = adds.filter((x) => x.cycle === c);
    assert.ok(now.length <= s.loads, "too many loads");
    assert.equal(new Set(now.map((x) => x.sum)).size, now.length, "two adds into one sum");
    for (const x of now) for (let l = 0; l < s.lanes; l++) part[x.sum * s.lanes + l] += a[x.first + l];
  }
  let left = part;
  for (const n of fold(s)) left = Array.from({ length: n }, (_, i) => left[i] + left[i + n]);
  assert.equal(left.length, 1);
  return left[0];
}

test("every schedule adds each element once and obeys the machine", () => {
  const a = Array.from({ length: ELEMENTS }, (_, i) => BigInt(3 ** (i % 20)) + BigInt(i));
  const want = a.reduce((x, y) => x + y);
  for (const s of SHAPES) assert.equal(run(s, a), want);
});

test("the lengths are those of the closed form", () => {
  for (const s of SHAPES) assert.equal(cycles(schedule(s, ELEMENTS)), Math.ceil(ELEMENTS / limit(s)));
  assert.deepEqual(SHAPES.map((s) => cycles(schedule(s, ELEMENTS))), [32, 11, 8, 3]);
  for (let sums = 1; sums <= 8; sums++) for (let loads = 1; loads <= 4; loads++) for (const lanes of [1, 4]) {
    const s = { sums, lanes, loads };
    assert.equal(cycles(schedule(s, 960)), Math.ceil(960 / limit(s)), JSON.stringify(s));
  }
});

test("limits the page prints", () => {
  assert.deepEqual(SHAPES.map((s) => limit(s)), [1, 3, 4, 12]);
  assert.equal(limit({ sums: 4, lanes: 8, loads: 2 }), 16);
  // double: two cycles an add, two adders. Three sums are too few, a fifth is no use.
  const d = (sums: number) => limit({ sums, lanes: 4, loads: 2 }, 2);
  assert.deepEqual([1, 3, 4, 5].map(d), [2, 6, 8, 8]);
});
