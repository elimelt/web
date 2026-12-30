import assert from "node:assert/strict";
import { test } from "node:test";
import { POINTS, POWER, SLICES, crowding, density, edges, heights, points } from "./model.ts";
import { view } from "./render.ts";

const powers = Array.from({ length: Math.round((POWER.max - POWER.min) / POWER.step) + 1 }, (_, i) => POWER.min + i * POWER.step);
const near = (a: number, b: number, tolerance: number) => assert.ok(Math.abs(a - b) < tolerance, `${a} is not ${b}`);

test("the bars are the averages of the exact density over each ring", () => {
  for (const p of powers) {
    const e = edges(p);
    heights(p).forEach((h, k) => {
      let mean = 0;
      for (let i = 0; i < 2000; i++) mean += density(p, e[k] + ((i + 0.5) / 2000) * (e[k + 1] - e[k])) / 2000;
      near(mean / h, 1, 0.02);
    });
  }
});

test("power 1 crowds the centre 19 times, one half is even", () => {
  near(crowding(1), 19, 1e-9);
  near(crowding(0.5), 1, 1e-9);
  assert.equal(view(1).ratio, "19 : 1");
  assert.equal(view(0.5).ratio, "1 : 1");
  near(density(0.5, 0.7), 1.4, 1e-12);
});

test("every slice holds a tenth of the points, give or take chance", () => {
  const count = Array.from({ length: SLICES }, () => 0);
  for (const { u } of points) count[Math.floor(u * SLICES)]++;
  for (const c of count) assert.ok(Math.abs(c - POINTS / SLICES) < 30, `${count}`);
});

test("everything drawn is finite and inside", () => {
  for (const p of powers) {
    assert.doesNotMatch(Object.values(view(p).paths).join(" "), /NaN|Infinity/);
    assert.ok(Math.max(...heights(p)) < 3.4 && density(p, 1) < 3.4);
  }
});
