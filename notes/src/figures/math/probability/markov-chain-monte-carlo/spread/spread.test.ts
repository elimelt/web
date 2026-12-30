import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { ROWS, render } from "./render.ts";
import { SPREAD } from "./spread.ts";

const root = new URL("../../../../../../", import.meta.url);

test("the drawn walks are the recorded ones", () => {
  assert.deepEqual(SPREAD, JSON.parse(readFileSync(new URL("content/math/probability/markov-chain-monte-carlo-experiments/spread.json", root), "utf8")));
});

test("the worth of a row is p(1-p) over the mean squared error of its walks", () => {
  for (const { share, worth, walks } of SPREAD) {
    assert.equal(walks.length, 20);
    const off = walks.reduce((s, w) => s + (w - share) ** 2, 0) / walks.length;
    assert.ok(Math.abs((share * (1 - share)) / off - worth) < 0.03 * worth + 0.5);
  }
});

test("one row for each letter, best first", () => {
  assert.deepEqual(ROWS.map((r) => r.letter + r.read).join(" "), "ll rr fo nn ii bc ky");
  assert.doesNotMatch(render(), /NaN|undefined/);
});
