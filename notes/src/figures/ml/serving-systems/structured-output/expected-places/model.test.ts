// The counts against distortion.json, which distortion.py wrote from the same
// places, at the cuts it used, and against the text.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { BINS, bins, edge, split } from "./model.ts";
import { B, render, sidesHtml } from "./render.ts";

const read = (f: string) => JSON.parse(readFileSync(new URL(`../../../../../../content/ml/serving-systems/structured-output/${f}`, import.meta.url), "utf8"));
const near = (a: number, b: number) => assert.ok(Math.abs(a - b) < 1e-9, `${a} ${b}`);

test("places.json is one line per place of distortion-prompts.json", () => {
  const { expected, right } = read("places.json");
  const p = read("distortion-prompts.json") as { PL: number; word: string; masked_argmax: string; exact_argmax: string }[];
  assert.equal(expected.length, 1269);
  assert.equal(right.length, 1269);
  const code = (x: (typeof p)[number]) => Number(x.masked_argmax === x.word) + 2 * Number(x.exact_argmax === x.word);
  for (const k of [0, 1, 2, 3]) assert.equal([...right].filter((c) => Number(c) === k).length, p.filter((x) => code(x) === k).length);
  assert.deepEqual(expected, p.map((x) => Number(x.PL.toPrecision(3))).sort((a, b) => a - b));
});

test("the cuts at 1% and 10% agree with distortion.json", () => {
  const by = read("distortion.json").by_PL;
  near(edge(30), 0.01);
  near(edge(40), 0.1);
  const [low] = split(B, 30);
  assert.equal(low.places, by["0-0.01"].n);
  near(low.filter, by["0-0.01"].masked_argmax_acc);
  near(low.exact, by["0-0.01"].exact_argmax_acc);
  const [, high] = split(B, 40);
  assert.equal(high.places, by["0.1-0.5"].n + by["0.5-1.01"].n);
  const all = read("distortion.json").all;
  const [none, whole] = split(B, 0);
  assert.equal(none.places, 0);
  near(whole.filter, all.masked_argmax_acc);
  near(whole.exact, all.exact_argmax_acc);
});

test("every place is drawn, at every cut", () => {
  assert.equal(bins(read("places.json")).flat().reduce((a, b) => a + b), 1269);
  for (let k = 0; k <= BINS; k++) assert.ok(!/NaN|undefined/.test(sidesHtml(k)));
  assert.match(render(), /name="cut"[^>]*disabled/);
});
