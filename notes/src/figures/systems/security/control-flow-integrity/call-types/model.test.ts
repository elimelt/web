import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import data from "./data.json" with { type: "json" };
import { CALLS, find, MARKED, POINTED, STARTS, TYPES, typeAt } from "./model.ts";
import { callAt, drawing, render, say, x } from "./render.ts";

test("the figure's data is what classes.py wrote", () => {
  const at = new URL("../../../../../../content/systems/security/control-flow-integrity-experiments/classes.json", import.meta.url);
  assert.deepEqual(data, JSON.parse(readFileSync(at, "utf8")));
});

test("the bars cover every checked call, widest set first", () => {
  assert.equal(STARTS[TYPES.length], CALLS);
  TYPES.forEach((t, i) => {
    assert.ok(i === 0 || TYPES[i - 1].accepted >= t.accepted);
    assert.ok(t.pointed <= t.accepted && t.accepted <= MARKED);
    assert.ok(t.examples.length === Math.min(5, t.accepted));
  });
  assert.ok(POINTED < MARKED);
});

test("the counts in the text", () => {
  const each = TYPES.flatMap((t) => Array<number>(t.calls).fill(t.accepted)).sort((a, b) => a - b);
  assert.equal(each[CALLS / 2], data["median functions accepted per call"]);
  assert.equal(each.filter((n) => n <= 10).length, data["calls that accept 10 or fewer"]);
  assert.deepEqual([MARKED, POINTED], [3907, 1111]);
  assert.equal(TYPES[find("void (client *)")].accepted, 374);
  assert.equal(TYPES[find("void (void *)")].hash, "a488ebfc");
});

test("a click selects the bar under it", () => {
  TYPES.forEach((_, i) => assert.equal(typeAt(callAt(x((STARTS[i] + STARTS[i + 1]) / 2))), i));
  assert.equal(typeAt(-5), 0);
  assert.equal(typeAt(CALLS + 5), TYPES.length - 1);
});

test("every state draws without a gap", () => {
  TYPES.forEach((_, i) => assert.doesNotMatch(drawing(i) + say(i), /NaN|undefined|Infinity|null/));
  assert.match(render(), /374|38 functions/);
});
