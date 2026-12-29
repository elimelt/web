import assert from "node:assert/strict";
import { test } from "node:test";
import results from "../../../../../../../content/systems/scheduling/5-ml-and-serving/request-scheduling-for-llm-serving/results.json" with { type: "json" };
import waits from "../../../../../../../content/systems/scheduling/5-ml-and-serving/request-scheduling-for-llm-serving/waits.json" with { type: "json" };
import { CUT, ORDER, START, place } from "./model.ts";

test("waits.py agrees with the older measure.py where both ran", () => {
  const old = results.table.conv["3.5"];
  for (const [p, name] of [[START, "mixed"], [CUT[0], "chunked-2048"], [CUT[2], "chunked-512"]] as const) {
    assert.ok(Math.abs(p.median - old[name].ttft_p50.median) < 1e-3);
    assert.ok(Math.abs(p.worst - old[name].ttft_p99.median) < 1e-3);
  }
});

test("every point is inside the plot", () => {
  for (const p of [START, ...ORDER, ...CUT]) for (const v of place(p)) assert.ok(v > 2 && v < 98, `${p.label} ${v}`);
});

test("what the text says of the plot", () => {
  assert.ok(ORDER[0].median < START.median / 8 && ORDER[0].worst > START.worst * 3.5);
  const twenty = ORDER.find((p) => p.label === "20 s")!;
  assert.ok(twenty.median < 0.6 && twenty.worst < START.worst * 1.03);
  for (const p of [START, ...ORDER]) assert.ok(CUT[2].median < p.median && CUT[2].worst < p.worst / 7);
});

test("numbers in the text and its table", () => {
  const all = waits as unknown as Record<string, Record<string, number>>;
  const has = (name: string, key: string, printed: number, off: number) => assert.ok(Math.abs(all[name][key] - printed) <= off, `${name} ${key}: ${all[name][key]}, printed ${printed}`);
  // Budget, longest gap, typical wait, worst 1%, as printed.
  for (const [n, gap, median, worst] of [[8192, 1.0, 4.6, 26], [2048, 0.22, 0.38, 11], [1024, 0.12, 0.34, 6.0], [512, 0.07, 0.29, 3.5], [256, 0.06, 53, 109]]) {
    has(`pieces of ${n} @3.5`, "gap_max", gap, gap < 1 ? 0.0051 : 0.05);
    has(`pieces of ${n} @3.5`, "median", median, median < 1 ? 0.0051 : median < 10 ? 0.05 : 0.5);
    has(`pieces of ${n} @3.5`, "worst", worst, worst < 10 ? 0.05 : 0.5);
  }
  has("whole @3.5", "gap_mean", 0.074, 0.0005);
  has("pieces of 512 @3.5", "gap_mean", 0.053, 0.0005);
  has("whole @3.5", "max", 27, 0.5);
  has("whole, shortest first @3.5", "max", 298.6, 0.1);
  has("whole, shortest first, guessed lengths @3.5", "worst", 136, 0.5);
  has("whole, shortest first @3.5", "worst", 96, 0.5);
  has("pieces of 512 @4.5", "median", 3.2, 0.05);
  has("pieces of 512, shortest first @4.5", "median", 0.7, 0.05);
  has("pieces of 512 @4.5", "worst", 20, 0.5);
  has("pieces of 512, shortest first @4.5", "worst", 154, 0.5);
  has("factor 1.5, whole, shortest first @3.5", "median", 1.2, 0.05);
  has("factor 1.5, whole, shortest first @3.5", "worst", 830, 0.5);
  has("factor 1.5, pieces of 512 @3.5", "median", 7.4, 0.05);
  has("factor 1.5, pieces of 512 @3.5", "worst", 41, 0.5);
  has("trace", "price_mean", 1587.3, 0.1);
});
