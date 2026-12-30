import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { LAST, LOG, PASSAGE, SYMBOLS, advance, apply, begin, change, clean, invert, letters, pairs, random, randomKey, readRight, score, start, step, symbols } from "./model.ts";
import { PAIRS } from "./pairs.ts";
import { BATCH, START, path, render, tally, times, tried } from "./render.ts";

const root = new URL("../../../../../../", import.meta.url);
const table = JSON.parse(readFileSync(new URL("content/math/probability/markov-chain-monte-carlo-experiments/pairs.json", root), "utf8"));

test("the figure uses the recorded pair counts, and every row of chances adds up to 1", () => {
  assert.deepEqual(PAIRS, table.flat());
  for (let a = 0; a < SYMBOLS; a++) assert.ok(Math.abs(LOG.slice(a * SYMBOLS, (a + 1) * SYMBOLS).reduce((s, l) => s + Math.exp(l), 0) - 1) < 1e-12);
});

test("the change of a swap is the difference of two full scores", () => {
  const next = random(5);
  const text = symbols(clean("Zoo, book; a queue of deer -- all odd! It's an eel."));
  const counts = pairs(text);
  for (let i = 0; i < 500; i++) {
    const key = randomKey(next);
    assert.deepEqual([...key].sort((a, b) => a - b), Array.from({ length: SYMBOLS }, (_, k) => k));
    const [a, b] = [1 + Math.floor(next() * 26), 1 + Math.floor(next() * 26)];
    if (a === b) continue;
    const other = key.slice();
    [other[a], other[b]] = [key[b], key[a]];
    let by = 0;
    let last = 0;
    for (const s of [...apply(key, text), 0]) {
      by += LOG[last * SYMBOLS + s];
      last = s;
    }
    assert.ok(Math.abs(by - score(counts, key)) < 1e-9);
    assert.ok(Math.abs(score(counts, other) - score(counts, key) - change(counts, key, a, b)) < 1e-9);
  }
});

test("shares of the walk's time are the posterior, where every key can be scored", () => {
  // Three letters keep moving, the other 23 are fixed by rejecting any swap that touches them.
  const text = symbols("eat");
  const next = random(9);
  const w = start(text, Uint8Array.from({ length: SYMBOLS }, (_, i) => i), next);
  const names = [1, 5, 20];
  const exact = new Map<string, number>();
  for (const [x, y, z] of [[0, 1, 2], [0, 2, 1], [1, 0, 2], [1, 2, 0], [2, 0, 1], [2, 1, 0]]) {
    const key = Uint8Array.from({ length: SYMBOLS }, (_, i) => i);
    [key[1], key[5], key[20]] = [names[x], names[y], names[z]];
    exact.set([key[1], key[5], key[20]].join(), Math.exp(score(w.counts, key)));
  }
  const sum = [...exact.values()].reduce((a, b) => a + b);
  const seen = new Map<string, number>();
  let kept = 0;
  for (let i = 0; i < 2_000_000; i++) {
    const key = w.key.slice();
    const before = w.score;
    const t = step(w);
    if (t.taken && !(names.includes(t.a) && names.includes(t.b))) {
      w.key = key;
      w.score = before;
    }
    const name = [w.key[1], w.key[5], w.key[20]].join();
    seen.set(name, (seen.get(name) ?? 0) + 1);
    kept++;
  }
  for (const [name, p] of exact) assert.ok(Math.abs((seen.get(name) ?? 0) / kept - p / sum) < 0.02, `${name}: ${(seen.get(name) ?? 0) / kept} for ${p / sum}`);
});

test("the drawn run goes on to read the text, and the climb from the same key doesn't", () => {
  const walk = begin(PASSAGE, START.seed, false);
  advance(walk, 3 * LAST);
  assert.equal(walk.walk.tries, LAST);
  assert.equal(letters(apply(walk.walk.key, walk.cipher)), PASSAGE);
  const climb = begin(PASSAGE, START.seed, true);
  advance(climb, LAST);
  assert.equal(climb.worse, 0);
  assert.ok(climb.walk.score < climb.goal - 200);
  assert.deepEqual(invert(invert(walk.right)), walk.right);
});

test("any text can be laid out", () => {
  for (const text of ["a", "zzz", clean("Ünïcode, 123 and ... dashes"), "x".repeat(1500)]) {
    const run = begin(text, 3, false);
    advance(run, 500);
    assert.doesNotMatch(path(run), /NaN|Infinity/);
  }
  assert.equal(clean("!!! 42"), "");
  assert.doesNotMatch(render(), /NaN|undefined/);
});

test("factors are written as people would", () => {
  assert.equal(times(Math.log(2.5)), "2.5");
  assert.equal(times(-Math.log(1234)), "1,234");
  assert.equal(times(-Math.log(3.2e8)), "3.2 × 10<sup>8</sup>");
  assert.match(tried({ a: 1, b: 2, change: -Math.log(30), taken: true }, false, new Set([1])), /30 times less likely, so the probability of acceptance is 1 in 30. Accepted/);
});

test("the numbers beside the figure: 72% right as drawn, 68 better and 9 worse keys, and 8 of the next 20 walks read the text", () => {
  const drawn = begin(PASSAGE, START.seed, false);
  advance(drawn, START.tries);
  assert.equal(readRight(drawn).toFixed(2), "0.72");
  const run = begin(PASSAGE, START.seed, false);
  advance(run, LAST, (r) => r.walk.score >= r.goal - 1e-6);
  assert.deepEqual([run.walk.tries, run.better, run.same, run.worse, readRight(run)], [2435, 68, 42, 9, 1]);
  const read = Array.from({ length: BATCH }, (_, i) => {
    const other = begin(PASSAGE, START.seed + 1 + i, false);
    advance(other, LAST);
    return readRight(other) >= 0.9;
  });
  assert.equal(tally(read, []), "Finished runs that read the text: Metropolis 8 of 20.");
  assert.match(tried({ a: 1, b: 2, change: 0, taken: true }, false, new Set([3])), /neither occurs/);
});
