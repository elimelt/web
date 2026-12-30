import assert from "node:assert/strict";
import { test } from "node:test";
import { RATE, VISITORS, render } from "./render.ts";

test("the drawing is version B's record: one of four below the rate, two of six gaps", () => {
  assert.equal(VISITORS.length, 4);
  assert.equal(VISITORS.filter((x) => x < RATE).length, 1);
  assert.equal(render().match(/<span class="bq-yes"/g)?.length, 2);
  assert.equal(render().match(/<span class="(bq-yes)?" style/g)?.length, 6);
});
