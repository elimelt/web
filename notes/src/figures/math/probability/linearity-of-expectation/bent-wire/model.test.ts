import assert from "node:assert/strict";
import { test } from "node:test";
import { LENGTH, LINKS, bent, crossings, pull, random, reuleaux, tally, thrown, throwsFrom, type Wire } from "./model.ts";
import { JOINTS, columns, onFloor, rest } from "./render.ts";

const near = (a: number, b: number, by: number, what = "") => assert.ok(Math.abs(a - b) < by, `${what} ${a} is not within ${by} of ${b}`);
const length = (w: Wire) => w.slice(1).reduce((s, p, k) => s + Math.hypot(p[0] - w[k][0], p[1] - w[k][1]), 0);
const mean = (share: number[]) => share.reduce((s, v, k) => s + v * k, 0);
const crumpled = () => {
  const next = random(5);
  let w = bent(0.7);
  for (let k = 0; k < 40; k++) w = pull(w, Math.floor(next() * (LINKS + 1)), [next() * 2 - 1, next() * 2 - 1]);
  return w;
};
const shapes: [string, Wire][] = [["straight", bent(0)], ["half", bent(0.5)], ["ring", bent(1)], ["two turns", bent(2)], ["reuleaux", reuleaux()], ["crumpled", crumpled()]];

test("every shape has the same length and an average of 2, half from each half", () => {
  for (const [name, w] of shapes) {
    near(length(w), LENGTH, 1e-9, name);
    const t = tally(w);
    near(t.share.reduce((s, v) => s + v, 0), 1, 1e-9, name);
    near(mean(t.share), 2, 5e-4, name);
    near(t.first, 1, 5e-4, name);
    near(t.second, 1, 5e-4, name);
  }
});

test("straight: the integral in checks.py", () => {
  [0.1022, 0.21662, 0.27823, 0.38486, 0.01808].forEach((p, c) => near(tally(bent(0)).share[c], p, 2e-3, `${c} crossings`));
});

test("ring and Reuleaux triangle cross twice, a double ring four times or never", () => {
  assert.ok(tally(bent(1)).share[2] > 0.999);
  assert.ok(tally(reuleaux()).share[2] > 0.999);
  const two = tally(bent(2)).share;
  near(two[0], 0.5, 2e-3);
  near(two[4], 0.5, 2e-3);
});

test("the tally agrees with counting single throws, which count the drawn crossings", () => {
  const next = random(9);
  for (const [name, w] of shapes) {
    const n = 20000, seen: number[] = [];
    for (const t of throwsFrom(next, n)) {
      const c = crossings(thrown(w, t)).length;
      seen[c] = (seen[c] ?? 0) + 1 / n;
    }
    tally(w).share.forEach((p, c) => near(seen[c] ?? 0, p, 0.015, `${name}, ${c} crossings`));
  }
});

test("no thrown point lies farther from the middle than half the wire", () => {
  for (const [, w] of shapes) for (const [x, y] of thrown(w, { angle: 1, offset: 0 })) assert.ok(Math.hypot(x, y) <= LENGTH / 2 + 1e-9);
});

test("the bars balance at 2 once the last one stands where its label says", () => {
  const next = random(11);
  let w = bent(0.7);
  for (let k = 0; k < 400; k++) w = pull(w, Math.floor(next() * (LINKS + 1)), [next() * 0.6 - 0.3, next() * 0.6 - 0.3]);
  const t = tally(w), bars = columns(t), last = Number(rest(t).match(/average ([\d.]+)$/)![1]);
  assert.ok(bars[8] > 0.05 && last > 8, `${bars[8]} ${last}`);
  near(bars.slice(0, 8).reduce((s, v, c) => s + v * c, 0) + bars[8] * last, 2, 0.02);
  for (const [name, shape] of shapes.slice(0, 5)) assert.equal(rest(tally(shape)), "", name);
});

test("every dot in a tile lies on a drawn joint, and there is one for each crossing", () => {
  for (const [name, w] of shapes) for (const t of throwsFrom(random(3), 200)) {
    const { dots, count } = onFloor(w, t);
    const ys = [...dots.matchAll(/cy="([-\d.]+)"/g)].map((m) => Number(m[1]));
    assert.equal(ys.length, count[0] + count[1]);
    for (const y of ys) assert.ok(JOINTS.includes(y), `${name}: a dot at ${y}`);
  }
});
