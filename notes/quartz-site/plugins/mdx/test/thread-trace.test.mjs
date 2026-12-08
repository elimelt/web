// Checks the scheduler trace replay against the independent Python reference
// (content/.../4-concurrency-and-threads-experiments/parse_trace.py, which
// writes figure_fixtures.json from the same recorded traces), plus invariants
// any trace must satisfy, what the note says about the recordings, and the markup.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { load } from "./load.mjs";

const m = await load("components/thread-trace/model.ts");
const r = await load("components/thread-trace/render.ts");
const dir = new URL("../../../../content/systems/operating-systems/concurrency/4-concurrency-and-threads-experiments/", import.meta.url);
const fixtures = JSON.parse(readFileSync(new URL("figure_fixtures.json", dir), "utf8"));
const SCEN = ["lifecycle", "pingpong1cpu", "pingpong2cpu"];

test("state intervals match the Python reference", () => {
  for (const k of SCEN) {
    assert.deepEqual(m.intervals(m.RUNS[k]), fixtures[k].intervals, k);
  }
});

test("intervals tile each thread's life without gaps", () => {
  for (const k of SCEN) {
    const run = m.RUNS[k];
    for (const th of run.threads) {
      const iv = m.intervals(run).filter((x) => x.th === th);
      for (let i = 1; i < iv.length; i++) assert.equal(iv[i].from, iv[i - 1].to, `${k} ${th} ${i}`);
      assert.equal(iv.at(-1).to, Math.max(run.end, iv.at(-1).from));
      for (const x of iv) assert.equal(x.state === "RUNNING", x.cpu !== null);
    }
  }
});

test("every snapshot is consistent", () => {
  for (const k of SCEN) {
    const run = m.RUNS[k];
    for (let i = -1; i < run.events.length; i++) {
      const s = m.snapshot(run, i);
      for (const th of run.threads) {
        if (s.state[th] === "RUNNING") {
          assert.equal(m.CPUS.filter((c) => s.cpu[c] === th).length, 1, `${k} ${i} ${th} runs on one CPU`);
        }
        if (s.state[th] === "READY") assert.ok(m.CPUS.includes(s.queue[th]), `${k} ${i} ${th} queued`);
      }
      for (const c of m.CPUS) {
        const who = s.cpu[c];
        if (run.threads.includes(who)) assert.equal(s.state[who], "RUNNING", `${k} ${i} CPU ${c}`);
      }
    }
    const last = m.snapshot(run, run.events.length - 1);
    for (const th of run.threads) {
      const x = m.intervals(run).filter((y) => y.th === th).at(-1);
      assert.equal(last.state[th], x.state, `${k} final ${th}`);
    }
  }
});

test("ready times in the text agree with the reference's wakeup latencies", () => {
  const scale = { lifecycle: "ms", pingpong1cpu: "us", pingpong2cpu: "us" };
  for (const k of SCEN) {
    const run = m.RUNS[k];
    const lat = fixtures[k].runs[fixtures[k].kept_run].wake;
    assert.ok(lat.length > 0);
    for (const w of lat) {
      const i = run.events.findIndex((e) => e.k === "switch" && e.next === w.th && e.t === w.t + w.us);
      assert.ok(i >= 0, `${k} switch-in of ${w.th} at ${w.t + w.us}`);
      assert.match(m.describe(run, i, scale[k]), new RegExp(`${w.th}: READY → RUNNING after ${m.fmt(w.us, scale[k]).replace(".", "\\.")} ready`));
    }
  }
});

test("the recordings show what the note says", () => {
  const life = m.RUNS.lifecycle;
  const seen = (th) => new Set(m.intervals(life).filter((x) => x.th === th).map((x) => x.state));
  for (const th of ["W1", "W2", "W3"]) {
    for (const st of ["INIT", "READY", "RUNNING", "WAITING", "FINISHED"]) assert.ok(seen(th).has(st), `${th} ${st}`);
  }
  // some thread is preempted while runnable, and both CPUs run our threads
  assert.ok(life.events.some((e) => e.k === "switch" && life.threads.includes(e.prev) && e.state.startsWith("R")));
  assert.deepEqual(new Set(m.intervals(life).filter((x) => x.state === "RUNNING").map((x) => x.cpu)), new Set(m.CPUS));
  // one CPU: every switch in the window is on CPU 2, between main and B
  const one = m.RUNS.pingpong1cpu;
  for (const i of m.steps(one, m.PRESETS.trace.scenarios[1])) assert.equal(one.events[i].c, 2);
  // two CPUs: wakeups in the window happen in interrupt handlers on the wakee's CPU
  const two = m.RUNS.pingpong2cpu;
  const wakes = m.steps(two, m.PRESETS.trace.scenarios[2]).map((i) => two.events[i]).filter((e) => e.k === "wake");
  assert.ok(wakes.length >= 5);
  for (const e of wakes) assert.ok(e.irq && e.c === e.to, JSON.stringify(e));
});

test("every step has a description that fits the reserved space", () => {
  for (const preset of Object.keys(m.PRESETS)) {
    m.PRESETS[preset].scenarios.forEach((_, mode) => {
      const v = { preset, mode, step: 0 };
      const n = r.stepsOf(v).length;
      for (let s = 0; s <= n; s++) {
        v.step = s;
        const t = r.eventText(v);
        assert.ok(t.body.length > 10 && !/undefined|NaN|\?/.test(t.body + t.head), `${preset} ${mode} ${s}: ${t.body}`);
        assert.ok(t.body.length + t.step.length <= 230, `${preset} ${mode} ${s} is ${t.body.length + t.step.length} chars`);
        assert.ok(!/NaN|undefined/.test(r.chart(v)));
      }
    });
  }
});

test("markup: one figure, built disabled, three recordings, one row per thread", () => {
  const html = r.render({});
  assert.match(html, /<figure class="tt" data-preset="trace"/);
  assert.equal((html.match(/<figure/g) || []).length, 1);
  assert.equal((html.match(/class="tt-label"/g) || []).length, 4);
  assert.match(html, /name="mode-0" aria-pressed="true" disabled>Life cycle/);
  assert.match(html, /name="mode-1" aria-pressed="false" disabled>Ping-pong, one CPU/);
  assert.match(html, /name="mode-2" aria-pressed="false" disabled>Ping-pong, two CPUs/);
  assert.match(html, /name="next" disabled/);
  assert.match(html, /aria-valuetext="Event 0 of \d+"/);
  assert.equal(r.render({ preset: "nonsense" }), html);
  // the time unit follows the recording
  assert.equal(r.scaleOf({ preset: "trace", mode: 0, step: 0 }), "ms");
  assert.equal(r.scaleOf({ preset: "trace", mode: 2, step: 0 }), "us");
  assert.equal((r.chart({ preset: "trace", mode: 1, step: 0 }).match(/class="tt-label"/g) || []).length, 2);
});
