// The priority-inversion figure's scheduler against an independent Python
// simulator (rt-experiments/pi_sim.py beside the real-time note) on 200 random
// three-task sets under no protocol, PIP and PCP, slot by slot; then the
// properties the note states: under PCP no deadlock and each job is blocked
// for at most one lower-priority critical section, no longer than B_i;
// response-time analysis with B_i bounds every simulated response; and the
// Pathfinder preset reproduces the inversion that inheritance removes.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { load } from "./load.mjs";

const m = await load("components/pi-protocols/model.ts");
const r = await load("components/pi-protocols/render.ts");
const here = path.dirname(fileURLToPath(import.meta.url));
const fixture = JSON.parse(readFileSync(path.join(here, "../../../../content/systems/scheduling/1-single-resource/rt-experiments/pi_fixture.json"), "utf8"));

const toTasks = (ts) => ts.map(([offset, period, cells], i) => ({ name: `t${i}`, offset, period, cells }));

test("the fixture has deadlocks without PCP and none with it", () => {
  assert.equal(fixture.length, 200);
  assert.ok(fixture.some((f) => f.runs.pip.deadlock !== null));
  assert.ok(fixture.every((f) => f.runs.pcp.deadlock === null));
});

test("schedules match the Python simulator slot by slot", () => {
  for (const f of fixture) {
    const tasks = toTasks(f.tasks);
    for (const p of m.PROTOCOLS) {
      const run = m.simulate(tasks, p, f.horizon);
      const want = f.runs[p];
      const slots = run.slots.map((s) => (s.task < 0 ? "-" : String(s.task)) + s.held.join("")).join(" ");
      assert.equal(slots, want.slots, `${p} ${JSON.stringify(f.tasks)}`);
      assert.equal(run.slots.map((s) => s.blocked.map((b) => (b ? "1" : "0")).join("")).join(" "), want.blocked, `${p} blocked`);
      assert.deepEqual(run.jobs.map((j) => [j.task, j.release, j.finish]), want.finish);
      assert.equal(run.deadlock, want.deadlock);
    }
  }
});

/** For each job of task i: the (job, lock section) pairs of lower-priority jobs that ran while it was pending. */
function blockers(tasks, run, i) {
  const out = [];
  // the cell each slot executed, and the start of the run of lock-holding cells it belongs to
  const done = new Map();
  const region = run.slots.map((s) => {
    if (s.task < 0) return null;
    const k = done.get(s.job) ?? 0;
    done.set(s.job, k + 1);
    const cells = tasks[s.task].cells;
    let a = k;
    while (a > 0 && cells[a - 1] !== "") a--;
    return a;
  });
  for (const job of run.jobs.filter((j) => j.task === i)) {
    const end = job.finish ?? run.slots.length;
    const seen = new Set();
    let slots = 0;
    for (let t = job.release; t < end; t++) {
      const s = run.slots[t];
      if (s.task > i) {
        slots++;
        assert.ok(s.held.length > 0, "a lower-priority job runs ahead of a pending one only inside a critical section");
        // the outermost section: the run of lock-holding cells of that job
        seen.add(`${s.job}:${region[t]}`);
      }
    }
    out.push({ slots, sections: seen.size });
  }
  return out;
}

test("PCP: each job is blocked by at most one critical section, for at most B_i slots", () => {
  let blockedJobs = 0;
  for (const f of fixture) {
    const tasks = toTasks(f.tasks);
    const run = m.simulate(tasks, "pcp", f.horizon);
    for (let i = 0; i < 3; i++) {
      const b = m.blocking(tasks, i, "pcp");
      for (const x of blockers(tasks, run, i)) {
        assert.ok(x.sections <= 1, JSON.stringify(f.tasks));
        assert.ok(x.slots <= b, `${x.slots} > ${b}: ${JSON.stringify(f.tasks)}`);
        if (x.slots) blockedJobs++;
      }
    }
  }
  assert.ok(blockedJobs > 20, `${blockedJobs}`);
});

test("PIP without nested sections: inversion never exceeds B_i", () => {
  let checked = 0;
  for (const f of fixture) {
    const tasks = toTasks(f.tasks);
    const run = m.simulate(tasks, "pip", f.horizon);
    if (run.deadlock !== null) continue;
    for (let i = 0; i < 3; i++) {
      const b = m.blocking(tasks, i, "pip");
      if (b === null) continue;
      for (const x of blockers(tasks, run, i)) {
        assert.ok(x.slots <= b, JSON.stringify(f.tasks));
        checked++;
      }
    }
  }
  assert.ok(checked > 100);
});

test("response-time analysis with B_i bounds every simulated response time", () => {
  let checked = 0;
  for (const f of fixture) {
    const tasks = toTasks(f.tasks);
    for (const p of ["pip", "pcp"]) {
      const bounds = tasks.map((_, i) => {
        const b = m.blocking(tasks, i, p);
        return b === null ? null : m.responseTime(tasks, i, b);
      });
      if (bounds.some((x) => x === null)) continue; // not schedulable by the test, or no bound
      const run = m.simulate(tasks, p, f.horizon);
      assert.equal(run.deadlock, null);
      for (const j of run.jobs) {
        if (j.finish === null) continue;
        assert.ok(j.finish - j.release <= bounds[j.task], `${p} task ${j.task}: ${j.finish - j.release} > ${bounds[j.task]} in ${JSON.stringify(f.tasks)}`);
        checked++;
      }
    }
  }
  assert.ok(checked > 200, `${checked}`);
});

test("the Pathfinder preset: inversion without a protocol, removed by inheritance and by the ceiling", () => {
  const { tasks, horizon } = m.PRESETS.pathfinder;
  const none = m.simulate(tasks, "none", horizon);
  const pip = m.simulate(tasks, "pip", horizon);
  const pcp = m.simulate(tasks, "pcp", horizon);
  const first = (run) => run.jobs.find((j) => j.task === 0);
  assert.ok(first(none).finish > first(none).deadline, "the bus task misses its deadline");
  assert.ok(m.inversion(none, 0).some((t) => none.slots[t].task === 1), "medium-priority work runs during the inversion");
  for (const run of [pip, pcp]) {
    assert.ok(first(run).finish <= first(run).deadline);
    assert.ok(m.inversion(run, 0).every((t) => run.slots[t].task === 2));
  }
});

test("the two-lock preset: inheritance blocks the high task twice, the ceiling at most once", () => {
  const { tasks, horizon } = m.PRESETS.chain;
  const pip = m.simulate(tasks, "pip", horizon);
  const pcp = m.simulate(tasks, "pcp", horizon);
  assert.equal(blockers(tasks, pip, 0)[0].sections, 2);
  assert.ok(blockers(tasks, pcp, 0)[0].sections <= 1);
});

test("render returns the finished figure with every control disabled", () => {
  const html = r.render({});
  assert.match(html, /<figure class="pip" data-preset="pathfinder">/);
  assert.ok(!/<(input|button|select)(?![^>]*disabled)[^>]*>/.test(html), "every control starts disabled");
  assert.match(r.render({ preset: "chain" }), /data-preset="chain"/);
  assert.match(r.render({ preset: "zzz" }), /data-preset="pathfinder"/);
});
