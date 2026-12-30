import assert from "node:assert/strict";
import { test } from "node:test";
import { DELTA, LINE, P, POINTS, inBox, inStrip, type Pt } from "./model.ts";

const gap = (a: Pt, b: Pt): number => Math.hypot(a[0] - b[0], a[1] - b[1]);
const pairs = POINTS.flatMap((a, i) => POINTS.slice(i + 1).map((b): [Pt, Pt] => [a, b]));
const crosses = ([a, b]: [Pt, Pt]): boolean => a[0] < LINE !== b[0] < LINE;

test("the line halves the points and delta is the smallest distance on one side of it", () => {
  assert.deepEqual(POINTS, [...POINTS].sort((a, b) => a[0] - b[0]));
  assert.equal(POINTS.filter(([x]) => x < LINE).length, 15);
  assert.equal(DELTA, Math.min(...pairs.filter((c) => !crosses(c)).map((c) => gap(...c))));
});

test("the caption: 225 crossing pairs, 8 points in the strip, 2 of them in p's box, one closer than delta", () => {
  assert.equal(pairs.filter(crosses).length, 225);
  assert.equal(POINTS.filter(inStrip).length, 8);
  assert.equal(POINTS.filter(inBox).length, 2);
  assert.ok(inStrip(P));
  assert.equal(pairs.filter((c) => gap(...c) < DELTA).length, 1);
  assert.equal(POINTS.filter((q) => inBox(q) && gap(P, q) < DELTA).length, 1);
});
