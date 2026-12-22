// Checks the MVCC and watch figure's model against two traces recorded on
// etcd 3.7.3 and kube-apiserver v1.38.0 (one API server with the watch cache,
// one on the same etcd with the ConfigMap watch cache disabled), written by
// content/systems/kubernetes/api-server-and-etcd-experiments/cmd/k8sbench
// (`k8sbench trace`), against an uncompacted shadow log on random scripts, and
// the figure's lab against an independent log of writes on random sessions.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { load } from "./load.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const exp = path.join(here, "../../../../content/systems/kubernetes/api-server-and-etcd-experiments");
const traces = ["trace1.jsonl", "trace2.jsonl"].map((f) =>
  readFileSync(path.join(exp, f), "utf8").trim().split("\n").map((l) => JSON.parse(l)),
);
const M = await load("components/mvcc-watch/model.ts");
const view = await load("components/mvcc-watch/render.ts");

const num = (s) => (s === undefined ? undefined : Number(s));
const evs = (r) => (r.events ?? []).map((e) => ({ type: e.type, key: e.key, rv: e.rv, v: e.v }));
const traceEvs = (s) => (s.events ?? []).filter((e) => e.type !== "ERROR").map((e) => ({ type: e.type, key: e.name, rv: Number(e.rv), v: e.v }));

// Replays a trace through the model. Writes that the trace did not make (Lease
// renewals, the compactor's own key, the filler namespace) appear as gaps in
// the revisions and become background writes. Returns [step, model result].
function replay(trace) {
  let s = M.empty(trace[0].etcd_rev - 1);
  const out = [];
  const bgTo = (rev) => {
    if (rev > s.rev) s = M.apply(s, { op: "bg", n: rev - s.rev }).store;
  };
  for (const t of trace) {
    let op = null;
    if (t.op === "create" || t.op === "update") {
      if (t.code < 300) bgTo(Number(t.rv) - 1);
      else bgTo(t.etcd_rev);
      op = t.op === "create" ? { op: "create", key: t.name, v: t.v } : { op: "update", key: t.name, v: t.v, rv: num(t.precondition_rv) };
    } else if (t.op === "watch") {
      op = { op: "watch", from: Number(t.from_rv) };
    } else if (t.op === "list") {
      bgTo(t.etcd_rev);
      const m = /resourceVersion=(\d+)&resourceVersionMatch=Exact/.exec(t.extra.query);
      op = m ? { op: "list", exact: Number(m[1]) } : { op: "list" };
    } else if (t.op === "etcd-get") {
      op = { op: "list", exact: t.extra.at_rev || s.rev };
    } else if (t.op === "compacted") {
      bgTo(t.extra.compact_rev_key_mod_revision - 1);
      s = M.apply(s, { op: "bg", n: 1 }).store; // the compactor's put of compact_rev_key
      op = { op: "compact", rev: t.extra.compact_rev };
    } else if (t.op === "filler") {
      bgTo(t.etcd_rev);
      continue;
    }
    const r = M.apply(s, op);
    s = r.store;
    out.push([t, r.result, s]);
  }
  return out;
}

for (const [i, trace] of traces.entries()) {
  test(`trace ${i + 1}: etcd-level steps reproduce the recorded codes, revisions and events`, () => {
    const compactAt = trace.find((t) => t.op === "compacted").t_s;
    let checked = 0;
    for (const [t, r, s] of replay(trace)) {
      // After compaction, the API server with the watch cache answers from its own window;
      // the model covers etcd's semantics, checked below.
      if (t.server === "cache" && t.op !== "create" && t.op !== "update" && t.t_s > compactAt && t.step !== "S17b") continue;
      if (t.op === "create" || t.op === "update") {
        assert.equal(r.code, t.code, t.step);
        if (t.code < 300) assert.equal(r.rv, Number(t.rv), t.step);
        else assert.equal(r.message, t.message, t.step);
      } else if (t.op === "watch") {
        const err = (t.events ?? []).find((e) => e.type === "ERROR");
        if (err) {
          assert.equal(r.code, err.code, t.step);
          assert.equal(r.message, err.message, t.step);
        } else {
          assert.equal(r.code, 200, t.step);
          assert.deepEqual(evs(r), traceEvs(t), t.step);
        }
      } else if (t.op === "list") {
        assert.equal(r.code, t.code, t.step);
        if (t.code === 200) {
          assert.equal(r.rv, Number(t.rv), t.step);
          assert.deepEqual(r.items.map((x) => [x.key, x.rv, x.v]), t.events.map((e) => [e.name, Number(e.rv), e.v]), t.step);
        } else assert.equal(r.message, t.message, t.step);
      } else if (t.op === "etcd-get") {
        if (t.message) assert.equal(r.code, 410, t.step);
        else {
          const demo = M.stateAt(s, t.extra.at_rev || s.rev).get("demo");
          assert.equal(demo.rev, t.extra.mod_revision, t.step);
          assert.equal(demo.createRev, t.extra.create_revision, t.step);
          assert.equal(demo.version, t.extra.version, t.step);
        }
      } else if (t.op === "compacted") {
        assert.equal(s.compactRev, t.extra.compact_rev);
        assert.equal(s.rev, t.extra.compact_rev_key_mod_revision);
      }
      checked++;
    }
    assert.ok(checked >= 17, String(checked));
  });

  test(`trace ${i + 1}: the watch cache outlives etcd compaction until its window moves`, () => {
    const steps = Object.fromEntries(replay(trace).map(([t, r]) => [t.step, [t, r]]));
    // etcd semantics say 410 for a watch from before compaction...
    assert.equal(steps.S12[1].code, 410);
    // ...but the cache served it from its own history, and the exact list from a snapshot.
    assert.deepEqual(traceEvs(steps.S12[0]), traceEvs(steps.S6[0]));
    assert.equal(steps.S13[0].code, 200);
    // After 151 writes more than 75 s later, the cache evicted those events too.
    const e = steps.S17[0].events[0];
    assert.equal(e.code, 410);
    assert.match(e.message, /^too old resource version: \d+ \(\d+\)$/);
  });
}

