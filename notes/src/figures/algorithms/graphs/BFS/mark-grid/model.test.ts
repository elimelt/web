import assert from "node:assert/strict";
import { test } from "node:test";
import { neighbors, search, type Mark } from "./model.ts";
// Written by check_search.py, which runs the Python printed in the note.
import reference from "./reference.json" with { type: "json" };

const flat = (m: Mark) => reference[m].flat();

test("visits match the printed Python for every place of the mark", () => {
  for (const mark of ["late", "joining", "skip"] as const) {
    const run = search(mark);
    assert.deepEqual(run.left, flat(mark));
    assert.equal(run.total, flat(mark).reduce((a, b) => a + b));
  }
  assert.equal(search("late").peak, reference.peak.late);
  assert.equal(search("joining").peak, reference.peak.joining);
});

test("a late mark gives the binomials, and who added a cell accounts for all of it", () => {
  const choose = (n: number, k: number): number => (k === 0 || k === n ? 1 : choose(n - 1, k - 1) + choose(n - 1, k));
  for (const n of [1, 2, 5, 8]) {
    const { left, added } = search("late", n);
    left.forEach((c, v) => {
      const row = Math.floor(v / n), col = v % n;
      assert.equal(c, choose(row + col, row));
      assert.equal(added[v].reduce((a, [, k]) => a + k, 0), v === 0 ? 0 : c);
      for (const [u, k] of added[v]) {
        assert.ok(u < v && neighbors(v, n).includes(u));
        assert.equal(k, left[u]);
      }
    });
  }
});
