import assert from "node:assert/strict";
import { test } from "node:test";
import { HALF, LAST, OPENING, match, moveBoth, moveKey, moveQuery, period, turn, type State } from "./model.ts";
import { apart, dials, readout, render, turnsIn } from "./render.ts";

const dot = (a: number[], b: number[]) => a.reduce((s, x, i) => s + x * b[i], 0);
// Any vector whose 64 hands have length 1.
const x = Array.from({ length: HALF }, (_, j) => j * j * 0.7).flatMap((_, j, a) => [Math.cos(a[j])]).concat(Array.from({ length: HALF }, (_, j) => Math.sin(j * j * 0.7)));

test("the score printed is the product of the two turned vectors", () => {
  for (const [q, k] of [[140, 100], [340, 300], [511, 0], [7, 7], [12, 9]]) assert.ok(Math.abs(dot(turn(x, q), turn(x, k)) / HALF - match(q - k)) < 1e-9);
});

test("the text: moving both keeps the score, periods, where the score goes", () => {
  assert.equal(readout(OPENING), readout(moveBoth(OPENING, 200)));
  assert.notEqual(dials(OPENING), dials(moveBoth(OPENING, 200)));
  assert.deepEqual([0, 16, 32, 63].map(turnsIn), ["6.3", "167", "4,443", "2.6 million"]);
  assert.equal(Array.from({ length: HALF }, (_, j) => j).filter((j) => period(j) < 8192).length, 35);
  assert.equal(match(0), 1);
  const one = [0, 16].map((j) => Math.round(apart(j, { key: 100, query: 101 })));
  assert.deepEqual(one, [57, 2]);
});

test("the angle on a dial is the one the cosine sees", () => {
  for (const query of [101, 140, 333, 511]) {
    const s = { key: 100, query };
    const sum = Array.from({ length: HALF }, (_, j) => Math.cos((apart(j, s) * Math.PI) / 180)).reduce((a, b) => a + b);
    assert.ok(Math.abs(sum / HALF - match(query - 100)) < 1e-9);
  }
});

test("a query never stands before its key, and nothing leaves the line", () => {
  let s: State = OPENING;
  for (const [f, v] of [[moveKey, 900], [moveQuery, -5], [moveBoth, 9999], [moveBoth, -9999], [moveKey, -1], [moveQuery, 1e9], [moveBoth, 3]] as const) {
    s = f(s, v);
    assert.ok(s.key >= 0 && s.key <= s.query && s.query <= LAST);
  }
  assert.deepEqual(moveBoth({ key: 100, query: 140 }, 9999), { key: 471, query: 511 });
  assert.ok(!render().includes("NaN"));
  assert.ok(!dials({ key: 5, query: 5 }).includes("rh-wedge"));
});
