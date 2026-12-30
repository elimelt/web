import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { cut, FLIGHTS, hashPlan, KEYS, largestFirst, loads, move, NAMES, pigPlan, R, TOTAL, whole } from "./model.ts";

const read = (f: string) => JSON.parse(readFileSync(new URL(`../../../../../../../content/systems/databases/derived-data/ch10-batch-processing-experiments/${f}`, import.meta.url), "utf8"));
const job = (name: string) => read("results.json").runs[name][0];
const recorded = (name: string): number[] => job(name).reduce.toSorted((a: { task: number }, b: { task: number }) => a.task - b.task).map((t: { records: number }) => t.records);

test("the counts are the data's", () => {
  assert.deepEqual(FLIGHTS, read("figure.json").carrier_hist);
  assert.equal(TOTAL, 336776);
  assert.deepEqual(Object.keys(NAMES).sort(), [...KEYS].sort());
});

test("hash loads are those of the recorded jobs, at 4 and 8 reducers", () => {
  assert.deepEqual(loads(hashPlan(4), 4), recorded("join-carrier-r4"));
  assert.deepEqual(loads(hashPlan(8), 8), recorded("join-carrier-r8"));
});

test("Pig's loads are the recorded ones, but for the few records each map task deals unevenly", () => {
  const plan = pigPlan();
  for (const [k, [first]] of Object.entries(job("join-carrier-r8-skewed").plan as Record<string, [number, number]>)) assert.deepEqual(plan[k], [first, (first + 1) % 8]);
  const real = recorded("join-carrier-r8-skewed");
  loads(plan).forEach((l, p) => assert.ok(Math.abs(l - real[p]) <= 8, `${p}: ${l} and ${real[p]}`));
});

test("no reducer count gets whole airlines under United", () => {
  for (const r of [8, 16, 32]) assert.equal(Math.max(...loads(largestFirst(r), r)), FLIGHTS.UA + 1);
});

test("moving and cutting lose no flight and never put two pieces of an airline together", () => {
  let plan = hashPlan();
  let seed = 7;
  const next = (n: number) => (seed = (seed * 48271) % 2147483647) % n;
  for (let i = 0; i < 2000; i++) {
    const k = KEYS[next(KEYS.length)];
    const what = next(5);
    plan = what === 0 ? cut(plan, k) : what === 1 ? whole(plan, k) : move(plan, k, next(plan[k].length), next(R));
    const pieces = KEYS.reduce((a, x) => a + plan[x].length, 0);
    assert.equal(loads(plan).reduce((a, b) => a + b), TOTAL + pieces);
    for (const x of KEYS) assert.equal(new Set(plan[x]).size, plan[x].length);
  }
});

test("the claims in the text", () => {
  assert.equal(Math.max(...loads(hashPlan())), 158161);
  assert.equal(Math.max(...loads(hashPlan(16), 16)), 81034);
  assert.ok(Math.abs(Math.max(...loads(pigPlan())) - 71945) <= 1);
  assert.equal((TOTAL + 16) / 8, 42099);
  // Only United cut, and every piece, largest first, to the least loaded reducer.
  const load = Array.from({ length: R }, () => 0);
  const pieces = KEYS.flatMap((k) => (k === "UA" ? [29334, 29333] : [FLIGHTS[k] + 1]));
  for (const p of pieces.sort((a, b) => b - a)) load[load.indexOf(Math.min(...load))] += p;
  assert.equal(Math.max(...load), 54636);
  const five = pigPlan();
  assert.deepEqual(KEYS.filter((k) => five[k].includes(5)), ["EV", "MQ", "9E"]);
});
