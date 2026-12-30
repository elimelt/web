import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { KIB, RATIO } from "../streaming-ratio/model.ts";
import { asked, bar, KERNELS, level, type Kind } from "./model.ts";
import { view } from "./render.ts";

const HERE = "content/systems/performance/microbenchmarks/";
interface Run { kernel: string; threads: number; ws_bytes: number; samples_gbs: number[] }
const runs: Run[] = readFileSync(`${HERE}bandwidth_bench-results.jsonl`, "utf8").trim().split("\n").map((l) => JSON.parse(l));
const median = (v: number[]): number => {
  const s = [...v].sort((a, b) => a - b);
  return s.length % 2 ? s[s.length >> 1] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2;
};
/** Per size: the median of each process, by true size of the arrays. */
function sizes(kernel: string, threads: number): [number, number[]][] {
  const by = new Map<number, number[]>();
  for (const r of runs) if (r.kernel === kernel && r.threads === threads) by.set(r.ws_bytes, [...(by.get(r.ws_bytes) ?? []), median(r.samples_gbs)]);
  return [...by].sort((a, b) => a[0] - b[0]);
}
const near = (got: number, want: number, off: number): void => assert.ok(Math.abs(got - want) <= off, `${got}, not ${want}`);

test("the bars are the recorded runs", () => {
  for (const k of KERNELS)
    for (const t of [1, 2, 3, 4]) {
      const dram = sizes(k.id, t).slice(-5).map(([, v]) => v);
      const [mid, low, high] = asked(k.id, t);
      near(mid * t, median(dram.map(median)), 0.006);
      near(low * t, Math.min(...dram.flat()), 0.006);
      near(high * t, Math.max(...dram.flat()), 0.006);
    }
});

test("the ratio is the recorded runs", () => {
  for (const t of [1, 4] as const) {
    const [nt, plain] = [sizes("copy-nt", t), sizes("copy", t)];
    assert.equal(nt.length, KIB.length);
    nt.forEach(([ws, v], i) => {
      near(ws / 1024 / KIB[i], 1, 0.02);
      near(RATIO[t][i], median(v) / median(plain[i][1]), 0.001);
    });
  }
});

test("four bars are the most that level out, and in two ways", () => {
  const ways: Kind[][] = [["r"], ["f"], ["w"], ["r", "f"], ["r", "w"], ["f", "w"], ["r", "f", "w"]];
  for (const cores of [1, 2, 3, 4]) {
    const four = ways.filter((w) => {
      const n = level(KERNELS.map((k) => bar(k, w, cores).rate)).length;
      assert.ok(n < 5);
      return n === 4;
    });
    assert.deepEqual(four, [["r", "f"], ["r", "f", "w"]]);
  }
  assert.equal(level([0, 0, 0]).length, 0);
});

test("what the note says about the counts", () => {
  const rates = (w: Kind[], cores = 1) => Object.fromEntries(KERNELS.map((k) => [k.id, bar(k, w, cores)]));
  const every = rates(["r", "f", "w"]);
  const reads = rates(["r", "f"]);
  const four = [every.copy, every.triad, every["copy-nt"], every["triad-nt"]].map((b) => b.rate);
  assert.ok(Math.max(...four) / Math.min(...four) < 1.045);
  // The odd one out lies outside the range of every other loop.
  assert.ok(every.read.high < Math.min(every.copy.low, every.triad.low, every["copy-nt"].low, every["triad-nt"].low));
  assert.ok(reads["copy-nt"].high < Math.min(reads.copy.low, reads.triad.low, reads.read.low, reads["triad-nt"].low));
  // Lines read and not yet there, at 163.2 ns a line.
  const waiting = KERNELS.map((k) => (reads[k.id].rate * 163.2) / 64);
  assert.deepEqual(waiting.map(Math.round), [35, 32, 25, 36, 33]);
  // With four cores, the loops that write stay level at 17 to 18 GB/s a core.
  const busy = rates(["r", "f", "w"], 4);
  for (const id of ["copy", "triad", "copy-nt", "triad-nt"]) assert.ok(busy[id].rate > 17 && busy[id].rate < 18.2, id);
  // The table of reads, for one, two and four threads.
  const reading = [1, 2, 4].map((n) => asked("read", n)[0] * n);
  assert.deepEqual(reading.map((v) => (v / reading[0]).toFixed(1)), ["1.0", "2.0", "3.8"]);
  // Four cores against one.
  for (const k of KERNELS) assert.ok((asked(k.id, 4)[0] * 4) / asked(k.id, 1)[0] > 3.65);
  // STREAM's count is the read traffic of a loop with ordinary stores.
  for (const id of ["copy", "triad"]) near(bar(KERNELS.find((k) => k.id === id)!, ["r", "w"], 1).rate, reads[id].rate, 1e-9);
});

test("ticking nothing draws nothing", () => {
  const v = view({ count: [], cores: 1 });
  assert.ok(v.rows.every((r) => r.rate === "0.0" && !r.level));
  assert.equal(v.said, "none level");
});

test("nothing runs off the scale", () => {
  for (const k of KERNELS) for (const c of [1, 2, 3, 4]) assert.ok(bar(k, ["r", "f", "w"], c).high < 24);
});
