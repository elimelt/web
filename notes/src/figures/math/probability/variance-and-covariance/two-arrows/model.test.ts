import assert from "node:assert/strict";
import { test } from "node:test";
import { LONGEST, RUNS, Y, clamp, correlation, runs, side, square } from "./model.ts";
import { CLOUD, REACH, START, VIEW, arrows, described, handles, rows, says } from "./render.ts";

const near = (a: number, b: number, by = 1e-9, what = "") => assert.ok(Math.abs(a - b) < by, `${what} ${a} is not within ${by} of ${b}`);
const mean = (v: number[]) => v.reduce((s, x) => s + x, 0) / v.length;
const sd = (v: number[]) => Math.sqrt(mean(v.map((x) => (x - mean(v)) ** 2)));

test("the 150 drawn runs have exactly the lengths and the angle of the arrows", () => {
  for (const angle of [0, 30, 60, 90, 112, 150, 180]) for (const x of [0.5, 2, 3, LONGEST]) {
    const s = { angle, x }, r = runs(s);
    assert.equal(r.x.length, RUNS);
    near(mean(r.x), 0);
    near(mean(r.y), 0);
    near(sd(r.x), x);
    near(sd(r.y), Y);
    near(mean(r.x.map((v, k) => v * r.y[k])) / (x * Y), correlation(s));
    near(sd(r.x.map((v, k) => v + r.y[k])), side(s, 1), 1e-9, "sum");
    near(sd(r.x.map((v, k) => r.y[k] - v)), side(s, -1), 1e-9, "difference");
  }
});

test("every run fits in the rows and in the cloud", () => {
  for (const angle of [0, 45, 90, 135, 180]) {
    const { x, y } = runs({ angle, x: LONGEST });
    x.forEach((v, k) => assert.ok(Math.max(Math.abs(v), Math.abs(y[k])) < CLOUD && Math.max(Math.abs(y[k] + v), Math.abs(y[k] - v)) < REACH));
  }
});

test("what the text says about the arrows", () => {
  near(side({ angle: 90, x: 3 }, 1), 5);
  near(side({ angle: 90, x: 3 }, -1), 5);
  near(side({ angle: 180, x: 3 }, 1), 1);
  assert.equal(side({ angle: 112, x: 3 }, 1).toFixed(1), "4.0");
  assert.ok(side({ angle: 111, x: 3 }, 1) > 4 && side({ angle: 113, x: 3 }, 1) < 4);
  assert.equal(side({ angle: 140, x: 3 }, 1).toFixed(1), "2.6");
  assert.equal(side({ angle: 75, x: 3 }, -1).toFixed(1), "4.3");
  assert.equal(side({ angle: 75, x: 1 }, -1).toFixed(1), "3.9");
  for (let k = 0; k <= 10 * LONGEST; k++) assert.ok(side({ angle: 75, x: k / 10 }, -1) >= side({ angle: 75, x: 1 }, -1) - 1e-12);
  assert.ok(square({ angle: 75, x: 1 }) && !square({ angle: 75, x: 3 }) && !square({ angle: 90, x: 3 }));
});

test("nothing leaves the drawing, and no state breaks it", () => {
  for (let angle = 0; angle <= 180; angle += 5) for (const x of [0, 0.1, 3, LONGEST]) {
    const s = { angle, x }, h = handles(s);
    for (const [px, py] of [h.x, h.y]) assert.ok(px >= 10 && px <= VIEW.width - 10 && py >= 10 && py <= VIEW.height - 10);
    const markup = arrows(s) + described(s) + says(s).correlation + rows(s).map((r) => r.d).join("");
    assert.doesNotMatch(markup, /NaN|undefined|Infinity|−0\.00/);
  }
  assert.deepEqual(clamp({ angle: 999, x: -4 }), { angle: 180, x: 0 });
  assert.deepEqual(clamp({ angle: NaN, x: NaN }), { angle: 0, x: 0 });
  assert.deepEqual(clamp(START), START);
});
