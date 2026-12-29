import assert from "node:assert/strict";
import { test } from "node:test";
import { check, parse } from "./model.ts";

const of = (text: string) => check(parse(text).tasks);

test("the sets named in the text", () => {
  const pair = of("2/5, 4/7");
  assert.deepEqual(pair.rows.map((r) => r.steps), [[2], [4, 6, 8]]);
  assert.ok(!pair.fixed && pair.edf);
  const harmonic = of("2/4\n2/8\n4/16");
  assert.ok(harmonic.fixed && harmonic.load === 1);
  const low = of("21/50, 30/70");
  assert.ok(!low.fixed && low.load < 0.85, String(low.load));
  assert.ok(of("2/5, 3/7").fixed);
  assert.ok(!of("3/4, 2/5").edf);
});

test("order in the text doesn't matter, and nonsense is explained", () => {
  assert.deepEqual(parse("4/7\n2/5").tasks, parse("2 5; 4:7").tasks);
  for (const bad of ["", "x", "7/5", "0/5", "1.5/3", "1/99999999", "1/9,".repeat(9)]) assert.ok(parse(bad).problem, bad);
});

test("the slowest accepted input stays quick", () => {
  assert.ok(of("99999/100000, 1/100000").fixed);
  const v = of("1/2, 1/3, 1/7, 1/43, 50/99999");
  assert.equal(v.rows.length, 5);
});
