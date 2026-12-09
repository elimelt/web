// Checks the SSP timeline's simulator against sim_ref.py (a separate Python
// implementation that also reproduces the measured parameter-server runs),
// plus invariants of the stale synchronous parallel rule.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { load } from "./load.mjs";

const m = await load("components/ssp-timeline/model.ts");
const r = await load("components/ssp-timeline/render.ts");
const here = path.dirname(fileURLToPath(import.meta.url));
const cases = JSON.parse(readFileSync(path.join(here, "ssp-timeline.fixture.json"), "utf8"));

test("matches the Python reference on every recorded case", () => {
  assert.ok(cases.length >= 6);
  for (const c of cases) {
    const bound = c.bound === null ? Infinity : c.bound;
    const got = m.simulate(c.n, bound, c.aggregate, c.total, (w, k) => c.durations[w][k]);
    const tag = `n=${c.n} s=${c.bound} agg=${c.aggregate}`;
    assert.ok(Math.abs(got.wallMs - c.wall_ms) < 1e-6, `${tag}: wall ${got.wallMs} vs ${c.wall_ms}`);
    assert.deepEqual(got.perWorker, c.per_worker, `${tag}: per worker`);
    assert.deepEqual(got.delays, c.delays, `${tag}: delays`);
    got.idleMs.forEach((v, i) => assert.ok(Math.abs(v - c.idle_ms[i]) < 1e-6, `${tag}: idle ${i}`));
  }
});

// Clock bound: at every grant no worker is more than s + 1 clocks ahead of the slowest.
function maxDrift(res, n) {
  const events = [];
  for (const sp of res.spans) {
    events.push([sp.start, 1, sp.worker, sp.iter]);
    events.push([sp.end, 0, sp.worker, sp.iter]);
  }
  events.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const clocks = new Array(n).fill(0);
  let worst = 0;
  for (const [, kind, w, iter] of events) {
    if (kind === 0) clocks[w] = iter + 1;
    else worst = Math.max(worst, iter - Math.min(...clocks));
  }
  return worst;
}

test("respects the staleness bound and the delay cap", () => {
  for (const sc of m.SCENARIOS) {
    for (let seed = 1; seed <= 5; seed++) {
      const table = m.durations(sc, seed, 4, m.TOTAL + 8);
      for (const run of m.runAll(table)) {
        const s = run.bound;
        assert.equal(run.result.delays.length, m.TOTAL);
        assert.equal(run.result.perWorker.reduce((a, b) => a + b, 0), m.TOTAL);
        if (Number.isFinite(s)) {
          assert.ok(maxDrift(run.result, 4) <= s, `${sc} ${seed} s=${s}: drift`);
          if (s === 0) assert.equal(run.maxDelay, 0);
          else assert.ok(run.maxDelay <= m.delayCap(s, 4), `${sc} ${seed} s=${s}: delay ${run.maxDelay}`);
        }
      }
    }
  }
});

test("throughput never falls as the bound loosens, and BSP equals the sum of per-step maxima", () => {
  for (const sc of m.SCENARIOS) {
    for (let seed = 1; seed <= 5; seed++) {
      const table = m.durations(sc, seed, 4, m.TOTAL + 8);
      const runs = m.runAll(table);
      for (let i = 1; i < runs.length; i++) assert.ok(runs[i].pushesPerS >= runs[i - 1].pushesPerS - 1e-9, `${sc} ${seed}: bound ${i}`);
      let t = 0;
      for (let k = 0; k < m.TOTAL / 4; k++) t += Math.max(...[0, 1, 2, 3].map((w) => table.ms[w][k]));
      assert.ok(Math.abs(runs[0].result.wallMs - t) < 1e-6);
    }
  }
});

test("asynchronous throughput is the sum of the workers' own rates", () => {
  const table = m.durations("persistent", 3, 4, m.TOTAL + 8);
  const run = m.runAll(table)[3];
  assert.equal(run.idleFrac, 0);
  // Each worker's pushes are the iterations that fit in the wall time.
  for (let w = 0; w < 4; w++) {
    let t = 0;
    let k = 0;
    while (t + table.ms[w][k] <= run.result.wallMs + 1e-9) t += table.ms[w][k++];
    assert.equal(run.result.perWorker[w], k);
  }
});

