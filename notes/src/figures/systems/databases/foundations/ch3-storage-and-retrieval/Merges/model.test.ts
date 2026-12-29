import assert from "node:assert/strict";
import { test } from "node:test";
import { BATCHES, LIMITS, best, cheapest, crowded, done, everything, follow, merge, run, start, total, write, type State } from "./model.ts";
import { statusHtml } from "./render.ts";

/** An independent search, merging any neighbouring files, any number of times, over plain arrays. */
function slow(limit: number, batches: number): number {
  let seen = new Map<string, number>([["", 0]]);
  for (let b = 0; b < batches; b++) {
    const next = new Map<string, number>();
    const visit = (files: number[], cost: number) => {
      const k = files.join();
      if ((next.get(k) ?? Infinity) <= cost) return;
      next.set(k, cost);
      for (let i = 0; i < files.length; i++)
        for (let j = i + 2; j <= files.length; j++) {
          const size = files.slice(i, j).reduce((x, y) => x + y, 0);
          visit([...files.slice(0, i), size, ...files.slice(j)], cost + size);
        }
    };
    for (const [k, c] of seen) visit([...(k ? k.split(",").map(Number) : []), 1], c + 1);
    seen = new Map([...next].filter(([k]) => k.split(",").length <= limit));
  }
  return Math.min(...seen.values());
}

test("merging only the newest files is no worse than merging any neighbours", () => {
  // The figure's plans for the first 9 batches, by the same rule, against every possible merge.
  for (const limit of [1, 2, 3, 4]) {
    const memo = (n: number, k: number): number => (n === 0 ? 0 : Math.min(...[...Array(n)].map((_, i) => i + 1).map((m) => plan(n, k, m))));
    // Known recurrence: the oldest file last grows at batch m; before that it was one of k files, after it k - 1 remain.
    const plan = (n: number, k: number, m: number): number => {
      if (k === 0) return Infinity;
      const before = m === 1 ? 0 : memo(m - 1, k);
      const after = m === n ? 0 : memo(n - m, k - 1);
      return before + 1 + (m === 1 ? 0 : m) + after;
    };
    assert.equal(memo(8, limit), slow(limit, 8), `limit ${limit}`);
  }
});

test("least totals for 16 batches", () => {
  // From a separate Python search over all suffix merges (merge_plans.py).
  assert.deepEqual(LIMITS.map((k) => best(k).total), [151, 60, 42, 35, 28, 16]);
});

test("the best plan can be followed and costs what it says", () => {
  for (const k of LIMITS) {
    const b = best(k);
    const s = follow(start(k), b.plan);
    assert.equal(total(s), b.total);
    assert.ok(done(s));
  }
});

test("policies", () => {
  assert.equal(total(run(start(3), cheapest)), 120);
  assert.equal(total(run(start(3), everything)), 66);
  assert.equal(total(run(start(1), everything)), 1 + 15 + 135);
  assert.equal(total(run(start(16), everything)), 16);
});

test("files always hold every batch once, and random play never beats the best", () => {
  let seed = 1;
  const rnd = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
  for (let g = 0; g < 500; g++) {
    let s: State = start(3);
    while (!done(s)) {
      s = crowded(s) || rnd() < 0.1 ? merge(s, Math.floor(rnd() * Math.max(1, s.files.length - 1))) : write(s);
      assert.equal(s.files.reduce((a, b) => a + b, 0), s.times.length);
    }
    assert.ok(total(s) >= 42);
  }
});

test("writing stops while there are too many files, and at the end", () => {
  let s = start(1);
  s = write(write(s));
  assert.equal(s.files.length, 2);
  assert.equal(write(s), s);
  assert.equal(merge(s, 1), s);
  assert.equal(merge(s, 0).files.length, 1);
  assert.equal(run(start(3), everything).times.length, BATCHES);
});

test("too many files are named at every limit", () => {
  for (const limit of LIMITS) {
    let s = start(limit);
    while (!crowded(s) && !done(s)) s = write(s);
    if (limit < BATCHES) assert.match(statusHtml(s), /^[A-Z][a-z]+ files, and a read may open/);
    else assert.ok(done(s));
  }
});
