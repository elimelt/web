// Checks the MVCC and watch figure's model against two traces recorded on
// etcd 3.7.3 and kube-apiserver v1.38.0 (one API server with the watch cache,
// one on the same etcd with the ConfigMap watch cache disabled), written by
// content/systems/kubernetes/api-server-and-etcd-experiments/cmd/k8sbench
// (`k8sbench trace`), and against an uncompacted shadow log on random scripts.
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

test("the presets' traced steps match trace 1", () => {
  const t = Object.fromEntries(traces[0].map((x) => [x.step, x]));
  const frames = (k) => M.run(M.PRESETS[k]).slice(1);
  const c = frames("compaction");
  const want = [["S1", 0], ["S2", 1], ["S3", 2], ["S4", 3], ["S11", 8], ["S13n", 9], ["S14", 10], ["S15", 11], ["S14w", 12]];
  for (const [step, k] of want) {
    const r = c[k].result, x = t[step];
    if (x.op === "watch") {
      const err = x.events.find((e) => e.type === "ERROR");
      if (err) assert.equal(r.code, err.code, step);
      else assert.deepEqual(evs(r), traceEvs(x), step);
    } else {
      assert.equal(r.code, x.code, step);
      if (x.rv) assert.equal(r.rv, Number(x.rv), step);
    }
  }
  assert.equal(c[6].store.compactRev, t.S9.extra.compact_rev);
  assert.equal(c[5].store.rev, t.S9.extra.compact_rev_key_mod_revision);
  const o = frames("occ");
  assert.equal(o[4].result.code, 409);
  assert.equal(o[4].result.message, t.S5.message);
  const w = frames("watch");
  assert.deepEqual(evs(w[4].result), traceEvs(t.S6));
  assert.deepEqual(evs(w[5].result), traceEvs(t.S7));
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

test("render produces a complete, disabled figure for every preset", () => {
  for (const preset of Object.keys(M.PRESETS)) {
    const html = view.render({ preset });
    assert.match(html, /<figure class="mw"/);
    assert.match(html, /disabled/);
    assert.ok(!/NaN|undefined/.test(html), preset);
    const n = M.PRESETS[preset].steps.length;
    assert.equal((html.match(/<li/g) || []).length, n);
    const frames = M.run(M.PRESETS[preset]);
    for (let k = 0; k < frames.length; k++) {
      const s = view.stripHtml(M.PRESETS[preset], frames, k) + view.headlineHtml(frames, k) + view.keysHtml(frames[k]);
      assert.ok(!/NaN|undefined/.test(s), `${preset} ${k}`);
    }
  }
});
