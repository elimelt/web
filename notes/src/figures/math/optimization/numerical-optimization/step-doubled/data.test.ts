import assert from "node:assert/strict";
import { test } from "node:test";
import data from "./data.json" with { type: "json" };
import { STEPS, SWITCH, render } from "./render.ts";

const curvature = new Map(data.curvature as [number, number][]);
const loss = data.loss as number[][];

test("the recorded curvature agrees with the whole Hessian's", () => {
  assert.equal(data.checked.length, 7);
  for (const [k, whole] of data.checked) assert.ok(Math.abs(curvature.get(k)! - whole) < 0.03, `${k}`);
});

test("the numbers in the text", () => {
  assert.equal(curvature.get(0)!.toFixed(1), "4.7");
  assert.ok(Math.abs(curvature.get(SWITCH)! - 10) < 0.05);
  assert.ok(Math.abs(curvature.get(STEPS)! - 5) < 0.05);
  const before = loss.find(([k]) => k === SWITCH - 100)!, after = loss.find(([k]) => k === SWITCH)!;
  assert.equal(before[2].toFixed(4), "0.0005");
  assert.equal(after[2].toFixed(1), "3.0");
  for (const [k, c] of curvature) if (k >= 6000 && k < SWITCH) assert.ok(Math.abs(c - 10) < 0.3, `${k}`);
  assert.equal(Math.min(...[...curvature].filter(([k]) => k > SWITCH).map(([, c]) => c)).toFixed(1), "4.2");
  assert.equal(loss[loss.length - 1][2].toFixed(4), "0.0002");
  assert.ok(data.raised > 6500 && data.raised < 7500);
});

test("the drawing holds no broken number", () => assert.ok(!/NaN|undefined|Infinity/.test(render())));
