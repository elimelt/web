import assert from "node:assert/strict";
import { test } from "node:test";
import { programs } from "../machine/programs.node.ts";
import { schedule } from "./model.ts";
import { ALL, last } from "./render.ts";

test("the recorded schedules are what the machine does", () => {
  assert.equal(Object.keys(ALL).length, 13);
  for (const key of ["1", "4", "12", "fit"]) assert.deepEqual(schedule(programs, key === "fit" ? key : Number(key)), ALL[key], key);
});

test("what the text says about them", () => {
  const ends = (key: string) => ALL[key].map((r) => r.stays.at(-1)![1]);
  const best = Math.min(...Object.keys(ALL).map((k) => last(ALL[k])));
  assert.equal(last(ALL["4"]), best);
  for (const k of ["3", "4"]) assert.equal(Math.round(last(ALL[k]) / 10), 35, "three and four tie");
  assert.ok(last(ALL["1"]) < last(ALL["12"]));
  assert.ok(ends("fit").every((t, i) => t < ends("12")[i]), "every program is done sooner under the rule");
});
