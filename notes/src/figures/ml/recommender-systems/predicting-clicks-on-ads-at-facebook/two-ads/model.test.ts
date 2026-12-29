import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { KEEP, auction, recalibrate, sampled } from "./model.ts";
import { percent } from "./render.ts";

const near = (a: number, b: number, eps = 1e-9) => assert.ok(Math.abs(a - b) < eps, `${a} is not ${b}`);
const results = new URL("../../../../../../content/ml/recommender-systems/predicting-clicks-on-ads-at-facebook-experiments/results/", import.meta.url);
const read = (f: string) => JSON.parse(readFileSync(new URL(f, results), "utf8"));

test("sampling matches a count of a million views, and the correction undoes it", () => {
  for (const rate of [0.005, 0.02, 0.4]) {
    for (const keep of KEEP) {
      const clicks = 1e6 * rate;
      const others = (1e6 - clicks) / keep;
      near(sampled(rate, keep), clicks / (clicks + others));
      near(recalibrate(sampled(rate, keep), keep), rate);
      // The paper's own form, q = p / (p + (1 - p) / w).
      const p = sampled(rate, keep);
      near(recalibrate(p, keep), p / (p + (1 - p) / (1 / keep)));
    }
  }
});

test("AUC, calibration and entropy match a table of 200,000 views", () => {
  for (const keep of [1, 40, 1000]) {
    for (const fix of ["none", "average", "odds"] as const) {
      const o = auction(keep, fix);
      // 100,000 views of each ad: 500 and 2,000 clicks.
      const clicks = [500, 2000];
      const others = [99500, 98000];
      const less = o.used[0] < o.used[1];
      assert.ok(less);
      const wins = clicks[1] * others[0] + 0.5 * (clicks[0] * others[0] + clicks[1] * others[1]);
      near(o.auc, wins / (2500 * 197500));
      near(o.calibration, (1e5 * (o.used[0] + o.used[1])) / 2500);
      const h = -clicks.reduce((s, c, i) => s + c * Math.log(o.used[i]) + others[i] * Math.log(1 - o.used[i]), 0);
      const base = -(2500 * Math.log(0.0125) + 197500 * Math.log(0.9875));
      near(o.ne, h / base);
    }
  }
});

test("the text's numbers", () => {
  const raw = auction(40, "none");
  assert.equal(percent(raw.model[0]), "17%");
  assert.equal(percent(raw.model[1]), "45%");
  assert.equal(raw.winner, 0);
  assert.equal(raw.best, 1);
  assert.equal(raw.score[0].toFixed(2), "0.50");
  assert.equal(raw.score[1].toFixed(2), "0.45");
  assert.equal((raw.model[0] / 0.005).toFixed(0), "33");
  assert.equal((raw.model[1] / 0.02).toFixed(0), "22");
  const avg = auction(40, "average");
  near(avg.calibration, 1);
  assert.equal(avg.winner, 0);
  assert.equal(avg.ne.toFixed(3), "0.966");
  const odds = auction(40, "odds");
  assert.equal(odds.winner, 1);
  assert.equal(odds.ne.toFixed(3), "0.964");
  // The winner changes between one in 25 and one in 30, and dividing never changes it.
  for (const keep of KEEP) {
    assert.equal(auction(keep, "none").winner, keep <= 25 ? 1 : 0);
    assert.equal(auction(keep, "average").winner, auction(keep, "none").winner);
    assert.equal(auction(keep, "odds").winner, 1);
    near(auction(keep, "none").auc, raw.auc);
  }
  assert.ok(auction(1000, "none").model.every((p) => p > 0.8));
});

test("the correction agrees with the recorded Open Bandit predictions", () => {
  const { bin, hist } = read("figure-hist.json");
  const { rows } = read("sample.json");
  for (const h of hist) {
    const row = rows.find((r: { w: number; seed: number }) => r.w === h.w && r.seed === h.seed);
    let raw = 0;
    let fixed = 0;
    let clicks = 0;
    h.n.forEach((n: number, i: number) => {
      const p = 1 / (1 + Math.exp(-(h.lo + i + 0.5) * bin));
      raw += n * p;
      fixed += n * recalibrate(p, 1 / h.w);
      clicks += h.k[i];
    });
    near(raw / clicks / row.raw.cal, 1, 0.002);
    near(fixed / clicks / row.recal.cal, 1, 0.002);
  }
});
