import assert from "node:assert/strict";
import { test } from "node:test";
import { LOOPS, render } from "./render.ts";

test("every frame number is in exactly one place", () => {
  const all = LOOPS.flatMap((l) => [...l.down.slots, ...l.up.slots, ...l.program.frames, ...l.kernel.frames]);
  assert.deepEqual(all.toSorted((a, b) => a - b), Array.from({ length: 16 }, (_, i) => i));
});

test("both loops are drawn", () => {
  assert.equal(render().match(/<svg/g)?.length, 2);
});
