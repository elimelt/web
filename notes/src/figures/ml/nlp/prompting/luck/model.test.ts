import assert from "node:assert/strict";
import { test } from "node:test";
import { MOST, cells, luck, replays, tosses } from "./model.ts";

/** Every sequence of n tosses, counted. */
function brute(fixed: number, broke: number): number {
  const n = fixed + broke;
  let hits = 0;
  for (let s = 0; s < 2 ** n; s++) if (s.toString(2).replaceAll("0", "").length >= fixed) hits++;
  return hits / 2 ** n;
}

test("luck agrees with counting every sequence of tosses", () => {
  for (let f = 0; f <= 8; f++) for (let b = 0; b <= 8; b++) assert.ok(Math.abs(luck(f, b) - brute(f, b)) < 1e-12);
});

test("the numbers in the text", () => {
  assert.ok(2 * luck(11, 3) > 0.05 && 2 * luck(12, 3) < 0.05);
  assert.equal(luck(12, 7).toFixed(2), "0.18");
  assert.equal(luck(5, 0), 1 / 32);
  assert.ok(luck(9, 3) > 0.05 && luck(10, 3) < 0.05);
  assert.equal(Math.min(...Array.from({ length: 9 }, (_, f) => f).filter((f) => luck(f, 0) <= 0.05)), 5);
});

test("the dots show the same chance as the formula", () => {
  for (let f = 0; f <= MOST; f++)
    for (let b = 0; b <= MOST; b++) {
      const dots = replays(f + b);
      assert.equal(dots.length, 100);
      const lucky = dots.filter((d) => d >= f - b).length;
      assert.ok(Math.abs(lucky - 100 * luck(f, b)) <= 0.5 + 1e-9, `${f} ${b}: ${lucky}`);
    }
});

test("tosses sum to one and cells add up", () => {
  assert.ok(Math.abs(tosses(40).reduce((a, b) => a + b) - 1) < 1e-12);
  const c = cells(12, 7);
  assert.equal(c.length, 50);
  assert.equal(c.filter((x) => x === "kept" || x === "fixed").length, 35);
  assert.equal(c.filter((x) => x === "kept" || x === "broke").length, 30);
});
