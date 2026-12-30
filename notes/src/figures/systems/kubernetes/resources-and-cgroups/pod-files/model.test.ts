import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { badness, kubelet, pods } from "../../../../../../content/systems/kubernetes/resources-and-cgroups-experiments/victims.ts";
import * as convert from "../../../../../../content/systems/kubernetes/resources-and-cgroups-experiments/convert.ts";
import { effect, leafId, PODS, quantity, read, Refused, write } from "./model.ts";
import { wordsHtml } from "./render.ts";
import { cut, parse, YamlError } from "./yaml.ts";

const data = (name: string): string => readFileSync(new URL(`../../../../../../content/systems/kubernetes/resources-and-cgroups-experiments/${name}`, import.meta.url), "utf8");
const pod = (text: string) => write(read(text).pod);

test("the conversions agree with the Go functions they are taken from", () => {
  for (const [m, shares, kubeletWeight, runcWeight, quota] of JSON.parse(data("convert-ref.json")) as number[][]) {
    assert.deepEqual([convert.shares(m), convert.podWeight(m), convert.containerWeight(m), convert.cpuMax(m)], [shares, kubeletWeight, runcWeight, m ? `${quota} 100000` : "max 100000"], `${m}m`);
  }
});

test("the values a real kubelet wrote are the values worked out here", () => {
  const log = data("cgroup-readback.txt");
  const specs = {
    burst: `containers:\n- resources: {requests: {cpu: 250m, memory: 256Mi}, limits: {cpu: 1, memory: 512Mi}}`,
    guar: `containers:\n- resources: {limits: {cpu: 500m, memory: 128Mi}}`,
    be: `containers:\n- name: c`,
  };
  for (const [name, spec] of Object.entries(specs)) {
    const part = log.split(`[${name}]`)[1].split("\n[")[0].split("\nkubepods")[0];
    const { pod: resources } = read(spec);
    const w = write(resources);
    const quota = w.pod.files["cpu.max"].split(" ")[0].replace("max", "-1");
    const memory = w.pod.files["memory.max"].replace("max", "9223372036854771712");
    assert.match(part, new RegExp(`pod cpu.shares=${convert.shares(w.reserved.cpu)} cfs_quota_us=${quota} cfs_period_us=100000`));
    assert.match(part, new RegExp(`pod memory.limit_in_bytes=${memory}\\n`));
    assert.match(part, new RegExp(`container \\w+ cpu.shares=${convert.shares(w.reserved.cpu)} cfs_quota_us=${quota}\\n`));
    // The lab node could not lower a score, so -997 was never written there.
    if (name !== "guar") assert.match(part, new RegExp(`memory.limit_in_bytes=${memory} oom_score_adj=${w.containers[0].files.oom_score_adj}(\\n|$)`));
    assert.equal(w.qos, { burst: "Burstable", guar: "Guaranteed", be: "BestEffort" }[name]);
  }
});

test("what the text says about the opening pod", () => {
  const { pod: p, leaves } = read(PODS.opening);
  const e = Object.fromEntries(leaves.map((l) => [leafId(l), effect(p, l)]));
  assert.equal(leaves.length, 8);
  assert.deepEqual(Object.keys(e).filter((k) => !e[k].cgroup.length), ["web.requests.memory", "logger.requests.memory"]);
  assert.deepEqual(e["web.requests.memory"].scores, ["web/oom_score_adj"]);
  const now = write(p);
  assert.equal(now.containers[0].files["cpu.weight"], "35");
  assert.equal(e["web.requests.cpu"].after!.containers[0].files["cpu.weight"], "100");
  assert.deepEqual([now.reserved.cpu, e["web.requests.cpu"].after!.reserved.cpu], [300, 1050]);
  assert.ok(Number(e["logger.requests.cpu"].after!.containers[1].files["cpu.weight"]) > Number(now.containers[1].files["cpu.weight"]));
  const free = e["logger.limits.cpu"].after!;
  assert.equal(free.pod.files["cpu.max"], "max 100000");
  assert.equal(free.containers[0].files["cpu.max"], "100000 100000");
});

test("what the text says about the other pods", () => {
  const g = read(PODS.guaranteed);
  assert.equal(write(g.pod).qos, "Guaranteed");
  for (const l of g.leaves.filter((l) => l.kind === "requests")) {
    const e = effect(g.pod, l);
    assert.deepEqual([e.cgroup, e.scores, e.after!.qos], [[], [], "Guaranteed"]);
    assert.match(wordsHtml(g.pod, write(g.pod), l, e), /no cgroup file changes\. The API server puts the limit/);
  }
  const cap = g.leaves.find((l) => leafId(l) === "web.limits.cpu")!;
  assert.match(wordsHtml(g.pod, write(g.pod), cap, effect(g.pod, cap)), /2 cgroup files change, and the OOM scores\. The pod becomes Burstable, so its cgroup moves\./);
  const s = pod(PODS.shared);
  assert.equal(s.pod.files["cpu.max"], "100000 100000");
  assert.deepEqual(s.reserved, { cpu: 300, memory: 320 * 2 ** 20 });
});

