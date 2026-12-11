// Checks the EEVDF figure's model against eevdf_sim.py, a separate Python
// simulator beside the note (fixtures written by
// content/systems/operating-systems/kernels-and-processes/linux-scheduler-internals-experiments/gen_fixtures.py),
// against properties that hold for any fair scheduler of this kind, against
// the kernel measurements, and checks the measured data against the summary
// it was generated from.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { load } from "./load.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const fixtures = JSON.parse(readFileSync(path.join(here, "eevdf-queue.fixture.json"), "utf8"));
const summary = JSON.parse(readFileSync(path.join(here, "../../../../content/systems/operating-systems/kernels-and-processes/linux-scheduler-internals-experiments/summary.json"), "utf8"));
const model = await load("components/eevdf-queue/model.ts");
const view = await load("components/eevdf-queue/render.ts");
const data = await load("components/eevdf-queue/data.ts");

const close = (a, b, msg) => assert.ok(Math.abs(a - b) < 1e-3, `${msg}: ${a} vs ${b}`);

test("schedules and latencies match eevdf_sim.py on random scenarios", () => {
  assert.ok(fixtures.length >= 50);
  for (const [k, f] of fixtures.entries()) {
    const r = model.simulate(f.tasks, f.horizon, f.tick0, false);
    assert.equal(r.runs.length, f.runs.length, `scenario ${k}: number of runs`);
    r.runs.forEach((run, i) => {
      assert.equal(run[0], f.runs[i][0], `scenario ${k} run ${i}: task`);
      close(run[1], f.runs[i][1], `scenario ${k} run ${i}: start`);
      close(run[2], f.runs[i][2], `scenario ${k} run ${i}: end`);
    });
    r.lat.forEach((l, i) => {
      assert.equal(l.length, f.lat[i].length, `scenario ${k} task ${i}: activations`);
      l.forEach((v, j) => close(v, f.lat[i][j], `scenario ${k} task ${i} latency ${j}`));
    });
  }
});

test("CPU-bound tasks share the CPU in proportion to their weights", () => {
  for (const nices of [[0, 0, 0], [0, 0, 5], [-5, 0, 10], [0, 3]]) {
    const specs = nices.map((nice, i) => ({ name: `t${i}`, nice, slice: 0, kind: "hog" }));
    const r = model.simulate(specs, 4e6, 1234, false);
    const w = nices.map((n) => model.WEIGHTS[n + 20]);
    const W = w.reduce((a, b) => a + b, 0);
    r.cpu.forEach((c, i) => assert.ok(Math.abs(c / 4e6 - w[i] / W) < 0.01, `nices ${nices}: task ${i} got ${c / 4e6}, weight share ${w[i] / W}`));
  }
});

test("a shorter requested slice changes latency, not the CPU share", () => {
  const specs = [
    { name: "a", nice: 0, slice: 100, kind: "hog" },
    { name: "b", nice: 0, slice: 0, kind: "hog" },
  ];
  const r = model.simulate(specs, 2e6, 1000, false);
  assert.ok(Math.abs(r.cpu[0] / 2e6 - 0.5) < 0.005);
});

test("V is the weighted average of the queued virtual runtimes, and eligibility is v <= V", () => {
  const p = model.probeSpecs(500, 500, 2, 7);
  const r = model.simulate(p.specs, 2e6, p.tick0, true);
  assert.ok(r.wakes.length > 100);
  for (const w of r.wakes) {
    let a = 0, l = 0;
    w.e.forEach((e, i) => { if (e.onRq) { a += e.v * model.WEIGHTS[p.specs[i].nice + 20]; l += model.WEIGHTS[p.specs[i].nice + 20]; } });
    assert.ok(Math.abs(a / l - w.V) < 1e-6 * Math.max(1, Math.abs(w.V)));
    w.e.forEach((e) => { if (e.onRq) assert.equal(e.eligible, e.v <= w.V + 1e-6); });
  }
});

test("the measured data matches summary.json", () => {
  for (const v of Object.values(summary.slicelat)) {
    if (v.slice === null || v.slice === 2100) continue;
    const m = data.MEASURED[`${v.slice}-${v.work}`];
    assert.ok(m, `${v.slice}-${v.work}`);
    assert.equal(m.n, v.n);
    assert.equal(m.p99, v.p99);
    assert.deepEqual(m.ccdf, v.ccdf);
  }
});

test("the model reproduces the kernel where the note says it does", () => {
  // default slice with 0.05 and 0.5 ms of work, and 1 ms and 8 ms slices: within
  // 3 points on the fraction served at once and 10% on the 99th percentile;
  // with 2 ms of work, within 7 points and 10%.
  for (const [slice, work, tol] of [[0, 500, 0.03], [0, 50, 0.03], [1000, 500, 0.03], [8000, 500, 0.03], [0, 2000, 0.07]]) {
    const lat = view.runFor(slice, work).lat;
    const m = data.MEASURED[`${slice}-${work}`];
    assert.ok(Math.abs(view.fast(lat) - m.fast) < tol, `${slice}-${work}: fast ${view.fast(lat)} vs ${m.fast}`);
    const p99 = model.quantile(lat, 0.99);
    assert.ok(Math.abs(p99 - m.p99) / m.p99 < 0.1, `${slice}-${work}: p99 ${p99} vs ${m.p99}`);
  }
  // a 0.1 ms slice: the model serves fewer wakeups at once than the kernel did,
  // the gap the note describes; both are far above the default slice's.
  const short = view.fast(view.runFor(100, 500).lat), dflt = view.fast(view.runFor(0, 500).lat);
  assert.ok(short > dflt + 0.15 && short < data.MEASURED["100-500"].fast);
});

test("the markup renders every preset with its controls disabled and no ids", () => {
  for (const props of [{}, { slice: "100", work: "2000" }, { slice: 8000 }]) {
    const html = view.render(props);
    assert.match(html, /<figure class="eq"/);
    assert.ok(!/\sid="/.test(html));
    const controls = html.match(/<(button|input)\b[^>]*>/g);
    assert.ok(controls.length >= 10);
    for (const c of controls) assert.match(c, /disabled/);
  }
});
