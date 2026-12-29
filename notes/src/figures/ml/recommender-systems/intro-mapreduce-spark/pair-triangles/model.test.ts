import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { CAPS, SIZES, layout, pairs, records, side } from "./model.ts";

const file = new URL("../../../../../../content/ml/recommender-systems/intro-mapreduce-spark-shuffle-skew/sessions.json", import.meta.url);
const sessions = (JSON.parse(readFileSync(file, "utf8")).sessions as string[]).map((s) => [...new Set(s.split(" "))]);

test("sizes are those of the recorded sessions", () => {
  assert.deepEqual(SIZES, sessions.map((s) => s.length).sort((a, b) => b - a));
});

test("records at each cap match pairs that are really made", () => {
  for (const cap of CAPS) {
    let made = 0;
    for (const s of sessions) s.slice(0, cap).forEach((_, i, kept) => (made += kept.slice(i + 1).length));
    assert.equal(records(cap), made);
  }
});

test("the text's numbers", () => {
  assert.equal(SIZES[0], 176);
  assert.equal(pairs(176), 15400);
  assert.equal(records(176), 24046);
  assert.equal(records(20), 6893);
});

test("triangles have the area of their records and none overlap", () => {
  const { placed, height } = layout(340, 2.2);
  assert.equal(placed.length, 400);
  for (const p of placed) {
    assert.ok(Math.abs(side(p.n) ** 2 / 2 - pairs(p.n)) < 1e-9);
    assert.ok(p.x + side(p.n) <= 340 && p.y + side(p.n) <= height + 1e-9);
  }
  placed.forEach((a, i) => {
    for (const b of placed.slice(i + 1)) assert.ok(a.x + side(a.n) <= b.x || b.x + side(b.n) <= a.x || a.y + side(a.n) <= b.y || b.y + side(b.n) <= a.y);
  });
});
