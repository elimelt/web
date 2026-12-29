import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { LOADS, SPELLS, at, busy, drawing, render, spread } from "./render.ts";
import data from "./spells.json" with { type: "json" };

test("the whole sweep is there, and every point is on the drawing", () => {
  const lab = new URL("../../../../../../../content/systems/scheduling/4-cluster-and-datacenter/straggler-lab/spells.json", import.meta.url);
  assert.deepEqual(data, JSON.parse(readFileSync(lab, "utf8")));
  assert.equal(data.seeds, 100);
  assert.equal(data.rows.length, LOADS.length * SPELLS.length * 3);
  for (const l of LOADS) {
    assert.ok(!/NaN|undefined/.test(drawing(l)));
    for (const p of ["backup", "late", "rule"]) for (const r of at(l, p)) assert.ok(r.ratio - 2 * r.se > 0.8 && r.ratio + 2 * r.se < 1.45);
  }
  assert.ok(render().includes("checked"));
});

test("what the note says about the streams", () => {
  const of = (load: number, policy: string, spell: number) => at(load, policy).find((r) => r.spell === spell)!.ratio;
  for (const l of LOADS) assert.ok(of(l, "rule", 0.5) > 1 && of(l, "rule", 8) < 1);
  // Half busy: every way of choosing helps from spells of two tasks on.
  for (const p of ["backup", "late", "rule"]) assert.ok(of(0.5, p, 0.5) > 1 && of(0.5, p, 2) < 1, p);
  const full = at(0.85, "backup").map((r) => Math.round(100 * r.ratio - 100));
  assert.deepEqual([Math.min(...full), Math.max(...full)], [18, 41]);
  assert.ok(of(0.85, "rule", 2) > 1.02 && Math.abs(of(0.85, "rule", 4) - 1) < 0.01);
  assert.equal(busy(0.85), "91%");
});

test("labels are pushed apart", () => {
  const ys = spread([{ y: 10, tall: 28 }, { y: 12, tall: 14 }, { y: 100, tall: 14 }]);
  assert.ok(ys[1] - ys[0] >= 23.9);
  assert.equal(ys[2], 100);
});
