import assert from "node:assert/strict";
import { test } from "node:test";
import life from "./life.json" with { type: "json" };
import { renderHeld } from "./render.ts";

const run = life.plain[0];

test("every recording shows what the text says", () => {
  for (const r of life.plain) assert.ok(r.levels.held > 610 && Math.abs(r.levels.freed - r.levels.held) <= 5 && r.levels.again - r.levels.held < 15);
  for (const r of life.report) {
    assert.ok(r.levels.held > 610 && r.levels.freed < 175, JSON.stringify(r.levels));
    // Down to its low level about four seconds after the guest freed the memory.
    const low = r.host.find(([t, v]) => t > r.steps.freed[0] && v < 175)![0] - r.steps.freed[0];
    assert.ok(low > 2 && low < 6.5, `${low}`);
    assert.deepEqual(r.order, [9]);
  }
  for (const r of life.balloon) {
    assert.ok(r.levels.held > 610 && r.levels.freed < 125);
    assert.ok(r.steps["refused-ENOMEM"][0] < r.steps.take[1]);
    assert.ok(Number(r.events[1][0]) <= r.steps.take[1]);
  }
});

test("the levels in the text are the recorded ones", () => {
  assert.deepEqual([run.levels.held, run.levels.freed, run.levels.again], [622, 622, 626]);
  assert.match(renderHeld(run), /rises to 622 MiB/);
});
