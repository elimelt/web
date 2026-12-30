import assert from "node:assert/strict";
import { test } from "node:test";
import { solve } from "#lib/schematic.ts";
import { BRANCHES, NAMES, START, amps, node, turn, type State } from "./model.ts";
import { ledger, render, sketch } from "./render.ts";

const real = solve([
  { id: "s1", kind: "V", a: "a", b: "0", value: 9 },
  { id: "s2", kind: "V", a: "b", b: "0", value: 5 },
  { id: "1", kind: "R", a: "a", b: "n", value: 1000 },
  { id: "2", kind: "R", a: "b", b: "n", value: 2000 },
  { id: "3", kind: "R", a: "0", b: "n", value: 2000 },
]);
const all: State[] = [];
for (let i = 0; i < 8; i++) all.push({ "1": !!(i & 1), "2": !!(i & 2), "3": !!(i & 4) });

test("all eight ways to draw the arrows describe the solver's one circuit", () => {
  for (const s of all) {
    assert.ok(Math.abs(node(s) - real.at("n")) < 1e-9);
    // The solver's currents all run from the far end into the node.
    for (const n of NAMES) assert.ok(Math.abs(amps(s, n) * (s[n] ? 1 : -1) - real.through(n) * 1000) < 1e-9);
  }
});

test("the numbers the note prints", () => {
  assert.equal(node(START), 5.75);
  assert.deepEqual(NAMES.map((n) => amps(START, n)), [3.25, -0.375, 2.875]);
  assert.equal(amps(turn(START, "2"), "2"), 0.375);
  const mw = [real.power("s1"), real.power("s2"), ...NAMES.map(real.power)].map((w) => w * 1000);
  [-29.25, 1.875, 10.5625, 0.28125, 16.53125].forEach((p, i) => assert.ok(Math.abs(mw[i] - p) < 1e-9));
  assert.ok(Math.abs(mw.reduce((a, b) => a + b)) < 1e-9);
});

test("every state is drawn", () => {
  for (const s of all) assert.doesNotMatch(sketch(s) + ledger(s), /NaN|undefined/);
  assert.match(render(), /5\.75 V/);
  // With every arrow pointing in, nothing is left on the other side.
  assert.match(ledger({ "1": true, "2": true, "3": true }), /= <span class="ta-side">0<\/span>/);
  assert.equal(Object.keys(BRANCHES).length, 3);
});
