import assert from "node:assert/strict";
import { test } from "node:test";
import { COST, MS, at, cheaper, crossing, kOf, run, xOf } from "./model.ts";

test("recorded points come back unchanged", () => {
  for (const pts of [MS, COST["4"], COST["1.1"]]) for (const p of pts) {
    assert.equal(at(pts, "loop", p.k), p.loop);
    assert.equal(at(pts, "hash", p.k), p.hash);
  }
});

test("crossings agree with summarize.py, which found them on its own", () => {
  // summary.txt, 10000000 rand
  assert.ok(Math.abs(crossing(COST["4"]) - 6234) < 60, `${crossing(COST["4"])}`);
  assert.ok(Math.abs(crossing(COST["1.1"]) - 228507) < 2300, `${crossing(COST["1.1"])}`);
  assert.ok(Math.abs(crossing(MS) - 211987) < 2200, `${crossing(MS)}`);
});

test("the recorded correlated query lands where the curves put it", () => {
  // correlated.json: three runs of the planner's own choice, 20,000 customers
  const low = run({ guess: 2427, truth: 20000, price: "4" });
  const right = run({ guess: 20667, truth: 20000, price: "4" });
  const both = run({ guess: 20667, truth: 20000, price: "1.1" });
  assert.deepEqual([low.pick, right.pick, both.pick], ["loop", "hash", "loop"]);
  assert.ok(low.ms > 200 && low.ms < 330);
  assert.ok(right.ms > 690 && right.ms < 960);
});

test("the axis runs both ways", () => {
  for (const k of [100, 1000, 20000, 1e6]) assert.equal(kOf(xOf(k)), k);
  assert.equal(cheaper(MS, 100), "loop");
  assert.equal(cheaper(MS, 1e6), "hash");
});
