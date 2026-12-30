import assert from "node:assert/strict";
import test from "node:test";
import { WORDS, ones, right, settings, settle } from "../letters/model.ts";
import { ROWS, STRANGERS, bitFor, sieve } from "./model.ts";

test("the six words pass every row", () => {
  for (let i = 0; i < ROWS; i++) {
    const at = settle(WORDS, bitFor(i));
    assert.ok(WORDS.every((w) => right(w, at, bitFor(i))));
  }
});

// Lists from filter-experiments/puzzle_check.py.
test("strangers let through, for each solution of the puzzle", () => {
  const got = Object.fromEntries(settings(WORDS).map((at) => [ones(at), sieve(ones(at)).map((r) => r.passed)]));
  assert.deepEqual(got.goru, [["art", "bat", "got", "gut", "not", "nut", "our", "rub", "run", "tan"], ["got", "gut", "nut"], ["gut"], []]);
  assert.deepEqual(Object.values(got).map((r) => r.map((p) => p.length)).sort().join(" | "), "10,3,1,0 | 11,3,2,1 | 11,5,3,2 | 12,5,2,1");
  assert.equal(STRANGERS.length, 20);
});
