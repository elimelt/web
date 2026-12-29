import assert from "node:assert/strict";
import { test } from "node:test";
import { BLOCKS, REPEATS, block, dataBits, limit, tooMany } from "./model.ts";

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

test("the text's numbers", () => {
  assert.equal(Math.round(limit()), 919);
  assert.equal(Math.round(limit(0.5)), 0);
  assert.equal(Math.round(REPEATS[3].rate), 143);
  assert.ok(REPEATS[3].fails < 1e-6 && REPEATS[2].fails > 1e-6);
  assert.deepEqual(BLOCKS.map((b) => b.length), [63, 255, 1023, 4095]);
  assert.equal(block(63).t, 7);
  assert.equal(block(4095).t, 75);
  assert.ok(BLOCKS.every((b, i) => b.rate < limit() && b.fails < 1e-6 && (i === 0 || b.rate > BLOCKS[i - 1].rate)));
  assert.ok(BLOCKS[3].rate / REPEATS[3].rate > 5);
});
