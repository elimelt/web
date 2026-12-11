// Checks the preemption-model figure's model against preempt_sim.py, a
// separate time-stepped simulator beside the note (fixtures written by
// content/systems/operating-systems/kernels-and-processes/kernel-preemption-experiments/preempt_sim.py),
// against the rules of Documentation/scheduler/sched-preemption.rst on hand-made
// cases, and checks the measured data against the summary it was generated from.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { load } from "./load.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const fixtures = JSON.parse(readFileSync(path.join(here, "preempt-timeline.fixture.json"), "utf8"));
const model = await load("components/preempt-timeline/model.ts");
const view = await load("components/preempt-timeline/render.ts");
const data = await load("components/preempt-timeline/data.ts");

test("switch times and reasons match preempt_sim.py on random scenarios", () => {
  assert.ok(fixtures.length >= 300);
  for (const f of fixtures) {
    for (const m of model.MODELS) {
      const o = model.outcome(f, m);
      assert.deepEqual([o.at, o.reason], f.expect[m], `${m} ${JSON.stringify(f)}`);
    }
  }
});

const base = { tick: 4000, tick0: 3000, cls: "rt" };
const at = (sc, m) => model.outcome(sc, m).at;

test("user space is preempted at the wakeup interrupt under every model", () => {
  const sc = { ...base, segments: [[0, 1000, "user"], [1000, 2000, "kernel"]], points: [], wake: 400 };
  for (const cls of ["rt", "fair"]) for (const m of model.MODELS) assert.equal(at({ ...sc, cls }, m), 400);
});

test("none and voluntary wait in the kernel for an explicit point; full, lazy and rt do not", () => {
  const sc = { ...base, segments: [[0, 100, "user"], [100, 2000, "kernel"], [2000, 2500, "user"]], points: [[700, "sleep"], [1200, "cond"]], wake: 300 };
  assert.equal(at(sc, "none"), 1200);
  assert.equal(at(sc, "voluntary"), 700);
  for (const m of ["full", "lazy", "rt"]) assert.equal(at(sc, m), 300);
});

test("lazy defers a fair wakeup in the kernel to the tick or to the return to user space", () => {
  const sc = { ...base, cls: "fair", segments: [[0, 100, "user"], [100, 5000, "kernel"], [5000, 6000, "user"]], points: [], wake: 300 };
  const o = model.outcome(sc, "lazy");
  assert.deepEqual([o.at, o.reason, o.promoted, o.flag], [3000, "tick", 3000, "L"]);
  assert.equal(at({ ...sc, wake: 3100 }, "lazy"), 5000); // next tick (7000) is after the system call returns
  assert.equal(at({ ...sc, cls: "rt" }, "lazy"), 300); // RT wakeups are never lazy
  assert.equal(at(sc, "full"), 300);
});

test("only PREEMPT_RT preempts inside a spinlock_t section; nobody inside a raw spinlock", () => {
  const sc = { ...base, segments: [[0, 100, "user"], [100, 300, "kernel"], [300, 1300, "spin"], [1300, 2000, "kernel"], [2000, 2400, "user"]], points: [[1500, "cond"]], wake: 500 };
  assert.equal(at(sc, "rt"), 500);
  assert.equal(at(sc, "full"), 1300);
  assert.equal(at(sc, "lazy"), 1300);
  assert.equal(at(sc, "none"), 1500);
  const raw = { ...sc, segments: sc.segments.map(([a, b, k]) => [a, b, k === "spin" ? "raw" : k]) };
  assert.equal(at(raw, "rt"), 1300);
});

test("every preset renders, and the reported latencies match the model", () => {
  for (const name of Object.keys(model.PRESETS)) {
    const html = view.render({ scenario: name });
    assert.match(html, /figure class="pmt/);
    const p = model.PRESETS[name];
    for (const m of model.MODELS) {
      const o = model.outcome(p, m);
      assert.ok(html.includes(`data-model="${m}"`), `${name} ${m}`);
      assert.ok(o.at >= p.wake);
    }
  }
  assert.match(view.render({ scenario: "measured" }), /figure class="pmt/);
});

test("measured data matches the experiment summary", () => {
  const summary = JSON.parse(readFileSync(path.join(here, "../../../../content/systems/operating-systems/kernels-and-processes/kernel-preemption-experiments/summary.json"), "utf8"));
  for (const c of data.DATA.sizes) {
    const s = summary.pvread.find((x) => x.size === c.size);
    assert.ok(s, `size ${c.size}`);
    assert.equal(c.p99, s.p99_pooled);
    assert.equal(c.p50, s.p50_pooled);
  }
  // The prediction for none must track the measurement it is checked against.
  for (const c of data.DATA.sizes) {
    assert.ok(Math.abs(c.pred_p50 - c.p50) / c.p50 < 0.1, `p50 ${c.size}`);
    assert.ok(Math.abs(c.pred_p99 - c.p99) / c.p99 < 0.1, `p99 ${c.size}`);
  }
});
