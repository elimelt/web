import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { ARRIVAL, HUGE, NODES, PODS, RECORDED, TOTALS, before, decide, fits, free, freeCpu, hugeAt, message, nodesUsed, normalize, refusals, run, victims, type Marks, type Places, type Strategy } from "./model.ts";

const file = (name: string) => JSON.parse(readFileSync(new URL(`../../../../../../content/systems/kubernetes/scheduler-experiments/${name}`, import.meta.url), "utf8"));
const log = file("placements.json");
const STRATEGIES: Strategy[] = ["LeastAllocated", "MostAllocated"];
const PLUGIN: Record<string, keyof Marks> = { TaintToleration: "taint", NodeAffinity: "affinity", NodeResourcesFit: "room", NodeResourcesBalancedAllocation: "balance", ImageLocality: "image" };

test("the figure's data is the recorded run", () => {
  for (const s of STRATEGIES) {
    assert.deepEqual(RECORDED[s], log.runs[s].placed);
    assert.deepEqual(TOTALS[s], log.runs[s].totals);
  }
});

test("every mark the real scheduler logged comes out the same", () => {
  let scores = 0;
  for (const s of STRATEGIES)
    for (const k of ARRIVAL) {
      const d = decide(PODS[k], before(RECORDED[s], ARRIVAL, k), s);
      const logged = log.runs[s].plugin_scores[PODS[k].name] ?? {};
      if (d.feasible.length < 2) {
        assert.equal(Object.keys(logged).length, 0);
        assert.equal(d.winners[0] ?? null, RECORDED[s][k]);
        continue;
      }
      assert.deepEqual([...d.feasible].sort(), Object.keys(logged).sort());
      for (const [name, plugins] of Object.entries<Record<string, number>>(logged)) {
        for (const [plugin, score] of Object.entries(plugins)) {
          // VolumeBinding and DynamicResources: these pods have no volumes or devices.
          assert.equal(PLUGIN[plugin] ? d.marks[name][PLUGIN[plugin]] : 0, score, `${s} ${PODS[k].name} ${name} ${plugin}`);
          if (PLUGIN[plugin]) scores++;
        }
        assert.equal(d.marks[name].total, TOTALS[s][PODS[k].name][name]);
      }
      assert.ok(d.winners.includes(RECORDED[s][k]!));
    }
  assert.equal(scores, 546);
});

test("run() in arrival order is the recorded run", () => {
  for (const s of STRATEGIES) assert.deepEqual(run(ARRIVAL, s), RECORDED[s]);
});

test("what the text says about the recorded runs", () => {
  for (const s of STRATEGIES) {
    assert.deepEqual(PODS.filter((_, i) => !RECORDED[s][i]).map((p) => p.name), ["huge-1"]);
    assert.equal(freeCpu(before(RECORDED[s], ARRIVAL, HUGE)), 24000);
  }
  assert.equal(nodesUsed(RECORDED.LeastAllocated), 7);
  assert.equal(nodesUsed(RECORDED.MostAllocated), 4);
  assert.equal(message(PODS[HUGE], before(RECORDED.LeastAllocated, ARRIVAL, HUGE)), "0/8 nodes are available: 1 node(s) had untolerated taint(s), 1 node(s) were unschedulable, 4 Insufficient memory, 6 Insufficient cpu.");
  // Only large-b could ever take huge-1, and batch-1 is the pod that closed it.
  assert.deepEqual(fits(PODS[HUGE], []).map((n) => n.name), ["large-b"]);
  const left = ARRIVAL.map((k) => free("large-b", before(RECORDED.LeastAllocated, ARRIVAL, k)).cpu);
  assert.deepEqual(left.slice(0, 8), [12000, 12000, 12000, 11500, 10500, 10500, 8500, 2500]);
});

test("huge-1 fits up to sixth place when spreading, seventh when packing", () => {
  const ok = (s: Strategy) => ARRIVAL.map((_, i) => run(hugeAt(i + 1), s).every(Boolean));
  assert.deepEqual(ok("LeastAllocated"), ARRIVAL.map((i) => i < 6));
  assert.deepEqual(ok("MostAllocated"), ARRIVAL.map((i) => i < 7));
});

test("with a higher priority huge-1 evicts batch-1 and big-1", () => {
  const now = before(RECORDED.LeastAllocated, ARRIVAL, HUGE);
  const out = Object.fromEntries(NODES.map((n) => [n.name, victims(PODS[HUGE], n.name, now)?.map((i) => PODS[i].name) ?? null]));
  assert.deepEqual(out["large-b"], ["batch-1", "big-1"]);
  assert.equal(Object.values(out).filter(Boolean).length, 1);
});

test("a taint that every node has costs nothing", () => {
  assert.deepEqual(normalize([1, 0, 0], true), [0, 100, 100]);
  const all = normalize([1, 1, 1], true);
  assert.equal(new Set(all).size, 1);
});

test("a full placement exists, checked without the model", () => {
  const { example } = file("orders.json");
  const places: Places = PODS.map((p) => example[p.name]);
  const room = Object.fromEntries(log.nodes.map((n: { name: string; cpu: number; memGi: number }) => [n.name, [n.cpu * 1000, n.memGi * 1024]]));
  for (const e of log.existing) { room[e.node][0] -= e.cpuMilli; room[e.node][1] -= e.memGi * 1024; }
  log.sequence.forEach((p: { cpuMilli: number; memMi: number }, i: number) => { room[places[i]!][0] -= p.cpuMilli ?? 0; room[places[i]!][1] -= p.memMi ?? 0; });
  assert.ok(Object.values(room as Record<string, number[]>).every(([c, m]) => c >= 0 && m >= 0));
  assert.equal(places[8], "gpu-a");
  assert.ok(!places.includes("cordoned-b"));
  PODS.forEach((p, i) => assert.equal(refusals(p, NODES.find((n) => n.name === places[i])!, places.map((x, j) => (j === i ? undefined : x))).length, 0));
});
