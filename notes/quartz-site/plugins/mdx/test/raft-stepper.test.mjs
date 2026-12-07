// Checks the Raft stepper's model against the safety properties of Figure 3 of
// the Raft paper, computed here from the servers' states independently of the
// model's own bookkeeping: random schedules with crashes, restarts,
// partitions, lost and reordered messages and forced timeouts must never
// violate Election Safety, Log Matching, Leader Completeness or State Machine
// Safety; the Figure 8 preset must violate Leader Completeness and State
// Machine Safety under the unsafe commit rule and not under Raft's rule; and
// the partition preset must show the disruption that Pre-Vote prevents.
import assert from "node:assert/strict";
import { test } from "node:test";

import { load } from "./load.mjs";

const m = await load("components/raft-stepper/model.ts");
const r = await load("components/raft-stepper/render.ts");
const { mulberry32 } = await load("shared/random.ts");

const same = (a, b) => !!a && !!b && a.term === b.term && a.cmd === b.cmd;

/** An observer that checks the four properties after every step. */
function observer() {
  const leaderOf = new Map(); // term -> server id
  const committed = new Map(); // index -> { e, term } (term: an upper bound on the commit term)
  return function observe(s, where) {
    // Election Safety
    for (const v of s.servers) {
      if (v.role !== "leader") continue;
      const prev = leaderOf.get(v.term);
      assert.ok(prev === undefined || prev === v.id, `${where}: two leaders in term ${v.term}`);
      leaderOf.set(v.term, v.id);
    }
    // Log Matching
    for (const a of s.servers)
      for (const b of s.servers) {
        if (a.id >= b.id) continue;
        const n = Math.min(a.log.length, b.log.length);
        for (let i = 0; i < n; i++) {
          if (a.log[i].term !== b.log[i].term) continue;
          for (let j = 0; j <= i; j++) assert.ok(same(a.log[j], b.log[j]), `${where}: log matching broken between S${a.id + 1} and S${b.id + 1} at ${j + 1}`);
        }
      }
    // Committed entries never change (State Machine Safety, since a server
    // applies exactly its committed prefix), recorded with the server's term.
    for (const v of s.servers) {
      for (let i = 1; i <= v.commitIndex; i++) {
        const e = v.log[i - 1];
        assert.ok(e, `${where}: S${v.id + 1} commitIndex ${v.commitIndex} beyond its log`);
        const c = committed.get(i);
        if (!c) committed.set(i, { e: { ...e }, term: v.term });
        else {
          assert.ok(same(c.e, e), `${where}: index ${i} committed as ${c.e.cmd} and as ${e.cmd}`);
          if (v.term < c.term) c.term = v.term;
        }
      }
      // what the model applied must be the committed prefix
      s.applied[v.id].forEach((e, i) => {
        if (e) assert.ok(same(committed.get(i + 1)?.e, e), `${where}: S${v.id + 1} applied ${e.cmd} at ${i + 1}, not the committed entry`);
      });
    }
    // Leader Completeness
    for (const v of s.servers) {
      if (v.role !== "leader") continue;
      for (const [i, c] of committed) if (v.term > c.term) assert.ok(same(v.log[i - 1], c.e), `${where}: leader S${v.id + 1} of term ${v.term} lacks index ${i}`);
    }
    assert.deepEqual(s.violations, [], `${where}: model reports ${s.violations.join("; ")}`);
  };
}

function randomAction(s, rnd) {
  const x = rnd();
  const pick = (n) => Math.floor(rnd() * n);
  if (x < 0.62 || s.msgs.length === 0) return { type: "next" };
  if (x < 0.72) return { type: "deliver", id: s.msgs[pick(s.msgs.length)].id }; // out of order
  if (x < 0.78) return { type: "drop", id: s.msgs[pick(s.msgs.length)].id };
  if (x < 0.83) return { type: "client" };
  if (x < 0.87) return { type: "timeout", server: pick(5) };
  if (x < 0.9) return { type: "crash", server: pick(5) };
  if (x < 0.94) return { type: "restart", server: pick(5) };
  if (x < 0.97) return { type: "isolate", server: pick(5) };
  return { type: "heal", server: pick(5) };
}

test("random schedules keep all four safety properties", () => {
  let steps = 0;
  let maxTerm = 0;
  let maxCommit = 0;
  for (const preVote of [false, true])
    for (let seed = 1; seed <= 150; seed++) {
      const rnd = mulberry32(seed * 7 + (preVote ? 1 : 0));
      let s = m.initial({ seed, preVote, delayMin: 2, delayMax: 40 });
      const observe = observer();
      for (let i = 0; i < 500; i++) {
        s = m.step(s, randomAction(s, rnd));
        observe(s, `seed ${seed} preVote ${preVote} step ${i}`);
        steps++;
      }
      maxTerm = Math.max(maxTerm, ...s.servers.map((v) => v.term));
      maxCommit = Math.max(maxCommit, ...s.servers.map((v) => v.commitIndex));
    }
  // the schedules exercised elections and commitment, not an idle cluster
  assert.ok(steps === 150000);
  assert.ok(maxTerm >= 10, `max term ${maxTerm}`);
  assert.ok(maxCommit >= 5, `max commit ${maxCommit}`);
});

