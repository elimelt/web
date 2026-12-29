import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { busy, cycles, work } from "./model.ts";

const rtl = readFileSync(new URL("../../../../../../content/hardware/computer-architecture/simd-vectors-gpus-accelerators-experiments/results/rtl.txt", import.meta.url), "utf8");
const sum = (x: number[]) => x.reduce((a, b) => a + b, 0);

test("as many busy cells in every cycle as the simulated grid", () => {
  const runs = [...rtl.matchAll(/busy cells: ([^\n]*)\nsystolic (\d+)x(\d+) K=(\d+) products=(\d+): (\d+) cycles, (\d+)% busy, sums=(\d+) wrong=0/g)];
  assert.equal(runs.length, 12);
  for (const [, series, M, N, K, R, T, share, sums] of runs) {
    const [m, n, k, r] = [M, N, K, R].map(Number);
    const mine = busy(m, n, k, r).map(sum);
    assert.equal(mine.length, Number(T));
    assert.equal(cycles(m, n, k, r), Number(T));
    if (!series.includes("not")) assert.deepEqual(mine, series.trim().split(/\s+/).map(Number));
    assert.equal(Math.round((100 * sum(mine)) / (m * n * mine.length)), Number(share));
    assert.equal(m * n * r, Number(sums));
  }
});

test("each cell does the K steps of each product in order and never two at once", () => {
  for (let i = 0; i < 3; i++)
    for (let j = 0; j < 3; j++) {
      const seen = Array.from({ length: 16 }, (_, t) => work(i, j, t, 4, 3)).filter((w) => w !== null);
      assert.deepEqual(seen.map((w) => w.q * 4 + w.k), Array.from({ length: 12 }, (_, x) => x));
    }
});
