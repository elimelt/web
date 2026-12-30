import assert from "node:assert/strict";
import { test } from "node:test";
import data from "./data.json" with { type: "json" };
import { TOP, between, render, shares } from "./render.ts";

test("each row is a whole attention distribution and fits the scale", () => {
  for (const v of [data.writing, data.end]) {
    assert.equal(v.length, 150);
    assert.ok(Math.abs(v.reduce((a, b) => a + b, 0) - 1) < 2e-3);
    assert.ok(Math.max(...v) < TOP);
  }
});

test("a third of the attention falls on the last 2% of the window", () => {
  assert.equal(shares(data.writing).end.toFixed(2), "0.33");
  assert.equal(shares(data.end).end.toFixed(2), "0.36");
  assert.equal(data.sound, 154);
  assert.equal(between(), 1300);
  assert.equal(render().match(/style="height/g)?.length, 300);
});
