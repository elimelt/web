import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";

const HERE = "content/systems/performance/microbenchmarks/";
const works = (cmd: string): boolean => spawnSync(cmd, ["--version"]).status === 0;
const cpu = process.platform === "linux" ? readFileSync("/proc/cpuinfo", "utf8") : "";

test("ledger.py gives the figures' numbers", { skip: !works("python3") }, () => {
  const dir = mkdtempSync(join(tmpdir(), "bw-"));
  execFileSync("python3", [`${HERE}bandwidth-experiments/ledger.py`, join(dir, "l.json")]);
  const got = JSON.parse(readFileSync(join(dir, "l.json"), "utf8"));
  rmSync(dir, { recursive: true });
  const figure = (f: string) => JSON.parse(readFileSync(join(import.meta.dirname, f), "utf8"));
  assert.deepEqual(figure("counts/dram.json"), got.dram);
  assert.deepEqual(figure("streaming-ratio/ratio.json"), got.streaming);
});

test("the timed loops do what the scalar loops do", { skip: !works("gcc") || !cpu.includes("avx512f") }, () => {
  const dir = mkdtempSync(join(tmpdir(), "bw-"));
  const exe = join(dir, "check");
  const flags = ["-O3", "-march=native", "-mprefer-vector-width=512", "-fopenmp", "-fno-tree-loop-distribute-patterns"];
  const built = spawnSync("gcc", [...flags, "-w", `${HERE}bandwidth-experiments/check_kernels.c`, "-o", exe]);
  if (built.status === 0) assert.match(execFileSync(exe, { encoding: "utf8" }), /runs agree/);
  rmSync(dir, { recursive: true });
  assert.equal(built.status, 0, String(built.stderr));
});

test("the page prints the loops that were timed", () => {
  const source = readFileSync(`${HERE}bandwidth_bench.c`, "utf8").split("\n").map((l) => l.trim());
  const printed = readFileSync(`${HERE}bandwidth.mdx`, "utf8").match(/```c\n([^`]*)```/)![1];
  const lines = printed.split("\n").map((l) => l.trim()).filter((l) => l && !l.startsWith("//"));
  assert.equal(lines.length, 4);
  for (const l of lines) assert.ok(source.includes(l), l);
});
