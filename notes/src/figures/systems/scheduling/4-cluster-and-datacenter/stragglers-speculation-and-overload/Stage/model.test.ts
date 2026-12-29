import assert from "node:assert/strict";
import test from "node:test";
import { outcome, extra } from "./model.ts";
import { readout, render } from "./render.ts";
import stage from "./stage.json" with { type: "json" };

test("agrees with stage.py, which steps through time instead", () => {
  assert.equal(stage.cases.length, 108);
  for (const c of stage.cases) {
    const o = outcome(c.line, c.slowdown, c.rule);
    const at = JSON.stringify(c);
    assert.ok(Math.abs(o.end - c.end) < 0.011, at);
    assert.ok(Math.abs(o.used - c.used) < 0.7, `${at} ${o.used}`);
    assert.equal(o.copies, c.copies, at);
    assert.equal(o.won, c.won, at);
  }
});

test("what the note says about the stage", () => {
  const at = (line: number, rule = 0) => {
    const o = outcome(line, 1, rule);
    return [Math.round(o.end), Math.round(100 * extra(o)), o.copies, o.won];
  };
  assert.deepEqual(at(80), [76, 0, 0, 0]);
  assert.deepEqual(at(12), [34, 1, 10, 6]);
  assert.deepEqual(at(20), [34, 1, 10, 5]);
  assert.deepEqual(at(5), [34, 28, 60, 6]);
  assert.deepEqual(at(0), [34, 54, 60, 27]);
  assert.deepEqual(at(2, 1), [34, -14, 6, 6]);
  // Three of ten big inputs and fewer: the floor is one of the large inputs.
  const floor = outcome(12).rows.filter((r) => r.end > 26);
  assert.ok(floor.every((r) => r.copy === "lost"));
  assert.equal(floor.length, 4);
  // At minute 12 four copies free more machine time than they take.
  assert.equal(outcome(12).rows.filter((r) => r.copy !== "none" && 2 * (r.end - 12) < r.first - 12).length, 4);
});

test("an empty stage, and markup without NaN", () => {
  assert.deepEqual(outcome(5, 1, 0, []).rows, []);
  for (const line of [0, 11.4, 40, 80]) assert.ok(!/NaN|undefined/.test(render(line) + readout(line, 0)));
});
