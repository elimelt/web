import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { busiestFirst, trap } from "./model.ts";

const recorded = JSON.parse(readFileSync(new URL("../../../../../../content/algorithms/optimization/approximation-experiments/floors.json", import.meta.url), "utf8")).trap;

test("busiest first takes everything above and nothing below, even when ties go the other way", () => {
  for (const [k, { right }] of Object.entries<{ right: number }>(recorded)) {
    const t = trap(Number(k));
    assert.equal(t.above.length, right);
    const picks = busiestFirst(t, "below");
    assert.deepEqual(picks.map((p) => [p.side, p.index]), t.above.map((_, i) => ["above", i]));
    assert.ok(picks.every((p) => p.ties > p.rival));
  }
});

test("the drawing's ties", () => {
  assert.deepEqual(busiestFirst(trap(6), "below").map((p) => p.ties), [6, 5, 4, 3, 3, 2, 2, 2]);
});
