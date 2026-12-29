import assert from "node:assert/strict";
import { test } from "node:test";
import data from "./data.json" with { type: "json" };
import { STEPS, SWITCH, render } from "./render.ts";

const curvature = new Map(data.curvature as [number, number][]);
const loss = data.loss as number[][];

test("the recorded curvature agrees with the whole Hessian's", () => {
  assert.equal(data.checked.length, 7);
  for (const [k, whole] of data.checked) assert.ok(Math.abs(curvature.get(k)! - whole) < 0.02, `${k}`);
});

test("the numbers in the text", () => {
  assert.equal(curvature.get(0)!.toFixed(1), "3.1");
  assert.ok(Math.abs(curvature.get(SWITCH)! - 10) < 0.05);
  assert.ok(Math.abs(curvature.get(STEPS)! - 5) < 0.05);
  const before = loss.find(([k]) => k === SWITCH - 100)!, after = loss.find(([k]) => k === SWITCH)!;
  assert.equal(before[2].toFixed(4), "0.0002");
  assert.equal(after[2].toFixed(1), "3.2");
  assert.ok(data.raised > 7000 && data.raised < 7500);
});

test("the drawing holds no broken number", () => assert.ok(!/NaN|undefined|Infinity/.test(render())));
