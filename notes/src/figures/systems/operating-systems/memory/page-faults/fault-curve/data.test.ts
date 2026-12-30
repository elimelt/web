import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { LRU, OPT } from "./data.ts";

const folder = new URL("../../../../../../../content/systems/operating-systems/memory/page-fault-experiments/", import.meta.url);
const read = (file: string) => JSON.parse(readFileSync(new URL(file, folder), "utf8"));

test("the curve is the recorded one", () => {
  const { curves, refs } = read("traces/window_curves.json").sort200k;
  assert.equal(refs, 1000000);
  assert.deepEqual(LRU, curves.lru.slice(0, 20));
  assert.deepEqual(OPT, curves.opt.slice(0, 20));
});

test("the table and the text", () => {
  const { traces } = read("replacement_results.json");
  const row = (name: string, frames: string) => {
    const { grid, random_5_seeds } = traces[name];
    const x = (n: number) => (n / grid.lru[frames]).toFixed(2);
    return [grid.lru[frames], x(grid.clock[frames]), x(random_5_seeds[frames].mean), x(grid.fifo[frames]), x(grid.opt[frames])];
  };
  assert.deepEqual(row("sort200k", "16"), [120672, "1.16", "1.09", "1.31", "0.48"]);
  assert.deepEqual(row("gzip9", "16"), [753809, "1.03", "1.14", "1.14", "0.56"]);
  assert.deepEqual(row("bzip2", "16"), [548828, "1.03", "1.36", "1.30", "0.60"]);
  assert.deepEqual(row("cc1_lopcodes", "16"), [1225675, "1.05", "1.30", "1.18", "0.64"]);
  assert.deepEqual(row("sort200k", "64"), [2172, "1.01", "1.62", "1.47", "0.57"]);
  assert.deepEqual(row("gzip9", "64"), [527, "1.10", "1.73", "1.48", "0.69"]);
  assert.deepEqual(row("bzip2", "64"), [114429, "0.94", "1.07", "1.05", "0.41"]);
  assert.deepEqual(row("cc1_lopcodes", "64"), [231224, "1.18", "1.32", "1.41", "0.42"]);
  assert.deepEqual(traces.bzip2.anomalies.fifo.cases.find((c: number[]) => c[0] === 173), [173, 5777, 7527]);
});
