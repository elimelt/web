import assert from "node:assert/strict";
import { test } from "node:test";
import { sides } from "./sizes.ts";

test("the sides printed in the paper's figure 1", () => {
  assert.deepEqual(sides(), { down: [568, 280, 136, 64, 28], up: [52, 100, 196, 388] });
});
