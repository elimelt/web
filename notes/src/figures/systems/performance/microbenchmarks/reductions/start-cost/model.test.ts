import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { KIB, ONE, SPAWNED, START, best, firstWin, four, lead, size } from "./model.ts";

const summary = JSON.parse(readFileSync("content/systems/performance/microbenchmarks/reductions_bench-summary.json", "utf8"));
type Cell = { bytes: number; ns_per_elem: number; gbs: number };
const gbs = (v: string, bytes: number): number => summary.cells[v].find((c: Cell) => c.bytes === bytes).gbs;
const near = (got: number, want: number, by = 0.005) => assert.ok(Math.abs(got / want - 1) < by, `${got} is not ${want}`);
const at = (start: number) => size(KIB[firstWin(start)]);

test("the figure's data are the recorded medians", () => {
  KIB.forEach((k, i) => {
    const us = (v: string) => ((k * 1024) / gbs(v, k * 1024)) / 1000;
    near(ONE[i], Math.min(...["naive_scalar", "ilp_scalar", "naive", "ilp", "simd", "ilp_simd", "ilp_avx512", "opt"].map(us)));
    near(SPAWNED[i], us("all_spawn"));
    near(four(START.pool)[i], Math.max(START.pool, us("all_pool")), 0.03);
  });
});

test("moving the start cost gives the runs that created threads, within 17%", () => {
  four(START.create).forEach((t, i) => assert.ok(Math.abs(t / SPAWNED[i] - 1) < 0.17, `${size(KIB[i])}: ${t} and ${SPAWNED[i]}`));
});

test("where threads are faster", () => {
  assert.deepEqual([at(START.pool), at(START.create), at(START.create / 2), at(START.asleep)], ["256 KiB", "4 MiB", "4 MiB", "8 MiB"]);
  assert.deepEqual([at(9), at(9.5), at(70), at(73)], ["2 MiB", "4 MiB", "4 MiB", "8 MiB"]);
  const i = KIB.indexOf(128);
  near(lead(START.pool)[i], 1.03, 0.01);
  near(best(START.pool).times, 7.4, 0.01);
  assert.equal(size(KIB[best(START.pool).at]), "4 MiB");
  // No threads win while one core's whole run is shorter than the start.
  for (let d = 0.3; d < 200; d *= 1.01) assert.ok(ONE[firstWin(d)] > d);
  near(ONE[KIB.indexOf(2048)], 14.3); near(ONE[KIB.indexOf(4096)], 87.1);
  assert.ok(START.create / ONE[KIB.indexOf(2048)] > 4);
});

test("the numbers in the note's tables", () => {
  const { lines_gbs: lines, scale_gbs: scale, clock_ghz, latency_ns } = summary;
  const L1 = [16384, 32768];
  const perCycle = (v: string) => L1.map((b) => gbs(v, b) / 8 / clock_ghz.median);
  const mean = (v: string) => (perCycle(v)[0] + perCycle(v)[1]) / 2;
  near(mean("naive_scalar"), 0.91, 0.01); near(mean("ilp_scalar"), 2.61, 0.01); near(mean("naive"), 3.62, 0.01);
  near(mean("ilp_simd"), 6.2, 0.01); near(mean("opt"), 6.8, 0.01);
  near(perCycle("ilp_avx512")[0], 8.8, 0.01); near(perCycle("ilp_avx512")[1], 11.3, 0.01);
  const flat = [16384, 1 << 20, 1 << 26].map((b) => gbs("naive_scalar", b));
  assert.ok(Math.min(...flat) > 22.4 && Math.max(...flat) < 24);
  const kernels = ["scalar_8_per_line", "scalar_4_per_line", "scalar_2_per_line", "scalar_1_per_line", "ymm_2_per_line", "zmm_1_per_line", "zmm4_1_per_line"];
  assert.deepEqual(kernels.map((k) => lines[k].median.toFixed(1)), ["6.7", "8.1", "11.4", "15.3", "12.5", "16.3", "17.3"]);
  assert.deepEqual(kernels.map((k) => Math.round((lines[k].median / 64) * latency_ns.median)), [12, 15, 21, 28, 23, 30, 32]);
  assert.deepEqual([1, 2, 3, 4].map((t) => scale[`all_pool/${t}`].median.toFixed(1)), ["14.4", "26.0", "39.5", "52.2"]);
  near(scale["all_pool/4"].median / scale["all_pool/1"].median, 3.6, 0.01);
  near(lines.scalar_1_per_line.median / lines.scalar_8_per_line.median, 2.3, 0.01);
  // The last table's 9.8 at 4 MiB: a better loop, times four threads.
  const best4 = Math.max(gbs("opt", 1 << 22), gbs("ilp_avx512", 1 << 22), gbs("ilp_simd", 1 << 22));
  near(best4 / gbs("naive", 1 << 22), 1.3, 0.03); near(gbs("all_pool", 1 << 22) / best4, 7.4, 0.01);
  // Its slowest run with the pool against the fastest on one core.
  const cell = (v: string) => summary.cells[v].find((c: Cell) => c.bytes === 1 << 22);
  const fastest = Math.min(...["naive", "ilp", "simd", "ilp_simd", "ilp_avx512", "opt"].map((v) => cell(v).min));
  near(fastest / cell("all_pool").max, 5.5, 0.01);
});

test("the last table: speed against the loop GCC makes", () => {
  const rows = [1 << 15, 1 << 20, 1 << 22, 1 << 26, 2 ** 31].map((b) =>
    ["opt", "ilp_avx512", "all_pool", "all_spawn"].map((v) => (gbs(v, b) / gbs("naive", b)).toFixed(v === "all_spawn" && b === 1 << 15 ? 3 : 1)));
  const note = readFileSync("content/systems/performance/microbenchmarks/reductions.mdx", "utf8");
  for (const r of rows) assert.ok(note.includes(`| ${r.join(" | ")} |`), r.join(" | "));
});
