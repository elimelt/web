import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { FIRST, FREEZE, LAST, LOADS, START, TO, aftermath, freeTimes, schedule, waitsAt } from "./model.ts";

const dir = new URL("../../../../../../content/systems/performance/latency-throughput-and-utilization-experiments/", import.meta.url);
const read = (f: string) => JSON.parse(readFileSync(new URL(f, dir), "utf8"));

test("rebuilt schedules have as many requests as the recorded runs", () => {
  for (const r of read("results.json").sweep.const) {
    const a = schedule(r.rho, r.run, r.rho < 0.45 ? 20000 : 12000);
    assert.equal(a.filter((t) => t >= 2000).length, r.n);
  }
});

test("recovery and late requests match freeze.py, which counts idle time instead", () => {
  const ref = read("freeze_reference.json").figure;
  assert.equal(ref.length, 51);
  for (const { load, at, ms, late } of ref) {
    const got = aftermath(schedule(load), at);
    assert.equal(got.late, late);
    // freeze.py stops when the last extra wait is gone, this when the last late request is done
    assert.ok(Math.abs(got.ms - ms) <= 3, `${load} ${at}: ${got.ms} ${ms}`);
  }
});

test("what the strips draw is what an arrival would wait", () => {
  for (const load of LOADS) {
    const a = schedule(load);
    const free = freeTimes(a, START);
    const w = waitsAt(a, a, START);
    w.forEach((x, i) => assert.ok(Math.abs(x - (free[i] - a[i])) < 1e-9));
    const before = waitsAt(a, [START])[0];
    assert.ok(Math.abs(waitsAt(a, [START], START)[0] - before - FREEZE) < 1e-9);
  }
});

test("every freeze the reader can place ends inside the strip", () => {
  for (const load of LOADS) {
    const a = schedule(load);
    for (let at = FIRST; at <= LAST; at += 10) assert.ok(at + aftermath(a, at).ms < TO);
  }
});
