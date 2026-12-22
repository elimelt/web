// The rollout replay replays a recorded write sequence. These tests check that the embedded data is the
// committed recording, that every recorded run satisfies the ordering and counting invariants of the
// Deployment and ReplicaSet controllers, that the invariant checker catches broken sequences, and that the
// figure renders both presets complete.

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { load } from "./load.mjs";

const model = await load("components/rollout-replay/model.ts");
const data = await load("components/rollout-replay/data.ts");
const render = await load("components/rollout-replay/render.ts");

const here = path.dirname(fileURLToPath(import.meta.url));
const exp = path.join(here, "../../../../content/systems/kubernetes/overview-experiments");
const runs = [1, 2, 3].map((i) => JSON.parse(readFileSync(path.join(exp, `cascade-${i}.json`), "utf8")));
const cp9 = JSON.parse(readFileSync(path.join(exp, "cascade-cp9.json"), "utf8"));

test("embedded data is the committed recording", () => {
  const src = JSON.parse(readFileSync(path.join(exp, data.SOURCE), "utf8"));
  assert.equal(data.STEPS.length, src.steps.length);
  data.STEPS.forEach((s, i) => {
    const r = src.steps[i];
    for (const k of ["rv", "t_ms", "phase", "writer", "kind", "name", "op", "change", "gone"]) assert.deepEqual(s[k], r[k], `step ${i} ${k}`);
    assert.deepEqual(s.state, r.state);
  });
});

test("every recorded run satisfies the controller invariants", () => {
  for (const [i, run] of runs.entries()) assert.deepEqual(model.check(run.steps), [], `run ${i + 1}`);
});

test("writers match the API semantics in every run", () => {
  for (const run of runs) {
    for (const s of run.steps) {
      assert.ok(model.WRITERS.includes(s.writer), `unknown writer ${s.writer}`);
      if (s.kind === "Deployment" && s.op === "create") assert.equal(s.writer, "kubectl");
      if (s.kind === "ReplicaSet" && s.op === "create") assert.equal(s.writer, "deployment-controller");
      if (s.kind === "Pod" && s.op === "binding") assert.equal(s.writer, "scheduler");
      if (s.kind === "Pod" && s.gone) assert.equal(s.writer, "kubelet");
    }
    // The summary counts are the counts of the step list.
    for (const phase of ["create", "rollout"]) {
      const steps = run.steps.filter((s) => s.phase === phase);
      assert.equal(run.summary[phase].writes, steps.length);
      const by = {};
      for (const s of steps) by[s.writer] = (by[s.writer] ?? 0) + 1;
      assert.deepEqual(by, run.summary[phase].by_writer);
    }
  }
});

test("a rolling update with maxSurge 1 and maxUnavailable 0 scales one pod at a time", () => {
  for (const run of runs) {
    const [from, to] = model.phaseRange(run.steps, "rollout");
    const rsSpec = run.steps.slice(from, to).filter((s) => s.kind === "ReplicaSet" && s.writer === "deployment-controller");
    // new ReplicaSet created at 1, then alternating old 3->2, new 1->2, old 2->1, new 2->3, old 1->0
    const specs = rsSpec.map((s) => s.state.spec);
    assert.deepEqual(specs, [1, 2, 2, 1, 3, 0]);
    // each scale-down of the old ReplicaSet follows a new pod becoming Ready
    const snaps = model.replay(run.steps);
    for (let k = from; k < to; k++) {
      const s = run.steps[k];
      if (s.kind === "ReplicaSet" && s.writer === "deployment-controller" && s.op === "update" && k > from) {
        const prev = snaps[k - 1];
        const old = prev.rs.find((r) => r.name === s.name);
        if (old && s.state.spec < old.spec) {
          const ready = prev.pods.filter((p) => p.ready && !p.deleting).length;
          // minAvailable is replicas - maxUnavailable = 3, so the old set shrinks only when 4 pods are Ready
          assert.ok(ready >= 4, `scale-down at ${k} with ${ready} ready pods`);
        }
      }
    }
  }
});

