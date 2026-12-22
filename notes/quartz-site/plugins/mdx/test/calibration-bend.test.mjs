// Checks the calibration-bend figure: NE, the calibration ratio and AUC of
// mapped predictions, and the isotonic fit, against a Python computation on
// the same recorded histograms expanded to per-impression rows
// (calibration-bend.fixture.json); AUC invariance under random increasing
// maps; the recalibration preset against q = p / (p + (1 - p) / w); and the
// binned metrics against the experiment's recorded per-prediction metrics.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { load } from "./load.mjs";

const m = await load("components/calibration-bend/model.ts");
const r = await load("components/calibration-bend/render.ts");
const fixture = JSON.parse(readFileSync(new URL("./calibration-bend.fixture.json", import.meta.url)));
const sample = JSON.parse(
  readFileSync(new URL("../../../../content/ml/recommender-systems/predicting-clicks-on-ads-at-facebook-experiments/results/sample.json", import.meta.url)),
);

function rng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const RATES = [1, 0.5, 0.2, 0.1, 0.05, 0.025, 0.01];
const near = (a, b, tol, what) => assert.ok(Math.abs(a - b) <= tol, `${what}: ${a} vs ${b}`);

test("metrics and the isotonic fit match the Python computation", () => {
  assert.ok(fixture.cases.length >= 30);
  for (const c of fixture.cases) {
    const b = r.binsFor(c.w);
    const q = c.iso ? m.isotonic(b) : m.mapped(b, { xs: m.XS, ys: c.ys });
    if (c.iso) c.iso.forEach((v, j) => near(q[j], v, 1e-12, "isotonic"));
    const got = m.metrics(b, q);
    near(got.ne, c.ne, 1e-9, "NE");
    near(got.cal, c.cal, 1e-9, "calibration");
    near(got.auc, c.auc, 1e-9, "AUC");
  }
});

test("any strictly increasing map leaves AUC unchanged, and a decreasing piece changes it", () => {
  const rand = rng(5);
  for (const w of RATES) {
    const b = r.binsFor(w);
    const base = m.metrics(b, m.mapped(b, m.identity())).auc;
    let changed = 0;
    for (let t = 0; t < 40; t++) {
      let y = -9 + rand() * 4;
      const inc = m.XS.map(() => (y += 0.05 + rand() * 2));
      const curve = { xs: m.XS, ys: inc };
      assert.ok(m.monotone(curve));
      const after = m.metrics(b, m.mapped(b, curve));
      assert.equal(after.auc, base);
      // swap two neighbouring points inside the data: the map now decreases there
      const j = 1 + Math.floor(rand() * (m.XS.length - 2));
      const bent = { xs: m.XS, ys: inc.map((v, i) => (i === j ? inc[j - 1] - 1 : v)) };
      assert.ok(!m.monotone(bent));
      if (m.metrics(b, m.mapped(b, bent)).auc !== base) changed += 1;
    }
    assert.ok(changed > 0, `w=${w}: some decreasing map changes AUC`);
  }
});

test("the recalibration preset is q = p / (p + (1 - p) / w)", () => {
  for (const w of RATES) {
    const c = m.recalibration(w);
    for (let z = -7.4; z < 3.4; z += 0.137) {
      const p = m.sigmoid(z);
      near(m.apply(c, z), p / (p + (1 - p) / w), 1e-12, `w=${w}, p=${p}`);
    }
  }
  // the note's example: p = 0.2 at w = 0.025 maps to about 0.0062
  near(m.apply(m.recalibration(0.025), m.logit(0.2)), 0.0062, 0.00005, "note's example");
});

test("binned metrics are close to the experiment's per-prediction metrics", () => {
  for (const row of sample.rows.filter((x) => x.seed === 0)) {
    const b = r.binsFor(row.w);
    for (const [key, curve] of [["raw", m.identity()], ["recal", m.recalibration(row.w)]]) {
      const got = m.metrics(b, m.mapped(b, curve));
      near(got.ne, row[key].ne, 0.002 * row[key].ne, `${row.w} ${key} NE`);
      near(got.cal, row[key].cal, 0.004 * row[key].cal, `${row.w} ${key} calibration`);
      // binning ties the impressions inside each 0.05-wide bin, which moves AUC slightly
      near(got.auc, row[key].auc, 0.005, `${row.w} ${key} AUC`);
    }
  }
});

test("AUC from bins agrees with brute force over pairs", () => {
  const rand = rng(9);
  for (let t = 0; t < 50; t++) {
    const len = 1 + Math.floor(rand() * 12);
    const n = Array.from({ length: len }, () => 1 + Math.floor(rand() * 6));
    const k = n.map((x) => Math.floor(rand() * (x + 1)));
    const s = n.map(() => Math.floor(rand() * 5));
    let wins = 0;
    let P = 0;
    let N = 0;
    n.forEach((ni, i) => {
      P += k[i];
      N += ni - k[i];
      n.forEach((nj, j) => {
        const pos = k[i];
        const neg = nj - k[j];
        wins += pos * neg * (s[i] > s[j] ? 1 : s[i] === s[j] ? 0.5 : 0);
      });
    });
    const want = P && N ? wins / (P * N) : 0.5;
    near(m.auc(n, k, s), want, 1e-12, "AUC");
  }
});

test("render: finished figure with its controls disabled", () => {
  for (const preset of ["raw", "down", "recal"]) {
    const html = r.render({ preset });
    assert.match(html, new RegExp(`^<figure class="calibration-bend" data-preset="${preset}">`));
    for (const control of html.match(/<(button|input)\b[^>]*>/g)) assert.match(control, /disabled/, control);
    assert.equal((html.match(/class="cb-handle"/g) || []).length, m.XS.length);
    assert.equal((html.match(/tabindex="0"/g) || []).length, 0);
    assert.match(html, /AUC is unchanged/);
    assert.doesNotMatch(html, /\bid="/);
    assert.doesNotMatch(html, /—/);
  }
  assert.match(r.render({ preset: "nonsense" }), /data-preset="raw"/);
});
