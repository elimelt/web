import assert from "node:assert/strict";
import { test } from "node:test";
import { DEALT, GPUS, GROUPED, byMachine, isRing, machine, ring, sharing, slowHops, total, tree } from "./model.ts";

/**
 * An independent reference: every send as an event. A GPU sends step k once it
 * holds what step k-1 brought and its last send has left; sends that cross in
 * one direction queue for the cable; a send arrives a delay after it has left.
 */
function simulate(order: number[], size: number): number {
  const piece = size / GPUS;
  const steps = 2 * (GPUS - 1);
  const has = order.map(() => Array(steps + 1).fill(Infinity));
  const next = order.map(() => 0);
  const left = order.map(() => 0);
  const cable = [0, 0];
  for (const h of has) h[0] = 8.4;
  for (let n = 0; n < GPUS * steps; n++) {
    // The send that can start earliest goes next.
    let i = -1;
    let at = Infinity;
    order.forEach((_, r) => {
      if (next[r] === steps) return;
      const t = Math.max(has[r][next[r]], left[r]);
      if (t < at) [i, at] = [r, t];
    });
    const to = (i + 1) % GPUS;
    const a = machine(order[i]);
    const cross = a !== machine(order[to]);
    let end: number;
    if (cross) end = cable[a] = Math.max(at, cable[a]) + piece / 50e3;
    else end = at + piece / 450e3;
    left[i] = end;
    has[to][++next[i]] = end + (cross ? 14 : 3.4);
  }
  return Math.max(...has.map((h) => h[steps]));
}

function* rings(): Generator<number[]> {
  const go = function* (order: number[]): Generator<number[]> {
    if (order.length === GPUS) return yield order;
    for (let g = 0; g < GPUS; g++) if (!order.includes(g)) yield* go([...order, g]);
  };
  yield* go([0]);
}

test("the formula agrees with a simulation of every send, over all 5,040 rings", () => {
  // Between the two, one piece's delay hides behind another's bytes, and the sum is too high.
  for (const [size, off] of [[8e3, 0.005], [1e6, 0.4], [500e6, 0.005]] as const) {
    let worst = 0;
    let seen = 0;
    for (const order of rings()) {
      const s = simulate(order, size);
      worst = Math.max(worst, Math.abs(total(ring(order, size)) / s - 1));
      seen++;
    }
    assert.equal(seen, 5040);
    assert.ok(worst < off, `${size}: off by ${worst}`);
  }
});

test("how many rings cross once and how many always, and that these are the ends", () => {
  const n = [0, 0, 0, 0, 0];
  let low = Infinity;
  let high = 0;
  for (const order of rings()) {
    n[sharing(order)]++;
    const t = total(ring(order, 8e3));
    low = Math.min(low, t);
    high = Math.max(high, t);
  }
  assert.deepEqual(n, [0, 576, 2592, 1728, 144]);
  assert.equal(low, total(ring(GROUPED, 8e3)));
  assert.equal(high, total(ring(DEALT, 8e3)));
});

test("the numbers in the text", () => {
  assert.ok(isRing(DEALT) && isRing(GROUPED));
  assert.equal(slowHops(DEALT), 14);
  assert.equal(slowHops(GROUPED), 4);
  const near = (a: number, b: number) => assert.ok(Math.abs(a - b) < 0.051, `${a} is not ${b}`);
  near(total(ring(DEALT, 500e6)) / 1e3, 70.2);
  near(total(ring(GROUPED, 500e6)) / 1e3, 17.6);
  near(total(tree(500e6)) / 1e3, 24.5);
  near(total(byMachine(500e6)) / 1e3, 11.7);
  near(total(ring(DEALT, 8e3)), 205.5);
  near(total(ring(GROUPED, 8e3)), 98.7);
  near(ring(GROUPED, 8e3).bytes, 0.3);
  near(total(tree(8e3)), 52.8);
  near(total(byMachine(8e3)), 57.0);
});
