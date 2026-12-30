import assert from "node:assert/strict";
import { test } from "node:test";
import { CACHED, TOKENS } from "./model.ts";
import recorded from "./recorded.json" with { type: "json" };

test("the text's numbers: 14 times faster, and 3 times again after a single token", () => {
  assert.deepEqual([recorded.tokens, recorded.stored], [TOKENS, CACHED]);
  assert.equal(Math.round(recorded.cold / recorded.cached), 14);
  assert.equal(Math.round(recorded.cached / recorded.afterOneToken), 3);
});
