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
import { overflow, overlaps, texts, viewBox } from "./svg-text.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const dir = path.join(here, "../../../../content/ml/recommender-systems/predicting-clicks-on-ads-at-facebook-experiments/results");
const raw = JSON.parse(readFileSync(path.join(dir, "figure-hist.json"), "utf8"));
const exact = JSON.parse(readFileSync(path.join(dir, "sample.json"), "utf8"));
const m = await load("components/ctr-downsample/model.ts");
const r = await load("components/ctr-downsample/render.ts");
const { render } = r;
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

test("the static figure draws three rates' groups, raw and recalibrated, and a table row per rate", () => {
  const html = render();
  const n = d.rates.length;
  assert.ok(!/<(input|button|select|form)\b/.test(html), "a static figure has no controls");
  assert.ok(!html.includes(" id="), "no page-global ids");
  assert.ok(!/NaN|undefined|Infinity/.test(html));
  const sets = r.shown(d);
  const raw = (html.match(/<circle class="ctrds-raw /g) ?? []).length;
  const rec = (html.match(/<circle class="ctrds-rec"/g) ?? []).length;
  const groups = sets.reduce((s, x) => s + x.raw.length, 0);
  assert.equal(raw, groups);
  assert.equal(rec, groups);
  assert.equal((html.match(/<tr><th scope="row">/g) ?? []).length, n);
  // q / p = w / (1 - p (1 - w)) lies in [w, 1] for every bin, so the group means do too
  for (const s of sets) {
    s.raw.forEach((g, i) => {
      const ratio = s.rec[i].predicted / g.predicted;
      assert.ok(ratio >= s.w - 1e-12 && ratio <= 1, `w ${s.w} group ${i}: ${ratio}`);
      assert.equal(s.rec[i].observed, g.observed);
    });
  }
});

test("the table's means over seeds are the values the note quotes", () => {
  const rows = r.rateRows(d);
  const at = (w) => rows.find((x) => x.w === w);
  // raw NE 5.78 and calibration 31.6 at w = 0.025, 1,435 rows; recalibrated calibration 0.994
  assert.equal(Math.round(at(0.025).rows), 1435);
  assert.equal(r.big(at(0.025).rawNe), "5.78");
  assert.equal(r.big(at(0.025).rawCal), "31.6");
  assert.equal(r.big(at(0.025).recCal), "0.994");
  assert.equal(Math.round(at(0.01).rows), 710);
  assert.equal(at(1).auc.toFixed(3), "0.592");
  assert.equal(at(0.025).auc.toFixed(3), "0.603");
  // means of the exact metrics agree with the binned means to the binning tolerance
  for (const row of rows) {
    const ex = exact.rows.filter((e) => e.w === row.w);
    if (!ex.length) continue;
    const m0 = ex.reduce((s, e) => s + e.recal.ne, 0) / ex.length;
    assert.ok(Math.abs(row.recNe / m0 - 1) < 4e-4, `w ${row.w}`);
  }
});

test("labels under the three clusters stay apart and inside the chart at desktop and phone sizes", () => {
  const svg = r.reliabilityChart(r.shown(d));
  for (const sizes of [
    { "ctrds-tick": 11, "ctrds-axis": 11.5, "ctrds-label": 12 },
    { "ctrds-tick": 21, "ctrds-axis": 17, "ctrds-label": 21 },
  ]) {
    const boxes = texts(svg, sizes);
    assert.deepEqual(overflow(boxes, viewBox(svg)), []);
    assert.deepEqual(overlaps(boxes), []);
  }
});
