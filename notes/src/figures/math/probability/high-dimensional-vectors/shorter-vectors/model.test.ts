import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { DATA, place } from "./model.ts";
import { bars, ordinal, render, view } from "./render.ts";

const root = new URL("../../../../../../", import.meta.url);
const printed = readFileSync(new URL("content/math/probability/high-dimensional-vectors-experiments/sections.txt", root), "utf8");
const sum = (a: number[]) => a.reduce((x, y) => x + y, 0);

test("every histogram holds every other section", () => {
  assert.match(printed, new RegExp(`${DATA.sections.toLocaleString("en-US")} sections, ${DATA.words.toLocaleString("en-US")} different words`));
  for (const q of DATA.queries) for (const h of [q.before, ...q.after]) assert.equal(sum(h), DATA.sections - 1);
});

test("places agree with the histograms and the printed output", () => {
  for (const q of DATA.queries)
    for (const [i, n] of q.near.entries()) {
      assert.ok(printed.includes(`[${n.rank.join(", ")}]`));
      const nearer = (h: number[], x: number) => {
        const bin = Math.floor((x - DATA.low) / DATA.bin + 1e-6);
        return [sum(h.slice(0, Math.max(0, bin - 1))), sum(h.slice(0, bin + 2))];
      };
      const [lo, hi] = nearer(q.before, n.before);
      assert.ok(lo <= i && i < hi);
      n.after.forEach((x, k) => {
        const [a, b] = nearer(q.after[k], x);
        assert.ok(a < n.rank[k] && n.rank[k] <= b, `${n.name} ${k}`);
      });
    }
});

test("nothing leaves the drawing", () => {
  for (const q of DATA.queries)
    for (let k = 0; k < DATA.ks.length; k++) {
      const v = view(q, k);
      for (const p of v.lines.flat()) assert.ok(p >= 0 && p <= 680);
      assert.doesNotMatch(v.before + v.after, /NaN|-/);
    }
  for (const q of DATA.queries) for (const a of q.after) for (const y of bars(a, false).matchAll(/V([\d.]+)/g)) assert.ok(Number(y[1]) <= 100);
  assert.ok(place(Math.SQRT2) > 50 && place(Math.SQRT2) < 60);
  assert.deepEqual([1, 2, 3, 11, 21, 112, 1110].map(ordinal), ["1st", "2nd", "3rd", "11th", "21st", "112th", "1,110th"]);
  assert.doesNotMatch(render(), /undefined|NaN/);
});
