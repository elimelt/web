import assert from "node:assert/strict";
import { test } from "node:test";
import { RATIO, STEPS, WIDTH, line } from "./model.ts";
import { ACROSS, UP, totalHtml } from "./render.ts";

test("the product of the two factors is Shannon's B log2(1 + S/N)", () => {
  for (const power of STEPS) for (const width of STEPS) {
    const b = WIDTH * width, c = b * Math.log2(1 + (RATIO * power) / width);
    assert.ok(Math.abs(line(power, width).rate - c) < 1e-6 * c);
  }
});

test("the text's numbers", () => {
  assert.match(totalHtml(1, 1), /29,900 bits/);
  assert.match(totalHtml(2, 1), /32,900 bits/);
  assert.match(totalHtml(1, 2), /53,800 bits/);
  // Half a bit more in each value for the power, half a bit less for the width.
  assert.ok(Math.abs(line(2, 1).each - line(1, 1).each - 0.5) < 1e-3);
  assert.ok(Math.abs(line(1, 1).each - line(1, 2).each - 0.5) < 2e-3);
  // However wide: power over noise density, times log2 e.
  assert.equal((WIDTH * RATIO * Math.LOG2E / 1e6).toFixed(1), "4.3");
  assert.ok(line(1, 1e6).rate < WIDTH * RATIO * Math.LOG2E);
});

test("every state fits the drawing", () => {
  for (const power of STEPS) for (const width of STEPS) {
    const l = line(power, width);
    assert.ok(l.values <= ACROSS && l.each < UP);
  }
});
