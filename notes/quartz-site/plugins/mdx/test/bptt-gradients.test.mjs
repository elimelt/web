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
import { overflow, overlaps, texts, viewBox } from "./svg-text.mjs";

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

test("at b = 2 the gated cells keep far more gradient 50 steps back, and at b = 0 they do not", () => {
  const all = r.sweeps();
  const at = (cell, rho, b) => all.find((s) => s.cell === cell && s.rho === rho).values[r.BIASES.indexOf(b)];
  assert.ok(at("lstm", 0.9, 2) > 1e3 * at("vanilla", 0.9, 2));
  assert.ok(at("gru", 0.9, 2) > 1e3 * at("vanilla", 0.9, 2));
  // With b = 0 the carry is sigma(0) = 1/2 and the advantage disappears.
  assert.ok(at("lstm", 0.9, 0) < 1e2 * at("vanilla", 0.9, 0));
  // the vanilla cell has no gate, so its value does not depend on b
  for (const rho of r.GATED_RHOS) assert.ok(all.find((s) => s.cell === "vanilla" && s.rho === rho).values.every((v, _, a) => v === a[0]));
  // the sweep is the model's own run at each point
  const wt = m.weights("gru");
  assert.equal(at("gru", 0.9, 1.5), m.relative(m.run("gru", { rho: 0.9, drive: m.DRIVE, bias: 1.5 }, wt), r.K_READ));
});

test("the vanilla figure draws a line and a bound per rho, and its table reads the same runs", () => {
  const html = r.render({ preset: "vanilla" });
  assert.equal((html.match(/class="bg-line bg-bound /g) ?? []).length, r.RHOS.length);
  assert.equal((html.match(/class="bg-line bg-(blue|green|purple|orange|red)"/g) ?? []).length, r.RHOS.length);
  const rows = [...html.matchAll(/<tr><th scope="row">.*?<\/tr>/g)].map((x) => x[0]);
  assert.equal(rows.length, r.RHOS.length);
  r.RHOS.forEach((rho, i) => {
    const res = m.run("vanilla", { rho, drive: m.DRIVE, bias: 0 });
    const cells = [...rows[i].matchAll(/<td>([^<]*)<\/td>/g)].map((x) => x[1]);
    const v50 = m.relative(res, 50);
    assert.equal(cells[0], v50 <= m.FLOOR ? "&lt; 10⁻¹²" : r.sci(v50), `rho=${rho}`);
    assert.equal(cells[1], r.sci(rho ** 50));
  });
  // the numbers the note quotes
  assert.match(rows[0], /<td>4\.8 × 10⁻⁹<\/td><td>5\.2 × 10⁻³<\/td>/);
  assert.match(rows[0], /<td>0\.73<\/td>/);
  assert.match(rows[r.RHOS.indexOf(2)], /<td>2\.3 × 10³<\/td>/);
});

test("the gated figure has one line per cell and rho, a table with the quoted values, and no controls", () => {
  const html = r.render({ preset: "gated" });
  assert.equal((html.match(/<path class="bg-line /g) ?? []).length, m.CELLS.length * r.GATED_RHOS.length);
  assert.match(html, /LSTM<\/th><td>2\.5 × 10⁻¹⁰<\/td><td>0\.29\d<\/td><td>2\.5<\/td>/);
  assert.match(html, /GRU<\/th><td>2\.6 × 10⁻⁹<\/td><td>6\.3 × 10⁻³<\/td>/);
  for (const p of m.PRESETS) {
    const h = r.render({ preset: p.id });
    assert.match(h, new RegExp(`data-preset="${p.id}"`));
    assert.ok(!/<(input|button|select)\b/.test(h));
    assert.ok(!/NaN|undefined|Infinity/.test(h));
  }
  assert.match(r.render({}), /data-preset="vanilla"/);
});

test("axis labels stay inside the chart and apart at desktop and phone font sizes", () => {
  for (const preset of "vanilla,gated".split(",")) {
    const svg = r.render({ preset }).match(/<svg[\s\S]*?<\/svg>/)[0];
    for (const size of [12, 20]) {
      const boxes = texts(svg, { "bg-tick": size });
      assert.deepEqual(overflow(boxes, viewBox(svg)), [], `${preset} ${size}px`);
      assert.deepEqual(overlaps(boxes), [], `${preset} ${size}px`);
    }
  }
});
