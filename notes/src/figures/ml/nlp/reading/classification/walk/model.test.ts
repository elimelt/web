import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { SMOOTHING, OPENING, tokenize, walk, weight } from "./model.ts";
import { chance, model, render, rows, signed, total, verdict } from "./render.ts";

const at = (name: string) => JSON.parse(readFileSync(new URL(`../../../../../../../content/ml/nlp/reading/classification-experiments/${name}`, import.meta.url), "utf8"));
const expected = at("nb-figure-expected.json");
const smoothing = at("smoothing.json");
const near = (a: number, b: number) => assert.ok(Math.abs(a - b) < 1e-9, `${a} is not ${b}`);

test("scores and weights agree with scikit-learn's MultinomialNB", () => {
  for (const run of expected.runs) {
    for (const [text, [bad, good]] of Object.entries<[number, number]>(run.log_proba)) {
      assert.deepEqual(tokenize(text), expected.tokens[text]);
      const w = walk(model, text, run.alpha);
      near(w.sum, good - bad);
      near(Math.log(w.p), good);
    }
    for (const [word, x] of Object.entries<number>(run.llr)) near(weight(model, model.index.get(word)!, run.alpha), x);
  }
});

test("the accuracy beside each setting is the one measured", () => {
  for (const s of SMOOTHING) assert.equal(s.right, Math.round(smoothing["5000"].accuracy[String(s.alpha)].mean * 100), `alpha ${s.alpha}`);
});

test("each word starts where the last one ended, and order doesn't matter to the sum", () => {
  const a = walk(model, OPENING, 1);
  a.steps.slice(1).forEach((s, i) => assert.equal(s.from, a.steps[i].to));
  assert.equal(a.steps.at(-1)!.to, a.sum);
  near(walk(model, "mess boring a is Shrek", 1).sum, a.sum);
});

test("without smoothing a zero count decides alone, and two opposite ones leave no answer", () => {
  assert.equal(walk(model, "Shrek is a boring mess", 0).sum, Infinity);
  assert.equal(walk(model, "nbsp is wonderful", 0).sum, -Infinity);
  const both = walk(model, "Shrek met Brenner and it was fine", 0);
  assert.ok(Number.isNaN(both.sum));
  assert.match(verdict(both), /No answer/);
  assert.ok(!/NaN|Infinity/.test(rows(both) + total(both)));
});

test("empty, unknown, hostile and very long input", () => {
  assert.match(verdict(walk(model, "", 1)), /50%/);
  assert.match(verdict(walk(model, "xyzzy", 1)), /50%/);
  assert.ok(!rows(walk(model, "<img src=x>", 1)).includes("<img"));
  for (const s of SMOOTHING) assert.ok(!/NaN|undefined/.test(rows(walk(model, "awful ".repeat(40), s.alpha)) + total(walk(model, "awful ".repeat(40), s.alpha))));
  assert.equal(chance(0.99999), "over 99.9%");
  assert.equal(signed(-0.001), "0.00");
  assert.match(render(), /probability 78%/);
});
