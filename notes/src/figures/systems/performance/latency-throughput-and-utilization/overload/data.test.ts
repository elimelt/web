import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { bins } from "./data.ts";

const file = new URL("../../../../../../content/systems/performance/latency-throughput-and-utilization-experiments/results.json", import.meta.url);

test("the strips hold the first recorded overload run, value for value", () => {
  const recorded = JSON.parse(readFileSync(file, "utf8")).overload[0].bins;
  bins.forEach((b, i) => {
    assert.equal(b[0], recorded[i].offered);
    assert.equal(b[1], recorded[i].completed);
    assert.equal(b[2], Math.round(recorded[i].mean_ms));
  });
  assert.equal(bins.length, 44);
});

test("in all three runs what piles up is what gets paid back", () => {
  for (const run of JSON.parse(readFileSync(file, "utf8")).overload) {
    const sum = (from: number, to: number) =>
      run.bins.filter((b: { t: number }) => b.t >= from && b.t < to).reduce((s: number, b: { offered: number; completed: number }) => s + (b.offered - b.completed) / 4, 0);
    const owed = sum(3, 7);
    assert.ok(owed > 770 && owed < 850);
    assert.ok(Math.abs(owed + sum(7, 9)) < 5);
  }
});
