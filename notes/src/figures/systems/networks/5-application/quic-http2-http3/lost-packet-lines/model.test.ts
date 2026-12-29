// The figure against receiver.py, the Python receiver printed in the note, fed
// the same packets one by one. How many packets arrive before the second copy
// comes from an event-driven simulation of the loss (model_reference.py).
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { BEHIND, TOTAL, fates, moved, name, tally, wire, type Lines, type Order } from "./model.ts";
import { START, render, scoreHtml } from "./render.ts";

const cases: { order: Order; lost: number; seen: number; tcp: number[]; quic: number[] }[] = JSON.parse(readFileSync(new URL("./fixture.json", import.meta.url), "utf8"));

test("every loss holds the packets the receiver holds", () => {
  assert.equal(cases.length, 2 * TOTAL);
  for (const c of cases) {
    for (const lines of ["tcp", "quic"] as Lines[]) {
      const f = fates(lines, c.order, c.lost);
      const tag = `${lines} ${c.order} ${c.lost}`;
      assert.deepEqual(f.flatMap((x, i) => (x === "held" ? [i] : [])), c[lines], tag);
      assert.equal(f.filter((x) => x !== "coming").length, c.seen, tag);
      assert.equal(f[c.lost], "lost");
    }
  }
});

test("both orders send every packet of every response once", () => {
  for (const order of ["mixed", "turn"] as Order[]) assert.equal(new Set(wire(order).map(name)).size, TOTAL);
});

test("what the note says about its states", () => {
  assert.equal(BEHIND, 23);
  // As drawn first: B2 is lost.
  assert.equal(name(wire(START.order)[START.lost]), "B2");
  const t = tally("tcp", "mixed", 7);
  assert.deepEqual([t.held, t.arrived, t.waiting.length], [23, 30, 6]);
  const q = tally("quic", "mixed", 7);
  assert.deepEqual([q.held, q.waiting], [3, [1]]);
  assert.deepEqual(t.complete, []);
  // One at a time, with B2 lost again: C and D are complete and wait.
  assert.equal(name(wire("turn")[9]), "B2");
  const one = tally("tcp", "turn", 9);
  assert.deepEqual([one.held, one.waiting, one.complete], [23, [1, 2, 3, 4], [2, 3]]);
  assert.deepEqual([tally("quic", "turn", 9).held, tally("quic", "turn", 9).waiting], [6, [1]]);
});

test("changing the order keeps the same packet lost", () => {
  assert.equal(moved("mixed", "turn", START.lost), 9);
  for (let i = 0; i < TOTAL; i++) {
    const j = moved("mixed", "turn", i);
    assert.equal(name(wire("turn")[j]), name(wire("mixed")[i]));
    assert.equal(moved("turn", "mixed", j), i);
  }
});

test("a complete response only ever waits under TCP", () => {
  for (const order of ["mixed", "turn"] as Order[]) {
    for (let lost = 0; lost < TOTAL; lost++) assert.deepEqual(tally("quic", order, lost).complete, []);
  }
});

test("QUIC never holds more than one response, and never more packets than TCP", () => {
  for (const order of ["mixed", "turn"] as Order[]) {
    for (let lost = 0; lost < TOTAL; lost++) {
      assert.ok(tally("quic", order, lost).waiting.length <= 1);
      assert.ok(tally("quic", order, lost).held <= tally("tcp", order, lost).held);
    }
  }
});

test("the drawing says so in words", () => {
  assert.match(render(), /23<\/b> of 30 arrived packets wait, from all six responses\. None of them is complete\./);
  assert.match(render(), /3<\/b> of 30 arrived packets wait, from response B\./);
  assert.match(scoreHtml("tcp", { order: "turn", lost: 9 }), /23<\/b> of 32 .* from responses B, C, D and E\. C and D have arrived complete\./);
  assert.match(scoreHtml("quic", { order: "turn", lost: 7 }), /Nothing that arrived has to wait/);
});
