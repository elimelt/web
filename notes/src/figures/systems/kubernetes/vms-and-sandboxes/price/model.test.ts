import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { HIGH, LOW, OPS, added, duration, inWords, place, ratio, time } from "./model.ts";
import { render } from "./render.ts";

const X = new URL("../../../../../../content/systems/kubernetes/vms-and-sandboxes-experiments/", import.meta.url);
const read = (f: string) => readFileSync(new URL(f, X), "utf8");
const mid = (v: number[]) => [...v].sort((a, b) => a - b)[(v.length - 1) / 2];

test("the times are the medians of the recorded runs", () => {
  const all = read("syscalls.jsonl").trim().split("\n").map((l) => JSON.parse(l) as { op: string; run: number; ns: number; runtime: string });
  for (const { id } of OPS) {
    for (const lane of ["runc", "gvisor"] as const) {
      const runs = [0, 1, 2].map((run) => mid(all.filter((r) => r.op === id && r.runtime === lane && r.run === run).map((r) => r.ns)));
      assert.ok(Math.abs(mid(runs) - time(id)[lane]) < 0.06, `${id} ${lane}`);
    }
  }
});

test("the counts of calls are those in bench.c", () => {
  const c = read("bench.c");
  const body = (name: string) => c.slice(c.indexOf(`static void ${name}(`)).split("\n}")[0];
  const from = { getpid: "op_getpid", clock_gettime: "op_clock", read_dev_zero_64B: "op_read_zero", open_read_close_image: "ocr", creat_close_unlink_volume: "op_creat_unlink_vol", mmap_touch_munmap: "op_mmap_touch", tcp_rtt_1B: "op_tcp_rtt", tcp_connect_accept: "op_tcp_connect", write4k_fsync_volume: "wf", write4k_fsync_rootfs: "wf" } as Record<string, string>;
  for (const op of OPS) {
    // wf opens its file only the first time; clock_gettime is answered in the vDSO.
    const text = (op.id === "getpid" ? c.match(/op_getpid\(void\) \{.*\}/)![0] : body(from[op.id])).replace(/if \(fds\[k\] < 0.*\n/, "");
    const n = text.match(/\b(syscall|open|read|close|unlink|mmap|munmap|socket|connect|accept|setsockopt|write|pwrite|fsync)\(/g)?.length ?? 0;
    assert.equal(n, op.calls, op.id);
  }
});

test("the numbers the text states", () => {
  const said = OPS.map((o) => inWords(ratio(o.id)));
  assert.deepEqual(said, ["1.3 times as long", "47 times as long", "36 times as long", "16 times as long", "7.6 times as long", "68 times as long", "14 times as long", "18 times as long", "1.9 times as long", "12 times faster"]);
  assert.equal(added(OPS[1]), "1 call, 3.2\u00a0µs\u00a0more");
  assert.equal(added(OPS[5]), "2 calls, 1 page fault, 143\u00a0µs\u00a0more");
  assert.equal(duration(time("write4k_fsync_volume").gvisor), "102\u00a0µs");
  // What the crossings explain at most: stops times the added price of getpid.
  const crossing = time("getpid").gvisor - time("getpid").runc;
  const share = (id: string) => {
    const op = OPS.find((o) => o.id === id)!;
    return [(op.calls + (op.faults ?? 0)) * crossing, time(op.id).gvisor - time(op.id).runc].map((ns) => Math.round(ns / 1000));
  };
  assert.deepEqual(share("open_read_close_image"), [10, 16]);
  assert.deepEqual(share("tcp_connect_accept"), [19, 113]);
  assert.deepEqual(share("mmap_touch_munmap"), [10, 143]);
});

test("every answer fits on the scale", () => {
  for (const { id } of OPS) assert.ok(Math.log10(ratio(id)) > LOW && Math.log10(ratio(id)) < HIGH, id);
  assert.equal(place(1e-9), 0);
  assert.equal(place(1e9), 1);
  assert.ok(place(1) > 0.3 && place(1) < 0.4);
});

test("every operation is on the page with its result", () => {
  assert.equal(render().match(/class="sp-answer"/g)?.length, OPS.length);
});

test("the printed RuntimeClass is the one that was applied", () => {
  const yaml = read("runtimeclass.yaml");
  const cpu = yaml.match(/cpu: (\S+)/)![1];
  const memory = yaml.match(/memory: (\S+)/)![1];
  assert.ok(read("overhead.txt").includes(JSON.stringify({ cpu, memory })));
  assert.ok(read("overhead.sh").includes(`metadata: {name: ${yaml.match(/name: (\S+)/)![1]}}\nhandler: ${yaml.match(/handler: (\S+)/)![1]}`));
});
