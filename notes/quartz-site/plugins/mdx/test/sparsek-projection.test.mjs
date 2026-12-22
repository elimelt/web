// Checks the SparseK projection against independent references: bisection on
// tau, optimality of the projection against random feasible moves (the
// objective ||m - z||^2 never decreases along a direction that keeps the
// sum and the box), Martins and Astudillo's sort-based sparsemax at k = 1,
// the Jacobian against finite differences, and the build-time markup.
import assert from "node:assert/strict";
import { test } from "node:test";
import { load } from "./load.mjs";

const m = await load("components/sparsek-projection/model.ts");
const r = await load("components/sparsek-projection/render.ts");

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

/** tau by bisection on the non-increasing sum, to 1e-12. */
function bisectTau(z, k) {
  let lo = Math.min(...z) - 1;
  let hi = Math.max(...z);
  for (let i = 0; i < 200; i++) {
    const mid = (lo + hi) / 2;
    const g = z.reduce((s, v) => s + Math.min(1, Math.max(0, v - mid)), 0);
    if (g > k) lo = mid;
    else hi = mid;
  }
  return (lo + hi) / 2;
}

/** Sparsemax (Martins and Astudillo 2016, Algorithm 1). */
function sparsemax(z) {
  const s = [...z].sort((a, b) => b - a);
  let cum = 0;
  let kk = 0;
  let cumK = 0;
  s.forEach((v, j) => {
    cum += v;
    if (1 + (j + 1) * v > cum) {
      kk = j + 1;
      cumK = cum;
    }
  });
  const tau = (cumK - 1) / kk;
  return z.map((v) => Math.max(0, v - tau));
}

const cases = [];
const R = rng(42);
for (let c = 0; c < 300; c++) {
  const n = 2 + Math.floor(R() * 30);
  const spread = [0.3, 2, 8][c % 3];
  const z = Array.from({ length: n }, () => Math.round((R() - 0.5) * spread * 100) / (c % 5 === 0 ? 1 : 100));
  const k = 1 + Math.floor(R() * (n - 1)) + (c % 4 === 0 ? 0.5 : 0);
  if (k < n) cases.push({ z, k });
}
cases.push({ z: m.RECORDED, k: 4 }, { z: [0, 0, 0, 0], k: 2 }, { z: [3, 3, 3, -1, -1], k: 3 });

test("the mask matches bisection on tau and sums to k", () => {
  for (const { z, k } of cases) {
    const p = m.project(z, k);
    const mb = z.map((v) => Math.min(1, Math.max(0, v - bisectTau(z, k))));
    p.m.forEach((v, i) => assert.ok(Math.abs(v - mb[i]) < 1e-9, `z=${z} k=${k} i=${i}: ${v} vs ${mb[i]}`));
    assert.ok(Math.abs(p.m.reduce((a, b) => a + b, 0) - k) < 1e-9);
    for (const v of p.m) assert.ok(v >= 0 && v <= 1);
  }
});

test("no feasible move lowers the distance to z (the mask is the projection)", () => {
  const R2 = rng(7);
  for (const { z, k } of cases) {
    const p = m.project(z, k);
    const dist = (x) => x.reduce((s, v, i) => s + (v - z[i]) ** 2, 0);
    const base = dist(p.m);
    for (let t = 0; t < 40; t++) {
      // Move mass eps from entry a to entry b, clipped to the box: the sum stays k.
      const a = Math.floor(R2() * z.length);
      const b = Math.floor(R2() * z.length);
      if (a === b) continue;
      const eps = Math.min(R2() * 0.3, p.m[a], 1 - p.m[b]);
      if (eps <= 0) continue;
      const x = [...p.m];
      x[a] -= eps;
      x[b] += eps;
      assert.ok(dist(x) >= base - 1e-12, `a move improved the objective for z=${z} k=${k}`);
    }
  }
});

test("k = 1 is sparsemax", () => {
  for (const { z } of cases) {
    if (z.length < 2) continue;
    const a = m.project(z, 1).m;
    const b = sparsemax(z);
    a.forEach((v, i) => assert.ok(Math.abs(v - b[i]) < 1e-9));
  }
});

test("the Jacobian matches finite differences, and only fractional keys receive gradient", () => {
  for (const { z, k } of cases.slice(0, 120)) {
    const p = m.project(z, k);
    const J = m.jacobian(p, z.length);
    const h = 1e-7;
    for (let j = 0; j < z.length; j++) {
      // Skip a score at a kink, where the derivative is one-sided.
      if (z.some((v) => Math.abs(v - p.tau) < 1e-5 || Math.abs(v - p.tau - 1) < 1e-5)) break;
      const zp = [...z];
      zp[j] += h;
      const mp = m.project(zp, k).m;
      for (let i = 0; i < z.length; i++) assert.ok(Math.abs((mp[i] - p.m[i]) / h - J[i][j]) < 1e-4, `J[${i}][${j}]`);
    }
  }
});

test("the recorded row: 16 keys from the prompt and four keys at the default k", () => {
  assert.equal(m.N, 16);
  assert.equal(m.KEYS.join(""), "Good morrow, my ");
  const p = m.project(m.RECORDED, 4);
  // The three largest scores (-1.26, -1.68, -1.73) clear tau + 1, so they are kept whole.
  assert.ok(p.tau + 1 <= -1.73 && p.ones.length >= 3);
  assert.equal(m.attended(p, 3, 16).window.filter(Boolean).length, 3);
});

test("render returns the finished figure with its controls disabled", () => {
  const html = r.render({});
  assert.match(html, /^<figure class="sparsek-projection" data-k="4" data-w="3">/);
  assert.equal((html.match(/<svg/g) || []).length, 2);
  const controls = html.match(/<button\b[^>]*>/g);
  assert.equal(controls.length, 5);
  for (const c of controls) assert.match(c, /\bdisabled\b/);
  assert.equal((html.match(/role="slider"/g) || []).length, 32);
  const tau = m.project(m.RECORDED, 4).tau;
  assert.match(html, new RegExp(`τ = <strong>${tau.toFixed(2).replace("-", "−")}</strong>`));
  assert.match(r.render({ k: 1, w: 0 }), /With k = 1 the projection is sparsemax/);
});
