import assert from "node:assert/strict";
import { test } from "node:test";
import { MEAN, ROWS, ranking, span, type Key } from "./model.ts";

test("the shares cover every job and give back the mean response", () => {
  assert.equal(Math.round(ROWS.reduce((s, r) => s + r.share, 0)), 100);
  for (const key of Object.keys(MEAN) as Key[]) {
    const mean = ROWS.reduce((s, r) => s + (r.share / 100) * r.time[key], 0);
    assert.ok(Math.abs(mean / MEAN[key] - 1) < 0.01, `${key}: ${mean} for ${MEAN[key]}`);
  }
  // The trace's mean duration is 3.35 s.
  assert.ok(Math.abs(ROWS.reduce((s, r) => s + (r.share / 100) * r.size, 0) / 3.35 - 1) < 0.03);
});

test("the claims in the text", () => {
  const order = (row: number) => ranking(row, ["fifo", "sjf", "ps", "fb", "srpt"]).map((r) => r.key);
  assert.deepEqual(order(2), ["srpt", "fb", "ps", "sjf", "fifo"]);
  assert.deepEqual(order(12), ["fifo", "sjf", "ps", "srpt", "fb"]);
  // FIFO overtakes SRPT within the longest 0.5%, round robin within the longest 0.1%.
  ROWS.forEach((r, i) => {
    assert.equal(r.time.srpt < r.time.fifo, i < 10);
    assert.equal(r.time.srpt < r.time.ps, i < 12);
  });
  const at = (row: number, key: Key) => span(ROWS[row].time[key]);
  assert.deepEqual([at(5, "mlfq"), at(5, "fb")], ["376 ms", "373 ms"]);
  assert.deepEqual([at(7, "mlfq"), at(7, "ps"), at(7, "fb")], ["47 s", "52 s", "7.2 s"]);
  assert.deepEqual([at(12, "srpt"), at(12, "ps"), at(12, "fifo")], ["1.5 h", "1.2 h", "15 min"]);
  assert.equal(span(ROWS[0].time.srpt_est1), "6.8 s");
});

test("times in words", () => {
  assert.deepEqual([0.000856, 0.018, 0.996, 47.6, 99.6, 462, 3340, 6410].map(span), ["0.86 ms", "18 ms", "1 s", "48 s", "1.7 min", "7.7 min", "56 min", "1.8 h"]);
});
