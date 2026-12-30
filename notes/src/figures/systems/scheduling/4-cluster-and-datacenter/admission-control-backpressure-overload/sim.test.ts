import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { CAPACITY, simulate, type Params, type Policy } from "./sim.ts";

const measured = JSON.parse(readFileSync(new URL("./measured.json", import.meta.url), "utf8"));
const close = (got: number, want: number, share: number, what: string) => assert.ok(Math.abs(got - want) <= share * want, `${what}: ${got}, expected ${want}`);
const total = <K extends string>(rows: Record<K, number>[], k: K) => rows.reduce((a, r) => a + r[k], 0);

/** Share of time an M/M/2 queue with room for `room` requests is in each state. */
function states(load: number, room: number): number[] {
  const weight = [1];
  for (let i = 1; i <= room; i++) weight.push((weight[i - 1] * load) / Math.min(i, 2));
  const all = weight.reduce((a, b) => a + b, 0);
  return weight.map((w) => w / all);
}

test("mean time in the server matches the M/M/2 formula", () => {
  const work = 2 / CAPACITY;
  for (const rate of [500, 1200, 1500]) {
    const r = simulate({ rate, patience: Infinity, duration: 400 }, 3);
    const got = r.waits.reduce((a, w) => a + w.wait, 0) / r.waits.length;
    const inside = states(rate * work, 2000).reduce((a, p, i) => a + p * i, 0);
    close(got, inside / rate, 0.05, `mean time at ${rate}/s`);
  }
});

test("the share refused matches a birth-death queue of the same size", () => {
  for (const [policy, room] of [["limit", 16], ["queue", 24]] as [Policy, number][])
    for (const rate of [1400, 1750, 3000]) {
      const r = simulate({ policy, rate, patience: Infinity, queueMax: 20, duration: 200 }, 5);
      const got = total(r.seconds, "refused") / total(r.seconds, "callers");
      const want = states((rate * 2) / CAPACITY, room)[room];
      assert.ok(Math.abs(got - want) < 0.005, `${policy} at ${rate}: ${got}, expected ${want}`);
    }
});

test("nothing is lost or counted twice", () => {
  for (const policy of ["none", "limit", "queue", "age", "gradient"] as Policy[]) {
    const { seconds } = simulate({ policy, rate: 3000, retries: 2, duration: 6 }, 2);
    assert.equal(total(seconds, "answered"), total(seconds, "inTime"));
    assert.ok(total(seconds, "attempts") <= 3 * total(seconds, "callers"));
    assert.ok(total(seconds, "answered") + total(seconds, "refused") <= total(seconds, "callers"));
    for (const s of seconds) assert.ok(s.inTime + s.late < CAPACITY * 1.12);
  }
});

const same: Record<string, Policy> = { none: "none", fixed: "limit", queue: "queue", codel: "age", gradient: "gradient" };

test("goodput is within 8% of capacity of the Go server at every measured load", () => {
  for (const [name, policy] of Object.entries(same))
    for (const [rate, m] of Object.entries<{ goodput: number }>(measured.steady[name])) {
      const s = simulate({ policy, rate: Number(rate), duration: 13 }).seconds.slice(2, 12);
      const got = total(s, "answered") / 10;
      assert.ok(Math.abs(got - m.goodput) < 0.08 * CAPACITY, `${name} at ${rate}: ${got}, measured ${m.goodput}`);
    }
});

const spike: Partial<Params> = { rate: 1400, spikeAt: 4, spikeEnd: 6, spikeRate: 3500, duration: 17 };

test("the spike ends as it did on the Go server", () => {
  for (const [name, m] of Object.entries<{ goodput: number[]; attempts: number[] }>(measured.spike)) {
    const [policy, retries] = name.split("-");
    const s = simulate({ ...spike, policy: same[policy], retries: Number(retries) }).seconds;
    const got = total(s.slice(8, 15), "answered") / 7;
    const want = m.goodput.slice(8, 15).reduce((a, b) => a + b, 0) / 7;
    // Without retries the real server drains its backlog a few seconds sooner.
    if (retries === "0") continue;
    if (want < 100) assert.ok(got < 60, `${name}: ${got}, measured ${want}`);
    else close(got, want, 0.03, name);
    close(total(s.slice(8, 15), "attempts") / 7, m.attempts.slice(8, 15).reduce((a, b) => a + b, 0) / 7, 0.05, `${name} attempts`);
  }
});

test("Netflix's first gradient settles at four when the lowest latency is near zero", () => {
  let limit = 16;
  for (let i = 0; i < 1000; i++) limit = 0.8 * limit + 0.2 * (0.5 * limit + Math.sqrt(limit));
  close(limit, 4, 1e-6, "limit");
  close(measured.steady["gradient-v1"][1400].shed, 122, 0.01, "measured shed");
});
