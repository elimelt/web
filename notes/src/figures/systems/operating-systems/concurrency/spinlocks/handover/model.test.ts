import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { LOCKS, MAX, handover } from "./model.ts";
import { render, summary } from "./render.ts";

const python = JSON.parse(readFileSync("content/systems/operating-systems/concurrency/spinlocks-experiments/handover.json", "utf8")).one_release;

test("the counts are those of handover.py, which tracks the caches' states", () => {
  for (let n = 1; n <= MAX; n++) for (const lock of LOCKS) {
    const { entered, total } = handover(lock, n);
    const [there, all] = python[n][lock];
    assert.equal(total, all, `${lock} ${n}`);
    // The ticket lock's next owner is anywhere among the loads: the script has the mean.
    if (lock === "ticket") assert.ok(Math.abs(entered - there) <= 0.6, `${entered} ${there}`);
    else assert.equal(entered, there);
  }
});

test("waiter 1 is the next owner, and one unlock is drawn", () => {
  for (let n = 1; n <= MAX; n++) for (const lock of LOCKS) {
    const { requests, entered } = handover(lock, n);
    assert.equal(requests[entered - 1]!.core, 1);
    assert.equal(requests.filter((r) => r.kind === "U").length, 1);
    assert.ok(requests.every((r) => r.core <= n));
  }
});

test("the figure opens with the numbers in the text", () => {
  assert.match(summary("ttas", 4), /<b>6<\/b>.*<b>11<\/b> in all/);
  assert.match(summary("ticket", 4), /<b>5<\/b> in all/);
  assert.match(summary("mcs", 8), /<b>3<\/b>.*<b>3<\/b> in all/);
  assert.match(render(), /no end/);
});
