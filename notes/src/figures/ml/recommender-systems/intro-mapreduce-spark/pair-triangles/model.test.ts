import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { CAPS, LONG, SCALE, SIZES, layout, pairs, records, side } from "./model.ts";
import { svgInner, totalHtml } from "./render.ts";

const folder = new URL("../../../../../../content/ml/recommender-systems/intro-mapreduce-spark-shuffle-skew/", import.meta.url);
const sessions = (JSON.parse(readFileSync(new URL("sessions_400.json", folder), "utf8")).sessions as string[]).map((s) => [...new Set(s.split(" "))]);

test("sizes are those of the recorded sessions", () => {
  assert.deepEqual(SIZES, sessions.map((s) => s.length).sort((a, b) => b - a));
  assert.ok(CAPS.at(-1)! >= SIZES[0]);
});

test("records at each cap match pairs that are really made", () => {
  for (const cap of CAPS) {
    let made = 0;
    for (const s of sessions) s.slice(0, cap).forEach((_, i, kept) => (made += kept.slice(i + 1).length));
    assert.equal(records(cap), made);
  }
});

test("the text's numbers", () => {
  assert.equal(SIZES.length, 400);
  assert.equal(SIZES[0], 169);
  const short = SIZES.filter((n) => n <= LONG);
  assert.equal(short.length, 328);
  assert.equal(Math.round((100 * records(200, short)) / records(200)), 3);
  assert.equal(records(200), 187878);
  assert.equal(records(20), 19177);
  assert.match(svgInner(200), /328 sessions of 20 books or fewer/);
  assert.match(totalHtml(20), /19,177<\/b> records, 90% fewer/);
  assert.doesNotMatch(totalHtml(200), /fewer/);
});

test("triangles have the area of their records and none overlap", () => {
  const { placed, height } = layout(SIZES, 340, 2.2);
  assert.equal(placed.length, 400);
  for (const p of placed) {
    assert.ok(Math.abs(side(p.n) ** 2 / 2 - pairs(p.n) * SCALE ** 2) < 1e-9);
    assert.ok(p.x + side(p.n) <= 340 && p.y + side(p.n) <= height + 1e-9);
  }
  placed.forEach((a, i) => {
    for (const b of placed.slice(i + 1)) assert.ok(a.x + side(a.n) <= b.x || b.x + side(b.n) <= a.x || a.y + side(a.n) <= b.y || b.y + side(b.n) <= a.y);
  });
});