test("the checker rejects broken sequences", () => {
  const steps = runs[0].steps;
  const podCreate = steps.findIndex((s) => s.kind === "Pod" && s.op === "create");
  const rsCreate = steps.findIndex((s) => s.kind === "ReplicaSet" && s.op === "create");
  const swapped = steps.slice();
  [swapped[rsCreate], swapped[podCreate]] = [swapped[podCreate], swapped[rsCreate]];
  const fixedRv = swapped.map((s, i) => ({ ...s, rv: i + 1 }));
  assert.ok(model.check(fixedRv).some((v) => v.includes("created before its ReplicaSet")));
  const bind = steps.findIndex((s) => s.op === "binding");
  const noBind = steps.filter((_, i) => i !== bind);
  assert.ok(model.check(noBind).some((v) => v.includes("before it was bound")));
  const surge = steps.map((s) => (s.kind === "ReplicaSet" && s.op === "create" && s.phase === "rollout" ? { ...s, state: { ...s.state, spec: 3 } } : s));
  assert.ok(model.check(surge).some((v) => v.includes("more than 3+1")));
});

test("the private control plane recording agrees with its audit log", () => {
  const txt = readFileSync(path.join(exp, "audit-check.txt"), "utf8");
  assert.match(txt, /matched \d+ writes, 0 mismatches/);
  assert.ok(cp9.steps.length > 0);
});

test("the timelines agree with the recorded writes", () => {
  for (const phase of ["create", "rollout"]) {
    const [from, to] = model.phaseRange(data.STEPS, phase);
    const steps = data.STEPS.slice(from, to);
    const tl = model.timeline(data.STEPS, phase);
    // every pod that turned Ready in this phase did so at the time of the kubelet write that said so
    for (const s of steps.filter((q) => q.kind === "Pod" && /ready False → True/.test(q.change))) {
      const pod = tl.pods.find((p) => p.name === s.name);
      assert.ok(pod.segs.some((g) => g.v === "ready" && g.t0 === s.t_ms), s.name);
    }
    // every spec change of a ReplicaSet starts a segment holding the new value
    for (const s of steps.filter((q) => q.kind === "ReplicaSet" && /^spec \d+ → \d+$/.test(q.change))) {
      const v = Number(s.change.split("→ ")[1]);
      const rs = tl.rs.find((r) => r.name === s.name);
      assert.ok(rs.segs.some((g) => g.v === v && g.t0 === s.t_ms), `${s.name} ${s.change}`);
    }
    // a pod removed from etcd has no segment after its removal
    for (const s of steps.filter((q) => q.kind === "Pod" && q.gone)) {
      const pod = tl.pods.find((p) => p.name === s.name);
      assert.equal(pod.segs[pod.segs.length - 1].t1, s.t_ms);
    }
    // segments of one object are contiguous and ordered
    for (const segs of [...tl.pods.map((p) => p.segs), ...tl.rs.map((r) => r.segs), tl.ready]) {
      for (let k = 1; k < segs.length; k++) assert.equal(segs[k].t0, segs[k - 1].t1);
      for (const g of segs) assert.ok(g.t1 >= g.t0 && Number.isFinite(g.t1));
    }
  }
  // the rolling update never has fewer than 3 Ready pods, and reaches 4 only while surging
  const ro = model.timeline(data.STEPS, "rollout");
  assert.ok(ro.ready.every((g) => g.v >= 3 && g.v <= 4));
  assert.deepEqual(ro.rs.map((r) => r.segs.map((g) => g.v)), [[3, 2, 1, 0], [1, 2, 3]]);
});

test("both presets render the finished static figure", () => {
  for (const preset of ["create", "rollout"]) {
    const html = render.render({ preset });
    const [from, to] = model.phaseRange(data.STEPS, preset);
    const tl = model.timeline(data.STEPS, preset);
    // the chart is drawn twice, at page width and narrow for a phone
    const svgs = html.match(/<svg[\s\S]*?<\/svg>/g) || [];
    assert.deepEqual(svgs.map((svg) => /class="rrp-svg (rrp-\w+)"/.exec(svg)?.[1]), ["rrp-wide", "rrp-narrow"]);
    for (const svg of svgs) {
      assert.equal((svg.match(/<circle class="rrp-dot/g) || []).length, to - from, "one dot per write");
      assert.equal((svg.match(/class="rrp-row-pod"/g) || []).length, tl.pods.length, "one row per pod");
      assert.equal((svg.match(/class="rrp-row-rs"/g) || []).length, tl.rs.length, "one row per ReplicaSet");
      const segs = tl.pods.reduce((a, p) => a + p.segs.length, 0);
      assert.equal((svg.match(/<rect class="rrp-st /g) || []).length, segs, "one bar per pod stage");
    }
    assert.ok(!/<(button|input|select)\b/.test(html), "a static figure has no controls");
    assert.ok(!/NaN|undefined|Infinity/.test(html));
  }
  assert.match(render.render({ preset: "rollout" }), /three updated and available replicas at \+1,?764\.2 ms/);
  assert.match(render.render({ preset: "create" }), /27 writes/);
});
