import assert from "node:assert/strict";
import { test } from "node:test";
import { BOUND, DAYS, PRICE, RULES, change, chances, cost, least, ratio, ratios, worst } from "./model.ts";
import { render, verdict } from "./render.ts";

const near = (a: number, b: number, by = 1e-9) => assert.ok(Math.abs(a - b) < by, `${a} is not ${b}`);

test("costs by hand", () => {
  assert.equal(cost(10, 9), 9);
  assert.equal(cost(10, 10), 19);
  assert.equal(cost(1, 1), 10);
  assert.equal(least(30), 10);
});

test("the rules of the note", () => {
  const best = chances(RULES.best);
  for (const d of [1, 4, 10, 25]) near(ratio(best, d), BOUND);
  near(BOUND, 1.5353, 1e-4);
  assert.deepEqual([worst(chances(RULES.fixed)).ratio, worst(chances(RULES.fixed)).days], [1.9, [10]]);
  near(worst(chances(RULES.equal)).ratio, 1.9);
  assert.deepEqual(worst(chances(RULES.equal)).days, [1]);
});

test("no fixed day is below 1.9, and no rule tried is below the bound", () => {
  for (const d of DAYS) assert.ok(worst(chances(DAYS.map((e) => (e === d ? 1 : 0)))).ratio >= 1.9 - 1e-12);
  let seed = 1;
  const draw = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
  for (let i = 0; i < 2000; i++) assert.ok(worst(chances(DAYS.map(() => draw() ** 2))).ratio >= BOUND - 1e-12);
});

test("seasons longer than the price add nothing", () => {
  const p = chances([3, 0, 1, 7, 2, 2, 9, 0, 4, 5]);
  near(ratio(p, PRICE), ratio(p, 200));
  near(Math.max(...ratios(p)), worst(p).ratio);
});

test("a rule always buys on some day", () => {
  assert.deepEqual(change(RULES.fixed, 9, 0), [0, 0, 0, 0, 0, 0, 0, 0, 0, 1]);
  assert.equal(change(RULES.equal, 2, 99)[2], 20);
});

test("the words", () => {
  assert.match(verdict(RULES.best), /every length/);
  assert.match(verdict(RULES.fixed), /10 days or more/);
  assert.match(verdict(RULES.equal), /1 day</);
  assert.doesNotMatch(render(), /NaN|undefined|Infinity/);
});
