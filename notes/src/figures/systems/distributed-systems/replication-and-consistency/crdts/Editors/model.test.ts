// The two named rules against outside references, on 80 recorded sessions of two
// people: "left" must give what Automerge 3.5.0 gave, "either" what a separate
// Python Fugue gave (crdts-experiments/reference-sessions.json).
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { BASE, Copy, SCENES, alone, merge, typedBetween, type Rule } from "./model.ts";

const file = new URL("../../../../../../../content/systems/distributed-systems/replication-and-consistency/crdts-experiments/reference-sessions.json", import.meta.url);
const { sessions } = JSON.parse(readFileSync(file, "utf8"));

function replay(rule: Rule, s: any): string {
  const o = new Copy("0", rule);
  const c: Record<string, Copy> = { A: new Copy("A", rule), B: new Copy("B", rule) };
  [...s.base].forEach((ch: string, i: number) => {
    const op = o.step({ ins: i, ch });
    c.A.receive(op);
    c.B.receive(op);
  });
  let out: Record<string, any[]> = { A: [], B: [] };
  for (const a of s.actions) {
    if (a.sync) {
      for (const op of out.A) c.B.receive(op);
      for (const op of out.B) c.A.receive(op);
      for (const op of out.B) c.A.receive(op); // twice does no harm
      out = { A: [], B: [] };
    } else out[a.r].push(c[a.r].step("del" in a ? { del: a.del } : { ins: a.ins, ch: a.ch }));
  }
  assert.equal(c.A.text(), c.B.text());
  return c.A.text();
}

test("names after the left neighbour: as Automerge", () => {
  assert.equal(sessions.length, 80);
  for (const s of sessions) assert.equal(replay("left", s), s.automerge);
});
test("names after either neighbour: as the Python Fugue", () => {
  for (const s of sessions) assert.equal(replay("either", s), s.fugue);
});

test("what the note says about each scene", () => {
  const both = (rule: Rule, scene: string) => {
    const m = merge(rule, BASE, SCENES[scene]);
    return [m.Iris.text(), m.Omar.text()];
  };
  assert.deepEqual(both("positions", "meet"), ["Meet at 7he cafe at 6", "Meet at the cafe at 7"]);
  assert.deepEqual(both("left", "meet"), Array(2).fill("Meet at the cafe at 7"));
  assert.deepEqual(both("left", "gap"), Array(2).fill("Meet at 7the cafe at "));
  assert.deepEqual(both("left", "both"), Array(2).fill("Meet at 75"));
  assert.deepEqual(both("left", "gone"), Array(2).fill("7"));
});

test("typing in the boxes gives the text typed", () => {
  for (const [a, b] of [["Meet at 6", "Meet at 7"], ["", "x"], ["aaa", "aa"], ["abc", ""], ["a😀b", "a😀cb"]]) assert.equal(alone(a, typedBetween(a, b)), b);
});
test("a long text does not overflow the walk", () => {
  const m = merge("left", "x".repeat(3000), { Iris: [{ ins: 3000, ch: "y" }], Omar: [] });
  assert.equal(m.Omar.text().length, 3001);
});
