import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { both, flip, keyOf, PATHS, settle, START, type Bit, type State } from "./model.ts";

const file = new URL("../../../../../../content/hardware/digital-design/system-verilog-experiments/lost_else.txt", import.meta.url);

test("both outputs are what Icarus prints, over 2,000 random steps", () => {
  const lines = readFileSync(file, "utf8").trim().split("\n");
  assert.equal(lines.length, 2000);
  let s: State | undefined;
  for (const line of lines) {
    const [SEL, I, J] = [...line.slice(0, 3)].map(Number) as Bit[];
    s = settle({ SEL, I, J }, s);
    assert.equal(`${keyOf(s.in)} ${s.whole} ${s.lost}`, line);
  }
  assert.equal(Object.keys(s!.seen).filter((k) => s!.seen[k].length === 2).sort().join(" "), "000 001 010 011", "two answers exactly where SEL is 0");
});

test("the two paths in the text reach the same inputs and different outputs", () => {
  const [one, zero] = [PATHS["stays-1"], PATHS["stays-0"]].map((p) => p.reduce(flip, START));
  assert.equal(keyOf(one.in), "010");
  assert.equal(keyOf(zero.in), "010");
  assert.deepEqual([one.lost, zero.lost, one.whole, zero.whole], [1, 0, 0, 0]);
  assert.ok(!both(zero));
  assert.ok(both(PATHS["stays-0"].reduce(flip, { ...START, seen: one.seen })));
});
