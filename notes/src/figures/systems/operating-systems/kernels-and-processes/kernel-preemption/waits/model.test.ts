// The recordings against what the page says of them, and against the rules in
// the kernel's source, worked out here a second time.
import assert from "node:assert/strict";
import { test } from "node:test";
import { checksSaid } from "./checks.ts";
import { arrival, BETWEEN, COPY, letIn, lines, phases, pick, PREEMPT_OFF, RELEASE, type Run, RUNS } from "./model.ts";
import { modelsRows } from "./models.ts";

const none = (tried: number) => pick("none", "realtime", tried);
const rules = (r: Run) => letIn(r).map(([k]) => k);

test("every state either figure can reach was recorded, 94 calls each", () => {
  for (let k = 0; k < 8; k++) assert.equal(none(k).rows.length, 94);
  for (const kernel of ["none", "full", "lazy"] as const) {
    for (const task of ["ordinary", "realtime"] as const) for (const off of [0, PREEMPT_OFF]) assert.equal(pick(kernel, task, off).rows.length, 94);
  }
});

test("median and longest are those of the rows", () => {
  for (const [name, r] of Object.entries(RUNS)) {
    const w = r.rows.map((x) => x[1]).sort((a, b) => a - b);
    assert.equal(r.median, w[47], name);
    assert.equal(r.max, w[93], name);
  }
});

test("under none a wait ends at a check or at the end of the call", () => {
  for (let k = 0; k < 8; k++) assert.ok(rules(none(k)).every((x) => x === "cond_resched()" || x === "return to user space"), String(k));
});

test("under none the wait is the rest of the copy and release, where no check was added", () => {
  for (const [at, wait, , phase] of none(0).rows) assert.ok(wait > 0 && wait < 800, `${at} ${phase}`);
  assert.ok(Math.abs(RUNS["voluntary.rt.0"].max - none(0).max) < 5);
  // A check in every loop leaves nothing to wait for. More checks never make the worst wait longer, give or
  // take the 100 µs between two timers.
  assert.ok(none(COPY | RELEASE).max < 20);
  for (let k = 0; k < 8; k++) for (const b of [COPY, BETWEEN, RELEASE]) assert.ok(none(k | b).max <= none(k).max + 100, `${k} + ${b}`);
});

test("under none and full an ordinary task waits as a real-time one does, except where EEVDF asked for no switch at the wake", () => {
  const odd = (kernel: "none" | "full", off: number) => {
    const rt = pick(kernel, "realtime", off).rows;
    return pick(kernel, "ordinary", off).rows.filter((r, i) => Math.abs(r[1] - rt[i][1]) > 2);
  };
  // The call had returned long before this one was let in, by a tick that found its task in user space.
  const late = odd("none", 0);
  assert.equal(late.length, 1);
  assert.equal(late[0][2], "user");
  assert.ok(arrival(late[0]) > pick("none", "ordinary", 0).ends + 1000);
  assert.equal(odd("none", PREEMPT_OFF).length, 1);
  assert.equal(odd("full", 0).length, 0);
  assert.equal(odd("full", PREEMPT_OFF).length, 2);
});

test("no wait is off the scale of the second figure", () => {
  for (const kernel of ["none", "full", "lazy"] as const) {
    for (const task of ["ordinary", "realtime"] as const) for (const off of [0, PREEMPT_OFF]) assert.ok(pick(kernel, task, off).max < 5000);
  }
});

test("lazy lets an ordinary task in at a tick or at the end of the call, whichever is first", () => {
  const r = pick("lazy", "ordinary", 0);
  for (const row of r.rows) {
    const due = Math.min(...[...r.ticks, r.ends].filter((t) => t > row[0]));
    assert.ok(Math.abs(arrival(row) - due) < 40, `${row} against ${due}`);
  }
});

test("a real-time task is let in under lazy as under full", () => {
  const [a, b] = [pick("lazy", "realtime", 0), pick("full", "realtime", 0)];
  a.rows.forEach((r, i) => assert.ok(Math.abs(r[1] - b.rows[i][1]) <= 3));
});

test("7.4 lets an ordinary task in by the end of a 700 µs slice, unless HRTICK is off", () => {
  const [now, off] = [RUNS["lazy-7.4.fair.0"], RUNS["lazy-7.4-nohrtick.fair.0"]];
  assert.ok(now.max < 720 && now.rows.filter((r) => r[1] > 710).length > 47);
  assert.ok(off.max > 3900);
  assert.ok(RUNS["lazy-7.4.rt.0"].max < 20);
});

test("checks do nothing under full and lazy", () => {
  assert.ok(RUNS["full.rt.7"].max < 20);
  assert.ok(Math.abs(RUNS["lazy.fair.7"].median - RUNS["lazy.fair.0"].median) < 60);
});

test("with preemption off around the copy, full waits for preempt_enable()", () => {
  const r = pick("full", "realtime", PREEMPT_OFF);
  assert.ok(r.max > 500 && r.max < none(0).max);
  assert.ok(rules(r).includes("preempt_enable()"));
});

test("the drawing keeps every recorded dot and joins only calls that end at one switch", () => {
  for (const r of Object.values(RUNS)) {
    const pts = lines(r.rows).flat();
    for (const [at, w] of r.rows) assert.ok(pts.some((p) => p[0] === at && p[1] === w));
  }
  assert.deepEqual([...new Set(phases(pick("full", "realtime", 0)).slice(0, 6).map((p) => p.name))].sort(), ["copy", "pin", "release"]);
  assert.match(checksSaid(0), /the longest is/);
  assert.match(modelsRows({ task: "ordinary", off: false }), /lazy/);
});
