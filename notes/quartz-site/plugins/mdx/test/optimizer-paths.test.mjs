// Checks the optimizer paths figure against an independent NumPy
// implementation of the same loss and the same five update rules
// (content/math/optimization/optimizer-experiments/fig_reference.py, which writes
// fig_reference.json), and checks the gradient, the Hessian and the contour
// tracer against finite differences and a closed form.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { load } from "./load.mjs";

const m = await load("components/optimizer-paths/model.ts");
const r = await load("components/optimizer-paths/render.ts");
const here = path.dirname(fileURLToPath(import.meta.url));
const ref = JSON.parse(
  readFileSync(path.join(here, "../../../../content/math/optimization/optimizer-experiments/fig_reference.json"), "utf8"),
);

const close = (a, b, rel, what) =>
  assert.ok(Math.abs(a - b) <= rel * Math.max(Math.abs(a), Math.abs(b), 1e-300), `${what}: ${a} vs ${b}`);

test("the problem matches NumPy: L, the minimizer, the minimum and kappa", () => {
  for (const [id, want] of Object.entries(ref.presets)) {
    const p = m.problem(m.presetById(id));
    assert.equal(p.n, 569);
    close(p.L, want.L, 1e-10, `${id} L`);
    close(p.fstar, want.fstar, 1e-12, `${id} f*`);
    close(p.wstar[0], want.wstar[0], 1e-7, `${id} w*_1`);
    close(p.wstar[1], want.wstar[1], 1e-7, `${id} w*_2`);
    close(p.kappa, want.kappa_star, 1e-6, `${id} kappa`);
  }
});

test("scaled and unscaled are the same model: f* agrees and w* differs by the feature scales", () => {
  const a = m.problem(m.presetById("scaled"));
  const b = m.problem(m.presetById("unscaled"));
  close(a.fstar, b.fstar, 1e-12, "f*");
  close(a.wstar[0], b.wstar[0] * 351.6048, 1e-7, "w1");
  close(a.wstar[1], b.wstar[1] * 4.2973, 1e-7, "w2");
});

test("every optimizer reproduces the NumPy run: steps to 1e-6 and the gap at steps 10 and 100", () => {
  for (const c of ref.cases) {
    const p = m.problem(m.presetById(c.preset));
    const alpha = c.method === "adam" ? c.a : c.a / p.L;
    const run = m.run(p, c.method, alpha, c.beta);
    const tag = `${c.preset}/${c.method}/${c.a}/${c.beta}`;
    assert.equal(run.diverged, c.diverged, `${tag} diverged`);
    if (c.hit === null) assert.equal(run.hit, null, `${tag} hit`);
    else assert.ok(Math.abs(run.hit - c.hit) <= 1, `${tag} hit ${run.hit} vs ${c.hit}`);
    for (const [k, want] of [
      [10, c.gap10],
      [100, c.gap100],
    ]) {
      if (want === null || want === undefined) continue;
      const got = run.gaps[k] ?? 0;
      // Gaps below 1e-12 are at the floor of double-precision loss differences.
      if (want < 1e-12) assert.ok(got < 1e-11, `${tag} gap${k} ${got}`);
      else close(got, want, 1e-5, `${tag} gap${k}`);
    }
  }
});

test("the gradient and Hessian match central differences", () => {
  for (const id of ["scaled", "unscaled", "correlated"]) {
    const p = m.problem(m.presetById(id));
    const w = [p.wstar[0] * 0.6 + 0.1 * Math.abs(p.wstar[0]), p.wstar[1] * 1.3];
    const g = m.grad(p, w[0], w[1]);
    const h = m.hessian(p, w[0], w[1]);
    for (const i of [0, 1]) {
      const e = 1e-5 * Math.max(1, Math.abs(p.wstar[i]));
      const wp = [...w];
      const wm = [...w];
      wp[i] += e;
      wm[i] -= e;
      close(g[i], (m.loss(p, wp[0], wp[1]) - m.loss(p, wm[0], wm[1])) / (2 * e), 1e-5, `${id} grad ${i}`);
      const gp = m.grad(p, wp[0], wp[1]);
      const gm = m.grad(p, wm[0], wm[1]);
      close(h[i === 0 ? 0 : 2], (gp[i] - gm[i]) / (2 * e), 1e-5, `${id} hess ${i}${i}`);
      if (i === 0) close(h[1], (gp[1] - gm[1]) / (2 * e), 1e-5, `${id} hess 01`);
    }
  }
});

