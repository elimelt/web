import assert from "node:assert/strict";
import test from "node:test";
import { outcome } from "../Stage/model.ts";
import { drawing, lineAt } from "./render.ts";

test("a fixed line copies everything on a slow day, a relative one never more than the tail", () => {
  assert.equal(outcome(15, 1).copies, 10);
  assert.equal(outcome(15, 1.5).copies, 37);
  assert.equal(outcome(15, 2).copies, 60);
  assert.equal(outcome(15, 2).won, 6);
  for (let s = 1; s <= 2; s += 0.1) assert.equal(outcome(lineAt(s, true), s).copies, 10);
  assert.ok(!/NaN|undefined/.test(drawing(1.3, true) + drawing(2, false)));
});
