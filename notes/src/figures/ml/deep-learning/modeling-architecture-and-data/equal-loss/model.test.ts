import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { least } from "./render.ts";
import { GOALS, TRIED, VOLUMES, about, amount, bill, cheapest, loss, tokensFor, wall } from "./model.ts";

const url = new URL("../../../../../../content/ml/deep-learning/modeling-architecture-and-data-experiments/equal_loss.json", import.meta.url);
const ref = JSON.parse(readFileSync(url, "utf8"));
const near = (a: number, b: number, rel = 1e-6) => assert.ok(Math.abs(a / b - 1) < rel, `${a} against ${b}`);

test("agrees with the brute-force search in equal_loss.py", () => {
  assert.deepEqual(VOLUMES, ref.volumes);
  for (const g of GOALS) {
    const r = ref[g.name];
    const l = loss(g.n, g.d);
    near(l, r.loss);
    near(wall(l), r.wall);
    near(tokensFor(g.n / 2, l), r.half_size_tokens);
    VOLUMES.forEach((s, i) => {
      const c = cheapest(l, s);
      near(c.total, r.cheapest[i].total);
      near(c.n, r.cheapest[i].n, 1e-3);
      near(bill(g.n, l, s).total / c.total, r.times_cheapest[i]);
    });
  }
});

test("a goal's own size needs its own tokens, and smaller than the wall needs infinitely many", () => {
  for (const g of GOALS) {
    const l = loss(g.n, g.d);
    near(tokensFor(g.n, l), g.d);
    assert.equal(tokensFor(wall(l) * 0.99, l), Infinity);
    assert.ok(tokensFor(wall(l) * 1.01, l) > 1e15);
  }
});

test("the numbers the note prints", () => {
  const l = loss(7e9, 1e12);
  assert.equal(about(cheapest(l, 0).n), "16B");
  assert.equal((bill(7e9, l, 0).total / cheapest(l, 0).total).toFixed(1), "1.4");
  assert.equal(about(cheapest(l, 3e12).n), "7B");
  assert.equal(about(tokensFor(3.5e9, l)), "11T");
  assert.equal(about(cheapest(l, 1e12).n), "9.2B");
  assert.equal(about(cheapest(l, 1e13).n), "5.4B");
  assert.ok(Math.abs(bill(10e9, l, 0).total / cheapest(l, 0).total - 1.1) < 0.01);
  assert.ok(Math.abs(bill(28e9, l, 0).total / cheapest(l, 0).total - 1.1) < 0.01);
  // Tokens served until the smaller model's dearer training is earned back.
  const back = (n: number) => (bill(n, l, 0).total - cheapest(l, 0).total) / (2 * (cheapest(l, 0).n - n));
  assert.equal(about(back(7e9)), "690B");
  const g = loss(280e9, 300e9);
  assert.equal(about(cheapest(g, 0).n), "47B");
  assert.equal((bill(280e9, g, 0).total / cheapest(g, 0).total).toFixed(1), "2.0");
});

test("amounts", () => {
  assert.deepEqual([0, 3e11, 1e12, 9.996e11, 7e9, 15.8e9, 1.34e12].map(amount), ["0", "300B", "1T", "1T", "7B", "16B", "1.3T"]);
});

test("the handle can't leave the chart", () => {
  for (const g of GOALS) {
    const n = least({ of: g.id, n: g.n, served: 0 });
    near(tokensFor(n, loss(g.n, g.d)), 3e13);
    assert.ok(n < g.n);
  }
});

test("the corner is where the runs behind the fit stop, and only LLaMA-7B's curve touches it", () => {
  const fit = JSON.parse(readFileSync(new URL("fit_uncertainty.json", url), "utf8"));
  near(TRIED.n, fit.params[1], 1e-4);
  near(TRIED.d, fit.tokens[1], 1e-4);
  const inside = GOALS.map((g) => tokensFor(TRIED.n, loss(g.n, g.d)) <= TRIED.d);
  assert.deepEqual(inside, [true, false, false]);
  assert.ok(tokensFor(15.6e9, loss(7e9, 1e12)) > TRIED.d);
});
