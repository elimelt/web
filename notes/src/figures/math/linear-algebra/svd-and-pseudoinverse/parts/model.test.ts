import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { FILE, FULL, N, PHOTO, SIGMA, fileShares, perPart, rms, smear, undo, worst } from "./model.ts";
import { ERROR_FLOOR, START } from "./render.ts";

const numpy = JSON.parse(readFileSync(new URL("../../../../../../content/math/linear-algebra/svd/smear_results.json", import.meta.url), "utf8"));
const near = (a: number, b: number, rel: number, abs = 0) => assert.ok(Math.abs(a - b) <= rel * Math.abs(b) + abs, `${a} is not ${b}`);

test("sigma agrees with numpy.linalg.svd", () => {
  SIGMA.forEach((s, i) => near(s, numpy.sigma[i], 0, 1e-14));
  for (let i = 1; i < N; i++) assert.ok(SIGMA[i] < SIGMA[i - 1] && SIGMA[i] > 0);
});

test("the smeared file is the same, pixel for pixel", () => {
  const sum = FILE.reduce((acc, x, i) => acc + ((x * (i + 1)) % 1000003), 0);
  assert.equal(sum, numpy.checksum_of_smeared);
  near(rms(FILE, FULL), numpy.rounding_rms, 1e-9);
  near(rms(FILE, PHOTO), numpy.smear_changes_photo_rms, 1e-9);
});

test("both pictures match NumPy at every tenth k and around the best", () => {
  for (const k of [1, 2, 10, 20, 30, 40, 50, 54, 57, 58, 60, 70, 80, 90, 100, 110, 127, 128]) {
    near(worst(smear(k), FULL), numpy.smeared_worst_pixel[k - 1], 1e-6, 1e-9);
    near(rms(undo(k), PHOTO), numpy.undone_rms[k - 1], 1e-5);
  }
});

test("the opening state is the best k, and the picture meets the rounding one part later", () => {
  assert.equal(START, numpy.best_k);
  assert.equal(numpy.rounding_exceeds_picture_from_k, START + 1);
  const shares = perPart(fileShares);
  shares.forEach((s, i) => near(s, numpy.share[i], 1e-9));
  for (const s of shares.slice(63)) assert.ok(Math.abs(s - ERROR_FLOOR) < 0.06, String(s));
});
