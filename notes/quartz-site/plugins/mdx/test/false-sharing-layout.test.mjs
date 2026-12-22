// Checks the false-sharing layout's per-line MESI transitions against
// mesi_reference.py, the message-passing directory simulation used for the
// mesi-stepper figure (false-sharing-layout.fixture.json, written by
// notes/content/hardware/computer-architecture/multiprocessors-cache-coherence-false-sharing-layout/mesi_fixture.py),
// checks the measured inputs against summary.json, and checks properties of
// the two-thread loop: no transfers once no line holds fields of both threads,
// and one ownership transfer per change of thread when they share one line.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { load } from "./load.mjs";

const m = await load("components/false-sharing-layout/model.ts");
const data = await load("components/false-sharing-layout/data.ts");
const r = await load("components/false-sharing-layout/render.ts");
const fixture = JSON.parse(readFileSync(new URL("./false-sharing-layout.fixture.json", import.meta.url)));
const summary = JSON.parse(
  readFileSync(new URL("../../../../content/hardware/computer-architecture/multiprocessors-cache-coherence-experiments/summary.json", import.meta.url)),
);

test("per-access states and transfers match the message-passing MESI reference", () => {
  assert.equal(fixture.cases.length, 300);
  for (const [steps, expect] of fixture.cases) {
    let state = ["I", "I"];
    for (let k = 0; k < steps.length / 2; k++) {
      const c = Number(steps[2 * k]);
      const op = steps[2 * k + 1] === "l" ? "load" : "rmw";
      const res = m.access(state, c, op);
      state = res.state;
      const [states, kind] = expect[k];
      assert.equal(state.join(""), states, `${steps} step ${k}`);
      // the reference gets data for a fill and a cold miss from the directory alike
      const mine = res.kind === "fill" || res.kind === "cold" ? "memory" : res.kind;
      assert.equal(mine, kind, `${steps} step ${k}`);
    }
  }
});

test("measured inputs are the medians in summary.json", () => {
  assert.equal(data.HANDOFF_NS, summary.pingpong.handoff.ns_per_handoff.median);
  assert.equal(data.RMW_HIT_NS, summary.state.rmw_local_M.ns_per_access.median);
  assert.equal(data.LOAD_HIT_NS, summary.state.load_local_M.ns_per_access.median);
  assert.equal(data.L3_NS, summary.state.load_demoted.ns_per_access.median);
  assert.equal(data.RMW_MEMORY_NS, summary.state.rmw_memory.ns_per_access.median);
  assert.equal(data.LOAD_MEMORY_NS, summary.state.load_memory.ns_per_access.median);
  assert.deepEqual(data.RUN_SHARE, summary.counter.fetch_add_2t_logged.run_length_share_1_to_9plus);
});

function rng(seed) {
  let x = seed >>> 0 || 1;
  return () => ((x = (x * 1664525 + 1013904223) >>> 0) / 2 ** 32);
}

test("layouts with no shared line have no transfers after warm-up; any shared line has some", () => {
  const rand = rng(9);
  const rs = m.runs();
  for (let i = 0; i < 400; i++) {
    const slots = [];
    while (slots.length < m.FIELDS.length) {
      const s = Math.floor(rand() * m.SLOTS);
      if (!slots.includes(s)) slots.push(s);
    }
    const res = m.simulate(slots, rs);
    // a line is shared when a thread writes a field there and the other thread touches a field there
    const touch = (line, t) => m.FIELDS.some((f, j) => m.lineOf(slots[j]) === line && (f.owner === t || f.owner === "both"));
    const writes = (line, t) => m.FIELDS.some((f, j) => m.lineOf(slots[j]) === line && f.owner === t);
    for (let line = 0; line < m.LINES; line++) {
      const shared = (writes(line, 0) && touch(line, 1)) || (writes(line, 1) && touch(line, 0));
      if (shared) assert.ok(res.lines[line].transfers > 0, `line ${line} of ${slots}`);
      else assert.equal(res.lines[line].transfers, 0, `line ${line} of ${slots}`);
    }
  }
});

test("on one shared line, ownership moves once per change of thread", () => {
  const rs = m.runs();
  const res = m.simulate(m.PACKED, rs);
  // every change of thread after the first two runs starts with the other thread's GETX
  const changes = rs.filter((run, n) => n >= 2 && run.thread !== rs[n - 1].thread).length;
  assert.equal(res.lines[0].writeTransfers, changes);
  assert.equal(res.lines[0].readTransfers, 0);
  // run lengths follow the measured shares
  const counts = new Array(9).fill(0);
  for (const run of m.runs(1, 200000).slice(0, -2)) counts[Math.min(run.len, 9) - 1]++;
  const total = counts.reduce((a, b) => a + b, 0);
  counts.forEach((c, i) => assert.ok(Math.abs(c / total - data.RUN_SHARE[i] / data.RUN_SHARE.reduce((a, b) => a + b)) < 0.01, `share of ${i + 1}`));
  // padding each thread's fields onto its own line leaves only L1 hits
  const padded = m.simulate([0, 1, 8, 9, 16], rs);
  assert.equal(padded.transfers, 0);
  assert.ok(Math.abs(padded.nsPerIter - padded.hitNsPerIter) < 1e-9);
  assert.ok(res.nsPerIter > 3 * padded.nsPerIter);
});

test("move swaps fields and stays inside the ruler", () => {
  assert.deepEqual(m.move([0, 1, 2, 3, 4], 0, 3), [3, 1, 2, 0, 4]);
  assert.deepEqual(m.move([0, 1, 2, 3, 4], 4, 23), [0, 1, 2, 3, 23]);
  assert.deepEqual(m.move([0, 1, 2, 3, 4], 4, 24), [0, 1, 2, 3, 4]);
  assert.deepEqual(m.parseLayout("0,0,1,2,3"), m.PACKED);
});

test("render returns the finished figure with controls disabled", () => {
  const html = r.render({});
  assert.match(html, /^<figure class="false-sharing-layout"/);
  assert.ok(!/<button(?![^>]*disabled)/.test(html), "every button disabled");
  assert.ok(!/tabindex="0"/.test(html), "fields take no focus before the script runs");
  assert.equal((html.match(/<svg class="false-sharing-layout-svg/g) || []).length, 2);
  assert.match(html, /<strong>\d+ transfers<\/strong>/);
  assert.match(r.render({ layout: "0,1,8,9,16" }), /<strong>0 transfers<\/strong>/);
});
