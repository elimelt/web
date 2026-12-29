import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

const dir = new URL("../../../../../../content/algorithms/foundations/hash-tables-experiments/", import.meta.url);
const rows = readFileSync(new URL("fill-7-8.csv", dir), "utf8").trim().split("\n").slice(1).map((l) => l.split(","));
const mean = (scheme: string, metric: string) => {
  const mine = rows.filter((r) => r[0] === scheme && r[4] === metric).map((r) => Number(r[5]));
  assert.equal(mine.length, 5);
  return mine.reduce((a, b) => a + b, 0) / 5;
};

test("the counts at 7/8 full are those in the text and the table", () => {
  assert.equal(Math.round(mean("lp", "miss_mean")), 33);
  assert.equal(Math.round(mean("rh", "miss_mean")), 5);
  assert.equal(mean("sw", "miss_groups").toFixed(1), "2.0");
  assert.equal(mean("sw", "miss_cmps").toFixed(1), "0.2");
  assert.equal(mean("chain", "miss_mean").toFixed(1), "0.9");
  assert.equal(Math.round(mean("dh", "miss_mean")), 8);
  assert.equal(Math.round(mean("qp", "miss_mean")), 10);
  assert.equal((mean("lp", "succ_mean") - 1).toFixed(1), "3.5");
  assert.equal(mean("lp", "succ_mean"), mean("rh", "succ_mean"));
  assert.equal(Math.round(mean("lp", "succ_max") / 100), 7);
  assert.equal(Math.round(mean("rh", "succ_max")), 40);
  // Knuth's formula for the same load.
  assert.ok(Math.abs(mean("lp", "miss_mean") - (1 + 64) / 2) < 0.5);
});
