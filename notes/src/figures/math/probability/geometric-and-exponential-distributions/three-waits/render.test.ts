import assert from "node:assert/strict";
import { test } from "node:test";
import data from "../../../../../../content/math/probability/waiting-times-experiments/waits.json" with { type: "json" };
import { FAR, path, render, y } from "./render.ts";

test("each curve falls from all to few, and stays in the drawing", () => {
  for (const { curve } of [data.zeros, data.repeat, data.commits]) {
    assert.deepEqual(curve[0], [0, 1]);
    for (let i = 1; i < curve.length; i++) assert.ok(curve[i][0] >= curve[i - 1][0] && curve[i][1] < curve[i - 1][1]);
    for (const [, s] of curve) assert.ok(y(s) >= 0 && y(s) <= 100);
    assert.doesNotMatch(path(curve), /NaN|Infinity/);
  }
});

test("the hash wait follows e^-t, the others leave it on opposite sides", () => {
  const near = (curve: number[][], t: number) => curve.reduce((a, b) => (Math.abs(b[0] - t) < Math.abs(a[0] - t) ? b : a));
  for (const t of [0.5, 1, 2, 3]) {
    const [tz, z] = near(data.zeros.curve, t);
    assert.ok(Math.abs(z / Math.exp(-tz) - 1) < 0.08, `${t}: ${z}`);
  }
  assert.ok(near(data.repeat.curve, 2)[1] < 0.06);
  assert.ok(near(data.commits.curve, 3)[1] > 0.075);
  assert.ok(FAR < 10);
  assert.match(render(), /ten zero bits/);
});
