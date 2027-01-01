import assert from "node:assert/strict";
import { test } from "node:test";
import { MIX, TREATMENTS, at, overall, render } from "./render.ts";

test("each treatment's overall rate lies on its own line", () => {
  for (const t of TREATMENTS) {
    const o = overall(t);
    assert.ok(Math.abs(at(t, o.share) - o.rate) < 1e-12);
    assert.equal(t.small.of + t.large.of, 350);
  }
});

test("open surgery is ahead at every mix and behind overall", () => {
  const [open, hole] = TREATMENTS;
  for (let x = 0; x <= 1; x += 0.05) assert.ok(at(open, x) > at(hole, x));
  assert.ok(overall(open).rate < overall(hole).rate);
  assert.equal(at(open, MIX).toFixed(3), "0.833");
  assert.equal(at(hole, MIX).toFixed(3), "0.779");
  assert.doesNotMatch(render(), /NaN/);
});
