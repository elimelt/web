// Tests for the eigenvalue orbit. Matrices, their powers and power iteration
// are checked against eigen-orbit.fixture.json, written with numpy by
// content/math/linear-algebra/power-iteration/eigen_orbit_fixture.py. The
// rates are checked against the closed forms for a symmetric matrix:
// tan(theta_k) = tan(theta_0) r^k and |rho_k - lambda_1| = |lambda_1 - lambda_2| sin^2(theta_k).

import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { load } from "./load.mjs";

const model = await load("components/eigen-orbit/model.ts");
const R = await load("components/eigen-orbit/render.ts");
const fixture = JSON.parse(readFileSync(new URL("./eigen-orbit.fixture.json", import.meta.url)));

const spectrum = (c) =>
  c.kind === "real"
    ? { kind: "real", l1: c.p1, l2: c.p2, a: 0, b: 0, t1: c.t1, t2: c.t2 }
    : { kind: "complex", l1: 0, l2: 0, a: c.p1, b: c.p2, t1: c.t1, t2: c.t2 };
const rel = (x, y) => Math.abs(x - y) / Math.max(1, Math.abs(y));

test("A and the closed form A^k = P D^k P^-1 match numpy's matrix_power", () => {
  for (const c of fixture) {
    const s = spectrum(c);
    model.matrix(s).forEach((v, i) => assert.ok(rel(v, c.a[i]) < 1e-14, `${c.kind} A[${i}]`));
    for (const [k, m] of Object.entries(c.powers)) {
      model.power(s, Number(k)).forEach((v, i) => assert.ok(rel(v, m[i]) < 1e-12, `${c.kind} ${c.p1},${c.p2} A^${k}[${i}]: ${v} vs ${m[i]}`));
    }
  }
});

test("power iteration and Rayleigh quotients match numpy step by step", () => {
  for (const c of fixture) {
    const t = (c.x0 * Math.PI) / 180;
    const r = model.run(spectrum(c), [Math.cos(t), Math.sin(t)]);
    for (let k = 0; k <= 40; k++) {
      // Sign flips are part of the run (lambda < 0), so compare vectors, not lines.
      assert.ok(Math.hypot(r.xs[k][0] - c.xs[k][0], r.xs[k][1] - c.xs[k][1]) < 1e-12, `${c.kind} ${c.p1},${c.p2} x_${k}`);
      assert.ok(Math.abs(r.rho[k] - c.rho[k]) < 1e-12, `rho_${k}`);
    }
  }
});

test("orthogonal eigenvectors: angle error decays as r^k and the eigenvalue error as its square", () => {
  let seed = 5;
  const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (let trial = 0; trial < 200; trial++) {
    const l1 = (rand() < 0.5 ? -1 : 1) * (0.5 + rand());
    const l2 = l1 * (rand() * 1.8 - 0.9);
    const t1 = rand() * Math.PI;
    const s = { kind: "real", l1, l2, a: 0, b: 0, t1, t2: t1 + Math.PI / 2 };
    const a0 = rand() * 2 * Math.PI;
    const run = model.run(s, [Math.cos(a0), Math.sin(a0)]);
    const r = Math.abs(l2 / l1);
    assert.ok(Math.abs(run.r - r) < 1e-15);
    const th0 = Math.asin(run.angleErr[0]);
    for (let k = 1; k <= 15; k++) {
      const expect = Math.tan(th0) * r ** k;
      const got = Math.tan(Math.asin(run.angleErr[k]));
      if (expect < 1e-6) break;
      assert.ok(Math.abs(got - expect) <= 1e-9 * Math.max(1, expect) + 1e-12 * k, `trial ${trial} k ${k}: ${got} vs ${expect}`);
      const sin2 = run.angleErr[k] ** 2;
      assert.ok(Math.abs(run.rhoErr[k] - Math.abs(l1 - l2) * sin2) < 1e-12, `rayleigh identity at k ${k}`);
    }
    // The measured factors recover r and r^2.
    const ra = model.rate(run.angleErr);
    const rr = model.rate(run.rhoErr);
    if (ra !== null && r > 0.2) assert.ok(Math.abs(ra - r) < 0.02 * r + 0.01, `rate ${ra} vs ${r}`);
    if (rr !== null && r > 0.3) assert.ok(Math.abs(rr - r * r) < 0.03 * r * r + 0.01, `rayleigh rate ${rr} vs ${r * r}`);
  }
});

test("skewed eigenvectors: the vector still converges at r, the eigenvalue only at r", () => {
  for (const skew of [10, 1]) {
    const t1 = 0.3;
    const s = { kind: "real", l1: 1, l2: 0.8, a: 0, b: 0, t1, t2: t1 + (skew * Math.PI) / 180 };
    const run = model.run(s, [Math.cos(2), Math.sin(2)], 120);
    const ra = model.rate(run.angleErr);
    const rr = model.rate(run.rhoErr);
    assert.ok(Math.abs(ra - 0.8) < 0.02, `angle ${ra}`);
    assert.ok(Math.abs(rr - 0.8) < 0.03, `rayleigh ${rr} at ${skew} degrees`);
  }
});

test("no gap: lambda_2 = -lambda_1 alternates, a complex pair keeps turning", () => {
  const tie = model.run({ kind: "real", l1: 1, l2: -1, a: 0, b: 0, t1: 0.5, t2: 2.1 }, [0.6, 0.8]);
  assert.ok(tie.tie);
  assert.ok(Math.abs(tie.angleErr[40] - tie.angleErr[38]) < 1e-12 && tie.angleErr[40] > 0.1);
  const cx = model.run({ kind: "complex", l1: 0, l2: 0, a: 0.8, b: 0.3, t1: 0.2, t2: 1.9 }, [1, 0]);
  assert.equal(cx.angleErr, null);
  const turn = (k) => Math.atan2(cx.xs[k][0] * cx.xs[k + 1][1] - cx.xs[k][1] * cx.xs[k + 1][0], cx.xs[k][0] * cx.xs[k + 1][0] + cx.xs[k][1] * cx.xs[k + 1][1]);
  assert.ok(Math.abs(turn(30)) > 0.05 && Math.abs(turn(31)) > 0.05);
});

test("dragging an eigenvalue off the axis brings its conjugate, and back onto it splits a double root", () => {
  let st = R.initialState();
  st = R.dragLambda(st, 1, 0.4, -0.5);
  assert.equal(st.s.kind, "complex");
  assert.deepEqual(R.lambdaAt(st, 1), [0.4, -0.5]);
  assert.deepEqual(R.lambdaAt(st, 0), [0.4, 0.5]);
  st = R.dragLambda(st, 0, 0.7, 0.01);
  assert.equal(st.s.kind, "real");
  assert.equal(st.s.l1, 0.7);
  assert.equal(st.s.l2, 0.7);
  st = R.dragLambda(R.initialState(), 1, -0.985, 0);
  assert.equal(st.s.l2, -1);
  // Eigenvectors are kept apart so P stays invertible.
  const v = R.turnVector(R.initialState(), 1, Math.PI / 6 + 0.001);
  assert.ok(model.skewDeg(v.s) >= 1.99);
});

test("render returns the finished figure with its handles inert", () => {
  const html = R.render();
  assert.match(html, /^<figure class="eigen-orbit">/);
  assert.equal((html.match(/class="eigen-orbit-handle/g) || []).length, 5);
  assert.equal((html.match(/tabindex="-1" aria-disabled="true"/g) || []).length, 5);
  assert.doesNotMatch(html, /tabindex="0"/);
  assert.match(html, /orthogonal eigenvectors, r = 0\.600/);
});
