import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { ROWS, svg } from "./render.ts";

const { passes } = JSON.parse(readFileSync(new URL("../../../../../../content/hardware/computer-architecture/ooo-lab/summary.json", import.meta.url), "utf8"));
const w = passes[1].window;

test("each marked step is where the time passes halfway from its low to its high level", () => {
  for (const { id } of ROWS) {
    const { points, low_ns, high_ns, first_n_above } = w[id];
    const mid = (low_ns + high_ns) / 2;
    const i = points.findIndex((_: number[], k: number) => k + 2 < points.length && [0, 1, 2].every((d) => points[k + d][1] > mid));
    assert.equal(points[i][0], first_n_above, id);
  }
  assert.deepEqual(ROWS.map((r) => w[r.id].first_n_above), [100, 112, 190, 250, 496]);
  assert.equal(w.lea.first_n_above, 496);
});

test("the first pass agrees where it has the filler", () => {
  assert.deepEqual(["nop", "load", "store"].map((k) => passes[0].window[k].first_n_above), [496, 192, 112]);
});

test("the drawing holds every curve", () => assert.equal(svg(w, 656, "x").match(/<polyline/g)!.length, 5));
