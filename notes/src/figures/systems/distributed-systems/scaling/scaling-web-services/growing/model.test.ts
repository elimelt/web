import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { test } from "node:test";
import { added, cached, DATABASE_READS, lost, moved, ms, split, trips } from "./model.ts";

const hash = (s: string): number => createHash("sha1").update(s).digest().readUInt32BE(0);
const near = (a: number, b: number, share = 0.03) => assert.ok(Math.abs(a - b) <= share * b, `${a} is not near ${b}`);

/** Throws reads at real tables: keys cached where the old placement put them, looked up where the new one says. */
function count(before: (k: string) => number, after: (k: string) => number, up = (_: number) => true): number {
  const keys = 60_000;
  let toStorage = 0;
  for (let i = 0; i < keys; i++) {
    const k = `trail:${i}`;
    const kept = hash(`cold ${k}`) % 100 >= 5; // 5% of reads ask for something no cache holds
    const s = after(k);
    if (!(kept && up(s) && before(k) === s)) toStorage++;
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
  assert.equal(Math.round(lost(20_000, 4).database), 57_500);
  assert.equal(Math.round(added(20_000, 4, moved.modulo(4)).database), 162_000);
  assert.equal(Math.round(added(20_000, 4, moved.consistent(4), true).database), 48_000);
  assert.deepEqual(trips.map(ms), [240, 830, 110, 30]);
  // twenty smaller cache servers: one lost, one added
  assert.equal(Math.round(lost(20_000, 20).database), 19_500);
  assert.equal(Math.round(added(20_000, 20, moved.consistent(20), true).database), 19_048);
  assert.ok(lost(20_000, 18).database > DATABASE_READS);
  // 99% against 95% hits: a fifth of the misses
  assert.equal(Math.round((1 - 0.95) / (1 - 0.99)), 5);
  assert.equal(Math.round(100 * (1 - 0.99 ** 100)), 63);
});

test("agrees with reads thrown one by one", () => {
  near(count(mod(4), mod(4)), cached(20_000, 4).database);
  near(count(mod(4), mod(4), (s) => s !== 3), lost(20_000, 4).database);
  near(count(mod(4), mod(5)), added(20_000, 4, moved.modulo(4)).database);
  near(count(ring(4), ring(5)), added(20_000, 4, moved.consistent(4), true).database, 0.12);
});

test("mod 4 and mod 5 agree on 4 hash values of 20", () => {
  const same = Array.from({ length: 20 }, (_, h) => h).filter((h) => h % 4 === h % 5).length;
  assert.equal(1 - same / 20, moved.modulo(4));
});
