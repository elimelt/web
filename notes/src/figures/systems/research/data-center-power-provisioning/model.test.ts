import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { CHANCE, GROUPS, IDLE, WINDOWS, atIdle, room } from "./model.ts";

const py = JSON.parse(readFileSync("content/systems/research/data-center-power-provisioning-experiments/provisioning.json", "utf8"));
const near = (a: number, b: number, by: number, what = "") => assert.ok(Math.abs(a - b) <= by, `${what} ${a} is not ${b}`);
const get = (name: string) => GROUPS.find((g) => g.name === name)!;

test("the room left by Table 3's peaks is Table 2's first column", () => {
  const table2 = [7.0, 15.6, 11.0, 17.1, 39.1];
  GROUPS.forEach((g, i) => near(room(g.peak), table2[i], 0.06, g.name));
});

test("average over peak is Table 3's last column", () => {
  const ratio = [72.7, 89.9, 77.2, 84.4, 82.8];
  GROUPS.forEach((g, i) => near((100 * g.average) / g.peak, ratio[i], 0.06, g.name));
});

test("the script gives the same numbers", () => {
  for (const g of GROUPS) {
    near(room(g.peak), py.room[g.name], 0.006);
    near(atIdle(g.average, 10), py.idle_at_a_tenth[g.name][0], 0.006);
    near(atIdle(g.peak, 10), py.idle_at_a_tenth[g.name][1], 0.006);
  }
  near(CHANCE, py.chance_reach_5000, 0.006);
});

// Exact binomial tail for the widest spread possible at a given average:
// every server either idle or flat out.
function tail(n: number, p: number, atLeast: number): number {
  const lf = [0];
  for (let i = 1; i <= n; i++) lf.push(lf[i - 1] + Math.log(i));
  let sum = 0;
  for (let k = atLeast; k <= n; k++) sum += Math.exp(lf[n] - lf[k] - lf[n - k] + k * Math.log(p) + (n - k) * Math.log(1 - p));
  return sum;
}

test("independent servers stay under the mark for half a year", () => {
  near(CHANCE, 2, 0.01);
  for (const g of GROUPS) {
    const p = (g.average - IDLE) / (100 - IDLE);
    const limit = Math.ceil((5000 * (g.average + CHANCE - IDLE)) / (100 - IDLE));
    assert.ok(WINDOWS * tail(5000, p, limit) < 0.003, g.name);
    assert.ok(g.average + CHANCE < g.peak - 6, `${g.name}'s observed peak is far to the right`);
  }
});

test("servers that idle at a tenth reproduce the paper's section 5.2", () => {
  const cut = (g: { peak: number }) => 100 * (1 - atIdle(g.peak, 10) / g.peak);
  const saved = (g: { average: number }) => 100 * (1 - atIdle(g.average, 10) / g.average);
  assert.ok(cut(get("Real datacenter")) > 30 && saved(get("Real datacenter")) > 50);
  for (const name of ["Websearch", "Mapreduce"]) {
    assert.ok(cut(get(name)) >= 5 && cut(get(name)) <= 20, name);
    assert.ok(saved(get(name)) >= 34.5 && saved(get(name)) <= 40, name);
  }
  near(atIdle(100, 10), 100, 1e-9);
  near(atIdle(50, 10), 10, 1e-9);
});
