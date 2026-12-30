import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { readyOverTime, type Timeline } from "./model.ts";

const DATA = fileURLToPath(new URL("../../../../../../content/systems/kubernetes/overview-experiments/", import.meta.url));
const drawn: Timeline = JSON.parse(readFileSync(new URL("data.json", import.meta.url), "utf8"));
const reduce = (n: number): Timeline => JSON.parse(execFileSync("python3", ["rollout_timeline.py", `cascade-${n}.json`], { cwd: DATA, encoding: "utf8" }));
const steps = (n: number) => JSON.parse(readFileSync(`${DATA}cascade-${n}.json`, "utf8")).steps;

test("the drawing holds run 3", () => assert.deepEqual(drawn, reduce(3)));

test("in every run at least 3 pods are Ready, at most 4 are asked for, and each step follows a Ready pod within 10 ms", () => {
  for (const n of [1, 2, 3]) {
    const t = reduce(n);
    assert.equal(Math.min(...readyOverTime(t).map(([, k]) => k)), 3);
    const size = (set: "old" | "new", ms: number) => t.sizes[set].filter(([at]) => at <= ms).at(-1)?.[1] ?? 0;
    for (const [ms] of [...t.sizes.old, ...t.sizes.new]) assert.ok(size("old", ms) + size("new", ms) <= 4);
    const ready = t.pods.filter((p) => p.set === "new").map((p) => p.ready!);
    t.sizes.old.slice(1).forEach(([ms], i) => assert.ok(ms > ready[i] && ms - ready[i] < 10, `${ms - ready[i]}`));
  }
});

test("the numbers in the text", () => {
  const starts = [1, 2, 3].flatMap((n) => reduce(n).pods.filter((p) => p.set === "new").map((p) => p.ready! - p.created!));
  assert.deepEqual([Math.min(...starts), Math.max(...starts)].map(Math.round), [482, 549]);
  // Six pods exist at once although the limit says four.
  const there = (ms: number) => drawn.pods.filter((p) => (p.created ?? 0) <= ms && p.gone! > ms || (p.gone === null && (p.created ?? 0) <= ms)).length;
  assert.equal(there(1500), 6);
  // How long the status still described the old spec.
  const stale = [1, 2, 3].map((n) => steps(n).find((s: any) => s.phase === "rollout" && s.kind === "Deployment" && s.state.og === 2).t_ms);
  assert.deepEqual(stale, [87.5, 88.6, 15.5]);
  const writes = [1, 2, 3].map((n) => steps(n).filter((s: any) => s.phase === "create").length);
  assert.deepEqual(writes, [28, 27, 27]);
});

test("the printed YAML is the Deployment as recorded right after the change", () => {
  const { state } = steps(3).find((s: any) => s.phase === "rollout");
  const yaml = readFileSync(`${DATA}just-patched.yaml`, "utf8");
  const value = (key: string) => Number(yaml.match(new RegExp(`^ *${key}: (\\d+)`, "m"))![1]);
  assert.deepEqual([value("generation"), value("observedGeneration"), value("updatedReplicas"), value("readyReplicas")], [state.gen, state.og, state.updated, state.ready]);
  assert.deepEqual([...yaml.matchAll(/^  replicas: (\d+)/gm)].map((m) => Number(m[1])), [3, state.replicas]);
});
