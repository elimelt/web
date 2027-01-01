import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import data from "./data.json" with { type: "json" };
import { RULES, each, medians, pick, read, type Line } from "./model.ts";

const runs = read(readFileSync(new URL("../../../../../../../content/systems/networks/linux-stack/several-cores-experiments/price.jsonl", import.meta.url), "utf8"));
const lines: Line[] = ["alone", "spread", "single"];

test("the figure draws the medians of the recorded runs", () => {
  for (const line of lines) {
    assert.deepEqual(data[line], medians(runs, line));
    assert.deepEqual(data.runs[line], each(runs, line));
    for (const n of RULES) assert.equal(pick(runs, line, n).length, 9);
  }
});

test("the medians say what the text says of them", () => {
  const at = (line: Line, rules: number): number => data[line][RULES.indexOf(rules)];
  assert.ok(Math.abs(at("spread", 0) / at("alone", 0) - 0.6) < 0.02, "40% slower with no rules");
  assert.ok(Math.abs(at("spread", 40) / at("alone", 40) - 1) < 0.05, "the lines cross at about 40");
  assert.ok(Math.abs(at("spread", 160) / at("alone", 160) - 2) < 0.1, "twice as fast with 160");
  for (const n of RULES) assert.ok(at("single", n) < 1.02 * at("alone", n), `one flow gains nothing with ${n} rules`);
  const trips = pick(runs, "spread", 0).map((r) => r.offered / r.woken);
  assert.ok(Math.min(...trips) > 28 && Math.max(...trips) < 38, "30 or so packets for each interrupt");
});
