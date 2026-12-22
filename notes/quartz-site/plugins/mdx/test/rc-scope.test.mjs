// Checks the RC scope's exact discretization against the closed-form step
// response 1 − e^(−t/RC), the sinusoidal steady-state gain and phase of
// 1/(1 + jωRC), and an independent fine-step Runge-Kutta integration of
// dV/dt = (Vin − V)/RC on random sketches; and checks that the output never
// leaves the input's range.
import assert from "node:assert/strict";
import { test } from "node:test";
import { load } from "./load.mjs";

const m = await load("components/rc-scope/model.ts");
const r = await load("components/rc-scope/render.ts");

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

function sketch(seed) {
  const R = rng(seed);
  let u = m.shapes.zero.make();
  let i = 0;
  let v = (R() * 2 - 1) * m.V_MAX;
  while (i < m.N - 1) {
    const j = Math.min(m.N - 1, i + 1 + Math.floor(R() * 60));
    const w = R() < 0.3 ? v : (R() * 2 - 1) * m.V_MAX;
    u = m.stroke(u, i, R() < 0.5 ? v : w, j, w);
    i = j;
    v = w;
  }
  return u;
}

const taus = m.R_VALUES.flatMap((res) => m.C_VALUES.map((c) => res * c));

test("a constant input from rest gives 1 − e^(−t/RC) at every sample", () => {
  for (const tau of taus) {
    const y = m.respond(new Array(m.N).fill(1), m.DT, tau, 0);
    y.forEach((v, k) => assert.ok(Math.abs(v - (1 - Math.exp((-k * m.DT) / tau))) < 1e-12, `tau ${tau} k ${k}`));
  }
});

test("a sinusoid's steady state has the phasor gain and phase of 1/(1 + jωRC)", () => {
  for (const cycles of [1, 3, 5, 12, 25]) {
    const w = (2 * Math.PI * cycles) / m.T;
    const u = Array.from({ length: m.N }, (_, i) => Math.cos(w * i * m.DT));
    for (const tau of taus) {
      const a = m.analyse(u, tau);
      assert.equal(a.k, cycles);
      const g = m.gain(w, tau);
      near(g.mag, 1 / Math.hypot(1, w * tau));
      // The traces sampled at 500 points match the continuous steady state |H| cos(ωt + φ).
      // Linear interpolation between samples costs about (ωΔt)²/12 of the amplitude.
      const tol = Math.max(1e-6, (w * m.DT) ** 2 / 8);
      a.out.forEach((y, i) => assert.ok(Math.abs(y - g.mag * Math.cos(w * i * m.DT + g.phase)) < tol, `cycles ${cycles} tau ${tau} i ${i}: ${y}`));
      assert.ok(Math.abs(a.measured.mag - g.mag) < tol && Math.abs(a.measured.phase - g.phase) < 5 * tol);
    }
  }
});

function near(x, y, tol = 1e-12) {
  assert.ok(Math.abs(x - y) <= tol, `${x} vs ${y}`);
}

/** RK4 with 40 substeps per sample on the linearly interpolated input, run for many periods from rest. */
function rk4Periodic(u, tau) {
  const n = u.length;
  const sub = 40;
  const h = m.DT / sub;
  const at = (i, s) => u[i % n] + (u[(i + 1) % n] - u[i % n]) * s;
  const f = (y, uu) => (uu - y) / tau;
  let y = 0;
  const periods = Math.ceil((12 * tau) / m.T) + 2;
  let out = [];
  for (let p = 0; p < periods; p++) {
    out = [];
    for (let i = 0; i < n; i++) {
      out.push(y);
      for (let s = 0; s < sub; s++) {
        const s0 = s / sub;
        const s1 = (s + 0.5) / sub;
        const s2 = (s + 1) / sub;
        const k1 = f(y, at(i, s0));
        const k2 = f(y + (h / 2) * k1, at(i, s1));
        const k3 = f(y + (h / 2) * k2, at(i, s1));
        const k4 = f(y + h * k3, at(i, s2));
        y += (h / 6) * (k1 + 2 * k2 + 2 * k3 + k4);
      }
    }
  }
  return out;
}

test("random sketches agree with an independent Runge-Kutta integration", () => {
  for (let s = 1; s <= 12; s++) {
    const u = sketch(s);
    for (const tau of [2.2e-6, 220e-6, 1e-3, 4.7e-3]) {
      const exact = m.periodic(u, m.DT, tau);
      const ref = rk4Periodic(u, tau);
      exact.forEach((y, i) => assert.ok(Math.abs(y - ref[i]) < 1e-6, `seed ${s} tau ${tau} i ${i}: ${y} vs ${ref[i]}`));
    }
  }
});

test("the output never leaves the input's range, and the steady state closes on itself", () => {
  for (let s = 1; s <= 200; s++) {
    const u = sketch(100 + s);
    const lo = Math.min(...u);
    const hi = Math.max(...u);
    for (const tau of [taus[0], taus[20], taus[taus.length - 1]]) {
      const y = m.periodic(u, m.DT, tau);
      for (const v of y) assert.ok(v >= lo - 1e-12 && v <= hi + 1e-12, `${v} outside [${lo}, ${hi}]`);
      near(m.step(y[m.N - 1], u[m.N - 1], u[0], m.DT, tau), y[0], 1e-9);
    }
  }
});

test("dominant frequency of the starting shapes", () => {
  assert.equal(m.dominant(m.shapes.sine.make()), 5);
  assert.equal(m.dominant(m.shapes.square.make()), 2);
  assert.equal(m.dominant(m.shapes.zero.make()), 0);
});

test("render returns the finished figure with its controls disabled", () => {
  const html = r.render();
  assert.match(html, /^<figure class="rc-scope"/);
  assert.match(html, /<select name="r" disabled>/);
  assert.match(html, /<select name="c" disabled>/);
  assert.equal((html.match(/<button type="button" name="shape" value="\w+" disabled>/g) || []).length, 3);
  // The worked example: 2.2 kΩ, 100 nF, 1 kHz gives 0.586 at −54.1°.
  assert.match(html, /gain <strong>0\.586<\/strong> and phase <strong>−54\.1°<\/strong>/);
});
