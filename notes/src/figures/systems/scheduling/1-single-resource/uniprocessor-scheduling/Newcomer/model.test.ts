import assert from "node:assert/strict";
import { test } from "node:test";
import { LATEST, RULE, TASKS, run } from "./model.ts";
import reference from "./reference.json" with { type: "json" }; // written by share.py, for every place of the slider

test("agrees with the note's Python at every setting", () => {
  assert.equal(Object.keys(reference).length, LATEST + 1);
  for (const [first, ran] of Object.entries(reference)) assert.equal(run(Number(first)).ran.map((i) => TASKS[i].name).join(""), ran);
});

test("the waits the text names", () => {
  assert.equal(RULE, 62);
  const waits = (first: number) => run(first).gap.map((g) => g.length);
  assert.deepEqual(waits(2), [31, 34, 2]);
  assert.deepEqual(waits(RULE), [3, 5, 2]);
  assert.deepEqual(waits(LATEST), [3, 5, 18]);
  // No other due date makes the longest wait of anyone shorter.
  const least = Math.min(...Object.keys(reference).map((f) => Math.max(...waits(Number(f)))));
  assert.equal(Math.max(...waits(RULE)), least);
});
