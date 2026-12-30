import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { rounds } from "./data.ts";

const dir = new URL("../../../../../../content/algorithms/foundations/hash-tables-experiments/", import.meta.url);

test("the rerun gives the recorded summary, and the numbers in the text", () => {
  const mine = rounds(readFileSync(new URL("churn-tombstones.csv", dir), "utf8"));
  const old = JSON.parse(readFileSync(new URL("summary.json", dir), "utf8")).churn["lp-tomb@0.500"].series;
  for (const r of mine) {
    const was = old.find((s: { ops: number }) => s.ops === r.rounds);
    assert.ok(Math.abs(was.miss - r.miss) < 0.001 && Math.abs(was.tomb - r.marks) < 0.001, `${r.rounds}`);
  }
  assert.deepEqual(mine.map((r) => Math.round(r.miss * 10) / 10), [2.5, 17.2, 85.6, 467.9]);
  assert.ok(mine[3].blank > 0.002 && mine[3].blank < 0.0025);
});