test("gradient descent on the scaled problem contracts at most like 1 - 1/kappa_L near the minimum", () => {
  // With step 1/L the error in the slowest direction shrinks by 1 - lambda_min/L
  // per step, so f - f* shrinks by about (1 - lambda_min/L)^2.
  const p = m.problem(m.presetById("scaled"));
  const [lo] = m.eig2(...m.hessian(p, p.wstar[0], p.wstar[1]));
  const run = m.run(p, "gd", 1 / p.L, 0, 400);
  const rate = (run.gaps[300] / run.gaps[200]) ** (1 / 100);
  close(rate, (1 - lo / p.L) ** 2, 1e-3, "rate");
});

test("the contour tracer finds the unit circle of x^2 + y^2", () => {
  const n = 40;
  const v = new Float64Array((n + 1) * (n + 1));
  const at = (i) => -2 + (4 * i) / n;
  for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) v[j * (n + 1) + i] = at(i) ** 2 + at(j) ** 2;
  const seg = m.contour(v, n, n, 1);
  assert.ok(seg.length / 4 > 40);
  for (let k = 0; k < seg.length; k += 2) {
    const x = at(seg[k]);
    const y = at(seg[k + 1]);
    assert.ok(Math.abs(Math.hypot(x, y) - 1) < 0.01, `point ${x}, ${y}`);
  }
});

test("slider positions map to the stated steps and back", () => {
  for (const method of ["gd", "heavy", "nesterov", "adam"]) {
    for (const t of [0, 25, 40, 75, 100]) {
      const a = m.stepFromSlider(method, t, 3.5);
      assert.equal(m.sliderFromStep(method, a, 3.5), t);
    }
  }
  assert.equal(m.stepFromSlider("gd", 40, 2), 0.5);
  close(m.stepFromSlider("adam", 75, 1), 0.1, 1e-12, "adam 75");
});

test("the build renders a finished, disabled figure for every preset and method", () => {
  for (const preset of ["scaled", "unscaled", "correlated"]) {
    for (const method of ["gd", "heavy", "nesterov", "adam", "newton"]) {
      const html = r.render({ preset, method });
      assert.ok(html.includes(`data-preset="${preset}"`));
      assert.ok(html.includes(`data-method="${method}"`));
      assert.ok(html.includes(`data-method="${method}" aria-pressed="true"`));
      assert.equal((html.match(/aria-pressed="true"/g) ?? []).length, 1);
      assert.ok(!/<input(?![^>]*disabled)/.test(html), "inputs render disabled");
      assert.ok(html.includes('class="op-contour"'));
      assert.ok(html.includes('data-part="path"'));
      assert.ok(!html.includes("NaN"), `${preset}/${method} has NaN`);
    }
  }
});

test("the readout reports reached, not reached and diverged runs", () => {
  const p = m.problem(m.presetById("scaled"));
  assert.match(r.readoutText("newton", m.run(p, "newton", 0, 0)), /after <strong>\d+<\/strong> steps/);
  const slow = m.run(m.problem(m.presetById("unscaled")), "gd", 1 / m.problem(m.presetById("unscaled")).L, 0, 50);
  assert.equal(slow.hit, null);
  const div = m.run(p, "heavy", 30 / p.L, 0.99, 2000);
  assert.ok(div.diverged || div.hit === null);
  if (div.diverged) assert.match(r.readoutText("heavy", div), /diverges/);
});
