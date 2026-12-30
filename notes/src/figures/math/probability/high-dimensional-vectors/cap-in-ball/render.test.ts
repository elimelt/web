import assert from "node:assert/strict";
import { test } from "node:test";
import { THETA, cos, render, sin } from "./render.ts";

test("the small ball holds the cone, for the drawn angle and every angle from 45 to 90 degrees", () => {
  for (const deg of [THETA, ...Array.from({ length: 46 }, (_, i) => 45 + i)]) {
    const [c, s] = [Math.cos((deg * Math.PI) / 180), Math.sin((deg * Math.PI) / 180)];
    for (let r = 0; r <= 1; r += 0.02)
      for (let a = 0; a <= deg; a += 0.5) {
        const [x, y] = [r * Math.cos((a * Math.PI) / 180), r * Math.sin((a * Math.PI) / 180)];
        assert.ok(Math.hypot(x - c, y) <= s + 1e-9, `${deg} ${r} ${a}`);
      }
  }
  assert.ok(cos > 0 && sin > cos);
  assert.doesNotMatch(render(), /NaN/);
});

test("below 45 degrees it doesn't", () => assert.ok(Math.cos(Math.PI / 6) > Math.sin(Math.PI / 6)));
