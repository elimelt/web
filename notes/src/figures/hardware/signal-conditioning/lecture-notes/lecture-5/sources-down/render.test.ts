import assert from "node:assert/strict";
import { test } from "node:test";
import { SUPPLIES, out, render } from "./render.ts";

test("the source moves the line and leaves its slope alone", () => {
  for (const s of SUPPLIES)
    for (const v of [0, 2.5, 9]) {
      const byHand = s / 4000 - v * (1 / 4000 + 1 / 12000);
      assert.ok(Math.abs(out(s, v) - byHand) < 1e-12, `${s} V, ${v} V`);
    }
  assert.ok(Math.abs(3 / -out(0, 3) - 3000) < 1e-6);
  assert.doesNotMatch(render(), /NaN|undefined/);
});
