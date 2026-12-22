// Tests for the KKT cone. The optimum is checked against kkt-cone.fixture.json,
// written by content/math/optimization/convexity-lagrangians-kkt-kkt-cone/
// qp_reference.py, which enumerates active sets with numpy; the figure's own
// solver is Hildreth's dual coordinate ascent. Random points then check that
// the four conditions hold together only at that optimum.

import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { load } from "./load.mjs";

const model = await load("components/kkt-cone/model.ts");
const { render } = await load("components/kkt-cone/render.ts");
const fixture = JSON.parse(readFileSync(new URL("./kkt-cone.fixture.json", import.meta.url)));

const close = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol, `${msg}: ${a} vs ${b}`);

test("Hildreth's method matches the active-set reference on 44 problems", () => {
  for (const [i, p] of fixture.entries()) {
    const o = model.optimum(p);
    close(o.x[0], p.x[0], 1e-7, `problem ${i} x1`);
    close(o.x[1], p.x[1], 1e-7, `problem ${i} x2`);
    close(o.lambda[0], p.lam[0], 1e-6, `problem ${i} lambda1`);
    close(o.lambda[1], p.lam[1], 1e-6, `problem ${i} lambda2`);
    close(model.f0(p, o.x), p.f, 1e-7, `problem ${i} f`);
  }
});

test("the KKT residual is zero at the optimum, with the reference multipliers", () => {
  for (const [i, p] of fixture.entries()) {
    const k = model.kkt(p, p.x);
    assert.ok(k.all, `problem ${i}: ${JSON.stringify(k.ok)}`);
    assert.ok(k.residual < 1e-9, `problem ${i} residual ${k.residual}`);
    close(k.lambda[0], p.lam[0], 1e-7, `problem ${i} NNLS lambda1`);
    close(k.lambda[1], p.lam[1], 1e-7, `problem ${i} NNLS lambda2`);
  }
});

test("away from the optimum some condition fails, on random points of random problems", () => {
  let seed = 3;
  const rand = () => ((seed = (seed * 1103515245 + 12345) % 2 ** 31) / 2 ** 31);
  let checked = 0;
  for (const p of fixture) {
    for (let t = 0; t < 200; t++) {
      // Random feasible-or-not points, half of them snapped onto a line or the corner.
      let x = [p.x[0] + (rand() - 0.5) * 6, p.x[1] + (rand() - 0.5) * 6];
      if (t % 2) x = model.snap(p, x, 1);
      const d = Math.hypot(x[0] - p.x[0], x[1] - p.x[1]);
      if (d < 0.2) continue;
      const k = model.kkt(p, x);
      // With exact tolerances, KKT holds only at the unique optimum.
      const exact = k.g.every((g) => g <= 1e-9) && k.slack.every((s) => Math.abs(s) < 1e-9) && k.residual < 1e-9;
      assert.ok(!exact, `point ${x} of problem passes KKT at distance ${d}`);
      checked++;
    }
  }
  assert.ok(checked > 4000);
});

test("NNLS against brute force over a grid of multipliers", () => {
  const vs = [
    [1, 2],
    [2, -1],
  ];
  for (const t of [
    [4.29, 2.1],
    [-1, -1],
    [3, -3],
    [0.5, 3],
  ]) {
    const { residual } = model.nnls(vs, t);
    let best = Infinity;
    for (let a = 0; a <= 4; a += 0.002)
      for (let b = 0; b <= 4; b += 0.01) best = Math.min(best, Math.hypot(t[0] - a - 2 * b, t[1] - 2 * a + b));
    assert.ok(residual <= best + 1e-9 && residual >= best - 0.03, `${t}: ${residual} vs ${best}`);
  }
});

test("render returns the finished figure with its handles inert", () => {
  const html = render();
  assert.match(html, /^<figure class="kkt-cone">/);
  assert.equal((html.match(/data-handle=/g) || []).length, 2);
  assert.equal((html.match(/tabindex="-1" aria-disabled="true"/g) || []).length, 2);
  assert.doesNotMatch(html, /tabindex="0"/);
  // The starting point sits on the first constraint with stationarity met but slackness violated.
  assert.match(html, /data-ok="false"><span class="kkt-cone-mark" aria-hidden="true">✗<\/span><span class="kkt-cone-name">Complementary slackness/);
  assert.match(html, /data-found="false"/);
});
