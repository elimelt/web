import assert from "node:assert/strict";
import { test } from "node:test";
import { ENOUGH, looks } from "./render.ts";

test("the record says what the page says about it", () => {
  const { after, before } = looks();
  assert.equal(after.length, 12);
  assert.ok(Math.abs(ENOUGH - 10.07) < 0.01);
  // The first pass skips over zero pages between two polls; the others all come close.
  for (const mb of before.slice(1)) assert.ok(mb < 11, String(mb));
  assert.ok(after[0] > 215 && after[0] < 222);
  for (const mb of after.slice(-3)) assert.ok(Math.abs(mb - 139) < 1.5, String(mb));
});
