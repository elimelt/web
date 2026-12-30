import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { quality, timeouts, windowStats, zForPhi } from "./model.ts";
import { MAX, MIN, gaps, movingSvg, SHAPES, scoreHtml, starts } from "./render.ts";

// Written by failure-detector-experiments/test_accrual.py with Python's own
// normal distribution, from the full-precision recording.
const check = JSON.parse(
  readFileSync(new URL("../../../../../../../content/systems/distributed-systems/foundations/failure-detector-experiments/accrual-check.json", import.meta.url), "utf8"),
) as { run: number; phi: number; floor: number; judged: number; alarms: number; timeouts: number[] }[];

test("the page's trace gives Python's timeouts and false alarms", () => {
  const stats = windowStats(starts, 1000);
  const cases = check.filter((c) => c.run === 1);
  assert.equal(cases.length, 5);
  for (const c of cases) {
    const tau = timeouts("phiNormal", c.phi, stats, 1000, c.floor);
    assert.equal(tau.length, c.judged);
    assert.equal(quality(starts, tau, 1000).mistakes, c.alarms, `phi ${c.phi} floor ${c.floor}`);
    // The page stores gaps in hundredths of a millisecond.
    c.timeouts.forEach((t, i) => assert.ok(Math.abs(tau[i * 500] - t) < 0.05, `phi ${c.phi} at ${i * 500}: ${tau[i * 500]} and ${t}`));
  }
});

test("the exponential model is a multiple of the mean", () => {
  const stats = windowStats(starts, 1000);
  const tau = timeouts("phiExp", 8, stats, 1000);
  assert.ok(Math.abs(tau[0] / stats.mean[1000] - 18.42) < 0.01);
});

test("false alarms of a fixed timeout", () => {
  const count = (t: number) => gaps.reduce((n, g) => n + (g > t ? 1 : 0), 0);
  assert.equal(gaps.length, 5999);
  assert.deepEqual([200, 300, 350, 500, 600].map(count), [168, 4, 2, 1, 0]);
  for (let t = MIN; t <= MAX; t += 5) {
    assert.match(scoreHtml(t), new RegExp(`<b>${count(t)} false`));
    for (const s of SHAPES) assert.equal((movingSvg(s, t).match(/V/g) ?? []).length, count(t));
  }
});

test("Pekko's defaults wait about 4.5 s for a steady 1 s heartbeat", () => {
  // Its logistic stand-in for the normal tail, solved for phi = 8.
  const phi = (y: number) => {
    const e = Math.exp(-y * (1.5976 + 0.070566 * y * y));
    return -Math.log10(e / (1 + e));
  };
  let lo = 0;
  let hi = 20;
  for (let i = 0; i < 60; i++) phi((lo + hi) / 2) < 8 ? (lo = (lo + hi) / 2) : (hi = (lo + hi) / 2);
  assert.ok(Math.abs(1 + 3 + 0.1 * lo - 4.52) < 0.005);
  assert.ok(Math.abs(zForPhi(8) - 5.612) < 0.001);
});
