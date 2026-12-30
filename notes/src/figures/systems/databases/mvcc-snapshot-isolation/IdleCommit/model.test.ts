import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import test from "node:test";
import { before, held, none } from "./model.ts";

test("the numbers in the text are the ones drawn", () => {
  const [t, mb, pages] = before.at(-1)!;
  assert.deepEqual([t, Math.round(mb), Math.round(pages)], [145, 31, 25]);
  assert.ok(held.filter(([s]) => s >= 165).every(([, m, p]) => m > 31 && p === 3));
  assert.ok(none.every(([, m, p]) => m < 1.5 && p === 3));
});

const raw = new URL("../../../../../../content/systems/databases/mvcc-experiments/bloat.json", import.meta.url);
test("the points are the means of the recorded runs", { skip: !existsSync(raw) }, () => {
  const { runs } = JSON.parse(readFileSync(raw, "utf8"));
  for (const [cond, points] of [["held", held], ["none", none]] as const) {
    const rs = runs.filter((r: { cond: string }) => r.cond === cond);
    points.forEach(([, mb], i) => {
      const mean = rs.reduce((a: number, r: { samples: { heap_bytes: number }[] }) => a + r.samples[i].heap_bytes, 0) / rs.length / 1e6;
      assert.ok(Math.abs(mean - mb) < 0.006);
    });
  }
});
