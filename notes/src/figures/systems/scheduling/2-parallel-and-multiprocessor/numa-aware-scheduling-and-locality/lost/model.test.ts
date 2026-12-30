import assert from "node:assert/strict";
import { test } from "node:test";
import { type Terms, awayRate, best, breakEven, copyCost, lost, slowdown } from "./model.ts";

/** Steps through time and does the work a slice at a time, by speed. */
function run(t: Terms, plan: "stay" | "away" | "copy", L: number, work = 200): number {
  const dt = 1e-3;
  let done = 0;
  let clock = 0;
  let copied = plan === "copy" ? 0 : t.gb;
  while (done < work) {
    const busy = clock < L;
    let speed = 1;
    if (copied < t.gb) {
      speed = t.other ? 1 / (1 - t.f + t.f * (1 + (t.r - 1) * (1 - copied / t.gb))) : 0;
      copied += t.speed * dt;
    } else if (busy && plan === "stay") speed = 0.5;
    // One unit of work: 1 - f computing, f waiting, and the wait is r times longer.
    else if (busy && plan === "away") speed = 1 / (1 - t.f + t.f * t.r);
    done += speed * dt;
    clock += dt;
  }
  return clock - work;
}

test("loss agrees with stepping through time", () => {
  for (const t of [{ f: 0.5, r: 1.8, gb: 8, speed: 1 }, { f: 0.1, r: 2.2, gb: 2, speed: 4 }, { f: 1, r: 3, gb: 1, speed: 0.5 }, { f: 0.5, r: 1.8, gb: 16, speed: 3.7, other: true }, { f: 0.9, r: 2.8, gb: 6, speed: 2, other: true }])
    for (const L of [1, 10, 45])
      for (const plan of ["stay", "away", "copy"] as const) assert.ok(Math.abs(run(t, plan, L) - lost(t, plan, L)) < 0.02, `${plan} ${L}`);
});

test("staying is best only when remote work takes more than twice as long", () => {
  for (let f = 0; f <= 1; f += 0.05)
    for (let r = 1; r <= 3; r += 0.1) {
      const t = { f, r, gb: 1e9, speed: 1 };
      assert.equal(best(t, 10) === "stay", slowdown(f, r) > 2 + 1e-12 && awayRate(t) > 0.5);
    }
});

test("the break-even is where the best plan changes", () => {
  for (const t of [{ f: 0.5, r: 1.8, gb: 8, speed: 1 }, { f: 0.9, r: 2.8, gb: 3, speed: 2 }, { f: 0.5, r: 1.8, gb: 16, speed: 3.7, other: true }]) {
    const b = breakEven(t);
    assert.notEqual(best(t, b * 0.999), "copy");
    assert.equal(best(t, b * 1.001), "copy");
    assert.ok(Math.abs(lost(t, best(t, b * 0.999), b) - copyCost(t)) < 1e-9);
  }
  assert.equal(breakEven({ f: 0, r: 2, gb: 1, speed: 1 }), Infinity);
});

test("the numbers in the text", () => {
  const t = { f: 0.5, r: 1.8, gb: 16, speed: 3.7 };
  assert.equal(breakEven(t).toFixed(1), "15.1");
  assert.equal(breakEven({ ...t, f: 0.1 }).toFixed(0), "58");
  assert.equal(copyCost({ ...t, other: true }).toFixed(1), "0.7");
  assert.equal(breakEven({ ...t, other: true }).toFixed(1), "2.4");
  assert.equal(breakEven({ ...t, speed: 10.7 }).toFixed(1), "5.2");
  assert.equal(copyCost({ f: 0, r: 2, gb: 1, speed: 1, other: true }), 0);
});
