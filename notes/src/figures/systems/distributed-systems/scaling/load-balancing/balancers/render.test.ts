import assert from "node:assert/strict";
import { test } from "node:test";
import data from "../ages/data.json" with { type: "json" };
import { BALANCERS, REPORTS, apart, all, own, pays, plot, turn, two, verdict } from "./render.ts";

test("names keep their order and their distance", () => {
  const to = apart([10, 12, 13, 60, 61, 200], 13);
  for (let i = 1; i < to.length; i++) assert.ok(to[i] - to[i - 1] >= 13 - 1e-9);
  assert.equal(to[5], 200);
  assert.deepEqual(apart([50, 10]), [50, 10]);
  for (const r of REPORTS.keys()) assert.doesNotMatch(plot(r) + verdict(r), /NaN|undefined/);
});

test("the crossing lies where one curve passes the other", () => {
  for (const r of REPORTS.keys()) {
    const n = pays(r);
    BALANCERS.forEach((b, i) => n && assert.equal(two(r)[i] < own[i], b >= n, `every ${REPORTS[r]}, ${b} balancers`));
    // Comparing all by the reports never beats both others.
    all(r).forEach((v, i) => assert.ok(v >= Math.min(own[i], two(r)[i]), `every ${REPORTS[r]}, ${BALANCERS[i]}`));
  }
  assert.ok(turn.every((v, i) => i === BALANCERS.length - 1 || v > own[i]));
});

test("the numbers of the text", () => {
  const [ten, hundred, r] = [BALANCERS.indexOf(10), BALANCERS.indexOf(100), REPORTS.indexOf(10)];
  const to = (x: number) => x.toFixed(1);
  assert.deepEqual([own[ten], data.alone["inflight-2"][ten][0], all(r)[ten]].map(to), ["3.6", "4.2", "14.7"]);
  assert.ok(Math.abs(two(r)[ten] - 5) < 0.06);
  // Little's law: requests waiting = arrivals per service time x mean time, shared by the balancers.
  assert.equal(Math.round((own[hundred] * data.n * data.load) / 100), 6);
  assert.deepEqual([1, 10, 20].map((e) => verdict(REPORTS.indexOf(e)).match(/\d+/)![0]), ["6", "25", "100"]);
  assert.deepEqual([data.text["two for a fifth of the requests, age 50"][0], data.text["report, less answered, 10 balancers"][0]].map(to), ["7.7", "14.1"]);
  assert.deepEqual([data.text["quick server, two"][0], data.text["quick server, all"][0]].map(Math.round), [2, 8]);
});
