import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { schedules, type Bar } from "./render.ts";

interface Graph { tasks: { rule: string; output: string; ms: number[] }[] }
const graph: Graph = JSON.parse(readFileSync(new URL("../../../../../../content/algorithms/graphs/DAGs-experiments/raw/zstd-graph.json", import.meta.url), "utf8"));
const recorded = graph.tasks.filter((t) => t.rule !== "phony").map((t) => t.ms[1]).sort((a, b) => a - b);

test("each rule runs the 124 recorded commands once, on eight workers, none on top of another", () => {
  assert.equal(recorded.length, 124);
  for (const { end, bars, long } of Object.values(schedules)) {
    const all: Bar[] = [...bars, ...long.map(([, ...bar]) => bar)];
    assert.deepEqual(all.map((b) => b[2]).sort((a, b) => a - b), recorded);
    assert.equal(Math.max(...all.map(([, start, ms]) => start + ms)), end);
    for (let w = 0; w < 8; w++) {
      const row = all.filter((b) => b[0] === w).sort((a, b) => a[1] - b[1]);
      for (let i = 1; i < row.length; i++) assert.ok(row[i - 1][1] + row[i - 1][2] <= row[i][1]);
    }
  }
});

test("the ends and the starts that the text gives", () => {
  const s = (ms: number) => (ms / 1000).toFixed(1);
  assert.deepEqual([schedules.file, schedules.commands, schedules.seconds].map((x) => s(x.end)), ["8.4", "8.4", "6.9"]);
  assert.deepEqual(schedules.commands.long.map(([name, , start]) => `${name} ${s(start)}`).sort(), ["fuzzer 5.1", "zstd_lazy 0.2", "zstd_lazy 2.2", "zstreamtest 5.4"]);
  assert.ok(schedules.seconds.long.every(([, , start]) => start === 0));
  assert.equal(recorded.filter((ms) => ms < 500).length, 100);
});
