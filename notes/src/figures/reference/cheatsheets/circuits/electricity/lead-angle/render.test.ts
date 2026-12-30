import assert from "node:assert/strict";
import { test } from "node:test";
import { OMEGA, lead, peak, render, watts } from "./render.ts";

test("the phasors agree with a simulation in time", () => {
  assert.ok(Math.abs(peak - Math.SQRT1_2) < 1e-9 && Math.abs(lead - 45) < 1e-9);
  // Step the capacitor's equation until the start has died away, then watch one cycle.
  const cycle = (2 * Math.PI) / OMEGA;
  const n = 20000;
  const dt = cycle / n;
  let v = 0;
  let [most, when, energy] = [0, 0, 0];
  const amps = (t: number, vc: number): number => (Math.cos(OMEGA * t) - vc) / 1000;
  for (let k = 0; k < 6 * n; k++) {
    const t = k * dt;
    const half = v + (dt / 2) * (amps(t, v) / 1e-6);
    v += dt * (amps(t + dt / 2, half) / 1e-6);
    if (k < 5 * n) continue;
    const i = amps(t + dt, v);
    energy += i * Math.cos(OMEGA * (t + dt)) * dt;
    if (i > most) [most, when] = [i, t + dt];
  }
  assert.ok(Math.abs(most * 1000 - peak) < 1e-3);
  assert.ok(Math.abs((6 * cycle - when) / cycle - lead / 360) < 1e-3);
  assert.ok(Math.abs(energy / cycle - watts.taken) < 1e-7);
  assert.ok(Math.abs(watts.taken - 250e-6) < 1e-9 && Math.abs(watts.product - 353.55e-6) < 1e-8);
  assert.doesNotMatch(render(), /NaN|undefined/);
});
