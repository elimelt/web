import assert from "node:assert/strict";
import { test } from "node:test";
import data from "../../../../../../content/algorithms/probabilistic/bloom-experiments/rocksdb_loops.json" with { type: "json" };
import { perMillion } from "./render.ts";

test("the last counts agree with the rates RocksDB published for its filters", () => {
  const old = perMillion(data.old.left).at(-1)!;
  assert.ok(Math.abs(old / 2254.53 - 1) < 0.03, `${old}`);
  assert.ok(perMillion(data.new.left).at(-1)! < 1);
});

test("probes anywhere follow the formula while there is anything to count", () => {
  const share = 1 - Math.exp(-data.independent.probes / data.bitsPerKey);
  data.independent.left.slice(0, 10).forEach((v, i) => assert.ok(Math.abs(v / data.absent / share ** (i + 1) - 1) < 0.04, `probe ${i + 1}`));
});

test("probes in one line follow the exact rate for lines of unequal load", () => {
  // Absent keys per million left after each probe, from left(50, 23, i) in checks.py.
  const exact = [362531.87, 139649.15, 56523.01, 23857.35, 10442.87, 4720.23, 2195.72, 1048.22, 512.37, 255.94, 130.42, 67.71];
  exact.forEach((e, i) => assert.ok(Math.abs(perMillion(data.new.left)[i + 1] / e - 1) < 0.04, `probe ${i + 1}`));
});

test("a step of zero is one key in 512 and over a third of what the old filter lets through", () => {
  assert.ok(Math.abs(data.absent / data.old.stepZero / 512 - 1) < 0.01);
  const part = data.old.stepZeroLeft / data.old.left.at(-1)!;
  assert.ok(part > 0.36 && part < 0.39);
});
