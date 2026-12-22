// Checks the CFS bandwidth figure's simulation against sim.py, a separate
// time-stepped simulator beside the note (fixture written by
// content/systems/kubernetes/resources-and-cgroups-experiments/sim.py --fixture),
// against closed forms on simple cases, and against the requests measured on
// Linux 6.18 that the figure plots next to it.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { load } from "./load.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const fixtures = JSON.parse(readFileSync(path.join(here, "cfs-throttle.fixture.json"), "utf8"));
const model = await load("components/cfs-throttle/model.ts");
const view = await load("components/cfs-throttle/render.ts");
const { MEASURED } = await load("components/cfs-throttle/data.ts");

test("wall times match sim.py on random configurations", () => {
  assert.ok(fixtures.length >= 100);
  for (const f of fixtures) {
    const w = model.simulate(f.config, f.phase, 0.02).wall;
    assert.ok(Math.abs(w - f.wall) <= 0.05, `${JSON.stringify(f)} got ${w}`);
  }
});

const cfg = (o) => ({ threads: 4, work: 30, quota: 100, period: 100, burst: 0, slice: 5, ...o });

test("a burst that fits in the quota is never throttled", () => {
  for (const phase of [0.5, 37, 99]) {
    assert.ok(Math.abs(model.simulate(cfg({ quota: 200 }), phase).wall - 30) < 0.05);
    assert.ok(Math.abs(model.simulate(cfg({ burst: 100 }), phase).wall - 30) < 0.05);
    assert.equal(model.simulate(cfg({ quota: 200 }), phase).throttledPeriods, 0);
  }
});

test("a burst that starts just after a refill stalls until the next one", () => {
  // 4 threads use the 100 ms quota in 25 ms, wait for the refill at 100 ms,
  // then need 20 ms of CPU, 5 ms of wall time on 4 CPUs.
  const t = model.simulate(cfg({}), 0.01);
  assert.ok(Math.abs(t.wall - 104.99) < 0.1, String(t.wall));
  assert.equal(t.throttledPeriods, 1);
  const thr = t.segments.filter((g) => g.state === "throttled");
  assert.equal(thr.length, 4);
  for (const g of thr) assert.ok(Math.abs(g.start - 25) < 0.1 && Math.abs(g.end - 99.99) < 0.1, JSON.stringify(g));
});

test("with a short period the burst runs at the quota rate", () => {
  // 120 ms of CPU at 10 ms per 10 ms period takes about 12 periods.
  const walls = model.wallsOverPhase(cfg({ quota: 10, period: 10 }), 50);
  for (const w of walls) assert.ok(w > 105 && w < 116, String(w));
});

test("CPU time is conserved: running time per thread equals the work", () => {
  for (const f of fixtures.slice(0, 40)) {
    const t = model.simulate(f.config, f.phase);
    for (let i = 0; i < f.config.threads; i++) {
      const run = t.segments.filter((g) => g.thread === i && g.state === "run").reduce((a, g) => a + g.end - g.start, 0);
      assert.ok(Math.abs(run - f.config.work) < 0.05, `${i} ${run}`);
    }
  }
});

// The simulation has no thread start-up cost; unlimited bursts measured 30 to 38.6 ms for 30 ms of
// work, so the tolerance is 15% or 6 ms, whichever is larger.
test("simulated quantiles over phase are within 15% (or 6 ms) of the measured requests", () => {
  for (const [name, p] of Object.entries(model.PRESETS)) {
    const sim = model.wallsOverPhase(p.config, 100).sort((a, b) => a - b);
    const meas = MEASURED[p.measured].walls;
    assert.equal(meas.length, 90, name);
    for (const q of [0.5, 0.9]) {
      const a = model.quantile(sim, q), b = model.quantile(meas, q);
      assert.ok(Math.abs(a - b) <= Math.max(0.15 * b, 6), `${name} q${q}: sim ${a} measured ${b}`);
    }
  }
});

test("simulated throttled periods per request match cpu.stat within 0.15 or 10%", () => {
  for (const [name, p] of Object.entries(model.PRESETS)) {
    const n = 100;
    let sum = 0;
    for (let k = 0; k < n; k++) sum += model.simulate(p.config, ((k + 0.5) * p.config.period) / n, 0.05).throttledPeriods;
    const a = sum / n, b = MEASURED[p.measured].throttledPerRequest;
    assert.ok(Math.abs(a - b) <= Math.max(0.15, 0.1 * b), `${name}: sim ${a} measured ${b}`);
  }
});

test("render produces a complete, disabled figure for every preset", () => {
  for (const preset of Object.keys(model.PRESETS)) {
    const html = view.render({ preset });
    assert.match(html, /<figure class="cft"/);
    assert.match(html, /disabled/);
    assert.equal((html.match(/thread \d<\/text>/g) || []).length, 4);
    assert.ok(!/NaN|undefined/.test(html), preset);
  }
});
