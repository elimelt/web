import test from "node:test";
import assert from "node:assert/strict";
import { againstHalf, angle, claimPays, demand, divide, usable, type Rule, type Vec } from "./model.ts";

const near = (a: number, b: number, eps = 1e-9) => assert.ok(Math.abs(a - b) <= eps, `${a} is not ${b}`);
const angles = Array.from({ length: 21 }, (_, i) => 4 + i * 4.1);

/** Reference: hand out tiny tasks one at a time to the team with the lowest count. */
function tiny(count: (h: Vec) => number, a: Vec, b: Vec, size = 1 / 20000): [Vec, Vec] {
  const held: [Vec, Vec] = [[0, 0], [0, 0]];
  const d = [a, b];
  for (;;) {
    const u = count(held[0]) <= count(held[1]) ? 0 : 1;
    const next = d[u].map((x) => x * size);
    if ([0, 1].some((r) => held[0][r] + held[1][r] + next[r] > 1)) return held;
    held[u] = [held[u][0] + next[0], held[u][1] + next[1]];
  }
}

test("raising the level agrees with giving out tiny tasks", () => {
  const rules = { cpu: (h: Vec) => h[0], sum: (h: Vec) => h[0] + h[1], largest: (h: Vec) => (h[0] > h[1] ? h[0] : h[1]) };
  for (const [rule, count] of Object.entries(rules)) {
    for (const [p, q] of [[14, 45], [18, 72], [30, 80], [60, 20], [45, 45], [10, 12]]) {
      const want = tiny(count, demand(p), demand(q));
      const got = divide(rule as Rule, demand(p), demand(q));
      // One task can be worth many shares when it is counted in CPUs only.
      for (const u of [0, 1]) for (const r of [0, 1]) near(got[u][r], want[u][r], 1e-3);
    }
  }
});

test("market prices maximise the product of the two teams' work", () => {
  for (const p of angles) {
    for (const q of angles) {
      const [a, b] = [demand(p), demand(q)];
      const [x, y] = divide("market", a, b);
      const got = (x[0] / a[0]) * (y[0] / b[0]);
      let best = 0;
      const most = Math.min(1 / a[0], 1 / a[1]);
      for (let i = 1; i < 4000; i++) {
        const t = (most * i) / 4000;
        best = Math.max(best, t * Math.min((1 - t * a[0]) / b[0], (1 - t * a[1]) / b[1]));
      }
      assert.ok(got >= best - 1e-9 && got <= best * 1.001, `${p} ${q}: ${got} ${best}`);
      assert.ok(x[0] + y[0] <= 1 + 1e-9 && x[1] + y[1] <= 1 + 1e-9);
    }
  }
});

test("the DRF paper's cluster of 9 CPUs and 18 GB", () => {
  const a: Vec = [1 / 9, 4 / 18];
  const b: Vec = [3 / 9, 1 / 18];
  const tasks = (rule: Rule) => divide(rule, a, b).map((h, i) => h[0] / [a, b][i][0]);
  near(tasks("largest")[0], 3);
  near(tasks("largest")[1], 2);
  near(tasks("market")[0], 45 / 11);
  near(tasks("market")[1], 18 / 11);
});

test("half for everyone: always under largest share and market prices, not under the others", () => {
  let cpu = 0;
  let sum = 0;
  for (const p of angles) {
    for (const q of angles) {
      const [a, b] = [demand(p), demand(q)];
      for (const rule of ["largest", "market"] as const) for (const h of divide(rule, a, b)) assert.ok(againstHalf(h) >= 1 - 1e-9);
      cpu = Math.max(cpu, ...divide("cpu", a, b).map((h) => 1 - againstHalf(h)));
      sum = Math.max(sum, ...divide("sum", a, b).map((h) => 1 - againstHalf(h)));
    }
  }
  assert.ok(cpu > 0.5 && sum > 0.3, `${cpu} ${sum}`);
});

test("no claim pays under largest share or added shares, and some do under market prices", () => {
  let best = 0;
  for (const truth of angles) {
    for (const other of angles) {
      for (let c = 1; c < 90; c++) {
        for (const rule of ["largest", "sum"] as const) assert.ok(claimPays(rule, demand(c), demand(truth), demand(other)) <= 1 + 1e-9);
        best = Math.max(best, claimPays("market", demand(c), demand(truth), demand(other)));
      }
    }
  }
  assert.ok(best > 1.4 && best < 1.5, String(best));
});

test("angles and usable parts", () => {
  near(angle(demand(33)), 33);
  assert.deepEqual(usable([0.5, 0.5], [0.2, 0.4]), [0.25, 0.5]);
});