test("the kubelet and the kernel pick different pods", () => {
  assert.deepEqual([...pods].sort(kubelet).map((p) => p.name), ["cache", "db", "web"]);
  assert.deepEqual([...pods].sort((a, b) => badness(b) - badness(a)).map((p) => [p.name, Math.round(badness(p))]), [["db", 1063], ["cache", 1012], ["web", 993]]);
});

test("the API server's defaults and refusals", () => {
  assert.throws(() => pod(`containers:\n- resources: {requests: {cpu: 2}, limits: {cpu: 1}}`), Refused);
  assert.throws(() => pod(`resources: {limits: {cpu: 1}}\ncontainers:\n- resources: {limits: {cpu: 2}}`), Refused);
  assert.throws(() => pod(`resources: {requests: {memory: 1Gi}}\ncontainers:\n- resources: {requests: {memory: 2Gi}}`), Refused);
  // A pod request with no container request to add up comes from the pod's limit.
  assert.equal(pod(`resources: {limits: {cpu: 2}}\ncontainers:\n- name: a`).reserved.cpu, 2000);
  // A pod's unrequested remainder is split between its containers' OOM scores.
  const w = pod(`resources: {requests: {memory: 4Gi}}\ncontainers:\n- resources: {requests: {memory: 1Gi}}\n- resources: {requests: {memory: 1Gi}}`);
  assert.equal(w.containers[0].files.oom_score_adj, String(1000 - 125));
  assert.equal(pod(`containers:\n- resources: {limits: {cpu: 1}}`).qos, "Burstable");
  assert.equal(pod(`containers:\n- resources: {limits: {cpu: 1, memory: 1Gi}}\n- name: other`).qos, "Burstable");
});

test("quantities", () => {
  for (const [text, what, n] of [["250m", "cpu", 250], ["1", "cpu", 1000], ["0.1", "cpu", 100], [".5", "cpu", 500], ["1e-1", "cpu", 100], ["0.0001", "cpu", 1], ["256Mi", "memory", 2 ** 28], ["1.5Gi", "memory", 1.5 * 2 ** 30], ["1G", "memory", 1e9], ["128m", "memory", 1], ["1e3", "memory", 1000]] as const) assert.equal(quantity(text, what), n, text);
  for (const bad of ["", "1 Gi", "abc", "1gi", "--1", "1CPU"]) assert.throws(() => quantity(bad, "cpu"), Refused, bad);
});

test("YAML in the forms people write it", () => {
  const same = [
    `containers:\n- name: a\n  resources:\n    limits:\n      cpu: 1 # one\n      memory: "1Gi"`,
    `spec:\n  containers:\n    - name: a\n      image: x:1\n      resources: { limits: { cpu: '1', memory: 1Gi } }\n`,
    `---\napiVersion: v1\nkind: Pod\nmetadata: {name: p}\nspec:\n  containers:\n  -\n    name: a\n    command: [sh, "-c", "echo {}"]\n    resources:\n      limits: {memory: 1Gi, cpu: 1,}`,
  ].map((t) => pod(t));
  for (const w of same) assert.deepEqual(w, same[0]);
  for (const bad of ["", "containers", "a: {b: 1", "a: 1\n   b: 2", "a:\n\t- b", "a: 1\na: 2", "containers: []", "a: |\n  x", "a: {b: 1}}", "- - -", ": :", "{", "a: *b"]) assert.throws(() => read(bad), YamlError, JSON.stringify(bad));
  // No input may hang or fail in another way.
  const bits = ["a", ":", " ", "\n", "- ", "{", "}", "[", ",", '"', "#", "  ", "containers:", "cpu: 1"];
  let seed = 1;
  for (let i = 0; i < 20000; i++) {
    let text = "";
    for (let k = 0; k < 12; k++) text += bits[(seed = (seed * 48271) % 2147483647) % bits.length];
    try {
      parse(text);
    } catch (e) {
      assert.ok(e instanceof YamlError, `${JSON.stringify(text)}: ${e}`);
    }
  }
});

test("deleting a quantity from the text is deleting it from the pod", () => {
  const block = `containers:\n- name: a\n  resources:\n    requests:\n      cpu: 1\n    limits:\n      cpu: 2\n      memory: 1Gi`;
  for (const text of [...Object.values(PODS), block]) {
    const { pod: p, leaves } = read(text);
    for (const l of leaves) {
      const e = effect(p, l);
      if (e.after) assert.deepEqual(pod(cut(text, l.start, l.end)), e.after, `${leafId(l)} in\n${text}`);
    }
  }
  // And all of them, one after the other.
  let text: string = PODS.opening;
  for (let l = read(text).leaves[0]; l; l = read(text).leaves[0]) text = cut(text, l.start, l.end);
  assert.equal(pod(text).qos, "BestEffort");
});
