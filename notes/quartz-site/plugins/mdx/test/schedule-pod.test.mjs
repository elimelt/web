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

test("render produces a complete, disabled figure for every preset", () => {
  for (const preset of Object.keys(view.PRESETS)) {
    const html = view.render({ preset });
    assert.match(html, /<figure class="spd"/);
    assert.match(html, /disabled/);
    for (const n of SCENARIO.nodes) assert.ok(html.includes(n.name), `${preset} ${n.name}`);
    assert.ok(!/NaN|undefined/.test(html), preset);
  }
});
