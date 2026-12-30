import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { chainOrders, edge, isChain, move, REGS, say, START, wiring, type Block, type Sig } from "./model.ts";

const file = new URL("../../../../../../content/hardware/digital-design/system-verilog-experiments/shift_orders.json", import.meta.url);
const recorded: (Block & { d: Sig[]; trace: string[] })[] = JSON.parse(readFileSync(file, "utf8"));

test("the wiring is what Yosys builds, for all 48 blocks", () => {
  assert.equal(recorded.length, 48);
  for (const r of recorded) assert.deepEqual(REGS.map((q) => wiring(r)[q]), r.d, JSON.stringify(r));
});

test("the values are what Icarus prints, for all 48 blocks", () => {
  for (const r of recorded) {
    let now: Record<Sig, string> = { d: "x", q1: "x", q2: "x", q3: "x" };
    const seen = [..."1011"].map((d) => {
      now = edge(r, { ...now, d });
      return now.q1 + now.q2 + now.q3;
    });
    assert.deepEqual(seen, r.trace, JSON.stringify(r));
  }
});

test("one order in six with =, all six with <=", () => {
  const chains = (op: string) => recorded.filter((r) => r.ops.every((o) => o === op) && isChain(wiring(r)));
  assert.deepEqual(chains("=").map((r) => r.order), [[2, 1, 0]]);
  assert.equal(chains("<=").length, 6);
  for (const r of recorded) assert.equal(chainOrders(r), recorded.filter((o) => o.ops.join() === r.ops.join() && isChain(wiring(o))).length);
});

test("moving a line and saying what came out", () => {
  assert.deepEqual(move([0, 1, 2], 0, 2), [1, 2, 0]);
  assert.deepEqual(move([0, 1, 2], 2, -4), [2, 0, 1]);
  assert.equal(say(wiring(START)), "q1, q2 and q3 all load d.");
  assert.equal(say({ q1: "d", q2: "d", q3: "q2" }), "q1 and q2 both load d, q3 loads q2.");
  assert.match(say({ q1: "d", q2: "q1", q3: "q2" }), /^A chain/);
});
