import assert from "node:assert/strict";
import test from "node:test";
import { apply, pairs } from "./ellipse/render.ts";
import { SAMPLE, UNDO } from "./levers/render.ts";
import { FULL, N, PHOTO, SIGMA, build, rms, sharesOf, undo, worst } from "./parts/model.ts";
import { ERROR_FLOOR, START } from "./parts/render.ts";
import { beforeRounding, drowned } from "./share/render.ts";

const close = (a: number, b: number) => assert.ok(Math.abs(a - b) < 1e-9, `${a} is not ${b}`);

test("the shear stretches by the golden ratio and its inverse, along perpendicular pairs", () => {
  const [one, two] = pairs();
  const phi = (1 + Math.sqrt(5)) / 2;
  close(one.s, phi);
  close(two.s, 1 / phi);
  close(one.v[0] * two.v[0] + one.v[1] * two.v[1], 0);
  close(one.u[0] * two.u[0] + one.u[1] * two.u[1], 0);
  // sigma1 u1 v1' + sigma2 u2 v2' is the matrix again
  for (const v of [[1, 0], [0, 1], [2, -3]] as [number, number][]) {
    const back = [0, 1].map((r) => [one, two].reduce((sum, t) => sum + t.s * t.u[r] * (t.v[0] * v[0] + t.v[1] * v[1]), 0));
    apply(v).forEach((x, i) => close(x, back[i]));
  }
});

test("the file alone gives a cut as good as the best one, to two digits", () => {
  assert.equal(drowned, 57);
  assert.equal(rms(undo(drowned - 1), PHOTO).toFixed(1), rms(undo(START), PHOTO).toFixed(1));
  assert.equal(beforeRounding.findIndex((s) => s < ERROR_FLOOR) + 1, 57);
  assert.ok(SIGMA[drowned - 2] > 0.024 && SIGMA[drowned - 1] < 0.024);
});

test("all parts return the unrounded smear to the photo, to a thousandth of a grey level", () => {
  const back = build(sharesOf(FULL), N, (i) => 1 / SIGMA[i]);
  assert.ok(worst(back, PHOTO) < 0.001);
});

test("flattening the shear onto its long axis moves no point of the circle further than sigma 2", () => {
  const [one, two] = pairs();
  let most = 0;
  for (let i = 0; i < 360; i++) {
    const to = apply([Math.cos((i * Math.PI) / 180), Math.sin((i * Math.PI) / 180)]);
    most = Math.max(most, Math.abs(to[0] * -one.u[1] + to[1] * one.u[0]));
  }
  assert.ok(most <= two.s + 1e-12 && most > 0.999 * two.s);
});

test("ridge is near 1/sigma for large values and near 0 for small ones", () => {
  const ridge = UNDO.find((l) => l.rule.includes("λ"))!;
  assert.ok(ridge.to(SAMPLE[0], 0) > 0.9 / SAMPLE[0]);
  assert.ok(ridge.to(0.001, 7) < 0.01);
});
