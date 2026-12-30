import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { DOTS, measured, median, miss, turn, type Pages } from "./model.ts";
import { chart, readings } from "./render.ts";

const at = new URL("../../../../../../../content/systems/performance/microbenchmarks/", import.meta.url);
const read = (name: string) => JSON.parse(readFileSync(new URL(name, at), "utf8"));

test("the line is the throughput of a queue simulated separately", () => {
  const cases = read("mlp_queue_reference.json").cases.filter((c: { latency: string }) => c.latency === "fixed");
  assert.ok(cases.length >= 10);
  for (const c of cases) {
    const want = c.chains * c.time_per_access;
    assert.ok(Math.abs(turn(c.chains, c.buffers, 178) / want - 1) < 0.01, `${c.chains} lists, ${c.buffers} slots`);
  }
});

test("the dots are the recorded medians and ranges", () => {
  const summary = read("mlp_bench-summary.json");
  for (const pages of ["2m", "4k"] as Pages[]) {
    const rows = summary[pages].rows.filter((r: { chains: number }) => r.chains);
    assert.equal(rows.length, DOTS[pages].length);
    rows.forEach((r: { chains: number; median: number; min: number; max: number }, i: number) => {
      const [k, ...ns] = DOTS[pages][i];
      assert.equal(k, r.chains);
      [r.median, r.min, r.max].forEach((x, j) => assert.ok(Math.abs(ns[j] - x * k) < 0.1));
    });
  }
});

test("what the note says of the fits", () => {
  const off = (pages: Pages, slots: number, m: number, from = 1) => {
    const ds = DOTS[pages].filter(([k]) => k >= from);
    return ds.reduce((a, [k, ns]) => a + Math.abs(turn(k, slots, m) / ns - 1), 0) / ds.length;
  };
  const best = (pages: Pages, m: number, from?: number) => Array.from({ length: 31 }, (_, i) => i + 2).reduce((a, b) => (off(pages, b, m, from) < off(pages, a, m, from) ? b : a));
  assert.equal(best("2m", miss("2m", "few"), 18), 15);
  assert.equal(best("2m", miss("2m", "one")), 15);
  assert.equal(best("4k", miss("4k", "few")), 11);
  assert.equal(best("4k", miss("4k", "one")), 14);
  // Slots counted from the longer turns just before the bend.
  const full = median(DOTS["2m"].filter(([k]) => k >= 18).map(([k, ns]) => ns / k));
  const counts = [10, 11, 12, 13, 14].map((k) => measured("2m", k) / full);
  assert.deepEqual([Math.min(...counts), Math.max(...counts)].map((x) => x.toFixed(1)), ["15.4", "16.5"]);
  assert.equal(Math.round(measured("2m", 24)), 236);
  assert.equal(Math.round(miss("2m", "few")), 145);
  assert.equal(Math.round(miss("4k", "few")), 191);
});

test("every setting draws, and the readings are the line's own", () => {
  for (const pages of ["2m", "4k"] as Pages[]) for (let slots = 2; slots <= 32; slots++) for (const basis of ["one", "few"] as const) {
    const s = { pages, slots, basis };
    for (const phone of [true, false]) assert.doesNotMatch(chart(s, phone), /NaN|undefined/);
    assert.match(readings(s), new RegExp(`${Math.round(turn(24, slots, miss(pages, basis)))} ns`));
  }
});
