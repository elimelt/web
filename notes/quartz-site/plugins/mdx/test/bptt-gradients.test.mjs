// Checks the backpropagation-through-time figure against references that do
// not use its backward pass:
//   - central finite differences of the forward pass, perturbing h_t (and
//     c_t for the LSTM) at several steps and rerunning to the loss;
//   - the closed form for a vanilla RNN with no input: h stays 0, tanh'(0) = 1,
//     so dL/dh_{T-k} = (rho Q^T)^k w and its norm is exactly rho^k;
//   - the bound |dL/dh_{T-k}| <= rho^k for a driven tanh RNN, since every
//     step's Jacobian diag(tanh') rho Q has norm at most rho.
import assert from "node:assert/strict";
import { test } from "node:test";
import { load } from "./load.mjs";

const m = await load("components/bptt-gradients/model.ts");
const r = await load("components/bptt-gradients/render.ts");

function fdGrad(cell, wt, p, tr, t, which) {
  // dL/d(state at t) by central differences, rerunning the forward pass from t.
  const n = wt.n;
  const g = new Float64Array(n);
  const eps = 1e-6;
  for (let i = 0; i < n; i++) {
    const f = (d) => {
      const h0 = Float64Array.from(tr.h[t]);
      const c0 = Float64Array.from(tr.c[t]);
      (which === "h" ? h0 : c0)[i] += d;
      return m.loss(wt, m.forward(cell, wt, p, h0, c0, t));
    };
    g[i] = (f(eps) - f(-eps)) / (2 * eps);
  }
  return g;
}

test("random matrices are orthogonal", () => {
  const n = 12;
  const q = m.orthogonal(n, 5);
  for (let a = 0; a < n; a++)
    for (let b = 0; b < n; b++) {
      let dot = 0;
      for (let i = 0; i < n; i++) dot += q[i * n + a] * q[i * n + b];
      assert.ok(Math.abs(dot - (a === b ? 1 : 0)) < 1e-13);
    }
});

test("backward pass matches finite differences for every cell", () => {
  for (const cell of m.CELLS) {
    for (const p of [{ rho: 0.9, drive: 0.5, bias: 2 }, { rho: 1.8, drive: 1, bias: 0.5 }]) {
      const wt = m.weights(cell, 8, 25, 3);
      const tr = m.forward(cell, wt, p);
      const g = m.backward(cell, wt, p, tr);
      for (const t of [0, 5, 13, 24]) {
        for (const which of cell === "lstm" ? ["h", "c"] : ["h"]) {
          const want = fdGrad(cell, wt, p, tr, t, which);
          const got = which === "h" ? g.dh[t] : g.dc[t];
          const scale = Math.max(1e-6, Math.hypot(...want));
          for (let i = 0; i < 8; i++) {
            assert.ok(Math.abs(got[i] - want[i]) <= 1e-6 * scale + 1e-9, `${cell} rho=${p.rho} t=${t} ${which}[${i}]: ${got[i]} vs ${want[i]}`);
          }
        }
      }
    }
  }
});

test("with no input a vanilla RNN's gradient norm is exactly rho^k", () => {
  for (const rho of [0.5, 0.9, 1, 1.3]) {
    const res = m.run("vanilla", { rho, drive: 0, bias: 0 });
    for (let k = 0; k <= m.T; k++) {
      const want = rho ** k;
      assert.ok(Math.abs(res.norms[k] - want) <= 1e-10 * want, `rho=${rho} k=${k}: ${res.norms[k]} vs ${want}`);
    }
  }
});

test("a driven tanh RNN never exceeds the rho^k bound", () => {
  for (const rho of [0.5, 0.9, 1.5, 2.5]) {
    const res = m.run("vanilla", { rho, drive: m.DRIVE, bias: 0 });
    for (let k = 0; k <= m.T; k++) assert.ok(res.norms[k] <= rho ** k * (1 + 1e-12), `rho=${rho} k=${k}`);
  }
});

test("at the presets, the gated cells keep far more gradient 50 steps back", () => {
  const p = m.presetById("gated");
  const [v, l, g] = r.compute(p, p.rho, p.bias);
  assert.ok(m.relative(l, 50) > 1e3 * m.relative(v, 50));
  assert.ok(m.relative(g, 50) > 1e3 * m.relative(v, 50));
  // With b = 0 the carry is sigma(0) = 1/2 and the advantage disappears.
  const [v0, l0] = r.compute(p, p.rho, 0);
  assert.ok(m.relative(l0, 50) < 1e2 * m.relative(v0, 50));
});

test("presets render disabled sliders and the right series", () => {
  for (const p of m.PRESETS) {
    const html = r.render({ preset: p.id });
    assert.match(html, new RegExp(`data-preset="${p.id}"`));
    assert.match(html, new RegExp(`name="rho" [^>]*value="${p.rho}" [^>]*disabled`));
    assert.equal(html.includes('name="bias"'), p.cells.length > 1);
    for (const c of m.CELLS) assert.equal(html.includes(`bg-line bg-${c}`), p.cells.includes(c));
    assert.equal(html.includes("bg-bound"), p.cells.length === 1);
  }
  assert.match(r.render({}), /data-preset="vanilla"/);
});
