import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { CITIES, HOME, TRIPS, reach } from "./model.ts";

test("distances agree with the chord between two points on a sphere", () => {
  const v = ([lat, lon]: [number, number]) => {
    const [a, b] = [(lat * Math.PI) / 180, (lon * Math.PI) / 180];
    return [Math.cos(a) * Math.cos(b), Math.cos(a) * Math.sin(b), Math.sin(a)];
  };
  CITIES.forEach((c, k) => {
    const [p, q] = [v(HOME), v(c.at)];
    const chord = Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]);
    assert.ok(Math.abs(TRIPS[k].km - 6371 * 2 * Math.asin(chord / 2)) < 1e-6);
  });
  assert.deepEqual(TRIPS.map((t) => Math.round(t.km)), [13, 68, 121, 260]);
  assert.deepEqual(TRIPS.map((t) => Math.round(t.delay)), [45, 225, 403, 867]);
});

test("the recorded spreads the text gives", () => {
  const dir = new URL("../../../../../../../content/systems/distributed-systems/foundations/ordering-events-in-distributed-systems-experiments/", import.meta.url);
  const runs = JSON.parse(readFileSync(new URL("summary.json", dir), "utf8"));
  const mean = (topology: string, tau: number) => {
    const xs = runs.filter((r: { topology: string; tau: number }) => r.topology === topology && r.tau === tau).map((r: { spread_max_us: number }) => r.spread_max_us);
    assert.equal(xs.length, 3);
    return Math.round(xs.reduce((a: number, b: number) => a + b) / 3);
  };
  assert.deepEqual([0.1, 0.5, 2].map((t) => mean("complete", t)), [132, 279, 533]);
  assert.deepEqual([0.1, 0.5, 2].map((t) => mean("ring", t)), [194, 300, 519]);
  assert.deepEqual([0.1, 0.5, 2].map((t) => mean("line", t)), [306, 492, 852]);
  assert.equal(Math.min(...runs.map((r: { delay_us: { min: number } }) => r.delay_us.min)).toFixed(1), "8.8");
  assert.equal(Math.round(reach(132)), 40);
});

test("the bound d(2κτ + ξ) in the text, κ = 1e-6, ξ = 100 µs, d = 2", () => {
  const bound = (tau: number, xi = 100) => 2 * (2 * 1e-6 * tau * 1e6 + xi);
  assert.deepEqual([0.1, 1, 10].map((t) => Math.round(bound(t) * 10) / 10), [200.4, 204, 240]);
  assert.equal(bound(1, 50), 104);
  assert.equal(Math.round(reach(204)), 61);
});
