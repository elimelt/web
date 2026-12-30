import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { ROWS, exact, random, simulate } from "./model.ts";

const close = (a: number, b: number, e = 1e-9) => assert.ok(Math.abs(a - b) < e, `${a} is not ${b}`);
const lab = new URL("../../../../../../../content/systems/scheduling/0-foundations/queueing-theory-experiments/", import.meta.url);
const reference = JSON.parse(readFileSync(new URL("pool_reference.json", lab), "utf8"));

test("balance gives the reference's chance to wait and mean", () => {
  for (const key of Object.keys(reference.erlang_c)) {
    const [c, load] = key.split("/").map(Number);
    if (load < 0.99) close(exact(load, c).waits, reference.erlang_c[key], 1e-9);
    // Jobs present = arrival rate times response time, in units of a service time.
    close(exact(load, c).mean, c * load * reference.mmc_mean[key], 1e-6);
  }
});

test("one server gives the geometric shares", () => {
  const { share, mean } = exact(0.9, 1);
  share.slice(0, ROWS - 1).forEach((p, n) => close(p, 0.1 * 0.9 ** n));
  close(mean, 9, 1e-6);
});

test("every line is crossed up as often as down, to within one, and long runs settle", () => {
  for (const [load, c] of [[0.5, 1], [0.9, 1], [0.9, 4], [0.95, 4]]) {
    for (const arrivals of [1, 10, 1000, 1000000]) {
      const run = simulate(load, c, arrivals, 5);
      run.up.forEach((u, n) => assert.ok(u - run.down[n] === 0 || u - run.down[n] === 1));
      close(run.share.reduce((a, b) => a + b, 0), 1, 1e-9);
      if (arrivals === 1000000) run.share.forEach((p, n) => close(p, exact(load, c).share[n], 0.03));
    }
  }
});

test("a job-by-job simulation spends the same shares of time at each number", () => {
  // Independent of the walk: serve jobs in order at the server that is free first, then sweep the events.
  const r = random(99);
  const c = 4, load = 0.8, jobs = 300000;
  const free = Array(c).fill(0);
  const events: [number, number][] = [];
  let t = 0;
  for (let i = 0; i < jobs; i++) {
    t += -Math.log(1 - r());
    const k = free.indexOf(Math.min(...free));
    free[k] = Math.max(t, free[k]) - Math.log(1 - r()) * load * c;
    events.push([t, 1], [free[k], -1]);
  }
  events.sort((a, b) => a[0] - b[0]);
  const time = new Float64Array(ROWS);
  let n = 0, last = 0;
  for (const [at, d] of events) {
    time[Math.min(n, ROWS - 1)] += at - last;
    last = at;
    n += d;
  }
  exact(load, c).share.forEach((p, i) => close(time[i] / last, p, 0.01));
});
