import assert from "node:assert/strict";
import { test } from "node:test";
import { A, PIECES, START, after, pieces, times } from "./model.ts";

const near = (a: number[], b: number[]) => a.forEach((v, i) => assert.ok(Math.abs(v - b[i]) < 1e-9, `${a} is not ${b}`));

test("the pieces are eigenvectors and add up to the start", () => {
  for (const p of PIECES) near(times(A, p.at0), p.at0.map((v) => v * p.factor));
  near(START, [0, 1].map((i) => PIECES[0].at0[i] + PIECES[1].at0[i]));
});

test("scaled pieces add up to the multiplied vector", () => {
  for (let k = 0; k <= 60; k++) near(after(k), [0, 1].map((i) => pieces(k)[0][i] + pieces(k)[1][i]));
});

test("the lengths the text gives", () => {
  const size = (k: number) => Math.hypot(...after(k));
  assert.equal(size(1).toFixed(0), "20");
  assert.equal(size(3).toFixed(1), "30.2");
  assert.ok([1, 2, 4, 5, 10, 40].every((k) => size(k) < size(3)));
  assert.ok(size(37) > 1 && size(38) < 1);
});
