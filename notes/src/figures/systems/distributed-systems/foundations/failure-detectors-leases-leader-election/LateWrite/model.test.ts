import assert from "node:assert/strict";
import test from "node:test";
import { CHECKS, run } from "./model.ts";
import { verdictHtml } from "./render.ts";

test("the nine cases", () => {
  // [accepted, counter, lost] for the write arriving before, between and after B's steps.
  const expected = {
    nothing: [[2, 7, 0], [2, 6, 1], [2, 6, 1]],
    writes: [[2, 7, 0], [2, 6, 1], [1, 6, 0]],
    both: [[2, 7, 0], [1, 6, 0], [1, 6, 0]],
  };
  for (const c of CHECKS) assert.deepEqual([0, 1, 2].map((p) => { const o = run(c, p); return [o.accepted, o.counter, o.lost]; }), expected[c], c);
});

test("the verdict names the addition that is gone", () => {
  assert.match(verdictHtml(run("writes", 1)), /A’s addition is lost/);
  assert.match(verdictHtml(run("nothing", 2)), /B’s addition is lost/);
  assert.match(verdictHtml(run("both", 1)), /Nothing is lost/);
});
