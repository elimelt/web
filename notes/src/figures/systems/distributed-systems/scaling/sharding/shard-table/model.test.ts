import assert from "node:assert/strict";
import { test } from "node:test";
import { BY_COUNT, EVEN, FEWEST, KEYS, REQUESTS, SHARDS, hand } from "./model.ts";

test("nothing is lost or invented", () => {
  assert.equal(SHARDS.reduce((s, x) => s + x.keys, 0), KEYS);
  assert.equal(SHARDS.reduce((s, x) => s + x.requests, 0), REQUESTS);
  for (const set of [[], BY_COUNT, FEWEST, SHARDS.map((_, i) => i)]) {
    const o = hand(set);
    assert.equal(o.columns.flat().length, 40);
    assert.equal(o.loads.reduce((a, b) => a + b, 0), REQUESTS);
  }
});

const busiest = (set: number[]) => Math.max(...hand(set).loads) / EVEN;

test("no three shards, or fewer, get every server within 1.05", () => {
  let best = busiest([]);
  for (let a = 0; a < 40; a++) for (let b = a; b < 40; b++) for (let c = b; c < 40; c++) best = Math.min(best, busiest([a, b, c]));
  assert.ok(best > 1.05, `${best}`);
  assert.equal(FEWEST.length, 4);
  assert.ok(busiest(FEWEST) < 1.04);
});

test("the numbers in the text", () => {
  assert.equal(busiest([]).toFixed(2), "1.70");
  assert.equal(busiest(BY_COUNT).toFixed(2), "1.32");
  assert.equal((hand(BY_COUNT).copied / KEYS).toFixed(2), "0.20");
  assert.equal((hand(FEWEST).copied / KEYS).toFixed(2), "0.10");
  assert.equal(((SHARDS[38].requests / REQUESTS) * 100).toFixed(1), "10.6");
});
