import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { pays, twoRows } from "./model.ts";

const recorded: { m: number; elements: number; opt: number; largest_total: string; floor: string; picks: [string, number][] }[] = JSON.parse(
  readFileSync(new URL("../../../../../../content/algorithms/optimization/approximation-experiments/floors.json", import.meta.url), "utf8"),
).two_rows;

test("greedy takes every block and its prices prove a floor of two", () => {
  for (const r of recorded) {
    const t = twoRows(r.m);
    assert.equal(2 * t.columns, r.elements);
    assert.deepEqual(t.picks.map((p) => p.covers), r.picks.map((p) => p[1]));
    assert.ok(t.picks.every((p) => p.set >= 2 && p.rival === p.covers - 1 || p.covers === 2));
    const most = Math.max(...t.sets.map((s) => pays(t, s.cells)));
    const [a, b = 1] = r.largest_total.split("/").map(Number);
    assert.equal(most, a / b);
    assert.equal(pays(t, t.sets[0].cells), most, "a row pays the most");
    assert.equal(r.m / most, Number(r.floor));
    assert.equal(r.opt, 2);
  }
});

test("the figure's numbers", () => {
  const t = twoRows(3);
  assert.deepEqual(t.picks.map((p) => [p.covers, p.rival]), [[8, 7], [4, 3], [2, 1]]);
  assert.deepEqual(t.sets.map((s) => pays(t, s.cells)), [1.5, 1.5, 1, 1, 1]);
});
