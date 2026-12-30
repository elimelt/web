import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { ACROSS, ALL_CLOSED, ALL_OPEN, CUTS, EVERY, START, WIRES, checks, circuit, display, known, note, snap, value, watts, type State } from "./model.ts";
import { render } from "./render.ts";

const near = (a: number, b: number): void => assert.ok(Math.abs(a - b) < 1e-9 * Math.max(1, Math.abs(b)), `${a} is not ${b}`);
const nodes = JSON.parse(readFileSync("content/hardware/signal-conditioning/lecture-notes/lecture-4-experiments/nodes.json", "utf8"));
const all = (closed: boolean): State => ({ ...START, closed, seenClosed: closed, taken: new Set(EVERY) });

test("the figure's circuit agrees with nodes.py and with the closed forms", () => {
  near(circuit(false).at("B"), nodes.open.out);
  near(circuit(true).at("B"), nodes.closed.out);
  near(value("i1", false), 120 / 11);
  near(value("i1", true), 20);
  assert.deepEqual([watts(all(true), "supply"), watts(all(true), "r1"), watts(all(true), "r2"), watts(all(true), "load")].map((w) => Math.round(w! * 1e6) / 1e6), [2400, 400, 1000, 1000]);
  near(watts(all(false), "supply")!, 14400 / 11);
});

test("every check balances once all is read", () => {
  for (const closed of [false, true])
    for (const [left, ...right] of Object.values(checks(all(closed), closed))) near(left!, right.reduce<number>((s, x) => s + x!, 0));
});

test("at the start one reading and what follows from it are missing", () => {
  assert.deepEqual(checks(START, false).amps.map((x) => x === null), [false, true, false]);
  assert.deepEqual(checks(START, false).watts.map((x) => x === null), [false, false, true, false]);
  assert.ok(checks(START, true).volts.every((x) => x === null));
  const done = note({ ...START, cut: "i2" });
  near(known(done, "i2")!, 120 / 11);
  near(display(done).value, 120 / 11);
});

test("probes snap to a wire and know its node; across the open switch they read the output", () => {
  assert.equal(snap([60, 40]).node, "A");
  assert.equal(snap([190, 90]).node, "B");
  assert.equal(snap([320, 90]).node, "D");
  assert.equal(snap([120, 240]).node, "0");
  for (const [node, a, b] of WIRES) assert.equal(snap([(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]).node, node);
  for (const pair of Object.values(ACROSS)) for (const t of pair) assert.deepEqual([snap(t.at).node, snap(t.at).at], [t.node, t.at]);
  for (const pair of Object.values(CUTS)) for (const p of pair) assert.deepEqual(snap(p).at, p);
  const [plus, minus] = ACROSS.switch;
  near(display({ ...START, plus, minus }).value, 1200 / 11);
  near(display({ ...START, closed: true, plus, minus }).value, 0);
});

test("the first figure starts with the open rows full and the closed ones empty, the second with all of them full", () => {
  assert.ok(Object.values(checks(ALL_OPEN, false)).flat().every((x) => x !== null));
  assert.ok(Object.values(checks(ALL_OPEN, true)).flat().every((x) => x === null));
  for (const closed of [false, true]) assert.ok(Object.values(checks(ALL_CLOSED, closed)).flat().every((x) => x !== null));
});

test("a swapped pair of probes reads negative and still counts as that part", () => {
  const s = note({ ...START, taken: new Set(), plus: ACROSS.v1[1], minus: ACROSS.v1[0] });
  near(display(s).value, -120 / 11);
  assert.ok(s.taken.has("v1"));
});

test("every state draws", () => {
  for (const s of [START, ALL_OPEN, ALL_CLOSED, all(false), all(true), { ...all(true), cut: "iL" as const }]) assert.doesNotMatch(render(s), /NaN|undefined/);
});
