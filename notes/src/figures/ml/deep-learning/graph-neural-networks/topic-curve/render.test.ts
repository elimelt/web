import assert from "node:assert/strict";
import { test } from "node:test";
import data from "../../../../../../content/ml/deep-learning/graph-neural-networks-experiments/results_edges_curve.json" with { type: "json" };
import { crossings, dots, render, words, x, y } from "./render.ts";

test("eleven dots a line, both starting from Cora itself", () => {
  const [random, ring] = [dots("random"), dots("ring")];
  assert.deepEqual([random.length, ring.length], [11, 11]);
  assert.deepEqual(random.at(-1), ring.at(-1));
  assert.equal(data.seeds, 10);
  for (const d of [...random, ...ring]) assert.ok(x(d.same) >= x(0) && x(d.same) <= x(90) && y(d.test) <= y(20) && y(d.test) >= y(90));
});

test("the text's numbers", () => {
  const [random, ring] = [dots("random"), dots("ring")];
  assert.deepEqual([words, random.at(-1)!.test, random[0].test].map((v) => v.toFixed(1)), ["56.7", "82.2", "31.4"]);
  assert.deepEqual([random.at(-1)!.same, random[0].same, ring[0].same].map(Math.round), [81, 17, 0]);
  assert.deepEqual(crossings(random).map(Math.round), [46]);
  assert.equal(Math.round(ring[0].test), 62);
  // The other line dips below words alone and comes back.
  assert.equal(crossings(ring).length, 2);
  assert.ok(Math.min(...ring.map((d) => d.test)) < words);
  assert.match(render(), /^<svg/);
});
