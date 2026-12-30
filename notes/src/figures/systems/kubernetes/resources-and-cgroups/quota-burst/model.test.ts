import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { finish, keyOf, LIMITS, limitOf, quantile, settingOf, simulate, THREADS, WORK, type Setting } from "./model.ts";
import { fileHtml, plotHtml, walls, wordsHtml } from "./render.ts";
import sim from "./sim.json" with { type: "json" };

const settings: Setting[] = [...THREADS.flatMap((threads) => LIMITS.map((limit) => ({ threads, limit }))), settingOf("4/1/short"), settingOf("4/1/burst")];

test("the burst ends when an independent simulation (sim.py) says it does", () => {
  for (const { config: c, phase, wall } of sim) {
    assert.ok(Math.abs(finish(simulate(c.threads, c.work, { quota: c.quota, period: c.period, burst: c.burst }, phase)) - wall) < 0.05, JSON.stringify({ c, phase, wall }));
  }
});

test("every thread gets its CPU time and no period gives more than its budget", () => {
  for (const s of settings) {
    const l = limitOf(s);
    const runs = simulate(s.threads, WORK, l);
    for (const r of runs) assert.ok(Math.abs(r.reduce((a, x) => a + x.to - x.from, 0) - WORK) < 1e-6);
    if (!Number.isFinite(l.quota)) continue;
    for (let p = 0; p * l.period < finish(runs); p++) {
      const [a, b] = [p * l.period, (p + 1) * l.period];
      const used = runs.flat().reduce((t, x) => t + Math.max(0, Math.min(x.to, b) - Math.max(x.from, a)), 0);
      assert.ok(used <= l.quota + l.burst + 1e-6, `${keyOf(s)} period ${p}`);
    }
  }
});

test("the dots are the recorded bursts, and lie where the model says they can", () => {
  const rows = readFileSync(new URL("../../../../../../content/systems/kubernetes/resources-and-cgroups-experiments/cfs.jsonl", import.meta.url), "utf8").trim().split("\n").map((l) => JSON.parse(l));
  for (const s of settings) {
    const l = limitOf(s);
    const mine = rows.filter((r) => r.T === s.threads && r.period === l.period * 1000 && r.quota === (Number.isFinite(l.quota) ? l.quota * 1000 : -1) && r.burst === l.burst * 1000);
    const w = walls(s);
    assert.deepEqual(w, mine.flatMap((r) => r.walls_ms).map((x: number) => Math.round(x * 10) / 10).sort((a: number, b: number) => a - b), keyOf(s));
    assert.equal(w.length, 90);
    // As large a share of them is slower than t as in the model, give or take 8 ms and 15 in 100.
    const model = Array.from({ length: 200 }, (_, i) => finish(simulate(s.threads, WORK, l, (i * l.period) / 200)));
    const slower = (xs: number[], t: number): number => xs.filter((x) => x > t).length / xs.length;
    for (let t = 45; t < 220; t += 10) {
      const got = slower(w, t);
      assert.ok(got > slower(model, t + 8) - 0.15 && got < slower(model, t - 8) + 0.15, `${keyOf(s)}: ${got} over ${t} ms, ${slower(model, t)} in the model`);
    }
  }
});

test("what the text says", () => {
  const at = (key: string, q: number): number => Math.round(quantile(walls(settingOf(key)), q));
  assert.deepEqual([at("4/1", 0.5), at("4/1", 0.9), at("4/1/short", 0.5), at("4/none", 0.9), at("4/1/burst", 0.9)], [59, 102, 115, 34, 34]);
  const drawn = simulate(4, 30, limitOf(settingOf("4/1")));
  assert.deepEqual(drawn[0], [{ from: 0, to: 25 }, { from: 100, to: 105 }]);
  // A burst that starts less than 25 ms before a refill never waits; nor does one within the limit.
  for (let p = 0; p < 100; p++) assert.equal(finish(simulate(4, 30, limitOf(settingOf("4/1")), p)) < 30.001, p >= 75, `phase ${p}`);
  for (let p = 0; p < 100; p++) assert.ok(finish(simulate(4, 30, { quota: 120, period: 100, burst: 0 }, p)) < 30.001);
  for (let p = 0; p < 100; p++) assert.ok(finish(simulate(2, 30, limitOf(settingOf("2/1")), p)) < 30.001);
});

test("markup for every state", () => {
  for (const s of settings) {
    const all = plotHtml(s) + fileHtml(s) + wordsHtml(s);
    assert.doesNotMatch(all, /NaN|undefined|Infinity/, keyOf(s));
    assert.ok(Math.max(...walls(s), finish(simulate(s.threads, WORK, limitOf(s)))) < 220);
  }
});
