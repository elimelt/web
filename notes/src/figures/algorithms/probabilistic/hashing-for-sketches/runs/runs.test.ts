import assert from "node:assert/strict";
import { test } from "node:test";
import data from "./data.json" with { type: "json" };
import { families, scatter } from "./render.ts";

const median = (v: number[]) => [...v].sort((a, b) => a - b).slice(99, 101).reduce((s, x) => s + x / 2, 0);
const mean = (v: number[]) => v.reduce((s, x) => s + x, 0) / v.length;

test("numbers the text takes from the recorded runs", () => {
  const { ms, mas, fmix, tab, poly4 } = data.families;
  assert.equal(median(ms.hll).toFixed(2), "1.55");
  assert.equal(Math.min(...ms.hll), 0.006);
  assert.equal(Math.max(...ms.hll), 2.013);
  assert.equal(median(mas.hll).toFixed(2), "1.47");
  assert.equal(mean(ms.cm).toFixed(3), "1.000");
  assert.equal(ms.cm.filter((x) => x < 1).length, 193);
  assert.equal(Math.max(...ms.cm), 1.692);
  for (const f of [fmix, tab, poly4]) {
    assert.ok(f.hll.every((x) => Math.abs(x - 1) < 0.028));
    assert.ok(f.cm.every((x) => x <= 1.002));
  }
});

test("the drawings hold every run", () => {
  assert.equal(scatter().match(/<circle/g)!.length, 200);
  assert.equal(families().match(/M[\d.]+ 0V10/g)!.length, 5 * 2 * 201);
});
