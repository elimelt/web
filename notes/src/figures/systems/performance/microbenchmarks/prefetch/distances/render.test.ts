import assert from "node:assert/strict";
import test from "node:test";
import { between, curve, render, rule } from "./render.ts";

test("the rule gives 165, 51, 14 and 3", () => {
  assert.deepEqual(["0", "4", "16", "64"].map(rule), [165, 51, 14, 3]);
});

test("a ring sits on its curve", () => {
  const c = curve("16");
  assert.equal(between(c, 8), c[3][1]);
  const v = between(c, 14);
  assert.ok(v < c[3][1] && v > c[4][1]);
  assert.equal(render().match(/ds-rule/g)!.length, 4);
});
