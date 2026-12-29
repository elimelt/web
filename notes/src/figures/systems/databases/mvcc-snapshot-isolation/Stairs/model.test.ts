import assert from "node:assert/strict";
import test from "node:test";
import { NOW, states, steps } from "./model.ts";

// Independent: ask whether any snapshot, now or later, falls inside a version's life.
const slow = (idle: number) =>
  steps.map(({ from, to }) => {
    const end = to ?? Infinity;
    if ([idle, NOW].some((s) => from <= s && s < end)) return "seen";
    return end > idle ? "held" : "gone";
  });

test("the states agree with asking each snapshot", () => {
  for (let i = 0; i <= 200; i++) assert.deepEqual(states((i / 200) * NOW), slow((i / 200) * NOW));
});

test("at the start one dead version is needed and 21 are not", () => {
  const n = (k: string) => states(0).filter((s) => s === k).length;
  assert.deepEqual([steps.length, n("seen"), n("held"), n("gone")], [23, 2, 21, 0]);
});

test("with the snapshot at the end only the current version stays", () => {
  assert.equal(states(NOW).filter((s) => s !== "gone").length, 1);
});
