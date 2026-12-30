import assert from "node:assert/strict";
import { test } from "node:test";
import { TASKS, type Task, edf } from "./model.ts";

test("one queue makes C late by a millisecond, a processor of its own never does", () => {
  assert.deepEqual(edf(TASKS, 2, 12, false).late, [{ task: "C", due: 11, done: 12 }]);
  assert.deepEqual(edf(TASKS, 2, 110, true).late, []);
});

test("the load is 65% of the two processors", () => {
  const load = TASKS.reduce((sum, t) => sum + t.cost / t.period, 0);
  assert.equal(Math.round((load / 2) * 100), 65);
});

test("the same misses just above half, as the short tasks shrink", () => {
  // 1 ms in 100 twice, and 100 ms in 100.5, in half milliseconds.
  const tasks: Task[] = [
    { name: "A", cost: 2, period: 200, home: 0 },
    { name: "B", cost: 2, period: 200, home: 0 },
    { name: "C", cost: 200, period: 201, home: 1 },
  ];
  const load = tasks.reduce((sum, t) => sum + t.cost / t.period, 0) / 2;
  assert.ok(load < 0.51);
  assert.equal(edf(tasks, 2, 202, false).late.length, 1);
  assert.deepEqual(edf(tasks, 2, 1005, true).late, []);
});

test("on one processor every plan is the usual EDF: no miss up to full load", () => {
  const tasks: Task[] = [
    { name: "A", cost: 2, period: 5, home: 0 },
    { name: "B", cost: 4, period: 7, home: 0 },
  ];
  assert.deepEqual(edf(tasks, 1, 35, false).late, []);
});
