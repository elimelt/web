import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { SETS, STATES, greedy, offer, press, run, sentence } from "./model.ts";

const recorded: { m: number; elements: number; opt: number; largest_total: string; floor: string; picks: [string, number][] }[] = JSON.parse(
  readFileSync(new URL("../../../../../../content/algorithms/optimization/approximation-experiments/floors.json", import.meta.url), "utf8"),
).two_rows;

test("greedy takes every block, and its payments prove two, as recorded", () => {
  for (const r of recorded) {
    const sets = offer(r.m);
    const g = run(sets, greedy(sets));
    assert.equal(g.share.length, r.elements);
    assert.deepEqual(g.picks.map((p) => p.covers), r.picks.map((p) => p[1]));
    assert.ok(g.picks.every((p) => sets[p.set].kind === "block"));
    const [a, b = 1] = r.largest_total.split("/").map(Number);
    assert.equal(g.most, a / b);
    assert.equal(g.gets[0], g.most, "a row gets the most");
    assert.equal(g.floor, Number(r.floor));
    assert.equal(r.opt, 2);
  }
});

test("greedy's numbers in the text", () => {
  let now = run(SETS, []);
  assert.deepEqual([now.fresh[2], now.fresh[0]], [8, 7]);
  now = run(SETS, [2]);
  assert.deepEqual([now.fresh[3], now.fresh[0]], [4, 3]);
  now = run(SETS, [2, 3]);
  assert.deepEqual([now.fresh[4], now.fresh[0]], [2, 1]);
  assert.deepEqual(run(SETS, STATES.greedy).gets, [1.5, 1.5, 1, 1, 1]);
});

test("every order of picks proves a floor that no cover breaks", () => {
  const covers = Array.from({ length: 32 }, (_, s) => SETS.map((_, i) => i).filter((i) => s & (1 << i))).filter((c) => new Set(c.flatMap((i) => SETS[i].cells)).size === 14);
  const opt = Math.min(...covers.map((c) => c.length));
  assert.equal(opt, 2);
  const seen = new Set<number>();
  const go = (order: number[]) => {
    const r = run(SETS, order);
    if (r.picks.length < order.length) return;
    if (r.left) return SETS.forEach((_, i) => !order.includes(i) && go([...order, i]));
    seen.add(r.picks.length);
    assert.ok(Math.abs(r.share.reduce((s, x) => s + 1 / x, 0) - r.picks.length) < 1e-9, "each pick adds 1");
    assert.equal(r.floor, opt);
  };
  go([]);
  assert.deepEqual([...seen].sort(), [2, 3, 4]);
});

test("presses", () => {
  assert.deepEqual(press(SETS, STATES.greedy, 0), [0], "a new set starts over once all is covered");
  assert.deepEqual(press(SETS, [0], 1), [0, 1]);
  assert.deepEqual(press(SETS, [2, 3, 4], 3), [2, 4]);
  assert.deepEqual(press(SETS, [0], 0), []);
});

test("sentences", () => {
  assert.equal(sentence(run(SETS, STATES.greedy)), "Three sets taken. The charges add up to 3, and to at most 1.5 in any one set, so every cover has at least 3\u00a0÷\u00a01.5\u00a0=\u00a02\u00a0sets.");
  assert.equal(sentence(run(SETS, STATES.rows)), "Two sets taken. The charges add up to 2, and to at most 1.14 in any one set, so every cover has at least 2\u00a0÷\u00a01.14\u00a0=\u00a01.75\u00a0sets, which means 2.");
  assert.equal(sentence(run(SETS, [0])), "One set taken, and 7 elements are not covered yet.");
  assert.equal(sentence(run(SETS, [])), "No set is taken yet.");
});
