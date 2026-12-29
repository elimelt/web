import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { COSTS, MOST, items, place, reach } from "./model.ts";
import { render } from "./render.ts";

const file = new URL("../../../../../../content/algorithms/foundations/runtime-experiments/reach.json", import.meta.url);
const recorded: Record<string, number[]> = JSON.parse(readFileSync(file, "utf8"));

test("every reach agrees with check.py, which uses whole numbers", () => {
  assert.deepEqual(Object.keys(recorded), COSTS.map((c) => c.name));
  for (const c of COSTS)
    for (let k = 0; k <= MOST; k++) {
      const [ours, theirs] = [reach(c, k), recorded[c.name][k]];
      if (c.name === "n log2 n") assert.ok(Math.abs(ours / theirs - 1) < 1e-9, `${c.name} ${k}`);
      else assert.equal(ours, theirs, `${c.name} ${k}`);
    }
});

test("everything stays on the axis", () => {
  for (const c of COSTS) for (const k of [0, MOST]) assert.ok(place(reach(c, k)) >= 0 && place(reach(c, k)) <= 100, c.name);
});

test("numbers read as the page prints them", () => {
  assert.equal(items(31622), "31,622");
  assert.equal(items(39620077), "39.6 million");
  assert.equal(items(1e6), "1 million");
  const html = render();
  assert.match(html, />29<.*>39</);
  assert.match(html, />31,622<.*>1 million</);
});
