import assert from "node:assert/strict";
import { test } from "node:test";
import { RUNS } from "./render.ts";

test("the text: what is left of the signal after 30 layers of Glorot's rule", () => {
  const lost = RUNS.xavier.map((r) => r.came[0] / r.came[30]).sort((a, b) => a - b);
  assert.deepEqual([lost[0], lost[4]].map((v) => Math.round(v / 1000)), [26, 97]);
});

test("the text: averaged derivatives lie below blue times orange", () => {
  const gap = RUNS.xavier.flatMap((r) => r.gradW.map((g, i) => (r.came[i] * r.blame[i]) / g));
  assert.ok(Math.min(...gap) > 13 && Math.max(...gap) < 30);
});
