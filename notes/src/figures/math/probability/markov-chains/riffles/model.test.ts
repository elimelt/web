import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { CARDS, RIFFLES, byBreaks, clash, distance } from "./model.ts";
import { render } from "./render.ts";

const reference = JSON.parse(readFileSync(new URL("../../../../../../content/math/probability/markov-chains-experiments/shuffles.json", import.meta.url), "utf8")) as { riffles: number[]; clash: number[] };

test("distances and bounds are those of shuffles.py", () => {
  for (let t = 1; t <= RIFFLES; t++) {
    assert.ok(Math.abs(distance(CARDS, t) - reference.riffles[t - 1]) < 6e-5, `${t}`);
    assert.ok(Math.abs(clash(CARDS, t) - reference.clash[t - 1]) < 6e-5, `${t}`);
    assert.ok(distance(CARDS, t) <= clash(CARDS, t));
  }
});

test("Bayer and Diaconis's table for 52 cards", () => {
  assert.deepEqual([5, 6, 7, 8, 9, 10].map((t) => distance(52, t).toFixed(3)), ["0.924", "0.614", "0.334", "0.167", "0.085", "0.043"]);
});

test("every order is counted once", () => {
  assert.deepEqual(byBreaks(6), [1n, 57n, 302n, 302n, 57n, 1n]);
  assert.equal(byBreaks(10).reduce((a, b) => a + b), 3628800n);
});

test("draws, with a plain 1 only for bounds that are exactly 1", () => {
  assert.doesNotMatch(render(), /NaN|undefined/);
  assert.equal(render().match(/>1<\/span>/g)?.length, [1, 2, 3, 4, 5].filter((t) => 2 ** t < CARDS).length);
});
