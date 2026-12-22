// Checks the timeline figure's schedules against policies.py, a separate
// Python implementation of the same policies that the note's experiment uses
// (fixtures written by policy-experiments/make_fixtures.py), and checks the
// exchange argument the figure's swap view demonstrates.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { load } from "./load.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const fixtures = JSON.parse(
  readFileSync(path.join(here, "../../../../content/systems/scheduling/1-single-resource/policy-experiments/timeline_fixtures.json"), "utf8"),
);
const model = await load("components/schedule-timeline/model.ts");
const view = await load("components/schedule-timeline/render.ts");

const close = (a, b) => a.length === b.length && a.every((x, i) => Math.abs(x - b[i]) < 1e-6);

test("every policy matches policies.py on 300 random job sets", () => {
  let checked = 0;
  for (const c of fixtures) {
    const params = { quantum: c.quantum, q0: c.q0, levels: c.levels, boost: c.boost };
    for (const [policy, want] of Object.entries(c.done)) {
      const got = model.simulate(policy, c.jobs, params).done;
      assert.ok(close(got, want), `${policy} ${JSON.stringify(c.jobs)} ${JSON.stringify(params)}: ${got} vs ${want}`);
      checked++;
    }
  }
  assert.equal(checked, fixtures.length * 6);
});

test("pieces account for exactly each job's size, and never overlap beyond the server", () => {
  for (const c of fixtures.slice(0, 120)) {
    const params = { quantum: c.quantum, q0: c.q0, levels: c.levels, boost: c.boost };
    for (const policy of ["fifo", "sjf", "srpt", "ps", "rr", "mlfq"]) {
      const s = model.simulate(policy, c.jobs, params);
      const work = c.jobs.map(() => 0);
      for (const p of s.pieces) {
        work[p.job] += (p.end - p.start) / p.lanes;
        assert.ok(p.start >= c.jobs[p.job].arrival - 1e-9, `${policy} runs ${p.job} before it arrives`);
        assert.ok(p.end <= s.done[p.job] + 1e-9);
      }
      c.jobs.forEach((j, i) => assert.ok(Math.abs(work[i] - j.size) < 1e-6, `${policy} job ${i} got ${work[i]} of ${j.size}`));
    }
  }
});

function permutations(xs) {
  if (xs.length <= 1) return [xs];
  return xs.flatMap((x, i) => permutations([...xs.slice(0, i), ...xs.slice(i + 1)]).map((p) => [x, ...p]));
}

test("swapping adjacent jobs changes the total completion time by the second's size minus the first's", () => {
  const jobs = [8, 4, 1, 6, 3].map((size) => ({ arrival: 0, size }));
  const total = (order) => model.simulate("order", jobs, {}, order).done.reduce((a, b) => a + b, 0);
  let best = Infinity;
  for (const order of permutations([0, 1, 2, 3, 4])) {
    const t = total(order);
    best = Math.min(best, t);
    for (let k = 0; k < order.length - 1; k++) {
      const swapped = [...order];
      [swapped[k], swapped[k + 1]] = [swapped[k + 1], swapped[k]];
      assert.equal(total(swapped) - t, model.swapDelta(jobs, order, k));
    }
  }
  // Shortest first is the best order; it equals SJF's schedule.
  const sjf = model.simulate("sjf", jobs).done.reduce((a, b) => a + b, 0);
  assert.equal(best, sjf);
  assert.equal(best, 1 * 5 + 3 * 4 + 4 * 3 + 6 * 2 + 8);
});

test("the note's tiny trace: FIFO 11, SJF 19/3, RR q=1 and PS 25/3", () => {
  const jobs = model.parseJobs("0:8, 0:4, 0:1");
  const mean = (p, params = {}) => model.meanResponse(jobs, model.simulate(p, jobs, params));
  assert.equal(mean("fifo"), 11);
  assert.ok(Math.abs(mean("sjf") - 19 / 3) < 1e-12);
  assert.deepEqual(model.simulate("rr", jobs, { quantum: 1 }).done, [13, 9, 3]);
  assert.ok(Math.abs(mean("ps") - 25 / 3) < 1e-12);
  // A quantum as long as the longest job turns round robin into FIFO.
  assert.deepEqual(model.simulate("rr", jobs, { quantum: 8 }).done, model.simulate("fifo", jobs).done);
});

