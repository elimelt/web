import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { address, flipBit, flipInput, hex, named, output, pathOf, START, TABLES, used } from "./model.ts";

const here = (f: string) => readFileSync(new URL(`../../../../../content/hardware/digital-design/${f}`, import.meta.url), "utf8");

test("the adder's tables have the contents that counter.py prints", () => {
  const said = here("fpga-fabric-experiments/counter.txt");
  assert.match(said, new RegExp(`sum, +i0 ignored +${hex(TABLES.sum)}\\n`));
  assert.match(said, new RegExp(`carry, i0 ignored +${hex(TABLES.carry)}\\n`));
  assert.match(said, new RegExp(`parity .* ${hex(TABLES.parity)}\\n`));
  assert.equal(hex(TABLES.and), "8000");
});

test("a table reads out the bit that its inputs number", () => {
  for (let at = 0; at < 16; at++) {
    const [c, b, a] = [...address(at)].map(Number);
    assert.equal(output({ init: TABLES.sum, at }), (a + b + c) % 2);
    assert.equal(output({ init: TABLES.carry, at }), a + b + c > 1 ? 1 : 0);
  }
  assert.equal(output(START), 1);
  assert.equal(output(flipInput(START, 2)), 0);
  assert.equal(output(flipBit(START, START.at)), 0);
  assert.equal(output(flipBit(START, 3)), 1);
});

test("inputs that can't change the output are left out", () => {
  assert.deepEqual(used(TABLES.sum), [1, 2, 3]);
  assert.deepEqual(used(TABLES.parity), [0, 1, 2, 3]);
  assert.deepEqual(used(0), []);
  assert.deepEqual(used(0xaaaa), [0]);
});

test("states in the text are tables", () => {
  assert.deepEqual(named("carry 1100", START), { init: 0xfcc0, at: 12 });
  assert.deepEqual(named("6996", START), { init: 0x6996, at: START.at });
  assert.throws(() => named("total", START));
});

test("the drawn path is the one nextpnr reported for the 8-bit counter", () => {
  const runs = here("static-timing-analysis-experiments/results.jsonl").trim().split("\n").map((l) => JSON.parse(l));
  const eight = runs.filter((r) => r.design === "counter" && r.W === 8);
  assert.equal(eight.length, 5);
  for (const r of eight) assert.equal(Math.round(r.path_ns * 1000), pathOf(8));
});
