import assert from "node:assert/strict";
import { test } from "node:test";
import { THROWS, render } from "./render.ts";

test("every throw is version B's record: one of four below the rate, two of six gaps", () => {
  for (const { rate, visitors } of THROWS) assert.equal(visitors.filter((x) => x < rate).length, 1);
  assert.equal(render().match(/<span class="bq-yes"/g)?.length, 2 * THROWS.length);
  assert.equal(render().match(/<span class="(bq-yes)?" style/g)?.length, 6 * THROWS.length);
});
