import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { ALL, ELEMENTS, FULL, PLACES, WITNESSES, cell, estimate, registers } from "./model.ts";
import { scoreHtml } from "./render.ts";

const ref = JSON.parse(readFileSync(new URL("../../../../../../content/algorithms/probabilistic/sketch-experiments/elements.json", import.meta.url), "utf8"));

test("hash, registers and estimate agree with elements.py", () => {
  assert.equal(ELEMENTS.length, 118);
  assert.deepEqual(PLACES.map((p) => [p.register, p.rank]), ref.places);
  for (const c of ref.cases) {
    assert.deepEqual(registers(c.left), c.registers);
    assert.ok(Math.abs(estimate(c.registers) - c.estimate) < 1e-9);
  }
});

test("what the note says about the names", () => {
  assert.equal(Math.round(estimate(FULL)), 107);
  // 16 names give the same registers, and no register is empty, so none can be spared.
  assert.equal(new Set(WITNESSES).size, 16);
  assert.deepEqual(registers(WITNESSES), FULL);
  assert.ok(FULL.every((r) => r > 0));
  // Ten names are the only one of their height; the first ten elements are not among them.
  const alone = ALL.filter((i) => registers(ALL.filter((k) => k !== i)).join() !== FULL.join());
  assert.equal(alone.length, 10);
  assert.ok(alone[0] >= 10);
  assert.deepEqual(registers(ALL.slice(10)), FULL);
  const without = (symbol: string) => Math.round(estimate(registers(ALL.filter((i) => ELEMENTS[i][0] !== symbol))));
  assert.equal(without("Er"), 92);
  assert.equal(Math.max(...FULL), 8);
  assert.equal(PLACES[ELEMENTS.findIndex(([s]) => s === "Mt")].rank, 8);
  assert.equal(without("Mt"), 107);
  // No other single name moves the estimate as far as erbium.
  const moved = ELEMENTS.map(([symbol]) => 107 - without(symbol));
  assert.equal(moved.filter((d) => d >= 15).length, 1);
  // Adding up the guesses 2^c gives 512, half of it from the 8, which saw 15 names; erbium's register saw 4.
  assert.equal(FULL.reduce((sum, c) => sum + 2 ** c, 0), 512);
  const beside = (symbol: string) => PLACES.filter((p) => p.register === PLACES[ELEMENTS.findIndex(([s]) => s === symbol)].register).length;
  assert.deepEqual([beside("Mt"), beside("Er")], [15, 4]);
  // m² over the sum of 2^-c, and what the constant leaves of it.
  const raw = 256 / FULL.reduce((sum, c) => sum + 2 ** -c, 0);
  assert.equal(Math.round(raw), 159);
});

test("the periodic table has one name per place", () => {
  const at = ALL.map((i) => cell(i));
  assert.equal(new Set(at.map((c) => `${c.row},${c.column}`)).size, 118);
  const of = (s: string) => at[ELEMENTS.findIndex(([x]) => x === s)];
  assert.deepEqual(of("B"), { row: 2, column: 13 });
  assert.deepEqual(of("Og"), { row: 7, column: 18 });
  assert.deepEqual(of("Fe"), { row: 4, column: 8 });
  assert.deepEqual(of("Lu"), { row: 6, column: 3 });
  assert.deepEqual(of("La"), { row: 8, column: 3 });
  assert.deepEqual(of("No"), { row: 9, column: 16 });
});

test("the line under the table", () => {
  assert.match(scoreHtml(new Set()), /<b>0<\/b> of 118 names added.*<b>0<\/b>/);
  assert.match(scoreHtml(new Set(WITNESSES)), /<b>16<\/b> of 118 names added.*the minimum.*<b>107<\/b>/);
});
