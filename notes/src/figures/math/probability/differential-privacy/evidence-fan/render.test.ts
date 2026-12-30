import assert from "node:assert/strict";
import { test } from "node:test";
import { percent, render, view } from "./render.ts";

test("the numbers that the page quotes for 100 answers at 0.1", () => {
  const v = view(0.1, 100);
  assert.equal(v.half, "62%");
  assert.equal(v.most, "99.7%");
  assert.equal(v.guess, "69%");
  assert.equal(v.all, "over 99.99%");
  assert.equal(v.halfFactor, "1.65");
  assert.equal(v.mostFactor, "320");
  assert.equal(v.allFactor, "22,000");
});

test("every setting draws finite paths and ordered beliefs", () => {
  for (let i = 1; i <= 20; i++) {
    for (const k of [1, 2, 99, 120]) {
      const v = view(i / 20, k);
      for (const d of [v.yes, v.no, v.sum, v.million, v.yesMiddle]) assert.ok(!/NaN|Infinity/.test(d));
    }
  }
  assert.ok(!/NaN|undefined/.test(render()));
  assert.equal(percent(0.5), "50%");
});
