import assert from "node:assert/strict";
import { test } from "node:test";
import data from "../src/figures/real-traffic/data.json" with { type: "json" };

test("a larger cache never reuses less, and never a whole prompt", () => {
  for (const t of data.traces) {
    assert.equal(t.rows.length, 36);
    for (const [prompt, ...hits] of t.rows) {
      hits.forEach((h, i) => assert.ok(h % 16 === 0 && h < prompt && (i === 0 || h >= hits[i - 1])));
    }
    t.share.forEach((s, i) => assert.ok(s <= t.ceiling + 1e-4 && (i === 0 || s >= t.share[i - 1])));
  }
});