test("the lab starts from trace 1's first writes and reproduces its outcomes", () => {
  const t = Object.fromEntries(traces[0].map((x) => [x.step, x]));
  let lab = M.labInitial();
  assert.equal(lab.store.rev, 230);
  for (const step of ["S1", "S2", "S3", "S4"]) {
    const x = t[step];
    const rec = lab.store.recs.find((r) => r.rev === Number(x.rv));
    assert.equal(rec.key, x.name, step);
  }
  // The watcher from 227 receives what the trace's watch received.
  assert.equal(lab.watchFrom, 227);
  assert.deepEqual(evs(M.watchResult(lab)), traceEvs(t.S6));
  assert.deepEqual(evs(M.watchResult(M.labAct(lab, { type: "watch", from: 229 }))), traceEvs(t.S7));
  // Client B's update from its copy at 228 is S5's 409.
  const b = M.labAct(lab, { type: "bUpdate" });
  assert.equal(b.last.result.code, 409);
  assert.equal(b.last.result.message, t.S5.message);
  assert.equal(b.store.rev, 230);
  // Then the compaction sequence: 13 writes, the compactor's key, compaction to 231, 6 writes.
  for (let i = 0; i < 14; i++) lab = M.labAct(lab, { type: "lease" });
  assert.equal(lab.store.rev, t.S9.extra.compact_rev_key_mod_revision);
  lab = M.labAct(lab, { type: "compact", rev: t.S9.extra.compact_rev });
  assert.equal(lab.store.compactRev, 231);
  for (let i = 0; i < 6; i++) lab = M.labAct(lab, { type: "lease" });
  const err = t.S11.events.find((e) => e.type === "ERROR");
  assert.equal(M.watchResult(lab).code, err.code);
  assert.equal(M.watchResult(lab).message, err.message);
  lab = M.labAct(lab, { type: "relist" });
  assert.equal(lab.last.result.rv, Number(t.S14.rv));
  assert.equal(lab.watchFrom, Number(t.S14.rv));
  lab = M.labAct(lab, { type: "write", key: "demo" });
  assert.equal(lab.last.result.rv, Number(t.S15.rv));
  assert.deepEqual(evs(M.watchResult(lab)).map((e) => [e.type, e.key, e.rv]), traceEvs(t.S14w).map((e) => [e.type, e.key, e.rv]));
});

test("random lab sessions agree with an independent log of writes", () => {
  const actions = ["write-demo", "write-other", "lease", "bUpdate", "bRead", "compact", "watch", "relist"];
  for (let seed = 1; seed <= 300; seed++) {
    const r = rng(seed);
    let lab = M.labInitial();
    // The independent record: every write as [rev, key], B's copy, compaction.
    const log = [[227, "demo"], [228, "demo"], [229, "other"], [230, "demo"]];
    let rev = 230, bRv = 228, compact = 0;
    const latest = (key) => log.filter((w) => w[1] === key).at(-1)[0];
    for (let i = 0; i < 60; i++) {
      const a = actions[Math.floor(r() * actions.length)];
      const before = lab;
      if (a === "write-demo" || a === "write-other") {
        const key = a.slice(6);
        lab = M.labAct(lab, { type: "write", key });
        if (rev < M.LAB_TOP) log.push([++rev, key]);
      } else if (a === "lease") {
        lab = M.labAct(lab, { type: "lease" });
        if (rev < M.LAB_TOP) log.push([++rev, "bg"]);
      } else if (a === "bUpdate") {
        lab = M.labAct(lab, { type: "bUpdate" });
        if (rev < M.LAB_TOP) {
          const ok = bRv === latest("demo");
          assert.equal(lab.last.result.code, ok ? 200 : 409, `seed ${seed} step ${i}`);
          if (ok) {
            log.push([++rev, "demo"]);
            bRv = rev;
          }
        }
      } else if (a === "bRead") {
        lab = M.labAct(lab, { type: "bRead" });
        bRv = latest("demo");
      } else if (a === "compact") {
        const want = 220 + Math.floor(r() * 50);
        lab = M.labAct(lab, { type: "compact", rev: want });
        const c = Math.min(rev, Math.max(227, compact, want));
        if (c > compact) compact = c;
      } else if (a === "watch") {
        lab = M.labAct(lab, { type: "watch", from: 220 + Math.floor(r() * 50) });
      } else {
        lab = M.labAct(lab, { type: "relist" });
      }
      assert.equal(lab.store.rev, rev, `seed ${seed} step ${i} rev`);
      assert.equal(lab.bRv, bRv, `seed ${seed} step ${i} B`);
      assert.equal(lab.store.compactRev, compact, `seed ${seed} step ${i} compact`);
      assert.ok(lab.store.compactRev >= before.store.compactRev);
      assert.ok(lab.watchFrom >= M.LAB_BASE && lab.watchFrom <= rev);
      // The watch: 410 below the compaction point, else every watched write after its resourceVersion.
      const w = M.watchResult(lab);
      if (lab.watchFrom + 1 < compact) assert.equal(w.code, 410);
      else assert.deepEqual(w.events.map((e) => [e.rv, e.key]), log.filter(([v, k]) => v > lab.watchFrom && k !== "bg"), `seed ${seed} step ${i} watch`);
    }
  }
});

