import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { NOISE, START, UNIT, bought, carried, ceiling, missed, parse, setPower, setPrice, unspent } from "./model.ts";
import { render, verdict } from "./render.ts";

// Written by check_numbers.py with a general solver and a grid search.
const ref = JSON.parse(readFileSync(new URL("../../../../../../content/math/optimization/convexity-lagrangians-kkt-experiments/reference.json", import.meta.url), "utf8"));
const near = (a: number, b: number, tol = 1e-6) => assert.ok(Math.abs(a - b) <= tol, `${a} is not ${b}`);
const total = (xs: number[]) => xs.reduce((a, b) => a + b, 0);

test("ceilings and divisions agree with the Python reference", () => {
  for (const [p, r] of Object.entries<{ ceiling: number }>(ref.prices)) near(ceiling(Number(p)), r.ceiling);
  for (const { x, carried: want } of ref.splits) near(carried(x.map((v: number) => Math.round(v * UNIT))), want);
  near(ceiling(ref.best.price), ref.best.carried);
});

test("no division rises above any ceiling, and what is missed adds up to the difference", () => {
  for (let a = 0; a <= UNIT; a += 5)
    for (let b = 0; a + b <= UNIT; b += 5)
      for (let c = 0; a + b + c <= UNIT; c += 5)
        for (const left of [0, 5, 40]) {
          const d = UNIT - a - b - c - left;
          if (d < 0) continue;
          for (const price of [0.5, 0.9, 1, 1.05, 1.4, 2]) {
            const s = { power: [a, b, c, d], price };
            assert.equal(unspent(s.power), left);
            assert.ok(carried(s.power) <= ceiling(price) + 1e-12);
            near(total(missed(s)), ceiling(price) - carried(s.power), 1e-12);
          }
        }
});

test("a channel that sells itself what it wants misses nothing", () => {
  NOISE.forEach((a, i) => near(bought(i, 1.25), Math.max(0, 0.8 - a), 1e-12));
  assert.deepEqual(missed({ power: [70, 0, 0, 0], price: 1 }).map((m) => m > 1e-12), [false, true, false, false, true]);
});

test("power is never made or lost", () => {
  let power = START.power;
  for (let k = 0; k < 5000; k++) {
    const i = (k * 7) % 4;
    const n = (k * 37) % 131;
    const before = unspent(power);
    const was = power[i];
    power = setPower(power, i, n);
    assert.ok(power.every((m) => Number.isInteger(m) && m >= 0), String(power));
    assert.equal(power[i], Math.min(n, UNIT));
    assert.equal(unspent(power), Math.max(0, before + was - power[i]));
  }
  assert.deepEqual(setPower([0, 0, 0, 0], 2, 40), [0, 0, 40, 0]);
  assert.deepEqual(setPower([50, 50, 0, 0], 2, 1), [49, 50, 1, 0]);
});

test("phrases in the text set only what they name", () => {
  assert.deepEqual(parse("price 0.9", START), { power: START.power, price: 0.9 });
  assert.deepEqual(parse("0.65 0.35 0 0 price 1.0526", START), { power: [65, 35, 0, 0], price: 1.0526 });
  assert.equal(setPrice(7), 2);
  assert.match(verdict(START), /1\.277.*1\.00.*1\.615.*0\.338/s);
  assert.match(verdict(parse("0.65 0.35 0 0 price 1.0526", START)), /less than 0\.001/);
  assert.match(render(), /0\.148/);
});
