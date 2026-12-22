// Checks the clock synchronization figure against an independent reference:
// reference.py in the note's experiments directory draws random schedules with
// Python's own generator, runs rules IR1' and IR2' with the same receipt update
// as the harness that ran as real processes (sync_run.py), and records every
// receipt, the clocks at the end of the run and the largest spread after
// startup (clock-sync.fixture.json). Random runs of the model then check the
// paper's bound, the rules themselves and the numbers each panel prints.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { load } from "./load.mjs";

const m = await load("components/clock-sync/model.ts");
const r = await load("components/clock-sync/render.ts");
const cases = JSON.parse(readFileSync(new URL("./clock-sync.fixture.json", import.meta.url)));
const close = (a, b, what) => assert.ok(Math.abs(a - b) <= 1e-12 + 1e-12 * Math.abs(b), `${what}: ${a} vs ${b}`);

test("receipts, final clocks and spreads match the Python reference", () => {
  assert.ok(cases.length >= 20);
  for (const [k, c] of cases.entries()) {
    const res = m.simulate(c.schedule);
    assert.equal(res.receipts.length, c.receipts, `case ${k} receipts`);
    if (c.trace) {
      c.trace.forEach(([p, from, t, tm, before, after], i) => {
        const x = res.receipts[i];
        assert.equal(x.p, p);
        assert.equal(x.from, from);
        close(x.t, t, `case ${k} receipt ${i} time`);
        close(x.tm, tm, `case ${k} receipt ${i} T_m`);
        close(x.before, before, `case ${k} receipt ${i} before`);
        close(x.after, after, `case ${k} receipt ${i} after`);
      });
    }
    c.final.forEach((v, i) => close(m.clockAt(res, i, c.schedule.horizon), v, `case ${k} final clock ${i}`));
    assert.equal(m.diameter(m.neighbours(c.topology)), c.d);
    close(m.maxSpread(res, c.tau * c.d, c.schedule.horizon), c.spread, `case ${k} spread`);
  }
});

test("rules IR1' and IR2': clocks only move forward, and at least to T_m + mu", () => {
  for (let seed = 1; seed <= 60; seed++) {
    const p = { topology: m.TOPOLOGIES[seed % 3], tau: m.TAU_STEPS[seed % 5], xi: m.XI_STEPS_US[seed % 6] * 1e-6, seed };
    const run = m.run(p);
    for (const x of run.result.receipts) {
      assert.ok(x.after >= x.before);
      assert.ok(x.after >= x.tm + m.MU - 1e-15);
    }
    const rates = run.sched.rho.map((v) => Math.abs(v));
    assert.ok(Math.max(...rates) < m.KAPPA);
  }
});

test("the spread after startup d (tau + mu + xi) stays within the appendix's exact bound and near d(2 kappa tau + xi)", () => {
  // Every setting the figure offers, 40 seeds each, plus the chain of seeds its reseed button walks.
  let worst = 0;
  const seeds = [...Array(40).keys()].map((k) => k + 1);
  for (let k = 0, x = 3; k < 20; k++) seeds.push((x = (x * 1103515245 + 12345) >>> 0));
  for (const seed of seeds)
    for (const topology of m.TOPOLOGIES)
      for (const tau of m.TAU_STEPS)
        for (const xiUs of m.XI_STEPS_US) {
          const p = { topology, tau, xi: xiUs * 1e-6, seed };
          const run = m.run(p);
          const exact = m.boundExact(run.d, p.tau, p.xi);
          assert.ok(run.spread <= exact, `${topology} tau ${tau} xi ${xiUs} seed ${seed}: spread ${run.spread} exceeds ${exact}`);
          worst = Math.max(worst, run.spread / run.bound);
        }
  // The approximate bound differs from the exact one only by terms in kappa (mu + xi).
  assert.ok(worst < 1.01, `largest spread / d(2 kappa tau + xi) = ${worst}`);
});

test("an external delay above spread / (1 - kappa) never yields an anomalous ordering", () => {
  for (let seed = 1; seed <= 40; seed++) {
    const p = { topology: m.TOPOLOGIES[seed % 3], tau: m.TAU_STEPS[seed % 5], xi: m.XI_STEPS_US[seed % 6] * 1e-6, seed };
    const run = m.run(p);
    const mu = (run.spread / (1 - m.KAPPA)) * (1 + 1e-9);
    const H = run.sched.horizon;
    for (let k = 0; k <= 400; k++) {
      const t = run.start + ((H - mu - run.start) * k) / 400;
      for (let i = 0; i < m.N; i++)
        for (let j = 0; j < m.N; j++) {
          if (i !== j) assert.ok(m.clockAt(run.result, i, t + mu) > m.clockAt(run.result, j, t));
        }
    }
  }
});

test("maxSpread agrees with a dense scan", () => {
  for (let seed = 1; seed <= 10; seed++) {
    const run = m.run({ topology: "line", tau: 0.5, xi: 100e-6, seed });
    let scan = 0;
    const H = run.sched.horizon;
    for (let k = 0; k <= 20000; k++) scan = Math.max(scan, m.spreadAt(run.result, run.start + ((H - run.start) * k) / 20000));
    assert.ok(scan <= run.spread + 1e-15);
    assert.ok(scan >= run.spread * 0.97);
  }
});

test("render draws one panel per topology and period, each with its own run's numbers, on shared scales", () => {
  const html = r.render({});
  assert.match(html, /<figure class="csync"/);
  assert.doesNotMatch(html, /<(button|input|select|form)\b/, "a static figure has no controls");
  const panels = html.match(/<div class="csync-panel".*?<\/div>/g);
  assert.equal(panels.length, r.TOPOS.length * r.TAUS.length);
  const runs = r.runs();
  runs.forEach((run, i) => {
    assert.match(panels[i], new RegExp(`data-topology="${run.params.topology}" data-tau="${run.params.tau}"`));
    assert.ok(panels[i].includes(`<b>${r.us(run.spread)}</b>`) && panels[i].includes(`= ${r.us(run.bound)}`));
    assert.equal((panels[i].match(/class="csync-clock /g) ?? []).length, m.N);
    assert.ok(!/NaN|undefined/.test(panels[i]));
    assert.ok(run.spread < run.bound, `${run.params.topology} tau ${run.params.tau}`);
  });
  // the line's spread exceeds the complete graph's at each period, as the text says
  for (let j = 0; j < r.TAUS.length; j++) assert.ok(runs[r.TAUS.length + j].spread > runs[j].spread);
  // shared scales: the same tick labels in every panel, and the spread scale holds every bound
  const ticks = (p) => [...p.matchAll(/text-anchor="end">([^<]+)</g)].map((x) => x[1]).filter((t) => !/ s$/.test(t)).join("|");
  for (const p of panels) assert.equal(ticks(p), ticks(panels[0]));
  const sc = r.scales(runs);
  for (const run of runs) assert.ok(sc.spread >= run.bound);
  // other jitter values and seeds render
  for (const xi of m.XI_STEPS_US) assert.ok(!/NaN/.test(r.render({ xi, seed: 11 })));
});

import { overflow, overlaps, texts, viewBox } from "./svg-text.mjs";

test("tick labels fit inside each panel and do not collide", () => {
  const runs = r.runs();
  const sc = r.scales(runs);
  for (const run of runs) {
    const svg = r.chart(run, sc);
    const boxes = texts(svg, { "csync-tick": 11.5 });
    assert.deepEqual(overflow(boxes, viewBox(svg)), []);
    assert.deepEqual(overlaps(boxes, 2), []);
  }
});
