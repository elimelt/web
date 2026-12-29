import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { ORDER, render, series, type Results } from "./render.ts";

const r = JSON.parse(readFileSync("content/hardware/computer-architecture/branch-prediction-lab/results.json", "utf8")) as Results;
const at = (program: string, predictor: string, entries: number) => {
  const c = r.configs.find((x) => x.predictor === predictor && x.entries === entries)!;
  const m = c.programs[program].mpki;
  return (m[0] + m[1] + m[2]) / 3;
};

test("all seven programs are drawn, inside the axes", () => {
  assert.deepEqual([...ORDER].sort(), Object.keys(r.programs).sort());
  for (const p of ORDER) for (const f of ["bimodal", "gshare", "tage"]) for (const s of series(r, p, f)) assert.ok(s.mpki < 32 && s.bytes >= 16 && s.bytes <= 32768, `${p} ${f}`);
  assert.ok(!render(r).includes("NaN"));
});

test("the text's numbers", () => {
  const two = (x: number) => x.toFixed(2);
  assert.equal(two(at("python", "gshare", 4096)), "13.72");
  assert.equal(two(at("python", "bimodal", 4096)), "11.33");
  assert.equal(two(at("python", "tage", 0)), "6.84");
  // On python gshare passes the plain counters only at the largest size.
  for (const n of [1024, 4096, 16384, 32768]) assert.ok(at("python", "gshare", n) > at("python", "bimodal", n));
  assert.ok(at("python", "gshare", 65536) < at("python", "bimodal", 65536));
  assert.equal(two(at("python", "gshare", 32768)), "10.32");
  // Drawn from the most busy branches to the fewest, as the text counts them.
  const busy = ORDER.map((p) => r.programs[p].static_for_99pct);
  assert.deepEqual(busy, [3760, 1279, 346, 168, 56, 10, 8]);
  for (const p of ["bzip2", "sort"]) for (let n = 64; n <= 65536; n *= 2) assert.ok(at(p, "gshare", n) < at(p, "bimodal", n));
  assert.equal(two(at("cc1", "bimodal", 128)), "11.89");
  assert.equal(two(at("cc1", "bimodal", 4096)), "6.88");
  assert.equal(two(at("cc1", "tage", 0)), "2.98");
  const cpi = (base: number, k: number, m: number) => (base + (k * m) / 1000).toFixed(3);
  // Always waiting is paying for every branch: misses over the share missed.
  const always = r.configs.find((c) => c.predictor === "always-taken")!.programs.cc1 as { mpki: number[]; miss_pct?: number[] };
  const all = always.mpki[0] / (always.miss_pct![0] / 100);
  assert.equal(all.toFixed(0), "167");
  assert.deepEqual([all, 11.89, 6.88, 2.98].map((m) => cpi(1.1, 2, m)), ["1.434", "1.124", "1.114", "1.106"]);
  assert.deepEqual([all, 11.89, 6.88, 2.98].map((m) => cpi(0.25, 15, m)), ["2.753", "0.428", "0.353", "0.295"]);
});
