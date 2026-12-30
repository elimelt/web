import assert from "node:assert/strict";
import { test } from "node:test";
import { asMnist, DIGITS, MAPS1, move, room, run, type Point } from "./model.ts";
import { apply, FILTER, MAP } from "../filter/model.ts";
import { parts, place, render } from "./render.ts";

const NINE = DIGITS[9].image;
const right = (n: number) => run(move(NINE, 0, n));

test("the scores are the ones NumPy recorded", () => {
  for (const d of DIGITS) run(d.image).logits.forEach((v, i) => assert.ok(Math.abs(v - d.logits[i]) < 2e-3, `${d.label}: ${v} and ${d.logits[i]}`));
});

test("the 9 is a 9 up to one pixel right and a 4 from two", () => {
  assert.deepEqual([-3, -2, -1, 0, 1, 2, 3, 4].map((n) => right(n).answer), [9, 9, 9, 9, 9, 4, 4, 4]);
  assert.deepEqual(room(NINE), [6, 2, 8, 4]);
});

test("first maps move exactly with the digit; pooled maps do for 2 pixels and not for 1", () => {
  const home = right(0);
  const moved = (maps: Float32Array, n: number, by: number) => {
    const out = new Float32Array(maps.length);
    for (let i = 0; i < maps.length; i++) if ((i % n) - by >= 0 && (i % n) - by < n) out[i] = maps[i - by];
    return out;
  };
  // Columns that the picture's background moved into hold the background's value in both.
  const apart = (a: Float32Array, b: Float32Array, n: number, edge: number) => a.reduce((m, v, i) => (i % n < edge ? m : Math.max(m, Math.abs(v - b[i]))), 0);
  for (const n of [1, 2, 3, 4]) assert.equal(apart(right(n).map1, moved(home.map1, 28, n), 28, n), 0, `first maps, ${n}`);
  assert.equal(apart(right(2).pool1, moved(home.pool1, 14, 1), 14, 1), 0);
  assert.equal(apart(right(4).pool1, moved(home.pool1, 14, 2), 14, 2), 0);
  assert.ok(apart(right(1).pool1, home.pool1, 14, 0) > 0.5);
  assert.ok(apart(right(1).pool1, moved(home.pool1, 14, 1), 14, 1) > 0.5);
});

test("last maps move with the digit for 4 pixels, not for 2, and the answer is a 4 for both", () => {
  const home = right(0).pool2;
  const byOne = home.map((_, i) => (i % 7 ? home[i - 1] : 0));
  const norm = (v: Float32Array) => Math.hypot(...v);
  const apart = (n: number) => norm(right(n).pool2.map((v, i) => v - byOne[i])) / norm(home);
  assert.ok(apart(4) < 0.05);
  assert.ok(apart(2) > 0.6);
  assert.equal(Math.round(100 * right(4).probs[4]), 96);
});

test("one filter at one place gives one value of the map", () => {
  for (const [y, x] of [[15, 12], [9, 13], [0, 0], [27, 27], [20, 19]]) assert.ok(Math.abs(Math.max(0, apply({ y, x }).sum) - MAP[y * 28 + x]) < 1e-6);
  assert.ok(FILTER < MAPS1);
});

test("a drawn stroke becomes an MNIST-like picture and is read", () => {
  const line: Point[] = [[8, 3], [8, 20]];
  assert.equal(run(asMnist([line])).answer, 1);
  const ring: Point[] = Array.from({ length: 41 }, (_, i) => [9 + 5 * Math.cos((i * Math.PI) / 20), 12 + 7 * Math.sin((i * Math.PI) / 20)]);
  assert.equal(run(asMnist([ring])).answer, 0);
  assert.equal(asMnist([]).some(Boolean), false);
  assert.ok(asMnist([[[3, 3]]]).some(Boolean));
});

test("the built page shows a finished figure", () => {
  assert.match(render(), /name="answer" aria-live="polite">9</);
  assert.equal(parts(right(2)).second.match(/<svg/g)?.length, 16);
  assert.equal(place(-1, 2), "2 right, 1 up");
});
