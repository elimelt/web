import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { PIPES } from "./model.ts";

const printed = readFileSync(new URL("../../../../../../content/algorithms/optimization/linear-programming-experiments/max_flow_lp.txt", import.meta.url), "utf8");

test("the drawing shows what the program printed", () => {
  const lines = PIPES.map(([u, w, flow, room, price]) => `${u}->${w}  ${flow} of ${room}  price ${price}`);
  assert.equal(["flow 9", ...lines, ""].join("\n"), printed);
});

test("the priced pipes are the smallest cut, and the only one that small", () => {
  const cuts = [];
  for (let k = 0; k < 16; k++) {
    const near = new Set(["s", ..."abcd"].filter((_, i) => i === 0 || (k >> (i - 1)) & 1));
    const across = PIPES.filter(([u, w]) => near.has(u) && !near.has(w));
    cuts.push({ size: across.reduce((s, p) => s + p[3], 0), across });
  }
  cuts.sort((a, b) => a.size - b.size);
  assert.equal(cuts[0].size, 9);
  assert.ok(cuts[1].size > 9);
  assert.deepEqual(cuts[0].across, PIPES.filter((p) => p[4] === 1));
});
