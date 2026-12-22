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

const TOTAL = 600;
const runAll = (table) =>
  m.BOUNDS.map((bound) => {
    const result = m.simulate(4, bound, bound === 0, TOTAL, (w, k) => table.ms[w][k]);
    return { bound, result, maxDelay: Math.max(...result.delays), pushesPerS: (TOTAL / result.wallMs) * 1000 };
  });

test("respects the staleness bound and the delay cap", () => {
  for (const sc of m.SCENARIOS) {
    for (let seed = 1; seed <= 5; seed++) {
      const table = m.durations(sc, seed, 4, TOTAL + 8);
      for (const run of runAll(table)) {
        const s = run.bound;
        assert.equal(run.result.delays.length, TOTAL);
        assert.equal(run.result.perWorker.reduce((a, b) => a + b, 0), TOTAL);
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
      const table = m.durations(sc, seed, 4, TOTAL + 8);
      const runs = runAll(table);
      for (let i = 1; i < runs.length; i++) assert.ok(runs[i].pushesPerS >= runs[i - 1].pushesPerS - 1e-9, `${sc} ${seed}: bound ${i}`);
      let t = 0;
      for (let k = 0; k < TOTAL / 4; k++) t += Math.max(...[0, 1, 2, 3].map((w) => table.ms[w][k]));
      assert.ok(Math.abs(runs[0].result.wallMs - t) < 1e-6);
    }
  }
});

test("asynchronous throughput is the sum of the workers' own rates", () => {
  const table = m.durations("persistent", 3, 4, TOTAL + 8);
  const run = runAll(table).at(-1);
  assert.equal(run.result.idleMs.reduce((a, b) => a + b, 0), 0);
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
  // The scenarios only multiply the jitter draw, which the figure's edits rely on.
  const jit = m.durations("jitter", 4, 4, 60).ms;
  const tra = m.durations("transient", 4, 4, 60);
  tra.ms.forEach((row, w) => row.forEach((v, c) => assert.ok(Math.abs(v - jit[w][c] * (tra.slowed[w][c] ? m.TRANSIENT_X : 1)) < 1e-9)));
});

// Random edits like the reader's: some iterations slowed, sometimes a slow worker.
function edited(seed) {
  let x = seed * 2654435761;
  const rand = () => ((x = (x * 1103515245 + 12345) % 2147483648) / 2147483648);
  const base = m.durations("jitter", seed, 4, m.ITERS).ms;
  const slow = new Set();
  for (let w = 0; w < 4; w++) for (let c = 0; c < 30; c++) if (rand() < 0.1) slow.add(`${w}:${c}`);
  const straggler = [0, 1, 2, 3].map(() => rand() < 0.2);
  return m.applySlowdowns(base, slow, straggler);
}

// Times at which anything changes, and the midpoints between them.
function samples(run) {
  const ts = new Set([0, m.WINDOW_MS]);
  for (const sp of run.spans) for (const t of [sp.start, sp.end]) if (t < m.WINDOW_MS) ts.add(t);
  const sorted = [...ts].sort((a, b) => a - b);
  return sorted.slice(1).map((t, i) => (t + sorted[i]) / 2);
}

test("in the window, a worker waits exactly when it is more than s clocks ahead of the slowest", () => {
  let checked = 0;
  for (let seed = 1; seed <= 40; seed++) {
    const ms = edited(seed);
    for (const bound of m.BOUNDS) {
      const run = m.windowRun(ms, bound);
      for (const t of samples(run)) {
        const clock = [0, 1, 2, 3].map((w) => run.spans.filter((sp) => sp.worker === w && sp.end <= t).length);
        const lo = Math.min(...clock);
        const gap = Math.max(...clock) - lo;
        const at = run.gap.filter(([u]) => u <= t).at(-1)[1];
        assert.equal(at, gap, `seed ${seed} s=${bound} t=${t}: gap`);
        if (Number.isFinite(bound)) assert.ok(gap <= bound + 1, `seed ${seed} s=${bound}: gap ${gap}`);
        for (let w = 0; w < 4; w++) {
          const busy = run.spans.some((sp) => sp.worker === w && sp.start <= t && t < sp.end);
          const waiting = run.waits.some((x) => x.worker === w && x.from <= t && t < x.to);
          assert.notEqual(busy, waiting, `seed ${seed} s=${bound} t=${t} worker ${w}`);
          if (!Number.isFinite(bound)) assert.ok(!waiting);
          else assert.equal(waiting, clock[w] - lo > bound, `seed ${seed} s=${bound} t=${t} worker ${w}`);
          checked++;
        }
      }
      assert.ok(run.spans.every((sp) => sp.iter < m.ITERS), "an iteration in the window has no drawn time");
    }
  }
  assert.ok(checked > 40000, `${checked} checks`);
});

test("the window's counts agree with a run to completion", () => {
  for (let seed = 1; seed <= 20; seed++) {
    const ms = edited(seed);
    for (const bound of m.BOUNDS) {
      const run = m.windowRun(ms, bound);
      const full = m.simulate(4, bound, bound === 0, 4000, (w, c) => ms[w][c] ?? m.BASE_MS);
      const inWindow = full.spans.filter((sp) => sp.end <= m.WINDOW_MS);
      assert.equal(run.applied, inWindow.length);
      assert.equal(run.maxDelay, inWindow.length ? Math.max(...inWindow.map((sp) => sp.delay)) : 0);
      const waited = run.waits.reduce((a, x) => a + x.to - x.from, 0);
      const busy = run.spans.reduce((a, sp) => a + Math.min(sp.end, m.WINDOW_MS) - sp.start, 0);
      assert.ok(Math.abs(waited + busy - 4 * m.WINDOW_MS) < 1e-6, `seed ${seed} s=${bound}: busy plus waiting covers the window`);
      if (Number.isFinite(bound) && bound > 0) assert.ok(run.maxDelay <= m.delayCap(bound, 4));
    }
  }
});

test("slowdowns multiply the device times", () => {
  const base = [
    [10, 20],
    [30, 40],
  ];
  assert.deepEqual(m.applySlowdowns(base, new Set(["0:1"]), [false, true]), [
    [10, 20 * m.TRANSIENT_X],
    [30 * m.PERSISTENT_X, 40 * m.PERSISTENT_X],
  ]);
});

test("renders a bar per iteration, four worker buttons and one bound knob, with nothing focusable at build time", () => {
  for (const scenario of m.SCENARIOS) {
    for (const bound of ["0", "1", "3", "inf"]) {
      const s = r.initialState({ scenario, bound });
      const c = r.compute(s);
      const html = r.render({ scenario, bound });
      assert.match(html, /<figure class="rzssp"/);
      assert.ok(!/tabindex=/.test(html), "build markup has a tab stop");
      assert.match(html, /<button type="button" name="clear" disabled>/);
      for (const [w, interactive] of [
        [r.W, false],
        [r.W_NARROW, true],
      ]) {
        const svg = r.chart(s, c, w, interactive);
        assert.equal((svg.match(/class="rzssp-bar/g) ?? []).length, c.run.spans.length);
        assert.equal((svg.match(/class="rzssp-wbtn"/g) ?? []).length, 4);
        assert.equal((svg.match(/role="slider"/g) ?? []).length, 1);
        assert.equal((svg.match(/class="rzssp-wait"/g) ?? []).length, c.run.waits.length);
        if (interactive) assert.equal((svg.match(/tabindex="0"/g) ?? []).length, 1 + 4 + 1, "one tab stop for the bars, four labels, the knob");
        assert.equal((svg.match(/aria-pressed="true"/g) ?? []).length, s.straggler.filter(Boolean).length + c.run.spans.filter((sp) => s.slow.includes(`${sp.worker}:${sp.iter}`)).length);
        for (const v of svg.matchAll(/ x="([-\d.]+)"/g)) assert.ok(Number(v[1]) >= 0 && Number(v[1]) <= w, `x ${v[1]} at width ${w}`);
        const ticks = [...svg.matchAll(/class="rzssp-ticklabel" x="[\d.]+" y="[\d.]+" text-anchor="(?:start|middle|end)">(\d+)</g)].map((t) => t[1]);
        assert.deepEqual(ticks.slice(-6), ["0", "100", "200", "300", "400", "500"]);
      }
      assert.equal((r.stats(s, c).match(/rzssp-k/g) ?? []).length, 3);
      if (bound === "0") assert.match(r.stats(s, c), /0 \/ 0 <span class="rzssp-vs">\(averaged per step\)/);
    }
  }
  assert.equal(r.initialState({ scenario: "persistent" }).straggler.join(), "false,false,false,true");
  assert.equal(r.initialState({ scenario: "jitter" }).slow.length, 0);
  assert.ok(r.initialState({ scenario: "transient" }).slow.length > 0);
  assert.equal(r.initialState({ bound: "async" }).bound, m.BOUNDS.length - 1);
  assert.equal(r.initialState({ bound: 7 }).bound, 0);
});

test("dragging to a bound's line selects that bound", () => {
  const g = r.geometry(r.W);
  m.BOUNDS.forEach((b, i) => {
    const y = g.y(r.boundLevel(b));
    assert.equal(r.boundAt(g.level(y)), i);
    assert.equal(r.boundAt(g.level(y + 3)), i);
  });
  assert.equal(r.boundAt(-5), 0);
  assert.equal(r.boundAt(99), m.BOUNDS.length - 1);
});
