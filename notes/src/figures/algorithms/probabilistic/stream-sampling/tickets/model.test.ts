import assert from "node:assert/strict";
import { test } from "node:test";
import { N, VIEWS, W, below, chance, draw, sample, ticketOf } from "./model.ts";
import { STOPS, WIDTH, linePath, render, x, y } from "./render.ts";

test("the records are the ones of the experiments", () => {
  assert.equal(N, 39_986);
  assert.equal(VIEWS, 147_216);
  assert.equal(W.at(-1), 7563);
});

test("a sample is the k lowest tickets, by a plain scan", () => {
  const d = draw(3);
  for (const kind of ["plain", "weighted"] as const) {
    for (const k of [1, 100, 4000]) {
      const s = sample(d, kind, k);
      let lower = 0;
      for (let i = 0; i < N; i++) lower += Number(d.u[i] / (kind === "plain" ? 1 : W[i]) < s.t);
      assert.equal(lower, k);
      assert.equal(below(d, kind, s.t), k);
      assert.ok([...s.kept].every((i) => ticketOf(d, kind, i) < s.t));
    }
  }
});

// Over many draws: kept shares per weight against min(1, wt), estimates against
// the truth, and the medians that runs.py found with NumPy.
test("chances and estimates agree with the formula and with runs.py", () => {
  const RUNS = 80;
  const cuts: number[] = [];
  const estimates = { plain: [] as number[], weighted: [] as number[] };
  const got = new Map<number, [number, number]>([1, 2, 5, 7563].map((w) => [w, [0, 0]]));
  for (let r = 0; r < RUNS; r++) {
    const d = draw(1000 + r);
    for (const kind of ["plain", "weighted"] as const) estimates[kind].push(sample(d, kind, 100).estimate / VIEWS);
    const s = sample(d, "weighted", 100);
    cuts.push(1 / s.t);
    for (const [w, sums] of got) {
      sums[0] += [...s.kept].filter((i) => W[i] === w).length;
      sums[1] += chance("weighted", w, s.t) * W.filter((v) => v === w).length;
    }
  }
  const median = (a: number[]) => a.toSorted((p, q) => p - q)[a.length >> 1];
  assert.ok(Math.abs(median(cuts) / 1364 - 1) < 0.05, `1/t ${median(cuts)}`);
  for (const [w, [seen, expected]] of got) assert.ok(Math.abs(seen / expected - 1) < 0.15, `${w}: ${seen} ${expected}`);
  const mean = estimates.weighted.reduce((a, b) => a + b) / RUNS;
  assert.ok(Math.abs(mean - 1) < 0.03, `mean ${mean}`);
  const low = estimates.plain.filter((e) => e < 1).length / RUNS;
  // runs.py says 84%; the standard error of 80 draws is 4 points.
  assert.ok(low > 0.7 && low < 0.95, `below the truth ${low}`);
});

test("on the drawing, kept dots are exactly those under the line", () => {
  const d = draw(1);
  for (const kind of ["plain", "weighted"] as const) {
    for (const k of STOPS) {
      const s = sample(d, kind, k);
      // The line's corners, as numbers.
      const at = [...linePath(kind, s.t).matchAll(/([\d.]+) ([\d.]+)/g)].map((m) => [Number(m[1]), Number(m[2])]);
      assert.ok(at.every(([px], j) => px <= WIDTH && px >= (at[j - 1]?.[0] ?? 0)), `${kind} k=${k} leaves the drawing or turns back`);
      const height = (px: number) => {
        const j = Math.max(1, at.findIndex((p) => p[0] >= px));
        const [a, b] = [at[j - 1], at[j]];
        return b[0] === a[0] ? b[1] : a[1] + ((b[1] - a[1]) * (px - a[0])) / (b[0] - a[0]);
      };
      const kept = new Set(s.kept);
      for (let i = 0; i < N; i += 7) {
        const gap = y(d.u[i]) - height(x(i));
        if (Math.abs(gap) > 1.5) assert.equal(gap > 0, kept.has(i), `${kind} k=${k} record ${i} gap ${gap}`);
      }
    }
  }
});

test("the markup stays small", () => assert.ok(render().length < 90_000, `${render().length}`));
