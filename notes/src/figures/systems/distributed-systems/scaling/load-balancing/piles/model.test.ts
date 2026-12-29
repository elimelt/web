import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { atLeast, counts, join } from "./model.ts";
import { render, summary } from "./render.ts";

const GO = new URL("../../../../../../../content/systems/distributed-systems/scaling/load-balancing-experiments/sim/bins.json", import.meta.url);
const go = JSON.parse(readFileSync(GO, "utf8")) as { N: number; M: number; D: number; Left: boolean; MeanMax: number; Profile: number[] }[];
const mean = (looks: number, n: number, m: number, runs: number) => {
  let sum = 0;
  for (let seed = 1; seed <= runs; seed++) sum += Math.max(...counts(join(looks, seed, n, m), m, n));
  return sum / runs;
};

test("the fullest server agrees with the Go simulator", () => {
  for (const d of [1, 2, 3]) {
    const want = go.find((r) => r.N === 1000 && r.M === 1000 && r.D === d && !r.Left)!.MeanMax;
    assert.ok(Math.abs(mean(d, 1000, 1000, 200) - want) < 0.2, `d = ${d}`);
  }
  const heavy = (d: number) => go.find((r) => r.N === 1000 && r.M === 10000 && r.D === d)!.MeanMax;
  assert.ok(Math.abs(mean(1, 1000, 10000, 40) - heavy(1)) < 1);
  assert.ok(Math.abs(mean(2, 1000, 10000, 40) - heavy(2)) < 0.2);
});

test("the drawn runs are usual ones", () => {
  // Compare with 1,000 other runs: fullest server and idle servers within half a request and three servers of the average.
  for (const [i, looks] of [1, 2].entries())
    for (const sent of [100, 1000]) {
      let most = 0;
      let idle = 0;
      for (let seed = 1001; seed <= 2000; seed++) {
        const held = counts(join(looks, seed), sent);
        most += Math.max(...held) / 1000;
        idle += held.filter((x) => !x).length / 1000;
      }
      const drawn = summary(i, sent);
      assert.ok(Math.abs(drawn.most - most) < 0.6, `${looks}, ${sent}: ${drawn.most} against ${most}`);
      assert.ok(Math.abs(drawn.idle - idle) < 3);
    }
});

test("shares of servers in the text: the limit equations, the exact law and a million servers", () => {
  const one = atLeast(1);
  let tail = 1;
  let term = Math.exp(-1);
  for (let i = 0; i < 6; i++) {
    assert.ok(Math.abs(one[i] - tail) < 1e-5);
    tail -= term;
    term /= i + 1;
  }
  const two = atLeast(2);
  const million = go.find((r) => r.N === 1e6 && r.D === 2 && !r.Left)!.Profile;
  for (let i = 1; i <= 3; i++) assert.ok(Math.abs(two[i] - million[i]) < 0.01 * two[i]);
  // Each level is less than the square of the one below.
  for (let i = 1; i < 6; i++) assert.ok(two[i + 1] < two[i] ** 2);
  assert.deepEqual([one[4], two[4]].map((x) => Math.round(x * 1e6)), [18988, 6]);
});

test("the slider reaches both amounts the text names, and they read as it says", () => {
  assert.match(render(), /min="100" max="1000" step="100" value="1000"/);
  assert.deepEqual([0, 1].map((i) => [summary(i, 1000).most, summary(i, 100).most]), [[19, 4], [12, 3]]);
});
