// The grid's numbers, and what the note says about the runs behind them.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { BIASES, DISTANCES, gate, learned, left, percent, score, type Runs } from "./model.ts";
import { ask, cells, render, verdict } from "./render.ts";

type Table = Record<string, Record<string, Record<string, { learned: number; seeds: number; updates: number[] }>>>;
const table = JSON.parse(readFileSync(new URL("../../../../../../content/ml/deep-learning/recurrent-neural-networks-experiments/results/recall.json", import.meta.url), "utf8")) as Table;
const runs = table.lstm as Runs;

test("what a gate leaves", () => {
  let c = 1;
  for (let i = 0; i < 30; i++) c *= gate(1);
  assert.ok(Math.abs(c - left(1, 30)) < 1e-15);
  assert.deepEqual([left(0, 10), left(2, 50), left(3, 100), left(4, 50), left(1, 30), left(0, 100)].map(percent), ["0.1%", "0.2%", "0.8%", "40%", "10⁻⁴", "10⁻³⁰"]);
});

test("the share left at the start decides, except at 10 letters", () => {
  let low = 0, lowLearned = 0;
  for (const b of BIASES) for (const n of DISTANCES) {
    const r = runs[b][n], share = left(b, n);
    assert.equal(r.seeds, 5);
    if (share >= 0.02) assert.equal(r.learned, 5, `${b} ${n}`);
    else if (n > 10) {
      assert.ok(share < 0.01);
      low += r.seeds;
      lowLearned += r.learned;
    }
  }
  assert.deepEqual([low, lowLearned], [45, 2]);
  assert.equal(runs[0][10].learned, 5);
  assert.ok(Math.min(...table.lstm[0][10].updates) >= 3 * Math.max(...table.lstm[1][10].updates));
  assert.equal(table["lstm-long"][1][50].learned, 0);
});

test("the score counts squares, marked or not", () => {
  const right = new Set(BIASES.flatMap((b) => DISTANCES.filter((n) => learned(runs[b][n])).map((n) => `${b}-${n}`)));
  assert.equal(score(runs, right), 24);
  assert.equal(score(runs, new Set()), 24 - right.size);
  assert.match(verdict(runs, right), /24 of 24/);
  assert.equal(verdict(runs, new Set()), "");
  assert.ok(render(runs).indexOf(ask(true)) < render(runs).indexOf("<button"));
  assert.equal(cells(runs, right, false, true).match(/<button/g)!.length, 24);
  assert.doesNotMatch(cells(runs, right, false, true), /●/);
});
