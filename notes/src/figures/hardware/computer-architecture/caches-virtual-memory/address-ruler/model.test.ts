import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { FIRST, L1, L2, bit, compare, field, flip } from "./model.ts";

test("the worked address: byte 40 of set 24, tag 0x403b", () => {
  assert.equal(field(FIRST, 0, 5), 40);
  assert.equal(field(FIRST, 6, 11), 24);
  assert.equal(field(FIRST, 12, 47), 0x403b);
});

test("every distance that is a multiple of 64, up to 1 MiB, by division", () => {
  for (let d = 0; d <= 1 << 20; d += 64) {
    const v = compare(FIRST, FIRST + d, "2m");
    // Two blocks share a set when they lie a whole number of ways' worth apart.
    assert.equal(v.l1[0] === v.l1[1], d % (64 * 64) === 0);
    assert.equal(v.l2Verdict === "same", d % (2048 * 64) === 0);
    const small = compare(FIRST, FIRST + d, "4k").l2Verdict;
    assert.equal(small, d % 4096 ? "different" : d === 0 ? "same" : "open");
  }
});

test("small pages: some choice of frames gives each answer left open", () => {
  // Give the two pages every pair of frame numbers below 64 and look at the sets.
  for (const d of [4096, 8192, 4160, 131072]) {
    const seen = new Set<boolean>();
    for (let f = 0; f < 64; f++)
      for (let g = 0; g < 64; g++) if (f !== g) seen.add(field(f * 4096 + (FIRST % 4096), 6, 16) === field(g * 4096 + ((FIRST + d) % 4096), 6, 16));
    const verdict = compare(FIRST, FIRST + d, "4k").l2Verdict;
    assert.equal(verdict === "open", seen.size === 2);
    if (verdict === "different") assert.deepEqual([...seen], [false]);
  }
});

test("flipping a bit changes that bit only", () => {
  for (let i = 0; i < 28; i++) {
    const b = flip(FIRST, i);
    for (let k = 0; k < 28; k++) assert.equal(bit(b, k) === bit(FIRST, k), k !== i);
  }
});

test("the measured chases leave a level exactly when the sets overflow", () => {
  const runs = JSON.parse(readFileSync(new URL("../../../../../../content/hardware/computer-architecture/caches-experiments/results.json", import.meta.url), "utf8")).stride_ns as Record<string, { median: number }>;
  let checked = 0;
  for (const [key, { median }] of Object.entries(runs)) {
    const [stride, n] = key.split(":").map(Number);
    const fits = (from: number, to: number, ways: number) => {
      const load = new Map<number, number>();
      for (let i = 0; i < n; i++) load.set(field(i * stride, from, to), (load.get(field(i * stride, from, to)) ?? 0) + 1);
      return Math.max(...load.values()) <= ways;
    };
    const level = fits(L1.from, L1.to, L1.ways) ? 1 : fits(L2.from, L2.to, L2.ways) ? 2 : 3;
    assert.equal(median < 2 ? 1 : median < 6 ? 2 : 3, level, `${n} blocks ${stride} B apart: ${median} ns`);
    checked++;
  }
  assert.ok(checked > 100);
});
