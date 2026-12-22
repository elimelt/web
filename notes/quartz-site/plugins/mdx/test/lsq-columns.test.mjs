// Tests for the least-squares columns figure. The exact reference is checked
// against lsq-columns.fixture.json, written with Python's fractions module by
// content/math/linear-algebra/least-squares-accuracy/lsq_columns_fixture.py.
// The solvers' error growth with kappa is checked against the trends in the
// note's recorded 60 x 8 runs (accuracy-60x8.json, numpy and LAPACK against
// an 80-digit mpmath reference).

import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { load } from "./load.mjs";

const model = await load("components/lsq-columns/model.ts");
const R = await load("components/lsq-columns/render.ts");
const fixture = JSON.parse(readFileSync(new URL("./lsq-columns.fixture.json", import.meta.url)));
const recorded = JSON.parse(readFileSync(new URL("../../../../content/math/linear-algebra/least-squares-accuracy/accuracy-60x8.json", import.meta.url)));

const asProblem = (c) => ({ a: Float64Array.from(c.a), b: Float64Array.from(c.b), m: 3, n: 2 });

test("the BigInt solution equals the exact Fraction solution of the stored problem", () => {
  for (const c of fixture) {
    const x = model.exactSolution(asProblem(c));
    assert.deepEqual(
      x.map((r) => `${r.num}/${r.den}`),
      c.exact,
      `kappa 1e${c.logk}, tan ${c.tan}`,
    );
  }
});

test("relative errors are measured exactly: numpy's lstsq answers agree with the solvers' scale", () => {
  for (const c of fixture) {
    const p = asProblem(c);
    const exact = model.exactSolution(p);
    const lstsq = model.relativeError(Float64Array.from(c.lstsq), exact);
    const ours = model.relativeError(model.solveSVD(p), exact);
    // Both are backward stable: within a few hundred times of each other and of the bound.
    const bound = (10 ** c.logk + 10 ** (2 * c.logk) * c.tan) * model.EPS;
    if (c.logk <= 12) {
      assert.ok(lstsq <= 50 * bound + 1e-15, `lstsq at 1e${c.logk}: ${lstsq} vs bound ${bound}`);
      assert.ok(ours <= 50 * bound + 1e-15, `svd at 1e${c.logk}: ${ours} vs bound ${bound}`);
    }
  }
  // A double compared with itself as a rational has zero error.
  const r = [{ num: 3n, den: 4n }, { num: -5n, den: 8n }];
  assert.equal(model.relativeError(Float64Array.from([0.75, -0.625]), r), 0);
  assert.equal(model.ratioToNumber(1n, 3n), 1 / 3);
  assert.equal(model.ratioToNumber(-(10n ** 40n), 3n * 10n ** 20n), -(1e20 / 3));
});

/** Least-squares slope of median log10 error against log10 kappa. */
function slope(points) {
  const n = points.length;
  const mx = points.reduce((s, p) => s + p[0], 0) / n;
  const my = points.reduce((s, p) => s + p[1], 0) / n;
  let sxy = 0;
  let sxx = 0;
  for (const [x, y] of points) {
    sxy += (x - mx) * (y - my);
    sxx += (x - mx) ** 2;
  }
  return sxy / sxx;
}
const median = (v) => {
  const s = [...v].sort((a, b) => a - b);
  return s.length % 2 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2;
};

/** Median errors of the figure's own problems over a kappa sweep at height h. */
function sweep(h, logks) {
  const out = { normal: [], qr: [], svd: [] };
  for (const lk of logks) {
    const errs = { normal: [], qr: [], svd: [] };
    for (let i = 0; i < 25; i++) {
      // Vary the shape so rounding differs from problem to problem.
      const base = { t1: 0.1 + 0.23 * i, t2: 0, l1: 0.6 + 0.025 * i, l2: 1.2 - 0.02 * i, h };
      const s = R.setKappa({ ...base, t2: base.t1 + 0.5 }, lk);
      const r = model.solveAll(s);
      for (const m of ["normal", "qr", "svd"]) if (r.err[m] !== null) errs[m].push(r.err[m]);
    }
    for (const m of ["normal", "qr", "svd"]) if (errs[m].length > 12) out[m].push([lk, Math.log10(median(errs[m]))]);
  }
  return out;
}

