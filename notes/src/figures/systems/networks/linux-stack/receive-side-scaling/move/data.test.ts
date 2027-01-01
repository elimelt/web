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

test("the part drawn as overtaken is what CPU 1 did after CPU 2 began", () => {
  const over = data.shown[1];
  const [old, next] = over.cpus;
  const late = old.points.filter(([us]) => us >= next.points[0][0]);
  assert.ok(late.every(([, seq]) => seq < next.points[0][1]), "all of it is older than CPU 2's first packet");
  assert.ok(Math.abs((late.length - 1) * 20 - over.late) <= 20, "every 20th packet is drawn");
});

test("at nine tenths of a CPU most changes disturb nothing, and the worst nearly a full queue", () => {
  const nine = data.loads[1];
  assert.deepEqual([nine.tenths, nine.changes, nine.median, nine.max], [9, 242, 0, 996]);
});
