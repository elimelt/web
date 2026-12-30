import assert from "node:assert/strict";
import { test } from "node:test";
import { RUNS, mean, score } from "./render.ts";
import type { Mistake } from "./model.ts";

test("the text: scores after 30 passes and after five", () => {
  const at = (m: Mistake, e: number) => (RUNS[m].reduce((s, r) => s + r[e], 0) / RUNS[m].length / 4.5).toFixed(1);
  assert.deepEqual((["none", "mask", "transpose", "axis", "extra", "frozen", "random"] as Mistake[]).map((m) => mean(m).toFixed(1)), ["97.1", "96.3", "88.0", "97.0", "95.4", "93.4", "96.7"]);
  assert.ok(RUNS.none.every((r, i) => r[30] > RUNS.mask[i][30]), "the right line wins all ten");
  assert.ok((RUNS as Record<string, number[][]>).sum.every((r) => r[30] === 45), "without len(y)");
  assert.deepEqual([at("none", 5), at("extra", 5)], ["95.5", "83.8"]);
});

test("every run stays inside the chart, and 96% and 97% stand apart", () => {
  for (const m of Object.keys(RUNS) as Mistake[]) {
    const ys = [...score(m).matchAll(/,([\d.]+)(?=[ "])/g)].map((x) => Number(x[1]));
    assert.ok(ys.length >= 310 && Math.min(...ys) >= 8 && Math.max(...ys) <= 142, `${m} ${Math.min(...ys)} ${Math.max(...ys)}`);
  }
});
