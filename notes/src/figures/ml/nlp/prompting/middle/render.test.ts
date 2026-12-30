import assert from "node:assert/strict";
import { test } from "node:test";
import { ACCURACY, NONE, PLACES, render } from "./render.ts";

test("what the text says about the curve", () => {
  const worst = ACCURACY.indexOf(Math.min(...ACCURACY));
  assert.equal(PLACES[worst], 10);
  assert.deepEqual(ACCURACY.filter((a) => a < NONE), [53.8, 55.4]);
  assert.equal(Math.max(...ACCURACY), ACCURACY[0]);
  assert.equal(render().match(/pm-dot/g)!.length, 5);
});
