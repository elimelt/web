import assert from "node:assert/strict";
import { test } from "node:test";
import { APART, CELLS, HEIGHT, POINTS, POISSON, WIDTH, byChance, cells, keptApart, pairs, tally, type Point } from "./model.ts";
import { START, empties, render, summary, width } from "./render.ts";

const many = Array.from({ length: 4000 }, (_, s) => cells(byChance(s + 1000)));
const mean = (f: (held: number[]) => number) => many.reduce((s, h) => s + f(h), 0) / many.length;

test("sets by chance agree with the exact averages in check.txt", () => {
  // Standard errors over 4,000 sets: 1.98 / 63 and 4.36 / 63.
  assert.ok(Math.abs(mean((h) => tally(h)[0]) - 14.53) < 0.13);
  assert.ok(Math.abs(mean(pairs) - 19.5) < 0.28);
});

test("a set kept apart is kept apart", () => {
  for (let s = 1; s < 60; s++) {
    const p = keptApart(s);
    assert.equal(p.length, POINTS);
    for (let i = 0; i < p.length; i++) for (let j = 0; j < i; j++) assert.ok(Math.hypot(p[i][0] - p[j][0], p[i][1] - p[j][1]) >= APART);
  }
});

test("pairs in a cell against counting every pair of points", () => {
  for (let s = 1; s < 60; s++) {
    const p = byChance(s);
    const cell = ([x, y]: Point) => `${Math.floor(x / 100)} ${Math.floor(y / 100)}`;
    let n = 0;
    for (let i = 0; i < p.length; i++) for (let j = 0; j < i; j++) n += Number(cell(p[i]) === cell(p[j]));
    assert.equal(pairs(cells(p)), n);
    assert.equal(tally(cells(p)).reduce((a, b) => a + b), CELLS);
  }
});

test("corners, a pile, and no points", () => {
  assert.equal(cells([[WIDTH, HEIGHT]])[CELLS - 1], 1);
  assert.equal(cells([[0, 0]])[0], 1);
  const pile = cells(Array.from({ length: POINTS }, () => [5, 5] as const));
  assert.deepEqual(tally(pile), [39, 0, 0, 0, 1]);
  assert.equal(pairs(pile), 780);
  assert.equal(width(39), "100.00%");
  assert.match(summary(pile), /780/);
  assert.equal(empties(cells([])).split("M").length - 1, CELLS);
});

test("the law with mean 1, and the first picture", () => {
  assert.deepEqual(POISSON.map((x) => x.toFixed(1)), ["14.7", "14.7", "7.4", "2.5", "0.8"]);
  assert.ok(Math.abs(POISSON.reduce((a, b) => a + b) - CELLS) < 1e-9);
  assert.deepEqual([keptApart(START.apart), byChance(START.chance)].map((p) => [tally(cells(p))[0], pairs(cells(p))]), [[7, 7], [15, 18]]);
  assert.doesNotMatch(render(), /NaN|undefined/);
});
