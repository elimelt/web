import assert from "node:assert/strict";
import { test } from "node:test";
import { bars, density, reduce, sumOf } from "../draw/model.ts";
import { PART, PARTS, averageSine, mixed, render } from "./render.ts";

const moments = (f: (v: number) => number): number[] => {
  const m = [0, 0, 0];
  for (let v = -12; v <= 12; v += 0.002) for (let j = 0; j < 3; j++) m[j] += f(v) * v ** j * 0.002;
  return m;
};

test("every stage has area 1, mean 0 and variance 1", () => {
  for (let k = 1; k <= PARTS; k++) moments(mixed(k)).forEach((m, j) => assert.ok(Math.abs(m - [1, 0, 1][j]) < 1e-9, `${k}: ${m}`));
  assert.ok(Math.abs(bars(sumOf(PART, PARTS)!).reduce((s, [a, b, h]) => s + (b - a) * h, 0) - 1) < 1e-12);
});

test("with all four normal it is the normal curve", () => {
  for (let v = -4; v <= 4; v += 0.5) assert.ok(Math.abs(mixed(PARTS)(v) - density(v)) < 1e-15);
});

test("three normal parts and one drawn, by direct integration over the drawn one", () => {
  const p = reduce(PART);
  const mean = p.reduce((s, q, i) => s + q * i, 0);
  const sd = Math.sqrt(p.reduce((s, q, i) => s + q * (i - mean) ** 2, 0));
  const f = mixed(3);
  for (const v of [-2, 0, 0.7]) {
    const want = p.reduce((s, q, i) => s + q * Math.exp(-((v - (i - mean) / (2 * sd)) ** 2) / 1.5), 0) / Math.sqrt(1.5 * Math.PI);
    assert.ok(Math.abs(f(v) - want) < 1e-12);
  }
  assert.doesNotMatch(render(), /NaN|undefined/);
});

test("the average of sin S agrees with Python, and with integrating the density", () => {
  [-0.0816, -0.0612, -0.0408, -0.0204, 0].forEach((want, k) => assert.ok(Math.abs(averageSine(k) - want) < 5e-5, `${k}: ${averageSine(k)}`));
  for (let k = 1; k <= PARTS; k++) {
    let sum = 0;
    for (let v = -12; v <= 12; v += 0.002) sum += mixed(k)(v) * Math.sin(v) * 0.002;
    assert.ok(Math.abs(sum - averageSine(k)) < 1e-9);
  }
});
