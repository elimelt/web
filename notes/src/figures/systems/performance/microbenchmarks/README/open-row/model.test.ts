import assert from "node:assert/strict";
import { test } from "node:test";
import { ROWS, ns, run, steps } from "./model.ts";
import { START, log, render } from "./render.ts";

test("16, 32 and 48 ns: same row, idle bank, another row open", () => {
  assert.deepEqual(run([[2, 3], [2, 6], [4, 5], [4, 5], [2, 1]]).map(ns), [32, 16, 48, 16, 48]);
});

test("against a bank driven command by command", () => {
  // Reference: the bit lines are either at rest or hold one row. Issue the only legal command until the data is out.
  let seed = 7;
  const random = (m: number) => (seed = (seed * 48271) % 2147483647) % m;
  const asked = Array.from({ length: 500 }, () => [1 + random(ROWS), 1] as [number, number]);
  let lines: number | "rest" = "rest";
  const times = asked.map(([row]) => {
    let t = 0;
    for (;;) {
      t += 16;
      if (lines === row) return t; // the read itself
      lines = lines === "rest" ? row : "rest";
    }
  });
  assert.deepEqual(run(asked).map(ns), times);
});

test("the first load after an idle bank never closes anything", () => {
  assert.deepEqual(steps(null, 1), ["open", "read"]);
  assert.equal(ns(run(START)[0]), 32);
});

test("the log always has four lines, so the page doesn't move", () => {
  for (let k = 1; k < 9; k++) assert.equal(log(run(Array.from({ length: k }, (_, i) => [1 + (i % 3), 1]))).match(/<li/g)?.length, 4);
  assert.doesNotMatch(render(), /NaN|undefined/);
});
