import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { ARROWS, NODES, render } from "./render.ts";

const root = new URL("../../../../../../content/math/probability/", import.meta.url);
const printed = readFileSync(new URL("distributions-experiments/checks.txt", root), "utf8");
const page = readFileSync(new URL("distributions.mdx", root), "utf8");

test("every arrow was checked, and every check of the map has its arrow", () => {
  const drawn = ARROWS.map((a) => `${a.from.replace("-on-a-range", "")} -> ${a.to}`).sort();
  const checked = [...printed.matchAll(/^   ([a-z-]+) -> ([a-z-]+): /gm)].map((m) => `${m[1]} -> ${m[2]}`).sort();
  assert.deepEqual(drawn, checked);
});

test("arrows run from the edge of one box to the edge of the other", () => {
  const box = Object.fromEntries(NODES.map((n) => [n.id, n]));
  const touches = (id: string, x: number, y: number) => {
    const n = box[id];
    return Math.abs(x - n.x) <= n.w / 2 + 0.01 && Math.abs(y - n.y) <= 13.01;
  };
  for (const a of ARROWS) {
    const [x1, y1, x2, y2] = a.line;
    assert.ok(touches(a.from, x1, y1) && touches(a.to, x2, y2), `${a.from} -> ${a.to}`);
    // And past no other box on the way.
    for (let t = 0; t <= 1; t += 0.01)
      for (const n of NODES) if (n.id !== a.from && n.id !== a.to) assert.ok(!touches(n.id, x1 + t * (x2 - x1), y1 + t * (y2 - y1)), `${a.from} -> ${a.to} crosses ${n.id}`);
  }
});

test("each box leads to its entry", () => {
  for (const n of NODES) assert.ok(page.toLowerCase().replaceAll(" ", "-").includes(`\n###-${n.id}\n`), n.id);
  assert.doesNotMatch(render(), /NaN|undefined/);
});
