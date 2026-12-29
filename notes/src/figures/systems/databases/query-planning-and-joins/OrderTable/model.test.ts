import assert from "node:assert/strict";
import { test } from "node:test";
import { CHAIN, SETS, SIZE, cheapest, cost, splits, steps, type Picks, type Sizes } from "./model.ts";

/** Every plan for a set, by trying all picks. */
function* every(set: string): Generator<Picks> {
  if (set.length === 1) return yield {};
  for (const { left, right } of splits(set)) for (const a of every(left)) for (const b of every(right)) yield { ...a, ...b, [set]: left.length };
}

test("the table finds the cheapest of all plans, for every set", () => {
  for (const by of ["guess", "true"] as Sizes[]) for (const set of SETS) {
    const want = Math.min(...[...every(set)].map((p) => cost(set, p, by)));
    assert.equal(cost(set, cheapest(by), by), want);
  }
  assert.equal([...every(CHAIN)].length, 5);
});

test("the guesses pick a plan that starts from phones, the counts one that starts from Norway", () => {
  assert.deepEqual(steps(CHAIN, cheapest("guess")), ["LP", "OLP", "COLP"]);
  assert.deepEqual(steps(CHAIN, cheapest("true")), ["CO", "COL", "COLP"]);
});

test("the numbers in the note", () => {
  const g = cheapest("guess");
  const t = cheapest("true");
  assert.equal(cost(CHAIN, g, "guess"), SIZE.LP.guess + SIZE.OLP.guess + SIZE.COLP.guess);
  assert.equal(cost(CHAIN, t, "true"), 98192);
  assert.equal(cost(CHAIN, g, "true"), 1816474);
  assert.equal(cost(CHAIN, { ...t, COLP: 2 }, "true"), 937333);
  // The rows for all four, top to bottom: cheapest first by the guesses, dearest first by count.
  const last = (p: Picks, by: Sizes) => [1, 2, 3].map((cut) => cost(CHAIN, { ...p, COLP: cut }, by));
  assert.deepEqual(last(g, "guess"), last(g, "guess").toSorted((a, b) => a - b));
  assert.deepEqual(last(t, "true"), last(t, "true").toSorted((a, b) => b - a));
});
