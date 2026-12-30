import assert from "node:assert/strict";
import { test } from "node:test";
import { INPUTS, NORM, REACH, STATES, YES, fromWeights, judge, land, path, split, sum, unfold, type Pt, type Units } from "./model.ts";
import { after, before, handles, placeNames, toInput } from "./render.ts";

let seed = 7;
const rand = () => {
  seed = (Math.imul(seed ^ (seed >>> 15), 0x2c1b3c6d) + 0x9e3779b9) | 0;
  return ((seed ^ (seed >>> 13)) >>> 0) / 2 ** 32;
};
const some = (): Units => [0, 1].map(() => ({ angle: 360 * rand() - 180, off: REACH * (2 * rand() - 1) })) as Units;

// An independent answer: look along 7,200 directions for one that puts all yes points ahead of all no points.
function scan(H: Pt[]): number {
  let best = -Infinity;
  for (let i = 0; i < 7200; i++) {
    const a = (i * Math.PI) / 3600;
    const p = H.map((h) => h[0] * Math.cos(a) + h[1] * Math.sin(a));
    best = Math.max(best, Math.min(p[1], p[2]) - Math.max(p[0], p[3]));
  }
  return best;
}

test("the split exists exactly when a scan of directions finds one, and is as wide", () => {
  let yes = 0;
  for (let i = 0; i < 1500; i++) {
    const H = INPUTS.map((x) => land(some(), x));
    const line = split(H);
    const gap = scan(H);
    if (line) {
      yes++;
      const width = Math.hypot(...line.v);
      assert.ok(Math.abs(width - gap) < 0.002, `${width} ${gap}`);
      H.forEach((h, k) => assert.equal(line.v[0] * h[0] + line.v[1] * h[1] + line.c > 0, YES[k]));
    } else assert.ok(gap < 0.002, `${gap}`);
  }
  assert.ok(yes > 50 && yes < 1450);
});

test("with no zero at any corner no placement works", () => {
  let n = 0;
  while (n < 500) {
    const us = some();
    if (us.some((u) => INPUTS.some((x) => sum(u, x) < 0))) continue;
    n++;
    assert.equal(judge(us).line, null);
  }
});

test("the book's weights land where the book says", () => {
  assert.ok(Math.abs(NORM - Math.hypot(1, 1)) < 1e-12);
  const { H, verdict } = judge(STATES.book);
  const want = [[0, 0], [1, 0], [1, 0], [2, 1]];
  H.forEach((h, i) => h.forEach((v, j) => assert.ok(Math.abs(v - want[i][j]) < 1e-9)));
  assert.deepEqual(verdict, { kind: "split", merged: true });
  assert.deepEqual(fromWeights([3, 3], -3), fromWeights([1, 1], -1));
});

test("the opening fails by a clash and either line alone can mend it", () => {
  assert.deepEqual(judge(STATES.start).verdict, { kind: "clash", group: [0, 1, 2] });
  for (const k of [0, 1]) {
    const us = structuredClone(STATES.start);
    us[k].off = -0.3;
    assert.equal(judge(us).verdict.kind, "split");
  }
  assert.equal(judge(STATES.miss).verdict.kind, "flat");
});

test("bent paths and the unfolded split agree with the layer point by point", () => {
  for (let i = 0; i < 300; i++) {
    const us = some();
    const p: Pt = [rand(), rand()];
    const q: Pt = [rand(), rand()];
    const way = path(us, p, q);
    // Every landed point of the segment lies on the bent path.
    const t = rand();
    const h = land(us, [p[0] + t * (q[0] - p[0]), p[1] + t * (q[1] - p[1])]);
    const off = Math.min(...way.slice(1).map((b, j) => {
      const a = way[j];
      return Math.hypot(h[0] - a[0], h[1] - a[1]) + Math.hypot(h[0] - b[0], h[1] - b[1]) - Math.hypot(b[0] - a[0], b[1] - a[1]);
    }));
    assert.ok(off < 1e-6, `${off}`);
    const { line } = judge(us);
    if (!line) continue;
    for (const { edge } of unfold(us, line, -0.45, 1.45)) for (const e of edge) {
      const g = land(us, e);
      assert.ok(Math.abs(line.v[0] * g[0] + line.v[1] * g[1] + line.c) < 1e-6);
    }
  }
});

test("every placement draws, with nothing outside the frame", () => {
  for (let i = 0; i < 400; i++) {
    const us = some();
    const svg = before(us) + after(us);
    assert.ok(!/NaN|undefined|Infinity/.test(svg));
    const [lo] = toInput(0, 320);
    for (const { knob, tip } of handles(us)) {
      for (const v of [...knob, ...tip]) assert.ok(v > lo && v < 1 - lo, `${v}`);
      assert.ok(Math.hypot(tip[0] - knob[0], tip[1] - knob[1]) > 0.12);
    }
    for (const [, x, y] of after(us).matchAll(/c[x]="([-\d.]+)" cy="([-\d.]+)"/g)) assert.ok(+x > 0 && +x < 320 && +y > 0 && +y < 320, `${x} ${y}`);
  }
  assert.equal(placeNames([{ x: 50, y: 50, text: "(0, 0)" }]).length, 1);
});