// The copies the note places, with the props it passes.
const NOTE = [
  { jobs: "0:8, 0:4, 0:1", policies: "order", control: "swap", caption: "c" },
  { jobs: "0:8, 2:3", policies: "sjf,srpt", control: "arrival", job: 1, min: 0, max: 8, step: 1, caption: "c" },
  { jobs: "0:8, 0:4, 0:1", policies: "rr,ps", vary: "quantum", values: "1, 2, 3, 4, 8", caption: "c" },
  { jobs: "0:6, 1:1, 3:2, 5:1", policies: "fifo,mlfq,srpt", q0: 1, levels: 3, caption: "c" },
  { jobs: "0:3, 1:1, 2:1, 3:1, 4:1, 5:1, 6:1, 7:1, 8:1", policies: "mlfq", q0: 1, levels: 3, vary: "boost", values: "0, 4, 2, 1", caption: "c" },
];

test("each copy in the note renders whole, with controls only where the reader acts", () => {
  const [swap, arrival, quantum, mlfq, boost] = NOTE.map((p) => view.render(p));
  for (const html of [swap, arrival, quantum, mlfq, boost]) assert.ok(!/NaN|undefined|Infinity/.test(html));
  // Swap: every job but the last is a disabled button until the script runs, and the reset sits under the rows.
  assert.equal((swap.match(/<button type="button" class="st-seg[^>]*disabled/g) ?? []).length, 3);
  assert.ok(swap.indexOf('name="reset"') > swap.indexOf('data-part="rows"'));
  // Arrival: B's arrival mark is the slider, inert at build time; no range input.
  assert.match(arrival, /role="slider" tabindex="-1" aria-disabled="true"[^>]*aria-valuenow="2"/);
  assert.ok(!/type="range"/.test(arrival));
  // Static copies carry no control at all.
  for (const html of [quantum, mlfq, boost]) assert.ok(!/<button|<input|role="slider"/.test(html));
});

test("a varied parameter gives one row per value, each the model's own schedule", () => {
  const q = view.stateFrom(NOTE[2]);
  assert.deepEqual(q.rows.map((r) => r.label), ["RR, q = 1", "RR, q = 2", "RR, q = 3", "RR, q = 4", "RR, q = 8", "PS"]);
  const html = view.rowsHtml(q, false);
  const means = [...html.matchAll(/mean ([\d.]+)/g)].map((m) => Number(m[1]));
  // 25/3, 9, 31/3, 10, 11 and PS 25/3: not monotone in the quantum, and q = 8 is FIFO.
  assert.deepEqual(means, [8.33, 9, 10.33, 10, 11, 8.33]);
  const b = view.stateFrom(NOTE[4]);
  assert.deepEqual(b.rows.map((r) => [r.label, r.params.boost]), [["no boost", 0], ["S = 4", 4], ["S = 2", 2], ["S = 1", 1]]);
  const jobs = b.jobs;
  const aDone = b.rows.map((r) => model.simulate("mlfq", jobs, r.params).done[0]);
  assert.deepEqual(aDone, [11, 10, 6, 4]);
  assert.ok(Math.abs(model.meanResponse(jobs, model.simulate("mlfq", jobs, b.rows[2].params)) - 26 / 9) < 1e-12);
});

test("the arrival readout states SRPT's rule, and agrees with the schedule it draws", () => {
  const s = view.stateFrom(NOTE[1]);
  for (let t = 0; t <= 8; t++) {
    s.jobs[1].arrival = t;
    const text = view.readoutText(s);
    const srpt = model.simulate("srpt", s.jobs);
    // B starts the moment it arrives exactly when SRPT preempts A (or starts B first, or the server is idle).
    const startsAtOnce = srpt.pieces.some((p) => p.job === 1 && Math.abs(p.start - t) < 1e-9);
    const claims = /preempts|starts B first|idle server/.test(text);
    assert.equal(claims, startsAtOnce, `t = ${t}: ${text}`);
    // The rule in the note: SRPT preempts A whenever 3 < 8 - t.
    if (t > 0 && t < 8) assert.equal(/preempts/.test(text), 3 < 8 - t, `t = ${t}`);
  }
  assert.equal(view.snapArrival(s, 4.4), 4);
  assert.equal(view.snapArrival(s, -3), 0);
  assert.equal(view.snapArrival(s, 99), 8);
  // The axis covers every arrival the reader can pick.
  assert.ok(s.horizon >= Math.max(...view.arrivalValues(0, 8, 1).map((t) => t + 3)));
});
