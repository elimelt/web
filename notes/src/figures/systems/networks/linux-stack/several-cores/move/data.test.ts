import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import data from "./data.json" with { type: "json" };

test("the figure draws the recorded file", () => {
  const recorded = readFileSync(new URL("../../../../../../../content/systems/networks/linux-stack/several-cores-experiments/moves.json", import.meta.url), "utf8");
  assert.deepEqual(data, JSON.parse(recorded));
});

test("the two changes drawn say what the page says of them", () => {
  const [half, over] = data.shown;
  assert.deepEqual([half.tenths, half.late, over.tenths], [5, 0, 15]);
  const last = (s: typeof half, cpu: number) => s.cpus[cpu].points.at(-1)![0];
  const first = (s: typeof half, cpu: number) => s.cpus[cpu].points[0][0];
  assert.ok(last(half, 0) < first(half, 1));
  assert.ok(Math.abs(last(over, 0) - first(over, 1) - 900) < 50, "both CPUs work for 0.9 ms");
  assert.ok(over.late > 1000);
});
