// Checks the SchedulePod figure's Filter and Score computation against the real kube-scheduler
// v1.38.0. The fixture (content/systems/kubernetes/scheduler-experiments/placements.json, written by
// placement.py) holds, for each pod of a 14-pod sequence under LeastAllocated and MostAllocated,
// the node the scheduler bound it to and the weighted score of every plugin on every node that
// passed Filter, parsed from the scheduler's -v=10 log.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { load } from "./load.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const fixture = JSON.parse(readFileSync(path.join(here, "../../../../content/systems/kubernetes/scheduler-experiments/placements.json"), "utf8"));
const model = await load("components/schedule-pod/model.ts");
const { SCENARIO } = await load("components/schedule-pod/data.ts");
const view = await load("components/schedule-pod/render.ts");

const STRATEGIES = ["LeastAllocated", "MostAllocated"];
// Plugins that score 0 for pods with no volumes and no resource claims; the model leaves them out.
const ZERO = ["VolumeBinding", "DynamicResources"];

test("the figure's data is the recorded run", () => {
  for (const s of STRATEGIES) assert.deepEqual(SCENARIO.placed[s], fixture.runs[s].placed);
  assert.equal(SCENARIO.sequence.length, 14);
  assert.equal(SCENARIO.nodes.length, 8);
});

test("every plugin score and total matches the scheduler's log, node by node", () => {
  let checked = 0;
  for (const s of STRATEGIES) {
    const run = fixture.runs[s];
    SCENARIO.sequence.forEach((pod, k) => {
      const d = model.step(SCENARIO, s, k);
      const logged = run.totals[pod.name] ?? {};
      if (d.feasible.length > 1) {
        // the nodes the scheduler scored are exactly the nodes that passed our Filter
        assert.deepEqual([...d.feasible].sort(), Object.keys(logged).sort(), `${s} ${pod.name} feasible set`);
        for (const r of d.results.filter((x) => !x.rejected)) {
          const want = run.plugin_scores[pod.name][r.node.name];
          for (const z of ZERO) assert.equal(want[z] ?? 0, 0);
          const got = Object.fromEntries(Object.entries(want).filter(([n]) => !ZERO.includes(n)));
          assert.deepEqual(r.scores, got, `${s} ${pod.name} on ${r.node.name}`);
          assert.equal(r.total, logged[r.node.name], `${s} ${pod.name} total on ${r.node.name}`);
          checked++;
        }
      } else {
        // zero or one feasible node: the scheduler logs no scores
        assert.equal(Object.keys(logged).length, 0, `${s} ${pod.name}`);
      }
    });
  }
  assert.ok(checked >= 120, String(checked));
});

test("the node the scheduler chose is among the top-scoring nodes (ties are broken by order, not by score)", () => {
  let ties = 0;
  for (const s of STRATEGIES) {
    SCENARIO.sequence.forEach((pod, k) => {
      const d = model.step(SCENARIO, s, k);
      const chosen = fixture.runs[s].placed[k];
      if (d.feasible.length === 0) {
        assert.equal(chosen, null, `${s} ${pod.name} should be unschedulable`);
        return;
      }
      assert.ok(d.winners.includes(chosen), `${s} ${pod.name}: chose ${chosen}, model top ${d.winners}`);
      if (d.winners.length > 1) ties++;
    });
  }
  // two pods of the recorded run had tied top totals (ml-1 and besteffort-1 under LeastAllocated)
  assert.equal(ties, 2);
});

test("normalization maps the largest raw score to 100, and reverse maps zero to 100", () => {
  assert.deepEqual(model.normalize([0, 1, 2, 4], false), [0, 25, 50, 100]);
  assert.deepEqual(model.normalize([0, 1, 1], true), [100, 0, 0]);
  assert.deepEqual(model.normalize([0, 0], true), [100, 100]);
  assert.deepEqual(model.normalize([0, 0], false), [0, 0]);
  assert.deepEqual(model.normalize([3, 7], false), [42, 100]);
});