test("the same schedules catch a mutant that votes without comparing logs", () => {
  // Removing the up-to-date check from RequestVote lets a server with a stale
  // log win an election; the independent observer must notice in some run.
  let caught = 0;
  for (let seed = 1; seed <= 60; seed++) {
    const rnd = mulberry32(seed);
    let s = m.initial({ seed, skipLogCheck: true, delayMin: 2, delayMax: 40 });
    const observe = observer();
    try {
      for (let i = 0; i < 1500; i++) {
        s = m.step(s, randomAction(s, rnd));
        observe(s, `mutant seed ${seed} step ${i}`);
      }
    } catch {
      caught++;
    }
  }
  assert.ok(caught >= 1, "no run of the mutant was caught");
});

test("without faults a leader is elected and client commands commit everywhere", () => {
  for (let seed = 1; seed <= 50; seed++) {
    let s = m.initial({ seed });
    s = m.runUntil(s, 1000);
    const l = m.currentLeader(s);
    assert.notEqual(l, null, `seed ${seed}: no leader after 1 s`);
    for (let k = 0; k < 3; k++) s = m.step(s, { type: "client" });
    s = m.runUntil(s, s.now + 500);
    for (const v of s.servers) assert.equal(v.commitIndex, 3, `seed ${seed}: S${v.id + 1} commitIndex ${v.commitIndex}`);
  }
});

function runFigure8(unsafe) {
  let s = m.figure8Start(unsafe);
  const observe = observer();
  const failures = [];
  for (const st of m.figure8Script) {
    s = st.run(s);
    try {
      observe(s, st.label);
    } catch (e) {
      failures.push(e.message);
    }
  }
  return { s, failures };
}

test("Figure 8: counting old-term replicas breaks safety, Raft's rule does not", () => {
  const ok = runFigure8(false);
  assert.deepEqual(ok.failures, []);
  assert.deepEqual(ok.s.violations, []);
  // final logs as in the paper's (d) branch, followed by e
  for (const id of [1, 2, 3, 4]) assert.deepEqual(ok.s.servers[id].log.map((e) => e.cmd + e.term), ["a1", "c3", "e5"]);
  assert.deepEqual(ok.s.servers[0].log.map((e) => e.cmd + e.term), ["a1", "b2", "d4"]);
  assert.equal(ok.s.servers[0].commitIndex, 0); // restarted S1 never committed b

  const bad = runFigure8(true);
  const props = m.brokenProperties(bad.s);
  assert.ok(props.has("Leader Completeness"), [...props].join());
  assert.ok(props.has("State Machine Safety"), [...props].join());
  assert.ok(!props.has("Election Safety") && !props.has("Log Matching"));
  // the independent observer agrees
  assert.ok(bad.failures.some((f) => f.includes("lacks index 2")));
  assert.ok(bad.failures.some((f) => f.includes("committed as b and as c")));
  // where it goes wrong: S1 commits b in step 6 under the unsafe rule only
  let s = m.figure8Start(true);
  for (let k = 0; k < 6; k++) s = m.figure8Script[k].run(s);
  assert.equal(s.servers[0].commitIndex, 2);
});

test("partition preset: Pre-Vote keeps a rejoining follower from deposing the leader", () => {
  for (const preVote of [false, true]) {
    let s = m.freeStart("partition", preVote);
    const victim = s.servers.findIndex((v) => v.isolated);
    const leader = m.currentLeader(s);
    const term = s.servers[leader].term;
    assert.notEqual(victim, leader);
    s = m.runUntil(s, s.now + 2000);
    if (preVote) assert.equal(s.servers[victim].term, term);
    else assert.ok(s.servers[victim].term > term + 3);
    s = m.step(s, { type: "heal", server: victim });
    s = m.runUntil(s, s.now + 1500);
    const l2 = m.currentLeader(s);
    if (preVote) {
      assert.equal(l2, leader);
      assert.equal(s.servers[leader].term, term);
    } else assert.ok(s.servers[l2].term > term, "the leader of the old term was deposed");
  }
});

test("render draws every preset without NaN", () => {
  for (const preset of ["election", "figure8", "partition"]) {
    const html = r.render({ preset });
    assert.ok(html.includes(`data-preset="${preset}"`));
    assert.ok(!html.includes("NaN") && !html.includes("Infinity"), preset);
  }
});
