import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { PANELS, at, inside, ticks } from "./model.ts";
import { render } from "./render.ts";

const folder = new URL("../../../../../../content/", import.meta.url);
const recorded = JSON.parse(readFileSync(new URL("systems/distributed-systems/consensus-and-commit/managing-critical-state-experiments/results.json", folder), "utf8")) as { runs: { exp: string; delays: number[]; put: number[] }[] };
const clusters = recorded.runs.filter((r) => r.exp === "sym3" && r.delays.every((d) => d === 0)).map((r) => r.put.map((v) => v / 1000).sort((a, b) => a - b));
const near = (a: number, b: number, off: number) => assert.ok(Math.abs(a - b) <= off, `${a} is not ${b}`);

/** Chance that at least j of 300 draws are among the k smallest of 300 values. */
function atLeast(j: number, k: number): number {
  const p = k / 300;
  let term = Math.exp(300 * Math.log1p(-p)), below = 0;
  for (let i = 0; i < j; i++) {
    below += term;
    term *= ((300 - i) / (i + 1)) * (p / (1 - p));
  }
  return 1 - below;
}

test("values and resample counts are those of the recorded writes", () => {
  assert.equal(clusters.length, 3);
  clusters.forEach((v, i) => {
    near(PANELS.median.rows[i].value, (v[149] + v[150]) / 2, 1e-4);
    near(PANELS.mean.rows[i].value, v.reduce((a, b) => a + b) / 300, 1e-4);
    near(PANELS.max.rows[i].value, v[299], 1e-4);
    near(PANELS.p99.rows[i].value, v[296] + 0.01 * (v[297] - v[296]), 1e-4);
  });
  for (const p of Object.values(PANELS)) for (const r of p.rows) assert.equal(r.bins.reduce((a, b) => a + b), 10_000);
});

test("resampled medians and maxima follow the exact distribution", () => {
  clusters.forEach((v, i) => {
    // An order statistic of a resample is at most the k-th value if enough draws come from the first k.
    const k = (x: number) => v.filter((y) => y <= x + 1e-9).length;
    near(atLeast(151, k(PANELS.median.rows[i].low)), 0.025, 0.012);
    near(atLeast(151, k(PANELS.median.rows[i].high)), 0.975, 0.012);
    assert.equal(PANELS.max.rows[i].high, PANELS.max.rows[i].value);
    const top = PANELS.max.rows[i].bins;
    const width = (PANELS.max.to - PANELS.max.from) / top.length;
    const bin = Math.floor((v[299] - PANELS.max.from) / width);
    const first = v.filter((y) => y < PANELS.max.from + bin * width).length;
    near(top[bin] / 10_000, 1 - (first / 300) ** 300, 0.02);
  });
});

test("what the captions say", () => {
  for (const key of ["median", "mean"] as const) {
    const [a, b, c] = PANELS[key].rows;
    for (const o of [b, c]) {
      assert.ok(o.value < a.low || o.value > a.high);
      assert.ok(a.value < o.low || a.value > o.high);
    }
  }
});

test("the drawing stays on its scale", () => {
  for (const p of Object.values(PANELS)) {
    assert.ok(ticks(p).length >= 2 && ticks(p).length <= 7);
    for (const r of p.rows) {
      for (const v of [r.low, r.value, r.high]) assert.ok(at(p, v) >= 0 && at(p, v) <= 100);
      const share = r.bins.reduce((s, n, i) => s + (inside(p, r, i) ? n : 0), 0) / 10_000;
      assert.ok(share >= 0.95, `${share}`);
    }
  }
  assert.doesNotMatch(render(), /NaN|undefined/);
});
