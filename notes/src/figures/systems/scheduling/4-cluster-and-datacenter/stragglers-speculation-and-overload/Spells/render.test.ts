import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { LOADS, SPELLS, at, busy, drawing, render, spread, timesAsLong } from "./render.ts";
import data from "./spells.json" with { type: "json" };

test("the whole sweep is there, and every point is on the drawing", () => {
  const lab = new URL("../../../../../../../content/systems/scheduling/4-cluster-and-datacenter/straggler-lab/spells.json", import.meta.url);
  assert.deepEqual(data, JSON.parse(readFileSync(lab, "utf8")));
  assert.equal(data.seeds, 100);
  assert.equal(data.rows.length, LOADS.length * SPELLS.length * 4);
  for (const l of LOADS) {
    assert.ok(!/NaN|undefined/.test(drawing(l)));
    for (const p of ["backup", "rule", "idle"]) for (const r of at(l, p)) assert.ok(r.ratio - 2 * r.se > 0.8 && (r.ratio + 2 * r.se < 1.61 || p === "backup"));
  }
  assert.ok(render().includes("checked"));
});

test("what the note says about the streams", () => {
  const of = (load: number, policy: string, spell: number) => at(load, policy).find((r) => r.spell === spell)!.ratio;
  const range = (load: number, policy: string) => at(load, policy).map((r) => Math.round(100 * r.ratio - 100)).sort((a, b) => a - b);
  // 75%: the rule breaks even at two.
  assert.ok(Math.abs(of(0.7, "rule", 2) - 1) < 0.005 && of(0.7, "rule", 1) > 1.03 && of(0.7, "rule", 4) < 0.98);
  // Copies on idle machines only never do harm, and at 91% hardly help.
  for (const l of LOADS) for (const r of at(l, "idle")) assert.ok(r.ratio + 2 * r.se < 1, JSON.stringify(r));
  assert.ok(range(0.85, "idle")[0] >= -1);
  // Half busy, long spells: going ahead of waiting tasks pays more.
  assert.deepEqual([range(0.5, "rule")[0], range(0.5, "idle")[0]], [-15, -11]);
  // 91%: the rule does harm, however long the spells.
  assert.deepEqual([range(0.85, "rule")[0], range(0.85, "rule").at(-1)], [16, 31]);
  assert.equal(timesAsLong(0.85, "backup"), "3 to 6 times as long");
  for (const r of at(0.85, "rule")) assert.ok(r.ratio - 2 * r.se > 1 && r.extra > 0.016 && r.extra < 0.0251);
  assert.equal(busy(0.85), "91%");
  assert.equal(busy(0.5), "53%");
});

test("labels are pushed apart", () => {
  const ys = spread([{ y: 10, tall: 28 }, { y: 12, tall: 14 }, { y: 100, tall: 14 }]);
  assert.ok(ys[1] - ys[0] >= 23.9);
  assert.equal(ys[2], 100);
});
