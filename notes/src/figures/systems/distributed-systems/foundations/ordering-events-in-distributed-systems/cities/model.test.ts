import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { CITIES, HOME, TRIPS, reading } from "./model.ts";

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

test("the recorded differences and delays the text gives", () => {
  const dir = new URL("../../../../../../../content/systems/distributed-systems/foundations/ordering-events-in-distributed-systems-experiments/", import.meta.url);
  type Run = { topology: string; tau: number; seed: number; messages: number; lost: number; spread_max_us: number; bound_thm_us: number; delay_us: { min: number; p50: number; max: number } };
  const runs: Run[] = JSON.parse(readFileSync(new URL("summary.json", dir), "utf8"));
  const seen = (topology: string) =>
    [2, 0.5, 0.1].map((tau) => runs.filter((r) => r.topology === topology && r.tau === tau).sort((a, b) => a.seed - b.seed).map((r) => Math.round(r.spread_max_us)));
  assert.deepEqual(seen("complete"), [[478, 516, 604], [299, 287, 250], [134, 135, 127]]);
  assert.deepEqual(seen("ring"), [[508, 540, 509], [287, 339, 275], [198, 212, 173]]);
  assert.deepEqual(seen("line"), [[871, 771, 914], [552, 386, 539], [361, 273, 284]]);
  assert.equal(runs.length, 27);
  assert.equal(runs.reduce((n, r) => n + r.messages, 0), 29245);
  assert.ok(runs.every((r) => r.lost === 0 && r.spread_max_us < r.bound_thm_us));
  const bounds = runs.map((r) => r.bound_thm_us / 1000);
  assert.deepEqual([Math.min(...bounds).toFixed(1), Math.max(...bounds).toFixed(0)], ["0.6", "14"]);
  assert.equal(Math.min(...runs.map((r) => r.delay_us.min)).toFixed(1), "8.8");
  assert.equal(Math.round(Math.max(...runs.map((r) => r.delay_us.max)) / 1000), 14);
  assert.equal(runs.reduce((m, r) => Math.max(m, r.spread_max_us), 0) < 1000, true);
  const mean = (tau: number) => runs.filter((r) => r.topology === "complete" && r.tau === tau).reduce((s, r) => s + r.spread_max_us / 3, 0);
  assert.equal(Math.round(mean(2) - mean(0.1)), 400);
  assert.equal(Math.round(2 * 90 * (2 - 0.1)), 342);
});

test("the cities the text names at 200 and 300 µs", () => {
  const early = (behind: number) => TRIPS.filter((t) => reading(t.delay, behind) <= 0).map((t) => t.name);
  assert.deepEqual(early(200), ["Oakland"]);
  assert.deepEqual(early(300), ["Oakland", "San Jose"]);
});
