import assert from "node:assert/strict";
import { test } from "node:test";
import { START, clamp, service, stage } from "./model.ts";
import { render } from "./render.ts";

const near = (a: number, b: number, by = 0.05) => assert.ok(Math.abs(a - b) <= by, `${a} is not ${b}`);

test("the sums printed in the text", () => {
  near(service(START).total, 42.5);
  assert.equal(service(START).most, 125);
  assert.equal(service(START).limit, "db");
  near(service({ ...START, api: 0 }).total, 40);
  assert.equal(service({ ...START, api: 0 }).most, 125);
  near(service({ ...START, db: 6 }).total, 17.5);
  near(service({ ...START, servers: 2 }).db.wait + 8, 9.5);
  near(service({ ...START, db: 4 }).db.wait + 4, 6.7);
  near(service({ ...START, servers: 2 }).total, 12);
  near(service({ ...START, db: 4 }).total, 9.2);
  assert.equal(service({ ...START, servers: 2 }).most, 250);
  assert.equal(service({ ...START, db: 4 }).most, 250);
  assert.deepEqual([service({ ...START, db: 1.5 }).most, service({ ...START, db: 1.5 }).limit], [500, "api"]);
  const twoAt240 = stage(8, 2, 240);
  const fastAt240 = stage(4, 1, 240);
  near(twoAt240.work + twoAt240.wait, 102, 0.1);
  near(fastAt240.work + fastAt240.wait, 100, 0.1);
});

test("dragging stays between the least work and the start", () => {
  assert.equal(clamp("api", -3), 0);
  assert.equal(clamp("api", 40), 2);
  assert.equal(clamp("db", 0), 1);
  assert.equal(clamp("db", 6.04), 6);
});

test("the formulas agree with two queues simulated request by request", () => {
  let seed = 7;
  const u = () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const exp = (mean: number) => -mean * Math.log(1 - u());
  for (const s of [START, { ...START, db: 6 }, { ...START, db: 4 }, { ...START, servers: 2 as const }]) {
    const n = 2_000_000;
    const free = Array(s.servers).fill(0);
    let now = 0;
    let api = 0;
    let sum = 0;
    for (let i = 0; i < n; i++) {
      now += exp(10);
      api = Math.max(api, now) + exp(s.api);
      const k = free.indexOf(Math.min(...free));
      free[k] = Math.max(free[k], api) + exp(s.db);
      sum += free[k] - now;
    }
    const want = service(s).total;
    near(sum / n / want, 1, 0.02);
  }
});

test("the page starts with the picture finished", () => {
  const html = render();
  for (const words of ["42.5 ms", "20% busy", "80% busy", "125 requests"]) assert.ok(html.includes(words), words);
});
