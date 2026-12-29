import assert from "node:assert/strict";
import test from "node:test";
import { WORDS, bitOf, fnv, ones, peel, right, setting, settings, settle, stairs, uses } from "./model.ts";

// Expected values are from the Python in filter-experiments/puzzle_check.py.
test("hash and bits", () => {
  assert.equal(fnv(""), 0x811c9dc5);
  assert.equal(fnv("a"), 0xe40c292c);
  assert.deepEqual([...WORDS, "not", "oar"].map(bitOf), [1, 0, 1, 1, 0, 0, 1, 1]);
});

test("how many settings work", () => {
  assert.deepEqual(settings(WORDS).map(ones).sort(), ["abgru", "anotu", "bntu", "goru"]);
  assert.deepEqual(settings([...WORDS, "not"]).map(ones).sort(), ["anotu", "goru"]);
  assert.equal(settings([...WORDS, "oar"]).length, 0);
});

test("peeling and the staircase", () => {
  const { order, stuck } = peel(WORDS);
  assert.deepEqual(stuck, []);
  assert.equal(order.at(-1)!.word + order.at(-1)!.own, "oato");
  const rows = stairs(WORDS);
  assert.equal(rows.at(-1)!.letters.length, 8);
  rows.forEach((r, i) => {
    assert.equal(r.letters.at(-1), r.own);
    for (const earlier of rows.slice(0, i)) assert.ok(!earlier.word.includes(r.own));
  });
  assert.equal(peel([...WORDS, "not"]).stuck.length, 7);
  assert.equal(peel([...WORDS, "oar"]).stuck.length, 7);
  assert.ok(WORDS.every((w) => right(w, settle(WORDS))));
  assert.equal(ones(settle(WORDS)), "goru");
});

test("what the text says about not and oar", () => {
  assert.equal(uses(WORDS).o, 1);
  assert.deepEqual(Object.values(uses([...WORDS, "not"])), [3, 2, 3, 3, 2, 2, 3, 3]);
  // The letters left over from bag, gun, oat, rut and ban are oar's, and their bits add up to even.
  const five = ["bag", "gun", "oat", "rut", "ban"];
  assert.deepEqual(Object.entries(uses(five)).filter(([, n]) => n % 2).map(([c]) => c), ["a", "o", "r"]);
  assert.equal(five.reduce((n, w) => n + bitOf(w), 0) % 2, 0);
  for (const at of settings([...WORDS, "not"])) assert.ok(at.a === at.n && at.b === 0);
  assert.equal(WORDS.filter((w) => right(w, setting(""))).length, 3);
});
