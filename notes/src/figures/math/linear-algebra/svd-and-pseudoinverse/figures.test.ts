import assert from "node:assert/strict";
import test from "node:test";
import { apply, pairs } from "./ellipse/render.ts";
import { LEVERS, SAMPLE } from "./levers/render.ts";
import { START } from "./parts/render.ts";
import { meet } from "./share/render.ts";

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

test("the picture sinks under the rounding error at the best cut", () => assert.ok(meet === START));

test("ridge is near 1/sigma for large values and near 0 for small ones", () => {
  const ridge = LEVERS.find((l) => l.rule.includes("λ"))!;
  assert.ok(ridge.to(SAMPLE[0], 0) > 0.9 / SAMPLE[0]);
  assert.ok(ridge.to(0.001, 7) < 0.01);
});
