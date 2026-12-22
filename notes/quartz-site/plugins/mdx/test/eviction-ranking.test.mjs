// Checks the eviction-ranking model against an independent Python port of
// the kubelet's rankMemoryPressure, GetContainerOOMScoreAdjust and the
// kernel's oom_badness (eviction-ranking.gen.py, run on 150 random pod sets),
// and the oom_score_adj values against those the kubelet wrote on the lab
// node (resources-and-cgroups-experiments/cgroup-readback.txt).
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { load } from "./load.mjs";

const m = await load("components/eviction-ranking/model.ts");
const r = await load("components/eviction-ranking/render.ts");
const fixture = JSON.parse(readFileSync(new URL("./eviction-ranking.fixture.json", import.meta.url), "utf8"));
const readback = readFileSync(new URL("../../../../content/systems/kubernetes/resources-and-cgroups-experiments/cgroup-readback.txt", import.meta.url), "utf8");

test("QoS, oom_score_adj and badness match the Python port", () => {
  for (const c of fixture.cases) {
    assert.deepEqual(c.pods.map(m.qos), c.qos);
    assert.deepEqual(c.pods.map((p) => m.oomScoreAdj(p, c.capacity)), c.adj);
    assert.deepEqual(c.pods.map((p) => m.badness(p, c.capacity)), c.badness);
  }
});

test("the kubelet's eviction order matches rankMemoryPressure", () => {
  for (const c of fixture.cases) assert.deepEqual(m.kubeletOrder(c.pods), c.kubelet);
});

test("the OOM killer's order matches oom_badness", () => {
  for (const c of fixture.cases) assert.deepEqual(m.kernelOrder(c.pods, c.capacity), c.kernel);
});

test("the two orders disagree on the first victim in some cases, and a Guaranteed pod is never ahead of a pod over its request", () => {
  let differ = 0;
  for (const c of fixture.cases) {
    const k = m.kubeletOrder(c.pods);
    if (k[0] !== m.kernelOrder(c.pods, c.capacity)[0]) differ++;
    const firstG = k.findIndex((i) => m.qos(c.pods[i]) === "Guaranteed");
    const lastOver = k.map((i) => c.pods[i].usage > c.pods[i].request).lastIndexOf(true);
    if (firstG >= 0 && lastOver >= 0) assert.ok(firstG > lastOver);
  }
  assert.ok(differ > 8, `${differ} cases differ`);
});

test("oom_score_adj agrees with the values the kubelet wrote on the lab node", () => {
  const adj = (pod, container) => Number(readback.match(new RegExp(`\\[${pod}\\][\\s\\S]*?container ${container} [^\\n]*oom_score_adj=(-?\\d+)`))[1]);
  // burst: requests 256Mi, limits 512Mi -> Burstable. 985 holds for node capacities in (16000, 17066] MiB, the note's 16 GiB included.
  const burst = { request: 256, limit: 512, usage: 0, priority: 0 };
  assert.equal(adj("burst", "e1ee7a22f0de"), 985);
  for (const cap of [16001, 16384, 17066]) assert.equal(m.oomScoreAdj(burst, cap), 985);
  assert.notEqual(m.oomScoreAdj(burst, 16000), 985);
  // be: no requests or limits -> BestEffort.
  assert.equal(adj("be", "d4004b1a0c8a"), 1000);
  assert.equal(m.oomScoreAdj({ request: 0, limit: 0, usage: 0, priority: 0 }, 16384), 1000);
  // guar: requests = limits. The readback shows 0 because containerd ran with
  // restrict_oom_score_adj (noted in the file), which raises -997 to the runtime's own 0.
  assert.match(readback, /restrict_oom_score_adj[^\n]*-997/);
  assert.equal(adj("guar", "2ef03b4e68ce"), 0);
  assert.equal(m.oomScoreAdj({ request: 128, limit: 128, usage: 0, priority: 0 }, 16384), -997);
});

test("render returns the finished figure with its controls disabled", () => {
  const html = r.render();
  assert.match(html, /^<figure class="eviction-ranking"/);
  assert.equal((html.match(/class="evr-bar"/g) ?? []).length, m.PODS.length);
  assert.equal((html.match(/tabindex="0" role="slider"/g) ?? []).length, m.PODS.length);
  for (const control of html.match(/<(button|input)[^>]*>/g)) assert.match(control, /disabled/, control);
  assert.match(html, /The kubelet would evict batch first; the OOM killer would kill cache first\./);
});
