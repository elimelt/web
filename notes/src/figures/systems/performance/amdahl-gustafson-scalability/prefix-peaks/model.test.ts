import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { FITS, RATE, USERS, rate, type Fit } from "./model.ts";

const HERE = "content/systems/performance/scaling-experiments/";
const read = (name: string) => JSON.parse(readFileSync(HERE + name, "utf8"));

test("the page shows what fit_prefixes.py wrote", () => {
  assert.deepEqual({ users: USERS, rate: RATE, fits: FITS }, read("spec_fits.json"));
});

test("scipy finds the same curves", () => {
  const scipy = read("scaling-results.json").specsdm91;
  assert.deepEqual([scipy.n, scipy.throughput], [USERS, RATE]);
  for (const [i, want] of [[0, scipy.usl_first3], [1, scipy.usl_first4], [2, scipy.usl_first5], [4, scipy.usl]] as const) {
    assert.ok(Math.abs(FITS[i].sigma - want.sigma) < 2e-5, `sigma of ${i}`);
    assert.ok(Math.abs(FITS[i].kappa / want.kappa - 1) < 2e-3, `kappa of ${i}`);
  }
});

test("all seven points give the usl package's printed coefficients", () => {
  assert.equal(FITS[4].sigma.toFixed(4), "0.0277");
  assert.equal(FITS[4].kappa.toFixed(6), "0.000104");
});

test("no nearby curve fits better, and the peaks are where the text says", () => {
  const error = (f: Fit) => USERS.slice(0, f.points).reduce((sum, n, i) => sum + (rate(f, n) - RATE[i]) ** 2, 0);
  for (const f of FITS) {
    for (const by of [0.999, 1.001]) for (const k of ["sigma", "kappa", "gamma"] as const) assert.ok(error({ ...f, [k]: f[k] * by }) >= error(f) - 1e-6);
    const best = Array.from({ length: 400 }, (_, i) => i + 1).reduce((a, b) => (rate(f, b) > rate(f, a) ? b : a));
    assert.ok(Math.abs(best - f.peak) <= 1);
  }
  assert.deepEqual(FITS.map((f) => Math.round(f.peak)), [104, 60, 73, 82, 97]);
});

test("from four points on the height of the peak hardly changes", () => {
  const heights = FITS.map((f) => rate(f, f.peak));
  assert.ok(heights[0] > 2300);
  for (const h of heights.slice(1)) assert.ok(h > 1880 && h < 1910);
  assert.equal(USERS[RATE.indexOf(Math.max(...RATE))], 72);
});