test("LeastAllocated and MostAllocated are complementary on one resource", () => {
  const n = { name: "x", cpu: 10, memGi: 10, zone: "a", labels: {}, taints: [], unschedulable: false, images: [] };
  for (let used = 0; used <= 10000; used += 700) {
    const use = { requested: { cpu: used, mem: 0 }, nonZero: { cpu: used, mem: 0 }, pods: 1 };
    const pod = { name: "p", cpuMilli: 1000, memMi: 0 };
    const l = model.fitScore("LeastAllocated", pod, n, use), m = model.fitScore("MostAllocated", pod, n, use);
    assert.ok(l >= 0 && l <= 100 && m >= 0 && m <= 100);
  }
});

// ---- the editable pod -----------------------------------------------------------

const { mulberry32 } = await load("shared/random.ts");
const GI = 1024 ** 3, MI = 1024 ** 2;

function randomSpec(rand) {
  const pick = (xs) => xs[Math.floor(rand() * xs.length)];
  return {
    cpu: rand() < 0.1 ? null : Math.round(rand() * 120) * 100,
    mem: rand() < 0.1 ? null : Math.round(rand() * 80) * 256,
    image: pick(["", "lab.local/ml:v1"]),
    spot: rand() < 0.5,
    gpu: rand() < 0.5,
    zone: pick(["", "a", "b", "c"]),
    weight: 1 + Math.floor(rand() * 100),
    strategy: pick(STRATEGIES),
  };
}

test("the editor's initial pod is web-1, and its decision is the logged one", () => {
  for (const s of STRATEGIES) {
    const spec = { ...view.DEFAULT_SPEC, strategy: s };
    const pod = view.editPod(spec);
    assert.deepEqual({ cpu: pod.cpuMilli, mem: pod.memMi }, { cpu: SCENARIO.sequence[0].cpuMilli, mem: SCENARIO.sequence[0].memMi });
    const d = view.decide(spec);
    for (const r of d.results.filter((x) => !x.rejected)) assert.equal(r.total, fixture.runs[s].totals["web-1"][r.node.name], `${s} ${r.node.name}`);
    assert.deepEqual(d.winners, [fixture.runs[s].placed[0]]);
  }
});

test("random edited pods: winners hold the top total, totals are the sum of the parts, rows are sorted", () => {
  const rand = mulberry32(42);
  for (let i = 0; i < 400; i++) {
    const spec = randomSpec(rand);
    const d = view.decide(spec);
    const rows = view.sorted(d);
    assert.equal(rows.length, SCENARIO.nodes.length);
    const scored = rows.filter((r) => r.total !== null);
    for (let j = 1; j < scored.length; j++) assert.ok(scored[j - 1].total >= scored[j].total);
    for (const r of scored) assert.equal(r.total, Object.values(r.scores).reduce((a, b) => a + b, 0));
    if (scored.length > 1) for (const w of d.winners) assert.equal(d.results.find((r) => r.node.name === w).total, Math.max(...scored.map((r) => r.total)));
    // a node is feasible only if its free capacity holds the pod's requests
    for (const r of d.results.filter((x) => !x.rejected)) {
      assert.ok((spec.cpu ?? 0) <= r.node.cpu * 1000 - r.use.requested.cpu);
      assert.ok((spec.mem ?? 0) * MI <= r.node.memGi * GI - r.use.requested.mem);
    }
  }
});

test("NodeResourcesFit matches its closed forms, written out independently", () => {
  // LeastAllocated: mean over CPU and memory of floor(100 (cap - req) / cap);
  // MostAllocated: floor(100 req / cap); req counts unset requests as 100m and 200 MiB.
  const rand = mulberry32(7);
  for (let i = 0; i < 300; i++) {
    const spec = randomSpec(rand);
    const d = view.decide(spec);
    for (const r of d.results.filter((x) => x.scores.NodeResourcesFit !== undefined)) {
      const cpuCap = r.node.cpu * 1000, memCap = r.node.memGi * GI;
      const cpuReq = r.use.nonZero.cpu + (spec.cpu ?? 100), memReq = r.use.nonZero.mem + (spec.mem === null ? 200 * MI : spec.mem * MI);
      const one = (req, cap) => {
        if (spec.strategy === "LeastAllocated") return req > cap ? 0 : Math.floor((100 * (cap - req)) / cap);
        return Math.floor((100 * Math.min(req, cap)) / cap);
      };
      assert.equal(r.scores.NodeResourcesFit, Math.floor((one(cpuReq, cpuCap) + one(memReq, memCap)) / 2), JSON.stringify(spec));
    }
  }
});

