import assert from "node:assert/strict";
import { test } from "node:test";
import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import data from "./leaks.json" with { type: "json" };
import { REGIONS, alone, left, places, type Layout, type Region } from "./model.ts";

const read = (layout: Layout) =>
  gunzipSync(readFileSync(new URL(`../../../../../../content/systems/security/memory-safety-mitigations-experiments/samples_probe_${layout}.txt.gz`, import.meta.url)))
    .toString().trim().split("\n").map((l) => l.split(" ").map((x) => parseInt(x, 16)));

test("distinct distances in the samples agree with the places claimed", () => {
  for (const layout of ["pie", "nopie"] as Layout[]) {
    const rows = read(layout);
    assert.equal(rows.length, 20000);
    for (const a of REGIONS) for (const b of REGIONS) {
      const [i, j] = [a, b].map((r) => data.names.indexOf(r.id));
      const seen = new Set(rows.map((r) => r[j] - r[i])).size;
      const bits = left(layout, a.id, b.id);
      const n = 2 ** bits;
      // Drawing 20,000 times from n equally likely places shows this many of them.
      const expected = n * (1 - (1 - 1 / n) ** 20000);
      if (a.id === b.id || !alone(layout, b.id)) assert.equal(bits, 0);
      else if (n < 5000) assert.ok(seen <= n && seen > 0.98 * expected, `${layout} ${a.id} ${b.id}: ${seen} of ${n}`);
      else assert.ok(seen > 0.95 * 18000, `${layout} ${a.id} ${b.id}: ${seen}`);
    }
  }
});

test("claims in the text", () => {
  const all = (leaked: Region) => REGIONS.map((r) => left("pie", leaked, r.id));
  assert.equal(left("pie", "mmap", "libc"), 9);
  assert.equal(left("pie", "mmap", "vdso"), 0);
  assert.equal(left("pie", "malloc", "libc"), 1);
  assert.equal(alone("pie", "libc"), 19);
  assert.equal(left("pie", "libc", "program"), alone("pie", "program"));
  assert.equal(left("pie", "stack", "libc"), alone("pie", "libc"));
  assert.equal(alone("nopie", "program"), 0);
  assert.equal(all("argv")[1], 0);
  assert.deepEqual([places(9), places(19), places(28), places(30)], ["512", "524 thousand", "268 million", "1 billion"]);
});
