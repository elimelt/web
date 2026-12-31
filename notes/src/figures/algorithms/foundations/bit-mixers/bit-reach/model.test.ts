import assert from "node:assert/strict";
import { test } from "node:test";
import { ALL, BITS, STEPS, flip, inputs, level, reach, spread, trace, type Word } from "./model.ts";
import { paths, summary } from "./render.ts";

const M = (1n << 64n) - 1n;
const big = ([h, l]: Word): bigint => (BigInt(h) << 32n) | BigInt(l);
const cell = (share: Float64Array, input: number, output: number) => share[input * BITS + output];

test("the five steps agree with 64-bit integers", () => {
  for (const x of [[0, 0], [0, 1], [2 ** 32 - 1, 2 ** 32 - 1], ...inputs(300)] as Word[]) {
    let z = big(x);
    const want = [
      (z ^= z >> 30n),
      (z = (z * 0xbf58476d1ce4e5b9n) & M),
      (z ^= z >> 27n),
      (z = (z * 0x94d049bb133111ebn) & M),
      (z ^= z >> 31n),
    ];
    assert.deepEqual(trace(x).map(big), want);
  }
});

test("the first output of SplitMix64 from seed 0", () => {
  assert.equal(big(trace([0x9e3779b9, 0x7f4a7c15])[4]), 0xe220a8397b1dcdafn);
});

test("flip changes the bit it names", () => {
  for (let i = 0; i < BITS; i++) assert.equal(big(flip([5, 9], i)) ^ big([5, 9]), 1n << BigInt(i));
});

test("products move a change only upwards, shifts only downwards", () => {
  const products = reach([false, true, false, true, false])[4];
  const shifts = reach([true, false, true, false, true])[4];
  for (let i = 0; i < BITS; i++)
    for (let j = 0; j < BITS; j++) {
      if (j < i) assert.equal(cell(products, i, j), 0);
      if (j > i) assert.equal(cell(shifts, i, j), 0);
      assert.ok([0, 5].includes(level(cell(shifts, i, j))));
    }
});

test("after all five steps every pair is near one half", () => {
  const shares = reach();
  assert.ok(shares[4].every((p) => level(p) === 3));
  assert.ok(Math.abs(spread(shares[4]) - 32) < 0.2);
  assert.match(summary(ALL, shares[4]), /every input bit flips every output bit/);
});

test("the paths cover the cells of their level, once", () => {
  const share = reach()[1];
  const area = paths(share).map((d) => [...d.matchAll(/h(\d+)/g)].reduce((a, m) => a + Number(m[1]), 0));
  for (let v = 1; v <= 5; v++) assert.equal(area[v - 1], share.filter((p) => level(p) === v).length);
});

test("a step left out changes nothing", () => {
  const t = trace([1, 2], STEPS.map(() => false));
  assert.deepEqual(t[4], [1, 2]);
});
