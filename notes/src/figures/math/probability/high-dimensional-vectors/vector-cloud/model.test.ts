import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { DOTS, SIZES, cloud, lengthAt, within } from "./model.ts";
import { REACH, render, words } from "./render.ts";

const root = new URL("../../../../../../", import.meta.url);
const reference = JSON.parse(readFileSync(new URL("content/math/probability/high-dimensional-vectors-experiments/cloud.json", root), "utf8"));
const near = (a: number, b: number, tolerance: number) => assert.ok(Math.abs(a - b) < tolerance, `${a} is not ${b}`);

test("lengths and angles agree with SciPy", () => {
  for (const [d, r] of Object.entries<any>(reference)) {
    [0.025, 0.25, 0.5, 0.975].forEach((q, i) => near(lengthAt(Number(d), q), r.length[i], 1e-6));
    if (Number(d) > 1) near(within(Number(d), 0.95), r.off95, 1e-3);
  }
});

test("every dot is in the drawing, and near its share is in the 95% ranges", () => {
  for (const d of SIZES) {
    const c = cloud(d);
    let angle = 0;
    let length = 0;
    for (const [x, y] of c.dots) {
      const r = Math.hypot(x, y);
      assert.ok(r < REACH, `${r} for ${d}`);
      if (Math.abs(90 - (Math.atan2(y, x) * 180) / Math.PI) < c.off) angle++;
      if (r > c.short && r < c.long) length++;
    }
    // 285 of 300 expected, standard deviation 3.8.
    for (const n of [angle, length]) assert.ok(n >= 0.95 * DOTS - 15, `${n} of ${DOTS} for ${d}`);
  }
});

test("the words beside the finished figure", () => {
  assert.deepEqual(words(cloud(768), 768), { angles: "85.9° to 94.1°", lengths: "26.3 to 29.1", shares: "0.95 to 1.05" });
  assert.deepEqual(words(cloud(3), 3), { angles: "18.2° to 161.8°", lengths: "0.5 to 3.1", shares: "0.27 to 1.77" });
  assert.equal(render().match(/<circle/g)!.length, 2 * DOTS);
  assert.doesNotMatch(render(), /NaN|undefined/);
});
