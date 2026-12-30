import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { LONGEST, RUNS, bestGuessWrong, counterWrong, piles } from "./model.ts";

const NOTE = "content/hardware/computer-architecture/branch-prediction-lab/gzip-literal-or-match.json";
const ref = JSON.parse(readFileSync(NOTE, "utf8")) as { runs: number; piles: Record<string, [number, number]>[]; best_guess_misses: number[]; counter_misses: number[] };

test("piles summed from h = 12 equal the piles sorted from the trace", () => {
  for (let h = 0; h <= LONGEST; h++) {
    const mine = Object.fromEntries(piles(h).map((p) => [[...p.history].reverse().map((c) => (c === "T" ? "1" : "0")).join(""), [p.literal, p.match]]));
    assert.deepEqual(mine, ref.piles[h]);
    assert.equal(piles(h).reduce((n, p) => n + p.literal + p.match, 0), RUNS);
    assert.equal(bestGuessWrong(h), ref.best_guess_misses[h]);
    assert.equal(counterWrong(h), ref.counter_misses[h]);
  }
});

test("the text's numbers", () => {
  const pct = (n: number) => ((100 * n) / RUNS).toFixed(1);
  assert.equal(pct(bestGuessWrong(0)), "45.9");
  assert.equal(pct(bestGuessWrong(1)), "45.8");
  assert.equal(pct(bestGuessWrong(2)), "12.4");
  assert.equal(bestGuessWrong(7), 7);
  assert.deepEqual([1, 2, 7, 12].map((h) => piles(h).length), [2, 3, 29, 138]);
  assert.deepEqual([7, 12].map(counterWrong), [19, 53]);
});
