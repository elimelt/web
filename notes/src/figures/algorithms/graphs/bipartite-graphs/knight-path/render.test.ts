import assert from "node:assert/strict";
import { test } from "node:test";
import { PATH, places } from "./render.ts";

test("the path visits 25 squares by knight's moves, odd numbers on one color", () => {
  assert.deepEqual(PATH.flat().sort((a, b) => a - b), Array.from({ length: 25 }, (_, i) => i + 1));
  const at = places();
  for (let i = 1; i < 25; i++) {
    const d = [Math.abs(at[i][0] - at[i - 1][0]), Math.abs(at[i][1] - at[i - 1][1])].sort();
    assert.deepEqual(d, [1, 2]);
  }
  at.forEach(([r, c], i) => assert.equal((r + c) % 2, i % 2));
});
