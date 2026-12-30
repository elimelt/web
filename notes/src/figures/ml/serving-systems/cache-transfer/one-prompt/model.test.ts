import assert from "node:assert/strict";
import { test } from "node:test";
import { MEASURED, gigabits, onWire, production, schedule, wait } from "./model.ts";
import { MAX, speedAt, stepOf } from "./render.ts";

const near = (a: number, b: number, tol: number) => assert.ok(Math.abs(a - b) <= tol, `${a} is not ${b}`);

test("the closed form is where the schedule ends", () => {
  for (let step = 0; step <= MAX; step++) {
    for (const byLayer of [false, true]) {
      const { send } = schedule(MEASURED, speedAt(step), byLayer);
      near(send.at(-1)![1] - MEASURED.prefill, wait(MEASURED, speedAt(step), byLayer), 1e-6);
    }
  }
});

test("no layer is sent before it is computed, and no two at once", () => {
  for (const speed of [3.125, 6.7, 12.5, 200]) {
    const { compute, send } = schedule(MEASURED, speed, true);
    send.forEach(([from], i) => {
      assert.ok(from >= compute[i][1] - 1e-9);
      if (i) assert.ok(from >= send[i - 1][1] - 1e-9);
    });
  }
});

test("the numbers in the text", () => {
  near(MEASURED.bytes / 2 ** 30, 4.5, 1e-9);
  near(MEASURED.prefill, 718, 0.1);
  near(gigabits(production(MEASURED)), 54, 0.5);
  // At 1,024 tokens the table gives about a third of that.
  near((1024 * 147456 * 8) / (67.29 - 1.5) / 1e6 / gigabits(production(MEASURED)), 0.34, 0.01);
  // One 100 Gb/s card.
  near(wait(MEASURED, 12.5, false), 387, 0.5);
  near(wait(MEASURED, 12.5, true), 11, 0.5);
  // Space held from the first layer's end to the last byte.
  near(MEASURED.prefill * (35 / 36) + wait(MEASURED, 12.5, true), 709, 0.5);
  // Four chunks, and nothing sent before the last one.
  near(wait({ ...MEASURED, prefill: MEASURED.prefill / 4 }, 12.5, true), 212, 0.5);
  // One 25 Gb/s card.
  near(wait(MEASURED, 3.125, false), 1546, 0.5);
  near(wait(MEASURED, 3.125, true), 848, 0.5);
  near(MEASURED.prefill / 36, 20, 0.1);
  // The speed the benchmark reached gives back the time it measured: it
  // divides GiB by the time and prints GB/s.
  near(onWire(MEASURED, 142.25 * 1.073741824), 31.65, 0.02);
  near(wait(MEASURED, 142.25 * 1.073741824, true), 0.9, 0.05);
});

test("the slider reaches the cards", () => {
  for (const s of [3.125, 12.5, 25, 50, 200]) near(speedAt(stepOf(s)), s, 1e-9);
});
