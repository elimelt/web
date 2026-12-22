// Checks the softmax regions model against the note's worked numbers, against
// scikit-learn's L2-penalized multinomial fit and scipy's linprog on random
// review sets (softmax-regions.gen.py writes the fixture), and against
// properties: a common shift of the weights changes no probability, the
// gradient matches finite differences, and gradient descent diverges exactly
// when the LP says the loss has no minimizer.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { load } from "./load.mjs";

const m = await load("components/softmax-regions/model.ts");
const r = await load("components/softmax-regions/render.ts");
const { mulberry32 } = await load("shared/random.ts");
const here = path.dirname(fileURLToPath(import.meta.url));
const fx = JSON.parse(readFileSync(path.join(here, "softmax-regions.fixture.json"), "utf8"));
const pts = (list) => list.map(([x, y, c]) => ({ x, y, c }));

test("the note's worked example", () => {
  const z = m.scores(m.NOTE_W, 2, 1);
  assert.deepEqual(z, [2.5, -1, 1]);
  const p = m.probs(m.NOTE_W, 2, 1).map((v) => Number(v.toFixed(3)));
  assert.deepEqual(p, [0.798, 0.024, 0.178]);
  assert.equal(m.loss(m.NOTE_W, [m.NOTE_REVIEW], 0).toFixed(2), "1.73");
  const W1 = m.step(m.NOTE_W, [m.NOTE_REVIEW], 0, 0.1);
  assert.equal(m.probs(W1, 2, 1)[2].toFixed(3), "0.360");
});

test("L2 fit matches scikit-learn", () => {
  assert.equal(fx.lambda, m.LAMBDA);
  assert.ok(fx.fits.length >= 25);
  for (const f of fx.fits) {
    const P = pts(f.pts);
    const run = m.train([[0, 0, 0], [0, 0, 0], [0, 0, 0]], P, m.LAMBDA);
    assert.ok(run.done && run.iter < m.ITER_CAP, "converged");
    for (let k = 0; k < 3; k++) for (let j = 0; j < 3; j++) assert.ok(Math.abs(run.W[k][j] - f.W[k][j]) < 1e-3, `${JSON.stringify(f.pts)} ${k},${j}`);
  }
});

test("separability matches scipy linprog", () => {
  let yes = 0;
  for (const s of fx.separability) {
    assert.equal(m.separable(pts(s.pts)), s.separable, JSON.stringify(s.pts));
    yes += s.separable;
  }
  assert.ok(yes > 20 && yes < fx.separability.length - 20);
});

test("adding one vector to every class's weights changes no probability", () => {
  const rand = mulberry32(3);
  for (let t = 0; t < 200; t++) {
    const W = [0, 1, 2].map(() => [0, 1, 2].map(() => 6 * rand() - 3));
    const v = [0, 1, 2].map(() => 10 * rand() - 5);
    const x = 6 * rand();
    const y = 6 * rand();
    const a = m.probs(W, x, y);
    const b = m.probs(m.shift(W, v), x, y);
    for (let k = 0; k < 3; k++) assert.ok(Math.abs(a[k] - b[k]) < 1e-12);
  }
});

test("the gradient matches finite differences", () => {
  const rand = mulberry32(5);
  const P = m.OPENING;
  for (const lam of [0, 0.5]) {
    const W = [0, 1, 2].map(() => [0, 1, 2].map(() => 2 * rand() - 1));
    const G = m.grad(W, P, lam);
    for (let k = 0; k < 3; k++)
      for (let j = 0; j < 3; j++) {
        const h = 1e-6;
        const Wp = W.map((w) => [...w]);
        const Wm = W.map((w) => [...w]);
        Wp[k][j] += h;
        Wm[k][j] -= h;
        const fd = (m.loss(Wp, P, lam) - m.loss(Wm, P, lam)) / (2 * h);
        assert.ok(Math.abs(fd - G[k][j]) < 1e-5);
      }
  }
});

test("gradient descent diverges exactly when the LP finds no minimizer", () => {
  assert.equal(m.hasMinimizer(m.OPENING), true);
  assert.equal(m.separable(m.OPENING), false);
  const open = m.train(m.NOTE_W, m.OPENING, 0);
  assert.ok(open.done && open.iter < m.ITER_CAP);
  const cut = m.OPENING.filter((p) => !((p.x === 0 && p.y === 1) || (p.x === 2 && p.y === 0)));
  assert.equal(m.separable(cut), true);
  assert.equal(m.hasMinimizer(cut), false);
  let checked = 0;
  for (const s of fx.separability.slice(0, 24)) {
    // Ten thousand steps, then on to the iteration cap of one hundred thousand.
    const P = pts(s.pts);
    const a = m.advance(m.startRun(m.NOTE_W, P, 0), P, 0, 10000);
    const b = m.advance(a, P, 0, m.ITER_CAP);
    if (m.hasMinimizer(P)) assert.ok(m.gradNorm(b.W, P, 0) < 1e-5, `converges ${JSON.stringify(s.pts)}`);
    else assert.ok(m.norm(b.W) - m.norm(a.W) > 0.3, `grows ${JSON.stringify(s.pts)}`);
    checked++;
  }
  assert.ok(checked === 24);
});

test("render returns the finished figure with its controls disabled", () => {
  const html = r.render({});
  assert.match(html, /^<figure class="softmax-regions">/);
  assert.ok(html.includes("softmax-regions-cell") && html.includes("softmax-regions-region") && html.includes("softmax-regions-line"));
  assert.ok(html.includes("2,900"), "trained state");
  const controls = html.match(/<(button|input)\b[^>]*>/g);
  assert.ok(controls.length >= 6);
  for (const c of controls) assert.match(c, /disabled/);
});
