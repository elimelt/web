import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { WIDEST } from "./render.ts";
import { FAIR, QUARTERS, S, dealt, outcome, ownersOf, trade, type Deal } from "./model.ts";

// Counted by cp_deals.py from explicit masks.
const counted = JSON.parse(readFileSync(new URL("../../../../../../../content/ml/training-systems/distributed/context-parallelism/raw/deals.json", import.meta.url), "utf8"));

test("every deal at every boundary matches the counted masks", () => {
  assert.equal(counted.deals.length, 36);
  for (const { boundary, deal, pairs, gather } of counted.deals) {
    const o = outcome(dealt(deal as Deal, boundary), boundary, deal as Deal);
    assert.deepEqual(o.work, pairs, `${boundary} ${deal}`);
    assert.ok(Math.abs(o.slowdown - gather) < 1e-12);
    assert.ok(o.slowdown < WIDEST, "the bar fits");
    assert.equal(o.runs.reduce((a, r) => a + r.pairs, 0), pairs.reduce((a: number, b: number) => a + b, 0));
    assert.equal(o.runs.reduce((a, r) => a + r.to - r.from, 0), S);
  }
});

test("trading reaches the one fair deal, and every GPU keeps two slices", () => {
  let s = QUARTERS;
  for (const [i, j] of [[1, 7], [2, 6], [3, 6], [3, 5], [2, 1], [3, 2]]) s = trade(s, i, j);
  assert.equal([...s].sort().join(""), QUARTERS);
  assert.equal(outcome(ownersOf(FAIR)).slowdown, 1);
});

test("dealt by document, each document is drawn as eight slices", () => {
  for (const b of [8, 40, 56]) assert.equal(outcome(dealt("docs", b), b, "docs").runs.length, 16);
  assert.equal(outcome(dealt("docs", 0), 0, "docs").runs.length, 8);
  assert.equal(outcome(dealt("docs", S), S, "docs").runs.length, 8);
});

test("the text's numbers", () => {
  assert.deepEqual(outcome(ownersOf(QUARTERS)).work, [136, 392, 648, 904]);
  assert.equal(outcome(dealt("ends", 40), 40).slowdown.toFixed(2), "1.86");
  assert.equal(outcome(dealt("quarters", 40), 40).slowdown.toFixed(2), "1.40");
  assert.equal(outcome(dealt("ends", 32), 32).slowdown, 1);
  assert.equal(outcome(dealt("docs", 40), 40).slowdown, 1);
  assert.equal(outcome(dealt("cards", 40), 40).slowdown.toFixed(2), "1.09");
});
