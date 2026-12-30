import assert from "node:assert/strict";
import { test } from "node:test";
import ends from "./ends.json" with { type: "json" };
import { drawing, left, points, say } from "./render.ts";

const recorded = ends as Record<string, number[]>;

test("for every moment of the refresh, all three recorded runs ended where the lists here do", () => {
  for (const at of points) {
    assert.equal(recorded[at].length, 3);
    for (const v of recorded[at]) assert.ok(Math.abs(v - left(at)) < 0.07, `${at}: ${v} against ${left(at)}`);
  }
});

test("every state can be drawn and said", () => {
  for (const at of points) {
    assert.ok(!drawing(at).includes("NaN"));
    assert.match(say(at), /<b>/);
  }
});
