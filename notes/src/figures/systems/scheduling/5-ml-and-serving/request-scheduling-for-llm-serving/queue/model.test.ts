import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { CUT, ORDER, START, X, Y, place } from "./model.ts";

const waits = JSON.parse(readFileSync("content/systems/scheduling/5-ml-and-serving/request-scheduling-for-llm-serving/waits.json", "utf8")) as Record<string, Record<string, number>>;

/** The stored value rounds to what is printed. */
const has = (name: string, key: string, printed: string, unit = 1) => {
  const digits = printed.split(".")[1]?.length ?? 0;
  assert.equal((waits[name][key] / unit).toFixed(digits), printed, `${name} ${key}`);
};

test("every point is inside the plot", () => {
  for (const p of [START, ...ORDER, ...CUT]) for (const v of place(p)) assert.ok(v > 2 && v < 98, `${p.label} ${v}`);
});

test("each line of the plot is about three times the last", () => {
  for (const { ticks } of [X, Y]) ticks.slice(1).forEach((v, i) => assert.ok(v / ticks[i] >= 3 && v / ticks[i] < 3.4));
});

test("the table", () => {
  for (const [name, gap, calm, median, worst] of [
    ["whole", "1.0", "0.16", "7.7", "164"],
    ["pieces of 2048", "0.30", "0.16", "0.97", "65"],
    ["pieces of 1024", "0.16", "0.20", "0.36", "17"],
    ["pieces of 512", "0.09", "0.22", "0.39", "15"],
  ]) {
    has(`${name} @3.5`, "gap_max", gap);
    has(`${name} @2.5`, "median", calm);
    has(`${name} @3.5`, "median", median);
    has(`${name} @3.5`, "worst", worst);
  }
  has("pieces of 256 @3.5", "gap_max", "0.07");
  has("pieces of 256 @2.5", "median", "1.4");
  assert.ok(waits["pieces of 256 @3.5"].median > 240 && waits["pieces of 256 @3.5"].worst > 660);
});

test("what the text says of order", () => {
  has("whole, shortest first @3.5", "median", "0.53");
  has("whole, shortest first @3.5", "worst", "13", 60);
  has("whole, shortest first @3.5", "max", "33", 60);
  has("whole, shortest first, limit 120 @3.5", "median", "0.93");
  assert.ok(waits["whole, shortest first, limit 120 @3.5"].worst <= waits["whole @3.5"].worst);
  has("whole, shortest first, limit 30 @3.5", "median", "3.1");
  assert.ok(waits["whole, shortest first, guessed lengths @3.5"].median < 0.53);
  has("whole, shortest first @2.5", "median", "0.16");
});

test("what the text says of seats and assumptions", () => {
  has("whole @3.5", "gap_mean", "80", 1e-3);
  has("pieces of 512 @3.5", "gap_mean", "55", 1e-3);
  for (const [name, seats] of [["whole @3.5", 57], ["pieces of 512 @3.5", 39]] as const) {
    assert.equal(Math.round(3.5 * waits[name].gap_mean * (waits.trace.mean_answer - 1)), seats);
  }
  const small = waits["pieces of 256 @3.5"];
  assert.equal(Math.round(small.writing), 36);
  assert.equal(Math.round(small.gap_mean * 1000), 57);
  assert.equal(Math.round(3.5 * waits.trace.mean_prompt / 100), 41);
  has("pieces of 512, extra 1.1 @3.5", "median", "0.72");
  has("pieces of 512, extra 1.1 @3.5", "worst", "70");
  assert.ok(waits["256 seats, pieces of 512 @3.5"].median > waits["256 seats, whole @3.5"].median);
  assert.ok(waits["256 seats, pieces of 512 @3.5"].worst > waits["256 seats, whole @3.5"].worst);
  has("256 seats, pieces of 1024 @4.5", "median", "0.54");
  has("256 seats, whole @4.5", "median", "1.3");
  const t = waits.trace;
  assert.ok(t.price_p99 / t.price_p1 > 17 && Math.round(800_000 / t.price_mean) === 504);
  assert.ok(t.requests === 17300 && t.quietest_5min < 3 && t.busiest_5min > 4.7 && Math.abs((1 + t.kendall_tau) / 2 - 0.75) < 0.03);
});
