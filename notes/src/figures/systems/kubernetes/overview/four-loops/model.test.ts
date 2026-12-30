import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { WHO, active, apply, deletePod, limits, next, setSpec, settle, sizes, undone, type Records, type Who } from "./model.ts";

const ALL = new Set(WHO);
const without = (...off: Who[]) => new Set(WHO.filter((w) => !off.includes(w)));
const running = (n = 3) => {
  const s = apply(n);
  settle(s, ALL);
  return s;
};
const shape = (s: Records) => ({ sets: s.sets.map((r) => [r.image, r.want, r.ready]).sort(), pods: s.pods.map((p) => [p.image, p.node, p.ready, p.stopping].join()).sort(), seen: s.seen === s.generation, ready: s.ready });
const rng = (seed: number) => () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
const DATA = new URL("../../../../../../content/systems/kubernetes/overview-experiments/", import.meta.url);
const runs = [1, 2, 3].map((n) => JSON.parse(readFileSync(new URL(`cascade-${n}.json`, DATA), "utf8")).steps);
const NAME: Record<Who, string> = { deployment: "deployment-controller", replicaset: "replicaset-controller", scheduler: "scheduler", kubelet: "kubelet" };

test("the opening: with the scheduler off, three pods wait without a node", () => {
  const s = apply();
  settle(s, without("scheduler"));
  assert.deepEqual(s.pods.map((p) => p.node), ["", "", ""]);
  assert.equal(s.ready, 0);
  assert.equal(undone(s, "scheduler").length, 3);
  assert.deepEqual(WHO.filter((w) => undone(s, w).length), ["scheduler"]);
});

test("a rollout of three resizes in the order recorded on a cluster, in all three runs", () => {
  const s = running();
  setSpec(s, { image: "v2" });
  const mine = settle(s, ALL).filter((w) => w.kind === "make" || w.kind === "size").map((w) => [w.at.endsWith("v2") ? "new" : "old", Number(w.did.match(/(\d) replica/)![1])]);
  for (const steps of runs) {
    const rollout = steps.filter((x: any) => x.phase === "rollout" && x.kind === "ReplicaSet" && x.writer === "deployment-controller");
    const recorded = rollout.map((x: any) => [x.name === rollout[0].name ? "new" : "old", x.state.spec]);
    assert.deepEqual(mine, recorded);
  }
});

test("each field has the writer it has in the recordings", () => {
  const FIELD: [string, (a: any, b: any) => boolean, Who][] = [
    ["ReplicaSet", (a, b) => a?.spec !== b.spec, "deployment"],
    ["Deployment", (a, b) => !!a && (a.og !== b.og || a.ready !== b.ready), "deployment"],
    ["Pod", (a) => !a, "replicaset"],
    ["ReplicaSet", (a, b) => !!a && a.ready !== b.ready, "replicaset"],
    ["Pod", (a, b) => !!a && a.node !== b.node, "scheduler"],
    ["Pod", (a, b) => !!a && !a.ready && b.ready, "kubelet"],
  ];
  for (const steps of runs) {
    const last = new Map<string, any>();
    const seen = new Set<number>();
    for (const x of steps) {
      const key = x.kind + x.name;
      FIELD.forEach(([kind, changed, who], i) => {
        if (x.kind !== kind || !changed(last.get(key), x.state)) return;
        assert.equal(x.writer, NAME[who], `${x.kind} ${x.change}`);
        seen.add(i);
      });
      last.set(key, x.state);
    }
    assert.equal(seen.size, FIELD.length);
  }
});

test("without the Deployment controller a deleted pod comes back and a new image does nothing", () => {
  const s = running();
  const on = without("deployment");
  deletePod(s, 2);
  settle(s, on);
  assert.deepEqual(active(s, "v1").map((p) => [p.id, p.ready]), [[1, true], [3, true], [4, true]]);
  setSpec(s, { image: "v2" });
  settle(s, on);
  assert.equal(s.sets.length, 1);
  assert.deepEqual([s.generation, s.seen, s.ready], [2, 1, 3]);
  settle(s, ALL);
  assert.deepEqual([active(s, "v1").length, active(s, "v2").length], [0, 3]);
});

test("without the kubelet a rollout stops with the three old pods Ready", () => {
  const s = running();
  setSpec(s, { image: "v2" });
  settle(s, without("kubelet"));
  assert.equal(active(s, "v1").filter((p) => p.ready).length, 3);
  assert.deepEqual(active(s, "v2").map((p) => [p.node, p.ready]), [["node-1", false]]);
});