test("device times follow the lognormal model", () => {
  const table = m.durations("jitter", 1, 4, 5000);
  const logs = table.ms.flat().map((v) => Math.log(v / m.BASE_MS));
  const mean = logs.reduce((a, b) => a + b, 0) / logs.length;
  const sd = Math.sqrt(logs.reduce((a, b) => a + (b - mean) ** 2, 0) / logs.length);
  assert.ok(Math.abs(mean) < 0.01, `mean ${mean}`);
  assert.ok(Math.abs(sd - m.SIGMA) < 0.01, `sd ${sd}`);
  const tr = m.durations("transient", 1, 4, 5000).slowed.flat();
  const frac = tr.filter(Boolean).length / tr.length;
  assert.ok(Math.abs(frac - m.P_TRANSIENT) < 0.01, `transient fraction ${frac}`);
});

test("renders every scenario and bound, at both widths, with the same structure", () => {
  for (const scenario of m.SCENARIOS) {
    for (const bound of ["0", "1", "3", "inf"]) {
      const html = r.render({ scenario, bound });
      assert.match(html, /<figure class="rzssp"/);
      assert.equal((html.match(/data-bound=/g) ?? []).length, 4);
      assert.equal((html.match(/data-scenario=/g) ?? []).length, 3);
      assert.equal((html.match(/aria-pressed="true"/g) ?? []).length, 2);
      assert.ok(html.includes(`data-scenario="${scenario}" aria-pressed="true"`));
      const s = r.initialState({ scenario, bound });
      const c = r.compute(s);
      for (const w of [r.W, r.W_NARROW]) {
        const svg = r.chart(s, c, w);
        assert.equal((svg.match(/class="rzssp-wlabel/g) ?? []).length, 4);
        // seven tick labels and the axis title; the unit lives in the title, so
        // the last tick is a bare number that cannot run into the one before it
        assert.equal((svg.match(/class="rzssp-ticklabel/g) ?? []).length, 8);
        const ticks = [...svg.matchAll(/class="rzssp-ticklabel" x="([\d.]+)" y="[\d.]+" text-anchor="(\w+)">(\d+)</g)];
        assert.equal(ticks.length, 7);
        assert.equal(ticks[6][3], "600");
        // 12px digits are at most 7px wide; the last label ends at its x
        const right = (t) => Number(t[1]) + (t[2] === "end" ? 0 : t[2] === "middle" ? 1 : 2) * t[3].length * 3.5;
        const left = (t) => Number(t[1]) - (t[2] === "end" ? 2 : t[2] === "middle" ? 1 : 0) * t[3].length * 3.5;
        for (let i = 1; i < 7; i++) assert.ok(left(ticks[i]) - right(ticks[i - 1]) >= 6, `ticks ${i - 1} and ${i} at width ${w}`);
        assert.match(svg, />time since the start \(ms\)</);
        for (const v of svg.matchAll(/x="([-\d.]+)"/g)) assert.ok(Number(v[1]) >= 0 && Number(v[1]) <= w, `x ${v[1]} at width ${w}`);
      }
      assert.equal((r.stats(s, c).match(/rzssp-k/g) ?? []).length, 3);
      if (bound === "0") assert.match(r.stats(s, c), /0 \/ 0 <span class="rzssp-vs">\(averaged per step\)/);
      const lg = r.legend(s);
      assert.equal((lg.match(/<span/g) ?? []).length, 3);
      assert.equal(/<span hidden><i class="rzssp-sw rzssp-sw-slowed"/.test(lg), scenario === "jitter");
      assert.equal(/<span hidden><i class="rzssp-sw rzssp-sw-wait"/.test(lg), bound === "inf");
    }
  }
  assert.equal(r.initialState({ bound: "async" }).bound, 3);
  assert.equal(r.initialState({ bound: 7 }).bound, 0);
});
