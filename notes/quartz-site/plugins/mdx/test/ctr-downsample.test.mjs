// The negative-downsampling figure's model against the Python harness's exact
// metrics (results/sample.json, computed with numpy and scikit-learn from the
// unbinned out-of-fold predictions), plus closed-form checks of the
// recalibration and the reliability grouping.

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { load } from "./load.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const dir = path.join(here, "../../../../content/ml/recommender-systems/predicting-clicks-on-ads-at-facebook-experiments/results");
const raw = JSON.parse(readFileSync(path.join(dir, "figure-hist.json"), "utf8"));
const exact = JSON.parse(readFileSync(path.join(dir, "sample.json"), "utf8"));
const m = await load("components/ctr-downsample/model.ts");
const { render } = await load("components/ctr-downsample/render.ts");
const d = m.decode(raw);

test("every run covers all 60,000 impressions and 287 clicks", () => {
  assert.equal(d.runs.size, d.rates.length * d.seeds.length);
  for (const r of d.runs.values()) {
    assert.equal(r.impressions, 60000);
    assert.equal(r.clicks, 287);
    for (let i = 1; i < r.p.length; i++) assert.ok(r.p[i] > r.p[i - 1], "bins sorted by prediction");
  }
});

test("binned NE, calibration and AUC match the exact Python metrics", () => {
  for (const row of exact.rows) {
    const s = { r: d.rates.indexOf(row.w), s: d.seeds.indexOf(row.seed) };
    const r = m.run(d, s);
    assert.equal(r.rows, row.train_rows_mean);
    for (const [recal, ref] of [
      [false, row.raw],
      [true, row.recal],
    ]) {
      const got = m.metrics(r, m.predictions(r, recal));
      const where = `w ${row.w}, seed ${row.seed}, ${recal ? "recalibrated" : "raw"}`;
      assert.ok(Math.abs(got.ne / ref.ne - 1) < 4e-4, `NE ${got.ne} vs ${ref.ne}, ${where}`);
      assert.ok(Math.abs(got.cal / ref.cal - 1) < 4e-4, `calibration ${got.cal} vs ${ref.cal}, ${where}`);
      assert.ok(Math.abs(got.auc - ref.auc) < 4e-3, `AUC ${got.auc} vs ${ref.auc}, ${where}`);
    }
  }
});

test("recalibration multiplies the odds by w and leaves w = 1 unchanged", () => {
  for (const w of [1, 0.5, 0.025, 0.01])
    for (const p of [1e-4, 0.01, 0.2, 0.5, 0.9]) {
      const q = m.recalibrate(p, w);
      assert.ok(Math.abs(q / (1 - q) / ((w * p) / (1 - p)) - 1) < 1e-12);
    }
  assert.equal(m.recalibrate(0.3, 1), 0.3);
  // the note's worked example
  assert.equal(m.recalibrate(0.2, 0.025).toFixed(4), "0.0062");
});

test("reliability groups partition the run and share observed CTR between raw and recalibrated", () => {
  for (const r of d.runs.values()) {
    const a = m.groups(r, m.predictions(r, false));
    const b = m.groups(r, m.predictions(r, true));
    assert.equal(a.length, b.length);
    assert.ok(a.length >= 6 && a.length <= m.GROUPS, `${a.length} groups`);
    assert.equal(a.reduce((s, g) => s + g.impressions, 0), r.impressions);
    assert.equal(a.reduce((s, g) => s + g.clicks, 0), r.clicks);
    a.forEach((g, i) => {
      assert.equal(g.observed, b[i].observed);
      assert.ok(g.lo <= g.observed && g.observed <= g.hi);
      if (r.w < 1) assert.ok(b[i].predicted < g.predicted);
    });
  }
});

test("renders the default state at w = 0.025 with every part, twice on a page", () => {
  const html = render({ base: "/x/" });
  for (const part of ['data-part="readout"', 'data-part="rel"', 'data-part="strip"', 'name="w-out">0.025<', "figcaption"]) assert.ok(html.includes(part), part);
  assert.ok(!html.includes(" id="), "no page-global ids");
  assert.ok(!/NaN|undefined|Infinity/.test(html));
});

test("labels: seeds read as random_state values, percentages drop trailing zeros", async () => {
  const draw = await load("components/ctr-downsample/draw.ts");
  const html = render({});
  assert.ok(html.includes('value="0" aria-pressed="true" disabled>0</button>'), "first seed button reads 0");
  assert.equal(draw.valueText(0.01), "w = 0.01, keeps 1% of non-clicks");
  assert.equal(draw.valueText(0.025), "w = 0.025, keeps 2.5% of non-clicks");
  assert.equal(draw.valueText(0.5), "w = 0.5, keeps 50% of non-clicks");
});