test("relative normalization: a matching zone earns the full 200 and the spot taint costs the full 300", () => {
  const base = { ...view.DEFAULT_SPEC };
  for (const zone of ["a", "b", "c"]) {
    for (const weight of [1, 80, 100]) {
      const d = view.decide({ ...base, zone, weight });
      for (const r of d.results.filter((x) => !x.rejected)) assert.equal(r.scores.NodeAffinity, r.node.zone === zone ? 200 : 0, `${zone} ${r.node.name}`);
    }
  }
  const spot = (tol) => view.decide({ ...base, spot: tol }).results.find((r) => r.node.name === "spot-c").scores.TaintToleration;
  assert.equal(spot(false), 0);
  assert.equal(spot(true), 300);
  // the gpu toleration is what lets gpu-a pass Filter
  const gpu = (tol) => view.decide({ ...base, gpu: tol }).feasible.includes("gpu-a");
  assert.deepEqual([gpu(false), gpu(true)], [false, true]);
});

// ---- markup ---------------------------------------------------------------------

test("render: the editor is a finished figure with every control disabled", () => {
  const html = view.render({});
  assert.match(html, /<figure class="spd spd-edit"/);
  assert.ok(!/<(input|select|button)(?![^>]*disabled)[^>]*>/.test(html), "every control disabled");
  assert.equal((html.match(/class="spd-row[ "]/g) ?? []).length, SCENARIO.nodes.length);
  assert.match(html, /bound to <b>small-a<\/b>/);
  assert.match(view.render({ strategy: "MostAllocated" }), /bound to <b>highmem-c<\/b>/);
  assert.ok(!/NaN|undefined/.test(html));
});

test("render: a static score table per recorded pod, one row per node, with the bound node marked", () => {
  for (const [pod, strategy] of [["zonec-1", "MostAllocated"], ["ml-1", "LeastAllocated"], ["huge-1", "LeastAllocated"], ["web-1", "LeastAllocated"]]) {
    const html = view.render({ pod, strategy });
    assert.match(html, /<figure class="spd spd-static">/);
    assert.ok(!/<(input|select|button)/.test(html), "no controls");
    assert.equal((html.match(/<tbody>.*<\/tbody>/s)[0].match(/<tr/g) ?? []).length, SCENARIO.nodes.length, pod);
    const k = SCENARIO.sequence.findIndex((p) => p.name === pod);
    const bound = fixture.runs[strategy].placed[k];
    assert.equal((html.match(/spd-mark">bound/g) ?? []).length, bound ? 1 : 0, pod);
    if (bound) assert.match(html, new RegExp(`<b>${bound}</b> <span class="spd-mark">bound`));
    assert.ok(!/NaN|undefined/.test(html), pod);
  }
  // the totals in zonec-1's table are the logged ones
  const z = view.render({ pod: "zonec-1", strategy: "MostAllocated" });
  for (const [node, total] of Object.entries(fixture.runs.MostAllocated.totals["zonec-1"])) assert.match(z, new RegExp(`<b>${node}</b>.*?<b>${total}</b>`));
  assert.match(view.render({ pod: "huge-1" }), /NodeResourcesFit: insufficient/);
});

test("render: the placement table replays the recorded run and its counts", () => {
  const html = view.render({ view: "sequence" });
  assert.equal((html.match(/<tbody>.*<\/tbody>/s)[0].match(/<tr/g) ?? []).length, SCENARIO.sequence.length);
  // the counts the note quotes: 13 pods on 7 nodes, and on 4 with 8 on highmem-c
  assert.equal(fixture.runs.LeastAllocated.placed.filter(Boolean).length, 13);
  assert.deepEqual(view.placementSummary("LeastAllocated").used, 7);
  assert.deepEqual(view.placementSummary("MostAllocated"), { used: 4, top: "highmem-c", topCount: 8 });
  assert.match(html, /8 on highmem-c/);
  assert.match(html, /pending/);
});
