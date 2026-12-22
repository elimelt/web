// Checks the garbage-collector model against the recorded experiment in
// controllers-experiments: a ReplicaSet owning 100 pods deleted under each
// propagation policy on a v1.38.0 control plane. gc-requests.jsonl holds one
// run per policy with the requests the collector sent, counted by verb, and
// gc.jsonl holds three runs per policy and size with the times at which the
// owner and the pods disappeared.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { load } from "./load.mjs";

const m = await load("components/owner-gc-cascade/model.ts");
const r = await load("components/owner-gc-cascade/render.ts");
const dir = new URL("../../../../content/systems/kubernetes/controllers-experiments/", import.meta.url);
const jsonl = (f) =>
  readFileSync(new URL(f, dir), "utf8")
    .split("\n")
    .filter((l) => l.trim())
    .map((l) => JSON.parse(l));
const requests = jsonl("gc-requests.jsonl");
const runs = jsonl("gc.jsonl");

const simulate = (pods, policy) => m.act(m.newSim(m.replicaSetObjs(pods)), { type: "delete", id: "rs", policy });

// The harness's own requests: its DELETE of the ReplicaSet is in the model (actor "you"); its WATCH is not.
const fromRun = (counts) => Object.fromEntries(Object.entries(counts).filter(([k]) => !k.endsWith("WATCH")));

test("request counts per policy match the recorded run", () => {
  for (const rec of requests) {
    const model = m.requestCounts(simulate(rec.pods, rec.policy));
    const seen = fromRun(rec.podRequests);
    if (rec.policy === "Foreground") {
      // The ReplicaSet is read once per pod (isDangling cannot use the absent-owner cache while
      // the owner exists) and again each time a worker rechecks it. With 20 workers the rechecks
      // overlap in different ways from run to run; one worker gives the fewest.
      const { "rs GET": got, ...rest } = seen;
      const { "rs GET": want, ...modelRest } = model;
      assert.deepEqual(modelRest, rest);
      assert.ok(want >= rec.pods && want <= got && got - want <= rec.pods * 0.05, `rs GET model ${want}, recorded ${got}`);
    } else {
      assert.deepEqual(model, seen, rec.policy);
    }
  }
});

test("pod requests per policy match every recorded run, 100 and 500 pods", () => {
  for (const rec of runs) {
    const model = m.requestCounts(simulate(rec.pods, rec.policy));
    for (const verb of ["GET", "DELETE", "PATCH"]) assert.equal(model[verb] ?? 0, rec.podRequests[verb] ?? 0, `${rec.policy} ${rec.pods} ${verb}`);
    assert.equal(rec.podsDeleted, model.DELETE ?? 0);
    assert.equal(rec.podsRemaining, rec.pods - (model.DELETE ?? 0));
  }
});

test("the owner disappears before, after or with its dependents as recorded", () => {
  for (const rec of runs) {
    const sim = simulate(rec.pods, rec.policy);
    const removed = (id) => sim.log.find((e) => e.verb === "removed" && e.target === id)?.n;
    const owner = removed("rs");
    const pods = Object.keys(sim.objs)
      .filter((id) => id !== "rs")
      .map(removed);
    if (rec.policy === "Background") {
      assert.ok(rec.ownerGoneMs < rec.firstPodGoneMs);
      assert.ok(pods.every((n) => n > owner));
    } else if (rec.policy === "Foreground") {
      assert.ok(rec.lastPodGoneMs < rec.ownerGoneMs);
      assert.ok(pods.every((n) => n < owner));
    } else {
      // Orphan: no pod is deleted, and the owner goes as the last reference is removed.
      assert.equal(rec.firstPodGoneMs, -1);
      assert.ok(Math.abs(rec.orphanedMs - rec.ownerGoneMs) < 10);
      assert.ok(pods.every((n) => n === undefined));
      const lastPatch = Math.max(...sim.log.filter((e) => e.verb === "PATCH" && e.target !== "rs").map((e) => e.n));
      assert.ok(lastPatch < owner);
      assert.ok(Object.values(sim.objs).every((o) => o.id === "rs" || (!o.gone && o.owner === null)));
    }
  }
});

test("a blocking dependent with a finalizer holds a foreground deletion until it is removed; a non-blocking one does not", () => {
  let sim = m.act(m.newSim(), { type: "finalizer", id: "p2" });
  sim = m.act(sim, { type: "delete", id: "d", policy: "Foreground" });
  assert.deepEqual(
    m.stuck(sim).map((s) => [s.id, s.on]),
    [
      ["d", ["r1"]],
      ["r1", ["p2"]],
      ["p2", []],
    ],
  );
  sim = m.act(sim, { type: "finalizer", id: "p2" });
  assert.ok(Object.values(sim.objs).every((o) => o.gone));

  let open = m.act(m.newSim(), { type: "finalizer", id: "p2" });
  open = m.act(open, { type: "block", id: "p2" });
  open = m.act(open, { type: "delete", id: "r1", policy: "Foreground" });
  assert.ok(open.objs.r1.gone, "the ReplicaSet does not wait for a dependent with blockOwnerDeletion=false");
  assert.ok(!open.objs.p2.gone && open.objs.p2.deleting);
});

test("orphaning keeps every dependent and only removes the reference", () => {
  const sim = m.act(m.newSim(), { type: "delete", id: "d", policy: "Orphan" });
  assert.ok(sim.objs.d.gone);
  for (const id of ["r1", "r2", "p1", "p2", "p3"]) assert.ok(!sim.objs[id].gone);
  assert.equal(sim.objs.r1.owner, null);
  assert.equal(sim.objs.p1.owner, "r1");
});

test("render returns the finished figure with its controls disabled", () => {
  const html = r.render();
  assert.match(html, /^<figure class="owner-gc-cascade"/);
  assert.equal((html.match(/<li class="ogc-ev/g) ?? []).length, 18);
  for (const control of html.match(/<(button|input)[^>]*>/g)) assert.match(control, /disabled/, control);
  assert.doesNotMatch(html, /tabindex/);
  assert.match(html, /Left: deploy\/web, rs\/web-5c9\./);
  assert.match(r.render({ preset: "fresh" }), /No requests yet/);
});