function recordedSlope(method, tan) {
  const pts = [];
  for (let lk = 2; lk <= 7; lk += 0.5) {
    const errs = recorded.records.filter((r) => r.tan_theta === tan && Math.abs(r.logk - lk) < 1e-9 && r.err[method] != null).map((r) => r.err[method]);
    if (errs.length) pts.push([lk, Math.log10(median(errs))]);
  }
  return slope(pts);
}

test("in col(A) the normal equations lose twice the digits of QR, as in the recorded 60 x 8 runs", () => {
  const logks = [2, 3, 4, 5, 6, 7];
  const ours = sweep(0, logks);
  const sNormal = slope(ours.normal);
  const sQR = slope(ours.qr);
  const sSVD = slope(ours.svd);
  const refNormal = recordedSlope("normal", 0);
  const refQR = recordedSlope("qr", 0);
  assert.ok(Math.abs(refNormal - 2.01) < 0.05 && Math.abs(refQR - 0.88) < 0.05, `recorded ${refNormal} ${refQR}`);
  assert.ok(Math.abs(sNormal - refNormal) < 0.25, `normal slope ${sNormal} vs recorded ${refNormal}`);
  assert.ok(Math.abs(sQR - refQR) < 0.25, `QR slope ${sQR} vs recorded ${refQR}`);
  assert.ok(Math.abs(sSVD - refQR) < 0.3, `SVD slope ${sSVD}`);
  assert.ok(Math.abs(sNormal / sQR - 2) < 0.5, `ratio ${sNormal / sQR}`);
  console.log(`slopes: normal ${sNormal.toFixed(2)} (recorded ${refNormal.toFixed(2)}), QR ${sQR.toFixed(2)} (${refQR.toFixed(2)}), SVD ${sSVD.toFixed(2)}`);
});

test("off the plane QR's error grows like kappa squared too, as in the recorded large-residual runs", () => {
  const ours = sweep(0.6, [2, 3, 4, 5, 6, 7]);
  const sQR = slope(ours.qr);
  const refQR = recordedSlope("qr", 1);
  assert.ok(refQR > 1.7, `recorded ${refQR}`);
  assert.ok(Math.abs(sQR - refQR) < 0.3, `QR slope ${sQR} vs recorded ${refQR}`);
  console.log(`large residual: QR ${sQR.toFixed(2)} (recorded ${refQR.toFixed(2)})`);
});

test("kappa from the shape matches the SVD of the stored matrix, and setKappa hits its target", () => {
  for (const lk of [0.3, 1, 3, 6, 9, 12]) {
    const s = R.setKappa({ ...model.DEFAULT }, lk);
    const { sigma } = model.jacobiSVD(model.problem(s).a, 3, 2);
    const k = Math.max(...sigma) / Math.min(...sigma);
    assert.ok(Math.abs(Math.log10(model.kappaOf(s)) - lk) < 1e-6, `closed form at ${lk}`);
    if (lk <= 9) assert.ok(Math.abs(Math.log10(k) - lk) < 1e-3 * Math.max(1, lk), `stored SVD at ${lk}: ${k}`);
  }
});

test("render returns the finished figure with its handles inert", () => {
  const html = R.render();
  assert.match(html, /^<figure class="lsq-columns">/);
  assert.equal((html.match(/class="lsq-columns-handle/g) || []).length, 4);
  assert.equal((html.match(/tabindex="-1" aria-disabled="true"/g) || []).length, 4);
  assert.doesNotMatch(html, /tabindex="0"/);
  assert.match(html, /Columns 40\.0° apart/);
  assert.match(html, /<table class="lsq-columns-table">/);
});
