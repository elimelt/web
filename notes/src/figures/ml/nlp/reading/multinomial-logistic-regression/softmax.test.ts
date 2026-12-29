import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { LARGEST, named, reading, start, step } from "./ledger/model.ts";
import { tableHtml } from "./ledger/render.ts";
import { REVIEWS, advance, fresh, hasBest, size, train } from "./regions/model.ts";
import { chosen } from "./regions/render.ts";
import { add, corrections, loss, scores, softmax, type Table } from "./softmax.ts";

const reference = JSON.parse(readFileSync(new URL("../../../../../../content/ml/nlp/reading/multinomial-logistic-regression-experiments/reference.json", import.meta.url), "utf8"));
const near = (a: number, b: number, by: number, what = "") => assert.ok(Math.abs(a - b) <= by, `${what} ${a} is not ${b}`);
const nearTable = (a: Table, b: Table, by: number) => a.forEach((w, k) => w.forEach((v, j) => near(v, b[k][j], by)));

test("probabilities, loss and a step agree with NumPy", () => {
  assert.equal(reference.ledger.length, 100);
  for (const c of reference.ledger) {
    softmax(scores(c.W, c.x)).forEach((p, k) => near(p, c.p[k], 1e-12));
    near(loss(c.W, c.x, c.truth), c.loss, 1e-11);
    const D = corrections(c.W, c.x, c.truth);
    nearTable(add(c.W, D, 0.1), c.next, 1e-12);
    for (let j = 0; j < 3; j++) near(D[0][j] + D[1][j] + D[2][j], 0, 1e-12, "column");
  }
});

test("the text's numbers", () => {
  const r = reading(start());
  assert.deepEqual(r.scores, [2.5, -1, 1]);
  assert.deepEqual(r.p.map((p) => p.toFixed(3)), ["0.798", "0.024", "0.178"]);
  assert.equal(r.loss.toFixed(2), "1.73");
  assert.deepEqual(r.D.map((d) => d.map((v) => v.toFixed(3))), [["-1.596", "-0.798", "-0.798"], ["-0.048", "-0.024", "-0.024"], ["1.644", "0.822", "0.822"]]);
  assert.deepEqual([1, 2, 3].map((n) => reading(named(String(n))).p[2].toFixed(2)), ["0.36", "0.54", "0.66"]);
  const cells = r.D.flatMap((d, k) => d.map((v, j) => ({ id: `${k},${j}`, v: Math.abs(v) }))).sort((a, b) => b.v - a.v);
  assert.deepEqual(cells.slice(0, 2).map((c) => c.id).sort(), LARGEST);
});

test("what a phrase in the text puts in the ledger", () => {
  const r = reading(start());
  for (const name of ["plus100", "relative"]) {
    const q = reading(named(name));
    q.p.forEach((p, k) => near(p, r.p[k], 1e-12, name));
    nearTable(q.D, r.D, 1e-12);
  }
  assert.deepEqual(reading(named("plus100")).scores, [102.5, 99, 101]);
  assert.deepEqual(named("relative").W, [[3.5, -3.5, 0], [0, 0, 0], [1.5, -2, 1]]);
  reading(named("nobad")).D.forEach((d) => near(d[1], 0, 0));
});

test("a covered table doesn't show a correction", () => {
  assert.ok(!tableHtml(start(false)).includes("1.596"));
  assert.ok(!step(start(false)).picks.length);
});

test("whether a best table exists agrees with SciPy's linear programs", () => {
  assert.equal(reference.best.length, 218);
  for (const c of reference.best) assert.equal(hasBest(c.reviews.map(([good, bad, truth]: number[]) => ({ good, bad, truth }))), c.best, JSON.stringify(c.reviews));
});

test("training with the penalty arrives where scikit-learn does", () => {
  assert.ok(reference.fits.length > 10);
  for (const f of reference.fits) nearTable(train(f.reviews.map(([good, bad, truth]: number[]) => ({ good, bad, truth })), 0.5).W, f.W, 1e-4);
});

test("the seventeen reviews: training settles, and without either odd one it doesn't", () => {
  const all = train(REVIEWS, 0);
  assert.ok(all.settled);
  assert.equal(size(all.W).toFixed(1), "2.3");
  const alone = REVIEWS.map((_, i) => i).filter((i) => !hasBest(chosen(REVIEWS.map((_, k) => k !== i))));
  assert.deepEqual(alone, [5, 11]);
  for (const i of alone) {
    const rest = chosen(REVIEWS.map((_, k) => k !== i));
    assert.ok(!train(rest, 0).settled);
    assert.ok(train(rest, 0.5).settled);
  }
  assert.ok(!hasBest(chosen(REVIEWS.map((_, k) => !alone.includes(k)))));
});

test("training in slices is training", () => {
  let r = fresh();
  while (!r.done) r = advance(r, REVIEWS, 0, 137);
  assert.deepEqual(r, train(REVIEWS, 0));
});
