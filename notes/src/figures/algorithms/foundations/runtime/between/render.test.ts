import assert from "node:assert/strict";
import test from "node:test";
import { PROGRAMS } from "../five-programs/model.ts";
import { stairs } from "./render.ts";

const grow = PROGRAMS.find((p) => p.name === "grow")!;

test("grow stays between n and 2n", () => {
  for (let n = 1; n <= 5000; n++) assert.ok(n <= grow.count(n) && grow.count(n) <= 2 * n, String(n));
});

test("the staircase jumps at powers of two only", () => {
  const jumps = stairs().slice(1, -1).map(([n]) => n);
  assert.deepEqual([...new Set(jumps)], [2, 4, 8, 16, 32, 64]);
  assert.deepEqual(stairs().at(-1), [80, 127]);
});
