import assert from "node:assert/strict";
import { test } from "node:test";
import life from "./life.json" with { type: "json" };
import { TOP, END, flat, index, level, middle, stroke, time, valueAt } from "./model.ts";
import { phases, renderDraw, resultHtml } from "./render.ts";

const run = life.plain[0];
const spans = phases(run);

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

test("a handle sets its whole step, ramps to its neighbours and leaves the other steps alone", () => {
  const start = flat(run.steps.take[0], 114);
  spans.forEach((p, k) => {
    const g = level(start, spans, k, 400);
    for (let i = index(g, p.from); i <= index(g, p.to); i++) assert.equal(g.values[i], 400);
    spans.forEach((q, j) => j !== k && assert.equal(valueAt(g, middle(q)), 114));
    assert.equal(g.values[0], 114);
  });
  assert.equal(valueAt(level(start, spans, 0, 9999), middle(spans[0])), TOP);
  assert.equal(valueAt(level(start, spans, 0, -50), middle(spans[0])), 0);
});

test("a stroke fills every point it passes, either way, and keeps the known first point", () => {
  const start = flat(3, 100);
  for (const [t0, t1] of [[5, 15], [15, 5]]) {
    const g = stroke(start, t0, 200, t1, 400);
    g.values.forEach((v, i) => {
      const t = time(g, i);
      const want = t < 5 || t > 15 ? 100 : 200 + (200 * (t - t0)) / (t1 - t0);
      assert.ok(Math.abs(v - want) <= 0.5, `${t}: ${v} ${want}`);
    });
  }
  assert.equal(stroke(start, 0, 700, 6, 700).values[0], 100);
  assert.equal(time(start, start.values.length - 1), END);
});

test("the comparison reads the reader's line where it says it does", () => {
  const g = level(flat(run.steps.take[0], 114), spans, 1, 300);
  assert.match(resultHtml(g, run), /<b>300 MiB<\/b>.*<b>62\d MiB<\/b>/);
  assert.equal((renderDraw(run).match(/role="slider"/g) ?? []).length, 4);
});
