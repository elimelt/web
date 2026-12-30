import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { ORDERS, START, parse, runs, tally, type Sets } from "./model.ts";
import { FIRST, drawing, picksOf, verdict } from "./render.ts";

const root = new URL("../../../../../../", import.meta.url);
const reference = readFileSync(new URL("content/math/probability/counting-and-shuffles-experiments/counts.txt", root), "utf8");
const subsets = [[1], [2], [3], [1, 2], [1, 3], [2, 3], [1, 2, 3]];
const all = subsets.flatMap((a) => subsets.flatMap((b) => subsets.map((c): Sets => [a, b, c])));
const count = (sets: Sets): Record<string, number> => Object.fromEntries(ORDERS.map((o, k) => [o, tally(sets).counts[k]]));

test("the opening shuffle agrees with the Python audit", () => {
  const line = reference.split("\n")[1].replaceAll("'", '"');
  assert.deepEqual(count(START), JSON.parse(line));
});

test("how many settings are fair, as the Python audit counts them", () => {
  const whole = all.filter((s) => tally(s).total % 6 === 0).length;
  const fair = all.filter((s) => tally(s).fair);
  assert.ok(reference.includes(`${whole} have a multiple of 6 runs, ${fair.length} are fair`));
  assert.equal(fair.filter((s) => s.flat().length === 8).length, 4);
  assert.equal(Math.min(...fair.map((s) => s.flat().length)), 6);
});

test("the settings the text names", () => {
  assert.deepEqual(tally(parse("123 23 3")!).counts, [1, 1, 1, 1, 1, 1]);
  assert.deepEqual(tally(parse("123 123 13")!).counts, [3, 3, 3, 3, 3, 3]);
  assert.deepEqual(tally(parse("23 3 3")!).counts, [0, 0, 0, 1, 1, 0]);
  assert.deepEqual(tally(parse("123 123 23")!).counts, [3, 3, 4, 4, 2, 2]);
  for (const bad of ["", "123 23", "123 23 4", "321 1 1", "1 2 3 1"]) assert.equal(parse(bad), null);
});

test("unchanged runs of the opening shuffle pair the places up", () => {
  for (const { picks, states } of runs(START)) {
    assert.equal(states[3] === "123", picks.every((j, i) => picks[j - 1] === i + 1));
  }
});

test("every setting draws: a square per run, inside the drawing, no broken numbers", () => {
  for (const sets of all) {
    const svg = drawing(sets, FIRST);
    assert.doesNotMatch(svg + verdict(sets), /NaN|undefined|Infinity/);
    const squares = [...svg.matchAll(/<rect x="([\d.]+)"/g)].map((m) => Number(m[1]));
    assert.equal(squares.length, tally(sets).total);
    assert.ok(Math.max(...squares) + 10.5 <= 360);
  }
});

test("the picks shown are the runs that end in the chosen order", () => {
  assert.equal(picksOf(START, "123").match(/<span>[^<]*/g)!.join().replaceAll("<span>", ""), "1 2 3,1 3 2,2 1 3,3 2 1");
  assert.equal(picksOf(parse("23 3 3")!, "123"), "No run ends in <b>1 2 3</b>.");
  for (const sets of all) for (const [k, o] of ORDERS.entries()) assert.equal((picksOf(sets, o).match(/<span>/g) ?? []).length, tally(sets).counts[k]);
});
