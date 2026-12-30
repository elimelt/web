import assert from "node:assert/strict";
import { test } from "node:test";
import { READERS, STEPS, hitAt } from "./render.ts";
import { PLACES, cut, pick } from "./model.ts";
import reference from "./reference.json" with { type: "json" };

// reference.json: the first 50 of all 10,000 books, sorted by numpy.
test("the page picks the same 50 books in the same order as the full catalogue", () => {
  READERS.forEach((r, k) =>
    STEPS.forEach((b, i) => {
      assert.deepEqual(pick(r, b).top, reference[k][i], `${r.name}, b = ${b}`);
    }),
  );
});

test("the line has the 50 books above it and every other book below", () => {
  for (const r of READERS)
    for (const b of STEPS) {
      const { top, bar } = pick(r, b);
      const chosen = new Set(top);
      r.score.forEach((s, i) => assert.equal(s > cut(bar, r.likes[i], b), chosen.has(i)));
      r.rest.score.forEach((s, i) => assert.ok(s < cut(bar, r.rest.likes[i], b) + 0.05));
    }
});

test("the held-out book is on the list exactly when its rank says so", () => {
  for (const r of READERS)
    STEPS.forEach((b, i) => {
      const { bar } = pick(r, b);
      assert.equal(r.next.score > cut(bar, r.next.likes, b), r.next.rank[i] <= PLACES);
    });
});

test("every book that can be among the first ten has a title", () => {
  for (const r of READERS) for (const b of STEPS) for (const i of pick(r, b).top.slice(0, 10)) assert.ok(r.title[i]);
});

test("the hit rate peaks near b = 1", () => {
  const best = STEPS.reduce((a, _, i) => (hitAt(i) > hitAt(a) ? i : a), 0);
  assert.ok(STEPS[best] >= 0.9 && STEPS[best] <= 1.3);
});
