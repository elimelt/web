import assert from "node:assert/strict";
import { test } from "node:test";
import reached from "../lanes/traces.json" with { type: "json" };
import { ORDER, allowed } from "./render.ts";

test("the grid shows exactly the pairs the simulator reaches with loads, stores and evictions", () => {
  const drawn = ORDER.flatMap((a) => ORDER.filter((b) => allowed(a, b)).map((b) => a + b)).sort();
  assert.deepEqual(drawn, reached.pairs);
  assert.equal(drawn.length, 8);
});
