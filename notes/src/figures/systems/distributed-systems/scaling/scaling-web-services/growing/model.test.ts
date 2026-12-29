import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { test } from "node:test";
import { cached, DATABASE_READS, lost, movedShare, ms, split, trips } from "./model.ts";

const hash = (s: string): number => createHash("sha1").update(s).digest().readUInt32BE(0);
const near = (a: number, b: number, share = 0.03) => assert.ok(Math.abs(a - b) <= share * b, `${a} is not near ${b}`);

/** Throws reads at real tables: keys cached where the old placement put them, looked up where the new one says. */
function count(before: (k: string) => number, after: (k: string) => number): number {
  const keys = 60_000;
  let toStorage = 0;
  for (let i = 0; i < keys; i++) {
    const k = `trail:${i}`;
    const kept = hash(`cold ${k}`) % 100 >= 5; // 5% of reads ask for something no cache holds
    const s = after(k);
    if (!(kept && before(k) === s)) toStorage++;
  }
  return (toStorage / keys) * 200_000; // as reads per second at 20,000 pages/s
}
const mod = (n: number) => (k: string) => hash(k) % n;
function ring(n: number) {
  const points = Array.from({ length: n }, (_, s) => Array.from({ length: 400 }, (_, v) => [hash(`${s}/${v}`), s])).flat().sort((a, b) => a[0] - b[0]);
  return (k: string) => {
    const h = hash(k);
    let lo = 0, hi = points.length;
    while (lo < hi) { const m = (lo + hi) >> 1; if (points[m][0] < h) lo = m + 1; else hi = m; }
    return points[lo % points.length][1];
  };
}

test("numbers printed in the note", () => {
  assert.equal(split(500).frontEnds, 1);
  assert.equal(split(2000).database, DATABASE_READS);
  assert.equal(split(2000).frontEnds, 4);
  const c = cached(20_000, 4);
  assert.equal(c.frontEnds, 40);
  assert.equal(c.reads, 200_000);
  assert.equal(Math.round(c.database), 10_000);
  assert.deepEqual(trips.map(ms), [240, 830, 110, 30]);
  // one of four servers lost, then one added to four, by both placements
  const db = (l: { database: number }) => Math.round(l.database);
  assert.equal(db(lost(20_000, 4)), 57_500);
  assert.equal(db(cached(20_000, 3, movedShare.modulo(3))), 152_500);
  assert.equal(db(cached(20_000, 5, movedShare.consistent(4))), 48_000);
  assert.equal(db(cached(20_000, 5, movedShare.modulo(4))), 162_000);
  // the table: one lost, two lost
  assert.deepEqual([4, 20, 40].map((n) => [db(lost(20_000, n)), db(lost(20_000, n, 2))]), [[57_500, 105_000], [19_500, 29_000], [14_750, 19_500]]);
  // a lost server with twice the average share of the reads is like two average ones
  assert.equal(Math.round(200_000 * (2 / 40 + (1 - 2 / 40) * 0.05)), 19_500);
  // a cache with nothing in it passes every read on
  assert.equal(db(cached(20_000, 40, 1)), 200_000);
  // 99% against 95% hits: a fifth of the misses
  assert.equal(Math.round((1 - 0.95) / (1 - 0.99)), 5);
  assert.equal(Math.round(100 * (1 - 0.99 ** 100)), 63);
});

test("agrees with reads thrown one by one", () => {
  near(count(mod(4), mod(4)), cached(20_000, 4).database);
  near(count(ring(4), ring(3)), lost(20_000, 4).database, 0.12);
  near(count(mod(4), mod(3)), cached(20_000, 3, movedShare.modulo(3)).database);
  near(count(mod(4), mod(5)), cached(20_000, 5, movedShare.modulo(4)).database);
  near(count(ring(4), ring(5)), cached(20_000, 5, movedShare.consistent(4)).database, 0.12);
  near(count(ring(40), ring(39)), lost(20_000, 40).database, 0.12);
  near(count(ring(40), ring(38)), lost(20_000, 40, 2).database, 0.12);
});

test("mod n and mod n + 1 agree on one value in n + 1", () => {
  for (const n of [3, 4]) {
    const all = n * (n + 1);
    const same = Array.from({ length: all }, (_, h) => h).filter((h) => h % n === h % (n + 1)).length;
    assert.equal(1 - same / all, movedShare.modulo(n));
  }
});
