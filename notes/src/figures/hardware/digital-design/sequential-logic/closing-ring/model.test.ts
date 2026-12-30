import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { LATEST, FROM, TO, UNIT, inside, outcome, run } from "./model.ts";
import { readout, render, scene } from "./render.ts";

const lines = (file: string) => readFileSync(`content/hardware/digital-design/sequential-logic-experiments/${file}.txt`, "utf8").trim().split("\n");
const recorded = lines("closing-ring");

test("same changes at the same ticks as iverilog, for every place of the slider, both ways round", () => {
  assert.equal(recorded.length, 46);
  for (const line of recorded) {
    const [left, final] = line.split(" = ");
    const [old, x, ...changes] = left.split(" ");
    const r = run(Number(x));
    const mine = (name: "mf" | "sf") => r[name].at.filter((t) => t < 260);
    const theirs = (c: string) => changes.filter((w) => w[0] === c).map((w) => Number(w.slice(1)));
    assert.deepEqual(mine("mf"), theirs("r"), `ring, x = ${x}`);
    assert.deepEqual(mine("sf"), theirs("q"), `Q, x = ${x}`);
    // The Verilog run prints Q at tick 260, which is also where ours ends.
    assert.equal(mine("sf").length % 2 === 1, final !== old, `end, x = ${x}`);
  }
});

test("the ring rule: under one gate of new value is lost, over two is kept, between them neither wins", () => {
  for (let x = FROM; x <= LATEST; x++) {
    const fresh = Math.max(0, Math.min(3, 1 - x / UNIT));
    const kind = outcome(run(x)).kind;
    const expected = fresh < 1 ? "old" : fresh <= 2 ? "never" : x <= -3 * UNIT ? "on time" : "late";
    assert.equal(kind, expected, `x = ${x}`);
    if (kind === "late") assert.equal((outcome(run(x)) as { at: number }).at, 6 + x / UNIT);
  }
});

test("pieces in the first ring at the moment its door shuts add up to 1 - x", () => {
  for (let x = -40; x <= 20; x += 5) {
    const r = run(x);
    const held = (["in1", "m", "mi"] as const).flatMap((n) => inside(r, n, UNIT)).filter((p) => p.fresh).reduce((s, p) => s + p.b - p.a, 0);
    assert.ok(Math.abs(held - (1 - x / UNIT)) < 1e-9, `x = ${x}: ${held}`);
  }
});

test("every state draws, without NaN", () => {
  for (let x = FROM; x <= LATEST; x += 5)
    for (let t = FROM; t <= TO; t += 7) assert.doesNotMatch(scene(run(x), t), /NaN|undefined/);
  assert.match(readout(run(-20)), /never/i);
  assert.match(render(), /<svg/);
});

test("the first door's inverter moves the bad window and leaves it one gate wide", () => {
  // Q flips more than once exactly when D changes in the window, in ticks.
  const window = (file: string) => {
    const bad = lines(file).filter((l) => (l.match(/ q-?\d/g) ?? []).length > 1).map((l) => Number(l.split(" ")[1]));
    return [Math.min(...bad), Math.max(...bad)];
  };
  assert.deepEqual(window("closing-ring"), [-20, 0]);
  assert.deepEqual(window("closing-ring-slow-door"), [0, 20]);
  assert.deepEqual(window("closing-ring-fast-door"), [-35, -20]); // from -39 to -19 on a finer grid
});

test("Q comes 10% later than usual when D changes 2.7 gates before the edge", () => {
  assert.deepEqual(outcome(run(-2.7 * UNIT)), { kind: "late", at: 3.3 });
});