// Random scripts against a shadow log that never compacts.
function rng(seed) {
  return () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
}

test("random scripts: watch, exact list and compaction agree with an uncompacted log", () => {
  for (let seed = 1; seed <= 200; seed++) {
    const r = rng(seed);
    let s = M.empty(100), shadow = M.empty(100);
    const keys = ["demo", "other", "third"];
    for (let i = 0; i < 40; i++) {
      const x = r();
      let op;
      if (x < 0.35) op = { op: "update", key: keys[Math.floor(r() * 3)], v: String(i), rv: r() < 0.5 ? undefined : 100 + Math.floor(r() * (s.rev - 99)) };
      else if (x < 0.5) op = { op: "create", key: keys[Math.floor(r() * 3)], v: String(i) };
      else if (x < 0.6) op = { op: "bg", n: 1 + Math.floor(r() * 3) };
      else if (x < 0.7) op = { op: "compact", rev: Math.max(s.compactRev, 101 + Math.floor(r() * (s.rev - 100))) };
      else if (x < 0.85) op = { op: "watch", from: 100 + Math.floor(r() * (s.rev - 99)) };
      else op = { op: "list", exact: 101 + Math.floor(r() * (s.rev - 100)) };
      if ((op.op === "compact" || op.op === "list") && s.rev <= 100) op = { op: "bg", n: 1 };
      const a = M.apply(s, op);
      const b = op.op === "compact" ? { store: shadow, result: null } : M.apply(shadow, op);
      if (op.op === "watch") {
        if (op.from + 1 < s.compactRev) assert.equal(a.result.code, 410);
        else assert.deepEqual(a.result.events, b.result.events, `seed ${seed} step ${i}`);
      } else if (op.op === "list") {
        if (op.exact < s.compactRev) assert.equal(a.result.code, 410);
        else assert.deepEqual(a.result.items, b.result.items, `seed ${seed} step ${i}`);
      } else if (op.op !== "compact") {
        assert.deepEqual(a.result, b.result, `seed ${seed} step ${i}`);
      }
      // compaction never changes the current state, and revisions only grow
      const st = (x) => [...M.stateAt(x, x.rev)].sort((p, q) => (p[0] < q[0] ? -1 : 1));
      assert.deepEqual(st(a.store), st(b.store));
      assert.ok(a.store.rev >= s.rev);
      s = a.store;
      shadow = b.store;
    }
  }
});

test("render builds the finished figure with two handles and every control disabled", () => {
  const html = view.render({});
  assert.match(html, /<figure class="mw"/);
  assert.equal((html.match(/class="mw-handle /g) || []).length, 2);
  assert.doesNotMatch(html, /tabindex/);
  assert.doesNotMatch(html, /<button(?![^>]*disabled)[^>]*>/);
  assert.equal((html.match(/<rect class="mw-cell /g) || []).length, M.LAB_SPAN);
  assert.equal((html.match(/class="mw-hit"/g) || []).length, 3); // the watch from 227 delivers three events
  assert.doesNotMatch(html, /NaN|undefined/);
  // Live: two focusable sliders, enabled buttons, and a red handle after a 410.
  let lab = M.labInitial();
  assert.equal((view.stripInner(lab, true).match(/role="slider"/g) || []).length, 2);
  assert.doesNotMatch(view.rowsHtml(lab, true), /disabled/);
  lab = M.labAct(M.labAct(lab, { type: "compact", rev: 230 }), { type: "watch", from: 227 });
  assert.match(view.stripInner(lab, true), /mw-h-watch mw-h-bad/);
  assert.match(view.watchHtml(lab), /410 Gone/);
  // At the end of the strip, writes stop.
  for (let i = 0; i < 50; i++) lab = M.labAct(lab, { type: "lease" });
  assert.equal(lab.store.rev, M.LAB_TOP);
  assert.match(view.rowsHtml(lab, true), /name="write-demo" disabled/);
  assert.doesNotMatch(view.stripInner(lab, true) + view.lastHtml(lab) + view.keysHtml(lab), /NaN|undefined/);
});
