import assert from "node:assert/strict";
import { test } from "node:test";
import { BLOCKS, MESSAGE, REPEATS, block, dataBits, limit, tooMany, uncertainty } from "./model.ts";

/** The same tail with whole numbers: p = 1/100, so everything is over 100^n. */
function exactly(n: number, t: number): number {
  let sum = 0n, ways = 1n;
  for (let i = 0; i <= n; i++) {
    if (i > t) sum += ways * 99n ** BigInt(n - i);
    ways = (ways * BigInt(n - i)) / BigInt(i + 1);
  }
  return Number((sum * 10n ** 30n) / 100n ** BigInt(n)) / 1e30;
}

test("the chance of too many errors is exact", () => {
  for (const [n, t] of [[3, 1], [5, 2], [7, 3], [63, 7], [255, 13], [1023, 29]]) {
    const x = exactly(n, t);
    assert.ok(Math.abs(tooMany(n, t) - x) < 1e-9 * x, `${n} ${t}`);
  }
});

test("BCH sizes from the published tables", () => {
  for (const [n, k, t] of [[15, 7, 2], [15, 5, 3], [31, 16, 3], [63, 45, 3], [63, 24, 7], [127, 64, 10], [255, 191, 8], [255, 131, 18]]) assert.equal(dataBits(n, t), k);
});

test("both ways are judged by the same message", () => {
  // Played out: 1,000 bits in three copies, a majority vote on each.
  let seed = 1948, damaged = 0;
  const next = () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let x = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x;
    return ((x ^ (x >>> 14)) >>> 0) / 2 ** 32;
  };
  for (let run = 0; run < 4000; run++) {
    let bad = false;
    for (let i = 0; i < MESSAGE; i++) if (+(next() < 0.01) + +(next() < 0.01) + +(next() < 0.01) > 1) bad = true;
    if (bad) damaged++;
  }
  assert.ok(Math.abs(damaged / 4000 - REPEATS[1].damaged) < 0.025, `${damaged / 4000} ${REPEATS[1].damaged}`);
  for (const w of [REPEATS[3], ...BLOCKS]) assert.ok(w.damaged < 1e-6);
  // A block of 63 holds 18 bits of data, so a message takes 56 of them.
  assert.ok(Math.abs(BLOCKS[0].damaged / (56 * tooMany(63, 8)) - 1) < 1e-3);
});

test("the text's numbers", () => {
  assert.equal(Math.round(limit()), 919);
  assert.equal(uncertainty(0.01).toFixed(3), "0.081");
  assert.equal(Math.round(limit(0.5)), 0);
  assert.equal(REPEATS[3].length, 11);
  assert.equal(Math.round(REPEATS[3].rate), 91);
  assert.deepEqual(BLOCKS.map((b) => b.length), [63, 255, 1023, 4095]);
  assert.equal(block(63).t, 8);
  assert.equal(block(4095).t, 75);
  assert.equal(Math.round(BLOCKS[3].rate), 788);
  assert.ok(BLOCKS.every((b, i) => b.rate < limit() && (i === 0 || b.rate > BLOCKS[i - 1].rate)));
});
