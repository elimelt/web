import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { GAPS, LINES, asked, total } from "./model.ts";

const data = new URL("../../../../../../content/systems/kubernetes/kubelet-and-runtimes-experiments/data/", import.meta.url);
const text = (name: string) => readFileSync(new URL(name, data), "utf8").split("\n");
const pod = text("pod-run1.jsonl").filter(Boolean).map((l) => {
  // the nanosecond stamps don't fit a double: keep the last digits
  return JSON.parse(l.replace(/:(\d{19})/g, ':"$1"')) as Record<string, string>;
}).find((p) => p.name === "p5-r1-02")!;
const t0 = BigInt(pod.t_create_req);
const since = (ns: bigint) => Number(ns - t0) / 1e6;

const klog = (l: string) => BigInt(Date.UTC(2026, +l.slice(1, 3) - 1, +l.slice(3, 5), +l.slice(6, 8), +l.slice(9, 11), +l.slice(12, 14))) * 1000000n + BigInt(l.slice(15, 21)) * 1000n;
const clog = (l: string) => {
  const m = l.match(/^time="(.{19})\.(\d+)Z"/)!;
  return BigInt(Date.parse(m[1] + "Z")) * 1000000n + BigInt((m[2] + "000000000").slice(0, 9));
};

const raw: { at: number; line: string }[] = [
  ...text("kubelet-p5.txt").filter(Boolean).map((line) => ({ at: since(klog(line)), line })),
  ...text("containerd-p5.txt").filter(Boolean).map((line) => ({ at: since(clog(line)), line })),
].filter((r) => r.at > -1 && r.at < 500 && [pod.name, pod.pod_uid, pod.sandbox_id, pod.container_id].some((id) => r.line.includes(id)));

test("each log line of the figure is in the recorded logs at that time", () => {
  for (const l of LINES) {
    if (l.who === "client") continue;
    const words = l.text.split(" ").filter((w) => !/^(id|sandbox|container)$/.test(w));
    const hit = raw.find((r) => Math.abs(r.at - l.at) < 0.06 && words.every((w) => r.line.includes(w)));
    assert.ok(hit, `${l.at} ${l.text}`);
  }
  assert.ok(Math.abs(since(BigInt(pod.w_running)) - LINES.at(-1)!.at) < 0.06);
});

test("no recorded line inside a gap is left out", () => {
  for (const r of raw) {
    // the sandbox's own ContainerStarted follows the container's within 0.2 ms
    assert.ok(LINES.some((l) => Math.abs(l.at - r.at) < 0.3), `${r.at} ${r.line.slice(0, 90)}`);
  }
});

test("every long gap has an answer, and the sums are the ones in the text", () => {
  assert.deepEqual(asked(), Object.keys(GAPS).map(Number));
  assert.equal(Math.round(total("waiting")), 306);
  assert.equal(Math.round(total("work")), 145);
});
