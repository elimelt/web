import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { RUNS, gap, mean, perCall } from "./model.ts";

const HERE = "content/systems/performance/efficiently-implementing-state-pattern-JVM";
const log = readFileSync(`${HERE}-experiments/recorded-log.txt`, "utf8");
const lines = log.split("\n").filter((l) => l && !l.startsWith("#"));

test("the drawing has every recorded time, in the log's order", () => {
  assert.equal(lines.length, 26);
  const times = lines.map((l) => {
    const m = l.match(/^(Inline|Polymorphic) .*: (\d+) µs for (\d+) iterations \(([\d.]+) µs\/op\) - Last result: Published: /);
    assert.ok(m, l);
    assert.equal((Number(m[2]) / Number(m[3])).toFixed(2), m[4]);
    return [m[1], Number(m[2]), Number(m[3])];
  });
  const [one, ...four] = RUNS;
  const drawn = [["Inline", one.inline[0], one.calls], ["Polymorphic", one.atomic[0], one.calls]];
  for (const r of four) {
    drawn.push(...r.atomic.map((t) => ["Polymorphic", t, r.calls]), ...r.inline.map((t) => ["Inline", t, r.calls]));
  }
  assert.deepEqual(times, drawn);
});

test("the note's percentages", () => {
  assert.deepEqual(RUNS.map((r) => (100 * gap(r)).toFixed(1)), ["51.0", "2.8", "-2.7", "2.5"]);
  const change = (d: "inline" | "atomic") => mean(perCall(RUNS[2], d)) / mean(perCall(RUNS[1], d)) - 1;
  assert.equal((100 * change("atomic")).toFixed(0), "38");
  assert.equal((100 * change("inline")).toFixed(0), "30");
  const spread = RUNS.slice(1).flatMap((r) => [r.inline, r.atomic]).map((t) => Math.max(...t) / Math.min(...t) - 1);
  assert.equal((100 * Math.max(...spread)).toFixed(0), "13");
});