test("without the ReplicaSet controller a deleted pod is still counted as ready", () => {
  const s = running();
  deletePod(s, 1);
  settle(s, without("replicaset"));
  assert.equal(s.pods.length, 2);
  assert.equal(s.ready, 3);
});

test("five and back to two while the controller is away: no pod is made for the five", () => {
  const s = running(2);
  settle(s, without("deployment"));
  setSpec(s, { replicas: 5 });
  setSpec(s, { replicas: 2 });
  settle(s, ALL);
  assert.equal(s.created, 2);
  assert.equal(s.seen, 3);
});

const perms = <T>(a: T[]): T[][] => (a.length < 2 ? [a] : a.flatMap((x, i) => perms([...a.slice(0, i), ...a.slice(i + 1)]).map((p) => [x, ...p])));

test("the end does not depend on the order the four are started in", () => {
  for (const change of [{ image: "v2" as const }, { replicas: 5 }, { replicas: 1, image: "v2" as const }]) {
    const ends = new Set<string>();
    for (const order of perms(WHO)) {
      const s = running();
      setSpec(s, change);
      deletePod(s, 2);
      const on = new Set<Who>();
      for (const w of order) {
        on.add(w);
        settle(s, on);
      }
      ends.add(JSON.stringify(shape(s)));
    }
    assert.equal(ends.size, 1);
  }
});

test("20,000 random schedules with stops, edits and deletions all end as asked", () => {
  const r = rng(7);
  for (let k = 0; k < 20000; k++) {
    const s = apply(1 + Math.floor(r() * 5));
    for (let i = 0; i < 40; i++) {
      const x = r();
      if (x < 0.06) setSpec(s, { image: r() < 0.5 ? "v1" : "v2" });
      else if (x < 0.12) setSpec(s, { replicas: 1 + Math.floor(r() * 5) });
      else if (x < 0.16 && s.pods.length) deletePod(s, s.pods[Math.floor(r() * s.pods.length)].id);
      else undone(s, WHO[Math.floor(r() * 4)])[0]?.apply(s);
    }
    settle(s, ALL);
    assert.deepEqual([active(s, s.image).filter((p) => p.ready).length, s.pods.length, s.ready, s.seen], [s.replicas, s.replicas, s.replicas, s.generation]);
  }
});

test("in a rollout alone, any order of steps keeps both limits", () => {
  const r = rng(3);
  for (let k = 0; k < 5000; k++) {
    const n = 1 + Math.floor(r() * 5);
    const { surge, unavailable } = limits(n);
    const s = running(n);
    setSpec(s, { image: "v2" });
    while (next(s, ALL)) {
      undone(s, WHO[Math.floor(r() * 4)])[0]?.apply(s);
      assert.ok(s.sets.reduce((a, x) => a + x.want, 0) <= n + surge);
      assert.ok(s.pods.filter((p) => p.ready && !p.stopping).length >= n - unavailable);
    }
  }
});

test("25% of 3 is one extra and none missing; the pair is never zero and zero", () => {
  assert.deepEqual(limits(3), { surge: 1, unavailable: 0 });
  assert.deepEqual(limits(4), { surge: 1, unavailable: 1 });
  assert.deepEqual(limits(5), { surge: 2, unavailable: 1 });
  assert.deepEqual(limits(3, 0, 0.25), { surge: 0, unavailable: 1 });
});

test("with a surge of three the rollout makes all its pods at once", () => {
  const s = running();
  setSpec(s, { image: "v2" });
  const max = { surge: 3, unavailable: 0 };
  assert.deepEqual(settle(s, ALL, max).filter((w) => w.kind === "make").map((w) => w.did), ["created ReplicaSet web-v2, 3 replicas"]);
});

test("scaling in the middle of a rollout shares the change out, as sync.go does", () => {
  // The example in the Kubernetes documentation: 10 replicas, at most 3 extra and 2 missing, scaled to 15.
  const s = apply(15, "v2");
  s.sets = [
    { image: "v1", want: 8, ready: 8, desired: 10, max: 13, born: 0 },
    { image: "v2", want: 5, ready: 0, desired: 10, max: 13, born: 1 },
  ];
  assert.deepEqual([...sizes(s, { surge: 3, unavailable: 2 }).values()], [11, 7]);
});
