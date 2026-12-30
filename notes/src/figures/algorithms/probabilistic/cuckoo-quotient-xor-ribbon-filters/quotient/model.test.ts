import assert from "node:assert/strict";
import test from "node:test";
import { WORDS } from "../letters/model.ts";
import { HOME, REST, bits, fill, hash, read } from "./model.ts";

// Expected values are from filter-experiments/puzzle_check.py.
test("the words' slots and marks", () => {
  const got = fill(WORDS.map(hash)).map((s) => (s.full ? bits(s.rest, REST) : "----") + (s.wanted ? "w" : ".") + (s.same ? "s" : ".") + (s.pushed ? "p" : "."));
  assert.deepEqual(got, ["----...", "0001w..", "1000wsp", "1111wsp", "1101..p", "0001w.p", "1101..p", "----..."]);
});

test("the slots alone give the hashes back, in order", () => {
  const sorted = WORDS.map(hash).sort((a, b) => a - b);
  assert.deepEqual(read(fill(WORDS.map(hash))), sorted);
  let tried = 0;
  for (let seed = 1; seed < 400; seed++) {
    const some = Array.from({ length: 9 }, (_, i) => (Math.imul(seed * 31 + i, 0x9e3779b1) >>> 16) & 127).sort((a, b) => a - b);
    let slots;
    try { slots = fill(some, 4, 3); } catch { continue; }
    assert.deepEqual(read(slots, 3), some);
    tried++;
  }
  assert.ok(tried > 100);
});

test("a table twice as large holds the same hashes with a bit less in each slot", () => {
  const hashes = WORDS.map(hash).sort((a, b) => a - b);
  assert.deepEqual(read(fill(hashes, HOME + 1, REST - 1), REST - 1), hashes);
});
