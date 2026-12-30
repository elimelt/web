import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { STEPS, search } from "./model.ts";
import type { Reader } from "./model.ts";
import { average, readers, render } from "./render.ts";

// An index of six books, two per list, searched for the best... with K = 100
// everything opened comes back, so found counts opened lists alone.
test("a small index by hand", () => {
  const r: Reader = { opened: [1, 3, 1, 2, 3, 2], scored: [2, 4, 6, 6, 6, 6, 6, 6], next: "", place: 2, home: 3 };
  assert.deepEqual(search(r, 0).returned, [0, 2]);
  assert.deepEqual(search(r, 1).returned, [0, 2, 3, 5]);
  assert.equal(search(r, 1).next, false);
  assert.equal(search(r, 2).next, true);
});

test("opening every list is a full scan, and more lists never find fewer", () => {
  for (const r of readers) {
    const found = STEPS.map((_, i) => search(r, i).found);
    assert.equal(found.at(-1), 100);
    found.forEach((n, i) => assert.ok(i === 0 || n >= found[i - 1]));
    STEPS.forEach((_, i) => {
      const s = search(r, i);
      assert.equal(s.returned.length + s.deeper, Math.min(100, r.scored[i]));
      assert.ok(s.deeper === 0 || s.deeper > 0);
    });
    if (r.place <= 300) assert.equal(r.opened[r.place - 1], r.home);
  }
});

test("the drawing has numbers in it", () => assert.equal(/NaN|undefined/.test(render()), false));

test("the averages are the recorded faiss runs", () => {
  const q = JSON.parse(readFileSync(new URL("../../../../../../content/ml/recommender-systems/retrieval-and-ranking-experiments/results/quality.json", import.meta.url), "utf8"));
  const ivf = q.runs.flatMap((r: { ivf: unknown[] }) => r.ivf);
  const mean = (f: (r: any) => number) => ivf.reduce((a: number, r: unknown) => a + f(r), 0) / ivf.length;
  STEPS.forEach((p, i) => {
    const kept = mean((r) => r.heldout_hit[p][100]) / mean((r) => r.heldout_hit[100][100]);
    const recall = mean((r) => r.recall_vs_exact[p][100]);
    assert.match(average(i), new RegExp(` ${Math.round(recall * 100)}% of the best 100 are found.* ${Math.round(kept * 100)}% `));
  });
});
