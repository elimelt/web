import assert from "node:assert/strict";
import { test } from "node:test";
import { picture, render, WIDE } from "./render.ts";

const all = ["fit", "rooms", "merge", "cover", "value"] as const;

test("every bar and pin is on the scale", () => {
  for (const show of all) {
    for (const row of picture(show).rows) for (const b of row.bars) assert.ok(0 <= b.s && b.s < b.e && b.e <= WIDE);
    assert.ok(!render(show).includes("NaN"));
  }
});

test("the pins cross every bar, as the text says", () => {
  const { rows, pins } = picture("fit");
  for (const { bars: [b] } of rows) assert.ok(pins.some((p) => b.s < p.at && p.at <= b.e));
  const plan = picture("rooms");
  for (const { bars } of plan.rows) assert.ok(bars.some((b) => b.s <= plan.pins[0].at && plan.pins[0].at < b.e));
});

test("what is drawn as chosen doesn't overlap, and is worth 8", () => {
  for (const show of ["fit", "value"] as const) {
    const on = picture(show).rows.flatMap((r) => r.bars).filter((b) => b.on).sort((a, b) => a.s - b.s);
    on.slice(1).forEach((b, i) => assert.ok(on[i].e <= b.s));
  }
  const worth = picture("value").rows.filter((r) => r.bars[0].on).map((r) => parseInt(r.label.slice(6)));
  assert.equal(worth.reduce((a, b) => a + b), 8);
});
