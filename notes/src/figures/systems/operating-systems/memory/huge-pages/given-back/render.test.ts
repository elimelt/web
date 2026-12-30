import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { DEFAULT, NEVER_FILL } from "./render.ts";

const DATA = "content/systems/operating-systems/memory/huge-pages-experiments/sparse-runs.jsonl";
interface Run { program: string; enabled: string; max_ptes_none: number; samples: [number, number, number, number][] }
const runs: Run[] = readFileSync(DATA, "utf8").trim().split("\n").map((l) => JSON.parse(l));
const run = (none: number) => runs.find((r) => r.program === "give" && r.enabled === "always" && r.max_ptes_none === none)!;

test("the two lines are the recorded ones", () => {
  for (const [none, line] of [[511, DEFAULT], [0, NEVER_FILL]] as const) {
    for (const [s, mb] of run(none).samples) if (s >= 0) assert.equal(line.findLast(([t]) => t <= s)![1], mb, `${none} at ${s} s`);
    assert.equal(line[0][1], run(none).samples.find(([s]) => s === -1)![1]);
  }
});

test("the machine gets nothing back in either run", () => {
  for (const none of [511, 0]) {
    const [before, , ...rest] = run(none).samples;
    for (const [s, , free] of rest) if (s >= 0) assert.ok(before[2] - free >= 120 && before[2] - free <= 130, `${none} at ${s} s: ${before[2] - free} MB`);
  }
});
