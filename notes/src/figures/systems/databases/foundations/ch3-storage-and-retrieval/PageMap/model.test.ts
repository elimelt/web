import assert from "node:assert/strict";
import { test } from "node:test";
import { LEAVES, RECORD, STEPS, cost, touched } from "./model.ts";
import { COLS, dots } from "./render.ts";

// Expected distinct leaves for random updates: L (1 - (1 - 1/L)^n).
test("scattered updates touch as many leaves as chance says", () => {
  for (const n of STEPS) {
    const expected = LEAVES * (1 - (1 - 1 / LEAVES) ** n);
    const got = touched(n, "scattered").length;
    assert.ok(Math.abs(got - expected) <= 4 * Math.sqrt(Math.max(1, expected * (1 - expected / LEAVES))), `${n}: ${got} vs ${expected}`);
  }
});

// SQLite 3.54.1, results/summary.txt: write_bytes per byte of record updated. The map
// takes for granted that a commit fits in the cache. With 32 MiB the largest doesn't, and
// what SQLite passed to write() is more: see results-commit-cache.txt.
test("the ratio agrees with what SQLite wrote", () => {
  const measured: Record<number, number> = { 1: 70.35, 10: 70.35, 100: 70.26, 1000: 69.3, 10_000: 61.23, 100_000: 22.78 };
  for (const [n, m] of Object.entries(measured)) {
    const { ratio } = cost(+n, touched(+n, "scattered").length);
    assert.ok(Math.abs(ratio / m - 1) < 0.03, `${n}: ${ratio} vs ${m}`);
  }
});

test("neighbouring records share leaves", () => {
  assert.equal(touched(1, "together").length, 1);
  const p = touched(1000, "together");
  assert.ok(p.length === 34 || p.length === 35, String(p.length));
  assert.equal(p.at(-1)! - p[0], p.length - 1);
  assert.ok(cost(1000, p.length).ratio < 3);
});

test("one update of one record is one page twice and a header", () => {
  assert.equal(cost(1, 1).written, 8216);
  assert.equal(cost(1, 1).changed, RECORD);
});

test("the path covers each touched leaf once", () => {
  for (const n of [1, 1000, 100_000]) {
    const pages = touched(n, "scattered");
    let area = 0;
    for (const [, x, w] of dots(pages).matchAll(/M(\d+) \d+h(\d+)/g)) {
      area += +w;
      assert.ok(+x + +w <= COLS);
    }
    assert.equal(area, pages.length);
  }
});
