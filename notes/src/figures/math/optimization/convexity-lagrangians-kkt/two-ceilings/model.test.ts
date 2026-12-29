import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { POWER_BEST, jobsBest, jobsCeiling, lowest, powerCeiling } from "./model.ts";
import { render } from "./render.ts";

const ref = JSON.parse(readFileSync(new URL("../../../../../../content/math/optimization/convexity-lagrangians-kkt-experiments/reference.json", import.meta.url), "utf8"));
const near = (a: number, b: number, tol: number) => assert.ok(Math.abs(a - b) <= tol, `${a} is not ${b}`);

test("the lowest ceiling over power is the best division", () => {
  const low = lowest(powerCeiling, 0.5, 3);
  near(low.value, ref.best.carried, 1e-9);
  near(low.price, ref.best.price, 1e-4);
  near(POWER_BEST, ref.best.carried, 5e-5);
});

test("the lowest ceiling over whole jobs is what jobs that can be split would earn", () => {
  const low = lowest(jobsCeiling, 0, 20);
  near(low.value, ref.jobs.lowest, 1e-6);
  near(low.price, 25 / 3, 1e-4);
  assert.equal(jobsBest(), ref.jobs.best);
});

test("the drawing holds no broken numbers", () => assert.doesNotMatch(render(), /NaN|undefined|Infinity/));
