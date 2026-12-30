import assert from "node:assert/strict";
import { test } from "node:test";
import { COUNTS, WALK, lastSteps } from "./model.ts";

test("the walk met four programs where two at most were on the list", () => {
  assert.deepEqual(WALK.children.map((c) => c[0]), [80, 81, 82, 83]);
  assert.ok(WALK.moments.every((m) => (m[1] as number[]).length <= 2));
  for (const s of lastSteps(4)) assert.ok(s.there.includes(s.at));
  assert.deepEqual(lastSteps(4).map((s) => s.at), [80, 81, 82, 83]);
});

test("counts in the text", () => {
  assert.deepEqual(COUNTS, { slowed: [32, 48], full: [1, 6000], paused: [0, 1200] });
});
