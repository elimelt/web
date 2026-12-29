import assert from "node:assert/strict";
import { test } from "node:test";
import { pushes, render } from "./render.ts";

test("through the middle, every push brings one unit until 2,000 are sent; around it, two pushes do", () => {
  const slow = pushes(Array.from({ length: 2002 }, (_, i) => (i % 2 ? "sbat" : "sabt")));
  assert.equal(slow.filter((x) => x === 1).length, 2000);
  assert.deepEqual(slow.slice(2000), [0, 0]);
  assert.deepEqual(pushes(["sat", "sbt", "sabt", "sbat"]), [1000, 1000, 0, 0]);
  assert.match(render(), /1,000 units each/);
});
