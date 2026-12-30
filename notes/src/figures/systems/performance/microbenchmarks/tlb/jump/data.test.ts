import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { RUNS } from "./data.ts";
import { TOP, middle } from "./render.ts";

interface Run { pages: string; region_bytes: number; ns_per_load: number }
const all: Run[] = readFileSync("content/systems/performance/microbenchmarks/tlb_sweep-results.jsonl", "utf8").trim().split("\n").map((l) => JSON.parse(l));

test("the dots are the recorded runs", () => {
  assert.deepEqual(RUNS.map((r) => r.mib), [256, 362, 512, 724, 1024]);
  for (const r of RUNS) {
    for (const [pages, dots] of [["4K", r.small], ["2M", r.big]] as const) {
      const runs = all.filter((x) => x.pages === pages && Math.round(x.region_bytes / 2 ** 20) === r.mib).map((x) => x.ns_per_load);
      assert.equal(dots.length, 5);
      runs.forEach((ns, i) => assert.ok(Math.abs(ns - dots[i]) <= 0.0501 && ns < TOP));
    }
  }
});

test("at 512 MiB two runs on large pages have jumped and three have not", () => {
  const at = RUNS.find((r) => r.mib === 512)!;
  assert.equal(at.big.filter((ns) => ns > 120).length, 2);
  assert.equal(at.big.filter((ns) => ns < 50).length, 3);
  assert.ok(at.small.every((ns) => ns > 160) && Math.round(middle(at.small) - middle(at.big)) > 130);
});
